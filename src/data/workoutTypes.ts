import type { TargetGoal } from '../types/lazuverse';

export type WorkoutFieldKey = 'd' | 'p' | 't' | 's' | 'h' | 'w' | 'c';

export interface WorkoutFieldMeta {
  key: WorkoutFieldKey;
  label: string;
  shortLabel: string;
  unit: string;
  inputType: 'number' | 'text';
  step?: string;
  min?: number;
  max?: number;
  placeholder: string;
}

export const WORKOUT_FIELD_META: Record<WorkoutFieldKey, WorkoutFieldMeta> = {
  d: {
    key: 'd',
    label: 'Jarak (km)',
    shortLabel: 'Jarak',
    unit: 'km',
    inputType: 'number',
    step: '0.01',
    min: 0.01,
    max: 500,
    placeholder: 'cth: 5.2',
  },
  p: {
    key: 'p',
    label: 'Pace (/km)',
    shortLabel: 'Pace',
    unit: '/km',
    inputType: 'text',
    placeholder: 'cth: 5:30',
  },
  t: {
    key: 't',
    label: 'Waktu (menit)',
    shortLabel: 'Waktu',
    unit: 'menit',
    inputType: 'number',
    step: '1',
    min: 1,
    max: 600,
    placeholder: 'cth: 35',
  },
  s: {
    key: 's',
    label: 'Avg Speed (km/h)',
    shortLabel: 'Avg Speed',
    unit: 'km/h',
    inputType: 'number',
    step: '0.1',
    min: 0.1,
    max: 150,
    placeholder: 'cth: 24.5',
  },
  h: {
    key: 'h',
    label: 'Avg HR (bpm)',
    shortLabel: 'Avg HR',
    unit: 'bpm',
    inputType: 'number',
    step: '1',
    min: 35,
    max: 230,
    placeholder: 'cth: 138',
  },
  w: {
    key: 'w',
    label: 'Total Angkat (kg)',
    shortLabel: 'Total Angkat',
    unit: 'kg',
    inputType: 'number',
    step: '0.5',
    min: 1,
    max: 100000,
    placeholder: 'cth: 1250',
  },
  c: {
    key: 'c',
    label: 'Kalori (kcal)',
    shortLabel: 'Kalori',
    unit: 'kcal',
    inputType: 'number',
    step: '1',
    min: 1,
    max: 5000,
    placeholder: 'cth: 280',
  },
};

export const ALL_WORKOUT_FIELD_KEYS: WorkoutFieldKey[] = ['d', 't', 'p', 's', 'h', 'w', 'c'];

export interface WorkoutTypeConfig {
  id: string;
  label: string;
  icon: string;
  category: 'cardio' | 'strength';
  fields: WorkoutFieldKey[];
  example: string;
  kcalPerMin: number;
  isCustom?: boolean;
  targetId?: string;
}

export const BUILT_IN_WORKOUT_TYPES: WorkoutTypeConfig[] = [
  {
    id: 'run',
    label: 'Lari',
    icon: 'directions_run',
    category: 'cardio',
    fields: ['d', 'p', 't'],
    example: 'cth: Lari Pagi 5K',
    kcalPerMin: 10,
  },
  {
    id: 'walk',
    label: 'Berjalan',
    icon: 'directions_walk',
    category: 'cardio',
    fields: ['d', 'h', 't'],
    example: 'cth: Evening Walk',
    kcalPerMin: 4.5,
  },
  {
    id: 'cycling',
    label: 'Bersepeda',
    icon: 'directions_bike',
    category: 'cardio',
    fields: ['d', 't', 's'],
    example: 'cth: Bersepeda Pagi',
    kcalPerMin: 8.5,
  },
  {
    id: 'hiking',
    label: 'Mendaki',
    icon: 'hiking',
    category: 'cardio',
    fields: ['d', 't', 'h'],
    example: 'cth: Mendaki Bukit Cendono',
    kcalPerMin: 7.5,
  },
  {
    id: 'outdoor_walk',
    label: 'Berjalan di Outdoor',
    icon: 'footprint',
    category: 'cardio',
    fields: ['d', 't', 'h'],
    example: 'cth: Outdoor Walk Taman Kota',
    kcalPerMin: 5,
  },
  {
    id: 'gym',
    label: 'Angkat Beban / Gym',
    icon: 'fitness_center',
    category: 'strength',
    fields: ['t', 'w', 'h'],
    example: 'cth: Evening Weight Training',
    kcalPerMin: 6.5,
  },
  {
    id: 'tennis',
    label: 'Tenis',
    icon: 'sports_tennis',
    category: 'cardio',
    fields: ['t', 'h'],
    example: 'cth: Tenis Lapangan',
    kcalPerMin: 8,
  },
  {
    id: 'badminton',
    label: 'Badminton',
    icon: 'sports_tennis',
    category: 'cardio',
    fields: ['t', 'h'],
    example: 'cth: Badminton Malam',
    kcalPerMin: 7.5,
  },
  {
    id: 'padel',
    label: 'Padel',
    icon: 'sports_tennis',
    category: 'cardio',
    fields: ['t', 'h'],
    example: 'cth: Padel Match',
    kcalPerMin: 7.5,
  },
];

export const CUSTOM_SPORT_ICON_OPTIONS: { icon: string; label: string }[] = [
  { icon: 'pool', label: 'Renang' },
  { icon: 'sports_soccer', label: 'Sepak Bola / Futsal' },
  { icon: 'sports_basketball', label: 'Basket' },
  { icon: 'self_improvement', label: 'Yoga / Pilates' },
  { icon: 'sports_martial_arts', label: 'Bela Diri / Boxing' },
  { icon: 'sports_volleyball', label: 'Voli' },
  { icon: 'sports_golf', label: 'Golf' },
  { icon: 'directions_run', label: 'Lari' },
  { icon: 'directions_walk', label: 'Jalan' },
  { icon: 'directions_bike', label: 'Sepeda' },
  { icon: 'hiking', label: 'Mendaki' },
  { icon: 'fitness_center', label: 'Gym / Beban' },
  { icon: 'sports_tennis', label: 'Raket' },
  { icon: 'sports', label: 'Olahraga Lain' },
];

export function encodeWorkoutTargetLabel(
  icon: string,
  fields: WorkoutFieldKey[],
  category: 'cardio' | 'strength' = 'cardio'
): string {
  const safeIcon = CUSTOM_SPORT_ICON_OPTIONS.some((item) => item.icon === icon)
    ? icon
    : 'sports';
  const validFields = fields.filter((f, idx) => ALL_WORKOUT_FIELD_KEYS.includes(f) && fields.indexOf(f) === idx);
  const safeFields = validFields.length > 0 ? validFields : (['t'] as WorkoutFieldKey[]);
  const catCode = category === 'strength' ? 's' : 'c';
  return `${safeIcon}|${safeFields.join(',')}|${catCode}`.slice(0, 60);
}

export function parseCustomWorkoutTypes(targets: TargetGoal[]): WorkoutTypeConfig[] {
  return targets
    .filter((t) => t.module === 'LAZUFit' && t.targetLabel.includes('|'))
    .map((t) => {
      const [rawIcon, rawFields = '', rawCat = 'c'] = t.targetLabel.split('|');
      const icon = rawIcon?.trim() || 'sports';
      const parsedFields = rawFields
        .split(',')
        .map((f) => f.trim() as WorkoutFieldKey)
        .filter((f) => ALL_WORKOUT_FIELD_KEYS.includes(f));
      const fields: WorkoutFieldKey[] = parsedFields.length > 0 ? parsedFields : ['t'];
      const category: 'cardio' | 'strength' = rawCat.trim() === 's' ? 'strength' : 'cardio';
      return {
        id: `custom:${t.id}`,
        label: t.title,
        icon,
        category,
        fields,
        example: `cth: ${t.title}`,
        kcalPerMin: category === 'strength' ? 6.5 : 7,
        isCustom: true,
        targetId: t.id,
      };
    });
}

export function formatWorkoutDetails(
  fields: WorkoutFieldKey[],
  values: Partial<Record<WorkoutFieldKey, string>>
): string {
  const parts: string[] = [];
  for (const key of fields) {
    const raw = (values[key] || '').trim();
    if (!raw) continue;
    switch (key) {
      case 'd':
        parts.push(`${raw} km`);
        break;
      case 'p':
        parts.push(`Pace ${raw.includes('/km') ? raw : `${raw} /km`}`);
        break;
      case 't':
        parts.push(`${raw} menit`);
        break;
      case 's':
        parts.push(`Avg Speed ${raw} km/h`);
        break;
      case 'h':
        parts.push(`Avg HR ${raw} bpm`);
        break;
      case 'w':
        parts.push(`Total Angkat ${raw} kg`);
        break;
      case 'c':
        parts.push(`${raw} kcal`);
        break;
    }
  }
  return parts.join(' · ').slice(0, 140);
}

export function estimateWorkoutCalories(
  type: WorkoutTypeConfig,
  minutes: number,
  explicitCalories?: string
): number {
  const parsed = Number(explicitCalories);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.max(1, Math.min(5000, Math.round(parsed)));
  }
  const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes)));
  return Math.max(10, Math.min(5000, Math.round(safeMinutes * type.kcalPerMin)));
}

export function resolveWorkoutMeta(
  workoutName: string,
  customTypes: WorkoutTypeConfig[] = []
): { icon: string; category: 'cardio' | 'strength' } {
  const lower = workoutName.toLowerCase();

  for (const custom of customTypes) {
    if (custom.label && lower.includes(custom.label.toLowerCase())) {
      return { icon: custom.icon, category: custom.category };
    }
  }

  if (lower.includes('mendaki') || lower.includes('hik')) {
    return { icon: 'hiking', category: 'cardio' };
  }
  if (lower.includes('outdoor') || lower.includes('berjalan di outdoor')) {
    return { icon: 'footprint', category: 'cardio' };
  }
  if (lower.includes('berjalan') || lower.includes('walk') || lower.includes('jalan')) {
    return { icon: 'directions_walk', category: 'cardio' };
  }
  if (lower.includes('lari') || lower.includes('run') || lower.includes('jog')) {
    return { icon: 'directions_run', category: 'cardio' };
  }
  if (lower.includes('sepeda') || lower.includes('cycl') || lower.includes('bike')) {
    return { icon: 'directions_bike', category: 'cardio' };
  }
  if (lower.includes('tenis') || lower.includes('tennis') || lower.includes('badminton') || lower.includes('padel')) {
    return { icon: 'sports_tennis', category: 'cardio' };
  }
  if (lower.includes('renang') || lower.includes('swim')) {
    return { icon: 'pool', category: 'cardio' };
  }
  if (
    lower.includes('angkat') ||
    lower.includes('beban') ||
    lower.includes('gym') ||
    lower.includes('weight') ||
    lower.includes('strength') ||
    lower.includes('bench') ||
    lower.includes('squat') ||
    lower.includes('deadlift')
  ) {
    return { icon: 'fitness_center', category: 'strength' };
  }

  return { icon: 'fitness_center', category: 'strength' };
}
