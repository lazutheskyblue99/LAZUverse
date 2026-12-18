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

function getCurrentPeriodKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const DEFAULT_PERIOD_KEY = getCurrentPeriodKey();
const LAZUFIN_CACHE_PREFIX = 'lazufin_overview_expense_cache_v4_';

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

const MONTH_NAME_TO_NUM: Record<string, number> = {
  januari: 1,
  january: 1,
  jan: 1,
  februari: 2,
  february: 2,
  feb: 2,
  maret: 3,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  june: 6,
  jun: 6,
  juli: 7,
  july: 7,
  jul: 7,
  agustus: 8,
  august: 8,
  agu: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  october: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  desember: 12,
  december: 12,
  des: 12,
  dec: 12,
};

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
  kind: 'income' | 'expense' | 'transfer';
  category: string;
  periodKey?: string;
}

interface LazufinBudget {
  id: string;
  name: string;
  txCategoryMatch: string[];
  limit: number;
  baselineSpent: number;
  reportedSpent: number;
}

interface LazufinTargetPlan {
  category: string;
  targetJan: number;
}

interface LazufinMonthHistory {
  id: string;
  shortLabel: string;
  period: string;
  periodKey?: string;
  expense: number;
  txCount: number;
  manualOverride?: boolean;
}

function isValidPeriodKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(val.trim());
}

function toPeriodKeyFromDate(date: Date): string | undefined {
  if (Number.isNaN(date.getTime())) return undefined;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function extractPeriodKey(val: unknown): string | undefined {
  if (val == null) return undefined;

  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = val < 1e12 ? val * 1000 : val;
    return toPeriodKeyFromDate(new Date(ms));
  }

  if (typeof val === 'object') {
    const maybeTs = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return toPeriodKeyFromDate(maybeTs.toDate());
      } catch {
        return undefined;
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      return toPeriodKeyFromDate(new Date(maybeTs.seconds * 1000));
    }
    return undefined;
  }

  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;

  // YYYY-MM or YYYY-M or YYYY-MM-DD...
  const isoMatch = /^(\d{4})-(\d{1,2})(?:-\d{1,2}|T|$)/.exec(trimmed);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    if (month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  // MonthName YYYY (e.g. "Desember 2026", "Des 2026", "April 2026")
  const namedMatch = /^([A-Za-z]+)\s+(\d{4})$/.exec(trimmed);
  if (namedMatch) {
    const monthNum = MONTH_NAME_TO_NUM[namedMatch[1].toLowerCase()];
    if (monthNum) {
      return `${namedMatch[2]}-${String(monthNum).padStart(2, '0')}`;
    }
  }

  // Fallback Date.parse for RFC/ISO timestamps
  if (trimmed.length >= 8 && /\d/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return toPeriodKeyFromDate(parsed);
    }
  }

  return undefined;
}

function parseNumericAmount(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.abs(val) : 0;
  }
  if (typeof val !== 'string') return 0;
  let cleaned = val.replace(/(?:rp|idr|\$|usd|\s)/gi, '').trim();
  if (!cleaned) return 0;
  cleaned = cleaned.replace(/^[+-]/, '');

  // Handle Indonesian thousand formatting like "11.727.898" or "11.727.898,50"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}

function extractTxKind(d: Record<string, unknown>): LazufinTx['kind'] {
  if (d.isIncome === true) return 'income';
  const raw = String(d.kind ?? d.type ?? d.txType ?? d.flow ?? '').trim().toLowerCase();
  if (raw === 'income' || raw === 'pemasukan' || raw === 'in' || raw === 'credit') {
    return 'income';
  }
  if (raw === 'transfer' || raw === 'mutasi') {
    return 'transfer';
  }
  return 'expense';
}

function extractTxPeriodKey(d: Record<string, unknown>): string | undefined {
  return (
    extractPeriodKey(d.periodKey) ??
    extractPeriodKey(d.monthKey) ??
    extractPeriodKey(d.period) ??
    extractPeriodKey(d.month) ??
    extractPeriodKey(d.date) ??
    extractPeriodKey(d.txDate) ??
    extractPeriodKey(d.transactionDate) ??
    extractPeriodKey(d.tanggal) ??
    extractPeriodKey(d.occurredAt) ??
    extractPeriodKey(d.createdAt) ??
    extractPeriodKey(d.timestamp) ??
    extractPeriodKey(d.updatedAt)
  );
}

function mapTransactionDoc(id: string, d: Record<string, unknown>): LazufinTx {
  return {
    id: String(d.id ?? id),
    amount: parseNumericAmount(d.amount ?? d.nominal ?? d.total ?? d.value ?? d.price ?? 0),
    kind: extractTxKind(d),
    category: String(d.category ?? d.categoryName ?? d.budgetCategory ?? d.budgetName ?? 'Lainnya'),
    periodKey: extractTxPeriodKey(d),
  };
}

function mapBudgetDoc(id: string, d: Record<string, unknown>): LazufinBudget {
  return {
    id: String(d.id ?? id),
    name: String(d.name ?? d.category ?? ''),
    txCategoryMatch: Array.isArray(d.txCategoryMatch) ? d.txCategoryMatch.map(String) : [],
    limit: parseNumericAmount(d.limit ?? d.target ?? 0),
    baselineSpent: parseNumericAmount(d.baselineSpent ?? d.baseline ?? 0),
    reportedSpent: parseNumericAmount(d.spent ?? d.totalSpent ?? d.currentSpent ?? d.used ?? 0),
  };
}

function mapHistoryDoc(id: string, d: Record<string, unknown>): LazufinMonthHistory {
  const periodStr = String(d.period ?? '');
  const shortStr = String(d.shortLabel ?? '');
  return {
    id: String(d.id ?? id),
    shortLabel: shortStr,
    period: periodStr,
    periodKey:
      extractPeriodKey(d.periodKey) ??
      extractPeriodKey(periodStr) ??
      extractPeriodKey(shortStr) ??
      extractPeriodKey(d.id ?? id),
    expense: parseNumericAmount(d.expense ?? d.totalExpense ?? d.pengeluaran ?? 0),
    txCount: Number(d.txCount ?? 0),
    manualOverride: Boolean(d.manualOverride),
  };
}

function extractHouseholdSummaryExpense(hhData: Record<string, unknown>): number {
  const summary =
    hhData.summary && typeof hhData.summary === 'object'
      ? (hhData.summary as Record<string, unknown>)
      : {};
  return parseNumericAmount(
    hhData.totalExpense ??
      hhData.monthlyExpense ??
      hhData.currentExpense ??
      hhData.pengeluaran ??
      hhData.expense ??
      summary.totalExpense ??
      summary.monthlyExpense ??
      summary.pengeluaran ??
      summary.expense ??
      0
  );
}

function resolveHouseholdActivePeriod(hhData: Record<string, unknown>): string {
  return (
    extractPeriodKey(hhData.activePeriod) ??
    extractPeriodKey(hhData.currentPeriod) ??
    extractPeriodKey(hhData.period) ??
    extractPeriodKey(hhData.activeMonth) ??
    getCurrentPeriodKey()
  );
}

function parsePeriodParts(periodKey: string): { year: number; monthIndex: number } {
  if (!isValidPeriodKey(periodKey)) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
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

function computeForPeriod(
  periodKey: string,
  state: {
    categories: string[];
    transactions: LazufinTx[];
    budgets: LazufinBudget[];
    monthlyHistory: LazufinMonthHistory[];
  }
): {
  computedExpense: number;
  txCount: number;
  activePeriodTitle: string;
  activeShortPeriod: string;
} {
  const activePeriodTitle = formatFullPeriod(periodKey);
  const activeShortPeriod = formatShortPeriod(periodKey);

  // Undated transactions fall back to the active period being evaluated
  const periodTxs = state.transactions.filter((tx) => {
    const k = isValidPeriodKey(tx.periodKey) ? tx.periodKey.trim() : periodKey;
    return k === periodKey;
  });

  const activeCategories = state.categories.filter(
    (c) => c.trim().length > 0 && c.trim().toLowerCase() !== 'pemasukan'
  );
  const activeCatSet = new Set(activeCategories.map((c) => c.trim().toLowerCase()));
  const usedBudgetIds = new Set<string>();

  // Pass 1: Exact category-name to budget-name matching (matches LAZUFin pass 1)
  const exactMatches = activeCategories.map((cat) => {
    const lower = cat.trim().toLowerCase();
    const match = state.budgets.find(
      (b) => !usedBudgetIds.has(b.id) && b.name.trim().toLowerCase() === lower
    );
    if (match) usedBudgetIds.add(match.id);
    return match;
  });

  // Pass 2: Match remaining categories via txCategoryMatch & aliases (matches LAZUFin pass 2)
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

  const unmatchedBudgetBaseline = state.budgets
    .filter((b) => !usedBudgetIds.has(b.id) && !isSavingsCategory(b.name))
    .reduce((sum, b) => sum + b.baselineSpent, 0);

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

  let computedExpense = Math.round(
    matchedCategorySpend + unmatchedBudgetBaseline + unmatchedExpenseSum
  );
  let txCount = periodTxs.filter((tx) => tx.kind === 'expense').length;

  const currentHistory = state.monthlyHistory.find(
    (m) =>
      m.periodKey === periodKey ||
      m.id === periodKey ||
      (m.id === 'm-12' && periodKey === '2026-12') ||
      m.period.trim().toLowerCase() === activePeriodTitle.toLowerCase() ||
      m.shortLabel.trim().toLowerCase() === activeShortPeriod.toLowerCase()
  );

  if (currentHistory?.manualOverride) {
    computedExpense = Math.round(currentHistory.expense);
    txCount = currentHistory.txCount || txCount;
  } else if (
    computedExpense === 0 &&
    currentHistory &&
    currentHistory.expense > 0
  ) {
    computedExpense = Math.round(currentHistory.expense);
    txCount = currentHistory.txCount || txCount;
  }

  return {
    computedExpense,
    txCount,
    activePeriodTitle,
    activeShortPeriod,
  };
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
  householdSummaryExpense?: number;
}): LazufinExpenseSnapshot {
  let effectivePeriodKey = isValidPeriodKey(state.activePeriod)
    ? state.activePeriod.trim()
    : getCurrentPeriodKey();

  let result = computeForPeriod(effectivePeriodKey, state);
  let resolvedSource = 'active-period';

  // Fallback 1: If target period summed to 0, check if expense transactions exist in another period
  if (result.computedExpense === 0 && state.transactions.length > 0) {
    const expensePeriods = Array.from(
      new Set(
        state.transactions
          .filter(
            (tx) =>
              tx.kind === 'expense' &&
              tx.amount > 0 &&
              isValidPeriodKey(tx.periodKey) &&
              !isSavingsCategory(tx.category)
          )
          .map((tx) => tx.periodKey as string)
      )
    ).sort();

    if (expensePeriods.length > 0) {
      const latestTxPeriod = expensePeriods[expensePeriods.length - 1];
      const altResult = computeForPeriod(latestTxPeriod, state);
      if (altResult.computedExpense > 0) {
        effectivePeriodKey = latestTxPeriod;
        result = altResult;
        resolvedSource = `latest-tx-period:${latestTxPeriod}`;
      }
    }
  }

  // Fallback 2: If still 0, check direct budget reportedSpent (`spent` / `totalSpent` / `used`)
  if (result.computedExpense === 0) {
    const budgetReportedSum = Math.round(
      state.budgets
        .filter((b) => !isSavingsCategory(b.name))
        .reduce((sum, b) => sum + b.reportedSpent, 0)
    );
    if (budgetReportedSum > 0) {
      result = {
        ...result,
        computedExpense: budgetReportedSum,
      };
      resolvedSource = 'budgets-reported-spent';
    }
  }

  // Fallback 3: If still 0, check any non-zero monthlyHistory entry (preferring latest period)
  if (result.computedExpense === 0 && state.monthlyHistory.length > 0) {
    const nonZeroHistory = state.monthlyHistory
      .filter((m) => m.expense > 0)
      .sort((a, b) => (a.periodKey || a.id).localeCompare(b.periodKey || b.id));
    if (nonZeroHistory.length > 0) {
      const latestHist = nonZeroHistory[nonZeroHistory.length - 1];
      if (latestHist.periodKey && isValidPeriodKey(latestHist.periodKey)) {
        effectivePeriodKey = latestHist.periodKey;
      }
      result = {
        computedExpense: Math.round(latestHist.expense),
        txCount: latestHist.txCount || result.txCount,
        activePeriodTitle: latestHist.period || formatFullPeriod(effectivePeriodKey),
        activeShortPeriod: latestHist.shortLabel || formatShortPeriod(effectivePeriodKey),
      };
      resolvedSource = `monthly-history:${effectivePeriodKey}`;
    }
  }

  // Fallback 4: Direct expense summary fields on the household document
  if (
    result.computedExpense === 0 &&
    typeof state.householdSummaryExpense === 'number' &&
    state.householdSummaryExpense > 0
  ) {
    result = {
      ...result,
      computedExpense: Math.round(state.householdSummaryExpense),
    };
    resolvedSource = 'household-summary';
  }

  // Fallback 5: Sum all expense transactions regardless of category filter if still 0
  if (result.computedExpense === 0 && state.transactions.length > 0) {
    const allExpensesSum = Math.round(
      state.transactions
        .filter((tx) => tx.kind === 'expense' && tx.amount > 0)
        .reduce((sum, tx) => sum + tx.amount, 0)
    );
    if (allExpensesSum > 0) {
      result = {
        ...result,
        computedExpense: allExpensesSum,
        txCount: state.transactions.filter((tx) => tx.kind === 'expense').length,
      };
      resolvedSource = 'all-expense-txs';
    }
  }

  const prevPeriodKey = getPreviousPeriodKey(effectivePeriodKey);
  const prevPeriodTitle = formatFullPeriod(prevPeriodKey).toLowerCase();
  const prevShortTitle = formatShortPeriod(prevPeriodKey).toLowerCase();
  const prevHistory = state.monthlyHistory.find(
    (m) =>
      m.periodKey === prevPeriodKey ||
      m.id === prevPeriodKey ||
      m.period.trim().toLowerCase() === prevPeriodTitle ||
      m.shortLabel.trim().toLowerCase() === prevShortTitle
  );
  const prevMonthExpense =
    prevHistory && prevHistory.expense > 0
      ? Math.round(prevHistory.expense)
      : LAZUFIN_MONTHLY_EXPENSE.prevMonthExpense;

  const deltaPct =
    prevMonthExpense > 0
      ? Math.round(((result.computedExpense - prevMonthExpense) / prevMonthExpense) * 100)
      : 0;

  console.info('[LAZUFin Sync] diagnostics', {
    householdId: state.householdId,
    periodKey: effectivePeriodKey,
    txDocs: state.transactions.length,
    budgetDocs: state.budgets.length,
    historyDocs: state.monthlyHistory.length,
    computedExpense: result.computedExpense,
    source: resolvedSource,
  });

  return {
    period: result.activePeriodTitle,
    shortPeriod: result.activeShortPeriod,
    totalExpense: result.computedExpense,
    prevMonthExpense,
    deltaPct,
    txCount: result.txCount,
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

function resolveHouseholdIdFromUserDoc(userData: Record<string, unknown> | undefined): string | null {
  if (!userData) return null;
  const candidate =
    userData.activeHouseholdId ?? userData.householdId ?? userData.defaultHouseholdId;
  if (typeof candidate === 'string' && /^[a-zA-Z0-9_-]+$/.test(candidate.trim())) {
    return candidate.trim();
  }
  return null;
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
    const householdId = resolveHouseholdIdFromUserDoc(userSnap.data());
    if (!householdId) {
      return {
        ...getDefaultLazufinSnapshot(uid, 'not_linked'),
        isLiveSynced: false,
        syncStatus: 'not_linked',
      };
    }

    const [hhSnap, orderedTxSnap, budgetSnap, targetSnap, historySnap] = await Promise.all([
      getDocFromServer(doc(lazufinDb, 'households', householdId)),
      getDocsFromServer(
        query(
          collection(lazufinDb, 'households', householdId, 'transactions'),
          orderBy('createdAt', 'desc'),
          limit(200)
        )
      ).catch(() => null),
      getDocsFromServer(query(collection(lazufinDb, 'households', householdId, 'budgets'), limit(30))),
      getDocsFromServer(
        query(collection(lazufinDb, 'households', householdId, 'targetPlan'), limit(30))
      ).catch(() => null),
      getDocsFromServer(
        query(collection(lazufinDb, 'households', householdId, 'monthlyHistory'), limit(60))
      ).catch(() => null),
    ]);

    // Merge unordered docs if ordered query returned < 200 docs (recovers docs missing createdAt)
    const txDocMap = new Map<string, Record<string, unknown>>();
    if (orderedTxSnap) {
      orderedTxSnap.docs.forEach((docSnap) => {
        txDocMap.set(docSnap.id, docSnap.data() as Record<string, unknown>);
      });
    }
    if (txDocMap.size < 200) {
      const unorderedTxSnap = await getDocsFromServer(
        query(collection(lazufinDb, 'households', householdId, 'transactions'), limit(200))
      ).catch(() => null);
      if (unorderedTxSnap) {
        unorderedTxSnap.docs.forEach((docSnap) => {
          if (!txDocMap.has(docSnap.id)) {
            txDocMap.set(docSnap.id, docSnap.data() as Record<string, unknown>);
          }
        });
      }
    }

    const hhData = (hhSnap.exists() ? hhSnap.data() : {}) as Record<string, unknown>;

    // Optional fallback subcollection `expenses` if `transactions` has 0 docs
    let extraExpenseDocs: LazufinTx[] = [];
    if (txDocMap.size === 0) {
      const expensesSubSnap = await getDocsFromServer(
        query(collection(lazufinDb, 'households', householdId, 'expenses'), limit(200))
      ).catch(() => null);
      if (expensesSubSnap && !expensesSubSnap.empty) {
        extraExpenseDocs = expensesSubSnap.docs.map((docSnap) =>
          mapTransactionDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
      }
    }

    const embeddedTxs = Array.isArray(hhData.transactions)
      ? (hhData.transactions as Array<Record<string, unknown>>).map((item, idx) =>
          mapTransactionDoc(String(item.id ?? `embedded-${idx}`), item)
        )
      : [];

    const mappedTransactions =
      txDocMap.size > 0
        ? Array.from(txDocMap.entries()).map(([id, data]) => mapTransactionDoc(id, data))
        : extraExpenseDocs.length > 0
          ? extraExpenseDocs
          : embeddedTxs;

    const embeddedBudgets = Array.isArray(hhData.budgets)
      ? (hhData.budgets as Array<Record<string, unknown>>).map((item, idx) =>
          mapBudgetDoc(String(item.id ?? `embedded-b-${idx}`), item)
        )
      : [];

    const mappedBudgets =
      !budgetSnap.empty
        ? budgetSnap.docs.map((docSnap) =>
            mapBudgetDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
          )
        : embeddedBudgets;

    const embeddedHistory = Array.isArray(hhData.monthlyHistory)
      ? (hhData.monthlyHistory as Array<Record<string, unknown>>).map((item, idx) =>
          mapHistoryDoc(String(item.id ?? `embedded-h-${idx}`), item)
        )
      : [];

    const mappedHistory =
      historySnap && !historySnap.empty
        ? historySnap.docs.map((docSnap) =>
            mapHistoryDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
          )
        : embeddedHistory;

    const computed = computeLazufinExpense({
      householdId,
      activePeriod: resolveHouseholdActivePeriod(hhData),
      currency: hhData.currency === 'USD' ? 'USD' : 'IDR',
      categories:
        Array.isArray(hhData.categories) && hhData.categories.length > 0
          ? hhData.categories.map(String)
          : DEFAULT_CATEGORIES,
      transactions: mappedTransactions,
      budgets: mappedBudgets,
      targetPlan: targetSnap
        ? targetSnap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              category: String(d.category ?? ''),
              targetJan: Number(d.targetJan ?? 0),
            };
          })
        : [],
      monthlyHistory: mappedHistory,
      householdSummaryExpense: extractHouseholdSummaryExpense(hhData),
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
  let unorderedTxUnsub: (() => void) | null = null;
  let latestSnapshot = getDefaultLazufinSnapshot(uid, 'connecting');

  onUpdate(latestSnapshot);

  const clearUnorderedTxListener = () => {
    if (unorderedTxUnsub) {
      unorderedTxUnsub();
      unorderedTxUnsub = null;
    }
  };

  const clearHouseholdListeners = () => {
    clearUnorderedTxListener();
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
    householdSummaryExpense: 0,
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

  let fallbackProbedForHousehold = false;
  let attachFallbackFn: (() => void) | null = null;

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
    if (computed.totalExpense === 0 && !fallbackProbedForHousehold && attachFallbackFn) {
      fallbackProbedForHousehold = true;
      attachFallbackFn();
    }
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
    fallbackProbedForHousehold = false;
    clearHouseholdListeners();

    state = {
      activePeriod: getCurrentPeriodKey(),
      currency: 'IDR',
      categories: DEFAULT_CATEGORIES,
      transactions: [],
      budgets: [],
      targetPlan: [],
      monthlyHistory: [],
      householdSummaryExpense: 0,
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

    let embeddedTxs: LazufinTx[] = [];
    let embeddedBudgets: LazufinBudget[] = [];
    let embeddedHistory: LazufinMonthHistory[] = [];
    let subcollectionHasTxs = false;
    let subcollectionHasBudgets = false;
    let subcollectionHasHistory = false;
    let orderedTxList: LazufinTx[] = [];

    householdUnsubs.push(
      onSnapshot(
        doc(lazufinDb, 'households', householdId),
        (snap) => {
          failed.settings = false;
          settled.settings = true;
          if (snap.exists()) {
            const d = snap.data() as Record<string, unknown>;
            embeddedTxs = Array.isArray(d.transactions)
              ? (d.transactions as Array<Record<string, unknown>>).map((item, idx) =>
                  mapTransactionDoc(String(item.id ?? `embedded-${idx}`), item)
                )
              : [];
            embeddedBudgets = Array.isArray(d.budgets)
              ? (d.budgets as Array<Record<string, unknown>>).map((item, idx) =>
                  mapBudgetDoc(String(item.id ?? `embedded-b-${idx}`), item)
                )
              : [];
            embeddedHistory = Array.isArray(d.monthlyHistory)
              ? (d.monthlyHistory as Array<Record<string, unknown>>).map((item, idx) =>
                  mapHistoryDoc(String(item.id ?? `embedded-h-${idx}`), item)
                )
              : [];

            state = {
              ...state,
              activePeriod: resolveHouseholdActivePeriod(d),
              currency: d.currency === 'USD' ? 'USD' : 'IDR',
              categories:
                Array.isArray(d.categories) && d.categories.length > 0
                  ? d.categories.map(String)
                  : DEFAULT_CATEGORIES,
              householdSummaryExpense: extractHouseholdSummaryExpense(d),
              transactions: subcollectionHasTxs ? state.transactions : embeddedTxs,
              budgets: subcollectionHasBudgets ? state.budgets : embeddedBudgets,
              monthlyHistory: subcollectionHasHistory ? state.monthlyHistory : embeddedHistory,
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

    const attachUnorderedFallback = () => {
      if (unorderedTxUnsub || disposed) return;
      unorderedTxUnsub = onSnapshot(
        query(collection(lazufinDb, 'households', householdId, 'transactions'), limit(200)),
        async (fallbackSnap) => {
          if (disposed) return;
          failed.transactions = false;
          settled.transactions = true;

          const mergedMap = new Map<string, LazufinTx>();
          orderedTxList.forEach((tx) => mergedMap.set(tx.id, tx));
          fallbackSnap.docs.forEach((docSnap) => {
            const mapped = mapTransactionDoc(
              docSnap.id,
              docSnap.data() as Record<string, unknown>
            );
            if (!mergedMap.has(mapped.id)) {
              mergedMap.set(mapped.id, mapped);
            }
          });

          if (mergedMap.size === 0 && embeddedTxs.length === 0) {
            const expensesSubSnap = await getDocsFromServer(
              query(collection(lazufinDb, 'households', householdId, 'expenses'), limit(200))
            ).catch(() => null);
            if (expensesSubSnap && !expensesSubSnap.empty) {
              expensesSubSnap.docs.forEach((docSnap) => {
                const mapped = mapTransactionDoc(
                  docSnap.id,
                  docSnap.data() as Record<string, unknown>
                );
                mergedMap.set(mapped.id, mapped);
              });
            }
          }

          subcollectionHasTxs = mergedMap.size > 0;
          state = {
            ...state,
            transactions: mergedMap.size > 0 ? Array.from(mergedMap.values()) : embeddedTxs,
          };
          emitIfReady();
        },
        () => {
          if (disposed) return;
          settled.transactions = true;
          state = {
            ...state,
            transactions: orderedTxList.length > 0 ? orderedTxList : embeddedTxs,
          };
          emitIfReady();
        }
      );
    };

    attachFallbackFn = attachUnorderedFallback;

    householdUnsubs.push(
      onSnapshot(
        query(
          collection(lazufinDb, 'households', householdId, 'transactions'),
          orderBy('createdAt', 'desc'),
          limit(200)
        ),
        (snap) => {
          failed.transactions = false;
          orderedTxList = snap.docs.map((docSnap) =>
            mapTransactionDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
          );
          if (!snap.empty) {
            settled.transactions = true;
            subcollectionHasTxs = true;
            state = {
              ...state,
              transactions: orderedTxList,
            };
            emitIfReady();
          } else {
            subcollectionHasTxs = false;
            attachUnorderedFallback();
          }
        },
        (err) => {
          console.warn('[LAZUFin Sync] ordered transactions listener error, falling back:', err);
          attachUnorderedFallback();
        }
      )
    );

    householdUnsubs.push(
      onSnapshot(
        query(collection(lazufinDb, 'households', householdId, 'budgets'), limit(30)),
        (snap) => {
          failed.budgets = false;
          settled.budgets = true;
          subcollectionHasBudgets = !snap.empty;
          state = {
            ...state,
            budgets: !snap.empty
              ? snap.docs.map((docSnap) =>
                  mapBudgetDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
                )
              : embeddedBudgets,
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
          subcollectionHasHistory = !snap.empty;
          if (!snap.empty) {
            state = {
              ...state,
              monthlyHistory: snap.docs.map((docSnap) =>
                mapHistoryDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
              ),
            };
          } else {
            state = {
              ...state,
              monthlyHistory: embeddedHistory,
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
      const householdId = resolveHouseholdIdFromUserDoc(snap.data());
      if (householdId) {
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
