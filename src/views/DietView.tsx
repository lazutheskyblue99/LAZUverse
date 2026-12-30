import { useEffect, useMemo, useRef, useState } from 'react';
import { FoodAgentBar } from '../components/FoodAgentBar';
import { FoodLogTable } from '../components/FoodLogTable';
import { useLazu } from '../context/LazuContext';
import {
  formatShortDateFromKey,
  getLocalDateKey,
  parseLocalDateKey,
} from '../data/defaults';
import type { EstimatedFoodItem } from '../types/foodAgent';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const MONTH_NAMES_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface DailyDietRecord {
  dateKey: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  waterLiters: number;
  source: 'dietLogs' | 'history' | 'live';
}

function getMondayOfDate(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const dow = d.getDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + offset);
  return d;
}

function parseKcalNumber(raw: string): number {
  const cleaned = raw.replace(/[.,\s]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

function formatLiters(val: number): string {
  return val > 0 ? `${Number(val.toFixed(2))}L` : '0';
}

function formatCompactDayMonth(dt: Date): string {
  return `${dt.getDate()}/${dt.getMonth() + 1}`;
}

function formatWeekdayShortDate(dateKey: string): string {
  const dt = parseLocalDateKey(dateKey);
  if (!dt) return dateKey;
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: '2-digit',
  });
}

export function DietHero({
  quickOpen,
  onToggleQuick,
  onFocusAgent,
}: {
  quickOpen: boolean;
  onToggleQuick: () => void;
  onFocusAgent?: () => void;
}) {
  const { isMobilePreview } = useLazu();
  return (
    <section
      className={`max-w-[1200px] mx-auto ${
        isMobilePreview
          ? 'px-4 pt-2 flex-col items-start gap-3'
          : 'px-4 md:px-6 lg:px-8 pt-2 md:pt-6 flex-col md:flex-row md:items-end justify-between gap-3 md:gap-4'
      } flex`}
    >
      <div className="flex flex-col gap-1">
        <h1
          className={`font-display ${
            isMobilePreview ? 'text-headline-lg' : 'text-headline-lg md:text-display-lg'
          } text-light-on-primary text-balance`}
        >
          LAZUEat
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Track daily calories, macros, and hydration by actual date across weekly, monthly, and yearly history.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {onFocusAgent && (
          <button
            type="button"
            onClick={onFocusAgent}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-light-surface-container-lowest/15 text-light-on-primary border border-light-surface-container-lowest/30 hover:bg-light-surface-container-lowest/25 transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              auto_awesome
            </span>
            <span className="font-label text-label-lg">AI Input</span>
          </button>
        )}
        <button
          type="button"
          aria-expanded={quickOpen}
          onClick={onToggleQuick}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            tune
          </span>
          <span className="font-label text-label-lg">Quick Input</span>
        </button>
      </div>
    </section>
  );
}

export function DietView({
  quickOpen,
  onCloseQuick,
  agentFocusSignal = 0,
}: {
  quickOpen: boolean;
  onCloseQuick: () => void;
  agentFocusSignal?: number;
}) {
  const {
    hub,
    dietLogs,
    foodLogs,
    activityHistory,
    updateDietDayEntry,
    saveAiFoodEstimate,
    updateFoodLog,
    syncDayTotalsFromFoodLogs,
    deleteFoodLog,
    addWaterGlass,
    isMobilePreview,
    todayDateKey,
  } = useLazu();

  const todayKey = todayDateKey;
  const nowDate = useMemo(() => parseLocalDateKey(todayKey) ?? new Date(), [todayKey]);
  const currentYear = Number(todayKey.slice(0, 4)) || nowDate.getFullYear();
  const currentMonthIdx = nowDate.getMonth();

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [calRange, setCalRange] = useState<'week' | 'month' | 'year'>('week');
  const [calWeekOffset, setCalWeekOffset] = useState<number>(0);
  const [calMonthOffset, setCalMonthOffset] = useState<number>(0);

  const [hydRange, setHydRange] = useState<'week' | 'month' | 'year'>('week');
  const [hydWeekOffset, setHydWeekOffset] = useState<number>(0);
  const [hydMonthOffset, setHydMonthOffset] = useState<number>(0);

  const [macroRange, setMacroRange] = useState<'week' | 'month' | 'year'>('week');
  const [macroWeekOffset, setMacroWeekOffset] = useState<number>(0);
  const [macroMonthOffset, setMacroMonthOffset] = useState<number>(0);
  const [macroFocus, setMacroFocus] = useState<'all' | 'protein' | 'carbs' | 'fats'>('all');

  const [historyFilter, setHistoryFilter] = useState<'week' | 'month' | 'all'>('week');
  const [foodLogDate, setFoodLogDate] = useState<string>(todayKey);

  const prevCurrentYearRef = useRef<number>(currentYear);
  const prevTodayKeyRef = useRef<string>(todayKey);

  // Quick Input form state
  const [dateInput, setDateInput] = useState(todayKey);
  const [calInput, setCalInput] = useState('0');
  const [proInput, setProInput] = useState('0');
  const [carbInput, setCarbInput] = useState('0');
  const [fatInput, setFatInput] = useState('0');
  const [waterInput, setWaterInput] = useState('0');

  // Inline history edit state
  const [editingDateKey, setEditingDateKey] = useState<string | null>(null);
  const [editDateVal, setEditDateVal] = useState(todayKey);
  const [editCalVal, setEditCalVal] = useState('0');
  const [editProVal, setEditProVal] = useState('0');
  const [editCarbVal, setEditCarbVal] = useState('0');
  const [editFatVal, setEditFatVal] = useState('0');
  const [editWaterVal, setEditWaterVal] = useState('0');
  const [savingEdit, setSavingEdit] = useState(false);

  // Real-time year & day rollover
  useEffect(() => {
    if (prevCurrentYearRef.current !== currentYear) {
      prevCurrentYearRef.current = currentYear;
      setSelectedYear(currentYear);
    }
  }, [currentYear]);

  useEffect(() => {
    if (prevTodayKeyRef.current !== todayKey) {
      const oldToday = prevTodayKeyRef.current;
      prevTodayKeyRef.current = todayKey;
      setDateInput((prev) => (prev === oldToday ? todayKey : prev));
      setFoodLogDate((prev) => (prev === oldToday ? todayKey : prev));
    }
  }, [todayKey]);

  // Unified daily diet map:
  // 1) Authoritative per-date `dietLogs` docs (never shifted by access date)
  // 2) Fallback read-only recovery from `activityHistory` ONLY for dates absent from `dietLogs`
  // 3) Live `hub` values ONLY when `hub.nutritionDate`/`hub.hydrationDate` matches `todayKey`
  const dailyDietMap = useMemo(() => {
    const map = new Map<string, DailyDietRecord>();
    const authoritativeDates = new Set<string>();

    for (const log of dietLogs) {
      if (!ISO_DATE_RE.test(log.dateKey)) continue;
      authoritativeDates.add(log.dateKey);
      map.set(log.dateKey, {
        dateKey: log.dateKey,
        calories: Math.max(0, Math.round(log.calories)),
        protein: Math.max(0, Math.round(log.protein)),
        carbs: Math.max(0, Math.round(log.carbs)),
        fats: Math.max(0, Math.round(log.fats)),
        waterLiters: Math.max(0, Math.round(log.waterLiters * 100) / 100),
        source: 'dietLogs',
      });
    }

    const histNutLatestTs = new Map<string, number>();

    for (const entry of activityHistory) {
      if (entry.module !== 'LAZUEat') continue;
      if (!ISO_DATE_RE.test(entry.dateKey)) continue;
      if (authoritativeDates.has(entry.dateKey)) continue;

      const actionLower = entry.action.toLowerCase();
      const titleLower = entry.title.toLowerCase();
      const ts = Number.isFinite(entry.timestampMs) ? entry.timestampMs : 0;

      const existing = map.get(entry.dateKey) || {
        dateKey: entry.dateKey,
        calories: 0,
        protein: 0,
        carbs: 0,
        fats: 0,
        waterLiters: 0,
        source: 'history' as const,
      };

      let updated = false;

      const isNutritionEntry =
        actionLower.includes('nutrition') ||
        actionLower.includes('koreksi') ||
        titleLower.includes('kalori') ||
        titleLower.includes('kcal');

      if (isNutritionEntry) {
        const kcalMatch =
          entry.title.match(/([0-9][0-9.,]*)\s*kcal\b/i) ||
          entry.details.match(/([0-9][0-9.,]*)\s*kcal\b/i);
        if (kcalMatch) {
          const prevTs = histNutLatestTs.get(entry.dateKey) ?? -1;
          if (ts >= prevTs) {
            histNutLatestTs.set(entry.dateKey, ts);
            const proMatch = entry.details.match(/(?:Protein|P)\s+([0-9]+)\s*g\b/i);
            const carbMatch = entry.details.match(/(?:Carbs|C)\s+([0-9]+)\s*g\b/i);
            const fatMatch = entry.details.match(/(?:Fats|F)\s+([0-9]+)\s*g\b/i);
            existing.calories = parseKcalNumber(kcalMatch[1]);
            existing.protein = proMatch ? Number(proMatch[1]) : 0;
            existing.carbs = carbMatch ? Number(carbMatch[1]) : 0;
            existing.fats = fatMatch ? Number(fatMatch[1]) : 0;
            updated = true;
          }
        }
      }

      const isHydrationEntry =
        actionLower.includes('hydration') ||
        actionLower.includes('koreksi') ||
        titleLower.includes('minum');

      if (isHydrationEntry) {
        const waterMatch =
          entry.title.match(/([0-9]+(?:\.[0-9]+)?)\s*L\b/i) ||
          entry.details.match(/([0-9]+(?:\.[0-9]+)?)\s*L\b/i);
        if (waterMatch) {
          const liters = Math.max(0, Math.round(Number(waterMatch[1]) * 100) / 100);
          if (Number.isFinite(liters) && liters > existing.waterLiters) {
            existing.waterLiters = liters;
            updated = true;
          }
        }
      }

      if (updated || map.has(entry.dateKey)) {
        map.set(entry.dateKey, existing);
      }
    }

    // Include live hub summary ONLY for todayKey when dietLogs doesn't have today's doc yet
    if (!authoritativeDates.has(todayKey)) {
      const hasLiveNutToday =
        hub.nutritionDate === todayKey &&
        (hub.calories > 0 || hub.protein > 0 || hub.carbs > 0 || hub.fats > 0);
      const hasLiveWaterToday = hub.hydrationDate === todayKey && hub.waterLiters > 0;
      if (hasLiveNutToday || hasLiveWaterToday) {
        const prev = map.get(todayKey) || {
          dateKey: todayKey,
          calories: 0,
          protein: 0,
          carbs: 0,
          fats: 0,
          waterLiters: 0,
          source: 'live' as const,
        };
        map.set(todayKey, {
          ...prev,
          ...(hasLiveNutToday
            ? {
                calories: Math.max(0, Math.round(hub.calories)),
                protein: Math.max(0, Math.round(hub.protein)),
                carbs: Math.max(0, Math.round(hub.carbs)),
                fats: Math.max(0, Math.round(hub.fats)),
              }
            : {}),
          ...(hasLiveWaterToday
            ? { waterLiters: Math.max(0, Math.round(hub.waterLiters * 100) / 100) }
            : {}),
        });
      }
    }

    return map;
  }, [activityHistory, dietLogs, hub, todayKey]);

  const todayRecord = dailyDietMap.get(todayKey);
  const todayCalories = todayRecord?.calories ?? 0;
  const todayProtein = todayRecord?.protein ?? 0;
  const todayCarbs = todayRecord?.carbs ?? 0;
  const todayFats = todayRecord?.fats ?? 0;
  const todayWater = todayRecord?.waterLiters ?? 0;

  // Keep Quick Input fields synced when dateInput or saved map changes
  useEffect(() => {
    const rec = dailyDietMap.get(dateInput);
    setCalInput(String(rec?.calories ?? 0));
    setProInput(String(rec?.protein ?? 0));
    setCarbInput(String(rec?.carbs ?? 0));
    setFatInput(String(rec?.fats ?? 0));
    setWaterInput(String(rec?.waterLiters ?? 0));
  }, [dateInput, dailyDietMap]);

  const handleQuickDateChange = (nextDate: string) => {
    setDateInput(nextDate);
    const rec = dailyDietMap.get(nextDate);
    setCalInput(String(rec?.calories ?? 0));
    setProInput(String(rec?.protein ?? 0));
    setCarbInput(String(rec?.carbs ?? 0));
    setFatInput(String(rec?.fats ?? 0));
    setWaterInput(String(rec?.waterLiters ?? 0));
  };

  const todayShortLabel = formatShortDateFromKey(todayKey);
  const quickInputShortLabel = formatShortDateFromKey(dateInput);

  const pct = Math.round((todayCalories / Math.max(1, hub.calorieTarget)) * 100);
  const remaining = hub.calorieTarget - todayCalories;
  const glassesCount = Math.min(10, Math.round(todayWater / 0.25));

  // Years with recorded LAZUEat data plus real-time running year
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    dailyDietMap.forEach((rec, key) => {
      if (
        rec.calories > 0 ||
        rec.protein > 0 ||
        rec.carbs > 0 ||
        rec.fats > 0 ||
        rec.waterLiters > 0
      ) {
        const yr = Number(key.slice(0, 4));
        if (yr >= 2000 && yr <= 2100) years.add(yr);
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, dailyDietMap]);

  const activeYearlyYear = availableYears.includes(selectedYear) ? selectedYear : currentYear;
  const isViewingCurrentYear = activeYearlyYear === currentYear;

  // Calorie Balance Views: Weekly / Monthly / Yearly
  const calWeekView = useMemo(() => {
    const start = getMondayOfDate(nowDate);
    start.setDate(start.getDate() + calWeekOffset * 7);
    const bars = WEEK_DAY_LABELS.map((day, idx) => {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
      const key = getLocalDateKey(dt);
      const rec = dailyDietMap.get(key);
      const kcal = rec?.calories ?? 0;
      const height =
        kcal > 0
          ? Math.min(100, Math.max(12, Math.round((kcal / Math.max(1, hub.calorieTarget)) * 100)))
          : 0;
      return {
        day,
        key,
        dateShort: formatCompactDayMonth(dt),
        kcal,
        height,
        isToday: key === todayKey,
        tone:
          kcal === 0
            ? ('empty' as const)
            : kcal <= hub.calorieTarget
              ? ('success' as const)
              : ('primary' as const),
      };
    });
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const total = bars.reduce((s, b) => s + b.kcal, 0);
    const active = bars.filter((b) => b.kcal > 0);
    return {
      title: `${formatShortDateFromKey(getLocalDateKey(start))} – ${formatShortDateFromKey(getLocalDateKey(end))} ${end.getFullYear()}`,
      bars,
      total,
      avg: active.length > 0 ? Math.round(total / active.length) : 0,
    };
  }, [calWeekOffset, dailyDietMap, hub.calorieTarget, nowDate, todayKey]);

  const calMonthView = useMemo(() => {
    const target = new Date(nowDate.getFullYear(), nowDate.getMonth() + calMonthOffset, 1, 12, 0, 0, 0);
    const year = target.getFullYear();
    const monthIdx = target.getMonth();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const bars = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const kcal = dailyDietMap.get(key)?.calories ?? 0;
      const height =
        kcal > 0
          ? Math.min(100, Math.max(10, Math.round((kcal / Math.max(1, hub.calorieTarget)) * 100)))
          : 0;
      return {
        label: String(dayNum),
        key,
        kcal,
        height,
        isToday: key === todayKey,
        tone:
          kcal === 0
            ? ('empty' as const)
            : kcal <= hub.calorieTarget
              ? ('success' as const)
              : ('primary' as const),
      };
    });
    const total = bars.reduce((s, b) => s + b.kcal, 0);
    const active = bars.filter((b) => b.kcal > 0);
    return {
      title: `${MONTH_NAMES_FULL[monthIdx]} ${year}`,
      bars,
      total,
      avg: active.length > 0 ? Math.round(total / active.length) : 0,
    };
  }, [calMonthOffset, dailyDietMap, hub.calorieTarget, nowDate, todayKey]);

  const calYearView = useMemo(() => {
    const bars = MONTH_LABELS.map((month, idx) => {
      const prefix = `${activeYearlyYear}-${String(idx + 1).padStart(2, '0')}-`;
      const values: number[] = [];
      dailyDietMap.forEach((rec, key) => {
        if (key.startsWith(prefix) && rec.calories > 0) values.push(rec.calories);
      });
      const avgKcal =
        values.length > 0 ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : 0;
      const height =
        avgKcal > 0
          ? Math.min(100, Math.max(12, Math.round((avgKcal / Math.max(1, hub.calorieTarget)) * 100)))
          : 0;
      const isCurrent = isViewingCurrentYear && idx === currentMonthIdx;
      return {
        month,
        kcal: avgKcal,
        daysCount: values.length,
        height,
        isCurrent,
        tone: isCurrent
          ? ('current' as const)
          : avgKcal > 0 && avgKcal <= hub.calorieTarget
            ? ('success' as const)
            : ('primary' as const),
      };
    });
    const active = bars.filter((b) => b.kcal > 0);
    const avg =
      active.length > 0
        ? Math.round(active.reduce((s, b) => s + b.kcal, 0) / active.length)
        : 0;
    return { bars, avg };
  }, [activeYearlyYear, currentMonthIdx, dailyDietMap, hub.calorieTarget, isViewingCurrentYear]);

  // Hydration Views: Weekly / Monthly / Yearly
  const hydWeekView = useMemo(() => {
    const start = getMondayOfDate(nowDate);
    start.setDate(start.getDate() + hydWeekOffset * 7);
    const bars = WEEK_DAY_LABELS.map((day, idx) => {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
      const key = getLocalDateKey(dt);
      const liters = dailyDietMap.get(key)?.waterLiters ?? 0;
      const height = liters > 0 ? Math.min(100, Math.max(12, Math.round((liters / 2.5) * 100))) : 0;
      return {
        day,
        key,
        dateShort: formatCompactDayMonth(dt),
        liters,
        height,
        isToday: key === todayKey,
        tone:
          liters >= 2.5
            ? ('success' as const)
            : key === todayKey
              ? ('primary' as const)
              : ('tertiary' as const),
      };
    });
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const total = Math.round(bars.reduce((s, b) => s + b.liters, 0) * 100) / 100;
    const active = bars.filter((b) => b.liters > 0);
    return {
      title: `${formatShortDateFromKey(getLocalDateKey(start))} – ${formatShortDateFromKey(getLocalDateKey(end))} ${end.getFullYear()}`,
      bars,
      total,
      avg: active.length > 0 ? Math.round((total / active.length) * 100) / 100 : 0,
    };
  }, [dailyDietMap, hydWeekOffset, nowDate, todayKey]);

  const hydMonthView = useMemo(() => {
    const target = new Date(nowDate.getFullYear(), nowDate.getMonth() + hydMonthOffset, 1, 12, 0, 0, 0);
    const year = target.getFullYear();
    const monthIdx = target.getMonth();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const bars = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const liters = dailyDietMap.get(key)?.waterLiters ?? 0;
      const height = liters > 0 ? Math.min(100, Math.max(10, Math.round((liters / 2.5) * 100))) : 0;
      return {
        label: String(dayNum),
        key,
        liters,
        height,
        isToday: key === todayKey,
        tone:
          liters >= 2.5
            ? ('success' as const)
            : key === todayKey
              ? ('primary' as const)
              : ('tertiary' as const),
      };
    });
    const total = Math.round(bars.reduce((s, b) => s + b.liters, 0) * 100) / 100;
    const active = bars.filter((b) => b.liters > 0);
    return {
      title: `${MONTH_NAMES_FULL[monthIdx]} ${year}`,
      bars,
      total,
      avg: active.length > 0 ? Math.round((total / active.length) * 100) / 100 : 0,
    };
  }, [dailyDietMap, hydMonthOffset, nowDate, todayKey]);

  const hydYearView = useMemo(() => {
    const bars = MONTH_LABELS.map((month, idx) => {
      const prefix = `${activeYearlyYear}-${String(idx + 1).padStart(2, '0')}-`;
      const values: number[] = [];
      dailyDietMap.forEach((rec, key) => {
        if (key.startsWith(prefix) && rec.waterLiters > 0) values.push(rec.waterLiters);
      });
      const avgLiters =
        values.length > 0
          ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 100) / 100
          : 0;
      const height =
        avgLiters > 0 ? Math.min(100, Math.max(12, Math.round((avgLiters / 2.5) * 100))) : 0;
      const isCurrent = isViewingCurrentYear && idx === currentMonthIdx;
      return {
        month,
        liters: avgLiters,
        daysCount: values.length,
        height,
        isCurrent,
        tone:
          avgLiters >= 2.5
            ? ('success' as const)
            : isCurrent
              ? ('current' as const)
              : ('primary' as const),
      };
    });
    const active = bars.filter((b) => b.liters > 0);
    const avg =
      active.length > 0
        ? Math.round((active.reduce((s, b) => s + b.liters, 0) / active.length) * 100) / 100
        : 0;
    return { bars, avg };
  }, [activeYearlyYear, currentMonthIdx, dailyDietMap, isViewingCurrentYear]);

  // Macro Breakdown Views: Weekly / Monthly / Yearly (Protein, Carbs, Fats)
  const calcBarHeight = (value: number, scaleMax: number, minPct = 10): number =>
    value > 0 ? Math.min(100, Math.max(minPct, Math.round((value / Math.max(1, scaleMax)) * 100))) : 0;

  const macroWeekView = useMemo(() => {
    const start = getMondayOfDate(nowDate);
    start.setDate(start.getDate() + macroWeekOffset * 7);
    const raw = WEEK_DAY_LABELS.map((day, idx) => {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
      const key = getLocalDateKey(dt);
      const rec = dailyDietMap.get(key);
      return {
        day,
        key,
        dateShort: formatCompactDayMonth(dt),
        protein: rec?.protein ?? 0,
        carbs: rec?.carbs ?? 0,
        fats: rec?.fats ?? 0,
        isToday: key === todayKey,
      };
    });
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const maxAll = Math.max(
      hub.proteinTarget,
      hub.carbsTarget,
      hub.fatsTarget,
      ...raw.flatMap((r) => [r.protein, r.carbs, r.fats]),
      50
    );
    const maxProtein = Math.max(hub.proteinTarget, ...raw.map((r) => r.protein), 20);
    const maxCarbs = Math.max(hub.carbsTarget, ...raw.map((r) => r.carbs), 20);
    const maxFats = Math.max(hub.fatsTarget, ...raw.map((r) => r.fats), 20);
    const bars = raw.map((r) => ({
      ...r,
      pHeight: calcBarHeight(r.protein, macroFocus === 'protein' ? maxProtein : maxAll, 10),
      cHeight: calcBarHeight(r.carbs, macroFocus === 'carbs' ? maxCarbs : maxAll, 10),
      fHeight: calcBarHeight(r.fats, macroFocus === 'fats' ? maxFats : maxAll, 10),
    }));
    const active = raw.filter((r) => r.protein > 0 || r.carbs > 0 || r.fats > 0);
    const totalP = raw.reduce((s, r) => s + r.protein, 0);
    const totalC = raw.reduce((s, r) => s + r.carbs, 0);
    const totalF = raw.reduce((s, r) => s + r.fats, 0);
    return {
      title: `${formatShortDateFromKey(getLocalDateKey(start))} – ${formatShortDateFromKey(getLocalDateKey(end))} ${end.getFullYear()}`,
      bars,
      totalP,
      totalC,
      totalF,
      avgP: active.length > 0 ? Math.round(totalP / active.length) : 0,
      avgC: active.length > 0 ? Math.round(totalC / active.length) : 0,
      avgF: active.length > 0 ? Math.round(totalF / active.length) : 0,
    };
  }, [
    dailyDietMap,
    hub.carbsTarget,
    hub.fatsTarget,
    hub.proteinTarget,
    macroFocus,
    macroWeekOffset,
    nowDate,
    todayKey,
  ]);

  const macroMonthView = useMemo(() => {
    const target = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth() + macroMonthOffset,
      1,
      12,
      0,
      0,
      0
    );
    const year = target.getFullYear();
    const monthIdx = target.getMonth();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const raw = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const rec = dailyDietMap.get(key);
      return {
        label: String(dayNum),
        key,
        protein: rec?.protein ?? 0,
        carbs: rec?.carbs ?? 0,
        fats: rec?.fats ?? 0,
        isToday: key === todayKey,
      };
    });
    const maxAll = Math.max(
      hub.proteinTarget,
      hub.carbsTarget,
      hub.fatsTarget,
      ...raw.flatMap((r) => [r.protein, r.carbs, r.fats]),
      50
    );
    const maxProtein = Math.max(hub.proteinTarget, ...raw.map((r) => r.protein), 20);
    const maxCarbs = Math.max(hub.carbsTarget, ...raw.map((r) => r.carbs), 20);
    const maxFats = Math.max(hub.fatsTarget, ...raw.map((r) => r.fats), 20);
    const bars = raw.map((r) => ({
      ...r,
      pHeight: calcBarHeight(r.protein, macroFocus === 'protein' ? maxProtein : maxAll, 8),
      cHeight: calcBarHeight(r.carbs, macroFocus === 'carbs' ? maxCarbs : maxAll, 8),
      fHeight: calcBarHeight(r.fats, macroFocus === 'fats' ? maxFats : maxAll, 8),
    }));
    const active = raw.filter((r) => r.protein > 0 || r.carbs > 0 || r.fats > 0);
    const totalP = raw.reduce((s, r) => s + r.protein, 0);
    const totalC = raw.reduce((s, r) => s + r.carbs, 0);
    const totalF = raw.reduce((s, r) => s + r.fats, 0);
    return {
      title: `${MONTH_NAMES_FULL[monthIdx]} ${year}`,
      bars,
      totalP,
      totalC,
      totalF,
      avgP: active.length > 0 ? Math.round(totalP / active.length) : 0,
      avgC: active.length > 0 ? Math.round(totalC / active.length) : 0,
      avgF: active.length > 0 ? Math.round(totalF / active.length) : 0,
    };
  }, [
    dailyDietMap,
    hub.carbsTarget,
    hub.fatsTarget,
    hub.proteinTarget,
    macroFocus,
    macroMonthOffset,
    nowDate,
    todayKey,
  ]);

  const macroYearView = useMemo(() => {
    const raw = MONTH_LABELS.map((month, idx) => {
      const prefix = `${activeYearlyYear}-${String(idx + 1).padStart(2, '0')}-`;
      const values: DailyDietRecord[] = [];
      dailyDietMap.forEach((rec, key) => {
        if (key.startsWith(prefix) && (rec.protein > 0 || rec.carbs > 0 || rec.fats > 0)) {
          values.push(rec);
        }
      });
      const avgP =
        values.length > 0
          ? Math.round(values.reduce((s, v) => s + v.protein, 0) / values.length)
          : 0;
      const avgC =
        values.length > 0
          ? Math.round(values.reduce((s, v) => s + v.carbs, 0) / values.length)
          : 0;
      const avgF =
        values.length > 0
          ? Math.round(values.reduce((s, v) => s + v.fats, 0) / values.length)
          : 0;
      return {
        month,
        protein: avgP,
        carbs: avgC,
        fats: avgF,
        daysCount: values.length,
        isCurrent: isViewingCurrentYear && idx === currentMonthIdx,
      };
    });
    const maxAll = Math.max(
      hub.proteinTarget,
      hub.carbsTarget,
      hub.fatsTarget,
      ...raw.flatMap((r) => [r.protein, r.carbs, r.fats]),
      50
    );
    const maxProtein = Math.max(hub.proteinTarget, ...raw.map((r) => r.protein), 20);
    const maxCarbs = Math.max(hub.carbsTarget, ...raw.map((r) => r.carbs), 20);
    const maxFats = Math.max(hub.fatsTarget, ...raw.map((r) => r.fats), 20);
    const bars = raw.map((r) => ({
      ...r,
      pHeight: calcBarHeight(r.protein, macroFocus === 'protein' ? maxProtein : maxAll, 10),
      cHeight: calcBarHeight(r.carbs, macroFocus === 'carbs' ? maxCarbs : maxAll, 10),
      fHeight: calcBarHeight(r.fats, macroFocus === 'fats' ? maxFats : maxAll, 10),
    }));
    const active = raw.filter((r) => r.protein > 0 || r.carbs > 0 || r.fats > 0);
    const avgP =
      active.length > 0 ? Math.round(active.reduce((s, r) => s + r.protein, 0) / active.length) : 0;
    const avgC =
      active.length > 0 ? Math.round(active.reduce((s, r) => s + r.carbs, 0) / active.length) : 0;
    const avgF =
      active.length > 0 ? Math.round(active.reduce((s, r) => s + r.fats, 0) / active.length) : 0;
    return { bars, avgP, avgC, avgF };
  }, [
    activeYearlyYear,
    currentMonthIdx,
    dailyDietMap,
    hub.carbsTarget,
    hub.fatsTarget,
    hub.proteinTarget,
    isViewingCurrentYear,
    macroFocus,
  ]);

  const activeMacroSummary =
    macroRange === 'week' ? macroWeekView : macroRange === 'month' ? macroMonthView : macroYearView;

  // Daily history rows (non-zero recorded days)
  const currentWeekBounds = useMemo(() => {
    const start = getMondayOfDate(nowDate);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return {
      startKey: getLocalDateKey(start),
      endKey: getLocalDateKey(end),
    };
  }, [nowDate]);

  const currentMonthPrefix = todayKey.slice(0, 7);

  const historyRows = useMemo(() => {
    const all = Array.from(dailyDietMap.values())
      .filter(
        (rec) =>
          rec.calories > 0 ||
          rec.protein > 0 ||
          rec.carbs > 0 ||
          rec.fats > 0 ||
          rec.waterLiters > 0
      )
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

    if (historyFilter === 'week') {
      return all.filter(
        (rec) =>
          rec.dateKey >= currentWeekBounds.startKey && rec.dateKey <= currentWeekBounds.endKey
      );
    }
    if (historyFilter === 'month') {
      return all.filter((rec) => rec.dateKey.startsWith(currentMonthPrefix));
    }
    return all;
  }, [currentMonthPrefix, currentWeekBounds.endKey, currentWeekBounds.startKey, dailyDietMap, historyFilter]);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeDate = parseLocalDateKey(dateInput) ? dateInput : todayKey;
    await updateDietDayEntry({
      dateKey: safeDate,
      calories: Number(calInput) || 0,
      protein: Number(proInput) || 0,
      carbs: Number(carbInput) || 0,
      fats: Number(fatInput) || 0,
      waterLiters: Number(waterInput) || 0,
    });
    onCloseQuick();
  };

  const openEditRow = (rec: DailyDietRecord) => {
    setEditingDateKey(rec.dateKey);
    setEditDateVal(rec.dateKey);
    setEditCalVal(String(rec.calories));
    setEditProVal(String(rec.protein));
    setEditCarbVal(String(rec.carbs));
    setEditFatVal(String(rec.fats));
    setEditWaterVal(String(rec.waterLiters));
  };

  const handleSaveEditRow = async (originalDateKey: string) => {
    if (!ISO_DATE_RE.test(editDateVal) || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateDietDayEntry({
        previousDateKey: originalDateKey,
        dateKey: editDateVal,
        calories: Number(editCalVal) || 0,
        protein: Number(editProVal) || 0,
        carbs: Number(editCarbVal) || 0,
        fats: Number(editFatVal) || 0,
        waterLiters: Number(editWaterVal) || 0,
      });
      setEditingDateKey(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const getDayRecord = (dateKey: string) => {
    const rec = dailyDietMap.get(dateKey);
    return {
      calories: rec?.calories ?? 0,
      protein: rec?.protein ?? 0,
      carbs: rec?.carbs ?? 0,
      fats: rec?.fats ?? 0,
      waterLiters: rec?.waterLiters ?? 0,
    };
  };

  const handleSaveAiFoodEstimate = async (payload: {
    dateKey: string;
    mode: 'add' | 'replace';
    items: EstimatedFoodItem[];
    total: { calories: number; protein: number; carbs: number; fats: number };
    waterToAdd: number;
    queryText: string;
  }) => {
    const existing = getDayRecord(payload.dateKey);
    await saveAiFoodEstimate({
      dateKey: payload.dateKey,
      mode: payload.mode,
      items: payload.items.map((it) => ({
        name: it.name,
        portion: it.portion,
        calories: it.calories,
        protein: it.protein,
        carbs: it.carbs,
        fats: it.fats,
        confidence: it.confidence,
        sourceNote: it.sourceNote,
      })),
      waterToAdd: payload.waterToAdd,
      fallbackBase: existing,
    });
    setFoodLogDate(payload.dateKey);
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* Always-accessible AI Nutrition Agent Quick Bar */}
      <FoodAgentBar
        todayKey={todayKey}
        focusSignal={agentFocusSignal}
        getDayRecord={getDayRecord}
        onSaveEstimate={handleSaveAiFoodEstimate}
      />

      {/* Collapsible Quick Input Panel (Saves strictly to selected date!) */}
      {quickOpen && (
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Quick Nutrition &amp; Hydration Input
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Data disimpan permanen sesuai tanggal input:{' '}
                <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {quickInputShortLabel}
                </span>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseQuick}
              aria-label="Close quick input"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          <form
            onSubmit={handleQuickSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
          >
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tanggal Input
              </span>
              <input
                type="date"
                max={todayKey}
                required
                value={dateInput}
                onChange={(e) => handleQuickDateChange(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Calories (kcal)
              </span>
              <input
                type="number"
                min={0}
                max={10000}
                required
                value={calInput}
                onChange={(e) => setCalInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Protein (g)
              </span>
              <input
                type="number"
                min={0}
                max={1000}
                required
                value={proInput}
                onChange={(e) => setProInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Carbs (g)
              </span>
              <input
                type="number"
                min={0}
                max={2000}
                required
                value={carbInput}
                onChange={(e) => setCarbInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Healthy Fats (g)
              </span>
              <input
                type="number"
                min={0}
                max={1000}
                required
                value={fatInput}
                onChange={(e) => setFatInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Hydration (L)
              </span>
              <input
                type="number"
                step={0.05}
                min={0}
                max={20}
                required
                value={waterInput}
                onChange={(e) => setWaterInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <div className="lg:col-span-2 flex justify-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  check
                </span>
                <span>Apply</span>
              </button>
            </div>
          </form>
        </section>
      )}

      <div className={`grid ${gridCols} items-stretch`}>
        {/* Calorie Budget Summary (Today only — resets cleanly at midnight without losing history) */}
        <article
          className={`${
            isMobilePreview ? 'order-2 p-4' : 'order-2 lg:order-1 lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-start justify-between">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Daily Calories
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {remaining >= 0
                  ? `${todayShortLabel} · ${remaining.toLocaleString('en-US')} kcal remaining`
                  : `${todayShortLabel} · ${Math.abs(remaining).toLocaleString('en-US')} kcal over target`}
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums"
            >
              <span className="font-label text-label-sm">{pct}%</span>
            </span>
          </header>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {todayCalories.toLocaleString('en-US')} / {hub.calorieTarget.toLocaleString('en-US')}
            </p>
            <div className="w-full h-3 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container overflow-hidden mt-3">
              <div
                className="h-full bg-light-primary dark:bg-dark-primary rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
          </div>
        </article>

        {/* Macro Targets */}
        <article
          className={`${
            isMobilePreview ? 'order-3 p-4' : 'order-3 lg:order-2 lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Macro Breakdown
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {todayShortLabel} · Riwayat hari lalu tersimpan otomatis per tanggal
              </p>
            </div>
            <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
              {hub.dietPlanLabel}
            </span>
          </header>
          <div className="grid grid-cols-3 gap-3 md:gap-4">
            <div className="p-3 md:p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Protein
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {todayProtein}g
              </p>
              <span className="font-body text-body-sm text-on-success-container dark:text-success tabular-nums">
                of {hub.proteinTarget}g
              </span>
            </div>
            <div className="p-3 md:p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Carbs
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {todayCarbs}g
              </p>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                of {hub.carbsTarget}g
              </span>
            </div>
            <div className="p-3 md:p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Healthy Fats
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {todayFats}g
              </p>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                of {hub.fatsTarget}g
              </span>
            </div>
          </div>
        </article>

        {/* Hydration Highlight Card (TOP priority on mobile!) */}
        <article
          className={`${
            isMobilePreview ? 'order-1 p-4' : 'order-1 lg:order-3 lg:col-span-3 p-5 md:p-6'
          } rounded-xl bg-gradient-to-br from-light-primary-container to-light-primary text-light-on-primary shadow-md flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-light-on-primary">
                Hydration: {todayWater}L
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest/20 font-label text-label-sm text-light-on-primary">
                {todayShortLabel}
              </span>
            </div>
            <p className="font-body text-body-sm text-light-on-primary-container">
              {glassesCount} of 10 glasses completed.{' '}
              {todayWater === 0
                ? 'Tap below to start logging water intake.'
                : 'Target 2.5L daily · Tersimpan sesuai tanggal input.'}
            </p>
          </header>
          <footer className="flex items-center">
            <button
              type="button"
              onClick={() => void addWaterGlass(todayKey)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                water_drop
              </span>
              <span>+250ml Water</span>
            </button>
          </footer>
        </article>

        {/* Calorie Balance Chart (Weekly / Monthly / Yearly — matches LAZUFit!) */}
        <article
          className={`${
            isMobilePreview ? 'order-4 p-4' : 'order-4 lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {calRange === 'week'
                    ? 'Calorie Balance · Mingguan'
                    : calRange === 'month'
                      ? 'Calorie Balance · Bulanan'
                      : `Calorie Average (${activeYearlyYear})`}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {calRange === 'week'
                    ? `${calWeekView.title} · Total ${calWeekView.total.toLocaleString('en-US')} kcal`
                    : calRange === 'month'
                      ? `${calMonthView.title} · Total ${calMonthView.total.toLocaleString('en-US')} kcal`
                      : `${isViewingCurrentYear ? 'Tahun berjalan' : `Arsip ${activeYearlyYear}`} · Target ${hub.calorieTarget.toLocaleString('en-US')} kcal/day`}
                </p>
              </div>
              <span
                role="status"
                className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums shrink-0"
              >
                <span className="font-label text-label-sm">
                  Avg{' '}
                  {(calRange === 'week'
                    ? calWeekView.avg
                    : calRange === 'month'
                      ? calMonthView.avg
                      : calYearView.avg
                  ).toLocaleString('en-US')}{' '}
                  kcal
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Rentang grafik kalori"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 shrink-0"
              >
                {(
                  [
                    { id: 'week', label: 'Mingguan' },
                    { id: 'month', label: 'Bulanan' },
                    { id: 'year', label: 'Tahunan' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={calRange === tab.id}
                    onClick={() => setCalRange(tab.id)}
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                      calRange === tab.id
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {calRange === 'week' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCalWeekOffset((prev) => prev - 1)}
                    aria-label="Minggu kalori sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {calWeekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setCalWeekOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Minggu Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={calWeekOffset >= 0}
                    onClick={() => setCalWeekOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Minggu kalori berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {calRange === 'month' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCalMonthOffset((prev) => prev - 1)}
                    aria-label="Bulan kalori sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {calMonthOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setCalMonthOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Bulan Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={calMonthOffset >= 0}
                    onClick={() => setCalMonthOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Bulan kalori berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {calRange === 'year' && availableYears.length > 1 && (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                  {availableYears.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setSelectedYear(yr)}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                        activeYearlyYear === yr
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </header>

          {calRange === 'week' && (
            <div className="grid grid-cols-7 gap-2 items-end h-52 pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {calWeekView.bars.map((bar) => (
                <div
                  key={bar.key}
                  className="flex flex-col items-center gap-1 h-full justify-end"
                  title={`${bar.day} (${formatShortDateFromKey(bar.key)}): ${bar.kcal.toLocaleString('en-US')} kcal`}
                >
                  <div className="flex-1 w-full flex flex-col items-center justify-end gap-1">
                    <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {bar.kcal}
                    </span>
                    <div
                      className={`w-full max-w-8 min-h-[3px] rounded-sm ${
                        bar.height === 0
                          ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                          : bar.tone === 'success'
                            ? 'bg-success'
                            : 'bg-light-primary dark:bg-dark-primary'
                      } ${bar.isToday ? 'ring-2 ring-light-primary-container/40' : ''}`}
                      style={{ height: `${bar.height}%` }}
                    />
                  </div>
                  <span
                    className={`font-label text-label-sm leading-tight ${
                      bar.isToday
                        ? 'text-light-primary dark:text-dark-primary font-semibold'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {bar.day}
                  </span>
                  <span className="font-mono text-[10px] leading-none text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80 tabular-nums">
                    {bar.dateShort}
                  </span>
                </div>
              ))}
            </div>
          )}

          {calRange === 'month' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div
                className="grid gap-1 items-end h-52 min-w-[540px]"
                style={{ gridTemplateColumns: `repeat(${calMonthView.bars.length}, minmax(0, 1fr))` }}
              >
                {calMonthView.bars.map((bar) => (
                  <div
                    key={bar.key}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                    title={`${formatShortDateFromKey(bar.key)}: ${bar.kcal.toLocaleString('en-US')} kcal`}
                  >
                    <div className="flex-1 w-full flex flex-col items-center justify-end gap-0.5">
                      {bar.kcal > 0 && (
                        <span className="font-mono text-[9px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {bar.kcal >= 1000 ? `${(bar.kcal / 1000).toFixed(1)}k` : bar.kcal}
                        </span>
                      )}
                      <div
                        className={`w-full max-w-3.5 min-h-[3px] rounded-sm ${
                          bar.height === 0
                            ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                            : bar.tone === 'success'
                              ? 'bg-success'
                              : 'bg-light-primary dark:bg-dark-primary'
                        } ${bar.isToday ? 'ring-1 ring-light-primary-container' : ''}`}
                        style={{ height: `${bar.height}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono text-[10px] leading-none tabular-nums ${
                        bar.isToday
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {calRange === 'year' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div className="grid grid-cols-12 gap-1.5 items-end h-52 min-w-[440px]">
                {calYearView.bars.map((bar) => (
                  <div
                    key={bar.month}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                    title={`${bar.month} ${activeYearlyYear}: avg ${bar.kcal.toLocaleString('en-US')} kcal/hari (${bar.daysCount} hari tercatat)`}
                  >
                    <div className="flex-1 w-full flex flex-col items-center justify-end gap-1">
                      <span
                        className={`font-mono text-label-sm tabular-nums ${
                          bar.isCurrent
                            ? 'text-light-primary dark:text-dark-primary'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {bar.kcal}
                      </span>
                      <div
                        className={`w-full max-w-6 min-h-[3px] rounded-sm ${
                          bar.height === 0
                            ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                            : bar.tone === 'success'
                              ? 'bg-success'
                              : bar.isCurrent
                                ? 'bg-light-primary dark:bg-dark-primary ring-2 ring-light-primary-container/40'
                                : 'bg-light-primary dark:bg-dark-primary'
                        }`}
                        style={{ height: `${bar.height}%` }}
                      />
                    </div>
                    <span
                      className={`font-label text-label-sm ${
                        bar.isCurrent
                          ? 'text-light-primary dark:text-dark-primary'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {bar.month}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>

        {/* Hydration Chart (Weekly / Monthly / Yearly — matches LAZUFit!) */}
        <article
          className={`${
            isMobilePreview ? 'order-6 p-4' : 'order-6 lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {hydRange === 'week'
                    ? 'Hydration · Mingguan'
                    : hydRange === 'month'
                      ? 'Hydration · Bulanan'
                      : `Hydration Average (${activeYearlyYear})`}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {hydRange === 'week'
                    ? `${hydWeekView.title} · Total ${hydWeekView.total > 0 ? `${hydWeekView.total}L` : '0L'}`
                    : hydRange === 'month'
                      ? `${hydMonthView.title} · Total ${hydMonthView.total > 0 ? `${hydMonthView.total}L` : '0L'}`
                      : `${isViewingCurrentYear ? 'Tahun berjalan' : `Arsip ${activeYearlyYear}`} · Target 2.5L/day`}
                </p>
              </div>
              <span
                role="status"
                className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary tabular-nums shrink-0"
              >
                <span className="font-label text-label-sm">
                  Avg{' '}
                  {hydRange === 'week'
                    ? hydWeekView.avg > 0
                      ? `${hydWeekView.avg}L`
                      : '0L'
                    : hydRange === 'month'
                      ? hydMonthView.avg > 0
                        ? `${hydMonthView.avg}L`
                        : '0L'
                      : hydYearView.avg > 0
                        ? `${hydYearView.avg}L`
                        : '0L'}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Rentang grafik hidrasi"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 shrink-0"
              >
                {(
                  [
                    { id: 'week', label: 'Mingguan' },
                    { id: 'month', label: 'Bulanan' },
                    { id: 'year', label: 'Tahunan' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={hydRange === tab.id}
                    onClick={() => setHydRange(tab.id)}
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                      hydRange === tab.id
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {hydRange === 'week' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHydWeekOffset((prev) => prev - 1)}
                    aria-label="Minggu hidrasi sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {hydWeekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setHydWeekOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Minggu Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={hydWeekOffset >= 0}
                    onClick={() => setHydWeekOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Minggu hidrasi berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {hydRange === 'month' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHydMonthOffset((prev) => prev - 1)}
                    aria-label="Bulan hidrasi sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {hydMonthOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setHydMonthOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Bulan Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={hydMonthOffset >= 0}
                    onClick={() => setHydMonthOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Bulan hidrasi berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {hydRange === 'year' && availableYears.length > 1 && (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                  {availableYears.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setSelectedYear(yr)}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                        activeYearlyYear === yr
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </header>

          {hydRange === 'week' && (
            <div className="grid grid-cols-7 gap-2 items-end h-52 pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {hydWeekView.bars.map((bar) => (
                <div
                  key={bar.key}
                  className="flex flex-col items-center gap-1 h-full justify-end"
                  title={`${bar.day} (${formatShortDateFromKey(bar.key)}): ${formatLiters(bar.liters)}`}
                >
                  <div className="flex-1 w-full flex flex-col items-center justify-end gap-1">
                    <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {formatLiters(bar.liters)}
                    </span>
                    <div
                      className={`w-full max-w-8 min-h-[3px] rounded-sm ${
                        bar.height === 0
                          ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                          : bar.tone === 'success'
                            ? 'bg-success'
                            : bar.tone === 'primary'
                              ? 'bg-light-primary dark:bg-dark-primary'
                              : 'bg-light-tertiary dark:bg-dark-tertiary'
                      } ${bar.isToday ? 'ring-2 ring-light-primary-container/40' : ''}`}
                      style={{ height: `${bar.height}%` }}
                    />
                  </div>
                  <span
                    className={`font-label text-label-sm leading-tight ${
                      bar.isToday
                        ? 'text-light-primary dark:text-dark-primary font-semibold'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {bar.day}
                  </span>
                  <span className="font-mono text-[10px] leading-none text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80 tabular-nums">
                    {bar.dateShort}
                  </span>
                </div>
              ))}
            </div>
          )}

          {hydRange === 'month' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div
                className="grid gap-1 items-end h-52 min-w-[540px]"
                style={{ gridTemplateColumns: `repeat(${hydMonthView.bars.length}, minmax(0, 1fr))` }}
              >
                {hydMonthView.bars.map((bar) => (
                  <div
                    key={bar.key}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                    title={`${formatShortDateFromKey(bar.key)}: ${formatLiters(bar.liters)}`}
                  >
                    <div className="flex-1 w-full flex flex-col items-center justify-end gap-0.5">
                      {bar.liters > 0 && (
                        <span className="font-mono text-[9px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {Number(bar.liters.toFixed(1))}
                        </span>
                      )}
                      <div
                        className={`w-full max-w-3.5 min-h-[3px] rounded-sm ${
                          bar.height === 0
                            ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                            : bar.tone === 'success'
                              ? 'bg-success'
                              : bar.tone === 'primary'
                                ? 'bg-light-primary dark:bg-dark-primary'
                                : 'bg-light-tertiary dark:bg-dark-tertiary'
                        } ${bar.isToday ? 'ring-1 ring-light-primary-container' : ''}`}
                        style={{ height: `${bar.height}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono text-[10px] leading-none tabular-nums ${
                        bar.isToday
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hydRange === 'year' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div className="grid grid-cols-12 gap-1.5 items-end h-52 min-w-[440px]">
                {hydYearView.bars.map((bar) => (
                  <div
                    key={bar.month}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                    title={`${bar.month} ${activeYearlyYear}: avg ${formatLiters(bar.liters)}/hari (${bar.daysCount} hari tercatat)`}
                  >
                    <div className="flex-1 w-full flex flex-col items-center justify-end gap-1">
                      <span
                        className={`font-mono text-label-sm tabular-nums ${
                          bar.isCurrent
                            ? 'text-light-primary dark:text-dark-primary'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {formatLiters(bar.liters)}
                      </span>
                      <div
                        className={`w-full max-w-6 min-h-[3px] rounded-sm ${
                          bar.height === 0
                            ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                            : bar.tone === 'success'
                              ? 'bg-success'
                              : bar.isCurrent
                                ? 'bg-light-primary dark:bg-dark-primary ring-2 ring-light-primary-container/40'
                                : 'bg-light-primary dark:bg-dark-primary'
                        }`}
                        style={{ height: `${bar.height}%` }}
                      />
                    </div>
                    <span
                      className={`font-label text-label-sm ${
                        bar.isCurrent
                          ? 'text-light-primary dark:text-dark-primary'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {bar.month}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>

        {/* Macro Breakdown Tracking Chart (Weekly / Monthly / Yearly — Protein, Carbs & Fats) */}
        <article
          className={`${
            isMobilePreview ? 'order-5 p-4' : 'order-5 lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {macroRange === 'week'
                    ? 'Macro Breakdown · Mingguan'
                    : macroRange === 'month'
                      ? 'Macro Breakdown · Bulanan'
                      : `Macro Breakdown Average (${activeYearlyYear})`}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {macroRange === 'week'
                    ? `${macroWeekView.title} · Total P ${macroWeekView.totalP}g · C ${macroWeekView.totalC}g · F ${macroWeekView.totalF}g`
                    : macroRange === 'month'
                      ? `${macroMonthView.title} · Total P ${macroMonthView.totalP}g · C ${macroMonthView.totalC}g · F ${macroMonthView.totalF}g`
                      : `${isViewingCurrentYear ? 'Tahun berjalan' : `Arsip ${activeYearlyYear}`} · Rata-rata harian per bulan`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {(macroFocus === 'all' || macroFocus === 'protein') && (
                  <span
                    role="status"
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums"
                  >
                    <span className="font-label text-label-sm">
                      Avg P {activeMacroSummary.avgP}g
                    </span>
                  </span>
                )}
                {(macroFocus === 'all' || macroFocus === 'carbs') && (
                  <span
                    role="status"
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary tabular-nums"
                  >
                    <span className="font-label text-label-sm">
                      Avg C {activeMacroSummary.avgC}g
                    </span>
                  </span>
                )}
                {(macroFocus === 'all' || macroFocus === 'fats') && (
                  <span
                    role="status"
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container tabular-nums"
                  >
                    <span className="font-label text-label-sm">
                      Avg F {activeMacroSummary.avgF}g
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Rentang grafik macro"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 shrink-0"
                >
                  {(
                    [
                      { id: 'week', label: 'Mingguan' },
                      { id: 'month', label: 'Bulanan' },
                      { id: 'year', label: 'Tahunan' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={macroRange === tab.id}
                      onClick={() => setMacroRange(tab.id)}
                      className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                        macroRange === tab.id
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Filter jenis macro"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 shrink-0"
                >
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'protein', label: 'Protein' },
                      { id: 'carbs', label: 'Carbs' },
                      { id: 'fats', label: 'Fats' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={macroFocus === item.id}
                      onClick={() => setMacroFocus(item.id)}
                      className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                        macroFocus === item.id
                          ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface shadow-sm'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {macroRange === 'week' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMacroWeekOffset((prev) => prev - 1)}
                    aria-label="Minggu macro sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {macroWeekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setMacroWeekOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Minggu Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={macroWeekOffset >= 0}
                    onClick={() => setMacroWeekOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Minggu macro berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {macroRange === 'month' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMacroMonthOffset((prev) => prev - 1)}
                    aria-label="Bulan macro sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {macroMonthOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setMacroMonthOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Bulan Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={macroMonthOffset >= 0}
                    onClick={() => setMacroMonthOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Bulan macro berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {macroRange === 'year' && availableYears.length > 1 && (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                  {availableYears.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setSelectedYear(yr)}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                        activeYearlyYear === yr
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {(macroFocus === 'all' || macroFocus === 'protein') && (
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-success" />
                  Protein (target {hub.proteinTarget}g)
                </span>
              )}
              {(macroFocus === 'all' || macroFocus === 'carbs') && (
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
                  Carbs (target {hub.carbsTarget}g)
                </span>
              )}
              {(macroFocus === 'all' || macroFocus === 'fats') && (
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-light-tertiary dark:bg-dark-tertiary" />
                  Fats (target {hub.fatsTarget}g)
                </span>
              )}
            </div>
          </header>

          {macroRange === 'week' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div
                className={`grid grid-cols-7 gap-2 md:gap-3 items-end h-56 ${
                  macroFocus === 'all' ? 'min-w-[460px]' : ''
                }`}
              >
                {macroWeekView.bars.map((bar) => (
                  <div
                    key={bar.key}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                    title={`${bar.day} (${formatShortDateFromKey(bar.key)}): Protein ${bar.protein}g · Carbs ${bar.carbs}g · Fats ${bar.fats}g`}
                  >
                    <div
                      className={`flex-1 w-full flex items-end justify-center ${
                        macroFocus === 'all' ? 'gap-1' : ''
                      } ${bar.isToday ? 'rounded-md bg-light-primary/[0.04] dark:bg-dark-primary/[0.06] px-1 pt-1' : ''}`}
                    >
                      {(macroFocus === 'all' || macroFocus === 'protein') && (
                        <div className="flex flex-col items-center justify-end gap-1 h-full flex-1 max-w-8">
                          <span className="font-mono text-[10px] leading-none text-on-success-container dark:text-success tabular-nums">
                            {macroFocus === 'all' && bar.protein === 0 ? '' : `${bar.protein}g`}
                          </span>
                          <div
                            className={`w-full min-h-[3px] rounded-sm ${
                              bar.pHeight === 0
                                ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                : 'bg-success'
                            }`}
                            style={{ height: `${bar.pHeight}%` }}
                          />
                        </div>
                      )}
                      {(macroFocus === 'all' || macroFocus === 'carbs') && (
                        <div className="flex flex-col items-center justify-end gap-1 h-full flex-1 max-w-8">
                          <span className="font-mono text-[10px] leading-none text-light-primary dark:text-dark-primary tabular-nums">
                            {macroFocus === 'all' && bar.carbs === 0 ? '' : `${bar.carbs}g`}
                          </span>
                          <div
                            className={`w-full min-h-[3px] rounded-sm ${
                              bar.cHeight === 0
                                ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                : 'bg-light-primary dark:bg-dark-primary'
                            }`}
                            style={{ height: `${bar.cHeight}%` }}
                          />
                        </div>
                      )}
                      {(macroFocus === 'all' || macroFocus === 'fats') && (
                        <div className="flex flex-col items-center justify-end gap-1 h-full flex-1 max-w-8">
                          <span className="font-mono text-[10px] leading-none text-light-tertiary dark:text-dark-tertiary tabular-nums">
                            {macroFocus === 'all' && bar.fats === 0 ? '' : `${bar.fats}g`}
                          </span>
                          <div
                            className={`w-full min-h-[3px] rounded-sm ${
                              bar.fHeight === 0
                                ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                : 'bg-light-tertiary dark:bg-dark-tertiary'
                            }`}
                            style={{ height: `${bar.fHeight}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <span
                      className={`font-label text-label-sm leading-tight ${
                        bar.isToday
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {bar.day}
                    </span>
                    <span className="font-mono text-[10px] leading-none text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80 tabular-nums">
                      {bar.dateShort}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {macroRange === 'month' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div
                className={`grid gap-1 items-end h-56 ${
                  macroFocus === 'all' ? 'min-w-[680px]' : 'min-w-[540px]'
                }`}
                style={{ gridTemplateColumns: `repeat(${macroMonthView.bars.length}, minmax(0, 1fr))` }}
              >
                {macroMonthView.bars.map((bar) => {
                  const singleVal =
                    macroFocus === 'protein'
                      ? bar.protein
                      : macroFocus === 'carbs'
                        ? bar.carbs
                        : bar.fats;
                  return (
                    <div
                      key={bar.key}
                      className="flex flex-col items-center gap-1 h-full justify-end"
                      title={`${formatShortDateFromKey(bar.key)}: Protein ${bar.protein}g · Carbs ${bar.carbs}g · Fats ${bar.fats}g`}
                    >
                      <div className="flex-1 w-full flex flex-col items-center justify-end gap-0.5">
                        {macroFocus !== 'all' && singleVal > 0 && (
                          <span className="font-mono text-[9px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                            {singleVal}
                          </span>
                        )}
                        <div className="w-full flex items-end justify-center gap-[1px] h-full">
                          {(macroFocus === 'all' || macroFocus === 'protein') && (
                            <div
                              className={`${macroFocus === 'all' ? 'flex-1 max-w-2' : 'w-full max-w-3.5'} min-h-[3px] rounded-sm ${
                                bar.pHeight === 0
                                  ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                  : 'bg-success'
                              } ${bar.isToday && macroFocus !== 'all' ? 'ring-1 ring-light-primary-container' : ''}`}
                              style={{ height: `${bar.pHeight}%` }}
                            />
                          )}
                          {(macroFocus === 'all' || macroFocus === 'carbs') && (
                            <div
                              className={`${macroFocus === 'all' ? 'flex-1 max-w-2' : 'w-full max-w-3.5'} min-h-[3px] rounded-sm ${
                                bar.cHeight === 0
                                  ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                  : 'bg-light-primary dark:bg-dark-primary'
                              } ${bar.isToday && macroFocus !== 'all' ? 'ring-1 ring-light-primary-container' : ''}`}
                              style={{ height: `${bar.cHeight}%` }}
                            />
                          )}
                          {(macroFocus === 'all' || macroFocus === 'fats') && (
                            <div
                              className={`${macroFocus === 'all' ? 'flex-1 max-w-2' : 'w-full max-w-3.5'} min-h-[3px] rounded-sm ${
                                bar.fHeight === 0
                                  ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                  : 'bg-light-tertiary dark:bg-dark-tertiary'
                              } ${bar.isToday && macroFocus !== 'all' ? 'ring-1 ring-light-primary-container' : ''}`}
                              style={{ height: `${bar.fHeight}%` }}
                            />
                          )}
                        </div>
                      </div>
                      <span
                        className={`font-mono text-[10px] leading-none tabular-nums ${
                          bar.isToday
                            ? 'text-light-primary dark:text-dark-primary font-semibold'
                            : 'text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80'
                        }`}
                      >
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {macroRange === 'year' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div
                className={`grid grid-cols-12 gap-1.5 items-end h-56 ${
                  macroFocus === 'all' ? 'min-w-[560px]' : 'min-w-[440px]'
                }`}
              >
                {macroYearView.bars.map((bar) => (
                  <div
                    key={bar.month}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                    title={`${bar.month} ${activeYearlyYear}: avg P ${bar.protein}g · C ${bar.carbs}g · F ${bar.fats}g/hari (${bar.daysCount} hari tercatat)`}
                  >
                    <div
                      className={`flex-1 w-full flex items-end justify-center ${
                        macroFocus === 'all' ? 'gap-[2px]' : ''
                      } ${bar.isCurrent ? 'rounded-md bg-light-primary/[0.04] dark:bg-dark-primary/[0.06] px-0.5 pt-1' : ''}`}
                    >
                      {(macroFocus === 'all' || macroFocus === 'protein') && (
                        <div className="flex flex-col items-center justify-end gap-1 h-full flex-1 max-w-6">
                          {macroFocus === 'protein' && (
                            <span className="font-mono text-label-sm text-on-success-container dark:text-success tabular-nums">
                              {bar.protein}g
                            </span>
                          )}
                          {macroFocus === 'all' && bar.protein > 0 && (
                            <span className="font-mono text-[9px] leading-none text-on-success-container dark:text-success tabular-nums">
                              {bar.protein}
                            </span>
                          )}
                          <div
                            className={`w-full min-h-[3px] rounded-sm ${
                              bar.pHeight === 0
                                ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                : 'bg-success'
                            }`}
                            style={{ height: `${bar.pHeight}%` }}
                          />
                        </div>
                      )}
                      {(macroFocus === 'all' || macroFocus === 'carbs') && (
                        <div className="flex flex-col items-center justify-end gap-1 h-full flex-1 max-w-6">
                          {macroFocus === 'carbs' && (
                            <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                              {bar.carbs}g
                            </span>
                          )}
                          {macroFocus === 'all' && bar.carbs > 0 && (
                            <span className="font-mono text-[9px] leading-none text-light-primary dark:text-dark-primary tabular-nums">
                              {bar.carbs}
                            </span>
                          )}
                          <div
                            className={`w-full min-h-[3px] rounded-sm ${
                              bar.cHeight === 0
                                ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                : 'bg-light-primary dark:bg-dark-primary'
                            }`}
                            style={{ height: `${bar.cHeight}%` }}
                          />
                        </div>
                      )}
                      {(macroFocus === 'all' || macroFocus === 'fats') && (
                        <div className="flex flex-col items-center justify-end gap-1 h-full flex-1 max-w-6">
                          {macroFocus === 'fats' && (
                            <span className="font-mono text-label-sm text-light-tertiary dark:text-dark-tertiary tabular-nums">
                              {bar.fats}g
                            </span>
                          )}
                          {macroFocus === 'all' && bar.fats > 0 && (
                            <span className="font-mono text-[9px] leading-none text-light-tertiary dark:text-dark-tertiary tabular-nums">
                              {bar.fats}
                            </span>
                          )}
                          <div
                            className={`w-full min-h-[3px] rounded-sm ${
                              bar.fHeight === 0
                                ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                                : 'bg-light-tertiary dark:bg-dark-tertiary'
                            }`}
                            style={{ height: `${bar.fHeight}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <span
                      className={`font-label text-label-sm ${
                        bar.isCurrent
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {bar.month}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>

        {/* Daily History & Inline Date Editor (matches LAZUFit Workout Split date correction!) */}
        <article
          className={`${
            isMobilePreview ? 'order-7 p-4' : 'order-7 lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Riwayat Harian LAZUEat
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Klik Edit pada tanggal mana saja untuk mengoreksi kalori, makro, hidrasi, atau memindah tanggal input.
              </p>
            </div>
            <div
              role="group"
              aria-label="Filter riwayat LAZUEat"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
            >
              {(
                [
                  { id: 'week', label: 'Minggu Ini' },
                  { id: 'month', label: 'Bulan Ini' },
                  { id: 'all', label: 'Semua' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={historyFilter === tab.id}
                  onClick={() => setHistoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                    historyFilter === tab.id
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </header>

          {historyRows.length === 0 ? (
            <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container p-5 text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Belum ada catatan kalori atau hidrasi pada rentang ini. Gunakan Quick Input atau tombol +250ml Water untuk mulai mencatat.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {historyRows.map((rec) => {
                const isEditing = editingDateKey === rec.dateKey;
                return (
                  <li
                    key={rec.dateKey}
                    className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/40 dark:border-dark-outline-variant/40 p-3.5 md:p-4"
                  >
                    {isEditing ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                        <label className="lg:col-span-2 flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Tanggal
                          </span>
                          <input
                            type="date"
                            max={todayKey}
                            value={editDateVal}
                            onChange={(e) => setEditDateVal(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-1.5"
                          />
                        </label>
                        <label className="lg:col-span-2 flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Kalori (kcal)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            value={editCalVal}
                            onChange={(e) => setEditCalVal(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-1.5 tabular-nums"
                          />
                        </label>
                        <label className="lg:col-span-1 flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            P (g)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={editProVal}
                            onChange={(e) => setEditProVal(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2 py-1.5 tabular-nums"
                          />
                        </label>
                        <label className="lg:col-span-1 flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            C (g)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={2000}
                            value={editCarbVal}
                            onChange={(e) => setEditCarbVal(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2 py-1.5 tabular-nums"
                          />
                        </label>
                        <label className="lg:col-span-1 flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            F (g)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={editFatVal}
                            onChange={(e) => setEditFatVal(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2 py-1.5 tabular-nums"
                          />
                        </label>
                        <label className="lg:col-span-2 flex flex-col gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Air (L)
                          </span>
                          <input
                            type="number"
                            step={0.05}
                            min={0}
                            max={20}
                            value={editWaterVal}
                            onChange={(e) => setEditWaterVal(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-1.5 tabular-nums"
                          />
                        </label>
                        <div className="lg:col-span-3 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingDateKey(null)}
                            className="px-3 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:bg-light-surface-container"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void handleSaveEditRow(rec.dateKey)}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-60"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              check
                            </span>
                            <span>Simpan</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary shrink-0">
                            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                              restaurant
                            </span>
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                                {formatWeekdayShortDate(rec.dateKey)}
                              </p>
                              {rec.dateKey === todayKey && (
                                <span className="px-2 py-0.5 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
                                  Hari Ini
                                </span>
                              )}
                            </div>
                            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                              {rec.calories.toLocaleString('en-US')} kcal · P {rec.protein}g · C{' '}
                              {rec.carbs}g · F {rec.fats}g · Air{' '}
                              {rec.waterLiters > 0 ? `${rec.waterLiters}L` : '0L'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditRow(rec)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            calendar_month
                          </span>
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Daily Itemized Food Log Table (from AI Nutrition Agent) */}
        <FoodLogTable
          entries={foodLogs}
          selectedDate={foodLogDate}
          onChangeDate={setFoodLogDate}
          todayKey={todayKey}
          isMobilePreview={isMobilePreview}
          daySummaryTotals={getDayRecord(foodLogDate)}
          onUpdateEntry={updateFoodLog}
          onDeleteEntry={deleteFoodLog}
          onSyncTotalsFromLogs={syncDayTotalsFromFoodLogs}
        />
      </div>
    </main>
  );
}
