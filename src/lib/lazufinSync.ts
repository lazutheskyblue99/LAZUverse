import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { LAZUFIN_MONTHLY_EXPENSE } from '../data/defaults';
import { lazufinDb } from './firebase';

export type LazufinSyncStatus = 'local' | 'connecting' | 'synced' | 'not_linked' | 'error';

export interface LazufinExpenseSnapshot {
  period: string;
  shortPeriod: string;
  totalExpense: number;
  prevMonthExpense: number;
  deltaPct: number;
  txCount: number;
  currency: 'IDR' | 'USD';
  isLiveSynced: boolean;
  syncStatus: LazufinSyncStatus;
  householdId?: string;
  errorDetail?: string;
  lastSyncedAt?: number;
}

const DEFAULT_PERIOD_KEY = '2026-12';
const LAZUFIN_CACHE_PREFIX = 'lazufin_overview_expense_cache_v3_';

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DEFAULT_CATEGORIES = ['Dapur', 'Utilitas', 'Transportasi', 'Gaya Hidup', 'Pemasukan'];

const CATEGORY_ALIASES: Record<string, string[]> = {
  dapur: ['dapur & harian', 'b-dapur'],
  utilitas: ['utilitas & rumah', 'b-utilitas'],
  transportasi: ['b-transport'],
  'gaya hidup': ['gaya hidup & akhir pekan', 'b-gaya'],
  lainnya: ['b-lainnya'],
};

interface LazufinTx {
  id: string;
  amount: number;
  kind: 'income' | 'expense';
  category: string;
  periodKey?: string;
}

interface LazufinBudget {
  id: string;
  name: string;
  txCategoryMatch: string[];
  limit: number;
  baselineSpent: number;
}

interface LazufinTargetPlan {
  category: string;
  targetJan: number;
}

interface LazufinMonthHistory {
  id: string;
  shortLabel: string;
  period: string;
  expense: number;
  txCount: number;
  manualOverride?: boolean;
}

function isValidPeriodKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(val.trim());
}

function parsePeriodParts(periodKey: string): { year: number; monthIndex: number } {
  if (!isValidPeriodKey(periodKey)) return { year: 2026, monthIndex: 11 };
  const [y, m] = periodKey.trim().split('-');
  return { year: parseInt(y, 10), monthIndex: parseInt(m, 10) - 1 };
}

function formatFullPeriod(periodKey: string): string {
  const { year, monthIndex } = parsePeriodParts(periodKey);
  return `${MONTHS_ID[monthIndex] ?? 'Desember'} ${year}`;
}

function formatShortPeriod(periodKey: string): string {
  const { year, monthIndex } = parsePeriodParts(periodKey);
  return `${MONTHS_SHORT_ID[monthIndex] ?? 'Des'} ${year}`;
}

function getPreviousPeriodKey(periodKey: string): string {
  const { year, monthIndex } = parsePeriodParts(periodKey);
  if (monthIndex <= 0) return `${year - 1}-12`;
  return `${year}-${String(monthIndex).padStart(2, '0')}`;
}

function isSavingsCategory(name: string): boolean {
  const t = name.trim().toLowerCase();
  return (
    t.includes('tabungan') ||
    t.includes('investasi') ||
    t.includes('reksadana') ||
    t.includes('saham') ||
    t.includes('emas')
  );
}

function matchBudgetForCategory(
  categoryName: string,
  budgets: LazufinBudget[],
  usedBudgetIds: Set<string>
): LazufinBudget | undefined {
  const r = categoryName.trim().toLowerCase();
  if (!r) return undefined;
  const aliases = CATEGORY_ALIASES[r] || [];
  const savings = isSavingsCategory(categoryName);
  return (
    budgets.find((b) => !usedBudgetIds.has(b.id) && b.name.trim().toLowerCase() === r) ||
    budgets.find(
      (b) =>
        !usedBudgetIds.has(b.id) &&
        isSavingsCategory(b.name) === savings &&
        b.txCategoryMatch.some((m) => m.trim().toLowerCase() === r)
    ) ||
    budgets.find(
      (b) =>
        !usedBudgetIds.has(b.id) &&
        isSavingsCategory(b.name) === savings &&
        (aliases.includes(b.name.trim().toLowerCase()) ||
          aliases.includes(b.id.toLowerCase()) ||
          b.txCategoryMatch.some((m) => aliases.includes(m.trim().toLowerCase())))
    )
  );
}

function computeLazufinExpense(state: {
  householdId: string;
  activePeriod: string;
  currency: 'IDR' | 'USD';
  categories: string[];
  transactions: LazufinTx[];
  budgets: LazufinBudget[];
  targetPlan: LazufinTargetPlan[];
  monthlyHistory: LazufinMonthHistory[];
}): LazufinExpenseSnapshot {
  const periodKey = isValidPeriodKey(state.activePeriod)
    ? state.activePeriod.trim()
    : DEFAULT_PERIOD_KEY;
  const activePeriodTitle = formatFullPeriod(periodKey);
  const activeShortPeriod = formatShortPeriod(periodKey);

  const periodTxs = state.transactions.filter((tx) => {
    const k = isValidPeriodKey(tx.periodKey) ? tx.periodKey.trim() : DEFAULT_PERIOD_KEY;
    return k === periodKey;
  });

  const activeCategories = state.categories.filter(
    (c) => c.trim().length > 0 && c.trim().toLowerCase() !== 'pemasukan'
  );
  const activeCatSet = new Set(activeCategories.map((c) => c.trim().toLowerCase()));
  const usedBudgetIds = new Set<string>();

  // Pass 1: Exact category-name to budget-name matching (matches LAZUFin te pass 1)
  const exactMatches = activeCategories.map((cat) => {
    const lower = cat.trim().toLowerCase();
    const match = state.budgets.find(
      (b) => !usedBudgetIds.has(b.id) && b.name.trim().toLowerCase() === lower
    );
    if (match) usedBudgetIds.add(match.id);
    return match;
  });

  // Pass 2: Match remaining categories via txCategoryMatch & aliases (matches LAZUFin te pass 2)
  const computedCategories = activeCategories.map((cat, idx) => {
    const trimmed = cat.trim();
    const lower = trimmed.toLowerCase();
    const savings = isSavingsCategory(trimmed);
    const matchedBudget =
      exactMatches[idx] ?? matchBudgetForCategory(trimmed, state.budgets, usedBudgetIds);
    if (matchedBudget && !exactMatches[idx]) usedBudgetIds.add(matchedBudget.id);

    const rawMatches = matchedBudget
      ? Array.from(new Set([trimmed, ...matchedBudget.txCategoryMatch])).filter(
          (entry) => entry.trim().length > 0
        )
      : [trimmed, ...(CATEGORY_ALIASES[lower] || [])];

    const filteredMatches = rawMatches.filter((entry) => {
      const entryLower = entry.trim().toLowerCase();
      return (
        entryLower === lower ||
        (!activeCatSet.has(entryLower) && isSavingsCategory(entry) === savings)
      );
    });

    const txMatchSet = new Set(filteredMatches.map((v) => v.trim().toLowerCase()));

    const txSum = periodTxs
      .filter(
        (tx) =>
          tx.kind === 'expense' &&
          txMatchSet.has(tx.category.trim().toLowerCase()) &&
          isSavingsCategory(tx.category) === savings
      )
      .reduce((sum, tx) => sum + tx.amount, 0);

    const baseline = matchedBudget ? matchedBudget.baselineSpent : 0;
    return {
      name: trimmed,
      txCategoryMatch: filteredMatches,
      spent: baseline + txSum,
    };
  });

  const matchedCategorySpend = computedCategories
    .filter((c) => !isSavingsCategory(c.name))
    .reduce((sum, c) => sum + c.spent, 0);

  const matchedTxKeys = new Set(
    computedCategories.flatMap((c) => c.txCategoryMatch.map((m) => m.trim().toLowerCase()))
  );

  const unmatchedExpenseSum = periodTxs
    .filter(
      (tx) =>
        tx.kind === 'expense' &&
        !isSavingsCategory(tx.category) &&
        !matchedTxKeys.has(tx.category.trim().toLowerCase())
    )
    .reduce((sum, tx) => sum + tx.amount, 0);

  let computedExpense = Math.round(matchedCategorySpend + unmatchedExpenseSum);
  let txCount =
    periodKey === DEFAULT_PERIOD_KEY
      ? Math.max(periodTxs.length, 36 + periodTxs.length)
      : periodTxs.length;

  const currentHistory = state.monthlyHistory.find(
    (m) =>
      (m.id === 'm-12' && periodKey === '2026-12') ||
      m.period.trim().toLowerCase() === activePeriodTitle.toLowerCase()
  );
  if (currentHistory?.manualOverride) {
    computedExpense = Math.round(currentHistory.expense);
    txCount = currentHistory.txCount || txCount;
  } else if (
    state.budgets.length === 0 &&
    periodTxs.length === 0 &&
    currentHistory &&
    currentHistory.expense > 0
  ) {
    computedExpense = Math.round(currentHistory.expense);
    txCount = currentHistory.txCount || txCount;
  }

  const prevPeriodTitle = formatFullPeriod(getPreviousPeriodKey(periodKey)).toLowerCase();
  const prevHistory = state.monthlyHistory.find(
    (m) => m.period.trim().toLowerCase() === prevPeriodTitle
  );
  const prevMonthExpense =
    prevHistory && prevHistory.expense > 0
      ? Math.round(prevHistory.expense)
      : LAZUFIN_MONTHLY_EXPENSE.prevMonthExpense;

  const deltaPct =
    prevMonthExpense > 0
      ? Math.round(((computedExpense - prevMonthExpense) / prevMonthExpense) * 100)
      : 0;

  return {
    period: activePeriodTitle,
    shortPeriod: activeShortPeriod,
    totalExpense: computedExpense,
    prevMonthExpense,
    deltaPct,
    txCount,
    currency: state.currency,
    isLiveSynced: true,
    syncStatus: 'synced',
    householdId: state.householdId,
    lastSyncedAt: Date.now(),
  };
}

export function getDefaultLazufinSnapshot(
  uid?: string,
  syncStatus: LazufinSyncStatus = 'local'
): LazufinExpenseSnapshot {
  if (uid) {
    try {
      const raw = localStorage.getItem(`${LAZUFIN_CACHE_PREFIX}${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LazufinExpenseSnapshot>;
        if (typeof parsed.totalExpense === 'number' && parsed.totalExpense > 0) {
          return {
            period: String(parsed.period || LAZUFIN_MONTHLY_EXPENSE.period),
            shortPeriod: String(parsed.shortPeriod || LAZUFIN_MONTHLY_EXPENSE.shortPeriod),
            totalExpense: parsed.totalExpense,
            prevMonthExpense: Number(
              parsed.prevMonthExpense || LAZUFIN_MONTHLY_EXPENSE.prevMonthExpense
            ),
            deltaPct: Number(parsed.deltaPct ?? LAZUFIN_MONTHLY_EXPENSE.deltaPct),
            txCount: Number(parsed.txCount ?? LAZUFIN_MONTHLY_EXPENSE.txCount),
            currency: parsed.currency === 'USD' ? 'USD' : 'IDR',
            isLiveSynced: false,
            syncStatus,
            householdId: typeof parsed.householdId === 'string' ? parsed.householdId : undefined,
          };
        }
      }
    } catch {
      // ignore cache read error
    }
  }
  return {
    period: LAZUFIN_MONTHLY_EXPENSE.period,
    shortPeriod: LAZUFIN_MONTHLY_EXPENSE.shortPeriod,
    totalExpense: LAZUFIN_MONTHLY_EXPENSE.totalExpense,
    prevMonthExpense: LAZUFIN_MONTHLY_EXPENSE.prevMonthExpense,
    deltaPct: LAZUFIN_MONTHLY_EXPENSE.deltaPct,
    txCount: LAZUFIN_MONTHLY_EXPENSE.txCount,
    currency: 'IDR',
    isLiveSynced: false,
    syncStatus,
  };
}

export async function fetchLazufinExpenseFromServer(
  uid: string
): Promise<LazufinExpenseSnapshot> {
  try {
    const userSnap = await getDocFromServer(doc(lazufinDb, 'users', uid));
    if (!userSnap.exists()) {
      return {
        ...getDefaultLazufinSnapshot(uid, 'not_linked'),
        isLiveSynced: false,
        syncStatus: 'not_linked',
      };
    }
    const householdId = userSnap.data()?.activeHouseholdId;
    if (typeof householdId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(householdId)) {
      return {
        ...getDefaultLazufinSnapshot(uid, 'not_linked'),
        isLiveSynced: false,
        syncStatus: 'not_linked',
      };
    }

    const [hhSnap, txSnap, budgetSnap, targetSnap, historySnap] = await Promise.all([
      getDocFromServer(doc(lazufinDb, 'households', householdId)),
      getDocsFromServer(
        query(
          collection(lazufinDb, 'households', householdId, 'transactions'),
          orderBy('createdAt', 'desc'),
          limit(200)
        )
      ),
      getDocsFromServer(query(collection(lazufinDb, 'households', householdId, 'budgets'), limit(30))),
      getDocsFromServer(
        query(collection(lazufinDb, 'households', householdId, 'targetPlan'), limit(30))
      ).catch(() => null),
      getDocsFromServer(
        query(collection(lazufinDb, 'households', householdId, 'monthlyHistory'), limit(60))
      ).catch(() => null),
    ]);

    const hhData = hhSnap.exists() ? hhSnap.data() : {};
    const computed = computeLazufinExpense({
      householdId,
      activePeriod: isValidPeriodKey(hhData.activePeriod)
        ? hhData.activePeriod.trim()
        : DEFAULT_PERIOD_KEY,
      currency: hhData.currency === 'USD' ? 'USD' : 'IDR',
      categories:
        Array.isArray(hhData.categories) && hhData.categories.length > 0
          ? hhData.categories.map(String)
          : DEFAULT_CATEGORIES,
      transactions: txSnap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id ?? docSnap.id),
          amount: Number(d.amount ?? 0),
          kind: d.kind === 'income' ? 'income' : 'expense',
          category: String(d.category ?? 'Lainnya'),
          periodKey: isValidPeriodKey(d.periodKey) ? d.periodKey.trim() : undefined,
        };
      }),
      budgets: budgetSnap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id ?? docSnap.id),
          name: String(d.name ?? ''),
          txCategoryMatch: Array.isArray(d.txCategoryMatch) ? d.txCategoryMatch.map(String) : [],
          limit: Number(d.limit ?? 0),
          baselineSpent: Number(d.baselineSpent ?? 0),
        };
      }),
      targetPlan: targetSnap
        ? targetSnap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              category: String(d.category ?? ''),
              targetJan: Number(d.targetJan ?? 0),
            };
          })
        : [],
      monthlyHistory: historySnap
        ? historySnap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: String(d.id ?? docSnap.id),
              shortLabel: String(d.shortLabel ?? ''),
              period: String(d.period ?? ''),
              expense: Number(d.expense ?? 0),
              txCount: Number(d.txCount ?? 0),
              manualOverride: Boolean(d.manualOverride),
            };
          })
        : [],
    });

    try {
      localStorage.setItem(`${LAZUFIN_CACHE_PREFIX}${uid}`, JSON.stringify(computed));
    } catch {
      // ignore cache write error
    }
    return computed;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sync failed';
    console.warn('[LAZUFin Sync] manual server refresh failed:', msg);
    return {
      ...getDefaultLazufinSnapshot(uid, 'error'),
      isLiveSynced: false,
      syncStatus: 'error',
      errorDetail: msg,
    };
  }
}

export async function joinLazufinHouseholdByCode(
  user: User,
  rawInput: string
): Promise<{ ok: boolean; householdId?: string; error?: string }> {
  const trimmed = rawInput.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 2) {
    return {
      ok: false,
      error: 'Gunakan format ID_DOMPET:KODE_UNDANGAN dari halaman Pengaturan LAZUFin.',
    };
  }
  const householdId = parts[0].trim();
  const inviteCode = parts[1].trim().toUpperCase();
  if (!/^[a-zA-Z0-9_-]+$/.test(householdId) || !/^[A-Z0-9-]+$/.test(inviteCode)) {
    return { ok: false, error: 'Format ID Dompet atau Kode Undangan tidak valid.' };
  }

  const uid = user.uid;
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Anggota').slice(0, 100);
  try {
    const memberRef = doc(lazufinDb, 'households', householdId, 'memberAccess', uid);
    let alreadyMember = false;
    try {
      alreadyMember = (await getDoc(memberRef)).exists();
    } catch {
      alreadyMember = false;
    }

    if (!alreadyMember) {
      await setDoc(memberRef, {
        uid,
        householdId,
        role: 'member',
        displayName,
        joinCodeUsed: inviteCode,
        joinedAt: serverTimestamp(),
      });
    }

    const hhSnap = await getDoc(doc(lazufinDb, 'households', householdId));
    if (!hhSnap.exists()) {
      return { ok: false, error: 'Dompet LAZUFin tidak ditemukan.' };
    }

    const userRef = doc(lazufinDb, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, {
        activeHouseholdId: householdId,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        uid,
        activeHouseholdId: householdId,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return { ok: true, householdId };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      return {
        ok: false,
        error: 'ID Dompet atau Kode Undangan salah, atau akses ditolak.',
      };
    }
    return {
      ok: false,
      error: 'Gagal menghubungkan ke dompet LAZUFin. Periksa koneksi Anda.',
    };
  }
}

export function subscribeToLazufinExpense(
  uid: string,
  onUpdate: (snapshot: LazufinExpenseSnapshot) => void
): () => void {
  let disposed = false;
  let activeHouseholdId: string | null = null;
  let householdUnsubs: Array<() => void> = [];
  let latestSnapshot = getDefaultLazufinSnapshot(uid, 'connecting');

  onUpdate(latestSnapshot);

  const clearHouseholdListeners = () => {
    householdUnsubs.forEach((fn) => fn());
    householdUnsubs = [];
  };

  let state = {
    activePeriod: DEFAULT_PERIOD_KEY,
    currency: 'IDR' as 'IDR' | 'USD',
    categories: DEFAULT_CATEGORIES,
    transactions: [] as LazufinTx[],
    budgets: [] as LazufinBudget[],
    targetPlan: [] as LazufinTargetPlan[],
    monthlyHistory: [] as LazufinMonthHistory[],
  };

  let settled = {
    settings: false,
    transactions: false,
    budgets: false,
    history: false,
  };

  let failed = {
    settings: false,
    transactions: false,
    budgets: false,
  };

  const emitIfReady = () => {
    if (disposed || !activeHouseholdId) return;
    if (failed.settings || failed.transactions || failed.budgets) return;
    if (!settled.settings || !settled.transactions || !settled.budgets || !settled.history) {
      return;
    }
    const computed = computeLazufinExpense({
      householdId: activeHouseholdId,
      ...state,
    });
    latestSnapshot = computed;
    try {
      localStorage.setItem(`${LAZUFIN_CACHE_PREFIX}${uid}`, JSON.stringify(computed));
    } catch {
      // ignore cache write error
    }
    onUpdate(computed);
  };

  const handleListenerError = (source: string, err: unknown) => {
    if (disposed) return;
    const msg = err instanceof Error ? err.message : 'Sync failed';
    console.warn(`[LAZUFin Sync] ${source} listener error:`, msg);
    latestSnapshot = {
      ...latestSnapshot,
      isLiveSynced: false,
      syncStatus: 'error',
      errorDetail: `${source}: ${msg}`,
    };
    onUpdate(latestSnapshot);
  };

  const attachHousehold = (householdId: string) => {
    if (activeHouseholdId === householdId) return;
    activeHouseholdId = householdId;
    clearHouseholdListeners();

    state = {
      activePeriod: DEFAULT_PERIOD_KEY,
      currency: 'IDR',
      categories: DEFAULT_CATEGORIES,
      transactions: [],
      budgets: [],
      targetPlan: [],
      monthlyHistory: [],
    };
    settled = {
      settings: false,
      transactions: false,
      budgets: false,
      history: false,
    };
    failed = {
      settings: false,
      transactions: false,
      budgets: false,
    };

    householdUnsubs.push(
      onSnapshot(
        doc(lazufinDb, 'households', householdId),
        (snap) => {
          failed.settings = false;
          settled.settings = true;
          if (snap.exists()) {
            const d = snap.data();
            state = {
              ...state,
              activePeriod: isValidPeriodKey(d.activePeriod)
                ? d.activePeriod.trim()
                : DEFAULT_PERIOD_KEY,
              currency: d.currency === 'USD' ? 'USD' : 'IDR',
              categories:
                Array.isArray(d.categories) && d.categories.length > 0
                  ? d.categories.map(String)
                  : DEFAULT_CATEGORIES,
            };
          }
          emitIfReady();
        },
        (err) => {
          failed.settings = true;
          handleListenerError('household', err);
        }
      )
    );

    // Must match LAZUFin's exact C4 query: orderBy('createdAt', 'desc'), limit(200)
    householdUnsubs.push(
      onSnapshot(
        query(
          collection(lazufinDb, 'households', householdId, 'transactions'),
          orderBy('createdAt', 'desc'),
          limit(200)
        ),
        (snap) => {
          failed.transactions = false;
          settled.transactions = true;
          state = {
            ...state,
            transactions: snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: String(d.id ?? docSnap.id),
                amount: Number(d.amount ?? 0),
                kind: d.kind === 'income' ? 'income' : 'expense',
                category: String(d.category ?? 'Lainnya'),
                periodKey: isValidPeriodKey(d.periodKey) ? d.periodKey.trim() : undefined,
              };
            }),
          };
          emitIfReady();
        },
        (err) => {
          failed.transactions = true;
          handleListenerError('transactions', err);
        }
      )
    );

    householdUnsubs.push(
      onSnapshot(
        query(collection(lazufinDb, 'households', householdId, 'budgets'), limit(30)),
        (snap) => {
          failed.budgets = false;
          settled.budgets = true;
          state = {
            ...state,
            budgets: snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: String(d.id ?? docSnap.id),
                name: String(d.name ?? ''),
                txCategoryMatch: Array.isArray(d.txCategoryMatch)
                  ? d.txCategoryMatch.map(String)
                  : [],
                limit: Number(d.limit ?? 0),
                baselineSpent: Number(d.baselineSpent ?? 0),
              };
            }),
          };
          emitIfReady();
        },
        (err) => {
          failed.budgets = true;
          handleListenerError('budgets', err);
        }
      )
    );

    householdUnsubs.push(
      onSnapshot(
        query(collection(lazufinDb, 'households', householdId, 'targetPlan'), limit(30)),
        (snap) => {
          state = {
            ...state,
            targetPlan: snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                category: String(d.category ?? ''),
                targetJan: Number(d.targetJan ?? 0),
              };
            }),
          };
          emitIfReady();
        },
        () => {
          // targetPlan is optional for Monthly Expense calculation
        }
      )
    );

    householdUnsubs.push(
      onSnapshot(
        query(collection(lazufinDb, 'households', householdId, 'monthlyHistory'), limit(60)),
        (snap) => {
          settled.history = true;
          if (!snap.empty) {
            state = {
              ...state,
              monthlyHistory: snap.docs.map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: String(d.id ?? docSnap.id),
                  shortLabel: String(d.shortLabel ?? ''),
                  period: String(d.period ?? ''),
                  expense: Number(d.expense ?? 0),
                  txCount: Number(d.txCount ?? 0),
                  manualOverride: Boolean(d.manualOverride),
                };
              }),
            };
          }
          emitIfReady();
        },
        (err) => {
          settled.history = true;
          console.warn('[LAZUFin Sync] monthlyHistory listener error:', err);
          emitIfReady();
        }
      )
    );
  };

  const unsubUser = onSnapshot(
    doc(lazufinDb, 'users', uid),
    (snap) => {
      if (disposed) return;
      if (!snap.exists()) {
        activeHouseholdId = null;
        clearHouseholdListeners();
        latestSnapshot = {
          ...getDefaultLazufinSnapshot(uid, 'not_linked'),
          isLiveSynced: false,
          syncStatus: 'not_linked',
        };
        onUpdate(latestSnapshot);
        return;
      }
      const householdId = snap.data()?.activeHouseholdId;
      if (typeof householdId === 'string' && /^[a-zA-Z0-9_-]+$/.test(householdId)) {
        attachHousehold(householdId);
      } else {
        activeHouseholdId = null;
        clearHouseholdListeners();
        latestSnapshot = {
          ...getDefaultLazufinSnapshot(uid, 'not_linked'),
          isLiveSynced: false,
          syncStatus: 'not_linked',
        };
        onUpdate(latestSnapshot);
      }
    },
    (err) => {
      handleListenerError('user', err);
    }
  );

  return () => {
    disposed = true;
    unsubUser();
    clearHouseholdListeners();
  };
}
