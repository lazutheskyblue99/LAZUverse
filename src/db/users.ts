import { asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityHistory,
  cvItems,
  gymPlans,
  hubProfiles,
  medicalRecords,
  reflections,
  targets,
  users,
  workouts,
} from './schema.ts';
import type {
  ActivityHistoryEntry,
  ActivityModule,
  CvItem,
  GymPlan,
  HubState,
  MedicalRecord,
  MedicalStatus,
  MoodType,
  ReflectionEntry,
  TargetGoal,
  TargetModule,
  TargetStatus,
  WorkoutEntry,
  WorkoutStatus,
} from '../types/lazuverse.ts';

export interface WorkspacePayload {
  hub: HubState;
  workouts: WorkoutEntry[];
  gymPlans: GymPlan[];
  medicalRecords: MedicalRecord[];
  reflections: ReflectionEntry[];
  cvItems: CvItem[];
  targets: TargetGoal[];
  activityHistory?: ActivityHistoryEntry[];
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string | null) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: email || '',
        displayName: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || '',
          displayName: displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserWorkspace(uid: string): Promise<WorkspacePayload | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const dbUser = userRows[0];
    if (!dbUser) return null;

    const [
      hubRows,
      workoutRows,
      gymPlanRows,
      medicalRows,
      reflectionRows,
      cvRows,
      targetRows,
      historyRows,
    ] = await Promise.all([
      db.select().from(hubProfiles).where(eq(hubProfiles.userId, dbUser.id)).limit(1),
      db.select().from(workouts).where(eq(workouts.userId, dbUser.id)).orderBy(asc(workouts.id)),
      db.select().from(gymPlans).where(eq(gymPlans.userId, dbUser.id)).orderBy(asc(gymPlans.id)),
      db
        .select()
        .from(medicalRecords)
        .where(eq(medicalRecords.userId, dbUser.id))
        .orderBy(asc(medicalRecords.id)),
      db
        .select()
        .from(reflections)
        .where(eq(reflections.userId, dbUser.id))
        .orderBy(asc(reflections.id)),
      db.select().from(cvItems).where(eq(cvItems.userId, dbUser.id)).orderBy(asc(cvItems.id)),
      db.select().from(targets).where(eq(targets.userId, dbUser.id)).orderBy(asc(targets.id)),
      db
        .select()
        .from(activityHistory)
        .where(eq(activityHistory.userId, dbUser.id))
        .orderBy(desc(activityHistory.timestampMs)),
    ]);

    const profile = hubRows[0];
    if (!profile) return null;

    const hub: HubState = {
      ownerId: uid,
      displayName: profile.displayName,
      roleTitle: profile.roleTitle,
      cvVersion: profile.cvVersion,
      cvReadiness: profile.cvReadiness,
      experienceYears: profile.experienceYears,
      caseStudiesLabel: profile.caseStudiesLabel,
      calories: profile.calories,
      calorieTarget: profile.calorieTarget,
      protein: profile.protein,
      carbs: profile.carbs,
      fats: profile.fats,
      proteinTarget: profile.proteinTarget,
      carbsTarget: profile.carbsTarget,
      fatsTarget: profile.fatsTarget,
      dietPlanLabel: profile.dietPlanLabel,
      waterLiters: profile.waterLiters,
      hydrationDate: profile.hydrationDate ?? undefined,
      bp: profile.bp,
      hr: profile.hr,
      spo2: profile.spo2,
      bmi: profile.bmi,
      glucose: profile.glucose,
      hba1c: profile.hba1c,
      chol: profile.chol,
      activeMood: profile.activeMood as MoodType,
      energyLevel: profile.energyLevel,
      activeBurnBase: profile.activeBurnBase,
      activeMinutesBase: profile.activeMinutesBase,
    };

    return {
      hub,
      workouts: workoutRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        name: row.name,
        details: row.details,
        calories: row.calories,
        minutes: row.minutes,
        status: row.status as WorkoutStatus,
      })),
      gymPlans: gymPlanRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        day: row.day,
        focus: row.focus,
        time: row.time,
        duration: row.duration,
        remind: row.remind,
        isToday: row.isToday,
      })),
      medicalRecords: medicalRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        category: row.category as 'biomarker' | 'history',
        title: row.title,
        details: row.details,
        status: row.status as MedicalStatus,
        icon: row.icon,
        badgeLabel: row.badgeLabel,
      })),
      reflections: reflectionRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        dateLabel: row.dateLabel,
        createdAtMs: row.createdAtMs,
        mood: row.mood as MoodType,
        energy: row.energy,
        note: row.note,
      })),
      cvItems: cvRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        itemType: row.itemType as 'experience' | 'skill' | 'pipeline',
        title: row.title,
        details: row.details,
        status: row.status,
      })),
      targets: targetRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        title: row.title,
        module: row.module as TargetModule,
        progress: row.progress,
        targetLabel: row.targetLabel,
        status: row.status as TargetStatus,
      })),
      activityHistory: historyRows.map((row) => ({
        id: row.externalId,
        ownerId: uid,
        module: row.module as ActivityModule,
        action: row.action,
        title: row.title,
        details: row.details,
        dateKey: row.dateKey,
        timeLabel: row.timeLabel,
        timestampMs: row.timestampMs,
      })),
    };
  } catch (error) {
    console.error('Database workspace read failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function syncUserWorkspace(
  uid: string,
  email: string,
  displayName: string | null | undefined,
  payload: WorkspacePayload
) {
  try {
    const dbUser = await getOrCreateUser(uid, email, displayName);
    const { hub } = payload;

    await db.transaction(async (tx) => {
      await tx
        .insert(hubProfiles)
        .values({
          userId: dbUser.id,
          displayName: hub.displayName,
          roleTitle: hub.roleTitle,
          cvVersion: hub.cvVersion,
          cvReadiness: hub.cvReadiness,
          experienceYears: hub.experienceYears,
          caseStudiesLabel: hub.caseStudiesLabel,
          calories: hub.calories,
          calorieTarget: hub.calorieTarget,
          protein: hub.protein,
          carbs: hub.carbs,
          fats: hub.fats,
          proteinTarget: hub.proteinTarget,
          carbsTarget: hub.carbsTarget,
          fatsTarget: hub.fatsTarget,
          dietPlanLabel: hub.dietPlanLabel,
          waterLiters: hub.waterLiters,
          hydrationDate: hub.hydrationDate ?? null,
          bp: hub.bp,
          hr: hub.hr,
          spo2: hub.spo2,
          bmi: hub.bmi,
          glucose: hub.glucose,
          hba1c: hub.hba1c,
          chol: hub.chol,
          activeMood: hub.activeMood,
          energyLevel: hub.energyLevel,
          activeBurnBase: hub.activeBurnBase,
          activeMinutesBase: hub.activeMinutesBase,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: hubProfiles.userId,
          set: {
            displayName: hub.displayName,
            roleTitle: hub.roleTitle,
            cvVersion: hub.cvVersion,
            cvReadiness: hub.cvReadiness,
            experienceYears: hub.experienceYears,
            caseStudiesLabel: hub.caseStudiesLabel,
            calories: hub.calories,
            calorieTarget: hub.calorieTarget,
            protein: hub.protein,
            carbs: hub.carbs,
            fats: hub.fats,
            proteinTarget: hub.proteinTarget,
            carbsTarget: hub.carbsTarget,
            fatsTarget: hub.fatsTarget,
            dietPlanLabel: hub.dietPlanLabel,
            waterLiters: hub.waterLiters,
            hydrationDate: hub.hydrationDate ?? null,
            bp: hub.bp,
            hr: hub.hr,
            spo2: hub.spo2,
            bmi: hub.bmi,
            glucose: hub.glucose,
            hba1c: hub.hba1c,
            chol: hub.chol,
            activeMood: hub.activeMood,
            energyLevel: hub.energyLevel,
            activeBurnBase: hub.activeBurnBase,
            activeMinutesBase: hub.activeMinutesBase,
            updatedAt: new Date(),
          },
        });

      await tx.delete(workouts).where(eq(workouts.userId, dbUser.id));
      if (payload.workouts.length > 0) {
        await tx.insert(workouts).values(
          payload.workouts.map((w) => ({
            userId: dbUser.id,
            externalId: w.id,
            name: w.name,
            details: w.details,
            calories: w.calories,
            minutes: w.minutes,
            status: w.status,
          }))
        );
      }

      await tx.delete(gymPlans).where(eq(gymPlans.userId, dbUser.id));
      if (payload.gymPlans.length > 0) {
        await tx.insert(gymPlans).values(
          payload.gymPlans.map((p) => ({
            userId: dbUser.id,
            externalId: p.id,
            day: p.day,
            focus: p.focus,
            time: p.time,
            duration: p.duration,
            remind: p.remind,
            isToday: p.isToday,
          }))
        );
      }

      await tx.delete(medicalRecords).where(eq(medicalRecords.userId, dbUser.id));
      if (payload.medicalRecords.length > 0) {
        await tx.insert(medicalRecords).values(
          payload.medicalRecords.map((m) => ({
            userId: dbUser.id,
            externalId: m.id,
            category: m.category,
            title: m.title,
            details: m.details,
            status: m.status,
            icon: m.icon,
            badgeLabel: m.badgeLabel,
          }))
        );
      }

      await tx.delete(reflections).where(eq(reflections.userId, dbUser.id));
      if (payload.reflections.length > 0) {
        await tx.insert(reflections).values(
          payload.reflections.map((r) => ({
            userId: dbUser.id,
            externalId: r.id,
            dateLabel: r.dateLabel,
            createdAtMs: r.createdAtMs ?? Date.now(),
            mood: r.mood,
            energy: r.energy,
            note: r.note,
          }))
        );
      }

      await tx.delete(cvItems).where(eq(cvItems.userId, dbUser.id));
      if (payload.cvItems.length > 0) {
        await tx.insert(cvItems).values(
          payload.cvItems.map((c) => ({
            userId: dbUser.id,
            externalId: c.id,
            itemType: c.itemType,
            title: c.title,
            details: c.details,
            status: c.status,
          }))
        );
      }

      await tx.delete(targets).where(eq(targets.userId, dbUser.id));
      if (payload.targets.length > 0) {
        await tx.insert(targets).values(
          payload.targets.map((t) => ({
            userId: dbUser.id,
            externalId: t.id,
            title: t.title,
            module: t.module,
            progress: t.progress,
            targetLabel: t.targetLabel,
            status: t.status,
          }))
        );
      }

      if (Array.isArray(payload.activityHistory)) {
        await tx.delete(activityHistory).where(eq(activityHistory.userId, dbUser.id));
        if (payload.activityHistory.length > 0) {
          await tx.insert(activityHistory).values(
            payload.activityHistory.map((h) => ({
              userId: dbUser.id,
              externalId: h.id,
              module: h.module,
              action: h.action,
              title: h.title,
              details: h.details,
              dateKey: h.dateKey,
              timeLabel: h.timeLabel,
              timestampMs: h.timestampMs,
            }))
          );
        }
      }
    });
  } catch (error) {
    console.error('Database workspace sync failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
