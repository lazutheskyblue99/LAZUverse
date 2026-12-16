import { useMemo, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import { WEEKLY_TRAINING_LOAD } from '../data/defaults';
import {
  BUILT_IN_WORKOUT_TYPES,
  WORKOUT_FIELD_META,
  estimateWorkoutCalories,
  formatWorkoutDetails,
  parseCustomWorkoutTypes,
  resolveWorkoutMeta,
  type WorkoutFieldKey,
} from '../data/workoutTypes';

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
          Monitor weekly training volume, active calories burned, and today&apos;s strength split.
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
    logWorkout,
    toggleWorkoutStatus,
    addGymPlan,
    toggleGymReminder,
    setActiveModule,
    isMobilePreview,
  } = useLazu();

  const customWorkoutTypes = useMemo(() => parseCustomWorkoutTypes(targets), [targets]);
  const allWorkoutTypes = useMemo(
    () => [...BUILT_IN_WORKOUT_TYPES, ...customWorkoutTypes],
    [customWorkoutTypes]
  );

  const weekDayOptions = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
    const md = d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    return `${wd} · ${md}`;
  });

  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planDay, setPlanDay] = useState(() => weekDayOptions[0]);
  const [planFocus, setPlanFocus] = useState('');
  const [planTime, setPlanTime] = useState('18:30');
  const [planRemind, setPlanRemind] = useState(true);

  const [selectedWorkoutTypeId, setSelectedWorkoutTypeId] = useState<string>('run');
  const [wSessionName, setWSessionName] = useState('');
  const [wFieldValues, setWFieldValues] = useState<Partial<Record<WorkoutFieldKey, string>>>({});

  const selectedWorkoutType =
    allWorkoutTypes.find((t) => t.id === selectedWorkoutTypeId) || allWorkoutTypes[0];

  const doneWorkouts = workouts.filter((w) => w.status === 'Completed');
  const doneCount = doneWorkouts.length;
  const totalWorkoutMinutes = workouts.reduce((sum, w) => sum + w.minutes, 0);
  const todayWorkoutBurn = doneWorkouts.reduce((sum, w) => sum + w.calories, 0);
  const cardioCaloriesToday = doneWorkouts
    .filter((w) => resolveWorkoutMeta(w.name, customWorkoutTypes).category === 'cardio')
    .reduce((sum, w) => sum + w.calories, 0);
  const strengthCaloriesToday = todayWorkoutBurn - cardioCaloriesToday;

  const activeRemindersCount = gymPlans.filter((p) => p.remind).length;
  const todayShort = new Date().toLocaleDateString('en-US', { weekday: 'short' });
  const trainingBars = WEEKLY_TRAINING_LOAD.map((bar) => {
    if (bar.day === todayShort && todayWorkoutBurn > 0) {
      return {
        ...bar,
        kcal: todayWorkoutBurn,
        height: Math.min(100, Math.max(12, Math.round((todayWorkoutBurn / 800) * 100))),
        kind: (cardioCaloriesToday > strengthCaloriesToday ? 'cardio' : 'strength') as
          | 'cardio'
          | 'strength',
      };
    }
    return bar;
  });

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

    await logWorkout({
      name: finalName,
      details,
      calories,
      minutes,
    });
    setWSessionName('');
    setWFieldValues({});
    onCloseLogModal();
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1`}
    >
      <div className={`grid ${gridCols} items-stretch`}>
        {/* 4 Top KPI Cards */}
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
              <span className="font-label text-label-sm">{doneCount} done</span>
            </span>
          </header>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {hub.activeBurnBase.toLocaleString('en-US')} kcal
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            This week · {doneCount} {doneCount === 1 ? 'session' : 'sessions'}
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
                {Math.min(100, Math.round((hub.activeMinutesBase / 300) * 100))}%
              </span>
            </span>
          </header>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {hub.activeMinutesBase} min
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
              <span className="font-label text-label-sm">{workouts.length} total</span>
            </span>
          </header>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {doneCount} {doneCount === 1 ? 'done' : 'done'}
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {doneCount > 0 ? 'Keep logging your workouts' : 'Log a workout to get started'}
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

        {/* Weekly Training Load Chart */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-5`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Weekly Training Load
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Calories burned &amp; duration per day
              </p>
            </div>
            <div className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />{' '}
                Strength
              </span>
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-success" /> Cardio
              </span>
            </div>
          </header>

          <div className="grid grid-cols-7 gap-2 md:gap-3 items-end h-52 pt-4 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            {trainingBars.map((bar) => (
              <div key={bar.day} className="flex flex-col items-center gap-2 h-full justify-end">
                <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {bar.kcal}
                </span>
                <div
                  className={`w-full max-w-[40px] min-h-[3px] rounded-sm ${
                    bar.height === 0
                      ? 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                      : bar.kind === 'strength'
                        ? 'bg-light-primary dark:bg-dark-primary'
                        : bar.kind === 'cardio'
                          ? 'bg-success'
                          : 'bg-light-surface-container-high dark:bg-dark-surface-container-highest'
                  }`}
                  style={{ height: `${bar.height}%` }}
                />
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {bar.day}
                </span>
              </div>
            ))}
          </div>
        </article>

        {/* Today's Upper Body Split */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Today&apos;s Workout Split
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {workouts.length} {workouts.length === 1 ? 'exercise' : 'exercises'} · Est.{' '}
                {totalWorkoutMinutes} min
              </p>
            </div>
            <span
              role="status"
              className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container tabular-nums"
            >
              <span className="font-label text-label-sm">
                {doneCount}/{workouts.length} Done
              </span>
            </span>
          </header>

          {workouts.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-center border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No workouts logged yet. Click Log Workout to add your first exercise.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {workouts.map((item) => {
                const isDone = item.status === 'Completed';
                const isNext = item.status === 'Up Next';
                const sportMeta = resolveWorkoutMeta(item.name, customWorkoutTypes);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void toggleWorkoutStatus(item.id)}
                      className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-[12px] transition-colors ${
                        isDone
                          ? 'bg-light-surface-container-low dark:bg-dark-surface-container'
                          : 'border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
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
                            {item.details}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-label text-label-sm shrink-0 ${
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
                      </span>
                    </button>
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
                  Pilih jenis olahraga dan isi metrik latihan Anda.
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

              {/* Nama Sesi (Opsional) */}
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Nama Sesi <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-body">(opsional)</span>
                </span>
                <input
                  type="text"
                  value={wSessionName}
                  onChange={(e) => setWSessionName(e.target.value)}
                  placeholder={selectedWorkoutType.example}
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                />
              </label>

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
