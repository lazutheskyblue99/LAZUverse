import { useEffect, useMemo, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import { EXPENSE_APP_URL, formatIdr } from '../data/defaults';
import {
  ALL_WORKOUT_FIELD_KEYS,
  CUSTOM_SPORT_ICON_OPTIONS,
  WORKOUT_FIELD_META,
  encodeWorkoutTargetLabel,
  parseCustomWorkoutTypes,
  type WorkoutFieldKey,
  type WorkoutTypeConfig,
} from '../data/workoutTypes';
import type {
  CvItem,
  GymPlan,
  MedicalRecord,
  MedicalStatus,
  ModuleId,
  MoodType,
  ReflectionEntry,
  WorkoutEntry,
  WorkoutStatus,
} from '../types/lazuverse';

type SettingsSectionId = 'overview' | 'fit' | 'eat' | 'med' | 'mind' | 'work';

const SETTINGS_TABS: {
  id: SettingsSectionId;
  label: string;
  icon: string;
  subtitle: string;
}[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: 'dashboard',
    subtitle: 'Profile identity & hub overview settings',
  },
  {
    id: 'fit',
    label: 'LAZUFit',
    icon: 'fitness_center',
    subtitle: 'Active burn, minutes, workout split & gym plans',
  },
  {
    id: 'eat',
    label: 'LAZUEat',
    icon: 'restaurant',
    subtitle: 'Daily calories, target budget, macros & hydration',
  },
  {
    id: 'med',
    label: 'LAZUMed',
    icon: 'monitor_heart',
    subtitle: 'Clinical vitals, metabolic panel, biomarkers & history',
  },
  {
    id: 'mind',
    label: 'LAZUMind',
    icon: 'mood',
    subtitle: 'Active mood, energy score & reflection entries',
  },
  {
    id: 'work',
    label: 'LAZUWork',
    icon: 'work',
    subtitle: 'CV version, readiness, experience, skills & pipeline',
  },
];

const MOOD_LIST: MoodType[] = [
  'Excellent',
  'Good',
  'Neutral',
  'Sad',
  'Anxious',
  'Angry',
  'Excited',
  'Tired',
  'Stressed',
];

const inputCls =
  'rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none w-full';

const MEDICAL_STATUS_GUIDE: {
  status: MedicalStatus;
  tone: 'success' | 'warning' | 'neutral';
  desc: string;
}[] = [
  {
    status: 'Normal',
    tone: 'success',
    desc: 'Hasil tes berada dalam rentang rujukan sehat.',
  },
  {
    status: 'Borderline',
    tone: 'warning',
    desc: 'Nilai berada di ambang batas / belum mencapai target (perlu pemantauan).',
  },
  {
    status: 'Verified',
    tone: 'success',
    desc: 'Dokumen MCU, hasil pemeriksaan, atau vaksinasi telah terverifikasi.',
  },
  {
    status: 'Done',
    tone: 'neutral',
    desc: 'Konsultasi atau tindakan medis sudah selesai dilakukan.',
  },
  {
    status: 'Active',
    tone: 'warning',
    desc: 'Suplemen, terapi, atau pemantauan kesehatan masih sedang berjalan.',
  },
];

const getMedicalStatusDesc = (status: MedicalStatus) =>
  MEDICAL_STATUS_GUIDE.find((item) => item.status === status)?.desc || '';

const toInputText = (v: string) => (!v || v === '-' ? '' : v);

function getDefaultTodayPlanDay(): string {
  const d = new Date();
  const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
  const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${wd} · ${md}`;
}

type TdeeGoalId = 'cutting' | 'maintenance' | 'bulking';

interface TdeePreset {
  id: TdeeGoalId;
  label: string;
  tag: string;
  kcal: number;
  desc: string;
  macros: { pro: number; fat: number; carb: number };
}

interface TdeePrefs {
  gender: 'male' | 'female';
  age: string;
  weight: string;
  height: string;
  activity: string;
  goal: TdeeGoalId;
}

const TDEE_PREFS_KEY = 'lazuverse_tdee_prefs_v1';

function readTdeePrefs(): TdeePrefs {
  const fallback: TdeePrefs = {
    gender: 'male',
    age: '29',
    weight: '72',
    height: '175',
    activity: '1.55',
    goal: 'maintenance',
  };
  try {
    const raw = localStorage.getItem(TDEE_PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TdeePrefs>;
    return {
      gender: parsed.gender === 'female' ? 'female' : 'male',
      age: typeof parsed.age === 'string' && parsed.age ? parsed.age : fallback.age,
      weight: typeof parsed.weight === 'string' && parsed.weight ? parsed.weight : fallback.weight,
      height: typeof parsed.height === 'string' && parsed.height ? parsed.height : fallback.height,
      activity:
        typeof parsed.activity === 'string' && parsed.activity ? parsed.activity : fallback.activity,
      goal:
        parsed.goal === 'cutting' || parsed.goal === 'bulking' || parsed.goal === 'maintenance'
          ? parsed.goal
          : fallback.goal,
    };
  } catch {
    return fallback;
  }
}

function calculateTdeeData(prefs: TdeePrefs): {
  bmr: number;
  maintenanceKcal: number;
  goalPresets: TdeePreset[];
  activePreset: TdeePreset;
} {
  const w = Math.max(30, Math.min(250, Number(prefs.weight) || 72));
  const h = Math.max(100, Math.min(230, Number(prefs.height) || 175));
  const a = Math.max(14, Math.min(100, Number(prefs.age) || 29));
  const act = Number(prefs.activity) || 1.55;
  const bmr = Math.round(
    10 * w + 6.25 * h - 5 * a + (prefs.gender === 'male' ? 5 : -161)
  );
  const maintenanceKcal = Math.max(1200, Math.round(bmr * act));
  const cuttingKcal = Math.max(1200, maintenanceKcal - 500);
  const bulkingKcal = maintenanceKcal + 300;

  const computeMacros = (targetKcal: number, mode: TdeeGoalId) => {
    const pro = Math.round(w * (mode === 'cutting' ? 2.0 : 1.8));
    const fat = Math.round((targetKcal * 0.25) / 9);
    const carb = Math.max(50, Math.round((targetKcal - pro * 4 - fat * 9) / 4));
    return { pro, fat, carb };
  };

  const goalPresets: TdeePreset[] = [
    {
      id: 'cutting',
      label: 'Cutting',
      tag: '-500 kcal',
      kcal: cuttingKcal,
      desc: 'Fat loss deficit (~0.5 kg/week)',
      macros: computeMacros(cuttingKcal, 'cutting'),
    },
    {
      id: 'maintenance',
      label: 'Maintenance',
      tag: 'TDEE',
      kcal: maintenanceKcal,
      desc: 'Maintain current body weight',
      macros: computeMacros(maintenanceKcal, 'maintenance'),
    },
    {
      id: 'bulking',
      label: 'Bulking',
      tag: '+300 kcal',
      kcal: bulkingKcal,
      desc: 'Lean muscle gain surplus',
      macros: computeMacros(bulkingKcal, 'bulking'),
    },
  ];

  const activePreset = goalPresets.find((g) => g.id === prefs.goal) || goalPresets[1];
  return { bmr, maintenanceKcal, goalPresets, activePreset };
}

export function SettingsHero() {
  const { setActiveModule, isMobilePreview } = useLazu();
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
          Settings
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Enter and modify values, metrics, and records across every page in LAZUverse.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setActiveModule('overview')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            dashboard
          </span>
          <span className="font-label text-label-lg">Back to Overview</span>
        </button>
      </div>
    </section>
  );
}

function EditableWorkoutRow({
  item,
  isMobilePreview,
  onSave,
  onDelete,
}: {
  item: WorkoutEntry;
  isMobilePreview: boolean;
  onSave: (
    id: string,
    input: {
      name: string;
      details: string;
      calories: number;
      minutes: number;
      status: WorkoutStatus;
    }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(item.name);
  const [details, setDetails] = useState(item.details);
  const [calories, setCalories] = useState(String(item.calories));
  const [minutes, setMinutes] = useState(String(item.minutes));
  const [status, setStatus] = useState<WorkoutStatus>(item.status);

  useEffect(() => {
    setName(item.name);
    setDetails(item.details);
    setCalories(String(item.calories));
    setMinutes(String(item.minutes));
    setStatus(item.status);
  }, [item]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(item.id, {
      name,
      details,
      calories: Number(calories) || 0,
      minutes: Number(minutes) || 1,
      status,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`grid ${
        isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
      } gap-2.5 items-end p-3.5 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/50 dark:border-dark-outline-variant/50`}
    >
      <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Exercise
        </span>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Sets / Details
        </span>
        <input
          type="text"
          required
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-1'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          kcal
        </span>
        <input
          type="number"
          min={0}
          max={5000}
          required
          value={calories}
          onChange={(e) => setCalories(e.target.value)}
          className={`${inputCls} tabular-nums`}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-1'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          min
        </span>
        <input
          type="number"
          min={1}
          max={600}
          required
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className={`${inputCls} tabular-nums`}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Status
        </span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as WorkoutStatus)}
          className={inputCls}
        >
          <option value="Completed">Completed</option>
          <option value="Up Next">Up Next</option>
          <option value="Pending">Pending</option>
        </select>
      </label>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-2`}>
        <button
          type="submit"
          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => void onDelete(item.id)}
          aria-label={`Delete ${item.name}`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            delete
          </span>
        </button>
      </div>
    </form>
  );
}

function EditableCustomSportRow({
  sport,
  isMobilePreview,
  onSave,
  onDelete,
}: {
  sport: WorkoutTypeConfig;
  isMobilePreview: boolean;
  onSave: (
    targetId: string,
    input: { title: string; targetLabel: string }
  ) => Promise<void>;
  onDelete: (targetId: string) => Promise<void>;
}) {
  const [name, setName] = useState(sport.label);
  const [icon, setIcon] = useState(sport.icon);
  const [category, setCategory] = useState<'cardio' | 'strength'>(sport.category);
  const [fields, setFields] = useState<WorkoutFieldKey[]>(sport.fields);

  useEffect(() => {
    setName(sport.label);
    setIcon(sport.icon);
    setCategory(sport.category);
    setFields(sport.fields);
  }, [sport]);

  const toggleField = (key: WorkoutFieldKey) => {
    setFields((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((f) => f !== key) : prev;
      }
      return [...prev, key];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sport.targetId || !name.trim()) return;
    await onSave(sport.targetId, {
      title: name.trim(),
      targetLabel: encodeWorkoutTargetLabel(icon, fields, category),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 p-3.5 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
    >
      <div
        className={`grid ${
          isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
        } gap-2.5 items-end`}
      >
        <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Nama Olahraga
          </span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
        </label>

        <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Ikon
          </span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {icon}
              </span>
            </span>
            <select
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              className={inputCls}
            >
              {CUSTOM_SPORT_ICON_OPTIONS.map((opt) => (
                <option key={opt.icon} value={opt.icon}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </label>

        <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Kategori
          </span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'cardio' | 'strength')}
            className={inputCls}
          >
            <option value="cardio">Cardio</option>
            <option value="strength">Strength</option>
          </select>
        </label>

        <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-2`}>
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => sport.targetId && void onDelete(sport.targetId)}
            aria-label={`Hapus ${sport.label}`}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              delete
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Kolom Input:
        </span>
        {ALL_WORKOUT_FIELD_KEYS.map((key) => (
          <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={fields.includes(key)}
              onChange={() => toggleField(key)}
              className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
            />
            <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              {WORKOUT_FIELD_META[key].label}
            </span>
          </label>
        ))}
      </div>
    </form>
  );
}

function EditableGymPlanRow({
  plan,
  isMobilePreview,
  onSave,
  onDelete,
}: {
  plan: GymPlan;
  isMobilePreview: boolean;
  onSave: (
    id: string,
    input: {
      day: string;
      focus: string;
      time: string;
      duration: string;
      remind: boolean;
      isToday: boolean;
    }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [day, setDay] = useState(plan.day);
  const [focus, setFocus] = useState(plan.focus);
  const [time, setTime] = useState(plan.time);
  const [duration, setDuration] = useState(plan.duration);
  const [remind, setRemind] = useState(plan.remind);
  const [isToday, setIsToday] = useState(plan.isToday);

  useEffect(() => {
    setDay(plan.day);
    setFocus(plan.focus);
    setTime(plan.time);
    setDuration(plan.duration);
    setRemind(plan.remind);
    setIsToday(plan.isToday);
  }, [plan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(plan.id, { day, focus, time, duration, remind, isToday });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`grid ${
        isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
      } gap-2.5 items-end p-3.5 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/50 dark:border-dark-outline-variant/50`}
    >
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Day
        </span>
        <input
          type="text"
          required
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Focus / Split
        </span>
        <input
          type="text"
          required
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Time
        </span>
        <input
          type="time"
          required
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className={`${inputCls} tabular-nums`}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-1'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Duration
        </span>
        <input
          type="text"
          required
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          className={inputCls}
        />
      </label>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-3 py-2`}>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={remind}
            onChange={(e) => setRemind(e.target.checked)}
            className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
          />
          <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
            Alert
          </span>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isToday}
            onChange={(e) => setIsToday(e.target.checked)}
            className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
          />
          <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
            Today
          </span>
        </label>
      </div>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-2`}>
        <button
          type="submit"
          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => void onDelete(plan.id)}
          aria-label={`Delete ${plan.focus}`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            delete
          </span>
        </button>
      </div>
    </form>
  );
}

function EditableMedicalRow({
  record,
  isMobilePreview,
  onSave,
  onDelete,
}: {
  record: MedicalRecord;
  isMobilePreview: boolean;
  onSave: (
    id: string,
    input: { title?: string; details: string; status: MedicalStatus; badgeLabel?: string }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(record.title);
  const [details, setDetails] = useState(record.details);
  const [status, setStatus] = useState<MedicalStatus>(record.status);
  const [badgeLabel, setBadgeLabel] = useState(record.badgeLabel);

  useEffect(() => {
    setTitle(record.title);
    setDetails(record.details);
    setStatus(record.status);
    setBadgeLabel(record.badgeLabel);
  }, [record]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(record.id, { title, details, status, badgeLabel });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`grid ${
        isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
      } gap-2.5 items-end p-3.5 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/50 dark:border-dark-outline-variant/50`}
    >
      <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {record.category === 'biomarker' ? 'Biomarker' : 'History Title'}
        </span>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Result / Notes
        </span>
        <input
          type="text"
          required
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Status
        </span>
        <select
          value={status}
          onChange={(e) => {
            const next = e.target.value as MedicalStatus;
            setStatus(next);
            setBadgeLabel(next);
          }}
          className={inputCls}
        >
          <option value="Normal">Normal</option>
          <option value="Borderline">Borderline</option>
          <option value="Verified">Verified</option>
          <option value="Done">Done</option>
          <option value="Active">Active</option>
        </select>
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-1'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Badge
        </span>
        <input
          type="text"
          required
          value={badgeLabel}
          onChange={(e) => setBadgeLabel(e.target.value)}
          className={inputCls}
        />
      </label>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-2`}>
        <button
          type="submit"
          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => void onDelete(record.id)}
          aria-label={`Delete ${record.title}`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            delete
          </span>
        </button>
      </div>
    </form>
  );
}

function EditableReflectionRow({
  entry,
  isMobilePreview,
  onSave,
  onDelete,
}: {
  entry: ReflectionEntry;
  isMobilePreview: boolean;
  onSave: (
    id: string,
    input: { dateLabel: string; mood: MoodType; energy: number; note: string }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [dateLabel, setDateLabel] = useState(entry.dateLabel);
  const [mood, setMood] = useState<MoodType>(entry.mood);
  const [energy, setEnergy] = useState(String(entry.energy));
  const [note, setNote] = useState(entry.note);

  useEffect(() => {
    setDateLabel(entry.dateLabel);
    setMood(entry.mood);
    setEnergy(String(entry.energy));
    setNote(entry.note);
  }, [entry]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(entry.id, {
      dateLabel,
      mood,
      energy: Number(energy) || 8,
      note,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`grid ${
        isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
      } gap-2.5 items-end p-3.5 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/50 dark:border-dark-outline-variant/50`}
    >
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Date
        </span>
        <input
          type="text"
          required
          value={dateLabel}
          onChange={(e) => setDateLabel(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Mood
        </span>
        <select
          value={mood}
          onChange={(e) => setMood(e.target.value as MoodType)}
          className={inputCls}
        >
          {MOOD_LIST.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-1'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Energy
        </span>
        <input
          type="number"
          min={1}
          max={10}
          required
          value={energy}
          onChange={(e) => setEnergy(e.target.value)}
          className={`${inputCls} tabular-nums`}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Note
        </span>
        <input
          type="text"
          required
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputCls}
        />
      </label>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-2`}>
        <button
          type="submit"
          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => void onDelete(entry.id)}
          aria-label="Delete reflection"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            delete
          </span>
        </button>
      </div>
    </form>
  );
}

function EditableCvRow({
  item,
  isMobilePreview,
  onSave,
  onDelete,
}: {
  item: CvItem;
  isMobilePreview: boolean;
  onSave: (
    id: string,
    input: { title: string; details: string; status: string }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(item.title);
  const [details, setDetails] = useState(item.details);
  const [status, setStatus] = useState(item.status);

  useEffect(() => {
    setTitle(item.title);
    setDetails(item.details);
    setStatus(item.status);
  }, [item]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(item.id, { title, details, status });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`grid ${
        isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
      } gap-2.5 items-end p-3.5 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/50 dark:border-dark-outline-variant/50`}
    >
      <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {item.itemType === 'experience'
            ? 'Experience Role'
            : item.itemType === 'skill'
              ? 'Core Skill'
              : 'Pipeline Role'}
        </span>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Details
        </span>
        <input
          type="text"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Optional details..."
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Status
        </span>
        <input
          type="text"
          required
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className={inputCls}
        />
      </label>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'} flex items-center gap-2`}>
        <button
          type="submit"
          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => void onDelete(item.id)}
          aria-label={`Delete ${item.title}`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            delete
          </span>
        </button>
      </div>
    </form>
  );
}

export function SettingsView({
  onOpenMedQuickInput,
}: {
  onOpenMedQuickInput?: () => void;
} = {}) {
  const {
    hub,
    workouts,
    gymPlans,
    medicalRecords,
    reflections,
    cvItems,
    setActiveModule,
    isMobilePreview,
    user,
    signInWithGoogle,
    lazufinExpense,
    refreshingLazufin,
    refreshLazufinSync,
    connectLazufinHousehold,
    updateProfileIdentity,
    updateDietSettings,
    updateFitnessMetrics,
    logWorkout,
    updateWorkoutEntry,
    deleteWorkoutEntry,
    addGymPlan,
    updateGymPlan,
    deleteGymPlan,
    addMedicalRecord,
    updateMedicalRecord,
    deleteMedicalRecord,
    updateMoodAndEnergy,
    addReflection,
    updateReflection,
    deleteReflection,
    updateCareerProfile,
    addCvItem,
    updateCvItem,
    deleteCvItem,
    targets,
    addTargetGoal,
    updateTargetGoal,
    deleteTargetGoal,
    clearAllUserData,
  } = useLazu();

  const [activeTab, setActiveTab] = useState<SettingsSectionId>(() => {
    try {
      const hint = sessionStorage.getItem('lazuverse_settings_tab');
      if (hint) {
        sessionStorage.removeItem('lazuverse_settings_tab');
        if (
          hint === 'overview' ||
          hint === 'fit' ||
          hint === 'eat' ||
          hint === 'med' ||
          hint === 'mind' ||
          hint === 'work'
        ) {
          return hint;
        }
      }
    } catch {
      // ignore
    }
    return 'overview';
  });

  // Overview / Identity & LAZUFin Sync
  const [displayName, setDisplayName] = useState(toInputText(hub.displayName));
  const [roleTitle, setRoleTitle] = useState(toInputText(hub.roleTitle));
  const [lazufinInviteCode, setLazufinInviteCode] = useState('');
  const [lazufinLinkError, setLazufinLinkError] = useState<string | null>(null);
  const [lazufinLinking, setLazufinLinking] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resettingData, setResettingData] = useState(false);

  // LAZUFit
  const customSports = useMemo(() => parseCustomWorkoutTypes(targets), [targets]);
  const [newSportName, setNewSportName] = useState('');
  const [newSportIcon, setNewSportIcon] = useState('pool');
  const [newSportCategory, setNewSportCategory] = useState<'cardio' | 'strength'>('cardio');
  const [newSportFields, setNewSportFields] = useState<WorkoutFieldKey[]>(['t', 'h']);
  const [activeBurnBase, setActiveBurnBase] = useState(String(hub.activeBurnBase));
  const [activeMinutesBase, setActiveMinutesBase] = useState(String(hub.activeMinutesBase));
  const [newWName, setNewWName] = useState('');
  const [newWDetails, setNewWDetails] = useState('');
  const [newWKcal, setNewWKcal] = useState('150');
  const [newWMin, setNewWMin] = useState('20');
  const [newPlanDay, setNewPlanDay] = useState(() => getDefaultTodayPlanDay());
  const [newPlanFocus, setNewPlanFocus] = useState('');
  const [newPlanTime, setNewPlanTime] = useState('18:30');
  const [newPlanDuration, setNewPlanDuration] = useState('50 min');

  // LAZUEat
  const [calories, setCalories] = useState(String(hub.calories));
  const [calorieTarget, setCalorieTarget] = useState(String(hub.calorieTarget));
  const [protein, setProtein] = useState(String(hub.protein));
  const [carbs, setCarbs] = useState(String(hub.carbs));
  const [fats, setFats] = useState(String(hub.fats));
  const [waterLiters, setWaterLiters] = useState(String(hub.waterLiters));

  // LAZUEat TDEE Calculator (auto-syncs with LAZUEat Nutrition & Hydration Values)
  const [tdeePrefs, setTdeePrefs] = useState<TdeePrefs>(() => readTdeePrefs());
  const [tdeeSyncedLabel, setTdeeSyncedLabel] = useState<string | null>(null);

  // LAZUMed
  const [editingPanelId, setEditingPanelId] = useState<string | null>(null);
  const [panelEditName, setPanelEditName] = useState('');
  const [panelGroup, setPanelGroup] = useState<'vital_signs' | 'ecg_heart'>('vital_signs');
  const [newMedCat, setNewMedCat] = useState<'biomarker' | 'history'>('biomarker');
  const [newMedTitle, setNewMedTitle] = useState('');
  const [newMedDetails, setNewMedDetails] = useState('');
  const [newMedStatus, setNewMedStatus] = useState<MedicalStatus>('Normal');

  // LAZUMind
  const [activeMood, setActiveMood] = useState<MoodType>(hub.activeMood);
  const [energyLevel, setEnergyLevel] = useState(String(hub.energyLevel));
  const [newRefMood, setNewRefMood] = useState<MoodType>('Good');
  const [newRefEnergy, setNewRefEnergy] = useState('8');
  const [newRefNote, setNewRefNote] = useState('');

  // LAZUWork
  const [cvVersion, setCvVersion] = useState(hub.cvVersion);
  const [cvReadiness, setCvReadiness] = useState(String(hub.cvReadiness));
  const [experienceYears, setExperienceYears] = useState(toInputText(hub.experienceYears));
  const [caseStudiesLabel, setCaseStudiesLabel] = useState(toInputText(hub.caseStudiesLabel));
  const [newCvType, setNewCvType] = useState<'experience' | 'skill' | 'pipeline'>('experience');
  const [newCvTitle, setNewCvTitle] = useState('');
  const [newCvDetails, setNewCvDetails] = useState('');

  useEffect(() => {
    setDisplayName(toInputText(hub.displayName));
    setRoleTitle(toInputText(hub.roleTitle));
    setActiveBurnBase(String(hub.activeBurnBase));
    setActiveMinutesBase(String(hub.activeMinutesBase));
    setCalories(String(hub.calories));
    setCalorieTarget(String(hub.calorieTarget));
    setProtein(String(hub.protein));
    setCarbs(String(hub.carbs));
    setFats(String(hub.fats));
    setWaterLiters(String(hub.waterLiters));
    setActiveMood(hub.activeMood);
    setEnergyLevel(String(hub.energyLevel));
    setCvVersion(hub.cvVersion);
    setCvReadiness(String(hub.cvReadiness));
    setExperienceYears(toInputText(hub.experienceYears));
    setCaseStudiesLabel(toInputText(hub.caseStudiesLabel));
  }, [hub]);

  useEffect(() => {
    if (!editingPanelId) return;
    const custom = medicalRecords.find((r) => r.id === editingPanelId);
    if (!custom) {
      setEditingPanelId(null);
      setPanelEditName('');
    }
  }, [editingPanelId, medicalRecords]);

  const currentTabMeta = SETTINGS_TABS.find((t) => t.id === activeTab)!;

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* Page Selector Bar */}
      <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-4 md:p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Page &amp; Module Configuration
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {currentTabMeta.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveModule(activeTab as ModuleId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
          >
            <span>Open {currentTabMeta.label} Page</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              arrow_forward
            </span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {SETTINGS_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full font-label text-label-md transition-colors ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="flex flex-col gap-5">
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Overview Profile &amp; Greeting Values
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Updates the personal greeting on Overview, Account Menu, MCU Report, and CV header.
              </p>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateProfileIdentity({
                  displayName: displayName.trim() || '-',
                  roleTitle: roleTitle.trim() || '-',
                });
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-3 items-end`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Display Name
                </span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Masukkan nama Anda"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Role / Headline
                </span>
                <input
                  type="text"
                  required
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="e.g., Product Designer"
                  className={inputCls}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  <span>Save</span>
                </button>
              </div>
            </form>
          </section>

          {/* LAZUFin Auto-Sync (Google Login) */}
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  LAZUFin Monthly Expense Sync
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Otomatis menyinkronkan nominal Monthly Expense dari LAZUFin secara real-time saat login dengan akun Google yang sama.
                </p>
              </div>
              <a
                href={EXPENSE_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
              >
                <span>Buka LAZUFin</span>
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  open_in_new
                </span>
              </a>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Monthly Expense ({lazufinExpense.period})
                </span>
                <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {lazufinExpense.currency === 'USD'
                    ? `$${Math.round(lazufinExpense.totalExpense / 15500).toLocaleString('en-US')}`
                    : formatIdr(lazufinExpense.totalExpense)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {!user
                    ? 'Belum login Google · Menggunakan nilai default lokal'
                    : lazufinExpense.syncStatus === 'synced'
                      ? `Terhubung real-time${lazufinExpense.householdId ? ` · Dompet ${lazufinExpense.householdId}` : ''}`
                      : lazufinExpense.syncStatus === 'connecting'
                        ? 'Menghubungkan ke LAZUFin...'
                        : lazufinExpense.syncStatus === 'not_linked'
                          ? 'Akun Google ini belum memiliki dompet di LAZUFin — buka LAZUFin atau masukkan kode undangan dompet di bawah.'
                          : `Gagal sync: ${lazufinExpense.errorDetail || 'Periksa akses dompet LAZUFin'}`}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!user ? (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      login
                    </span>
                    <span>Login dengan Google</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void refreshLazufinSync()}
                    disabled={refreshingLazufin}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container disabled:opacity-60 transition-colors"
                  >
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        refreshingLazufin ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    >
                      refresh
                    </span>
                    <span>{refreshingLazufin ? 'Menyinkronkan...' : 'Refresh Sync'}</span>
                  </button>
                )}
              </div>
            </div>

            {user && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setLazufinLinkError(null);
                  setLazufinLinking(true);
                  const res = await connectLazufinHousehold(lazufinInviteCode);
                  setLazufinLinking(false);
                  if (!res.ok) {
                    setLazufinLinkError(res.error || 'Gagal menghubungkan dompet.');
                  } else {
                    setLazufinInviteCode('');
                  }
                }}
                className={`grid ${
                  isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
                } gap-2.5 items-end`}
              >
                <label className={`${isMobilePreview ? '' : 'md:col-span-9'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Gabung / Ganti Dompet LAZUFin (Opsional · Format ID_DOMPET:KODE_UNDANGAN)
                  </span>
                  <input
                    type="text"
                    value={lazufinInviteCode}
                    onChange={(e) => setLazufinInviteCode(e.target.value)}
                    placeholder="Contoh: hh-123456-abc:LAZU-XYZ999"
                    className={inputCls}
                  />
                </label>
                <div className={`${isMobilePreview ? '' : 'md:col-span-3'}`}>
                  <button
                    type="submit"
                    disabled={lazufinLinking || !lazufinInviteCode.trim()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      link
                    </span>
                    <span>{lazufinLinking ? 'Menghubungkan...' : 'Hubungkan'}</span>
                  </button>
                </div>
                {lazufinLinkError && (
                  <p className="md:col-span-12 font-body text-body-sm text-light-error dark:text-dark-error">
                    {lazufinLinkError}
                  </p>
                )}
              </form>
            )}
          </section>

          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Quick Jump to Page Settings
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Overview cards mirror live values from each module below. Select a module to set or modify its data.
              </p>
            </header>
            <div
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              } gap-3`}
            >
              {SETTINGS_TABS.filter((t) => t.id !== 'overview').map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveTab(mod.id)}
                  className="text-left p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container transition-colors flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {mod.icon}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {mod.label}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {mod.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary shrink-0">
                    tune
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5 max-w-xl">
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Reset / Kosongkan Semua Data
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Menghapus seluruh catatan latihan, gym plan, medis, refleksi, dan CV agar Anda bisa mulai mengisi data dari nol (data sinkronisasi LAZUFin tidak ikut terhapus).
              </p>
            </div>
            {!confirmResetOpen ? (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-error/60 dark:border-dark-error/60 text-light-error dark:text-dark-error font-label text-label-md hover:bg-light-error-container/30 transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  delete_sweep
                </span>
                <span>Kosongkan Semua Data</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={resettingData}
                  onClick={() => setConfirmResetOpen(false)}
                  className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={resettingData}
                  onClick={async () => {
                    setResettingData(true);
                    await clearAllUserData();
                    setResettingData(false);
                    setConfirmResetOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-error text-light-on-error font-label text-label-md hover:opacity-90 disabled:opacity-60 transition-opacity"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    warning
                  </span>
                  <span>{resettingData ? 'Mengosongkan...' : 'Ya, Kosongkan Sekarang'}</span>
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: LAZUFIT */}
      {activeTab === 'fit' && (
        <div className="flex flex-col gap-5">
          {/* KPI Metrics */}
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                LAZUFit Weekly Metrics
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Set Active Burn and Active Minutes displayed on LAZUFit KPI cards.
              </p>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateFitnessMetrics({
                  activeBurnBase: Number(activeBurnBase) || 0,
                  activeMinutesBase: Number(activeMinutesBase) || 0,
                });
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-3 items-end`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Active Burn (kcal)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  required
                  value={activeBurnBase}
                  onChange={(e) => setActiveBurnBase(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Active Minutes (min)
                </span>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  required
                  value={activeMinutesBase}
                  onChange={(e) => setActiveMinutesBase(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  <span>Save</span>
                </button>
              </div>
            </form>
          </section>

          {/* Workouts List */}
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Workout Split Items ({workouts.length})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add new exercises or modify/delete existing workout entries.
              </p>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newWName.trim() || !newWDetails.trim()) return;
                await logWorkout({
                  name: newWName,
                  details: newWDetails,
                  calories: Number(newWKcal) || 150,
                  minutes: Number(newWMin) || 20,
                });
                setNewWName('');
                setNewWDetails('');
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-2.5 items-end p-3.5 rounded-[12px] border border-dashed border-light-outline-variant dark:border-dark-outline-variant`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  New Exercise
                </span>
                <input
                  type="text"
                  required
                  value={newWName}
                  onChange={(e) => setNewWName(e.target.value)}
                  placeholder="e.g., Barbell Squat"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Details
                </span>
                <input
                  type="text"
                  required
                  value={newWDetails}
                  onChange={(e) => setNewWDetails(e.target.value)}
                  placeholder="e.g., 4 sets × 8 reps · 80 kg"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-1'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  kcal
                </span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  required
                  value={newWKcal}
                  onChange={(e) => setNewWKcal(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Minutes
                </span>
                <input
                  type="number"
                  min={1}
                  max={600}
                  required
                  value={newWMin}
                  onChange={(e) => setNewWMin(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add
                  </span>
                  <span>Add</span>
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2.5">
              {workouts.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 rounded-[12px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 text-center">
                  Belum ada latihan yang tercatat. Tambahkan latihan pertama Anda di atas.
                </p>
              ) : (
                workouts.map((w) => (
                  <EditableWorkoutRow
                    key={w.id}
                    item={w}
                    isMobilePreview={isMobilePreview}
                    onSave={updateWorkoutEntry}
                    onDelete={deleteWorkoutEntry}
                  />
                ))
              )}
            </div>
          </section>

          {/* Weekly Gym Plans */}
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Weekly Gym Plan &amp; Reminders ({gymPlans.length})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add new scheduled sessions or modify reminder schedules synced to Overview.
              </p>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newPlanFocus.trim()) return;
                await addGymPlan({
                  day: newPlanDay,
                  focus: newPlanFocus,
                  time: newPlanTime,
                  duration: newPlanDuration,
                  remind: true,
                });
                setNewPlanFocus('');
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-2.5 items-end p-3.5 rounded-[12px] border border-dashed border-light-outline-variant dark:border-dark-outline-variant`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Day
                </span>
                <input
                  type="text"
                  required
                  value={newPlanDay}
                  onChange={(e) => setNewPlanDay(e.target.value)}
                  placeholder="e.g., Mon · Jun 15"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Focus
                </span>
                <input
                  type="text"
                  required
                  value={newPlanFocus}
                  onChange={(e) => setNewPlanFocus(e.target.value)}
                  placeholder="e.g., Push Day"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Time
                </span>
                <input
                  type="time"
                  required
                  value={newPlanTime}
                  onChange={(e) => setNewPlanTime(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Duration
                </span>
                <input
                  type="text"
                  required
                  value={newPlanDuration}
                  onChange={(e) => setNewPlanDuration(e.target.value)}
                  className={inputCls}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add
                  </span>
                  <span>Add Plan</span>
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2.5">
              {gymPlans.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 rounded-[12px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 text-center">
                  Belum ada jadwal gym mingguan. Tambahkan rencana latihan di atas.
                </p>
              ) : (
                gymPlans.map((plan) => (
                  <EditableGymPlanRow
                    key={plan.id}
                    plan={plan}
                    isMobilePreview={isMobilePreview}
                    onSave={updateGymPlan}
                    onDelete={deleteGymPlan}
                  />
                ))
              )}
            </div>
          </section>

          {/* Custom Workout Types for Log Workout */}
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Jenis Olahraga Lainnya ({customSports.length})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tambahkan olahraga tambahan di luar daftar bawaan dan tentukan kolom data yang muncul saat Log Workout di LAZUFit.
              </p>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newSportName.trim()) return;
                await addTargetGoal({
                  title: newSportName.trim(),
                  module: 'LAZUFit',
                  progress: 100,
                  targetLabel: encodeWorkoutTargetLabel(
                    newSportIcon,
                    newSportFields,
                    newSportCategory
                  ),
                });
                setNewSportName('');
                setNewSportFields(['t', 'h']);
              }}
              className="flex flex-col gap-3 p-3.5 rounded-[12px] border border-dashed border-light-outline-variant dark:border-dark-outline-variant"
            >
              <div
                className={`grid ${
                  isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
                } gap-2.5 items-end`}
              >
                <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Nama Olahraga Baru
                  </span>
                  <input
                    type="text"
                    required
                    value={newSportName}
                    onChange={(e) => setNewSportName(e.target.value)}
                    placeholder="cth: Renang, Futsal, Yoga"
                    className={inputCls}
                  />
                </label>

                <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Ikon
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {newSportIcon}
                      </span>
                    </span>
                    <select
                      value={newSportIcon}
                      onChange={(e) => setNewSportIcon(e.target.value)}
                      className={inputCls}
                    >
                      {CUSTOM_SPORT_ICON_OPTIONS.map((opt) => (
                        <option key={opt.icon} value={opt.icon}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Kategori
                  </span>
                  <select
                    value={newSportCategory}
                    onChange={(e) => setNewSportCategory(e.target.value as 'cardio' | 'strength')}
                    className={inputCls}
                  >
                    <option value="cardio">Cardio</option>
                    <option value="strength">Strength</option>
                  </select>
                </label>

                <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      add
                    </span>
                    <span>Tambah</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Kolom Data Input:
                </span>
                {ALL_WORKOUT_FIELD_KEYS.map((key) => {
                  const checked = newSportFields.includes(key);
                  return (
                    <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewSportFields((prev) => {
                            if (prev.includes(key)) {
                              return prev.length > 1 ? prev.filter((f) => f !== key) : prev;
                            }
                            return [...prev, key];
                          })
                        }
                        className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                      />
                      <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                        {WORKOUT_FIELD_META[key].label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </form>

            <div className="flex flex-col gap-2.5">
              {customSports.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 rounded-[12px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 text-center">
                  Belum ada jenis olahraga kustom. Tambahkan olahraga lain di atas agar otomatis muncul di Log Workout LAZUFit.
                </p>
              ) : (
                customSports.map((sport) => (
                  <EditableCustomSportRow
                    key={sport.id}
                    sport={sport}
                    isMobilePreview={isMobilePreview}
                    onSave={updateTargetGoal}
                    onDelete={deleteTargetGoal}
                  />
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB: LAZUEAT */}
      {activeTab === 'eat' && (() => {
        const { bmr, maintenanceKcal, goalPresets, activePreset } = calculateTdeeData(tdeePrefs);

        const updateTdeeAndSync = (patch: Partial<TdeePrefs>) => {
          const nextPrefs: TdeePrefs = { ...tdeePrefs, ...patch };
          setTdeePrefs(nextPrefs);
          try {
            localStorage.setItem(TDEE_PREFS_KEY, JSON.stringify(nextPrefs));
          } catch {
            // ignore
          }
          const { activePreset: nextPreset } = calculateTdeeData(nextPrefs);
          setCalories(String(nextPreset.kcal));
          setCalorieTarget(String(nextPreset.kcal));
          setProtein(String(nextPreset.macros.pro));
          setCarbs(String(nextPreset.macros.carb));
          setFats(String(nextPreset.macros.fat));
          setTdeeSyncedLabel(`${nextPreset.label} · ${nextPreset.kcal.toLocaleString('en-US')} kcal`);
        };

        return (
          <div className="flex flex-col gap-5">
            <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    LAZUEat Nutrition &amp; Hydration Values
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Automatically fills from the TDEE calculator below, or customize and save directly. Active LAZUEat targets: {hub.calorieTarget.toLocaleString('en-US')} kcal · P {hub.proteinTarget}g · C {hub.carbsTarget}g · F {hub.fatsTarget}g ({hub.dietPlanLabel}).
                  </p>
                </div>
                {tdeeSyncedLabel && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums shrink-0">
                    Synced from TDEE · {tdeeSyncedLabel}
                  </span>
                )}
              </header>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const nextCal = Number.isFinite(Number(calories)) ? Number(calories) : hub.calories;
                  const nextTarget = Number.isFinite(Number(calorieTarget))
                    ? Number(calorieTarget)
                    : hub.calorieTarget;
                  const nextPro = Number.isFinite(Number(protein)) ? Number(protein) : hub.protein;
                  const nextCarb = Number.isFinite(Number(carbs)) ? Number(carbs) : hub.carbs;
                  const nextFat = Number.isFinite(Number(fats)) ? Number(fats) : hub.fats;
                  void updateDietSettings({
                    calories: nextCal,
                    calorieTarget: nextTarget,
                    protein: nextPro,
                    carbs: nextCarb,
                    fats: nextFat,
                    proteinTarget: tdeeSyncedLabel ? nextPro : hub.proteinTarget,
                    carbsTarget: tdeeSyncedLabel ? nextCarb : hub.carbsTarget,
                    fatsTarget: tdeeSyncedLabel ? nextFat : hub.fatsTarget,
                    dietPlanLabel: tdeeSyncedLabel ? `${activePreset.label} Plan` : hub.dietPlanLabel,
                    waterLiters: Number.isFinite(Number(waterLiters))
                      ? Number(waterLiters)
                      : hub.waterLiters,
                  });
                }}
                className={`grid ${
                  isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-12'
                } gap-3 items-end`}
              >
                <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Daily Calories (kcal)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    required
                    value={calories}
                    onChange={(e) => setCalories(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Calorie Target (kcal)
                  </span>
                  <input
                    type="number"
                    min={500}
                    max={10000}
                    required
                    value={calorieTarget}
                    onChange={(e) => setCalorieTarget(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Water Intake (L)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={20}
                    required
                    value={waterLiters}
                    onChange={(e) => setWaterLiters(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <label className={`${isMobilePreview ? '' : 'lg:col-span-3'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Protein (g)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    required
                    value={protein}
                    onChange={(e) => setProtein(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <label className={`${isMobilePreview ? '' : 'lg:col-span-3'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Carbs (g)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    required
                    value={carbs}
                    onChange={(e) => setCarbs(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Healthy Fats (g)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    required
                    value={fats}
                    onChange={(e) => setFats(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <div className={`${isMobilePreview ? '' : 'lg:col-span-2'}`}>
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      check
                    </span>
                    <span>Save</span>
                  </button>
                </div>
              </form>
            </section>

            {/* TDEE & Cutting / Maintenance / Bulking Calculator */}
            <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-5">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    TDEE &amp; Goal Calculator
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Calculate BMR &amp; Total Daily Energy Expenditure (Mifflin-St Jeor), then set Cutting, Maintenance, or Bulking targets.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                  BMR {bmr.toLocaleString('en-US')} · TDEE {maintenanceKcal.toLocaleString('en-US')} kcal
                </span>
              </header>

              <div
                className={`grid ${
                  isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-12'
                } gap-3 items-end`}
              >
                <label className={`${isMobilePreview ? '' : 'lg:col-span-2'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Gender
                  </span>
                  <select
                    value={tdeePrefs.gender}
                    onChange={(e) =>
                      updateTdeeAndSync({ gender: e.target.value as 'male' | 'female' })
                    }
                    className={inputCls}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </label>

                <label className={`${isMobilePreview ? '' : 'lg:col-span-2'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Age (yrs)
                  </span>
                  <input
                    type="number"
                    min={14}
                    max={100}
                    value={tdeePrefs.age}
                    onChange={(e) => updateTdeeAndSync({ age: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>

                <label className={`${isMobilePreview ? '' : 'lg:col-span-2'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Weight (kg)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min={30}
                    max={250}
                    value={tdeePrefs.weight}
                    onChange={(e) => updateTdeeAndSync({ weight: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>

                <label className={`${isMobilePreview ? '' : 'lg:col-span-2'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Height (cm)
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={230}
                    value={tdeePrefs.height}
                    onChange={(e) => updateTdeeAndSync({ height: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>

                <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Activity Level
                  </span>
                  <select
                    value={tdeePrefs.activity}
                    onChange={(e) => updateTdeeAndSync({ activity: e.target.value })}
                    className={inputCls}
                  >
                    <option value="1.2">Sedentary (Little / no exercise · 1.2×)</option>
                    <option value="1.375">Lightly Active (1–3 days/wk · 1.375×)</option>
                    <option value="1.55">Moderately Active (3–5 days/wk · 1.55×)</option>
                    <option value="1.725">Very Active (6–7 days/wk · 1.725×)</option>
                    <option value="1.9">Extra Active (Athlete / intense · 1.9×)</option>
                  </select>
                </label>
              </div>

              {/* Cutting / Maintenance / Bulking Cards */}
              <div
                className={`grid ${
                  isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
                } gap-3.5`}
              >
                {goalPresets.map((preset) => {
                  const selected = tdeePrefs.goal === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateTdeeAndSync({ goal: preset.id })}
                      className={`text-left p-4 rounded-[14px] border transition-all flex flex-col justify-between gap-3 ${
                        selected
                          ? 'bg-light-primary text-light-on-primary border-light-primary shadow-md'
                          : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-title text-title-md">{preset.label}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                            selected
                              ? 'bg-light-surface-container-lowest text-light-primary'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {preset.tag}
                        </span>
                      </div>
                      <div>
                        <p className="font-headline text-headline-md tabular-nums">
                          {preset.kcal.toLocaleString('en-US')} kcal
                        </p>
                        <p
                          className={`font-body text-body-sm mt-0.5 ${
                            selected
                              ? 'text-light-on-primary-container'
                              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          }`}
                        >
                          {preset.desc}
                        </p>
                      </div>
                      <p
                        className={`font-mono text-mono-md tabular-nums pt-2 border-t ${
                          selected
                            ? 'border-light-on-primary/20 text-light-on-primary-container'
                            : 'border-light-outline-variant/40 dark:border-dark-outline-variant/40 text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        P {preset.macros.pro}g · C {preset.macros.carb}g · F {preset.macros.fat}g
                      </p>
                    </button>
                  );
                })}
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  Selected: <strong className="text-light-on-surface dark:text-dark-on-surface">{activePreset.label}</strong> ({activePreset.kcal.toLocaleString('en-US')} kcal · {activePreset.macros.pro}g P / {activePreset.macros.carb}g C / {activePreset.macros.fat}g F)
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCalorieTarget(String(activePreset.kcal));
                      void updateDietSettings({
                        calories: Number.isFinite(Number(calories))
                          ? Number(calories)
                          : hub.calories,
                        calorieTarget: activePreset.kcal,
                        protein: Number.isFinite(Number(protein)) ? Number(protein) : hub.protein,
                        carbs: Number.isFinite(Number(carbs)) ? Number(carbs) : hub.carbs,
                        fats: Number.isFinite(Number(fats)) ? Number(fats) : hub.fats,
                        proteinTarget: hub.proteinTarget,
                        carbsTarget: hub.carbsTarget,
                        fatsTarget: hub.fatsTarget,
                        dietPlanLabel: `${activePreset.label} Plan`,
                        waterLiters: Number.isFinite(Number(waterLiters))
                          ? Number(waterLiters)
                          : hub.waterLiters,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-primary text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      track_changes
                    </span>
                    <span>Set Calorie Target ({activePreset.kcal.toLocaleString('en-US')})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCalories(String(activePreset.kcal));
                      setCalorieTarget(String(activePreset.kcal));
                      setProtein(String(activePreset.macros.pro));
                      setCarbs(String(activePreset.macros.carb));
                      setFats(String(activePreset.macros.fat));
                      setTdeeSyncedLabel(
                        `${activePreset.label} · ${activePreset.kcal.toLocaleString('en-US')} kcal`
                      );
                      void updateDietSettings({
                        calories: activePreset.kcal,
                        calorieTarget: activePreset.kcal,
                        protein: activePreset.macros.pro,
                        carbs: activePreset.macros.carb,
                        fats: activePreset.macros.fat,
                        proteinTarget: activePreset.macros.pro,
                        carbsTarget: activePreset.macros.carb,
                        fatsTarget: activePreset.macros.fat,
                        dietPlanLabel: `${activePreset.label} Plan`,
                        waterLiters: Number.isFinite(Number(waterLiters))
                          ? Number(waterLiters)
                          : hub.waterLiters,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      check
                    </span>
                    <span>Apply Target &amp; Macros</span>
                  </button>
                </div>
              </footer>
            </section>
          </div>
        );
      })()}

      {/* TAB: LAZUMED */}
      {activeTab === 'med' && (() => {
        const customPanelItems = medicalRecords.filter(
          (rec) => rec.category === 'biomarker' && (rec.icon === 'vital_signs' || rec.icon === 'ecg_heart')
        );
        const regularMedicalRecords = medicalRecords.filter(
          (rec) => rec.icon !== 'vital_signs' && rec.icon !== 'ecg_heart'
        );

        const selectedCustom = editingPanelId
          ? customPanelItems.find((c) => c.id === editingPanelId)
          : undefined;

        const startNewPanelItem = () => {
          setEditingPanelId(null);
          setPanelEditName('');
        };

        const selectCustomPanelItem = (item: MedicalRecord) => {
          setEditingPanelId(item.id);
          setPanelEditName(item.title);
          setPanelGroup(item.icon === 'ecg_heart' ? 'ecg_heart' : 'vital_signs');
        };

        return (
        <div className="flex flex-col gap-5">
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  LAZUMed Clinical Vitals &amp; Metabolic Panel
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Ketik nama item secara manual tanpa mengisi nilai. Setiap item yang tersimpan langsung muncul di dropdown Quick Health &amp; MCU Input pada halaman LAZUMed.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedCustom && (
                  <button
                    type="button"
                    onClick={startNewPanelItem}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      add
                    </span>
                    <span>Item Baru</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (onOpenMedQuickInput ? onOpenMedQuickInput() : setActiveModule('med'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-primary hover:text-light-on-primary transition-colors"
                >
                  <span>Quick Input LAZUMed</span>
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    north_east
                  </span>
                </button>
              </div>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmedName = panelEditName.trim();
                if (!trimmedName) return;

                if (selectedCustom) {
                  await updateMedicalRecord(selectedCustom.id, {
                    title: trimmedName,
                    details: selectedCustom.details || '-',
                    status: selectedCustom.status,
                    badgeLabel: selectedCustom.badgeLabel,
                  });
                  startNewPanelItem();
                  return;
                }

                await addMedicalRecord({
                  category: 'biomarker',
                  title: trimmedName,
                  details: '-',
                  status: 'Normal',
                  icon: panelGroup,
                  badgeLabel: 'Normal',
                });
                setPanelEditName('');
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-12'
              } gap-3 items-end`}
            >
              <div className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Kategori Panel
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  <button
                    type="button"
                    disabled={Boolean(selectedCustom)}
                    onClick={() => setPanelGroup('vital_signs')}
                    className={`px-2.5 py-1.5 rounded-[8px] font-label text-label-sm transition-colors whitespace-nowrap ${
                      panelGroup === 'vital_signs'
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    } disabled:opacity-75`}
                  >
                    Clinical Vitals
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(selectedCustom)}
                    onClick={() => setPanelGroup('ecg_heart')}
                    className={`px-2.5 py-1.5 rounded-[8px] font-label text-label-sm transition-colors whitespace-nowrap ${
                      panelGroup === 'ecg_heart'
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    } disabled:opacity-75`}
                  >
                    Metabolic
                  </button>
                </div>
              </div>

              <label className={`${isMobilePreview ? '' : 'lg:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {selectedCustom ? 'Edit Nama Item (Input Manual)' : 'Nama Item Baru (Input Manual)'}
                </span>
                <input
                  type="text"
                  required
                  value={panelEditName}
                  onChange={(e) => setPanelEditName(e.target.value)}
                  placeholder="e.g., Suhu Tubuh / Asam Urat"
                  maxLength={120}
                  className={inputCls}
                />
              </label>

              <div className={`${isMobilePreview ? '' : 'lg:col-span-3'} flex items-center gap-2`}>
                <button
                  type="submit"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  <span>{selectedCustom ? 'Simpan Perubahan' : 'Simpan Item'}</span>
                </button>
                {selectedCustom && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteMedicalRecord(selectedCustom.id);
                      startNewPanelItem();
                    }}
                    aria-label={`Delete ${selectedCustom.title}`}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      delete
                    </span>
                  </button>
                )}
              </div>
            </form>

            {/* Overview of Saved Panel Options */}
            <div className="pt-3 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex flex-col gap-2">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Opsi dropdown aktif di LAZUMed Quick Health &amp; MCU Input (klik item untuk ubah nama atau hapus):
              </p>
              {customPanelItems.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Belum ada item yang disimpan. Tambahkan item baru di atas agar muncul di dropdown LAZUMed.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {customPanelItems.map((item) => {
                    const active = editingPanelId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectCustomPanelItem(item)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-label-sm font-label transition-colors ${
                          active
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-secondary-container/70 dark:bg-dark-surface-container text-light-on-secondary-container dark:text-dark-on-surface hover:bg-light-primary hover:text-light-on-primary'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          edit
                        </span>
                        <span>{item.title}</span>
                        <span className="text-[11px] opacity-80">
                          · {item.icon === 'vital_signs' ? 'Vitals' : 'Metabolic'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                MCU Lab Biomarkers &amp; Medical History ({regularMedicalRecords.length})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add new MCU biomarkers or consultations, and edit or remove any existing record.
              </p>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newMedTitle.trim() || !newMedDetails.trim()) return;
                await addMedicalRecord({
                  category: newMedCat,
                  title: newMedTitle,
                  details: newMedDetails,
                  status: newMedStatus,
                });
                setNewMedTitle('');
                setNewMedDetails('');
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-2.5 items-end p-3.5 rounded-[12px] border border-dashed border-light-outline-variant dark:border-dark-outline-variant`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Type
                </span>
                <select
                  value={newMedCat}
                  onChange={(e) => setNewMedCat(e.target.value as 'biomarker' | 'history')}
                  className={inputCls}
                >
                  <option value="biomarker">Biomarker</option>
                  <option value="history">History</option>
                </select>
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Title
                </span>
                <input
                  type="text"
                  required
                  value={newMedTitle}
                  onChange={(e) => setNewMedTitle(e.target.value)}
                  placeholder="e.g., Triglycerides"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Result / Details
                </span>
                <input
                  type="text"
                  required
                  value={newMedDetails}
                  onChange={(e) => setNewMedDetails(e.target.value)}
                  placeholder="e.g., 110 mg/dL (Ref: <150)"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Status
                </span>
                <select
                  value={newMedStatus}
                  onChange={(e) => setNewMedStatus(e.target.value as MedicalStatus)}
                  className={inputCls}
                >
                  <option value="Normal">Normal</option>
                  <option value="Borderline">Borderline</option>
                  <option value="Verified">Verified</option>
                  <option value="Done">Done</option>
                  <option value="Active">Active</option>
                </select>
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add
                  </span>
                  <span>Add Record</span>
                </button>
              </div>
              <p
                className={`${
                  isMobilePreview ? '' : 'md:col-span-12'
                } font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant`}
              >
                Keterangan Status <strong>{newMedStatus}</strong>: {getMedicalStatusDesc(newMedStatus)}
              </p>
            </form>

            {/* Panduan Kategori Status */}
            <div
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
              } gap-2 p-3 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant/40 dark:border-dark-outline-variant/40`}
            >
              {MEDICAL_STATUS_GUIDE.map((item) => {
                const badgeCls =
                  item.tone === 'warning'
                    ? 'bg-warning-container text-on-warning-container'
                    : item.tone === 'success'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant';
                return (
                  <div key={item.status} className="flex flex-col gap-1">
                    <span
                      className={`self-start px-2 py-0.5 rounded-full font-label text-label-sm ${badgeCls}`}
                    >
                      {item.status}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {item.desc}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2.5">
              {regularMedicalRecords.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 rounded-[12px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 text-center">
                  Belum ada biomarker MCU atau riwayat medis yang tersimpan.
                </p>
              ) : (
                regularMedicalRecords.map((rec) => (
                  <EditableMedicalRow
                    key={rec.id}
                    record={rec}
                    isMobilePreview={isMobilePreview}
                    onSave={updateMedicalRecord}
                    onDelete={deleteMedicalRecord}
                  />
                ))
              )}
            </div>
          </section>
        </div>
        );
      })()}

      {/* TAB: LAZUMIND */}
      {activeTab === 'mind' && (
        <div className="flex flex-col gap-5">
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                LAZUMind Active Mood &amp; Energy Score
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Set today&apos;s mood and energy level reflected on Overview and LAZUMind.
              </p>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateMoodAndEnergy(
                  activeMood,
                  Math.max(1, Math.min(10, Number(energyLevel) || 8))
                );
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-3 items-end`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Active Mood
                </span>
                <select
                  value={activeMood}
                  onChange={(e) => setActiveMood(e.target.value as MoodType)}
                  className={inputCls}
                >
                  {MOOD_LIST.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-5'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Energy Level (1–10)
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={energyLevel}
                  onChange={(e) => setEnergyLevel(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  <span>Save</span>
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Reflections &amp; Gratitude Notes ({reflections.length})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add new reflection entries or edit/delete existing notes.
              </p>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newRefNote.trim()) return;
                await addReflection({
                  mood: newRefMood,
                  energy: Number(newRefEnergy) || 8,
                  note: newRefNote,
                });
                setNewRefNote('');
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-2.5 items-end p-3.5 rounded-[12px] border border-dashed border-light-outline-variant dark:border-dark-outline-variant`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Mood
                </span>
                <select
                  value={newRefMood}
                  onChange={(e) => setNewRefMood(e.target.value as MoodType)}
                  className={inputCls}
                >
                  {MOOD_LIST.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Energy (1–10)
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={newRefEnergy}
                  onChange={(e) => setNewRefEnergy(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-6'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Reflection Note
                </span>
                <input
                  type="text"
                  required
                  value={newRefNote}
                  onChange={(e) => setNewRefNote(e.target.value)}
                  placeholder="Write a reflection or gratitude note..."
                  className={inputCls}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add
                  </span>
                  <span>Add Note</span>
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2.5">
              {reflections.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 rounded-[12px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 text-center">
                  Belum ada catatan refleksi atau rasa syukur yang tersimpan.
                </p>
              ) : (
                reflections.map((rf) => (
                  <EditableReflectionRow
                    key={rf.id}
                    entry={rf}
                    isMobilePreview={isMobilePreview}
                    onSave={updateReflection}
                    onDelete={deleteReflection}
                  />
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB: LAZUWORK */}
      {activeTab === 'work' && (
        <div className="flex flex-col gap-5">
          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                LAZUWork Profile &amp; CV Readiness Values
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Set CV version, readiness percentage, experience duration, and case study metrics.
              </p>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateCareerProfile({
                  displayName: displayName.trim() || hub.displayName || '-',
                  roleTitle: roleTitle.trim() || hub.roleTitle || '-',
                  cvVersion: cvVersion.trim() || 'v1.0',
                  cvReadiness: Number(cvReadiness) || 0,
                  experienceYears: experienceYears.trim() || '-',
                  caseStudiesLabel: caseStudiesLabel.trim() || '-',
                });
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-12'
              } gap-3 items-end`}
            >
              <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Display Name
                </span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Masukkan nama Anda"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Role Title
                </span>
                <input
                  type="text"
                  required
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="e.g., Product Designer"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  CV Version
                </span>
                <input
                  type="text"
                  required
                  value={cvVersion}
                  onChange={(e) => setCvVersion(e.target.value)}
                  placeholder="e.g., v1.0"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'lg:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  CV Readiness (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={cvReadiness}
                  onChange={(e) => setCvReadiness(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'lg:col-span-3'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Experience
                </span>
                <input
                  type="text"
                  required
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  placeholder="e.g., 5 yrs"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'lg:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Case Studies
                </span>
                <input
                  type="text"
                  required
                  value={caseStudiesLabel}
                  onChange={(e) => setCaseStudiesLabel(e.target.value)}
                  placeholder="e.g., 6"
                  className={inputCls}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'lg:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check
                  </span>
                  <span>Save</span>
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 md:p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Experience, Skills &amp; Career Pipeline ({cvItems.length})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add new CV items or edit/remove existing experience, skills, and pipeline applications.
              </p>
            </header>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCvTitle.trim()) return;
                await addCvItem({
                  itemType: newCvType,
                  title: newCvTitle,
                  details: newCvDetails,
                });
                setNewCvTitle('');
                setNewCvDetails('');
              }}
              className={`grid ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
              } gap-2.5 items-end p-3.5 rounded-[12px] border border-dashed border-light-outline-variant dark:border-dark-outline-variant`}
            >
              <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Section
                </span>
                <select
                  value={newCvType}
                  onChange={(e) =>
                    setNewCvType(e.target.value as 'experience' | 'skill' | 'pipeline')
                  }
                  className={inputCls}
                >
                  <option value="experience">Experience</option>
                  <option value="skill">Core Skill</option>
                  <option value="pipeline">Pipeline</option>
                </select>
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Role / Skill Title
                </span>
                <input
                  type="text"
                  required
                  value={newCvTitle}
                  onChange={(e) => setNewCvTitle(e.target.value)}
                  placeholder="e.g., Lead Designer · Studio X"
                  className={inputCls}
                />
              </label>
              <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Details
                </span>
                <input
                  type="text"
                  value={newCvDetails}
                  onChange={(e) => setNewCvDetails(e.target.value)}
                  placeholder="Optional period & impact"
                  className={inputCls}
                />
              </label>
              <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add
                  </span>
                  <span>Add CV Item</span>
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2.5">
              {cvItems.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 rounded-[12px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/50 text-center">
                  Belum ada item pengalaman, skill, atau pipeline karier yang tersimpan.
                </p>
              ) : (
                cvItems.map((item) => (
                  <EditableCvRow
                    key={item.id}
                    item={item}
                    isMobilePreview={isMobilePreview}
                    onSave={updateCvItem}
                    onDelete={deleteCvItem}
                  />
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
