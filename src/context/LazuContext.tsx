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
  deleteField,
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
  formatShortDateFromKey,
  getLocalDateKey,
  normalizeMood,
  parseLocalDateKey,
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
  BiologicalSex,
  CvItem,
  DietLogEntry,
  FoodLogEntry,
  GymPlan,
  HubState,
  MedicalCategory,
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

function getNutritionStorageKey(uid?: string | null): string {
  return uid ? `lazuverse_nutrition_date_${uid}` : 'lazuverse_nutrition_date_local';
}

function readStoredNutritionDate(uid?: string | null): string | undefined {
  try {
    const val = localStorage.getItem(getNutritionStorageKey(uid));
    return val && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : undefined;
  } catch {
    return undefined;
  }
}

function writeStoredNutritionDate(dateKey: string, uid?: string | null): void {
  try {
    localStorage.setItem(getNutritionStorageKey(uid), dateKey);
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
  dietLogs: DietLogEntry[];
  foodLogs: FoodLogEntry[];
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
    dietLogs: [],
    foodLogs: [],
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
    const storedNutritionDate =
      typeof parsed.hub?.nutritionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.hub.nutritionDate)
        ? parsed.hub.nutritionDate
        : readStoredNutritionDate(null) ?? getLocalDateKey();
    return {
      hub: {
        ...DEFAULT_HUB_STATE,
        ...(parsed.hub || {}),
        hydrationDate: storedDate,
        nutritionDate: storedNutritionDate,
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
      dietLogs: Array.isArray(parsed.dietLogs) ? parsed.dietLogs : [],
      foodLogs: Array.isArray(parsed.foodLogs) ? parsed.foodLogs : [],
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
  todayDateKey: string;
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
  dietLogs: DietLogEntry[];
  foodLogs: FoodLogEntry[];
  addFoodLogs: (input: {
    dateKey: string;
    mode: 'add' | 'replace';
    items: Array<{
      name: string;
      portion: string;
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
      confidence: 'tinggi' | 'sedang' | 'perkiraan';
      sourceNote: string;
    }>;
  }) => Promise<void>;
  saveAiFoodEstimate: (input: {
    dateKey: string;
    mode: 'add' | 'replace';
    items: Array<{
      name: string;
      portion: string;
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
      confidence: 'tinggi' | 'sedang' | 'perkiraan';
      sourceNote: string;
    }>;
    waterToAdd: number;
    fallbackBase?: {
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
      waterLiters: number;
    };
  }) => Promise<void>;
  updateFoodLog: (
    entryId: string,
    patch: {
      dateKey: string;
      name: string;
      portion: string;
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
      sourceNote: string;
    }
  ) => Promise<void>;
  syncDayTotalsFromFoodLogs: (dateKey: string) => Promise<void>;
  deleteFoodLog: (entryId: string) => Promise<void>;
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
  updateDiet: (
    calories: number,
    protein: number,
    carbs: number,
    fats: number,
    targetDateKey?: string
  ) => Promise<void>;
  updateDietDayEntry: (input: {
    dateKey: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    waterLiters: number;
    previousDateKey?: string;
    previousWaterLiters?: number;
    activityAction?: string;
    activityTitle?: string;
    activityDetails?: string;
    toastMessage?: string;
  }) => Promise<void>;
  addWaterGlass: (targetDateKey?: string) => Promise<void>;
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
    workoutDate?: string;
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
  updatePhysicalProfile: (input: {
    age?: number;
    gender?: BiologicalSex;
    heightCm?: number;
  }) => Promise<void>;
  addMedicalRecord: (input: {
    category: MedicalCategory;
    title: string;
    details: string;
    status: MedicalStatus;
    icon?: string;
    badgeLabel?: string;
    recordDate?: string;
    resultValue?: number;
    standardValue?: number;
    unit?: string;
    weightKg?: number;
    waistCm?: number;
    bloodPressure?: string;
    complaint?: string;
    diagnosis?: string;
  }) => Promise<void>;
  updateMedicalRecord: (
    recordId: string,
    input: {
      title?: string;
      details: string;
      status: MedicalStatus;
      badgeLabel?: string;
      recordDate?: string;
      resultValue?: number;
      standardValue?: number;
      unit?: string;
      weightKg?: number | null;
      waistCm?: number | null;
      bloodPressure?: string | null;
      complaint?: string;
      diagnosis?: string;
    }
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
      workoutDate?: string;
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
      const saved = localStorage.getItem('lazuverse_glass_theme');
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey());
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const rolloverInFlightRef = useRef<string | null>(null);
  const hasExplicitNutritionDateRef = useRef(false);
  const hasExplicitHydrationDateRef = useRef(false);

  const [hub, setHub] = useState<HubState>(initialLocal.hub);
  const hubRef = useRef<HubState>(initialLocal.hub);
  hubRef.current = hub;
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
  const [dietLogs, setDietLogs] = useState<DietLogEntry[]>(initialLocal.dietLogs);
  const dietLogsRef = useRef<DietLogEntry[]>(initialLocal.dietLogs);
  dietLogsRef.current = dietLogs;
  const [foodLogs, setFoodLogs] = useState<FoodLogEntry[]>(initialLocal.foodLogs);
  const foodLogsRef = useRef<FoodLogEntry[]>(initialLocal.foodLogs);
  foodLogsRef.current = foodLogs;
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
      localStorage.setItem('lazuverse_glass_theme', darkMode ? 'dark' : 'light');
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
        dietLogs,
        foodLogs,
      });
    }
  }, [user, hub, workouts, gymPlans, medicalRecords, reflections, cvItems, targets, activityHistory, dietLogs, foodLogs]);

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
        hasExplicitNutritionDateRef.current = Boolean(
          local.hub.nutritionDate && /^\d{4}-\d{2}-\d{2}$/.test(local.hub.nutritionDate)
        );
        hasExplicitHydrationDateRef.current = Boolean(
          local.hub.hydrationDate && /^\d{4}-\d{2}-\d{2}$/.test(local.hub.hydrationDate)
        );
        setHistoryLoaded(true);
        setHub(local.hub);
        setWorkouts(local.workouts);
        setGymPlans(local.gymPlans);
        setMedicalRecords(local.medicalRecords);
        setReflections(local.reflections);
        setCvItems(local.cvItems);
        setTargets(local.targets);
        setActivityHistory(local.activityHistory);
        setDietLogs(local.dietLogs);
        setFoodLogs(local.foodLogs);
        return;
      }

      setHistoryLoaded(false);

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
            const hasExplicitHydrationDate =
              typeof d.hydrationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.hydrationDate);
            hasExplicitHydrationDateRef.current = hasExplicitHydrationDate;
            const resolvedHydrationDate = hasExplicitHydrationDate
              ? String(d.hydrationDate)
              : readStoredHydrationDate(uid) || getLocalDateKey();
            if (hasExplicitHydrationDate) {
              writeStoredHydrationDate(resolvedHydrationDate, uid);
            }

            const hasExplicitNutritionDate =
              typeof d.nutritionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.nutritionDate);
            hasExplicitNutritionDateRef.current = hasExplicitNutritionDate;
            const resolvedNutritionDate = hasExplicitNutritionDate
              ? String(d.nutritionDate)
              : readStoredNutritionDate(uid) || getLocalDateKey();
            if (hasExplicitNutritionDate) {
              writeStoredNutritionDate(resolvedNutritionDate, uid);
            }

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
              nutritionDate: resolvedNutritionDate,
              bp: String(d.bp || DEFAULT_HUB_STATE.bp),
              hr: String(d.hr || DEFAULT_HUB_STATE.hr),
              spo2: String(d.spo2 || DEFAULT_HUB_STATE.spo2),
              bmi: String(d.bmi || DEFAULT_HUB_STATE.bmi),
              glucose: String(d.glucose || DEFAULT_HUB_STATE.glucose),
              hba1c: String(d.hba1c || DEFAULT_HUB_STATE.hba1c),
              chol: String(d.chol || DEFAULT_HUB_STATE.chol),
              ...(typeof d.age === 'number' ? { age: d.age } : {}),
              ...(d.gender === 'Laki-laki' || d.gender === 'Perempuan'
                ? { gender: d.gender as BiologicalSex }
                : {}),
              ...(typeof d.heightCm === 'number' ? { heightCm: d.heightCm } : {}),
              ...(typeof d.weightKg === 'number' ? { weightKg: d.weightKg } : {}),
              ...(typeof d.waistCm === 'number' ? { waistCm: d.waistCm } : {}),
              ...(typeof d.routineDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.routineDate)
                ? { routineDate: d.routineDate }
                : {}),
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
          limit(200)
        ),
        (snap) => {
          setWorkouts(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              let resolvedDate: string | undefined;
              if (
                typeof d.workoutDate === 'string' &&
                /^\d{4}-\d{2}-\d{2}$/.test(d.workoutDate)
              ) {
                resolvedDate = d.workoutDate;
              } else if (
                d.createdAt &&
                typeof (d.createdAt as { toDate?: () => Date }).toDate === 'function'
              ) {
                resolvedDate = getLocalDateKey((d.createdAt as { toDate: () => Date }).toDate());
              } else {
                const idMatch = /^w-(\d{10,})$/.exec(docSnap.id);
                if (idMatch) {
                  resolvedDate = getLocalDateKey(new Date(Number(idMatch[1])));
                }
              }
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                name: String(d.name),
                details: String(d.details),
                calories: Number(d.calories),
                minutes: Number(d.minutes),
                status: d.status as WorkoutEntry['status'],
                ...(resolvedDate ? { workoutDate: resolvedDate } : {}),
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
                ...(typeof d.recordDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.recordDate)
                  ? { recordDate: d.recordDate }
                  : {}),
                ...(typeof d.resultValue === 'number' ? { resultValue: d.resultValue } : {}),
                ...(typeof d.standardValue === 'number' ? { standardValue: d.standardValue } : {}),
                ...(typeof d.unit === 'string' ? { unit: d.unit } : {}),
                ...(typeof d.weightKg === 'number' ? { weightKg: d.weightKg } : {}),
                ...(typeof d.waistCm === 'number' ? { waistCm: d.waistCm } : {}),
                ...(typeof d.bloodPressure === 'string' ? { bloodPressure: d.bloodPressure } : {}),
                ...(typeof d.complaint === 'string' ? { complaint: d.complaint } : {}),
                ...(typeof d.diagnosis === 'string' ? { diagnosis: d.diagnosis } : {}),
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
          setHistoryLoaded(true);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/activityHistory`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubDietLogs = onSnapshot(
        query(
          collection(db, 'users', uid, 'dietLogs'),
          where('ownerId', '==', uid),
          orderBy('dateKey', 'desc'),
          limit(400)
        ),
        (snap) => {
          setDietLogs(
            snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                dateKey: String(d.dateKey || docSnap.id),
                calories: Math.max(0, Math.round(Number(d.calories ?? 0))),
                protein: Math.max(0, Math.round(Number(d.protein ?? 0))),
                carbs: Math.max(0, Math.round(Number(d.carbs ?? 0))),
                fats: Math.max(0, Math.round(Number(d.fats ?? 0))),
                waterLiters: Math.max(0, Math.round(Number(d.waterLiters ?? 0) * 100) / 100),
              };
            })
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/dietLogs`);
          } catch (caught) {
            setAsyncError(caught as Error);
          }
        }
      );

      const unsubFoodLogs = onSnapshot(
        query(collection(db, 'users', uid, 'foodLogs'), where('ownerId', '==', uid), limit(500)),
        (snap) => {
          const parsed = snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              const confRaw = String(d.confidence ?? '').toLowerCase();
              const confidence: 'tinggi' | 'sedang' | 'perkiraan' =
                confRaw === 'tinggi' || confRaw === 'sedang' || confRaw === 'perkiraan'
                  ? confRaw
                  : 'perkiraan';
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId),
                dateKey: String(d.dateKey || ''),
                name: String(d.name || 'Makanan'),
                portion: String(d.portion || '1 porsi'),
                calories: Math.max(0, Math.round(Number(d.calories ?? 0))),
                protein: Math.max(0, Math.round(Number(d.protein ?? 0))),
                carbs: Math.max(0, Math.round(Number(d.carbs ?? 0))),
                fats: Math.max(0, Math.round(Number(d.fats ?? 0))),
                confidence,
                sourceNote: String(d.sourceNote ?? ''),
                loggedAtMs: Number(d.loggedAtMs ?? 0) || Date.now(),
              } satisfies FoodLogEntry;
            })
            .sort((a, b) => b.loggedAtMs - a.loggedAtMs);
          setFoodLogs(parsed);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/foodLogs`);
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
        unsubDietLogs,
        unsubFoodLogs,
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
          dietLogs,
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
    dietLogs,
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

  const upsertDietLog = useCallback(
    async (
      rawDateKey: string,
      patch: Partial<Pick<DietLogEntry, 'calories' | 'protein' | 'carbs' | 'fats' | 'waterLiters'>>
    ): Promise<DietLogEntry> => {
      const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey) ? rawDateKey : getLocalDateKey();
      const localExisting = dietLogsRef.current.find((d) => d.dateKey === dateKey);

      const nextEntry: DietLogEntry = {
        id: dateKey,
        ownerId: user?.uid || 'local-user',
        dateKey,
        calories: Math.max(
          0,
          Math.min(10000, Math.round(patch.calories ?? localExisting?.calories ?? 0))
        ),
        protein: Math.max(
          0,
          Math.min(1000, Math.round(patch.protein ?? localExisting?.protein ?? 0))
        ),
        carbs: Math.max(
          0,
          Math.min(2000, Math.round(patch.carbs ?? localExisting?.carbs ?? 0))
        ),
        fats: Math.max(0, Math.min(1000, Math.round(patch.fats ?? localExisting?.fats ?? 0))),
        waterLiters: Math.max(
          0,
          Math.min(20, Math.round((patch.waterLiters ?? localExisting?.waterLiters ?? 0) * 100) / 100)
        ),
      };

      setDietLogs((prev) => {
        const filtered = prev.filter((item) => item.dateKey !== dateKey);
        return [nextEntry, ...filtered].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      });

      if (user) {
        const path = `users/${user.uid}/dietLogs/${dateKey}`;
        const ref = doc(db, 'users', user.uid, 'dietLogs', dateKey);
        try {
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) {
            const d = existingSnap.data();
            const merged = {
              calories:
                patch.calories !== undefined
                  ? nextEntry.calories
                  : Math.max(0, Math.min(10000, Math.round(Number(d.calories ?? 0)))),
              protein:
                patch.protein !== undefined
                  ? nextEntry.protein
                  : Math.max(0, Math.min(1000, Math.round(Number(d.protein ?? 0)))),
              carbs:
                patch.carbs !== undefined
                  ? nextEntry.carbs
                  : Math.max(0, Math.min(2000, Math.round(Number(d.carbs ?? 0)))),
              fats:
                patch.fats !== undefined
                  ? nextEntry.fats
                  : Math.max(0, Math.min(1000, Math.round(Number(d.fats ?? 0)))),
              waterLiters:
                patch.waterLiters !== undefined
                  ? nextEntry.waterLiters
                  : Math.max(0, Math.min(20, Math.round(Number(d.waterLiters ?? 0) * 100) / 100)),
              updatedAt: serverTimestamp(),
            };
            await updateDoc(ref, merged);
            return {
              ...nextEntry,
              calories: merged.calories,
              protein: merged.protein,
              carbs: merged.carbs,
              fats: merged.fats,
              waterLiters: merged.waterLiters,
            };
          }
          await setDoc(ref, {
            ownerId: user.uid,
            dateKey,
            calories: nextEntry.calories,
            protein: nextEntry.protein,
            carbs: nextEntry.carbs,
            fats: nextEntry.fats,
            waterLiters: nextEntry.waterLiters,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, path);
        }
      }

      return nextEntry;
    },
    [user]
  );

  // Automatic daily hydration & nutrition (calories + macros) rollover when the calendar date changes
  useEffect(() => {
    if (!authReady || syncingCloud || !historyLoaded) return;

    const hasNutritionValues =
      hub.calories > 0 || hub.protein > 0 || hub.carbs > 0 || hub.fats > 0;
    const hasHydrationValue = hub.waterLiters > 0;

    let prevHydrationDate = hub.hydrationDate || todayDateKey;
    if (!hasExplicitHydrationDateRef.current && hasHydrationValue) {
      const latestHydEntry = activityHistory.find(
        (entry) =>
          entry.module === 'LAZUEat' &&
          (entry.action.toLowerCase().includes('hydration') ||
            entry.title.toLowerCase().includes('minum')) &&
          /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)
      );
      if (latestHydEntry) {
        prevHydrationDate = latestHydEntry.dateKey;
      }
    }

    let prevNutritionDate = hub.nutritionDate || todayDateKey;
    if (!hasExplicitNutritionDateRef.current && hasNutritionValues) {
      const latestNutEntry = activityHistory.find(
        (entry) =>
          entry.module === 'LAZUEat' &&
          (entry.action.toLowerCase().includes('nutrition') ||
            entry.title.toLowerCase().includes('kalori')) &&
          /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)
      );
      if (latestNutEntry) {
        prevNutritionDate = latestNutEntry.dateKey;
      }
    }

    const shouldRollHydration = prevHydrationDate !== todayDateKey;
    const shouldRollNutrition = prevNutritionDate !== todayDateKey;
    if (!shouldRollHydration && !shouldRollNutrition) return;

    const lockKey = `${user?.uid || 'local'}:h=${prevHydrationDate}:n=${prevNutritionDate}->${todayDateKey}`;
    if (rolloverInFlightRef.current === lockKey) return;
    rolloverInFlightRef.current = lockKey;

    const prevWater = Math.max(0, Math.round(hub.waterLiters * 100) / 100);
    const prevCalories = Math.max(0, Math.round(hub.calories));
    const prevProtein = Math.max(0, Math.round(hub.protein));
    const prevCarbs = Math.max(0, Math.round(hub.carbs));
    const prevFats = Math.max(0, Math.round(hub.fats));

    const getEndOfDayMs = (dateKey: string): number => {
      const dt = parseLocalDateKey(dateKey);
      if (!dt) return Date.now();
      dt.setHours(23, 59, 59, 0);
      return dt.getTime();
    };

    const runRollover = async () => {
      // 1. Archive yesterday's data into dietLogs FIRST so zero values are ever lost before resetting hub
      if (shouldRollHydration && prevWater > 0) {
        await upsertDietLog(prevHydrationDate, { waterLiters: prevWater });
        const glasses = Math.round(prevWater / 0.25);
        await recordActivity({
          module: 'LAZUEat',
          action: 'Hydration Harian',
          title: `Total Minum Harian (${prevHydrationDate}): ${prevWater}L`,
          details: `${glasses} gelas (${prevWater}L) tercatat pada ${prevHydrationDate} dan direset ke 0L saat pergantian hari (${todayDateKey}).`,
          dateKey: prevHydrationDate,
          timestampMs: getEndOfDayMs(prevHydrationDate),
          customId: `act-hyd-rollover-${prevHydrationDate}`,
        });
      }

      if (shouldRollNutrition && hasNutritionValues) {
        await upsertDietLog(prevNutritionDate, {
          calories: prevCalories,
          protein: prevProtein,
          carbs: prevCarbs,
          fats: prevFats,
        });
        await recordActivity({
          module: 'LAZUEat',
          action: 'Nutrition Harian',
          title: `Total Kalori Harian (${prevNutritionDate}): ${prevCalories.toLocaleString('id-ID')} kcal`,
          details: `Protein ${prevProtein}g · Carbs ${prevCarbs}g · Fats ${prevFats}g tercatat pada ${prevNutritionDate} dan direset ke 0 saat pergantian hari (${todayDateKey}).`,
          dateKey: prevNutritionDate,
          timestampMs: getEndOfDayMs(prevNutritionDate),
          customId: `act-nut-rollover-${prevNutritionDate}`,
        });
      }

      // 2. Only after archiving completes, reset live hub summary to 0 for todayDateKey
      const firestorePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };

      if (shouldRollHydration) {
        hasExplicitHydrationDateRef.current = true;
        writeStoredHydrationDate(todayDateKey, user?.uid);
        firestorePatch.waterLiters = 0;
        firestorePatch.hydrationDate = todayDateKey;
      }

      if (shouldRollNutrition) {
        hasExplicitNutritionDateRef.current = true;
        writeStoredNutritionDate(todayDateKey, user?.uid);
        firestorePatch.calories = 0;
        firestorePatch.protein = 0;
        firestorePatch.carbs = 0;
        firestorePatch.fats = 0;
        firestorePatch.nutritionDate = todayDateKey;
      }

      setHub((prev) => ({
        ...prev,
        ...(shouldRollHydration
          ? { waterLiters: 0, hydrationDate: todayDateKey }
          : {}),
        ...(shouldRollNutrition
          ? {
              calories: 0,
              protein: 0,
              carbs: 0,
              fats: 0,
              nutritionDate: todayDateKey,
            }
          : {}),
      }));

      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), firestorePatch);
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
  }, [
    activityHistory,
    authReady,
    historyLoaded,
    hub.calories,
    hub.carbs,
    hub.fats,
    hub.hydrationDate,
    hub.nutritionDate,
    hub.protein,
    hub.waterLiters,
    recordActivity,
    syncingCloud,
    todayDateKey,
    upsertDietLog,
    user,
  ]);

  const updateDiet = useCallback(
    async (
      calories: number,
      protein: number,
      carbs: number,
      fats: number,
      targetDateKey?: string
    ) => {
      const clampedCal = Math.max(0, Math.min(10000, Math.round(calories)));
      const clampedP = Math.max(0, Math.min(1000, Math.round(protein)));
      const clampedC = Math.max(0, Math.min(2000, Math.round(carbs)));
      const clampedF = Math.max(0, Math.min(1000, Math.round(fats)));
      const currentDayKey = getLocalDateKey();
      const effectiveDateKey =
        targetDateKey && /^\d{4}-\d{2}-\d{2}$/.test(targetDateKey)
          ? targetDateKey
          : currentDayKey;
      const isToday = effectiveDateKey === currentDayKey;

      await upsertDietLog(effectiveDateKey, {
        calories: clampedCal,
        protein: clampedP,
        carbs: clampedC,
        fats: clampedF,
      });

      if (isToday) {
        hasExplicitNutritionDateRef.current = true;
        writeStoredNutritionDate(currentDayKey, user?.uid);
        setHub((prev) => ({
          ...prev,
          calories: clampedCal,
          protein: clampedP,
          carbs: clampedC,
          fats: clampedF,
          nutritionDate: currentDayKey,
        }));
        if (user) {
          const path = `users/${user.uid}/hub/default`;
          try {
            await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
              calories: clampedCal,
              protein: clampedP,
              carbs: clampedC,
              fats: clampedF,
              nutritionDate: currentDayKey,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, path);
          }
        }
      }

      const customTimestampMs = isToday
        ? Date.now()
        : (parseLocalDateKey(effectiveDateKey)?.getTime() ?? Date.now());

      await recordActivity({
        module: 'LAZUEat',
        action: 'Nutrition Input',
        title: `Kalori ${clampedCal.toLocaleString('id-ID')} kcal`,
        details: `Protein ${clampedP}g · Carbs ${clampedC}g · Fats ${clampedF}g`,
        dateKey: effectiveDateKey,
        timestampMs: customTimestampMs,
      });
      showToast(
        isToday
          ? 'Nutrition totals updated'
          : `Nutrition log saved for ${formatShortDateFromKey(effectiveDateKey)}`
      );
    },
    [recordActivity, showToast, upsertDietLog, user]
  );

  const updateDietDayEntry = useCallback(
    async (input: {
      dateKey: string;
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
      waterLiters: number;
      previousDateKey?: string;
      previousWaterLiters?: number;
      activityAction?: string;
      activityTitle?: string;
      activityDetails?: string;
      toastMessage?: string;
    }) => {
      const currentDayKey = getLocalDateKey();
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
        ? input.dateKey
        : currentDayKey;
      const calories = Math.max(0, Math.min(10000, Math.round(input.calories)));
      const protein = Math.max(0, Math.min(1000, Math.round(input.protein)));
      const carbs = Math.max(0, Math.min(2000, Math.round(input.carbs)));
      const fats = Math.max(0, Math.min(1000, Math.round(input.fats)));
      const waterLiters = Math.max(0, Math.min(20, Math.round(input.waterLiters * 100) / 100));

      const movedDate =
        Boolean(input.previousDateKey) &&
        /^\d{4}-\d{2}-\d{2}$/.test(input.previousDateKey || '') &&
        input.previousDateKey !== targetDate;

      if (movedDate && input.previousDateKey) {
        const oldDate = input.previousDateKey;
        await upsertDietLog(oldDate, {
          calories: 0,
          protein: 0,
          carbs: 0,
          fats: 0,
          waterLiters: 0,
        });
        if (oldDate === currentDayKey) {
          hasExplicitNutritionDateRef.current = true;
          hasExplicitHydrationDateRef.current = true;
          writeStoredNutritionDate(currentDayKey, user?.uid);
          writeStoredHydrationDate(currentDayKey, user?.uid);
          setHub((prev) => ({
            ...prev,
            calories: 0,
            protein: 0,
            carbs: 0,
            fats: 0,
            waterLiters: 0,
            nutritionDate: currentDayKey,
            hydrationDate: currentDayKey,
          }));
          if (user) {
            try {
              await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
                calories: 0,
                protein: 0,
                carbs: 0,
                fats: 0,
                waterLiters: 0,
                nutritionDate: currentDayKey,
                hydrationDate: currentDayKey,
                updatedAt: serverTimestamp(),
              });
            } catch (error) {
              handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/hub/default`);
            }
          }
        }
      }

      await upsertDietLog(targetDate, {
        calories,
        protein,
        carbs,
        fats,
        waterLiters,
      });

      if (targetDate === currentDayKey) {
        hasExplicitNutritionDateRef.current = true;
        hasExplicitHydrationDateRef.current = true;
        writeStoredNutritionDate(currentDayKey, user?.uid);
        writeStoredHydrationDate(currentDayKey, user?.uid);
        setHub((prev) => ({
          ...prev,
          calories,
          protein,
          carbs,
          fats,
          waterLiters,
          nutritionDate: currentDayKey,
          hydrationDate: currentDayKey,
        }));
        if (user) {
          try {
            await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
              calories,
              protein,
              carbs,
              fats,
              waterLiters,
              nutritionDate: currentDayKey,
              hydrationDate: currentDayKey,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/hub/default`);
          }
        }
      }

      const customTimestampMs =
        targetDate === currentDayKey
          ? Date.now()
          : (parseLocalDateKey(targetDate)?.getTime() ?? Date.now());

      await recordActivity({
        module: 'LAZUEat',
        action: input.activityAction?.trim().slice(0, 60) || (movedDate ? 'Koreksi Tanggal' : 'Nutrition & Hydration'),
        title:
          input.activityTitle?.trim().slice(0, 140) ||
          `Kalori ${calories.toLocaleString('id-ID')} kcal · Minum ${waterLiters}L`,
        details:
          input.activityDetails?.trim().slice(0, 320) ||
          (movedDate
            ? `Dipindah dari ${input.previousDateKey} ke ${targetDate} · Protein ${protein}g · Carbs ${carbs}g · Fats ${fats}g`
            : `Protein ${protein}g · Carbs ${carbs}g · Fats ${fats}g · Minum ${waterLiters}L`),
        dateKey: targetDate,
        timestampMs: customTimestampMs,
      });

      showToast(
        input.toastMessage ||
          (movedDate
            ? `Data dipindah ke ${formatShortDateFromKey(targetDate)}`
            : `Data LAZUEat tersimpan (${formatShortDateFromKey(targetDate)})`)
      );
    },
    [recordActivity, showToast, upsertDietLog, user]
  );

  const addFoodLogs = useCallback(
    async (input: {
      dateKey: string;
      mode: 'add' | 'replace';
      items: Array<{
        name: string;
        portion: string;
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        confidence: 'tinggi' | 'sedang' | 'perkiraan';
        sourceNote: string;
      }>;
    }) => {
      if (input.items.length === 0) return;
      const currentDayKey = getLocalDateKey();
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey) ? input.dateKey : currentDayKey;
      const baseNow = Date.now();
      const ownerId = user?.uid || 'local-user';

      const newEntries: FoodLogEntry[] = input.items.slice(0, 30).map((it, idx) => ({
        id: `fl-${baseNow}-${idx}`,
        ownerId,
        dateKey: targetDate,
        name: (it.name.trim() || `Item ${idx + 1}`).slice(0, 120),
        portion: (it.portion.trim() || '1 porsi').slice(0, 80),
        calories: Math.max(0, Math.min(5000, Math.round(it.calories || 0))),
        protein: Math.max(0, Math.min(500, Math.round(it.protein || 0))),
        carbs: Math.max(0, Math.min(1000, Math.round(it.carbs || 0))),
        fats: Math.max(0, Math.min(500, Math.round(it.fats || 0))),
        confidence:
          it.confidence === 'tinggi' || it.confidence === 'sedang' || it.confidence === 'perkiraan'
            ? it.confidence
            : 'perkiraan',
        sourceNote: (it.sourceNote || '').trim().slice(0, 120),
        loggedAtMs: baseNow + idx,
      }));

      const toDeleteIds =
        input.mode === 'replace'
          ? foodLogsRef.current.filter((e) => e.dateKey === targetDate).map((e) => e.id)
          : [];

      setFoodLogs((prev) => {
        const remaining =
          input.mode === 'replace' ? prev.filter((e) => e.dateKey !== targetDate) : prev;
        return [...newEntries, ...remaining].sort((a, b) => b.loggedAtMs - a.loggedAtMs);
      });

      if (user) {
        try {
          const batch = writeBatch(db);
          for (const delId of toDeleteIds) {
            batch.delete(doc(db, 'users', user.uid, 'foodLogs', delId));
          }
          for (const entry of newEntries) {
            batch.set(doc(db, 'users', user.uid, 'foodLogs', entry.id), {
              ownerId: user.uid,
              dateKey: entry.dateKey,
              name: entry.name,
              portion: entry.portion,
              calories: entry.calories,
              protein: entry.protein,
              carbs: entry.carbs,
              fats: entry.fats,
              confidence: entry.confidence,
              sourceNote: entry.sourceNote,
              loggedAtMs: entry.loggedAtMs,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/foodLogs`);
        }
      }
    },
    [user]
  );

  const applyDietLogDelta = useCallback(
    async (
      rawDateKey: string,
      delta: { calories: number; protein: number; carbs: number; fats: number; waterLiters?: number },
      fallbackBase?: {
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        waterLiters: number;
      }
    ) => {
      const currentDayKey = getLocalDateKey();
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey) ? rawDateKey : currentDayKey;
      const existingDoc = dietLogsRef.current.find((d) => d.dateKey === targetDate);
      const liveHub = hubRef.current;

      const base = existingDoc
        ? {
            calories: existingDoc.calories,
            protein: existingDoc.protein,
            carbs: existingDoc.carbs,
            fats: existingDoc.fats,
            waterLiters: existingDoc.waterLiters,
          }
        : fallbackBase
          ? fallbackBase
          : targetDate === currentDayKey
            ? {
                calories: liveHub.nutritionDate === currentDayKey ? liveHub.calories : 0,
                protein: liveHub.nutritionDate === currentDayKey ? liveHub.protein : 0,
                carbs: liveHub.nutritionDate === currentDayKey ? liveHub.carbs : 0,
                fats: liveHub.nutritionDate === currentDayKey ? liveHub.fats : 0,
                waterLiters: liveHub.hydrationDate === currentDayKey ? liveHub.waterLiters : 0,
              }
            : { calories: 0, protein: 0, carbs: 0, fats: 0, waterLiters: 0 };

      const nextCal = Math.max(0, Math.min(10000, Math.round(base.calories + delta.calories)));
      const nextP = Math.max(0, Math.min(1000, Math.round(base.protein + delta.protein)));
      const nextC = Math.max(0, Math.min(2000, Math.round(base.carbs + delta.carbs)));
      const nextF = Math.max(0, Math.min(1000, Math.round(base.fats + delta.fats)));
      const nextW = Math.max(
        0,
        Math.min(20, Math.round((base.waterLiters + (delta.waterLiters ?? 0)) * 100) / 100)
      );

      await upsertDietLog(targetDate, {
        calories: nextCal,
        protein: nextP,
        carbs: nextC,
        fats: nextF,
        waterLiters: nextW,
      });

      if (targetDate === currentDayKey) {
        hasExplicitNutritionDateRef.current = true;
        writeStoredNutritionDate(currentDayKey, user?.uid);
        if (delta.waterLiters && delta.waterLiters !== 0) {
          hasExplicitHydrationDateRef.current = true;
          writeStoredHydrationDate(currentDayKey, user?.uid);
        }
        setHub((prev) => ({
          ...prev,
          calories: nextCal,
          protein: nextP,
          carbs: nextC,
          fats: nextF,
          waterLiters: nextW,
          nutritionDate: currentDayKey,
          ...(delta.waterLiters && delta.waterLiters !== 0 ? { hydrationDate: currentDayKey } : {}),
        }));
        if (user) {
          try {
            await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
              calories: nextCal,
              protein: nextP,
              carbs: nextC,
              fats: nextF,
              waterLiters: nextW,
              nutritionDate: currentDayKey,
              ...(delta.waterLiters && delta.waterLiters !== 0
                ? { hydrationDate: currentDayKey }
                : {}),
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/hub/default`);
          }
        }
      }

      return { calories: nextCal, protein: nextP, carbs: nextC, fats: nextF, waterLiters: nextW };
    },
    [upsertDietLog, user]
  );

  const saveAiFoodEstimate = useCallback(
    async (input: {
      dateKey: string;
      mode: 'add' | 'replace';
      items: Array<{
        name: string;
        portion: string;
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        confidence: 'tinggi' | 'sedang' | 'perkiraan';
        sourceNote: string;
      }>;
      waterToAdd: number;
      fallbackBase?: {
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        waterLiters: number;
      };
    }) => {
      if (input.items.length === 0) return;
      const currentDayKey = getLocalDateKey();
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey) ? input.dateKey : currentDayKey;

      const batchTotals = input.items.reduce(
        (acc, it) => ({
          calories: acc.calories + Math.max(0, Math.min(5000, Math.round(it.calories || 0))),
          protein: acc.protein + Math.max(0, Math.min(500, Math.round(it.protein || 0))),
          carbs: acc.carbs + Math.max(0, Math.min(1000, Math.round(it.carbs || 0))),
          fats: acc.fats + Math.max(0, Math.min(500, Math.round(it.fats || 0))),
        }),
        { calories: 0, protein: 0, carbs: 0, fats: 0 }
      );
      const safeWater = Math.max(0, Math.min(10, Math.round((input.waterToAdd || 0) * 100) / 100));

      // 1. Write itemized food logs with exact current timestamp (loggedAtMs)
      await addFoodLogs({
        dateKey: targetDate,
        mode: input.mode,
        items: input.items,
      });

      // 2. Accumulate (add) or replace day's numeric totals in dietLogs & hub
      let finalTotals = batchTotals;
      if (input.mode === 'add') {
        finalTotals = await applyDietLogDelta(
          targetDate,
          {
            calories: batchTotals.calories,
            protein: batchTotals.protein,
            carbs: batchTotals.carbs,
            fats: batchTotals.fats,
            waterLiters: safeWater,
          },
          input.fallbackBase
        );
      } else {
        const existingDoc = dietLogsRef.current.find((d) => d.dateKey === targetDate);
        const keepWater = Math.max(existingDoc?.waterLiters ?? input.fallbackBase?.waterLiters ?? 0, safeWater);
        await upsertDietLog(targetDate, {
          calories: batchTotals.calories,
          protein: batchTotals.protein,
          carbs: batchTotals.carbs,
          fats: batchTotals.fats,
          waterLiters: keepWater,
        });
        if (targetDate === currentDayKey) {
          hasExplicitNutritionDateRef.current = true;
          writeStoredNutritionDate(currentDayKey, user?.uid);
          setHub((prev) => ({
            ...prev,
            calories: batchTotals.calories,
            protein: batchTotals.protein,
            carbs: batchTotals.carbs,
            fats: batchTotals.fats,
            waterLiters: keepWater,
            nutritionDate: currentDayKey,
            ...(safeWater > 0 ? { hydrationDate: currentDayKey } : {}),
          }));
          if (user) {
            try {
              await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
                calories: batchTotals.calories,
                protein: batchTotals.protein,
                carbs: batchTotals.carbs,
                fats: batchTotals.fats,
                waterLiters: keepWater,
                nutritionDate: currentDayKey,
                ...(safeWater > 0 ? { hydrationDate: currentDayKey } : {}),
                updatedAt: serverTimestamp(),
              });
            } catch (error) {
              handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/hub/default`);
            }
          }
        }
      }

      // 3. Record descriptive activity log entry
      const itemNames = input.items.map((it) => it.name).join(', ');
      const customTimestampMs =
        targetDate === currentDayKey
          ? Date.now()
          : (parseLocalDateKey(targetDate)?.getTime() ?? Date.now());
      await recordActivity({
        module: 'LAZUEat',
        action: input.mode === 'add' ? 'AI Input Makanan' : 'AI Ganti Total Harian',
        title:
          input.mode === 'add'
            ? `+${batchTotals.calories.toLocaleString('id-ID')} kcal (${input.items.length} item)`
            : `Total ${finalTotals.calories.toLocaleString('id-ID')} kcal (${input.items.length} item)`,
        details: `${itemNames} · P ${batchTotals.protein}g · C ${batchTotals.carbs}g · F ${batchTotals.fats}g${
          safeWater > 0 ? ` · Air +${safeWater}L` : ''
        }`,
        dateKey: targetDate,
        timestampMs: customTimestampMs,
      });

      showToast(
        input.mode === 'add'
          ? `+${batchTotals.calories.toLocaleString('id-ID')} kcal ditambahkan ke ${formatShortDateFromKey(targetDate)}`
          : `Total & log makanan ${formatShortDateFromKey(targetDate)} diperbarui`
      );
    },
    [addFoodLogs, applyDietLogDelta, recordActivity, showToast, upsertDietLog, user]
  );

  const updateFoodLog = useCallback(
    async (
      entryId: string,
      patch: {
        dateKey: string;
        name: string;
        portion: string;
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        sourceNote: string;
      }
    ) => {
      const target = foodLogsRef.current.find((e) => e.id === entryId);
      if (!target) return;

      const nextDate = /^\d{4}-\d{2}-\d{2}$/.test(patch.dateKey) ? patch.dateKey : target.dateKey;
      const nextEntry: FoodLogEntry = {
        ...target,
        dateKey: nextDate,
        name: (patch.name.trim() || target.name).slice(0, 120),
        portion: (patch.portion.trim() || '1 porsi').slice(0, 80),
        calories: Math.max(0, Math.min(5000, Math.round(patch.calories || 0))),
        protein: Math.max(0, Math.min(500, Math.round(patch.protein || 0))),
        carbs: Math.max(0, Math.min(1000, Math.round(patch.carbs || 0))),
        fats: Math.max(0, Math.min(500, Math.round(patch.fats || 0))),
        sourceNote: (patch.sourceNote || '').trim().slice(0, 120),
      };

      setFoodLogs((prev) =>
        prev.map((e) => (e.id === entryId ? nextEntry : e)).sort((a, b) => b.loggedAtMs - a.loggedAtMs)
      );

      if (user) {
        const path = `users/${user.uid}/foodLogs/${entryId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'foodLogs', entryId), {
            dateKey: nextEntry.dateKey,
            name: nextEntry.name,
            portion: nextEntry.portion,
            calories: nextEntry.calories,
            protein: nextEntry.protein,
            carbs: nextEntry.carbs,
            fats: nextEntry.fats,
            confidence: nextEntry.confidence,
            sourceNote: nextEntry.sourceNote,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }

      if (nextEntry.dateKey === target.dateKey) {
        await applyDietLogDelta(target.dateKey, {
          calories: nextEntry.calories - target.calories,
          protein: nextEntry.protein - target.protein,
          carbs: nextEntry.carbs - target.carbs,
          fats: nextEntry.fats - target.fats,
        });
      } else {
        await applyDietLogDelta(target.dateKey, {
          calories: -target.calories,
          protein: -target.protein,
          carbs: -target.carbs,
          fats: -target.fats,
        });
        await applyDietLogDelta(nextEntry.dateKey, {
          calories: nextEntry.calories,
          protein: nextEntry.protein,
          carbs: nextEntry.carbs,
          fats: nextEntry.fats,
        });
      }

      showToast(`"${nextEntry.name}" diperbarui`);
    },
    [applyDietLogDelta, showToast, user]
  );

  const syncDayTotalsFromFoodLogs = useCallback(
    async (rawDateKey: string) => {
      const currentDayKey = getLocalDateKey();
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey) ? rawDateKey : currentDayKey;
      const dayItems = foodLogsRef.current.filter((e) => e.dateKey === targetDate);
      const sum = dayItems.reduce(
        (acc, it) => ({
          calories: acc.calories + it.calories,
          protein: acc.protein + it.protein,
          carbs: acc.carbs + it.carbs,
          fats: acc.fats + it.fats,
        }),
        { calories: 0, protein: 0, carbs: 0, fats: 0 }
      );
      const existingDoc = dietLogsRef.current.find((d) => d.dateKey === targetDate);
      const keepWater = existingDoc?.waterLiters ?? 0;

      await upsertDietLog(targetDate, {
        calories: sum.calories,
        protein: sum.protein,
        carbs: sum.carbs,
        fats: sum.fats,
        waterLiters: keepWater,
      });

      if (targetDate === currentDayKey) {
        hasExplicitNutritionDateRef.current = true;
        writeStoredNutritionDate(currentDayKey, user?.uid);
        setHub((prev) => ({
          ...prev,
          calories: sum.calories,
          protein: sum.protein,
          carbs: sum.carbs,
          fats: sum.fats,
          nutritionDate: currentDayKey,
        }));
        if (user) {
          try {
            await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
              calories: sum.calories,
              protein: sum.protein,
              carbs: sum.carbs,
              fats: sum.fats,
              nutritionDate: currentDayKey,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/hub/default`);
          }
        }
      }

      showToast(`Total ${formatShortDateFromKey(targetDate)} diselaraskan ke log makanan`);
    },
    [showToast, upsertDietLog, user]
  );

  const deleteFoodLog = useCallback(
    async (entryId: string) => {
      const target = foodLogsRef.current.find((e) => e.id === entryId);
      if (!target) return;

      setFoodLogs((prev) => prev.filter((e) => e.id !== entryId));

      if (user) {
        const path = `users/${user.uid}/foodLogs/${entryId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'foodLogs', entryId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }

      await applyDietLogDelta(target.dateKey, {
        calories: -target.calories,
        protein: -target.protein,
        carbs: -target.carbs,
        fats: -target.fats,
      });

      showToast(`"${target.name}" dihapus dari log makanan`);
    },
    [applyDietLogDelta, showToast, user]
  );

  const addWaterGlass = useCallback(
    async (targetDateKey?: string) => {
      const currentDayKey = getLocalDateKey();
      const effectiveDateKey =
        targetDateKey && /^\d{4}-\d{2}-\d{2}$/.test(targetDateKey)
          ? targetDateKey
          : currentDayKey;
      const isToday = effectiveDateKey === currentDayKey;
      const existingDayLog = dietLogsRef.current.find((d) => d.dateKey === effectiveDateKey);
      const isNewDay = isToday && Boolean(hub.hydrationDate && hub.hydrationDate !== currentDayKey);
      const baseWater = existingDayLog
        ? existingDayLog.waterLiters
        : isToday && !isNewDay
          ? hub.waterLiters
          : 0;
      const nextWater = Math.min(20, Math.round((baseWater + 0.25) * 100) / 100);

      await upsertDietLog(effectiveDateKey, { waterLiters: nextWater });

      if (isToday) {
        hasExplicitHydrationDateRef.current = true;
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
              waterLiters: nextWater,
              hydrationDate: currentDayKey,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, path);
          }
        }
      }

      const customTimestampMs = isToday
        ? Date.now()
        : (parseLocalDateKey(effectiveDateKey)?.getTime() ?? Date.now());

      await recordActivity({
        module: 'LAZUEat',
        action: 'Hydration',
        title: `Minum Air +250ml (${nextWater}L)`,
        details: `Total minum ${isToday ? 'hari ini' : effectiveDateKey}: ${nextWater}L (${Math.round(nextWater / 0.25)} gelas)`,
        dateKey: effectiveDateKey,
        timestampMs: customTimestampMs,
      });
      showToast(
        `Hydration ${isToday ? '' : `${formatShortDateFromKey(effectiveDateKey)} `}updated to ${nextWater.toFixed(2).replace(/\.00$/, '')}L`
      );
    },
    [hub.hydrationDate, hub.waterLiters, recordActivity, showToast, upsertDietLog, user]
  );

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
    async (input: {
      name: string;
      details: string;
      calories: number;
      minutes: number;
      workoutDate?: string;
    }) => {
      const name = input.name.trim().slice(0, 100);
      const details = input.details.trim().slice(0, 140);
      const calories = Math.max(0, Math.min(5000, Math.round(input.calories)));
      const minutes = Math.max(1, Math.min(600, Math.round(input.minutes)));
      if (!name || !details) return;

      const todayKey = getLocalDateKey();
      const workoutDate =
        input.workoutDate && /^\d{4}-\d{2}-\d{2}$/.test(input.workoutDate)
          ? input.workoutDate
          : todayKey;
      const nowMs = Date.now();
      const activityTimestampMs =
        workoutDate === todayKey
          ? nowMs
          : (parseLocalDateKey(workoutDate)?.getTime() ?? nowMs);

      const nextBurn = Math.min(50000, hub.activeBurnBase + calories);
      const nextMinutes = Math.min(10000, hub.activeMinutesBase + minutes);
      const id = `w-${nowMs}`;
      const newEntry: WorkoutEntry = {
        id,
        ownerId: user?.uid || 'local-user',
        name,
        details,
        calories,
        minutes,
        status: 'Completed',
        workoutDate,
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
            workoutDate,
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
        dateKey: workoutDate,
        timestampMs: activityTimestampMs,
      });
      showToast(`Logged ${name} (${formatShortDateFromKey(workoutDate)} · +${calories} kcal)`);
    },
    [hub.activeBurnBase, hub.activeMinutesBase, recordActivity, showToast, user]
  );

  const toggleWorkoutStatus = useCallback(
    async (workoutId: string) => {
      const target = workouts.find((w) => w.id === workoutId);
      if (!target) return;
      const nextStatus: WorkoutEntry['status'] =
        target.status === 'Completed' ? 'Pending' : 'Completed';
      const effectiveDate =
        target.workoutDate && /^\d{4}-\d{2}-\d{2}$/.test(target.workoutDate)
          ? target.workoutDate
          : (() => {
              const idMatch = /^w-(\d{10,})$/.exec(target.id);
              return idMatch ? getLocalDateKey(new Date(Number(idMatch[1]))) : getLocalDateKey();
            })();

      setWorkouts((prev) =>
        prev.map((w) =>
          w.id === workoutId ? { ...w, status: nextStatus, workoutDate: effectiveDate } : w
        )
      );

      if (user) {
        const path = `users/${user.uid}/workouts/${workoutId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'workouts', workoutId), {
            status: nextStatus,
            workoutDate: effectiveDate,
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
        dateKey: effectiveDate,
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

  const syncLatestRoutineVitals = useCallback(
    async (records: MedicalRecord[], currentHeightCm?: number) => {
      const routineEntries = records
        .filter((r) => r.category === 'routine')
        .sort((a, b) => {
          const da = a.recordDate || '';
          const dbKey = b.recordDate || '';
          if (da !== dbKey) return dbKey.localeCompare(da);
          return b.id.localeCompare(a.id);
        });
      const latest = routineEntries[0];
      if (!latest) return;

      const latestWeightRec = routineEntries.find(
        (r) => typeof r.weightKg === 'number' && r.weightKg >= 10 && r.weightKg <= 300
      );
      const latestWaistRec = routineEntries.find(
        (r) => typeof r.waistCm === 'number' && r.waistCm >= 30 && r.waistCm <= 250
      );
      const latestBpRec = routineEntries.find(
        (r) => Boolean(r.bloodPressure && r.bloodPressure.trim() && r.bloodPressure.trim() !== '-')
      );

      const patch: Partial<HubState> = {};
      if (latestWeightRec && typeof latestWeightRec.weightKg === 'number') {
        patch.weightKg = latestWeightRec.weightKg;
      }
      if (latestWaistRec && typeof latestWaistRec.waistCm === 'number') {
        patch.waistCm = latestWaistRec.waistCm;
      }
      if (latestBpRec && latestBpRec.bloodPressure) {
        patch.bp = latestBpRec.bloodPressure.trim().slice(0, 24);
      }
      if (latest.recordDate && /^\d{4}-\d{2}-\d{2}$/.test(latest.recordDate)) {
        patch.routineDate = latest.recordDate;
      }
      const h = currentHeightCm ?? hub.heightCm;
      const effectiveWeight = patch.weightKg ?? hub.weightKg;
      if (effectiveWeight && h && h >= 50) {
        const bmiNum = effectiveWeight / Math.pow(h / 100, 2);
        patch.bmi = bmiNum.toFixed(1).slice(0, 16);
      }
      if (Object.keys(patch).length === 0) return;

      setHub((prev) => ({ ...prev, ...patch }));
      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          console.error('Failed to sync routine vitals to hub:', { path, error });
          try {
            handleFirestoreError(error, OperationType.UPDATE, path);
          } catch {
            // Keep addMedicalRecord flow intact so activity log & UI toast still succeed
          }
        }
      }
    },
    [hub.heightCm, hub.weightKg, user]
  );

  const updatePhysicalProfile = useCallback(
    async (input: { age?: number; gender?: BiologicalSex; heightCm?: number }) => {
      const patch: Partial<HubState> = {};
      if (typeof input.age === 'number' && Number.isFinite(input.age)) {
        patch.age = Math.max(1, Math.min(120, Math.round(input.age)));
      }
      if (input.gender === 'Laki-laki' || input.gender === 'Perempuan') {
        patch.gender = input.gender;
      }
      if (typeof input.heightCm === 'number' && Number.isFinite(input.heightCm)) {
        patch.heightCm = Math.max(50, Math.min(250, Number(input.heightCm.toFixed(1))));
      }
      const effectiveHeight = patch.heightCm ?? hub.heightCm;
      if (hub.weightKg && effectiveHeight && effectiveHeight >= 50) {
        patch.bmi = (hub.weightKg / Math.pow(effectiveHeight / 100, 2)).toFixed(1).slice(0, 16);
      }
      if (Object.keys(patch).length === 0) return;

      setHub((prev) => ({ ...prev, ...patch }));
      if (user) {
        const path = `users/${user.uid}/hub/default`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'hub', 'default'), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          const errCode =
            typeof error === 'object' && error !== null && 'code' in error
              ? String((error as { code: unknown }).code)
              : error instanceof Error
                ? error.message
                : 'unknown';
          console.error('Failed to update physical profile:', { path, errCode, error });
          showToast(`Gagal menyimpan profil fisik ke cloud (${errCode})`);
          return;
        }
      }
      showToast('Data profil fisik berhasil disimpan');
    },
    [hub.heightCm, hub.weightKg, showToast, user]
  );

  const addMedicalRecord = useCallback(
    async (input: {
      category: MedicalCategory;
      title: string;
      details: string;
      status: MedicalStatus;
      icon?: string;
      badgeLabel?: string;
      recordDate?: string;
      resultValue?: number;
      standardValue?: number;
      unit?: string;
      weightKg?: number;
      waistCm?: number;
      bloodPressure?: string;
      complaint?: string;
      diagnosis?: string;
    }) => {
      const title = input.title.trim().slice(0, 120);
      const details = input.details.trim().slice(0, 240);
      if (!title || !details) return;

      const defaultIcon =
        input.category === 'mcu'
          ? 'biotech'
          : input.category === 'routine'
            ? 'vital_signs'
            : input.category === 'illness'
              ? 'medical_services'
              : input.category === 'biomarker'
                ? 'science'
                : 'clinical_notes';
      const icon = (input.icon || defaultIcon).trim().slice(0, 40) || defaultIcon;
      const badgeLabel = (input.badgeLabel || input.status).trim().slice(0, 32) || input.status;
      const todayKey = getLocalDateKey();
      const recordDate =
        input.recordDate && /^\d{4}-\d{2}-\d{2}$/.test(input.recordDate)
          ? input.recordDate
          : todayKey;

      const nowMs = Date.now();
      const id = `mr-${nowMs}`;
      const record: MedicalRecord = {
        id,
        ownerId: user?.uid || 'local-user',
        category: input.category,
        title,
        details,
        status: input.status,
        icon,
        badgeLabel,
        recordDate,
        ...(typeof input.resultValue === 'number' && Number.isFinite(input.resultValue)
          ? { resultValue: Math.max(0, Math.min(100000, input.resultValue)) }
          : {}),
        ...(typeof input.standardValue === 'number' && Number.isFinite(input.standardValue)
          ? { standardValue: Math.max(0, Math.min(100000, input.standardValue)) }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit.trim().slice(0, 24) } : {}),
        ...(typeof input.weightKg === 'number' && Number.isFinite(input.weightKg)
          ? { weightKg: Math.max(10, Math.min(300, input.weightKg)) }
          : {}),
        ...(typeof input.waistCm === 'number' && Number.isFinite(input.waistCm)
          ? { waistCm: Math.max(30, Math.min(250, input.waistCm)) }
          : {}),
        ...(input.bloodPressure !== undefined
          ? { bloodPressure: input.bloodPressure.trim().slice(0, 24) }
          : {}),
        ...(input.complaint !== undefined
          ? { complaint: input.complaint.trim().slice(0, 200) }
          : {}),
        ...(input.diagnosis !== undefined
          ? { diagnosis: input.diagnosis.trim().slice(0, 200) }
          : {}),
      };

      const nextRecords = [record, ...medicalRecords];
      setMedicalRecords(nextRecords);

      if (user) {
        const path = `users/${user.uid}/medicalRecords/${id}`;
        try {
          const firestorePayload: Record<string, unknown> = {
            ownerId: user.uid,
            category: record.category,
            title: record.title,
            details: record.details,
            status: record.status,
            icon: record.icon,
            badgeLabel: record.badgeLabel,
            recordDate: record.recordDate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (record.resultValue !== undefined) firestorePayload.resultValue = record.resultValue;
          if (record.standardValue !== undefined) firestorePayload.standardValue = record.standardValue;
          if (record.unit !== undefined) firestorePayload.unit = record.unit;
          if (record.weightKg !== undefined) firestorePayload.weightKg = record.weightKg;
          if (record.waistCm !== undefined) firestorePayload.waistCm = record.waistCm;
          if (record.bloodPressure !== undefined) firestorePayload.bloodPressure = record.bloodPressure;
          if (record.complaint !== undefined) firestorePayload.complaint = record.complaint;
          if (record.diagnosis !== undefined) firestorePayload.diagnosis = record.diagnosis;
          await setDoc(doc(db, 'users', user.uid, 'medicalRecords', id), firestorePayload);
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }

      if (record.category === 'routine') {
        await syncLatestRoutineVitals(nextRecords);
      }

      const activityTimestampMs =
        recordDate === todayKey ? nowMs : (parseLocalDateKey(recordDate)?.getTime() ?? nowMs);
      const actionLabel =
        input.category === 'mcu'
          ? 'Hasil MCU'
          : input.category === 'routine'
            ? 'Cek Rutin'
            : input.category === 'illness'
              ? 'Medical Record'
              : input.category === 'biomarker'
                ? 'MCU Biomarker'
                : 'Medical Record';
      await recordActivity({
        module: 'LAZUMed',
        action: actionLabel,
        title,
        details: `${details} · Status: ${input.status}`,
        dateKey: recordDate,
        timestampMs: activityTimestampMs,
      });
      showToast(`Saved ${actionLabel}: ${title}`);
    },
    [medicalRecords, recordActivity, showToast, syncLatestRoutineVitals, user]
  );

  const updateMedicalRecord = useCallback(
    async (
      recordId: string,
      input: {
        title?: string;
        details: string;
        status: MedicalStatus;
        badgeLabel?: string;
        recordDate?: string;
        resultValue?: number;
        standardValue?: number;
        unit?: string;
        weightKg?: number | null;
        waistCm?: number | null;
        bloodPressure?: string | null;
        complaint?: string;
        diagnosis?: string;
      }
    ) => {
      const existingRec = medicalRecords.find((rec) => rec.id === recordId);
      const title = (input.title !== undefined ? input.title : existingRec?.title || '')
        .trim()
        .slice(0, 120);
      const details = input.details.trim().slice(0, 240);
      const badgeLabel = (input.badgeLabel || input.status).trim().slice(0, 32);
      if (!details || !title) return;

      const patch: Partial<MedicalRecord> = {
        title,
        details,
        status: input.status,
        badgeLabel,
      };
      const firestorePatch: Record<string, unknown> = { ...patch };
      const clearedKeys: Array<'weightKg' | 'waistCm' | 'bloodPressure'> = [];

      if (input.recordDate && /^\d{4}-\d{2}-\d{2}$/.test(input.recordDate)) {
        patch.recordDate = input.recordDate;
        firestorePatch.recordDate = input.recordDate;
      }
      if (typeof input.resultValue === 'number' && Number.isFinite(input.resultValue)) {
        const clamped = Math.max(0, Math.min(100000, input.resultValue));
        patch.resultValue = clamped;
        firestorePatch.resultValue = clamped;
      }
      if (typeof input.standardValue === 'number' && Number.isFinite(input.standardValue)) {
        const clamped = Math.max(0, Math.min(100000, input.standardValue));
        patch.standardValue = clamped;
        firestorePatch.standardValue = clamped;
      }
      if (input.unit !== undefined) {
        const val = input.unit.trim().slice(0, 24);
        patch.unit = val;
        firestorePatch.unit = val;
      }
      if (input.weightKg === null) {
        clearedKeys.push('weightKg');
        firestorePatch.weightKg = deleteField();
      } else if (typeof input.weightKg === 'number' && Number.isFinite(input.weightKg)) {
        const clamped = Math.max(10, Math.min(300, input.weightKg));
        patch.weightKg = clamped;
        firestorePatch.weightKg = clamped;
      }
      if (input.waistCm === null) {
        clearedKeys.push('waistCm');
        firestorePatch.waistCm = deleteField();
      } else if (typeof input.waistCm === 'number' && Number.isFinite(input.waistCm)) {
        const clamped = Math.max(30, Math.min(250, input.waistCm));
        patch.waistCm = clamped;
        firestorePatch.waistCm = clamped;
      }
      if (input.bloodPressure === null) {
        clearedKeys.push('bloodPressure');
        firestorePatch.bloodPressure = deleteField();
      } else if (input.bloodPressure !== undefined) {
        const val = input.bloodPressure.trim().slice(0, 24);
        patch.bloodPressure = val;
        firestorePatch.bloodPressure = val;
      }
      if (input.complaint !== undefined) {
        const val = input.complaint.trim().slice(0, 200);
        patch.complaint = val;
        firestorePatch.complaint = val;
      }
      if (input.diagnosis !== undefined) {
        const val = input.diagnosis.trim().slice(0, 200);
        patch.diagnosis = val;
        firestorePatch.diagnosis = val;
      }

      const nextRecords = medicalRecords.map((rec) => {
        if (rec.id !== recordId) return rec;
        const updated: MedicalRecord = { ...rec, ...patch };
        for (const k of clearedKeys) {
          delete updated[k];
        }
        return updated;
      });
      setMedicalRecords(nextRecords);

      if (user) {
        const path = `users/${user.uid}/medicalRecords/${recordId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'medicalRecords', recordId), {
            ...firestorePatch,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }

      if (existingRec?.category === 'routine') {
        await syncLatestRoutineVitals(nextRecords);
      }

      const effectiveDate = patch.recordDate || existingRec?.recordDate || getLocalDateKey();
      const todayKey = getLocalDateKey();
      const activityTimestampMs =
        effectiveDate === todayKey
          ? Date.now()
          : (parseLocalDateKey(effectiveDate)?.getTime() ?? Date.now());
      await recordActivity({
        module: 'LAZUMed',
        action: 'Update Medical',
        title,
        details: `${details} · Status: ${input.status}`,
        dateKey: effectiveDate,
        timestampMs: activityTimestampMs,
      });
      showToast(`Updated medical record: ${title}`);
    },
    [medicalRecords, recordActivity, showToast, syncLatestRoutineVitals, user]
  );

  const deleteMedicalRecord = useCallback(
    async (recordId: string) => {
      const target = medicalRecords.find((rec) => rec.id === recordId);
      const nextRecords = medicalRecords.filter((rec) => rec.id !== recordId);
      setMedicalRecords(nextRecords);
      if (user) {
        const path = `users/${user.uid}/medicalRecords/${recordId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'medicalRecords', recordId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      if (target?.category === 'routine') {
        await syncLatestRoutineVitals(nextRecords);
      }
      showToast('Medical record deleted');
    },
    [medicalRecords, showToast, syncLatestRoutineVitals, user]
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
      hasExplicitNutritionDateRef.current = true;
      hasExplicitHydrationDateRef.current = true;
      writeStoredHydrationDate(currentDayKey, user?.uid);
      writeStoredNutritionDate(currentDayKey, user?.uid);

      await upsertDietLog(currentDayKey, {
        calories,
        protein,
        carbs,
        fats,
        waterLiters,
      });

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
        nutritionDate: currentDayKey,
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
            nutritionDate: currentDayKey,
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
    [hub.carbsTarget, hub.dietPlanLabel, hub.fatsTarget, hub.proteinTarget, recordActivity, showToast, upsertDietLog, user]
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
        workoutDate?: string;
      }
    ) => {
      const name = input.name.trim().slice(0, 100);
      const details = input.details.trim().slice(0, 140);
      const calories = Math.max(0, Math.min(5000, Math.round(input.calories)));
      const minutes = Math.max(1, Math.min(600, Math.round(input.minutes)));
      if (!name || !details) return;

      const existing = workouts.find((w) => w.id === workoutId);
      const validWorkoutDate =
        input.workoutDate && /^\d{4}-\d{2}-\d{2}$/.test(input.workoutDate)
          ? input.workoutDate
          : existing?.workoutDate && /^\d{4}-\d{2}-\d{2}$/.test(existing.workoutDate)
            ? existing.workoutDate
            : (() => {
                const idMatch = /^w-(\d{10,})$/.exec(workoutId);
                return idMatch ? getLocalDateKey(new Date(Number(idMatch[1]))) : getLocalDateKey();
              })();

      setWorkouts((prev) =>
        prev.map((w) =>
          w.id === workoutId
            ? {
                ...w,
                name,
                details,
                calories,
                minutes,
                status: input.status,
                workoutDate: validWorkoutDate,
              }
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
            workoutDate: validWorkoutDate,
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
        dateKey: validWorkoutDate,
      });
      showToast(`Updated workout: ${name} (${formatShortDateFromKey(validWorkoutDate)})`);
    },
    [recordActivity, showToast, user, workouts]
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
    const freshHub: HubState = {
      ...DEFAULT_HUB_STATE,
      hydrationDate: freshToday,
      nutritionDate: freshToday,
    };
    hasExplicitNutritionDateRef.current = true;
    hasExplicitHydrationDateRef.current = true;
    setHub(freshHub);
    setWorkouts([]);
    setGymPlans([]);
    setMedicalRecords([]);
    setReflections([]);
    setCvItems([]);
    setTargets([]);
    setActivityHistory([]);
    setDietLogs([]);
    writeStoredHydrationDate(freshToday, user?.uid);
    writeStoredNutritionDate(freshToday, user?.uid);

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
        'dietLogs',
        'foodLogs',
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
      todayDateKey,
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
      dietLogs,
      foodLogs,
      addFoodLogs,
      saveAiFoodEstimate,
      updateFoodLog,
      syncDayTotalsFromFoodLogs,
      deleteFoodLog,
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
      updateDietDayEntry,
      addWaterGlass,
      updateVitals,
      updatePhysicalProfile,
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
      todayDateKey,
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
      dietLogs,
      foodLogs,
      addFoodLogs,
      saveAiFoodEstimate,
      updateFoodLog,
      syncDayTotalsFromFoodLogs,
      deleteFoodLog,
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
      updateDietDayEntry,
      addWaterGlass,
      updateVitals,
      updatePhysicalProfile,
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
