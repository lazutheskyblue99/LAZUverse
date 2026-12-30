import { useEffect, useMemo, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import {
  WEEKLY_TRAINING_LOAD,
  formatShortDateFromKey,
  getLocalDateKey,
  parseLocalDateKey,
} from '../data/defaults';
import {
  BUILT_IN_WORKOUT_TYPES,
  WORKOUT_FIELD_META,
  estimateWorkoutCalories,
  formatWorkoutDetails,
  parseCustomWorkoutTypes,
  resolveWorkoutMeta,
  type WorkoutFieldKey,
} from '../data/workoutTypes';
import type { WorkoutEntry } from '../types/lazuverse';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseFitHistoryMetrics(details: string): { minutes: number; kcal: number } {
  const minMatch = /(\d+(?:\.\d+)?)\s*min\b/i.exec(details);
  const kcalMatch = /(\d+(?:,\d+)*(?:\.\d+)?)\s*kcal\b/i.exec(details);
  return {
    minutes: minMatch ? Math.max(0, Math.round(Number(minMatch[1]))) : 0,
    kcal: kcalMatch ? Math.max(0, Math.round(Number(kcalMatch[1].replace(/,/g, '')))) : 0,
  };
}

function getMondayOfDate(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const dow = d.getDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + offset);
  return d;
}

function formatWeekdayShortDate(dateKey: string): string {
  const dt = parseLocalDateKey(dateKey);
  if (!dt) return dateKey;
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: '2-digit' });
}

interface ResolvedWorkout extends WorkoutEntry {
  resolvedDateKey: string;
}

interface DayFitAggregate {
  kcal: number;
  cardioKcal: number;
  strengthKcal: number;
  minutes: number;
  sessions: number;
}

export function FitnessHero({ onOpenLogModal }: { onOpenLogModal: () => void }) {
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
          LAZUFit
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Track workouts by actual date across weekly, monthly, and yearly history.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onOpenLogModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            add_circle
          </span>
          <span className="font-label text-label-lg">Log Workout</span>
        </button>
      </div>
    </section>
  );
}

export function FitnessView({
  logModalOpen,
  onCloseLogModal,
}: {
  logModalOpen: boolean;
  onCloseLogModal: () => void;
}) {
  const {
    hub,
    workouts,
    gymPlans,
    reflections,
    targets,
    activityHistory,
    todayDateKey,
    logWorkout,
    updateWorkoutEntry,
    toggleWorkoutStatus,
    addGymPlan,
    toggleGymReminder,
    setActiveModule,
    isMobilePreview,
  } = useLazu();

  const nowDate = useMemo(() => parseLocalDateKey(todayDateKey) ?? new Date(), [todayDateKey]);
  const currentYear = Number(todayDateKey.slice(0, 4)) || nowDate.getFullYear();
  const currentMonthIdx = nowDate.getMonth();

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [chartRange, setChartRange] = useState<'week' | 'month' | 'year'>('week');
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [monthOffset, setMonthOffset] = useState<number>(0);
  const [splitFilter, setSplitFilter] = useState<'today' | 'week' | 'all'>('week');
  const [editingDateId, setEditingDateId] = useState<string | null>(null);
  const [editingDateValue, setEditingDateValue] = useState<string>(todayDateKey);

  const prevCurrentYearRef = useRef<number>(currentYear);
  const prevTodayKeyRef = useRef<string>(todayDateKey);

  useEffect(() => {
    if (prevCurrentYearRef.current !== currentYear) {
      prevCurrentYearRef.current = currentYear;
      setSelectedYear(currentYear);
    }
  }, [currentYear]);

  const customWorkoutTypes = useMemo(() => parseCustomWorkoutTypes(targets), [targets]);
  const allWorkoutTypes = useMemo(
    () => [...BUILT_IN_WORKOUT_TYPES, ...customWorkoutTypes],
    [customWorkoutTypes]
  );

  const weekDayOptions = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(nowDate);
        d.setDate(d.getDate() + i);
        const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
        const md = d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
        return `${wd} · ${md}`;
      }),
    [nowDate]
  );

  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planDay, setPlanDay] = useState(() => weekDayOptions[0]);
  const [planFocus, setPlanFocus] = useState('');
  const [planTime, setPlanTime] = useState('18:30');
  const [planRemind, setPlanRemind] = useState(true);

  const [selectedWorkoutTypeId, setSelectedWorkoutTypeId] = useState<string>('run');
  const [wSessionName, setWSessionName] = useState('');
  const [wDate, setWDate] = useState<string>(todayDateKey);
  const [wFieldValues, setWFieldValues] = useState<Partial<Record<WorkoutFieldKey, string>>>({});

  useEffect(() => {
    if (prevTodayKeyRef.current !== todayDateKey) {
      prevTodayKeyRef.current = todayDateKey;
      setPlanDay(weekDayOptions[0]);
      setWDate(todayDateKey);
    }
  }, [todayDateKey, weekDayOptions]);

  const selectedWorkoutType =
    allWorkoutTypes.find((t) => t.id === selectedWorkoutTypeId) || allWorkoutTypes[0];

  const fitLogHistory = useMemo(
    () =>
      activityHistory
        .filter((entry) => entry.module === 'LAZUFit' && entry.action === 'Log Workout')
        .map((entry) => {
          const metrics = parseFitHistoryMetrics(entry.details);
          const category = resolveWorkoutMeta(entry.title, customWorkoutTypes).category;
          const dateKey = ISO_DATE_RE.test(entry.dateKey) ? entry.dateKey : todayDateKey;
          const year = Number(dateKey.slice(0, 4)) || currentYear;
          return {
            entry,
            dateKey,
            year,
            kcal: metrics.kcal,
            minutes: metrics.minutes,
            category,
          };
        }),
    [activityHistory, currentYear, customWorkoutTypes, todayDateKey]
  );

  // Resolve every workout's true input date (never silently stamped to today's access date)
  const resolvedWorkouts: ResolvedWorkout[] = useMemo(() => {
    return workouts
      .map((w) => {
        let dateKey = '';
        if (w.workoutDate && ISO_DATE_RE.test(w.workoutDate)) {
          dateKey = w.workoutDate;
        } else {
          const idMatch = /^w-(\d{10,})$/.exec(w.id);
          if (idMatch) {
            dateKey = getLocalDateKey(new Date(Number(idMatch[1])));
          } else {
            const matchedHist = fitLogHistory.find(
              (h) =>
                h.entry.title.trim().toLowerCase() === w.name.trim().toLowerCase() &&
                (h.kcal === w.calories || h.minutes === w.minutes)
            );
            dateKey = matchedHist?.dateKey || todayDateKey;
          }
        }
        return { ...w, resolvedDateKey: dateKey };
      })
      .sort((a, b) => {
        if (a.resolvedDateKey !== b.resolvedDateKey) {
          return b.resolvedDateKey.localeCompare(a.resolvedDateKey);
        }
        return b.id.localeCompare(a.id);
      });
  }, [fitLogHistory, todayDateKey, workouts]);

  // Unified daily aggregate strictly keyed by actual workout date (no double counting)
  const { dailyFitMap, archivedExtraLogs } = useMemo(() => {
    const map = new Map<string, DayFitAggregate>();
    const workoutCountsByKey = new Map<string, number>();

    const addToMap = (
      dateKey: string,
      kcal: number,
      minutes: number,
      category: string
    ) => {
      const prev = map.get(dateKey) || {
        kcal: 0,
        cardioKcal: 0,
        strengthKcal: 0,
        minutes: 0,
        sessions: 0,
      };
      map.set(dateKey, {
        kcal: prev.kcal + kcal,
        cardioKcal: prev.cardioKcal + (category === 'cardio' ? kcal : 0),
        strengthKcal: prev.strengthKcal + (category !== 'cardio' ? kcal : 0),
        minutes: prev.minutes + minutes,
        sessions: prev.sessions + 1,
      });
    };

    // Track all workout signatures (including Pending) so toggled-off workouts don't re-appear via activityHistory
    resolvedWorkouts.forEach((w) => {
      const sig = `${w.resolvedDateKey}|${w.name.trim().toLowerCase()}|${w.calories}|${w.minutes}`;
      workoutCountsByKey.set(sig, (workoutCountsByKey.get(sig) || 0) + 1);
      if (w.status === 'Completed') {
        const category = resolveWorkoutMeta(w.name, customWorkoutTypes).category;
        addToMap(w.resolvedDateKey, w.calories, w.minutes, category);
      }
    });

    const consumedCounts = new Map<string, number>();
    const extraLogs: typeof fitLogHistory = [];

    fitLogHistory.forEach((item) => {
      const sig = `${item.dateKey}|${item.entry.title.trim().toLowerCase()}|${item.kcal}|${item.minutes}`;
      const available = workoutCountsByKey.get(sig) || 0;
      const used = consumedCounts.get(sig) || 0;
      if (used < available) {
        consumedCounts.set(sig, used + 1);
        return;
      }
      // Also guard against duplicate archived logs matching an existing workout title/calories on the same date
      const matchesExistingTitle = resolvedWorkouts.some(
        (w) =>
          w.resolvedDateKey === item.dateKey &&
          w.name.trim().toLowerCase() === item.entry.title.trim().toLowerCase() &&
          (w.calories === item.kcal || w.minutes === item.minutes)
      );
      if (matchesExistingTitle) return;

      extraLogs.push(item);
      addToMap(item.dateKey, item.kcal, item.minutes, item.category);
    });

    return { dailyFitMap: map, archivedExtraLogs: extraLogs };
  }, [customWorkoutTypes, fitLogHistory, resolvedWorkouts]);

  // Current real week (Mon–Sun) KPIs
  const currentWeekBounds = useMemo(() => {
    const start = getMondayOfDate(nowDate);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const startKey = getLocalDateKey(start);
    const endKey = getLocalDateKey(end);
    return { start, end, startKey, endKey };
  }, [nowDate]);

  const currentWeekStats = useMemo(() => {
    let kcal = 0;
    let minutes = 0;
    let sessions = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(currentWeekBounds.start);
      d.setDate(currentWeekBounds.start.getDate() + i);
      const stats = dailyFitMap.get(getLocalDateKey(d));
      if (stats) {
        kcal += stats.kcal;
        minutes += stats.minutes;
        sessions += stats.sessions;
      }
    }
    return { kcal, minutes, sessions };
  }, [currentWeekBounds.start, dailyFitMap]);

  const weekWorkouts = useMemo(
    () =>
      resolvedWorkouts.filter(
        (w) =>
          w.resolvedDateKey >= currentWeekBounds.startKey &&
          w.resolvedDateKey <= currentWeekBounds.endKey
      ),
    [currentWeekBounds.endKey, currentWeekBounds.startKey, resolvedWorkouts]
  );

  const todayWorkouts = useMemo(
    () => resolvedWorkouts.filter((w) => w.resolvedDateKey === todayDateKey),
    [resolvedWorkouts, todayDateKey]
  );

  const displayedSplitWorkouts =
    splitFilter === 'today'
      ? todayWorkouts
      : splitFilter === 'week'
        ? weekWorkouts
        : resolvedWorkouts;
  const displayedSplitDone = displayedSplitWorkouts.filter((w) => w.status === 'Completed').length;
  const displayedSplitMinutes = displayedSplitWorkouts.reduce((sum, w) => sum + w.minutes, 0);

  const activeRemindersCount = gymPlans.filter((p) => p.remind).length;

  // Dynamic Chart: Weekly / Monthly / Yearly
  const weekView = useMemo(() => {
    const start = getMondayOfDate(nowDate);
    start.setDate(start.getDate() + weekOffset * 7);
    const raw = WEEKLY_TRAINING_LOAD.map((base, idx) => {
      const d = new Date(start);
      d.setDate(start.getDate() + idx);
      const dateKey = getLocalDateKey(d);
      const stats = dailyFitMap.get(dateKey);
      const kcal = stats?.kcal ?? 0;
      const minutes = stats?.minutes ?? 0;
      const sessions = stats?.sessions ?? 0;
      const kind: 'rest' | 'strength' | 'cardio' =
        kcal === 0
          ? 'rest'
          : (stats?.cardioKcal ?? 0) > (stats?.strengthKcal ?? 0)
            ? 'cardio'
            : 'strength';
      return {
        label: base.day,
        subLabel: `${d.getDate()}/${d.getMonth() + 1}`,
        dateKey,
        isCurrent: dateKey === todayDateKey,
        kcal,
        minutes,
        sessions,
        kind,
      };
    });
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const maxKcal = Math.max(800, ...raw.map((r) => r.kcal));
    return {
      title: `${formatShortDateFromKey(getLocalDateKey(start))} – ${formatShortDateFromKey(getLocalDateKey(end))} ${end.getFullYear()}`,
      bars: raw.map((r) => ({
        ...r,
        height: r.kcal === 0 ? 0 : Math.min(100, Math.max(12, Math.round((r.kcal / maxKcal) * 100))),
      })),
      totalKcal: raw.reduce((s, r) => s + r.kcal, 0),
      totalMinutes: raw.reduce((s, r) => s + r.minutes, 0),
      totalSessions: raw.reduce((s, r) => s + r.sessions, 0),
    };
  }, [dailyFitMap, nowDate, todayDateKey, weekOffset]);

  const monthView = useMemo(() => {
    const target = new Date(nowDate.getFullYear(), nowDate.getMonth() + monthOffset, 1, 12, 0, 0, 0);
    const year = target.getFullYear();
    const monthIdx = target.getMonth();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const raw = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const dateKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const stats = dailyFitMap.get(dateKey);
      const kcal = stats?.kcal ?? 0;
      const minutes = stats?.minutes ?? 0;
      const sessions = stats?.sessions ?? 0;
      const kind: 'rest' | 'strength' | 'cardio' =
        kcal === 0
          ? 'rest'
          : (stats?.cardioKcal ?? 0) > (stats?.strengthKcal ?? 0)
            ? 'cardio'
            : 'strength';
      return {
        label: String(dayNum),
        subLabel: '',
        dateKey,
        isCurrent: dateKey === todayDateKey,
        kcal,
        minutes,
        sessions,
        kind,
      };
    });
    const maxKcal = Math.max(600, ...raw.map((r) => r.kcal));
    return {
      title: `${MONTH_NAMES_FULL[monthIdx]} ${year}`,
      bars: raw.map((r) => ({
        ...r,
        height: r.kcal === 0 ? 0 : Math.min(100, Math.max(10, Math.round((r.kcal / maxKcal) * 100))),
      })),
      totalKcal: raw.reduce((s, r) => s + r.kcal, 0),
      totalMinutes: raw.reduce((s, r) => s + r.minutes, 0),
      totalSessions: raw.reduce((s, r) => s + r.sessions, 0),
    };
  }, [dailyFitMap, monthOffset, nowDate, todayDateKey]);

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    dailyFitMap.forEach((_val, dateKey) => {
      const yr = Number(dateKey.slice(0, 4));
      if (yr >= 2000 && yr <= 2100) years.add(yr);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, dailyFitMap]);

  const activeYearlyYear = availableYears.includes(selectedYear) ? selectedYear : currentYear;
  const isViewingCurrentYear = activeYearlyYear === currentYear;

  const yearlyData = useMemo(() => {
    const buckets = Array.from({ length: 12 }, (_, idx) => ({
      month: MONTH_LABELS[idx],
      kcal: 0,
      cardioKcal: 0,
      strengthKcal: 0,
      minutes: 0,
      sessions: 0,
      isCurrent: isViewingCurrentYear && idx === currentMonthIdx,
    }));
    dailyFitMap.forEach((stats, dateKey) => {
      const yr = Number(dateKey.slice(0, 4));
      if (yr !== activeYearlyYear) return;
      const mIdx = Math.max(0, Math.min(11, (Number(dateKey.slice(5, 7)) || 1) - 1));
      buckets[mIdx].kcal += stats.kcal;
      buckets[mIdx].cardioKcal += stats.cardioKcal;
      buckets[mIdx].strengthKcal += stats.strengthKcal;
      buckets[mIdx].minutes += stats.minutes;
      buckets[mIdx].sessions += stats.sessions;
    });
    const maxKcal = Math.max(500, ...buckets.map((b) => b.kcal));
    const bars = buckets.map((b) => ({
      ...b,
      kind: (b.kcal === 0
        ? 'rest'
        : b.cardioKcal > b.strengthKcal
          ? 'cardio'
          : 'strength') as 'rest' | 'strength' | 'cardio',
      height: b.kcal === 0 ? 0 : Math.min(100, Math.max(10, Math.round((b.kcal / maxKcal) * 100))),
    }));
    const totalKcal = buckets.reduce((s, b) => s + b.kcal, 0);
    const totalMinutes = buckets.reduce((s, b) => s + b.minutes, 0);
    const totalSessions = buckets.reduce((s, b) => s + b.sessions, 0);

    const yearSessionCards = [
      ...resolvedWorkouts
        .filter(
          (w) =>
            w.status === 'Completed' && Number(w.resolvedDateKey.slice(0, 4)) === activeYearlyYear
        )
        .map((w) => ({
          id: w.id,
          title: w.name,
          dateKey: w.resolvedDateKey,
          minutes: w.minutes,
          kcal: w.calories,
        })),
      ...archivedExtraLogs
        .filter((h) => h.year === activeYearlyYear)
        .map((h) => ({
          id: h.entry.id,
          title: h.entry.title,
          dateKey: h.dateKey,
          minutes: h.minutes,
          kcal: h.kcal,
        })),
    ]
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 9);

    return { bars, totalKcal, totalMinutes, totalSessions, yearSessionCards };
  }, [activeYearlyYear, archivedExtraLogs, currentMonthIdx, dailyFitMap, isViewingCurrentYear, resolvedWorkouts]);

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planFocus.trim()) return;
    await addGymPlan({
      day: planDay,
      focus: planFocus,
      time: planTime,
      duration: '45 min',
      remind: planRemind,
    });
    setPlanFocus('');
    setShowPlanForm(false);
  };

  const handleSelectWorkoutType = (typeId: string) => {
    setSelectedWorkoutTypeId(typeId);
    setWFieldValues({});
  };

  const handleWorkoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fields = selectedWorkoutType.fields;
    const minutes = Math.max(1, Math.min(600, Math.round(Number(wFieldValues.t) || 30)));
    const details = formatWorkoutDetails(fields, wFieldValues) || `${minutes} menit`;
    const rawName = wSessionName.trim();
    const resolvedInputIcon = rawName
      ? resolveWorkoutMeta(rawName, customWorkoutTypes).icon
      : '';
    const finalName = !rawName
      ? selectedWorkoutType.label
      : resolvedInputIcon === selectedWorkoutType.icon ||
          rawName.toLowerCase().includes(selectedWorkoutType.label.toLowerCase())
        ? rawName
        : `${selectedWorkoutType.label} · ${rawName}`;
    const calories = estimateWorkoutCalories(selectedWorkoutType, minutes, wFieldValues.c);
    const workoutDate = ISO_DATE_RE.test(wDate) ? wDate : todayDateKey;

    await logWorkout({
      name: finalName,
      details,
      calories,
      minutes,
      workoutDate,
    });
    setWSessionName('');
    setWFieldValues({});
    setWDate(todayDateKey);
    onCloseLogModal();
  };

  const handleSaveWorkoutDate = async (item: ResolvedWorkout) => {
    if (!ISO_DATE_RE.test(editingDateValue)) return;
    await updateWorkoutEntry(item.id, {
      name: item.name,
      details: item.details,
      calories: item.calories,
      minutes: item.minutes,
      status: item.status,
      workoutDate: editingDateValue,
    });
    setEditingDateId(null);
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1`}
    >
      <div className={`grid ${gridCols} items-stretch`}>
        {/* 4 Top KPI Cards (Scoped to current real week Mon–Sun) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-3 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-3`}
        >
          <header className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Active Burn
            </h2>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums"
            >
              <span className="font-label text-label-sm">{currentWeekStats.sessions} done</span>
            </span>
          </header>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {currentWeekStats.kcal.toLocaleString('en-US')} kcal
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            This week · {currentWeekStats.sessions}{' '}
            {currentWeekStats.sessions === 1 ? 'session' : 'sessions'}
          </p>
        </article>

        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-3 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-3`}
        >
          <header className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Active Minutes
            </h2>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums"
            >
              <span className="font-label text-label-sm">
                {Math.min(100, Math.round((currentWeekStats.minutes / 300) * 100))}%
              </span>
            </span>
          </header>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {currentWeekStats.minutes} min
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Weekly goal: 300 min
          </p>
        </article>

        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-3 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-3`}
        >
          <header className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Logged Sessions
            </h2>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums"
            >
              <span className="font-label text-label-sm">{resolvedWorkouts.length} total</span>
            </span>
          </header>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {currentWeekStats.sessions} done
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {currentWeekStats.sessions > 0
              ? 'This week · Saved by input date'
              : 'Log a workout to get started'}
          </p>
        </article>

        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-3 p-5 md:p-6'
          } rounded-xl bg-gradient-to-br from-light-primary-container to-light-primary text-light-on-primary shadow-md flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-1">
            <h2 className="font-title text-title-lg text-light-on-primary">
              Recovery Score:{' '}
              {reflections.length > 0 || hub.hr !== '-'
                ? `${Math.round(hub.energyLevel * 10)}%`
                : '—'}
            </h2>
            <p className="font-body text-body-sm text-light-on-primary-container">
              {hub.hr !== '-'
                ? `Resting HR ${hub.hr}. Energy level ${hub.energyLevel}/10.`
                : 'Record resting HR in LAZUMed or mood energy in LAZUMind.'}
            </p>
          </header>
          <footer className="flex items-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-sm">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                bolt
              </span>{' '}
              {reflections.length > 0 || hub.hr !== '-'
                ? hub.energyLevel >= 7
                  ? 'Optimal Zone'
                  : 'Moderate Zone'
                : 'Ready to track'}
            </span>
          </footer>
        </article>

        {/* Training Load Chart (Weekly / Monthly / Yearly) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {chartRange === 'week'
                    ? 'Weekly Training Load'
                    : chartRange === 'month'
                      ? 'Monthly Training Load'
                      : `Yearly Training Load (${activeYearlyYear})`}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {chartRange === 'week'
                    ? `${weekView.title} · ${weekView.totalKcal.toLocaleString('en-US')} kcal · ${weekView.totalMinutes} min`
                    : chartRange === 'month'
                      ? `${monthView.title} · ${monthView.totalKcal.toLocaleString('en-US')} kcal · ${monthView.totalMinutes} min`
                      : `${isViewingCurrentYear ? 'Tahun berjalan' : `Arsip ${activeYearlyYear}`} · ${yearlyData.totalKcal.toLocaleString('en-US')} kcal · ${yearlyData.totalMinutes} min`}
                </p>
              </div>
              <div
                role="group"
                aria-label="Rentang grafik latihan"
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
                    aria-pressed={chartRange === tab.id}
                    onClick={() => setChartRange(tab.id)}
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                      chartRange === tab.id
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />{' '}
                  Strength
                </span>
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="w-2.5 h-2.5 rounded-full bg-success" /> Cardio
                </span>
              </div>

              {chartRange === 'week' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setWeekOffset((prev) => prev - 1)}
                    aria-label="Minggu sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {weekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setWeekOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Minggu Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={weekOffset >= 0}
                    onClick={() => setWeekOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Minggu berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {chartRange === 'month' && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMonthOffset((prev) => prev - 1)}
                    aria-label="Bulan sebelumnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  {monthOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setMonthOffset(0)}
                      className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Bulan Ini
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={monthOffset >= 0}
                    onClick={() => setMonthOffset((prev) => Math.min(0, prev + 1))}
                    aria-label="Bulan berikutnya"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>
              )}

              {chartRange === 'year' && availableYears.length > 1 && (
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

          {chartRange === 'week' && (
            <div className="grid grid-cols-7 gap-2 md:gap-3 items-end h-52 pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {weekView.bars.map((bar) => (
                <div
                  key={bar.dateKey}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                  title={`${bar.label} (${formatShortDateFromKey(bar.dateKey)}): ${bar.kcal} kcal · ${bar.minutes} min · ${bar.sessions} sessions`}
                >
                  <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {bar.kcal}
                  </span>
                  <div
                    className={`w-full max-w-[40px] min-h-[3px] rounded-sm ${
                      bar.height === 0
                        ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                        : bar.kind === 'strength'
                          ? 'bg-light-primary dark:bg-dark-primary'
                          : 'bg-success'
                    } ${bar.isCurrent ? 'ring-2 ring-light-primary-container/40' : ''}`}
                    style={{ height: `${bar.height}%` }}
                  />
                  <div className="flex flex-col items-center leading-tight">
                    <span
                      className={`font-label text-label-sm ${
                        bar.isCurrent
                          ? 'text-light-primary dark:text-dark-primary'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {bar.label}
                    </span>
                    <span className="font-mono text-[10px] text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80 tabular-nums">
                      {bar.subLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {chartRange === 'month' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div
                className="grid gap-1 items-end h-52 min-w-[540px]"
                style={{ gridTemplateColumns: `repeat(${monthView.bars.length}, minmax(0, 1fr))` }}
              >
                {monthView.bars.map((bar) => (
                  <div
                    key={bar.dateKey}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                    title={`${formatShortDateFromKey(bar.dateKey)}: ${bar.kcal} kcal · ${bar.minutes} min · ${bar.sessions} sessions`}
                  >
                    <div className="flex-1 w-full flex flex-col items-center justify-end gap-0.5">
                      {bar.kcal > 0 && (
                        <span className="font-mono text-[9px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {bar.kcal}
                        </span>
                      )}
                      <div
                        className={`w-full max-w-[14px] min-h-[3px] rounded-sm ${
                          bar.height === 0
                            ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                            : bar.kind === 'strength'
                              ? 'bg-light-primary dark:bg-dark-primary'
                              : 'bg-success'
                        } ${bar.isCurrent ? 'ring-2 ring-light-primary-container/40' : ''}`}
                        style={{ height: `${bar.height}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        bar.isCurrent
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

          {chartRange === 'year' && (
            <div className="overflow-x-auto no-scrollbar pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div className="grid grid-cols-12 gap-1.5 items-end h-52 min-w-[460px]">
                {yearlyData.bars.map((bar) => (
                  <div
                    key={bar.month}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                    title={`${bar.month} ${activeYearlyYear}: ${bar.kcal} kcal · ${bar.minutes} min · ${bar.sessions} sessions`}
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
                            : bar.kind === 'cardio'
                              ? 'bg-success'
                              : 'bg-light-primary dark:bg-dark-primary'
                        } ${bar.isCurrent ? 'ring-2 ring-light-primary-container/40' : ''}`}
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

        {/* Workout Split (Today / This Week / All, with exact input date & inline edit date) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {splitFilter === 'today'
                    ? "Today's Workout Split"
                    : splitFilter === 'week'
                      ? 'This Week Workouts'
                      : 'All Logged Workouts'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {displayedSplitWorkouts.length}{' '}
                  {displayedSplitWorkouts.length === 1 ? 'exercise' : 'exercises'} · Est.{' '}
                  {displayedSplitMinutes} min
                </p>
              </div>
              <span
                role="status"
                className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums shrink-0"
              >
                <span className="font-label text-label-sm">
                  {displayedSplitDone}/{displayedSplitWorkouts.length} Done
                </span>
              </span>
            </div>

            <div
              role="group"
              aria-label="Filter daftar latihan"
              className="inline-flex self-start items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
            >
              {(
                [
                  { id: 'today', label: 'Hari Ini' },
                  { id: 'week', label: 'Minggu Ini' },
                  { id: 'all', label: 'Semua' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={splitFilter === tab.id}
                  onClick={() => setSplitFilter(tab.id)}
                  className={`px-2.5 py-0.5 rounded-full font-label text-label-sm transition-colors ${
                    splitFilter === tab.id
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </header>

          {displayedSplitWorkouts.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-center border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {splitFilter === 'today'
                  ? 'Belum ada latihan tercatat untuk hari ini.'
                  : splitFilter === 'week'
                    ? 'Belum ada latihan tercatat minggu ini.'
                    : 'No workouts logged yet. Click Log Workout to add your first exercise.'}
              </p>
              {splitFilter !== 'all' && resolvedWorkouts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSplitFilter('all')}
                  className="px-3 py-1 rounded-full border border-light-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary"
                >
                  Lihat Semua ({resolvedWorkouts.length})
                </button>
              )}
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5 max-h-[260px] overflow-y-auto pr-0.5">
              {displayedSplitWorkouts.map((item) => {
                const isDone = item.status === 'Completed';
                const isNext = item.status === 'Up Next';
                const sportMeta = resolveWorkoutMeta(item.name, customWorkoutTypes);
                const isEditingDate = editingDateId === item.id;
                return (
                  <li key={item.id} className="flex flex-col gap-1.5">
                    <div
                      className={`w-full flex items-center justify-between gap-2.5 p-3 rounded-[12px] transition-colors ${
                        isDone
                          ? 'bg-light-surface-container-low dark:bg-dark-surface-container'
                          : 'border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void toggleWorkoutStatus(item.id)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <span
                          className={`inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 ${
                            isDone
                              ? 'bg-success-container text-on-success-container'
                              : isNext
                                ? 'bg-light-primary-container/20 text-light-primary dark:bg-dark-surface-container-high dark:text-dark-primary'
                                : 'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                            {sportMeta.icon}
                          </span>
                        </span>
                        <div className="min-w-0">
                          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {item.name}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate">
                            {formatWeekdayShortDate(item.resolvedDateKey)} · {item.calories} kcal ·{' '}
                            {item.details}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingDate) {
                              setEditingDateId(null);
                            } else {
                              setEditingDateId(item.id);
                              setEditingDateValue(item.resolvedDateKey);
                            }
                          }}
                          title="Ubah tanggal latihan"
                          aria-label={`Ubah tanggal ${item.name}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high text-light-on-surface-variant"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            calendar_month
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleWorkoutStatus(item.id)}
                          className={`inline-flex items-center gap-1 font-label text-label-sm ${
                            isDone
                              ? 'text-on-success-container dark:text-success'
                              : isNext
                                ? 'text-light-primary dark:text-dark-primary'
                                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          }`}
                        >
                          {isDone && (
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              check_circle
                            </span>
                          )}
                          <span>{item.status}</span>
                        </button>
                      </div>
                    </div>

                    {isEditingDate && (
                      <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container-high">
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Tanggal:
                        </span>
                        <input
                          type="date"
                          value={editingDateValue}
                          onChange={(e) => setEditingDateValue(e.target.value)}
                          className="rounded-[8px] border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2 py-1 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveWorkoutDate(item)}
                          className="px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDateId(null)}
                          className="px-2.5 py-1 rounded-full border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                        >
                          Batal
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Weekly Gym Plan & Reminders */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-5`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Weekly Gym Plan &amp; Reminders
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                This Week · Active reminders appear on your Overview
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container tabular-nums"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  notifications_active
                </span>
                <span className="font-label text-label-sm">
                  {activeRemindersCount} {activeRemindersCount === 1 ? 'Reminder' : 'Reminders'} On
                </span>
              </span>
              <button
                type="button"
                aria-expanded={showPlanForm}
                onClick={() => setShowPlanForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add_alarm
                </span>
                <span>Add Gym Plan</span>
              </button>
            </div>
          </header>

          {showPlanForm && (
            <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-4">
              <form
                onSubmit={handlePlanSubmit}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
              >
                <label className="lg:col-span-3 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Day (This Week)
                  </span>
                  <select
                    value={planDay}
                    onChange={(e) => setPlanDay(e.target.value)}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none"
                  >
                    {weekDayOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="lg:col-span-4 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Gym Focus / Split
                  </span>
                  <input
                    type="text"
                    required
                    value={planFocus}
                    onChange={(e) => setPlanFocus(e.target.value)}
                    placeholder="e.g., Push Day & Shoulders"
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="lg:col-span-2 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Reminder Time
                  </span>
                  <input
                    type="time"
                    required
                    value={planTime}
                    onChange={(e) => setPlanTime(e.target.value)}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="lg:col-span-1 flex items-center gap-2 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={planRemind}
                    onChange={(e) => setPlanRemind(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                  />
                  <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                    Alert
                  </span>
                </label>

                <div className="lg:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      check
                    </span>
                    <span>Save Plan</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {gymPlans.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-4 text-center border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              No gym plans scheduled yet. Click Add Gym Plan to create your first session reminder.
            </p>
          ) : (
            <div
              className={`grid ${
                isMobilePreview
                  ? 'grid-cols-1 gap-3'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5'
              }`}
            >
              {gymPlans.map((plan) => (
                <div
                  key={plan.id}
                  className={`p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border ${
                    plan.isToday
                      ? 'border-light-primary/30 dark:border-dark-primary/40'
                      : 'border-light-outline-variant/50 dark:border-dark-outline-variant/50'
                  } flex flex-col justify-between gap-3`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`font-mono text-mono-md ${
                          plan.isToday
                            ? 'text-light-primary dark:text-dark-primary'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {plan.day}
                      </span>
                      <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mt-0.5">
                        {plan.focus}
                      </h3>
                    </div>
                    {plan.isToday && (
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        Today
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {plan.time} · {plan.duration}
                    </span>
                    <button
                      type="button"
                      aria-pressed={plan.remind}
                      onClick={() => void toggleGymReminder(plan.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-sm transition-colors duration-state-change ${
                        plan.remind
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container-high dark:bg-dark-surface-container-highest text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        {plan.remind ? 'notifications_active' : 'notifications_off'}
                      </span>
                      <span>{plan.remind ? 'On' : 'Off'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Yearly Workout History */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-5`}
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Yearly Workout History ({activeYearlyYear})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {isViewingCurrentYear ? 'Tahun berjalan' : `Arsip ${activeYearlyYear}`} ·{' '}
                {yearlyData.totalSessions} {yearlyData.totalSessions === 1 ? 'session' : 'sessions'} ·{' '}
                {yearlyData.totalMinutes.toLocaleString('en-US')} min
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {availableYears.length > 1 && (
                <div
                  role="group"
                  aria-label="Pilih tahun riwayat latihan"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
                >
                  {availableYears.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setSelectedYear(yr)}
                      aria-pressed={activeYearlyYear === yr}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                        activeYearlyYear === yr
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
              <span
                role="status"
                className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums shrink-0"
              >
                <span className="font-label text-label-sm">
                  {yearlyData.totalKcal.toLocaleString('en-US')} kcal
                </span>
              </span>
            </div>
          </header>

          <div className="overflow-x-auto no-scrollbar">
            <div className="grid grid-cols-12 gap-1.5 items-end h-48 min-w-[460px] pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {yearlyData.bars.map((bar) => (
                <div
                  key={bar.month}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                  title={`${bar.month} ${activeYearlyYear}: ${bar.kcal} kcal · ${bar.minutes} min · ${bar.sessions} sessions`}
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
                          : bar.isCurrent
                            ? 'bg-light-primary dark:bg-dark-primary ring-2 ring-light-primary-container/40'
                            : 'bg-success'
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

          {yearlyData.yearSessionCards.length > 0 && (
            <div className="pt-3 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex flex-col gap-2">
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Recent Sessions ({activeYearlyYear})
              </p>
              <div
                className={`grid ${
                  isMobilePreview ? 'grid-cols-1 gap-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
                }`}
              >
                {yearlyData.yearSessionCards.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                        {item.title}
                      </p>
                      <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate">
                        {formatWeekdayShortDate(item.dateKey)} · {item.minutes} min
                      </p>
                    </div>
                    <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                      {item.kcal} kcal
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* Log Workout Modal */}
      {logModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workout-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseLogModal();
          }}
        >
          <div className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 shadow-xl flex flex-col gap-4 my-auto max-h-[90vh] overflow-y-auto">
            <header className="flex items-center justify-between gap-3">
              <div>
                <h2
                  id="workout-modal-title"
                  className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
                >
                  Log Workout
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Pilih tanggal latihan, jenis olahraga, dan isi metrik latihan Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseLogModal}
                aria-label="Close modal"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <form onSubmit={handleWorkoutSubmit} className="flex flex-col gap-4">
              {/* Jenis Workout Selector */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Jenis Workout
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        sessionStorage.setItem('lazuverse_settings_tab', 'fit');
                      } catch {
                        // ignore
                      }
                      onCloseLogModal();
                      setActiveModule('settings');
                    }}
                    className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      tune
                    </span>
                    <span>Atur Olahraga Lain di Settings</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {allWorkoutTypes.map((type) => {
                    const isSelected = selectedWorkoutType.id === type.id;
                    return (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => handleSelectWorkoutType(type.id)}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] border text-left transition-colors ${
                          isSelected
                            ? 'bg-light-primary text-light-on-primary border-light-primary shadow-sm'
                            : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                          {type.icon}
                        </span>
                        <span className="font-label text-label-sm leading-tight line-clamp-2">
                          {type.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tanggal Latihan & Nama Sesi */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <label className="sm:col-span-5 flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Tanggal Latihan
                  </span>
                  <input
                    type="date"
                    required
                    value={wDate}
                    onChange={(e) => setWDate(e.target.value)}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3 py-2.5 tabular-nums focus:border-light-primary focus:outline-none w-full"
                  />
                </label>

                <label className="sm:col-span-7 flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Nama Sesi{' '}
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-body">
                      (opsional)
                    </span>
                  </span>
                  <input
                    type="text"
                    value={wSessionName}
                    onChange={(e) => setWSessionName(e.target.value)}
                    placeholder={selectedWorkoutType.example}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none w-full"
                  />
                </label>
              </div>

              {/* Dynamic Fields per Selected Workout Type */}
              <div
                className={`grid ${
                  selectedWorkoutType.fields.length === 2
                    ? 'grid-cols-2'
                    : selectedWorkoutType.fields.length === 1
                      ? 'grid-cols-1'
                      : 'grid-cols-1 sm:grid-cols-3'
                } gap-3`}
              >
                {selectedWorkoutType.fields.map((fieldKey) => {
                  const meta = WORKOUT_FIELD_META[fieldKey];
                  return (
                    <label key={fieldKey} className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                        {meta.label}
                      </span>
                      <input
                        type={meta.inputType}
                        step={meta.step}
                        min={meta.min}
                        max={meta.max}
                        required
                        value={wFieldValues[fieldKey] ?? ''}
                        onChange={(e) =>
                          setWFieldValues((prev) => ({
                            ...prev,
                            [fieldKey]: e.target.value,
                          }))
                        }
                        placeholder={meta.placeholder}
                        className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 tabular-nums focus:border-light-primary focus:outline-none"
                      />
                    </label>
                  );
                })}
              </div>

              <footer className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseLogModal}
                  className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  Save Workout
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
