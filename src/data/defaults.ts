import type {
  ActivityHistoryEntry,
  CvItem,
  GymPlan,
  HubState,
  MedicalRecord,
  MoodType,
  ReflectionEntry,
  TargetGoal,
  WorkoutEntry,
} from '../types/lazuverse';

export const AVATAR_URL = '';

export const EXPENSE_APP_URL = 'https://lazufin.ai.studio/';

const MONTHS_ID_FALLBACK = [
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

const MONTHS_SHORT_ID_FALLBACK = [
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

const _now = new Date();

export const LAZUFIN_MONTHLY_EXPENSE = {
  period: `${MONTHS_ID_FALLBACK[_now.getMonth()] ?? 'Desember'} ${_now.getFullYear()}`,
  shortPeriod: `${MONTHS_SHORT_ID_FALLBACK[_now.getMonth()] ?? 'Des'} ${_now.getFullYear()}`,
  totalExpense: 0,
  prevMonthExpense: 0,
  deltaPct: 0,
  txCount: 0,
} as const;

export function formatIdr(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day, 12, 0, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function formatShortDateFromKey(dateKey: string, locale = 'en-US'): string {
  const dt = parseLocalDateKey(dateKey);
  if (!dt) return dateKey;
  return dt.toLocaleDateString(locale, { month: 'short', day: '2-digit' });
}

export const DEFAULT_HUB_STATE: HubState = {
  ownerId: 'local-user',
  displayName: '-',
  roleTitle: '-',
  cvVersion: 'v1.0',
  cvReadiness: 0,
  experienceYears: '-',
  caseStudiesLabel: '-',
  calories: 0,
  calorieTarget: 2000,
  protein: 0,
  carbs: 0,
  fats: 0,
  proteinTarget: 120,
  carbsTarget: 220,
  fatsTarget: 65,
  dietPlanLabel: 'Standard Plan',
  waterLiters: 0,
  hydrationDate: getLocalDateKey(),
  nutritionDate: getLocalDateKey(),
  bp: '-',
  hr: '-',
  spo2: '-',
  bmi: '-',
  glucose: '-',
  hba1c: '-',
  chol: '-',
  activeMood: 'Neutral',
  energyLevel: 5,
  activeBurnBase: 0,
  activeMinutesBase: 0,
};

export interface MoodMeta {
  mood: MoodType;
  icon: string;
  score: number;
  tone: 'positive' | 'neutral' | 'challenging';
  idleIconClass: string;
  badgeCls: string;
  dotCls: string;
  barCls: string;
  hex: string;
}

export const MOOD_CATEGORIES: MoodMeta[] = [
  {
    mood: 'Excellent',
    icon: 'sentiment_very_satisfied',
    score: 10,
    tone: 'positive',
    idleIconClass: 'text-success',
    badgeCls: 'bg-success-container text-on-success-container',
    dotCls: 'bg-success',
    barCls: 'bg-success',
    hex: '#16A34A',
  },
  {
    mood: 'Excited',
    icon: 'bolt',
    score: 9,
    tone: 'positive',
    idleIconClass: 'text-light-primary dark:text-dark-primary',
    badgeCls: 'bg-light-primary/15 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary',
    dotCls: 'bg-light-primary dark:bg-dark-primary',
    barCls: 'bg-light-primary dark:bg-dark-primary',
    hex: '#2563EB',
  },
  {
    mood: 'Good',
    icon: 'sentiment_satisfied',
    score: 8,
    tone: 'positive',
    idleIconClass: 'text-success',
    badgeCls: 'bg-success-container text-on-success-container',
    dotCls: 'bg-success',
    barCls: 'bg-success/85',
    hex: '#22C55E',
  },
  {
    mood: 'Neutral',
    icon: 'sentiment_neutral',
    score: 6,
    tone: 'neutral',
    idleIconClass: 'text-light-secondary dark:text-dark-secondary',
    badgeCls: 'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-surface-container-high dark:text-dark-on-surface',
    dotCls: 'bg-light-secondary dark:bg-dark-secondary',
    barCls: 'bg-light-secondary dark:bg-dark-secondary',
    hex: '#64748B',
  },
  {
    mood: 'Tired',
    icon: 'bedtime',
    score: 5,
    tone: 'neutral',
    idleIconClass: 'text-warning',
    badgeCls: 'bg-warning-container text-on-warning-container',
    dotCls: 'bg-warning',
    barCls: 'bg-warning/85',
    hex: '#D97706',
  },
  {
    mood: 'Sad',
    icon: 'sentiment_dissatisfied',
    score: 4,
    tone: 'challenging',
    idleIconClass: 'text-light-on-surface-variant dark:text-dark-on-surface-variant',
    badgeCls: 'bg-light-surface-container-high text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
    dotCls: 'bg-light-on-surface-variant dark:bg-dark-on-surface-variant',
    barCls: 'bg-light-on-surface-variant/75 dark:bg-dark-on-surface-variant/75',
    hex: '#475569',
  },
  {
    mood: 'Anxious',
    icon: 'psychology',
    score: 3,
    tone: 'challenging',
    idleIconClass: 'text-warning',
    badgeCls: 'bg-warning-container text-on-warning-container',
    dotCls: 'bg-warning',
    barCls: 'bg-warning',
    hex: '#EA580C',
  },
  {
    mood: 'Stressed',
    icon: 'sentiment_stressed',
    score: 3,
    tone: 'challenging',
    idleIconClass: 'text-light-error dark:text-dark-error',
    badgeCls: 'bg-light-error-container text-light-on-error-container',
    dotCls: 'bg-light-error dark:bg-dark-error',
    barCls: 'bg-light-error/85 dark:bg-dark-error/85',
    hex: '#E11D48',
  },
  {
    mood: 'Angry',
    icon: 'sentiment_very_dissatisfied',
    score: 2,
    tone: 'challenging',
    idleIconClass: 'text-light-error dark:text-dark-error',
    badgeCls: 'bg-light-error-container text-light-on-error-container',
    dotCls: 'bg-light-error dark:bg-dark-error',
    barCls: 'bg-light-error dark:bg-dark-error',
    hex: '#DC2626',
  },
];

export const MOOD_META_MAP: Record<MoodType, MoodMeta> = MOOD_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.mood] = item;
    return acc;
  },
  {} as Record<MoodType, MoodMeta>
);

export function normalizeMood(raw: unknown): MoodType {
  if (typeof raw !== 'string') return 'Neutral';
  if (raw === 'Calm' || raw === 'Focused') return 'Good';
  if (raw === 'Energized') return 'Excited';
  if (raw === 'Grateful') return 'Excellent';
  if (raw in MOOD_META_MAP) return raw as MoodType;
  return 'Neutral';
}

export function formatAutoTimestamp(date: Date = new Date()): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[date.getMonth()] || 'Jan';
  const day = String(date.getDate()).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');
  return `${month} ${day}, ${year} · ${hours}:${mins}:${secs}`;
}

export const DEFAULT_WORKOUTS: WorkoutEntry[] = [];

export const DEFAULT_GYM_PLANS: GymPlan[] = [];

export const DEFAULT_MEDICAL_RECORDS: MedicalRecord[] = [];

export const DEFAULT_REFLECTIONS: ReflectionEntry[] = [];

export const DEFAULT_CV_ITEMS: CvItem[] = [];

export const DEFAULT_TARGETS: TargetGoal[] = [];

export const DEFAULT_ACTIVITY_HISTORY: ActivityHistoryEntry[] = [];

export const LEGACY_DUMMY_IDS = {
  workouts: ['w-incline-press', 'w-weighted-pullups', 'w-lateral-raises', 'w-zone2-walk'],
  gymPlans: ['gp-tue-15', 'gp-thu-17', 'gp-fri-18', 'gp-sun-20'],
  medicalRecords: [
    'mr-bio-chol',
    'mr-bio-liver',
    'mr-bio-kidney',
    'mr-bio-vitd',
    'mr-hist-mcu',
    'mr-hist-flu',
    'mr-hist-dental',
    'mr-hist-vitd',
  ],
  reflections: [
    'ref-1797351300000',
    'ref-1797274800000',
    'ref-1797195600000',
    'ref-1797102000000',
    'ref-1797015600000',
    'ref-1796929200000',
  ],
  cvItems: [
    'cv-pipe-gopay',
    'cv-pipe-grab',
    'cv-exp-fintech',
    'cv-exp-nusantara',
    'cv-exp-kreatif',
    'cv-skill-ds',
    'cv-skill-figma',
    'cv-skill-tailwind',
    'cv-skill-react',
    'cv-skill-ux',
    'cv-skill-proto',
  ],
  targets: [
    'tgt-fit-minutes',
    'tgt-eat-protein',
    'tgt-med-vitd',
    'tgt-mind-sleep',
    'tgt-work-cv',
  ],
} as const;

export const OVERVIEW_MONTHLY_WELLNESS = [
  { label: 'Apr', height: 0, tone: 'primary' as const },
  { label: 'May', height: 0, tone: 'success' as const },
  { label: 'Jun', height: 0, tone: 'primary' as const },
  { label: 'Jul', height: 0, tone: 'success' as const },
  { label: 'Aug', height: 0, tone: 'primary' as const },
  { label: 'Sep', height: 0, tone: 'success' as const },
  { label: 'Oct', height: 0, tone: 'primary' as const },
  { label: 'Nov', height: 0, tone: 'success' as const },
  { label: 'Dec', height: 0, tone: 'primary' as const },
];

export const OVERVIEW_WEEKLY_WELLNESS = [
  { label: 'W1', height: 0, tone: 'primary' as const },
  { label: 'W2', height: 0, tone: 'success' as const },
  { label: 'W3', height: 0, tone: 'primary' as const },
  { label: 'W4', height: 0, tone: 'success' as const },
  { label: 'W5', height: 0, tone: 'primary' as const },
  { label: 'W6', height: 0, tone: 'success' as const },
  { label: 'W7', height: 0, tone: 'primary' as const },
  { label: 'W8', height: 0, tone: 'success' as const },
  { label: 'Now', height: 0, tone: 'primary' as const },
];

export const WEEKLY_TRAINING_LOAD: {
  day: string;
  kcal: number;
  height: number;
  kind: 'rest' | 'strength' | 'cardio';
}[] = [
  { day: 'Mon', kcal: 0, height: 0, kind: 'rest' },
  { day: 'Tue', kcal: 0, height: 0, kind: 'rest' },
  { day: 'Wed', kcal: 0, height: 0, kind: 'rest' },
  { day: 'Thu', kcal: 0, height: 0, kind: 'rest' },
  { day: 'Fri', kcal: 0, height: 0, kind: 'rest' },
  { day: 'Sat', kcal: 0, height: 0, kind: 'rest' },
  { day: 'Sun', kcal: 0, height: 0, kind: 'rest' },
];

export const WEEKLY_CALORIE_BALANCE: {
  day: string;
  kcal: number;
  height: number;
  tone: 'primary' | 'success' | 'tertiary';
}[] = [
  { day: 'Mon', kcal: 0, height: 0, tone: 'primary' },
  { day: 'Tue', kcal: 0, height: 0, tone: 'primary' },
  { day: 'Wed', kcal: 0, height: 0, tone: 'primary' },
  { day: 'Thu', kcal: 0, height: 0, tone: 'primary' },
  { day: 'Fri', kcal: 0, height: 0, tone: 'primary' },
  { day: 'Sat', kcal: 0, height: 0, tone: 'primary' },
  { day: 'Sun', kcal: 0, height: 0, tone: 'primary' },
];

export const YEARLY_CALORIE_AVERAGE: {
  month: string;
  kcal: number;
  height: number;
  tone: 'primary' | 'success' | 'tertiary' | 'current';
}[] = [
  { month: 'Jan', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Feb', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Mar', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Apr', kcal: 0, height: 0, tone: 'primary' },
  { month: 'May', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Jun', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Jul', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Aug', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Sep', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Oct', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Nov', kcal: 0, height: 0, tone: 'primary' },
  { month: 'Dec', kcal: 0, height: 0, tone: 'current' },
];

export const MOOD_BALANCE_7_DAY: {
  day: string;
  height: number;
  tone: 'primary' | 'success' | 'tertiary';
}[] = [
  { day: 'M', height: 0, tone: 'primary' },
  { day: 'T', height: 0, tone: 'primary' },
  { day: 'W', height: 0, tone: 'primary' },
  { day: 'T', height: 0, tone: 'primary' },
  { day: 'F', height: 0, tone: 'primary' },
  { day: 'S', height: 0, tone: 'primary' },
  { day: 'S', height: 0, tone: 'primary' },
];
