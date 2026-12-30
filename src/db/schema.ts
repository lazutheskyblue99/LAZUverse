import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const hubProfiles = pgTable('hub_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').notNull().default('-'),
  roleTitle: text('role_title').notNull().default('-'),
  cvVersion: text('cv_version').notNull().default('v1.0'),
  cvReadiness: integer('cv_readiness').notNull().default(0),
  experienceYears: text('experience_years').notNull().default('-'),
  caseStudiesLabel: text('case_studies_label').notNull().default('-'),
  calories: integer('calories').notNull().default(0),
  calorieTarget: integer('calorie_target').notNull().default(2000),
  protein: integer('protein').notNull().default(0),
  carbs: integer('carbs').notNull().default(0),
  fats: integer('fats').notNull().default(0),
  proteinTarget: integer('protein_target').notNull().default(150),
  carbsTarget: integer('carbs_target').notNull().default(200),
  fatsTarget: integer('fats_target').notNull().default(65),
  dietPlanLabel: text('diet_plan_label').notNull().default('Daily Target'),
  waterLiters: doublePrecision('water_liters').notNull().default(0),
  hydrationDate: text('hydration_date'),
  nutritionDate: text('nutrition_date'),
  bp: text('bp').notNull().default('-'),
  hr: text('hr').notNull().default('-'),
  spo2: text('spo2').notNull().default('-'),
  bmi: text('bmi').notNull().default('-'),
  glucose: text('glucose').notNull().default('-'),
  hba1c: text('hba1c').notNull().default('-'),
  chol: text('chol').notNull().default('-'),
  age: integer('age'),
  gender: text('gender'),
  heightCm: doublePrecision('height_cm'),
  weightKg: doublePrecision('weight_kg'),
  waistCm: doublePrecision('waist_cm'),
  routineDate: text('routine_date'),
  activeMood: text('active_mood').notNull().default('Good'),
  energyLevel: integer('energy_level').notNull().default(5),
  activeBurnBase: integer('active_burn_base').notNull().default(0),
  activeMinutesBase: integer('active_minutes_base').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workouts = pgTable(
  'workouts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    details: text('details').notNull(),
    calories: integer('calories').notNull(),
    minutes: integer('minutes').notNull(),
    status: text('status').notNull(),
    workoutDate: text('workout_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('workouts_user_ext_idx').on(table.userId, table.externalId)]
);

export const gymPlans = pgTable(
  'gym_plans',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    day: text('day').notNull(),
    focus: text('focus').notNull(),
    time: text('time').notNull(),
    duration: text('duration').notNull(),
    remind: boolean('remind').notNull().default(true),
    isToday: boolean('is_today').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('gym_plans_user_ext_idx').on(table.userId, table.externalId)]
);

export const medicalRecords = pgTable(
  'medical_records',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    details: text('details').notNull(),
    status: text('status').notNull(),
    icon: text('icon').notNull(),
    badgeLabel: text('badge_label').notNull(),
    recordDate: text('record_date'),
    resultValue: doublePrecision('result_value'),
    standardValue: doublePrecision('standard_value'),
    unit: text('unit'),
    weightKg: doublePrecision('weight_kg'),
    waistCm: doublePrecision('waist_cm'),
    bloodPressure: text('blood_pressure'),
    complaint: text('complaint'),
    diagnosis: text('diagnosis'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('medical_records_user_ext_idx').on(table.userId, table.externalId)]
);

export const reflections = pgTable(
  'reflections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    dateLabel: text('date_label').notNull(),
    createdAtMs: bigint('created_at_ms', { mode: 'number' }).notNull(),
    mood: text('mood').notNull(),
    energy: integer('energy').notNull(),
    note: text('note').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reflections_user_ext_idx').on(table.userId, table.externalId)]
);

export const cvItems = pgTable(
  'cv_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    itemType: text('item_type').notNull(),
    title: text('title').notNull(),
    details: text('details').notNull(),
    status: text('status').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('cv_items_user_ext_idx').on(table.userId, table.externalId)]
);

export const targets = pgTable(
  'targets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    title: text('title').notNull(),
    module: text('module').notNull(),
    progress: integer('progress').notNull(),
    targetLabel: text('target_label').notNull(),
    status: text('status').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('targets_user_ext_idx').on(table.userId, table.externalId)]
);

export const activityHistory = pgTable(
  'activity_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    module: text('module').notNull(),
    action: text('action').notNull(),
    title: text('title').notNull(),
    details: text('details').notNull(),
    dateKey: text('date_key').notNull(),
    timeLabel: text('time_label').notNull(),
    timestampMs: bigint('timestamp_ms', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('activity_history_user_ext_idx').on(table.userId, table.externalId)]
);

export const dietLogs = pgTable(
  'diet_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    dateKey: text('date_key').notNull(),
    calories: integer('calories').notNull().default(0),
    protein: integer('protein').notNull().default(0),
    carbs: integer('carbs').notNull().default(0),
    fats: integer('fats').notNull().default(0),
    waterLiters: doublePrecision('water_liters').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('diet_logs_user_date_idx').on(table.userId, table.dateKey)]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  hubProfile: one(hubProfiles, {
    fields: [users.id],
    references: [hubProfiles.userId],
  }),
  workouts: many(workouts),
  gymPlans: many(gymPlans),
  medicalRecords: many(medicalRecords),
  reflections: many(reflections),
  cvItems: many(cvItems),
  targets: many(targets),
  activityHistory: many(activityHistory),
  dietLogs: many(dietLogs),
}));

export const hubProfilesRelations = relations(hubProfiles, ({ one }) => ({
  user: one(users, { fields: [hubProfiles.userId], references: [users.id] }),
}));

export const workoutsRelations = relations(workouts, ({ one }) => ({
  user: one(users, { fields: [workouts.userId], references: [users.id] }),
}));

export const gymPlansRelations = relations(gymPlans, ({ one }) => ({
  user: one(users, { fields: [gymPlans.userId], references: [users.id] }),
}));

export const medicalRecordsRelations = relations(medicalRecords, ({ one }) => ({
  user: one(users, { fields: [medicalRecords.userId], references: [users.id] }),
}));

export const reflectionsRelations = relations(reflections, ({ one }) => ({
  user: one(users, { fields: [reflections.userId], references: [users.id] }),
}));

export const cvItemsRelations = relations(cvItems, ({ one }) => ({
  user: one(users, { fields: [cvItems.userId], references: [users.id] }),
}));

export const targetsRelations = relations(targets, ({ one }) => ({
  user: one(users, { fields: [targets.userId], references: [users.id] }),
}));

export const activityHistoryRelations = relations(activityHistory, ({ one }) => ({
  user: one(users, { fields: [activityHistory.userId], references: [users.id] }),
}));

export const dietLogsRelations = relations(dietLogs, ({ one }) => ({
  user: one(users, { fields: [dietLogs.userId], references: [users.id] }),
}));
