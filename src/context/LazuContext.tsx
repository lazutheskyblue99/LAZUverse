import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import {
  DEFAULT_ACTIVITY_HISTORY,
  DEFAULT_CV_ITEMS,
  DEFAULT_GYM_PLANS,
  DEFAULT_HUB_STATE,
  DEFAULT_MEDICAL_RECORDS,
  DEFAULT_REFLECTIONS,
  DEFAULT_TARGETS,
  DEFAULT_WORKOUTS,
  LEGACY_DUMMY_IDS,
  formatAutoTimestamp,
  formatIdr,
  getLocalDateKey,
  normalizeMood,
} from '../data/defaults';
import {
  auth,
  authFetch,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  fetchLazufinExpenseFromServer,
  getDefaultLazufinSnapshot,
  joinLazufinHouseholdByCode,
  subscribeToLazufinExpense,
  type LazufinExpenseSnapshot,
} from '../lib/lazufinSync';
import type {
  ActivityHistoryEntry,
  ActivityModule,
  CvItem,
  GymPlan,
  HubState,
  MedicalRecord,
  MedicalStatus,
  ModuleId,
  MoodType,
  ReflectionEntry,
  TargetGoal,
  TargetModule,
  TargetStatus,
  WorkoutEntry,
  WorkoutStatus,
} from '../types/lazuverse';

const LOCAL_STATE_KEY = 'lazuverse_local_state_v2';
const LEGACY_LOCAL_STATE_KEY = 'lazuverse_local_state_v1';
const GYM_REMINDERS_KEY = 'auralife_gym_reminders';

function getHydrationStorageKey(uid?: string | null): string {
  return uid ? `lazuverse_hydration_date_${uid}` : 'lazuverse_hydration_date_local';
}

function readStoredHydrationDate(uid?: string | null): string | undefined {
  try {
    const val = localStorage.getItem(getHydrationStorageKey(uid));
    return val && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : undefined;
  } catch {
    return undefined;
  }
}

function writeStoredHydrationDate(dateKey: string, uid?: string | null): void {
  try {
    localStorage.setItem(getHydrationStorageKey(uid), dateKey);
  } catch {
    // ignore storage write error
  }
}

interface LocalSnapshot {
  hub: HubState;
  workouts: WorkoutEntry[];
  gymPlans: GymPlan[];
  medicalRecords: MedicalRecord[];
  reflections: ReflectionEntry[];
  cvItems: CvItem[];
  targets: TargetGoal[];
  activityHistory: ActivityHistoryEntry[];
}

function readLocalSnapshot(): LocalSnapshot {
  const fallback: LocalSnapshot = {
    hub: DEFAULT_HUB_STATE,
    workouts: DEFAULT_WORKOUTS,
    gymPlans: DEFAULT_GYM_PLANS,
    medicalRecords: DEFAULT_MEDICAL_RECORDS,
    reflections: DEFAULT_REFLECTIONS,
    cvItems: DEFAULT_CV_ITEMS,
    targets: DEFAULT_TARGETS,
    activityHistory: DEFAULT_ACTIVITY_HISTORY,
  };
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) {
      localStorage.removeItem(LEGACY_LOCAL_STATE_KEY);
      localStorage.removeItem(GYM_REMINDERS_KEY);
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<LocalSnapshot>;
    const storedDate =
      typeof parsed.hub?.hydrationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.hub.hydrationDate)
        ? parsed.hub.hydrationDate
        : readStoredHydrationDate(null) ?? getLocalDateKey();
    return {
      hub: {
        ...DEFAULT_HUB_STATE,
        ...(parsed.hub || {}),
        hydrationDate: storedDate,
        activeMood: normalizeMood(parsed.hub?.activeMood ?? DEFAULT_HUB_STATE.activeMood),
      },
      workouts: Array.isArray(parsed.workouts) ? parsed.workouts : DEFAULT_WORKOUTS,
      gymPlans: Array.isArray(parsed.gymPlans) ? parsed.gymPlans : DEFAULT_GYM_PLANS,
      medicalRecords: Array.isArray(parsed.medicalRecords)
        ? parsed.medicalRecords
        : DEFAULT_MEDICAL_RECORDS,
      reflections: Array.isArray(parsed.reflections)
        ? parsed.reflections.map((rf) => ({
            ...rf,
            mood: normalizeMood(rf.mood),
          }))
        : DEFAULT_REFLECTIONS,
      cvItems: Array.isArray(parsed.cvItems) ? parsed.cvItems : DEFAULT_CV_ITEMS,
      targets: Array.isArray(parsed.targets) ? parsed.targets : DEFAULT_TARGETS,
      activityHistory: Array.isArray(parsed.activityHistory)
        ? parsed.activityHistory
        : DEFAULT_ACTIVITY_HISTORY,
    };
  } catch {
    // ignore storage read error
  }
  return fallback;
}

function writeLocalSnapshot(snapshot: LocalSnapshot): void {
  try {
    localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(snapshot));
    localStorage.setItem(GYM_REMINDERS_KEY, JSON.stringify(snapshot.gymPlans));
  } catch {
    // ignore storage write error
  }
}

interface LazuContextValue {
  activeModule: ModuleId;
  setActiveModule: (module: ModuleId) => void;
  isMobilePreview: boolean;
  toggleMobilePreview: () => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  user: User | null;
  authReady: boolean;
  syncingCloud: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  hub: HubState;
  workouts: WorkoutEntry[];
  gymPlans: GymPlan[];
  medicalRecords: MedicalRecord[];
  reflections: ReflectionEntry[];
  cvItems: CvItem[];
  targets: TargetGoal[];
  activityHistory: ActivityHistoryEntry[];
  deleteActivityEntry: (entryId: string) => Promise<void>;
  clearActivityHistory: () => Promise<void>;
  lazufinExpense: LazufinExpenseSnapshot;
  refreshingLazufin: boolean;
  refreshLazufinSync: () => Promise<void>;
  connectLazufinHousehold: (
    inviteInput: string
  ) => Promise<{ ok: boolean; householdId?: string; error?: string }>;
  toast: string | null;
  showToast: (msg: string) => void;
  unreadNotifications: boolean;
  markNotificationsRead: () => void;
  updateDiet: (calories: number, protein: number, carbs: number, fats: number) => Promise<void>;
  addWaterGlass: () => Promise<void>;
  updateVitals: (vitals: {
    bp: string;
    hr: string;
    spo2: string;
    bmi: string;
    glucose: string;
    hba1c: string;
    chol: string;
  }) => Promise<void>;
  updateMoodAndEnergy: (mood: MoodType, energy: number) => Promise<void>;
  logWorkout: (input: {
    name: string;
    details: string;
    calories: number;
    minutes: number;
  }) => Promise<void>;
  toggleWorkoutStatus: (workoutId: string) => Promise<void>;
  addGymPlan: (input: {
    day: string;
    focus: string;
    time: string;
    duration?: string;
    remind: boolean;
  }) => Promise<void>;
  toggleGymReminder: (planId: string) => Promise<void>;
  addMedicalRecord: (input: {
    category: 'biomarker' | 'history';
    title: string;
    details: string;
    status: MedicalStatus;
    icon?: string;
    badgeLabel?: string;
  }) => Promise<void>;
  updateMedicalRecord: (
    recordId: string,
    input: { title?: string; details: string; status: MedicalStatus; badgeLabel?: string }
  ) => Promise<void>;
  deleteMedicalRecord: (recordId: string) => Promise<void>;
  addReflection: (input: {
    mood: MoodType;
    energy: number;
    note: string;
  }) => Promise<void>;
  updateReflection: (
    reflectionId: string,
    input: { dateLabel: string; mood: MoodType; energy: number; note: string }
  ) => Promise<void>;
  deleteReflection: (reflectionId: string) => Promise<void>;
  addCvItem: (input: {
    itemType: 'experience' | 'skill' | 'pipeline';
    title: string;
    details: string;
  }) => Promise<void>;
  updateCvItem: (
    itemId: string,
    input: { title: string; details: string; status: string }
  ) => Promise<void>;
  deleteCvItem: (itemId: string) => Promise<void>;
  toggleCvExperienceStatus: (itemId: string) => Promise<void>;
  updateProfileIdentity: (input: { displayName: string; roleTitle: string }) => Promise<void>;
  updateDietSettings: (input: {
    calories: number;
    calorieTarget: number;
    protein: number;
    carbs: number;
    fats: number;
    proteinTarget?: number;
    carbsTarget?: number;
    fatsTarget?: number;
    dietPlanLabel?: string;
    waterLiters: number;
  }) => Promise<void>;
  updateFitnessMetrics: (input: {
    activeBurnBase: number;
    activeMinutesBase: number;
  }) => Promise<void>;
  updateWorkoutEntry: (
    workoutId: string,
    input: {
      name: string;
      details: string;
      calories: number;
      minutes: number;
      status: WorkoutStatus;
    }
  ) => Promise<void>;
  deleteWorkoutEntry: (workoutId: string) => Promise<void>;
  updateGymPlan: (
    planId: string,
    input: {
      day: string;
      focus: string;
      time: string;
      duration: string;
      remind: boolean;
      isToday: boolean;
    }
  ) => Promise<void>;
  deleteGymPlan: (planId: string) => Promise<void>;
  updateCareerProfile: (input: {
    displayName: string;
    roleTitle: string;
    cvVersion: string;
    cvReadiness: number;
    experienceYears: string;
    caseStudiesLabel: string;
  }) => Promise<void>;
  addTargetGoal: (input: {
    title: string;
    module: TargetModule;
    progress: number;
    targetLabel: string;
  }) => Promise<void>;
  updateTargetProgress: (targetId: string, progress: number) => Promise<void>;
  updateTargetGoal: (
    targetId: string,
    input: { title?: string; targetLabel: string; progress?: number }
  ) => Promise<void>;
  deleteTargetGoal: (targetId: string) => Promise<void>;
  clearAllUserData: () => Promise<void>;
}

const LazuContext = createContext<LazuContextValue | null>(null);

export function LazuProvider({ children }: { children: React.ReactNode }) {
  const initialLocal = useMemo(() => readLocalSnapshot(), []);

  const [activeModule, setActiveModuleState] = useState<ModuleId>(() => {
    const raw = window.location.hash.replace('#', '');
    if (raw === 'target') return 'settings';
    if (raw === 'work') return 'history';
    const hash = raw as ModuleId;
    const valid: ModuleId[] = ['overview', 'fit', 'eat', 'med', 'mind', 'history', 'settings'];
    return valid.includes(hash) ? hash : 'overview';
  });

  const [isMobilePreview, setIsMobilePreview] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lazuverse_dark') === '1';
    } catch {
      return false;
    }
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey());
  const rolloverInFlightRef = useRef<string | null>(null);

  const [hub, setHub] = useState<HubState>(initialLocal.hub);
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>(initialLocal.workouts);
  const [gymPlans, setGymPlans] = useState<GymPlan[]>(initialLocal.gymPlans);
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecord[]>(
    initialLocal.medicalRecords
  );
  const [reflections, setReflections] = useState<ReflectionEntry[]>(initialLocal.reflections);
  const [cvItems, setCvItems] = useState<CvItem[]>(initialLocal.cvItems);
  const [targets, setTargets] = useState<TargetGoal[]>(initialLocal.targets);
  const [activityHistory, setActivityHistory] = useState<ActivityHistoryEntry[]>(
    initialLocal.activityHistory
  );
  const [lazufinExpense, setLazufinExpense] = useState<LazufinExpenseSnapshot>(() =>
    getDefaultLazufinSnapshot()
  );
  const [lazufinSyncNonce, setLazufinSyncNonce] = useState(0);
  const [refreshingLazufin, setRefreshingLazufin] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(true);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  if (asyncError) {
    throw asyncError;
  }

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const setActiveModule = useCallback((module: ModuleId) => {
    setActiveModuleState(module);
    window.location.hash = module;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const raw = window.location.hash.replace('#', '');
      if (raw === 'target') {
        setActiveModuleState('settings');
        return;
      }
      if (raw === 'work') {
        setActiveModuleState('history');
        return;
      }
      const hash = raw as ModuleId;
      const valid: ModuleId[] = ['overview', 'fit', 'eat', 'med', 'mind', 'history', 'settings'];
      if (valid.includes(hash)) {
        setActiveModuleState(hash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const syncDate = () => {
      const next = getLocalDateKey();
      setTodayDateKey((prev) => (prev === next ? prev : next));
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') syncDate();
    };
    const timer = window.setInterval(syncDate, 30_000);
    window.addEventListener('focus', syncDate);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncDate);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('lazuverse_dark', darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const toggleMobilePreview = useCallback(() => {
    setIsMobilePreview((prev) => !prev);
  }, []);

  const markNotificationsRead = useCallback(() => {
    setUnreadNotifications(false);
  }, []);

  // Persist local snapshot whenever signed out
  useEffect(() => {
    if (!user) {
      writeLocalSnapshot({
        hub,
        workouts,
        gymPlans,
        medicalRecords,
        reflections,
        cvItems,
        targets,
        activityHistory,
      });
    }
  }, [user, hub, workouts, gymPlans, medicalRecords, reflections, cvItems, targets, activityHistory]);

  useEffect(() => {
    void testConnection();
  }, []);

  // Initialize empty clean workspace or run one-time cleanup of legacy dummy seed data
  const ensureUserSeeded = useCallback(async (uid: string) => {
    const hubRef = doc(db, 'users', uid, 'hub', 'default');
    const purgeKey = `lazuverse_dummy_purged_v2_${uid}`;
    try {
      const snap = await getDoc(hubRef);
      const { ownerId: _ignore, ...hubRest } = DEFAULT_HUB_STATE;

      if (!snap.exists()) {
        await setDoc(hubRef, {
          ...hubRest,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        try {
          localStorage.setItem(purgeKey, '1');
        } catch {
          // ignore
        }
        return;
      }

      let alreadyPurged = false;
      try {
        alreadyPurged = localStorage.getItem(purgeKey) === '1';
      } catch {
        alreadyPurged = false;
      }

      if (!alreadyPurged) {
        const d = snap.data();
        if (d.displayName === 'Raka Pratama' && d.roleTitle === 'Senior Product Designer') {
          await deleteDoc(hubRef);
          await setDoc(hubRef, {
            ...hubRest,
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const subCollections: Array<{
          name: keyof typeof LEGACY_DUMMY_IDS;
          ids: readonly string[];
        }> = [
          { name: 'workouts', ids: LEGACY_DUMMY_IDS.workouts },
          { name: 'gymPlans', ids: LEGACY_DUMMY_IDS.gymPlans },
          { name: 'medicalRecords', ids: LEGACY_DUMMY_IDS.medicalRecords },
          { name: 'reflections', ids: LEGACY_DUMMY_IDS.reflections },
          { name: 'cvItems', ids: LEGACY_DUMMY_IDS.cvItems },
          { name: 'targets', ids: LEGACY_DUMMY_IDS.targets },
        ];

        const batch = writeBatch(db);
        let deleteCount = 0;

        await Promise.all(
          subCollections.map(async ({ name, ids }) => {
            const legacySet = new Set(ids);
            const colSnap = await getDocs(
              query(collection(db, 'users', uid, name), where('ownerId', '==', uid), limit(50))
            );
            colSnap.docs.forEach((docSnap) => {
              if (legacySet.has(docSnap.id)) {
                batch.delete(docSnap.ref);
                deleteCount += 1;
              }
            });
          })
        );

        if (deleteCount > 0) {
          await batch.commit();
        }

        try {
          localStorage.setItem(purgeKey, '1');
        } catch {
          // ignore
        }
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/hub/default`);
      } catch (caught) {
        setAsyncError(caught as Error);
      }
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLazufinExpense(getDefaultLazufinSnapshot(undefined, 'local'));
      return;
    }
    return subscribeToLazufinExpense(user.uid, (snapshot) => {
      setLazufinExpense(snapshot);
    });
  }, [authReady, lazufinSyncNonce, user]);

  useEffect(() => {
    let unsubs: Array<() => void> = [];
    let authRunId = 0;
    const clearListeners = () => {
      unsubs.forEach((fn) => fn());
      unsubs = [];
    };

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      authRunId += 1;
      const runId = authRunId;
      clearListeners();
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        const local = readLocalSnapshot();
        setHub(local.hub);
        setWorkouts(local.workouts);
        setGymPlans(local.gymPlans);
        setMedicalRecords(local.medicalRecords);
        setReflections(local.reflections);
        setCvItems(local.cvItems);
        setTargets(local.targets);
        setActivityHistory(local.activityHistory);
        return;
      }

      setSyncingCloud(true);
      await ensureUserSeeded(nextUser.uid);
      if (runId !== authRunId) return;

      const uid = nextUser.uid;
      const hubPath = `users/${uid}/hub/default`;

      const unsubHub = onSnapshot(
        doc(db, 'users', uid, 'hub', 'default'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const updatedAtDate =
              d.updatedAt && typeof d.updatedAt.toDate === 'function'
                ? getLocalDateKey(d.updatedAt.toDate())
                : undefined;
            const resolvedHydrationDate =
              typeof d.hydrationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.hydrationDate)
                ? d.hydrationDate
                : readStoredHydrationDate(uid) || updatedAtDate || getLocalDateKey();
            writeStoredHydrationDate(resolvedHydrationDate, uid);

            setHub({
              ownerId: String(d.ownerId || uid),
              displayName: String(d.displayName || DEFAULT_HUB_STATE.displayName),
              roleTitle: String(d.roleTitle || DEFAULT_HUB_STATE.roleTitle),
              cvVersion: String(d.cvVersion || DEFAULT_HUB_STATE.cvVersion),
              cvReadiness: Number(d.cvReadiness ?? DEFAULT_HUB_STATE.cvReadiness),
              experienceYears: String(d.experienceYears || DEFAULT_HUB_STATE.experienceYears),
              caseStudiesLabel: String(d.caseStudiesLabel || DEFAULT_HUB_STATE.caseStudiesLabel),
              calories: Number(d.calories ?? DEFAULT_HUB_STATE.calories),
              calorieTarget: Number(d.calorieTarget ?? DEFAULT_HUB_STATE.calorieTarget),
              protein: Number(d.protein ?? DEFAULT_HUB_STATE.protein),
              carbs: Number(d.carbs ?? DEFAULT_HUB_STATE.carbs),
              fats: Number(d.fats ?? DEFAULT_HUB_STATE.fats),
              proteinTarget: Number(d.proteinTarget ?? DEFAULT_HUB_STATE.proteinTarget),
              carbsTarget: Number(d.carbsTarget ?? DEFAULT_HUB_STATE.carbsTarget),
              fatsTarget: Number(d.fatsTarget ?? DEFAULT_HUB_STATE.fatsTarget),
              dietPlanLabel: String(d.dietPlanLabel || DEFAULT_HUB_STATE.dietPlanLabel),
              waterLiters: Number(d.waterLiters ?? DEFAULT_HUB_STATE.waterLiters),
              hydrationDate: resolvedHydrationDate,
              bp: String(d.bp || DEFAULT_HUB_STATE.bp),
              hr: String(d.hr || DEFAULT_HUB_STATE.hr),
              spo2: String(d.spo2 || DEFAULT_HUB_STATE.spo2),
              bmi: String(d.bmi || DEFAULT_HUB_STATE.bmi),
              glucose: String(d.glucose || DEFAULT_HUB_STATE.glucose),
              hba1c: String(d.hba1c || DEFAULT_HUB_STATE.hba1c),
              chol: String(d.chol || DEFAULT_HUB_STATE.chol),
              activeMood: normalizeMood(d.activeMood || DEFAULT_HUB_STATE.activeMood),
              energyLevel: Number(d.energyLevel ?? DEFAULT_HUB_STATE.energyLevel),
              activeBurnBase: Number(d.activeBurnBase ?? DEFAULT_HUB_STATE.activeBurnBase),
              activeMinutesBase: Number(
                d.activeMinutesBase ?? DEFAULT_HUB_STATE.activeMinutesBase
              ),
            });
          }
          setSyncingCloud(false);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, hubPath);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubWorkouts = onSnapshot(
        query(
          collection(db, 'users', uid, 'workouts'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setWorkouts(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                name: String(d.name),
                details: String(d.details),
                calories: Number(d.calories),
                minutes: Number(d.minutes),
                status: d.status as WorkoutEntry['status'],
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/workouts`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubGymPlans = onSnapshot(
        query(
          collection(db, 'users', uid, 'gymPlans'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'asc'),
          limit(50)
        ),
        (snap) => {
          setGymPlans(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                day: String(d.day),
                focus: String(d.focus),
                time: String(d.time),
                duration: String(d.duration),
                remind: Boolean(d.remind),
                isToday: Boolean(d.isToday),
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/gymPlans`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubMedical = onSnapshot(
        query(
          collection(db, 'users', uid, 'medicalRecords'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setMedicalRecords(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                category: d.category as MedicalRecord['category'],
                title: String(d.title),
                details: String(d.details),
                status: d.status as MedicalStatus,
                icon: String(d.icon),
                badgeLabel: String(d.badgeLabel),
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/medicalRecords`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubReflections = onSnapshot(
        query(
          collection(db, 'users', uid, 'reflections'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setReflections(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                dateLabel: String(d.dateLabel),
                ...(typeof d.createdAtMs === 'number' ? { createdAtMs: Number(d.createdAtMs) } : {}),
                mood: normalizeMood(d.mood),
                energy: Number(d.energy),
                note: String(d.note),
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/reflections`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubCv = onSnapshot(
        query(
          collection(db, 'users', uid, 'cvItems'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setCvItems(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                itemType: d.itemType as CvItem['itemType'],
                title: String(d.title),
                details: String(d.details || ''),
                status: String(d.status),
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/cvItems`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubTargets = onSnapshot(
        query(
          collection(db, 'users', uid, 'targets'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'asc'),
          limit(50)
        ),
        (snap) => {
          setTargets(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                title: String(d.title),
                module: d.module as TargetModule,
                progress: Number(d.progress),
                targetLabel: String(d.targetLabel),
                status: d.status as TargetStatus,
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/targets`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubHistory = onSnapshot(
        query(
          collection(db, 'users', uid, 'activityHistory'),
          where('ownerId', '==', uid),
          orderBy('timestampMs', 'desc'),
          limit(200)
        ),
        (snap) => {
          setActivityHistory(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                module: d.module as ActivityModule,
                action: String(d.action),
                title: String(d.title),
                details: String(d.details || ''),
                dateKey: String(d.dateKey),
                timeLabel: String(d.timeLabel),
                timestampMs: Number(d.timestampMs),
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/activityHistory`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      unsubs = [
        unsubHub,
        unsubWorkouts,
        unsubGymPlans,
        unsubMedical,
        unsubReflections,
        unsubCv,
        unsubTargets,
        unsubHistory,
      ];
    });

    return () => {
      authRunId += 1;
      clearListeners();
      unsubAuth();
    };
  }, [ensureUserSeeded]);

  useEffect(() => {
    if (!user || !authReady || syncingCloud) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void authFetch('/api/workspace', {
        method: 'PUT',
        body: JSON.stringify({
          hub,
          workouts,
          gymPlans,
          medicalRecords,
          reflections,
          cvItems,
          targets,
          activityHistory,
        }),
      }).catch(() => {
        // Silently ignore transient network issues during background SQL sync
      });
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activityHistory,
    authReady,
    cvItems,
    gymPlans,
    hub,
    medicalRecords,
    reflections,
    syncingCloud,
    targets,
    user,
    workouts,
  ]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google · Auto-sync LAZUFin active');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled';
      showToast(msg);
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    showToast('Signed out · Switched to local storage');
  }, [showToast]);

  const refreshLazufinSync = useCallback(async () => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setRefreshingLazufin(true);
    try {
      const fresh = await fetchLazufinExpenseFromServer(user.uid);
      setLazufinExpense(fresh);
      if (fresh.syncStatus !== 'synced') {
        setLazufinSyncNonce((n) => n + 1);
      }
      if (fresh.syncStatus === 'synced') {
        const formatted =
          fresh.currency === 'USD'
            ? `$${Math.round(fresh.totalExpense / 15500).toLocaleString('en-US')}`
            : formatIdr(fresh.totalExpense);
        showToast(`LAZUFin tersinkron (${fresh.shortPeriod}): ${formatted}`);
      } else if (fresh.syncStatus === 'not_linked') {
        showToast('Akun Google ini belum terhubung ke dompet LAZUFin');
      } else {
        showToast('Gagal mengambil data terbaru dari LAZUFin');
      }
    } finally {
      setRefreshingLazufin(false);
    }
  }, [showToast, signInWithGoogle, user]);

  const connectLazufinHousehold = useCallback(
    async (inviteInput: string) => {
      if (!user) {
        return { ok: false, error: 'Silakan login dengan Google terlebih dahulu.' };
      }
      const res = await joinLazufinHouseholdByCode(user, inviteInput);
      if (res.ok) {
        setLazufinSyncNonce((n) => n + 1);
        showToast('Terhubung ke dompet LAZUFin secara real-time');
      }
      return res;
    },
    [showToast, user]
  );

  const recordActivity = useCallback(
    async (input: {
      module: ActivityModule;
      action: string;
      title: string;
      details: string;
      dateKey?: string;
      timestampMs?: number;
      customId?: string;
    }) => {
      const nowMs = input.timestampMs ?? Date.now();
      const dt = new Date(nowMs);
      const dateKey = input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
        ? input.dateKey
        : getLocalDateKey(dt);
      const timeLabel = formatAutoTimestamp(dt);
      const rawId = input.customId || `act-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;
      const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      const action = input.action.trim().slice(0, 60) || 'Input';
      const title = input.title.trim().slice(0, 140) || action;
      const details = input.details.trim().slice(0, 320);

      const entry: ActivityHistoryEntry = {
        id,
        ownerId: user?.uid || 'local-user',
        module: input.module,
        action,
        title,
        details,
        dateKey,
        timeLabel,
        timestampMs: nowMs,
      };

      setActivityHistory((prev) => {
        if (prev.some((item) => item.id === id)) return prev;
        return [entry, ...prev].sort((a, b) => b.timestampMs - a.timestampMs);
      });

      if (user) {
        const path = `users/${user.uid}/activityHistory/${id}`;
        const ref = doc(db, 'users', user.uid, 'activityHistory', id);
        try {
          if (input.customId) {
            const existingSnap = await getDoc(ref);
            if (existingSnap.exists()) return;
          }
          await setDoc(ref, {
            ownerId: user.uid,
            module: input.module,
            action,
            title,
            details,
            dateKey,
            timeLabel,
            timestampMs: nowMs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
    },
    [user]
  );

  const deleteActivityEntry = useCallback(
    async (entryId: string) => {
      setActivityHistory((prev) => prev.filter((item) => item.id !== entryId));
      if (user) {
        const path = `users/${user.uid}/activityHistory/${entryId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'activityHistory', entryId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('Riwayat aktivitas dihapus');
    },
    [showToast, user]
  );

  const clearActivityHistory = useCallback(async () => {
    setActivityHistory([]);
    if (user) {
      const uid = user.uid;
      try {
        const snap = await getDocs(
          query(collection(db, 'users', uid, 'activityHistory'), where('ownerId', '==', uid), limit(200))
        );
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/activityHistory`);
      }
    }
    showToast('Semua riwayat aktivitas dibersihkan');
  }, [showToast, user]);

  // Automatic daily hydration rollover when the calendar date changes
  useEffect(() => {
    if (!authReady || syncingCloud) return;
    const prevDate = hub.hydrationDate || todayDateKey;
    if (prevDate === todayDateKey) return;

    const lockKey = `${user?.uid || 'local'}:${prevDate}->${todayDateKey}`;
    if (rolloverInFlightRef.current === lockKey) return;
    rolloverInFlightRef.current = lockKey;

    const prevWater = Math.max(0, Math.round(hub.waterLiters * 100) / 100);
    const rolloverId = `act-hyd-rollover-${prevDate}`;

    const runRollover = async () => {
      writeStoredHydrationDate(todayDateKey, user?.uid);
      setHub((prev) => ({
        ...prev,
        waterLiters: 0,
        hydrationDate: todayDateKey,
      }));

      if (prevWater > 0) {
        const glasses = Math.round(prevWater / 0.25);
        await recordActivity({
          module: 'LAZUEat',
          action: 'Hydration Harian',
          title: `Total Minum Harian (${prevDate}): ${prevWater}L`,
          details: `${glasses} gelas (${prevWater}L) tercatat pada ${prevDate} dan direset ke 0L saat pergantian hari (${todayDateKey}).`,
          dateKey: prevDate,
          customId: rolloverId,
        });
      }

      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            waterLiters: 0,
            hydrationDate: todayDateKey,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
    };

    void runRollover().finally(() => {
      if (rolloverInFlightRef.current === lockKey) {
        rolloverInFlightRef.current = null;
      }
    });
  }, [authReady, hub.hydrationDate, hub.waterLiters, recordActivity, syncingCloud, todayDateKey, user]);

  const updateDiet = useCallback(
    async (calories: number, protein: number, carbs: number, fats: number) => {
      const clampedCal = Math.max(0, Math.min(10000, Math.round(calories)));
      const clampedP = Math.max(0, Math.min(1000, Math.round(protein)));
      const clampedC = Math.max(0, Math.min(2000, Math.round(carbs)));
      const clampedF = Math.max(0, Math.min(1000, Math.round(fats)));
      const currentDayKey = getLocalDateKey();
      writeStoredHydrationDate(currentDayKey, user?.uid);
      setHub((prev) => ({
        ...prev,
        calories: clampedCal,
        protein: clampedP,
        carbs: clampedC,
        fats: clampedF,
        hydrationDate: prev.hydrationDate || currentDayKey,
      }));
      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            calories: clampedCal,
            protein: clampedP,
            carbs: clampedC,
            fats: clampedF,
            waterLiters: hub.waterLiters,
            hydrationDate: hub.hydrationDate || currentDayKey,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUEat',
        action: 'Nutrition Input',
        title: `Kalori ${clampedCal.toLocaleString('id-ID')} kcal`,
        details: `Protein ${clampedP}g · Carbs ${clampedC}g · Fats ${clampedF}g`,
      });
      showToast('Nutrition totals updated');
    },
    [hub.hydrationDate, hub.waterLiters, recordActivity, showToast, user]
  );

  const addWaterGlass = useCallback(async () => {
    const currentDayKey = getLocalDateKey();
    const isNewDay = Boolean(hub.hydrationDate && hub.hydrationDate !== currentDayKey);
    const baseWater = isNewDay ? 0 : hub.waterLiters;
    const nextWater = Math.min(20, Math.round((baseWater + 0.25) * 100) / 100);
    writeStoredHydrationDate(currentDayKey, user?.uid);
    setHub((prev) => ({
      ...prev,
      waterLiters: nextWater,
      hydrationDate: currentDayKey,
    }));
    if (user) {
      const path = `users/${user.uid}/hub/default`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
          calories: hub.calories,
          protein: hub.protein,
          carbs: hub.carbs,
          fats: hub.fats,
          waterLiters: nextWater,
          hydrationDate: currentDayKey,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
    await recordActivity({
      module: 'LAZUEat',
      action: 'Hydration',
      title: `Minum Air +250ml (${nextWater}L)`,
      details: `Total minum hari ini: ${nextWater}L (${Math.round(nextWater / 0.25)} gelas)`,
      dateKey: currentDayKey,
    });
    showToast(`Hydration updated to ${nextWater.toFixed(2).replace(/\.00$/, '')}L`);
  }, [
    hub.calories,
    hub.carbs,
    hub.fats,
    hub.hydrationDate,
    hub.protein,
    hub.waterLiters,
    recordActivity,
    showToast,
    user,
  ]);

  const updateVitals = useCallback(
    async (vitals: {
      bp: string;
      hr: string;
      spo2: string;
      bmi: string;
      glucose: string;
      hba1c: string;
      chol: string;
    }) => {
      const next = {
        bp: vitals.bp.trim().slice(0, 24) || hub.bp,
        hr: vitals.hr.trim().slice(0, 24) || hub.hr,
        spo2: vitals.spo2.trim().slice(0, 16) || hub.spo2,
        bmi: vitals.bmi.trim().slice(0, 16) || hub.bmi,
        glucose: vitals.glucose.trim().slice(0, 24) || hub.glucose,
        hba1c: vitals.hba1c.trim().slice(0, 16) || hub.hba1c,
        chol: vitals.chol.trim().slice(0, 24) || hub.chol,
      };
      setHub((prev) => ({ ...prev, ...next }));
      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            ...next,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUMed',
        action: 'Clinical Vitals',
        title: 'Update Vitals & Lab Panel',
        details: `BP ${next.bp} · HR ${next.hr} · SpO2 ${next.spo2} · BMI ${next.bmi} · Glucose ${next.glucose}`,
      });
      showToast('Clinical vitals & metabolic markers saved');
    },
    [
      hub.bmi,
      hub.bp,
      hub.chol,
      hub.glucose,
      hub.hba1c,
      hub.hr,
      hub.spo2,
      recordActivity,
      showToast,
      user,
    ]
  );

  const updateMoodAndEnergy = useCallback(
    async (activeMood: MoodType, energyLevel: number) => {
      const clampedEnergy = Math.max(1, Math.min(10, Math.round(energyLevel)));
      setHub((prev) => ({ ...prev, activeMood, energyLevel: clampedEnergy }));
      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            activeMood,
            energyLevel: clampedEnergy,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUMind',
        action: 'Mood & Energy',
        title: `Mood: ${activeMood}`,
        details: `Energy level ${clampedEnergy}/10`,
      });
      showToast(`Mood set to ${activeMood} (${clampedEnergy}/10)`);
    },
    [recordActivity, showToast, user]
  );

  const logWorkout = useCallback(
    async (input: { name: string; details: string; calories: number; minutes: number }) => {
      const name = input.name.trim().slice(0, 100);
      const details = input.details.trim().slice(0, 140);
      const calories = Math.max(0, Math.min(5000, Math.round(input.calories)));
      const minutes = Math.max(1, Math.min(600, Math.round(input.minutes)));
      if (!name || !details) return;

      const nextBurn = Math.min(50000, hub.activeBurnBase + calories);
      const nextMinutes = Math.min(10000, hub.activeMinutesBase + minutes);
      const id = `w-${Date.now()}`;
      const newEntry: WorkoutEntry = {
        id,
        ownerId: user?.uid || 'local-user',
        name,
        details,
        calories,
        minutes,
        status: 'Completed',
      };

      setWorkouts((prev) => [newEntry, ...prev]);
      setHub((prev) => ({
        ...prev,
        activeBurnBase: nextBurn,
        activeMinutesBase: nextMinutes,
      }));

      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid, 'workouts', id), {
            ownerId: user.uid,
            name,
            details,
            calories,
            minutes,
            status: 'Completed',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            activeBurnBase: nextBurn,
            activeMinutesBase: nextMinutes,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/workouts/${id}`);
        }
      }
      await recordActivity({
        module: 'LAZUFit',
        action: 'Log Workout',
        title: name,
        details: `${details} · ${minutes} min · ${calories} kcal`,
      });
      showToast(`Logged ${name} (+${calories} kcal)`);
    },
    [hub.activeBurnBase, hub.activeMinutesBase, recordActivity, showToast, user]
  );

  const toggleWorkoutStatus = useCallback(
    async (workoutId: string) => {
      const target = workouts.find((w) => w.id === workoutId);
      if (!target) return;
      const nextStatus: WorkoutEntry['status'] =
        target.status === 'Completed' ? 'Pending' : 'Completed';

      setWorkouts((prev) =>
        prev.map((w) => (w.id === workoutId ? { ...w, status: nextStatus } : w))
      );

      if (user) {
        const path = `users/${user.uid}/workouts/${workoutId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'workouts', workoutId), {
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUFit',
        action: 'Status Workout',
        title: target.name,
        details: `Status diubah ke ${nextStatus} (${target.details})`,
      });
    },
    [recordActivity, user, workouts]
  );

  const addGymPlan = useCallback(
    async (input: {
      day: string;
      focus: string;
      time: string;
      duration?: string;
      remind: boolean;
    }) => {
      const day = input.day.trim().slice(0, 40);
      const focus = input.focus.trim().slice(0, 100);
      const time = input.time.trim().slice(0, 16) || '18:30';
      const duration = (input.duration || '45 min').slice(0, 24);
      if (!day || !focus) return;

      const todayShort = new Date().toLocaleDateString('en-US', { weekday: 'short' });
      const isToday = day.startsWith(todayShort);
      const id = `gp-${Date.now()}`;
      const newPlan: GymPlan = {
        id,
        ownerId: user?.uid || 'local-user',
        day,
        focus,
        time,
        duration,
        remind: input.remind,
        isToday,
      };

      setGymPlans((prev) => [...prev, newPlan]);

      if (user) {
        const path = `users/${user.uid}/gymPlans/${id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'gymPlans', id), {
            ownerId: user.uid,
            day,
            focus,
            time,
            duration,
            remind: input.remind,
            isToday,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUFit',
        action: 'Gym Plan',
        title: focus,
        details: `${day} · ${time} (${duration})`,
      });
      showToast(`Added gym plan: ${focus}`);
    },
    [recordActivity, showToast, user]
  );

  const toggleGymReminder = useCallback(
    async (planId: string) => {
      const target = gymPlans.find((p) => p.id === planId);
      if (!target) return;
      const nextRemind = !target.remind;

      setGymPlans((prev) =>
        prev.map((p) => (p.id === planId ? { ...p, remind: nextRemind } : p))
      );

      if (user) {
        const path = `users/${user.uid}/gymPlans/${planId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'gymPlans', planId), {
            remind: nextRemind,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
    },
    [gymPlans, user]
  );

  const addMedicalRecord = useCallback(
    async (input: {
      category: 'biomarker' | 'history';
      title: string;
      details: string;
      status: MedicalStatus;
      icon?: string;
      badgeLabel?: string;
    }) => {
      const title = input.title.trim().slice(0, 120);
      const details = input.details.trim().slice(0, 160);
      if (!title || !details) return;

      const icon =
        (input.icon || (input.category === 'biomarker' ? 'science' : 'clinical_notes'))
          .trim()
          .slice(0, 40) || 'science';
      const badgeLabel = (input.badgeLabel || input.status).trim().slice(0, 32) || input.status;
      const id = `mr-${Date.now()}`;
      const record: MedicalRecord = {
        id,
        ownerId: user?.uid || 'local-user',
        category: input.category,
        title,
        details,
        status: input.status,
        icon,
        badgeLabel,
      };

      setMedicalRecords((prev) => [record, ...prev]);

      if (user) {
        const path = `users/${user.uid}/medicalRecords/${id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'medicalRecords', id), {
            ownerId: user.uid,
            category: input.category,
            title,
            details,
            status: input.status,
            icon,
            badgeLabel,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUMed',
        action: input.category === 'biomarker' ? 'MCU Biomarker' : 'Medical Record',
        title,
        details: `${details} · Status: ${input.status}`,
      });
      showToast(`Saved medical record: ${title}`);
    },
    [recordActivity, showToast, user]
  );

  const updateMedicalRecord = useCallback(
    async (
      recordId: string,
      input: { title?: string; details: string; status: MedicalStatus; badgeLabel?: string }
    ) => {
      const existingRec = medicalRecords.find((rec) => rec.id === recordId);
      const title = (input.title !== undefined ? input.title : existingRec?.title || '')
        .trim()
        .slice(0, 120);
      const details = input.details.trim().slice(0, 160);
      const badgeLabel = (input.badgeLabel || input.status).trim().slice(0, 32);
      if (!details || !title) return;

      setMedicalRecords((prev) =>
        prev.map((rec) =>
          rec.id === recordId
            ? { ...rec, title, details, status: input.status, badgeLabel }
            : rec
        )
      );

      if (user) {
        const path = `users/${user.uid}/medicalRecords/${recordId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'medicalRecords', recordId), {
            title,
            details,
            status: input.status,
            badgeLabel,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUMed',
        action: 'Update Medical',
        title,
        details: `${details} · Status: ${input.status}`,
      });
      showToast(`Updated medical record: ${title}`);
    },
    [medicalRecords, recordActivity, showToast, user]
  );

  const deleteMedicalRecord = useCallback(
    async (recordId: string) => {
      setMedicalRecords((prev) => prev.filter((rec) => rec.id !== recordId));
      if (user) {
        const path = `users/${user.uid}/medicalRecords/${recordId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'medicalRecords', recordId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('Medical record deleted');
    },
    [showToast, user]
  );

  const addReflection = useCallback(
    async (input: { mood: MoodType; energy: number; note: string }) => {
      const energy = Math.max(1, Math.min(10, Math.round(input.energy)));
      const trimmed = input.note.trim().slice(0, 500);
      const note = trimmed || `Checked in feeling ${input.mood} (Energy ${energy}/10)`;

      const now = new Date();
      const createdAtMs = now.getTime();
      const dateLabel = formatAutoTimestamp(now);
      const id = `ref-${createdAtMs}`;
      const entry: ReflectionEntry = {
        id,
        ownerId: user?.uid || 'local-user',
        dateLabel,
        createdAtMs,
        mood: input.mood,
        energy,
        note,
      };

      setReflections((prev) => [entry, ...prev]);
      setHub((prev) => ({ ...prev, activeMood: input.mood, energyLevel: energy }));

      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid, 'reflections', id), {
            ownerId: user.uid,
            dateLabel,
            createdAtMs,
            mood: input.mood,
            energy,
            note,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            activeMood: input.mood,
            energyLevel: energy,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/reflections/${id}`);
        }
      }
      await recordActivity({
        module: 'LAZUMind',
        action: 'Reflection Check-in',
        title: `${input.mood} (Energy ${energy}/10)`,
        details: note,
        timestampMs: createdAtMs,
      });
      showToast(`Logged ${input.mood} · ${dateLabel}`);
    },
    [recordActivity, showToast, user]
  );

  const addCvItem = useCallback(
    async (input: {
      itemType: 'experience' | 'skill' | 'pipeline';
      title: string;
      details: string;
    }) => {
      const title = input.title.trim().slice(0, 140);
      const details =
        input.itemType === 'experience'
          ? (input.details.trim() || `${new Date().getFullYear()} · Added to CV ${hub.cvVersion}`).slice(0, 200)
          : input.details.trim().slice(0, 200);
      if (!title) return;

      const status =
        input.itemType === 'skill'
          ? 'Core'
          : input.itemType === 'pipeline'
            ? 'Applied'
            : 'Updated';

      const id = `cv-${Date.now()}`;
      const item: CvItem = {
        id,
        ownerId: user?.uid || 'local-user',
        itemType: input.itemType,
        title,
        details,
        status,
      };

      setCvItems((prev) => [item, ...prev]);

      const nextReadiness = Math.min(100, hub.cvReadiness + 2);
      setHub((prev) => ({ ...prev, cvReadiness: nextReadiness }));

      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid, 'cvItems', id), {
            ownerId: user.uid,
            itemType: input.itemType,
            title,
            details,
            status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            cvReadiness: nextReadiness,
            cvVersion: hub.cvVersion,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/cvItems/${id}`);
        }
      }
      showToast(`Added to CV: ${title}`);
    },
    [hub.cvReadiness, hub.cvVersion, showToast, user]
  );

  const toggleCvExperienceStatus = useCallback(
    async (itemId: string) => {
      const target = cvItems.find((i) => i.id === itemId && i.itemType === 'experience');
      if (!target) return;
      const nextStatus = target.status === 'Needs Review' ? 'Updated' : 'Needs Review';
      const nextReadiness =
        nextStatus === 'Updated'
          ? Math.min(100, hub.cvReadiness + 4)
          : Math.max(0, hub.cvReadiness - 4);

      setCvItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, status: nextStatus } : i))
      );
      setHub((prev) => ({ ...prev, cvReadiness: nextReadiness }));

      if (user) {
        try {
          await updateDoc(doc(db, 'users', user.uid, 'cvItems', itemId), {
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            cvReadiness: nextReadiness,
            cvVersion: hub.cvVersion,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/cvItems/${itemId}`);
        }
      }
      showToast(`Marked "${target.title.split('·')[0].trim()}" as ${nextStatus}`);
    },
    [cvItems, hub.cvReadiness, hub.cvVersion, showToast, user]
  );

  const addTargetGoal = useCallback(
    async (input: {
      title: string;
      module: TargetModule;
      progress: number;
      targetLabel: string;
    }) => {
      const title = input.title.trim().slice(0, 120);
      const targetLabel = input.targetLabel.trim().slice(0, 60);
      const progress = Math.max(0, Math.min(100, Math.round(input.progress)));
      if (!title || !targetLabel) return;

      const status: TargetStatus =
        progress >= 100 ? 'Achieved' : progress >= 70 ? 'On Track' : 'Needs Focus';
      const id = `tgt-${Date.now()}`;
      const goal: TargetGoal = {
        id,
        ownerId: user?.uid || 'local-user',
        title,
        module: input.module,
        progress,
        targetLabel,
        status,
      };

      setTargets((prev) => [...prev, goal]);

      if (user) {
        const path = `users/${user.uid}/targets/${id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'targets', id), {
            ownerId: user.uid,
            title,
            module: input.module,
            progress,
            targetLabel,
            status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
      showToast(
        input.module === 'LAZUFit' && targetLabel.includes('|')
          ? `Jenis olahraga ditambahkan: ${title}`
          : `Target added: ${title}`
      );
    },
    [showToast, user]
  );

  const updateTargetProgress = useCallback(
    async (targetId: string, progress: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(progress)));
      const status: TargetStatus =
        clamped >= 100 ? 'Achieved' : clamped >= 70 ? 'On Track' : 'Needs Focus';

      setTargets((prev) =>
        prev.map((t) => (t.id === targetId ? { ...t, progress: clamped, status } : t))
      );

      if (user) {
        const path = `users/${user.uid}/targets/${targetId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'targets', targetId), {
            progress: clamped,
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
    },
    [user]
  );

  const updateTargetGoal = useCallback(
    async (
      targetId: string,
      input: { title?: string; targetLabel: string; progress?: number }
    ) => {
      const existing = targets.find((t) => t.id === targetId);
      if (!existing) return;

      const nextTitle = (input.title ?? existing.title).trim().slice(0, 120) || existing.title;
      const nextTargetLabel = input.targetLabel.trim().slice(0, 60);
      if (!nextTargetLabel) return;

      const nextProgress =
        input.progress !== undefined
          ? Math.max(0, Math.min(100, Math.round(input.progress)))
          : existing.progress;
      const nextStatus: TargetStatus =
        nextProgress >= 100 ? 'Achieved' : nextProgress >= 70 ? 'On Track' : 'Needs Focus';

      if (nextTitle !== existing.title) {
        const newId = `tgt-${Date.now()}`;
        const replacement: TargetGoal = {
          id: newId,
          ownerId: user?.uid || existing.ownerId,
          title: nextTitle,
          module: existing.module,
          progress: nextProgress,
          targetLabel: nextTargetLabel,
          status: nextStatus,
        };
        setTargets((prev) => prev.map((t) => (t.id === targetId ? replacement : t)));

        if (user) {
          const newPath = `users/${user.uid}/targets/${newId}`;
          const oldPath = `users/${user.uid}/targets/${targetId}`;
          try {
            await setDoc(doc(db, 'users', user.uid, 'targets', newId), {
              ownerId: user.uid,
              title: nextTitle,
              module: existing.module,
              progress: nextProgress,
              targetLabel: nextTargetLabel,
              status: nextStatus,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await deleteDoc(doc(db, 'users', user.uid, 'targets', targetId));
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `${newPath} (${oldPath})`);
          }
        }
      } else {
        setTargets((prev) =>
          prev.map((t) =>
            t.id === targetId
              ? { ...t, targetLabel: nextTargetLabel, progress: nextProgress, status: nextStatus }
              : t
          )
        );

        if (user) {
          const path = `users/${user.uid}/targets/${targetId}`;
          try {
            await updateDoc(doc(db, 'users', user.uid, 'targets', targetId), {
              progress: nextProgress,
              targetLabel: nextTargetLabel,
              status: nextStatus,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, path);
          }
        }
      }

      showToast(`Pengaturan disimpan: ${nextTitle}`);
    },
    [showToast, targets, user]
  );

  const deleteTargetGoal = useCallback(
    async (targetId: string) => {
      setTargets((prev) => prev.filter((t) => t.id !== targetId));
      if (user) {
        const path = `users/${user.uid}/targets/${targetId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'targets', targetId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('Jenis olahraga dihapus');
    },
    [showToast, user]
  );

  const updateReflection = useCallback(
    async (
      reflectionId: string,
      input: { dateLabel: string; mood: MoodType; energy: number; note: string }
    ) => {
      const dateLabel = input.dateLabel.trim().slice(0, 48) || formatAutoTimestamp(new Date());
      const note = input.note.trim().slice(0, 500);
      const energy = Math.max(1, Math.min(10, Math.round(input.energy)));
      if (!note) return;

      setReflections((prev) =>
        prev.map((rf) =>
          rf.id === reflectionId ? { ...rf, dateLabel, mood: input.mood, energy, note } : rf
        )
      );

      if (user) {
        const path = `users/${user.uid}/reflections/${reflectionId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'reflections', reflectionId), {
            dateLabel,
            mood: input.mood,
            energy,
            note,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUMind',
        action: 'Update Reflection',
        title: `${input.mood} (Energy ${energy}/10)`,
        details: note,
      });
      showToast('Reflection updated');
    },
    [recordActivity, showToast, user]
  );

  const deleteReflection = useCallback(
    async (reflectionId: string) => {
      setReflections((prev) => prev.filter((rf) => rf.id !== reflectionId));
      if (user) {
        const path = `users/${user.uid}/reflections/${reflectionId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'reflections', reflectionId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('Reflection deleted');
    },
    [showToast, user]
  );

  const updateCvItem = useCallback(
    async (itemId: string, input: { title: string; details: string; status: string }) => {
      const title = input.title.trim().slice(0, 140);
      const details = input.details.trim().slice(0, 200);
      const status = input.status.trim().slice(0, 40) || 'Updated';
      if (!title) return;

      setCvItems((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, title, details, status } : item
        )
      );

      if (user) {
        const path = `users/${user.uid}/cvItems/${itemId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'cvItems', itemId), {
            title,
            details,
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      showToast(`Updated CV item: ${title}`);
    },
    [showToast, user]
  );

  const deleteCvItem = useCallback(
    async (itemId: string) => {
      setCvItems((prev) => prev.filter((item) => item.id !== itemId));
      if (user) {
        const path = `users/${user.uid}/cvItems/${itemId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'cvItems', itemId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('CV item deleted');
    },
    [showToast, user]
  );

  const updateProfileIdentity = useCallback(
    async (input: { displayName: string; roleTitle: string }) => {
      const displayName = input.displayName.trim().slice(0, 80) || hub.displayName;
      const roleTitle = input.roleTitle.trim().slice(0, 100) || hub.roleTitle;
      setHub((prev) => ({ ...prev, displayName, roleTitle }));

      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            displayName,
            roleTitle,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      showToast('Profile identity saved');
    },
    [hub.displayName, hub.roleTitle, showToast, user]
  );

  const updateDietSettings = useCallback(
    async (input: {
      calories: number;
      calorieTarget: number;
      protein: number;
      carbs: number;
      fats: number;
      proteinTarget?: number;
      carbsTarget?: number;
      fatsTarget?: number;
      dietPlanLabel?: string;
      waterLiters: number;
    }) => {
      const calories = Math.max(0, Math.min(10000, Math.round(input.calories)));
      const calorieTarget = Math.max(500, Math.min(10000, Math.round(input.calorieTarget)));
      const protein = Math.max(0, Math.min(1000, Math.round(input.protein)));
      const carbs = Math.max(0, Math.min(2000, Math.round(input.carbs)));
      const fats = Math.max(0, Math.min(1000, Math.round(input.fats)));
      const proteinTarget = Math.max(
        1,
        Math.min(1000, Math.round(input.proteinTarget ?? hub.proteinTarget))
      );
      const carbsTarget = Math.max(
        1,
        Math.min(2000, Math.round(input.carbsTarget ?? hub.carbsTarget))
      );
      const fatsTarget = Math.max(
        1,
        Math.min(1000, Math.round(input.fatsTarget ?? hub.fatsTarget))
      );
      const dietPlanLabel =
        (input.dietPlanLabel ?? hub.dietPlanLabel).trim().slice(0, 40) ||
        DEFAULT_HUB_STATE.dietPlanLabel;
      const waterLiters = Math.max(0, Math.min(20, Math.round(input.waterLiters * 100) / 100));
      const currentDayKey = getLocalDateKey();
      writeStoredHydrationDate(currentDayKey, user?.uid);

      setHub((prev) => ({
        ...prev,
        calories,
        calorieTarget,
        protein,
        carbs,
        fats,
        proteinTarget,
        carbsTarget,
        fatsTarget,
        dietPlanLabel,
        waterLiters,
        hydrationDate: currentDayKey,
      }));

      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            calories,
            calorieTarget,
            protein,
            carbs,
            fats,
            proteinTarget,
            carbsTarget,
            fatsTarget,
            dietPlanLabel,
            waterLiters,
            hydrationDate: currentDayKey,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUEat',
        action: 'Nutrition & Hydration',
        title: `Kalori ${calories.toLocaleString('id-ID')} kcal · Minum ${waterLiters}L`,
        details: `P ${protein}g · C ${carbs}g · F ${fats}g · Target ${calorieTarget} kcal (${dietPlanLabel})`,
        dateKey: currentDayKey,
      });
      showToast('LAZUEat targets & values saved');
    },
    [hub.carbsTarget, hub.dietPlanLabel, hub.fatsTarget, hub.proteinTarget, recordActivity, showToast, user]
  );

  const updateFitnessMetrics = useCallback(
    async (input: { activeBurnBase: number; activeMinutesBase: number }) => {
      const activeBurnBase = Math.max(0, Math.min(50000, Math.round(input.activeBurnBase)));
      const activeMinutesBase = Math.max(0, Math.min(10000, Math.round(input.activeMinutesBase)));
      setHub((prev) => ({ ...prev, activeBurnBase, activeMinutesBase }));

      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            activeBurnBase,
            activeMinutesBase,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUFit',
        action: 'Fitness Metrics',
        title: 'Update Active Burn & Minutes',
        details: `Active burn ${activeBurnBase} kcal · Active minutes ${activeMinutesBase} min`,
      });
      showToast('LAZUFit metrics saved');
    },
    [recordActivity, showToast, user]
  );

  const updateWorkoutEntry = useCallback(
    async (
      workoutId: string,
      input: {
        name: string;
        details: string;
        calories: number;
        minutes: number;
        status: WorkoutStatus;
      }
    ) => {
      const name = input.name.trim().slice(0, 100);
      const details = input.details.trim().slice(0, 140);
      const calories = Math.max(0, Math.min(5000, Math.round(input.calories)));
      const minutes = Math.max(1, Math.min(600, Math.round(input.minutes)));
      if (!name || !details) return;

      setWorkouts((prev) =>
        prev.map((w) =>
          w.id === workoutId
            ? { ...w, name, details, calories, minutes, status: input.status }
            : w
        )
      );

      if (user) {
        const path = `users/${user.uid}/workouts/${workoutId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'workouts', workoutId), {
            name,
            details,
            calories,
            minutes,
            status: input.status,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      await recordActivity({
        module: 'LAZUFit',
        action: 'Update Workout',
        title: name,
        details: `${details} · ${minutes} min · ${calories} kcal · ${input.status}`,
      });
      showToast(`Updated workout: ${name}`);
    },
    [recordActivity, showToast, user]
  );

  const deleteWorkoutEntry = useCallback(
    async (workoutId: string) => {
      setWorkouts((prev) => prev.filter((w) => w.id !== workoutId));
      if (user) {
        const path = `users/${user.uid}/workouts/${workoutId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'workouts', workoutId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('Workout removed');
    },
    [showToast, user]
  );

  const updateGymPlan = useCallback(
    async (
      planId: string,
      input: {
        day: string;
        focus: string;
        time: string;
        duration: string;
        remind: boolean;
        isToday: boolean;
      }
    ) => {
      const day = input.day.trim().slice(0, 40);
      const focus = input.focus.trim().slice(0, 100);
      const time = input.time.trim().slice(0, 16) || '18:30';
      const duration = input.duration.trim().slice(0, 24) || '45 min';
      if (!day || !focus) return;

      setGymPlans((prev) =>
        prev.map((p) =>
          p.id === planId
            ? { ...p, day, focus, time, duration, remind: input.remind, isToday: input.isToday }
            : p
        )
      );

      if (user) {
        const path = `users/${user.uid}/gymPlans/${planId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'gymPlans', planId), {
            day,
            focus,
            time,
            duration,
            remind: input.remind,
            isToday: input.isToday,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      showToast(`Updated gym plan: ${focus}`);
    },
    [showToast, user]
  );

  const deleteGymPlan = useCallback(
    async (planId: string) => {
      setGymPlans((prev) => prev.filter((p) => p.id !== planId));
      if (user) {
        const path = `users/${user.uid}/gymPlans/${planId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'gymPlans', planId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      showToast('Gym plan deleted');
    },
    [showToast, user]
  );

  const updateCareerProfile = useCallback(
    async (input: {
      displayName: string;
      roleTitle: string;
      cvVersion: string;
      cvReadiness: number;
      experienceYears: string;
      caseStudiesLabel: string;
    }) => {
      const displayName = input.displayName.trim().slice(0, 80) || hub.displayName;
      const roleTitle = input.roleTitle.trim().slice(0, 100) || hub.roleTitle;
      const cvVersion = input.cvVersion.trim().slice(0, 20) || hub.cvVersion;
      const cvReadiness = Math.max(0, Math.min(100, Math.round(input.cvReadiness)));
      const experienceYears = input.experienceYears.trim().slice(0, 20) || hub.experienceYears;
      const caseStudiesLabel = input.caseStudiesLabel.trim().slice(0, 20) || hub.caseStudiesLabel;

      setHub((prev) => ({
        ...prev,
        displayName,
        roleTitle,
        cvVersion,
        cvReadiness,
        experienceYears,
        caseStudiesLabel,
      }));

      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            displayName,
            roleTitle,
            cvVersion,
            cvReadiness,
            experienceYears,
            caseStudiesLabel,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
      showToast('LAZUWork CV profile saved');
    },
    [
      hub.caseStudiesLabel,
      hub.cvVersion,
      hub.displayName,
      hub.experienceYears,
      hub.roleTitle,
      showToast,
      user,
    ]
  );

  const clearAllUserData = useCallback(async () => {
    const freshToday = getLocalDateKey();
    const freshHub: HubState = { ...DEFAULT_HUB_STATE, hydrationDate: freshToday };
    setHub(freshHub);
    setWorkouts([]);
    setGymPlans([]);
    setMedicalRecords([]);
    setReflections([]);
    setCvItems([]);
    setTargets([]);
    setActivityHistory([]);
    writeStoredHydrationDate(freshToday, user?.uid);

    try {
      localStorage.removeItem(LEGACY_LOCAL_STATE_KEY);
      localStorage.removeItem(LOCAL_STATE_KEY);
      localStorage.removeItem(GYM_REMINDERS_KEY);
    } catch {
      // ignore
    }

    if (user) {
      const uid = user.uid;
      const hubRef = doc(db, 'users', uid, 'hub', 'default');
      const { ownerId: _ignore, ...hubRest } = freshHub;
      const collectionNames = [
        'workouts',
        'gymPlans',
        'medicalRecords',
        'reflections',
        'cvItems',
        'targets',
        'activityHistory',
      ] as const;

      try {
        const batch = writeBatch(db);
        let deleteCount = 0;

        await Promise.all(
          collectionNames.map(async (name) => {
            const snap = await getDocs(
              query(collection(db, 'users', uid, name), where('ownerId', '==', uid), limit(200))
            );
            snap.docs.forEach((docSnap) => {
              batch.delete(docSnap.ref);
              deleteCount += 1;
            });
          })
        );

        if (deleteCount > 0) {
          await batch.commit();
        }

        const existingHub = await getDoc(hubRef);
        if (existingHub.exists()) {
          await deleteDoc(hubRef);
        }
        await setDoc(hubRef, {
          ...hubRest,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/hub/default`);
      }
    }

    showToast('Semua data berhasil dikosongkan');
  }, [showToast, user]);

  const value = useMemo<LazuContextValue>(
    () => ({
      activeModule,
      setActiveModule,
      isMobilePreview,
      toggleMobilePreview,
      darkMode,
      toggleDarkMode,
      user,
      authReady,
      syncingCloud,
      signInWithGoogle,
      signOutUser,
      hub,
      workouts,
      gymPlans,
      medicalRecords,
      reflections,
      cvItems,
      targets,
      activityHistory,
      deleteActivityEntry,
      clearActivityHistory,
      lazufinExpense,
      refreshingLazufin,
      refreshLazufinSync,
      connectLazufinHousehold,
      toast,
      showToast,
      unreadNotifications,
      markNotificationsRead,
      updateDiet,
      addWaterGlass,
      updateVitals,
      updateMoodAndEnergy,
      logWorkout,
      toggleWorkoutStatus,
      addGymPlan,
      toggleGymReminder,
      addMedicalRecord,
      updateMedicalRecord,
      deleteMedicalRecord,
      addReflection,
      updateReflection,
      deleteReflection,
      addCvItem,
      updateCvItem,
      deleteCvItem,
      toggleCvExperienceStatus,
      updateProfileIdentity,
      updateDietSettings,
      updateFitnessMetrics,
      updateWorkoutEntry,
      deleteWorkoutEntry,
      updateGymPlan,
      deleteGymPlan,
      updateCareerProfile,
      addTargetGoal,
      updateTargetProgress,
      updateTargetGoal,
      deleteTargetGoal,
      clearAllUserData,
    }),
    [
      activeModule,
      setActiveModule,
      isMobilePreview,
      toggleMobilePreview,
      darkMode,
      toggleDarkMode,
      user,
      authReady,
      syncingCloud,
      signInWithGoogle,
      signOutUser,
      hub,
      workouts,
      gymPlans,
      medicalRecords,
      reflections,
      cvItems,
      targets,
      activityHistory,
      deleteActivityEntry,
      clearActivityHistory,
      lazufinExpense,
      refreshingLazufin,
      refreshLazufinSync,
      connectLazufinHousehold,
      toast,
      showToast,
      unreadNotifications,
      markNotificationsRead,
      updateDiet,
      addWaterGlass,
      updateVitals,
      updateMoodAndEnergy,
      logWorkout,
      toggleWorkoutStatus,
      addGymPlan,
      toggleGymReminder,
      addMedicalRecord,
      updateMedicalRecord,
      deleteMedicalRecord,
      addReflection,
      updateReflection,
      deleteReflection,
      addCvItem,
      updateCvItem,
      deleteCvItem,
      toggleCvExperienceStatus,
      updateProfileIdentity,
      updateDietSettings,
      updateFitnessMetrics,
      updateWorkoutEntry,
      deleteWorkoutEntry,
      updateGymPlan,
      deleteGymPlan,
      updateCareerProfile,
      addTargetGoal,
      updateTargetProgress,
      updateTargetGoal,
      deleteTargetGoal,
      clearAllUserData,
    ]
  );

  return <LazuContext.Provider value={value}>{children}</LazuContext.Provider>;
}

export function useLazu(): LazuContextValue {
  const ctx = useContext(LazuContext);
  if (!ctx) throw new Error('useLazu must be used within LazuProvider');
  return ctx;
}
