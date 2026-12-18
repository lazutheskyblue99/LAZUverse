import { useEffect, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import {
  getLocalDateKey,
  WEEKLY_CALORIE_BALANCE,
  YEARLY_CALORIE_AVERAGE,
} from '../data/defaults';

export function DietHero({
  quickOpen,
  onToggleQuick,
}: {
  quickOpen: boolean;
  onToggleQuick: () => void;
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
          Track daily calories, macro nutrient targets, and hydration.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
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
}: {
  quickOpen: boolean;
  onCloseQuick: () => void;
}) {
  const { hub, activityHistory, updateDiet, addWaterGlass, isMobilePreview } = useLazu();

  const [calInput, setCalInput] = useState(String(hub.calories));
  const [proInput, setProInput] = useState(String(hub.protein));
  const [carbInput, setCarbInput] = useState(String(hub.carbs));
  const [fatInput, setFatInput] = useState(String(hub.fats));

  useEffect(() => {
    setCalInput(String(hub.calories));
    setProInput(String(hub.protein));
    setCarbInput(String(hub.carbs));
    setFatInput(String(hub.fats));
  }, [hub.calories, hub.carbs, hub.fats, hub.protein]);

  const pct = Math.round((hub.calories / Math.max(1, hub.calorieTarget)) * 100);
  const remaining = hub.calorieTarget - hub.calories;
  const glassesCount = Math.min(10, Math.round(hub.waterLiters / 0.25));
  const todayShortLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
  const todayWeekday = new Date().toLocaleDateString('en-US', { weekday: 'short' });
  const currentMonthShort = new Date().toLocaleDateString('en-US', { month: 'short' });
  const currentYear = new Date().getFullYear();

  const weeklyBars = WEEKLY_CALORIE_BALANCE.map((bar) =>
    bar.day === todayWeekday && hub.calories > 0
      ? {
          ...bar,
          kcal: hub.calories,
          height: Math.min(100, Math.max(12, Math.round((hub.calories / Math.max(1, hub.calorieTarget)) * 100))),
          tone: 'success' as const,
        }
      : bar
  );

  const yearlyBars = YEARLY_CALORIE_AVERAGE.map((bar) =>
    bar.month === currentMonthShort && hub.calories > 0
      ? {
          ...bar,
          kcal: hub.calories,
          height: Math.min(100, Math.max(12, Math.round((hub.calories / Math.max(1, hub.calorieTarget)) * 100))),
          tone: 'current' as const,
        }
      : bar
  );

  // Build daily hydration map (dateKey -> liters) from activityHistory + today's live hub.waterLiters
  const nowDate = new Date();
  const todayKey = getLocalDateKey(nowDate);
  const dailyHydrationMap = new Map<string, number>();

  for (const entry of activityHistory) {
    if (entry.module !== 'LAZUEat') continue;
    const isHydrationEntry =
      entry.action.toLowerCase().includes('hydration') ||
      entry.title.toLowerCase().includes('minum');
    if (!isHydrationEntry || !entry.dateKey) continue;

    const match =
      entry.title.match(/([0-9]+(?:\.[0-9]+)?)\s*L\b/i) ||
      entry.details.match(/([0-9]+(?:\.[0-9]+)?)\s*L\b/i);
    if (!match) continue;
    const liters = Math.max(0, Math.round(Number(match[1]) * 100) / 100);
    if (!Number.isFinite(liters)) continue;

    const existing = dailyHydrationMap.get(entry.dateKey) ?? 0;
    if (liters > existing) {
      dailyHydrationMap.set(entry.dateKey, liters);
    }
  }

  if (!hub.hydrationDate || hub.hydrationDate === todayKey) {
    dailyHydrationMap.set(todayKey, Math.max(0, Math.round(hub.waterLiters * 100) / 100));
  }

  const formatLiters = (val: number) =>
    val > 0 ? `${Number(val.toFixed(2))}L` : '0';

  const dayOfWeek = nowDate.getDay(); // 0=Sun, 1=Mon, ...
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayDate = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + mondayOffset);
  const weekDayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const weeklyHydrationBars = weekDayLabels.map((day, idx) => {
    const dt = new Date(mondayDate.getFullYear(), mondayDate.getMonth(), mondayDate.getDate() + idx);
    const key = getLocalDateKey(dt);
    const liters = dailyHydrationMap.get(key) ?? 0;
    const isToday = key === todayKey;
    const height = liters > 0 ? Math.min(100, Math.max(12, Math.round((liters / 2.5) * 100))) : 0;
    return {
      day,
      key,
      liters,
      height,
      isToday,
      tone: liters >= 2.5 ? ('success' as const) : isToday ? ('primary' as const) : ('tertiary' as const),
    };
  });

  const weeklyWaterTotal = Math.round(
    weeklyHydrationBars.reduce((sum, b) => sum + b.liters, 0) * 100
  ) / 100;
  const activeWeeklyWaterDays = weeklyHydrationBars.filter((b) => b.liters > 0);
  const weeklyWaterAvg =
    activeWeeklyWaterDays.length > 0
      ? Math.round((weeklyWaterTotal / activeWeeklyWaterDays.length) * 100) / 100
      : 0;

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const currentMonthIdx = nowDate.getMonth();

  const yearlyHydrationBars = monthNames.map((month, idx) => {
    const prefix = `${currentYear}-${String(idx + 1).padStart(2, '0')}-`;
    const values: number[] = [];
    dailyHydrationMap.forEach((liters, key) => {
      if (key.startsWith(prefix) && liters > 0) {
        values.push(liters);
      }
    });
    const avgLiters =
      values.length > 0
        ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 100) / 100
        : 0;
    const height =
      avgLiters > 0 ? Math.min(100, Math.max(12, Math.round((avgLiters / 2.5) * 100))) : 0;
    const isCurrent = idx === currentMonthIdx;
    return {
      month,
      liters: avgLiters,
      height,
      tone: avgLiters >= 2.5 ? ('success' as const) : isCurrent ? ('current' as const) : ('primary' as const),
      isCurrent,
    };
  });

  const activeYearlyMonths = yearlyHydrationBars.filter((b) => b.liters > 0);
  const yearlyWaterAvg =
    activeYearlyMonths.length > 0
      ? Math.round(
          (activeYearlyMonths.reduce((sum, b) => sum + b.liters, 0) / activeYearlyMonths.length) * 100
        ) / 100
      : 0;

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateDiet(
      Number(calInput) || 0,
      Number(proInput) || 0,
      Number(carbInput) || 0,
      Number(fatInput) || 0
    );
    onCloseQuick();
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* Collapsible Quick Input Panel */}
      {quickOpen && (
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Quick Macro &amp; Calorie Input
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Update today&apos;s calorie intake and macronutrient totals directly.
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
            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Daily Calories (kcal)
              </span>
              <input
                type="number"
                min={0}
                max={6000}
                required
                value={calInput}
                onChange={(e) => setCalInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Protein (g)
              </span>
              <input
                type="number"
                min={0}
                max={500}
                required
                value={proInput}
                onChange={(e) => setProInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Carbs (g)
              </span>
              <input
                type="number"
                min={0}
                max={800}
                required
                value={carbInput}
                onChange={(e) => setCarbInput(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Healthy Fats (g)
              </span>
              <input
                type="number"
                min={0}
                max={300}
                required
                value={fatInput}
                onChange={(e) => setFatInput(e.target.value)}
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
        {/* Calorie Budget Summary */}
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
              {hub.calories.toLocaleString('en-US')} / {hub.calorieTarget.toLocaleString('en-US')}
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
          <header className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Macro Breakdown
            </h2>
            <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {hub.dietPlanLabel}
            </span>
          </header>
          <div className="grid grid-cols-3 gap-3 md:gap-4">
            <div className="p-3 md:p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Protein
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {hub.protein}g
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
                {hub.carbs}g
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
                {hub.fats}g
              </p>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                of {hub.fatsTarget}g
              </span>
            </div>
          </div>
        </article>

        {/* Hydration Highlight Card */}
        <article
          className={`${
            isMobilePreview ? 'order-1 p-4' : 'order-1 lg:order-3 lg:col-span-3 p-5 md:p-6'
          } rounded-xl bg-gradient-to-br from-light-primary-container to-light-primary text-light-on-primary shadow-md flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-light-on-primary">
                Hydration: {hub.waterLiters}L
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest/20 font-label text-label-sm text-light-on-primary">
                {todayShortLabel}
              </span>
            </div>
            <p className="font-body text-body-sm text-light-on-primary-container">
              {glassesCount} of 10 glasses completed.{' '}
              {hub.waterLiters === 0
                ? 'Tap below to start logging water intake.'
                : 'Target 2.5L daily · Reset otomatis ke 0L saat ganti hari.'}
            </p>
          </header>
          <footer className="flex items-center">
            <button
              type="button"
              onClick={() => void addWaterGlass()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                water_drop
              </span>
              <span>+250ml Water</span>
            </button>
          </footer>
        </article>

        {/* 7-Day Calorie Balance */}
        <article
          className={`${
            isMobilePreview ? 'order-4 p-4' : 'order-4 lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-5`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                7-Day Calorie Balance
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Daily target line: {hub.calorieTarget.toLocaleString('en-US')} kcal
              </p>
            </div>
          </header>
          <div className="grid grid-cols-7 gap-2 items-end h-56 pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            {weeklyBars.map((bar) => (
              <div key={bar.day} className="flex flex-col items-center gap-1.5 h-full justify-end">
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
                          : bar.tone === 'tertiary'
                            ? 'bg-light-tertiary dark:bg-dark-tertiary'
                            : 'bg-light-primary dark:bg-dark-primary'
                    }`}
                    style={{ height: `${bar.height}%` }}
                  />
                </div>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {bar.day}
                </span>
              </div>
            ))}
          </div>
        </article>

        {/* Yearly Monthly Average */}
        <article
          className={`${
            isMobilePreview ? 'order-5 p-4' : 'order-5 lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-5`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Yearly Monthly Average ({currentYear})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Monthly daily-average calories · Target: {hub.calorieTarget.toLocaleString('en-US')} kcal
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums shrink-0"
            >
              <span className="font-label text-label-sm">
                Avg {hub.calories.toLocaleString('en-US')} kcal
              </span>
            </span>
          </header>
          <div className="overflow-x-auto no-scrollbar">
            <div className="grid grid-cols-12 gap-1.5 items-end h-56 min-w-[460px] pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {yearlyBars.map((bar) => (
                <div key={bar.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="flex-1 w-full flex flex-col items-center justify-end gap-1">
                    <span
                      className={`font-mono text-label-sm tabular-nums ${
                        bar.tone === 'current'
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
                            : bar.tone === 'tertiary'
                              ? 'bg-light-tertiary dark:bg-dark-tertiary'
                              : bar.tone === 'current'
                                ? 'bg-light-primary dark:bg-dark-primary ring-2 ring-light-primary-container/40'
                                : 'bg-light-primary dark:bg-dark-primary'
                      }`}
                      style={{ height: `${bar.height}%` }}
                    />
                  </div>
                  <span
                    className={`font-label text-label-sm ${
                      bar.tone === 'current'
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
        </article>

        {/* Weekly Hydration Resume */}
        <article
          className={`${
            isMobilePreview ? 'order-6 p-4' : 'order-6 lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-5`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Weekly Hydration
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Target: 2.5L/day · Total minggu ini {formatLiters(weeklyWaterTotal)}
                {weeklyWaterTotal === 0 ? 'L' : ''}
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary tabular-nums shrink-0"
            >
              <span className="font-label text-label-sm">
                Avg {weeklyWaterAvg > 0 ? `${weeklyWaterAvg}L` : '0L'}
              </span>
            </span>
          </header>
          <div className="grid grid-cols-7 gap-2 items-end h-56 pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            {weeklyHydrationBars.map((bar) => (
              <div key={bar.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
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
                    }`}
                    style={{ height: `${bar.height}%` }}
                  />
                </div>
                <span
                  className={`font-label text-label-sm ${
                    bar.isToday
                      ? 'text-light-primary dark:text-dark-primary font-semibold'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {bar.day}
                </span>
              </div>
            ))}
          </div>
        </article>

        {/* Yearly Monthly Average Hydration */}
        <article
          className={`${
            isMobilePreview ? 'order-7 p-4' : 'order-7 lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-5`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Yearly Monthly Average Hydration ({currentYear})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Monthly daily-average hydration · Target: 2.5L/day
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums shrink-0"
            >
              <span className="font-label text-label-sm">
                Avg {yearlyWaterAvg > 0 ? `${yearlyWaterAvg}L` : '0L'}
              </span>
            </span>
          </header>
          <div className="overflow-x-auto no-scrollbar">
            <div className="grid grid-cols-12 gap-1.5 items-end h-56 min-w-[460px] pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {yearlyHydrationBars.map((bar) => (
                <div key={bar.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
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
        </article>
      </div>
    </main>
  );
}
