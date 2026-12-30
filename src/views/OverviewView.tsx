import { useEffect, useState, type FormEvent } from 'react';
import { useLazu } from '../context/LazuContext';
import {
  EXPENSE_APP_URL,
  formatAutoTimestamp,
  formatIdr,
  MOOD_CATEGORIES,
  MOOD_META_MAP,
  OVERVIEW_MONTHLY_WELLNESS,
  OVERVIEW_WEEKLY_WELLNESS,
  parseLocalDateKey,
} from '../data/defaults';
import type { MoodType } from '../types/lazuverse';

function getRealtimeGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function OverviewHero() {
  const { hub, user, isMobilePreview } = useLazu();
  const [now, setNow] = useState(() => new Date());
  const todayLabel = now.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
  const greeting = getRealtimeGreeting(now);
  const rawName = hub.displayName !== '-' ? hub.displayName : user?.displayName || '';
  const firstName = rawName.trim().split(/\s+/)[0] || '';

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    const timer = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      className={`max-w-[1200px] mx-auto ${
        isMobilePreview ? 'px-4 pt-2 flex-col items-start gap-3' : 'px-4 md:px-6 lg:px-8 pt-2 md:pt-6 flex-col md:flex-row md:items-end justify-between gap-3 md:gap-4'
      } flex`}
    >
      <div className="flex flex-col gap-1">
        <h1
          className={`font-display ${
            isMobilePreview ? 'text-headline-lg' : 'text-headline-lg md:text-display-lg'
          } text-light-on-primary text-balance`}
        >
          {greeting}
          {firstName ? `, ${firstName}` : ''}.
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Track your wellness, mood, daily hydration, and activity history in one place.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 md:gap-3">
        <div
          className={`inline-flex items-center gap-1.5 md:gap-2 ${
            isMobilePreview ? 'px-3 py-2' : 'px-3 py-2 md:px-4 md:py-2.5'
          } rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-sm`}
        >
          <span
            className={`material-symbols-outlined ${
              isMobilePreview ? 'text-[16px]' : 'text-[16px] md:text-[18px]'
            } text-light-primary`}
            aria-hidden="true"
          >
            calendar_today
          </span>
          <time
            dateTime={now.toISOString().slice(0, 10)}
            className={`font-label ${
              isMobilePreview ? 'text-label-sm' : 'text-label-sm md:text-label-md'
            } tabular-nums whitespace-nowrap`}
          >
            {todayLabel}
          </time>
        </div>

        <a
          href={EXPENSE_APP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center justify-center gap-1.5 md:gap-2 ${
            isMobilePreview ? 'px-3.5 py-2' : 'px-3.5 py-2 md:px-5 md:py-2.5'
          } rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap`}
        >
          <span
            className={`font-label ${
              isMobilePreview ? 'text-label-sm' : 'text-label-sm md:text-label-lg'
            }`}
          >
            Open Expense Web
          </span>
          <span
            className={`material-symbols-outlined ${
              isMobilePreview ? 'text-[16px]' : 'text-[16px] md:text-[18px]'
            }`}
            aria-hidden="true"
          >
            open_in_new
          </span>
        </a>
      </div>
    </section>
  );
}

export function OverviewView() {
  const {
    hub,
    workouts,
    gymPlans,
    medicalRecords,
    reflections,
    activityHistory,
    lazufinExpense,
    refreshingLazufin,
    refreshLazufinSync,
    updateMoodAndEnergy,
    addReflection,
    user,
    signInWithGoogle,
    setActiveModule,
    isMobilePreview,
    todayDateKey,
  } = useLazu();
  const [timeframe, setTimeframe] = useState<'Monthly' | 'Weekly'>('Monthly');
  const [moodDraft, setMoodDraft] = useState<MoodType>(hub.activeMood);
  const [energyDraft, setEnergyDraft] = useState<number>(hub.energyLevel);
  const [moodNoteDraft, setMoodNoteDraft] = useState('');
  const [savingMood, setSavingMood] = useState(false);
  const [showExpenseNominal, setShowExpenseNominal] = useState(false);
  const [liveClock, setLiveClock] = useState(() => new Date());

  useEffect(() => {
    setMoodDraft(hub.activeMood);
    setEnergyDraft(hub.energyLevel);
  }, [hub.activeMood, hub.energyLevel]);

  useEffect(() => {
    const timer = window.setInterval(() => setLiveClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleQuickMoodCheckIn = async (e: FormEvent) => {
    e.preventDefault();
    if (savingMood) return;
    setSavingMood(true);
    try {
      const parsedEnergy = Math.max(1, Math.min(10, energyDraft || hub.energyLevel || 8));
      await addReflection({
        mood: moodDraft,
        energy: parsedEnergy,
        note: moodNoteDraft,
      });
      setMoodNoteDraft('');
    } finally {
      setSavingMood(false);
    }
  };

  const currentMoodMeta = MOOD_META_MAP[hub.activeMood] || MOOD_META_MAP.Good;

  const formatExpenseAmount = (amount: number) =>
    lazufinExpense.currency === 'USD'
      ? `$${Math.round(amount / 15500).toLocaleString('en-US')}`
      : formatIdr(amount);

  const maskedExpenseAmount = lazufinExpense.currency === 'USD' ? '$ •••••' : 'Rp •••••••';
  const displayedExpenseAmount = showExpenseNominal
    ? formatExpenseAmount(lazufinExpense.totalExpense)
    : maskedExpenseAmount;

  const activeReminders = gymPlans.filter((p) => p.remind);
  const caloriePct = Math.min(100, Math.round((hub.calories / Math.max(1, hub.calorieTarget)) * 100));
  const remainingKcal = Math.max(0, hub.calorieTarget - hub.calories);
  const proteinPct = Math.min(100, Math.round((hub.protein / Math.max(1, hub.proteinTarget)) * 100));
  const carbsPct = Math.min(100, Math.round((hub.carbs / Math.max(1, hub.carbsTarget)) * 100));
  const fatsPct = Math.min(100, Math.round((hub.fats / Math.max(1, hub.fatsTarget)) * 100));
  const waterPct = Math.min(100, Math.round((hub.waterLiters / 2.5) * 100));

  const regularMedCount = medicalRecords.filter(
    (r) => r.icon !== 'vital_signs' && r.icon !== 'ecg_heart'
  ).length;
  const hasVitals = hub.bp !== '-' || hub.hr !== '-' || hub.glucose !== '-';

  const fitScore =
    hub.activeMinutesBase > 0 || workouts.length > 0
      ? Math.min(
          100,
          hub.activeMinutesBase > 0
            ? Math.round((hub.activeMinutesBase / 300) * 100)
            : Math.round(
                (workouts.filter((w) => w.status === 'Completed').length /
                  Math.max(1, workouts.length)) *
                  100
              )
        )
      : 0;
  const eatScore =
    hub.calories > 0 || hub.waterLiters > 0
      ? Math.min(
          100,
          Math.round(
            Math.min(1, hub.calories / Math.max(1, hub.calorieTarget)) * 50 +
              Math.min(1, hub.waterLiters / 2.5) * 50
          )
        )
      : 0;
  const mindScore = reflections.length > 0 ? Math.round((hub.energyLevel / 10) * 100) : 0;
  const medScore =
    regularMedCount > 0 || hasVitals
      ? Math.min(100, regularMedCount * 20 + (hasVitals ? 40 : 0))
      : 0;
  const activeScores = [fitScore, eatScore, medScore, mindScore].filter((s) => s > 0);
  const wellnessScore =
    activeScores.length > 0
      ? Math.round(activeScores.reduce((sum, s) => sum + s, 0) / activeScores.length)
      : 0;

  const medSummary =
    regularMedCount > 0
      ? `${regularMedCount} MCU record${regularMedCount === 1 ? '' : 's'} logged`
      : hasVitals
        ? `BP ${hub.bp !== '-' ? hub.bp : '—'} · HR ${hub.hr !== '-' ? hub.hr : '—'}`
        : 'No MCU records yet';

  const baseBars =
    timeframe === 'Monthly' ? OVERVIEW_MONTHLY_WELLNESS : OVERVIEW_WEEKLY_WELLNESS;
  const currentMonthShort = (parseLocalDateKey(todayDateKey) ?? new Date()).toLocaleDateString(
    'en-US',
    { month: 'short' }
  );
  const chartBars = baseBars.map((bar, idx) =>
    idx === baseBars.length - 1
      ? {
          ...bar,
          label: timeframe === 'Monthly' ? currentMonthShort : 'Now',
          height: wellnessScore,
        }
      : bar
  );

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1`}
    >
      <div className={`grid ${gridCols} items-stretch`}>
        {/* Monthly Expense Tracker Card (Auto-Synced with LAZUFin on Google Login) */}
        <article
          className={`${
            isMobilePreview ? '' : 'lg:col-span-3'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-4 md:p-5 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Monthly Expense
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                LAZUFin · {lazufinExpense.shortPeriod}
                {user && lazufinExpense.syncStatus === 'synced' ? ' · Synced' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div
                role="group"
                aria-label="Opsi tampilan nominal Monthly Expense"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
              >
                <button
                  type="button"
                  onClick={() => setShowExpenseNominal(false)}
                  aria-pressed={!showExpenseNominal}
                  aria-label="Hidden"
                  title="Hidden"
                  className={`inline-flex items-center justify-center w-6 h-6 rounded-full transition-colors duration-state-change ${
                    !showExpenseNominal
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    visibility_off
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowExpenseNominal(true)}
                  aria-pressed={showExpenseNominal}
                  aria-label="View Nominal"
                  title="View Nominal"
                  className={`inline-flex items-center justify-center w-6 h-6 rounded-full transition-colors duration-state-change ${
                    showExpenseNominal
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    visibility
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => void refreshLazufinSync()}
                disabled={refreshingLazufin}
                aria-label="Refresh Monthly Expense from LAZUFin"
                title={user ? 'Sync langsung dari LAZUFin' : 'Login Google & Sync LAZUFin'}
                className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary hover:bg-light-primary hover:text-light-on-primary disabled:opacity-60 transition-colors duration-state-change"
              >
                <span
                  className={`material-symbols-outlined text-[15px] ${
                    refreshingLazufin ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                >
                  refresh
                </span>
              </button>
            </div>
          </header>

          {/* Centered Hero Metric + Icon */}
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-2">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary">
              <span className="material-symbols-outlined text-[34px]" aria-hidden="true">
                account_balance_wallet
              </span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <p className="font-headline text-headline-lg-mobile xl:text-[28px] font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums leading-tight whitespace-nowrap">
                {displayedExpenseAmount}
              </p>
              <div className="flex items-center justify-center gap-2">
                <span
                  role="status"
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full tabular-nums ${
                    lazufinExpense.deltaPct <= 0
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                    {lazufinExpense.deltaPct <= 0 ? 'trending_down' : 'trending_up'}
                  </span>
                  <span className="font-label text-label-sm">
                    {lazufinExpense.deltaPct > 0
                      ? `+${lazufinExpense.deltaPct}%`
                      : `${lazufinExpense.deltaPct}%`}
                  </span>
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  vs last month
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            <div className="flex items-center justify-between text-body-sm px-1">
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Status Sync
              </span>
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                <span
                  className={`w-2 h-2 rounded-full ${
                    user && lazufinExpense.syncStatus === 'synced'
                      ? 'bg-success'
                      : 'bg-light-outline dark:bg-dark-outline'
                  }`}
                />
                {user && lazufinExpense.syncStatus === 'synced'
                  ? 'Real-time Aktif'
                  : user
                    ? 'Menunggu Tautan'
                    : 'Mode Lokal'}
              </span>
            </div>

            {!user ? (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-primary hover:text-light-on-primary text-light-primary dark:text-dark-primary font-label text-label-sm transition-colors"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  sync
                </span>
                <span>Login Google untuk Sync</span>
              </button>
            ) : lazufinExpense.syncStatus === 'not_linked' ||
              lazufinExpense.syncStatus === 'error' ? (
              <button
                type="button"
                onClick={() => setActiveModule('settings')}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm hover:opacity-90 transition-opacity"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  link
                </span>
                <span>Hubungkan Dompet LAZUFin</span>
              </button>
            ) : (
              <a
                href={EXPENSE_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-primary hover:text-light-on-primary text-light-primary dark:text-dark-primary font-label text-label-sm transition-colors"
              >
                <span>Buka Catatan LAZUFin</span>
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  open_in_new
                </span>
              </a>
            )}
          </div>
        </article>

        {/* Diet & Macro Insight */}
        <article
          className={`${
            isMobilePreview ? '' : 'lg:col-span-3'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-4 md:p-5 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Diet Insight
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Daily Nutrition &amp; Hydration
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('eat')}
              aria-label="Open LAZUEat"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                north_east
              </span>
            </button>
          </header>

          {/* Centered Calorie Hero + Progress */}
          <div className="flex-1 flex flex-col justify-center gap-3.5 py-2">
            <div className="flex items-center gap-3.5">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-success-container text-on-success-container shrink-0">
                <span className="material-symbols-outlined text-[30px]" aria-hidden="true">
                  local_fire_department
                </span>
              </div>
              <div className="min-w-0">
                <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums leading-none">
                  {hub.calories.toLocaleString('en-US')}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-1">
                  / {hub.calorieTarget.toLocaleString('en-US')} kcal target
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {caloriePct}% tercapai
                </span>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                  Sisa {remainingKcal.toLocaleString('en-US')} kcal
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container overflow-hidden">
                <div
                  className="h-full bg-light-primary dark:bg-dark-primary rounded-full transition-all"
                  style={{ width: `${caloriePct}%` }}
                />
              </div>
            </div>
          </div>

          {/* 4 Macro Mini Cards */}
          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            <div className="flex flex-col gap-1.5 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="material-symbols-outlined text-[14px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                    egg_alt
                  </span>
                  Protein
                </span>
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {hub.protein}g
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-highest overflow-hidden">
                <div
                  className="h-full bg-light-primary dark:bg-dark-primary rounded-full transition-all"
                  style={{ width: `${proteinPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="material-symbols-outlined text-[14px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                    bakery_dining
                  </span>
                  Carbs
                </span>
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {hub.carbs}g
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-highest overflow-hidden">
                <div
                  className="h-full bg-light-primary-container rounded-full transition-all"
                  style={{ width: `${carbsPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="material-symbols-outlined text-[14px] text-light-secondary dark:text-dark-secondary" aria-hidden="true">
                    opacity
                  </span>
                  Fats
                </span>
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {hub.fats}g
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-highest overflow-hidden">
                <div
                  className="h-full bg-light-secondary dark:bg-dark-secondary rounded-full transition-all"
                  style={{ width: `${fatsPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="material-symbols-outlined text-[14px] text-success" aria-hidden="true">
                    water_drop
                  </span>
                  Water
                </span>
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {hub.waterLiters}L
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-highest overflow-hidden">
                <div
                  className="h-full bg-success rounded-full transition-all"
                  style={{ width: `${waterPct}%` }}
                />
              </div>
            </div>
          </div>
        </article>

        {/* Real-Time Mood Check-In Card (Expanded 6-column card synced with LAZUMind) */}
        <article
          className={`${
            isMobilePreview ? 'p-4 gap-3' : 'lg:col-span-6 p-4 md:p-5 gap-3.5'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between`}
        >
          <header className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Real-time Mood Check-in
              </h2>
              <p className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate mt-0.5">
                {formatAutoTimestamp(liveClock)} · {user ? 'Cloud Sync' : 'Local Storage'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                role="status"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${currentMoodMeta.badgeCls}`}
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  {currentMoodMeta.icon}
                </span>
                <span className="font-label text-label-sm">{hub.activeMood}</span>
              </span>
              <button
                type="button"
                onClick={() => setActiveModule('mind')}
                aria-label="Open LAZUMind"
                title="Open LAZUMind"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  north_east
                </span>
              </button>
            </div>
          </header>

          <form onSubmit={(e) => void handleQuickMoodCheckIn(e)} className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              {MOOD_CATEGORIES.map((item) => {
                const selected = moodDraft === item.mood;
                return (
                  <button
                    key={item.mood}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setMoodDraft(item.mood);
                      void updateMoodAndEnergy(item.mood, energyDraft);
                    }}
                    className={`flex flex-col items-center gap-1 py-2 px-2 rounded-[12px] border transition-colors duration-state-change ${
                      selected
                        ? 'bg-light-primary border-light-primary text-light-on-primary shadow-sm'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border-transparent text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[22px] ${
                        selected ? 'text-light-on-primary' : item.idleIconClass
                      }`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="font-label text-label-sm">{item.mood}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  Energy Level
                </span>
                <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                  {energyDraft} / 10
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={energyDraft}
                aria-label="Adjust energy level"
                onChange={(e) => setEnergyDraft(Number(e.target.value))}
                onMouseUp={() => void updateMoodAndEnergy(moodDraft, energyDraft)}
                onTouchEnd={() => void updateMoodAndEnergy(moodDraft, energyDraft)}
                onKeyUp={() => void updateMoodAndEnergy(moodDraft, energyDraft)}
                className="w-full accent-light-primary cursor-pointer"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                maxLength={500}
                aria-label="Mood note"
                value={moodNoteDraft}
                onChange={(e) => setMoodNoteDraft(e.target.value)}
                placeholder="Write what is influencing your mood right now..."
                className="flex-1 h-9 px-3 rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70 focus:border-light-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingMood}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  schedule_send
                </span>
                <span>{savingMood ? 'Saving...' : 'Check In'}</span>
              </button>
            </div>
          </form>
        </article>

        {/* Weekly Gym Reminders (Synced from LAZUFit) */}
        <article
          className={`${
            isMobilePreview ? 'p-4 gap-3' : 'lg:col-span-12 p-4 md:p-6 gap-3 md:gap-4'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 md:gap-3">
              <span className="inline-flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-full bg-light-primary text-light-on-primary">
                <span className="material-symbols-outlined text-[18px] md:text-[20px]" aria-hidden="true">
                  notifications_active
                </span>
              </span>
              <div>
                <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Weekly Gym Reminders
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  This Week · Synced from LAZUFit
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span
                role="status"
                className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums"
              >
                <span className="font-label text-label-sm">
                  {activeReminders.length} Active
                </span>
              </span>
              <button
                type="button"
                onClick={() => setActiveModule('fit')}
                className="inline-flex items-center gap-1 font-label text-label-md text-light-primary dark:text-dark-primary hover:underline"
              >
                <span>Manage Plan</span>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>
          </header>

          {activeReminders.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No active gym reminders this week. Enable one in LAZUFit.
            </p>
          ) : (
            <div
              className={`grid ${
                isMobilePreview
                  ? 'grid-cols-1 gap-2.5'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5'
              }`}
            >
              {activeReminders.map((plan) => (
                <div
                  key={plan.id}
                  className={`p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border ${
                    plan.isToday
                      ? 'border-light-primary/30 dark:border-dark-primary/40'
                      : 'border-light-outline-variant/50 dark:border-dark-outline-variant/50'
                  } flex items-center justify-between gap-3`}
                >
                  <div>
                    <span
                      className={`font-mono text-mono-md ${
                        plan.isToday
                          ? 'text-light-primary dark:text-dark-primary'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {plan.day} · {plan.time}
                    </span>
                    <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mt-0.5">
                      {plan.focus}
                    </p>
                  </div>
                  {plan.isToday ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      Today
                    </span>
                  ) : (
                    <span
                      className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary"
                      aria-hidden="true"
                    >
                      alarm_on
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Weekly Wellness & Goal Score Segmented Chart */}
        <article
          className={`${
            isMobilePreview ? 'p-4 gap-3' : 'lg:col-span-8 p-4 md:p-6 gap-4 md:gap-5'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Weekly Wellness &amp; Goal Score
              </h2>
              <div className="flex items-center gap-3">
                <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {wellnessScore}%
                </span>
                <span
                  role="status"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    trending_up
                  </span>
                  <span className="font-label text-label-sm">
                    {wellnessScore > 0 ? `${wellnessScore}%` : 'Ready'}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {!isMobilePreview && (
                <div className="hidden sm:flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
                    Fitness &amp; Diet
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-full bg-success" />
                    Mood &amp; Target
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  setTimeframe((prev) => (prev === 'Monthly' ? 'Weekly' : 'Monthly'))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
              >
                <span className="font-label text-label-md">{timeframe}</span>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  expand_more
                </span>
              </button>
            </div>
          </header>

          <div
            className={`grid grid-cols-9 ${
              isMobilePreview ? 'gap-1.5 h-36 pt-3' : 'gap-2 md:gap-3 h-36 md:h-44 pt-3 md:pt-4'
            } items-end border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40`}
          >
            {chartBars.map((bar) => (
              <div
                key={bar.label}
                className="flex flex-col items-center gap-1.5 md:gap-2 h-full justify-end"
              >
                <div
                  className={`w-full ${
                    isMobilePreview ? 'max-w-6' : 'max-w-6 md:max-w-[36px]'
                  } min-h-[3px] rounded-sm transition-all duration-300 ${
                    bar.height === 0
                      ? 'bg-light-surface-container-high dark:bg-dark-surface-container'
                      : bar.tone === 'primary'
                        ? 'bg-light-primary dark:bg-dark-primary'
                        : 'bg-success'
                  }`}
                  style={{ height: `${bar.height}%` }}
                  title={`${bar.label}: ${bar.height}%`}
                />
                <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </article>

        {/* Personal Modules Launcher */}
        <article
          className={`${
            isMobilePreview ? 'p-4 gap-3' : 'lg:col-span-4 p-4 md:p-6 gap-3 md:gap-4'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Personal Modules
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Jump to any tracker or review history
              </p>
            </div>
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                tune
              </span>
            </span>
          </header>

          <ul className="flex flex-col gap-2.5">
            <li className="flex items-center justify-between gap-3 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  receipt_long
                </span>
                <div className="min-w-0">
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    Expense Tracker
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate tabular-nums">
                    LAZUFin · {displayedExpenseAmount} ({lazufinExpense.shortPeriod})
                  </p>
                </div>
              </div>
              <a
                href={EXPENSE_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Open{' '}
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  open_in_new
                </span>
              </a>
            </li>

            <li className="flex items-center justify-between gap-3 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  monitor_heart
                </span>
                <div className="min-w-0">
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    Health &amp; MCU Record
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {medSummary}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModule('med')}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline shrink-0"
              >
                View MCU
              </button>
            </li>

            <li className="flex items-center justify-between gap-3 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  mood
                </span>
                <div className="min-w-0">
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    Feeling Check-in
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {reflections.length > 0
                      ? `${reflections[0].mood} · ${reflections[0].dateLabel}`
                      : `Current: ${hub.activeMood} · No logs yet`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModule('mind')}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline shrink-0"
              >
                Update
              </button>
            </li>

            <li className="flex items-center justify-between gap-3 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  history
                </span>
                <div className="min-w-0">
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    Activity History
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {activityHistory.length === 0
                      ? 'Belum ada aktivitas tercatat'
                      : `${activityHistory.length} log · ${activityHistory[0].module} (${activityHistory[0].timeLabel})`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModule('history')}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline shrink-0"
              >
                View History
              </button>
            </li>
          </ul>
        </article>
      </div>
    </main>
  );
}
