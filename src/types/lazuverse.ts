export type ModuleId =
  | 'overview'
  | 'fit'
  | 'eat'
  | 'med'
  | 'mind'
  | 'history'
  | 'settings';

export type ActivityModule = 'LAZUFit' | 'LAZUEat' | 'LAZUMed' | 'LAZUMind';

export type MoodType =
  | 'Excellent'
  | 'Good'
  | 'Neutral'
  | 'Sad'
  | 'Anxious'
  | 'Angry'
  | 'Excited'
  | 'Tired'
  | 'Stressed';

export type WorkoutStatus = 'Completed' | 'Up Next' | 'Pending';

export type MedicalStatus = 'Normal' | 'Borderline' | 'Verified' | 'Done' | 'Active';

export type TargetModule = 'LAZUFit' | 'LAZUEat' | 'LAZUMed' | 'LAZUMind' | 'LAZUWork';

export type TargetStatus = 'On Track' | 'Needs Focus' | 'Achieved';

export interface HubState {
  ownerId: string;
  displayName: string;
  roleTitle: string;
  cvVersion: string;
  cvReadiness: number;
  experienceYears: string;
  caseStudiesLabel: string;
  calories: number;
  calorieTarget: number;
  protein: number;
  carbs: number;
  fats: number;
  proteinTarget: number;
  carbsTarget: number;
  fatsTarget: number;
  dietPlanLabel: string;
  waterLiters: number;
  hydrationDate?: string;
  bp: string;
  hr: string;
  spo2: string;
  bmi: string;
  glucose: string;
  hba1c: string;
  chol: string;
  activeMood: MoodType;
  energyLevel: number;
  activeBurnBase: number;
  activeMinutesBase: number;
}

export interface WorkoutEntry {
  id: string;
  ownerId: string;
  name: string;
  details: string;
  calories: number;
  minutes: number;
  status: WorkoutStatus;
}

export interface GymPlan {
  id: string;
  ownerId: string;
  day: string;
  focus: string;
  time: string;
  duration: string;
  remind: boolean;
  isToday: boolean;
}

export interface MedicalRecord {
  id: string;
  ownerId: string;
  category: 'biomarker' | 'history';
  title: string;
  details: string;
  status: MedicalStatus;
  icon: string;
  badgeLabel: string;
}

export interface ReflectionEntry {
  id: string;
  ownerId: string;
  dateLabel: string;
  createdAtMs?: number;
  mood: MoodType;
  energy: number;
  note: string;
}

export interface CvItem {
  id: string;
  ownerId: string;
  itemType: 'experience' | 'skill' | 'pipeline';
  title: string;
  details: string;
  status: string;
}

export interface TargetGoal {
  id: string;
  ownerId: string;
  title: string;
  module: TargetModule;
  progress: number;
  targetLabel: string;
  status: TargetStatus;
}

export interface ActivityHistoryEntry {
  id: string;
  ownerId: string;
  module: ActivityModule;
  action: string;
  title: string;
  details: string;
  dateKey: string;
  timeLabel: string;
  timestampMs: number;
}
