import { useEffect, useMemo, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import { parseLocalDateKey } from '../data/defaults';
import { downloadMcuExecutivePdf } from '../lib/mcuPdfReport';
import {
  extractLegacyVitals,
  normalizeMcuRecord,
  parseFlexibleDateFromText,
  stripTrailingDate,
  type NormalizedMcuRecord,
} from '../lib/medicalSync';
import type { BiologicalSex, MedicalRecord, MedicalStatus } from '../types/lazuverse';

function readTdeePhysicalFallback(): {
  age?: number;
  gender?: BiologicalSex;
  heightCm?: number;
} {
  try {
    const raw = localStorage.getItem('lazuverse_tdee_prefs_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { age?: string; gender?: string; height?: string };
    const ageNum = parsed.age ? Number(parsed.age) : NaN;
    const heightNum = parsed.height ? Number(parsed.height) : NaN;
    const gender: BiologicalSex | undefined =
      parsed.gender === 'female' ? 'Perempuan' : parsed.gender === 'male' ? 'Laki-laki' : undefined;
    return {
      ...(Number.isFinite(ageNum) && ageNum >= 1 && ageNum <= 120 ? { age: Math.round(ageNum) } : {}),
      ...(gender ? { gender } : {}),
      ...(Number.isFinite(heightNum) && heightNum >= 50 && heightNum <= 250
        ? { heightCm: Number(heightNum.toFixed(1)) }
        : {}),
    };
  } catch {
    return {};
  }
}

export function HealthHero({
  quickOpen,
  onToggleQuick,
  onOpenModal,
}: {
  quickOpen: boolean;
  onToggleQuick: () => void;
  onOpenModal: () => void;
}) {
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
          LAZUMed
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Pantau Clinical Vitals, cek rutin, grafik hasil MCU otomatis, dan rekam medis penyakit lain.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          aria-expanded={quickOpen}
          onClick={onToggleQuick}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-light-primary border border-light-on-primary/30 text-light-on-primary shadow-sm hover:bg-light-primary-container transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            monitor_heart
          </span>
          <span className="font-label text-label-lg">Input Cek Rutin</span>
        </button>
        <button
          type="button"
          onClick={onOpenModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            biotech
          </span>
          <span className="font-label text-label-lg">Input Hasil MCU</span>
        </button>
      </div>
    </section>
  );
}

type FormKind = 'routine' | 'mcu' | 'illness' | 'legacy_text' | 'legacy_vital';
type RoutineCheckType = 'blood_pressure' | 'waist' | 'weight';

const ROUTINE_CHECK_OPTIONS: {
  value: RoutineCheckType;
  label: string;
  unit: string;
  placeholder: string;
  inputType: 'text' | 'number';
  min?: number;
  max?: number;
}[] = [
  {
    value: 'blood_pressure',
    label: 'Tekanan Darah',
    unit: 'mmHg',
    placeholder: 'mis. 120/80 mmHg',
    inputType: 'text',
  },
  {
    value: 'waist',
    label: 'Lingkar Pinggang',
    unit: 'cm',
    placeholder: 'mis. 82',
    inputType: 'number',
    min: 30,
    max: 250,
  },
  {
    value: 'weight',
    label: 'Berat Badan',
    unit: 'kg',
    placeholder: 'mis. 70.5',
    inputType: 'number',
    min: 10,
    max: 300,
  },
];

const getRoutineOption = (type: RoutineCheckType) =>
  ROUTINE_CHECK_OPTIONS.find((opt) => opt.value === type) ?? ROUTINE_CHECK_OPTIONS[0];

const COMMON_MCU_TESTS: { name: string; unit: string; standard: string }[] = [
  { name: 'Gula Darah Puasa', unit: 'mg/dL', standard: '100' },
  { name: 'Glukosa Puasa', unit: 'mg/dL', standard: '126' },
  { name: 'HbA1c', unit: '%', standard: '5.7' },
  { name: 'Kolesterol Total', unit: 'mg/dL', standard: '200' },
  { name: 'LDL Kolesterol', unit: 'mg/dL', standard: '130' },
  { name: 'Trigliserida', unit: 'mg/dL', standard: '150' },
  { name: 'Asam Urat', unit: 'mg/dL', standard: '7.2' },
  { name: 'SGOT (AST)', unit: 'U/L', standard: '37' },
  { name: 'SGPT (ALT)', unit: 'U/L', standard: '40' },
  { name: 'Kreatinin', unit: 'mg/dL', standard: '1.3' },
  { name: 'Urea N (BUN)', unit: 'mg/dL', standard: '43' },
  { name: 'eGFR (CKD-EPI)', unit: 'mL/min/1.73m2', standard: '90' },
];

const inputCls =
  'rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none w-full';

const fmtNum = (val?: number): string => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
};

const formatDisplayDate = (isoDate?: string): string => {
  if (!isoDate) return '—';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const extractRecordYear = (rec: MedicalRecord, fallbackYear: number): number => {
  if (rec.recordDate && /^\d{4}-\d{2}-\d{2}$/.test(rec.recordDate)) {
    return Number(rec.recordDate.slice(0, 4));
  }
  const parsedFromDetails = parseFlexibleDateFromText(rec.details);
  if (parsedFromDetails) {
    return Number(parsedFromDetails.slice(0, 4));
  }
  const matches = rec.details.match(/\b(20\d{2})\b/g);
  if (matches && matches.length > 0) {
    const parsed = Number(matches[matches.length - 1]);
    if (parsed >= 2000 && parsed <= 2100) return parsed;
  }
  return fallbackYear;
};

const computeMcuStatus = (resultNum: number, standardNum: number): 'Normal' | 'Abnormal' =>
  resultNum > standardNum ? 'Abnormal' : 'Normal';

const getBmiCategory = (bmiVal: number): { label: string; cls: string } => {
  if (bmiVal < 18.5) {
    return { label: 'Kurus', cls: 'bg-warning-container text-on-warning-container' };
  }
  if (bmiVal < 25) {
    return { label: 'Ideal', cls: 'bg-success-container text-on-success-container' };
  }
  if (bmiVal < 30) {
    return { label: 'Berlebih', cls: 'bg-warning-container text-on-warning-container' };
  }
  return { label: 'Obesitas', cls: 'bg-light-error-container text-light-on-error-container' };
};

const statusBadgeCls = (status: MedicalStatus): string => {
  if (status === 'Abnormal' || status === 'Rawat Inap') {
    return 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container';
  }
  if (status === 'Borderline' || status === 'Active' || status === 'Rawat Jalan') {
    return 'bg-warning-container text-on-warning-container';
  }
  if (status === 'Normal' || status === 'Verified') {
    return 'bg-success-container text-on-success-container';
  }
  return 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant';
};

export function HealthView({
  quickOpen,
  onCloseQuick,
  modalOpen,
  onCloseModal,
}: {
  quickOpen: boolean;
  onCloseQuick: () => void;
  modalOpen: boolean;
  onCloseModal: () => void;
}) {
  const {
    hub,
    medicalRecords,
    todayDateKey,
    addMedicalRecord,
    updateMedicalRecord,
    deleteMedicalRecord,
    updatePhysicalProfile,
    setActiveModule,
    showToast,
    isMobilePreview,
  } = useLazu();

  const nowDate = useMemo(() => parseLocalDateKey(todayDateKey) ?? new Date(), [todayDateKey]);
  const currentYear = Number(todayDateKey.slice(0, 4)) || nowDate.getFullYear();

  const [selectedYear, setSelectedYear] = useState<'ALL' | number>(currentYear);
  const [selectedMcuTestFilter, setSelectedMcuTestFilter] = useState<string>('ALL');
  const [syncingLegacy, setSyncingLegacy] = useState(false);
  const [syncingProfile, setSyncingProfile] = useState(false);
  const prevCurrentYearRef = useRef<number>(currentYear);
  const prevTodayKeyRef = useRef<string>(todayDateKey);

  // Separate quick-panel tab state
  const [quickTab, setQuickTab] = useState<'routine' | 'mcu' | 'illness'>('routine');

  // Active modal state for separate forms (MCU, Cek Rutin, Penyakit Lain, Legacy Edit)
  const [activeModalKind, setActiveModalKind] = useState<FormKind | null>(null);
  const [editingRecord, setEditingRecord] = useState<MedicalRecord | null>(null);

  // Cek Rutin form fields (Tanggal, Jenis Cek, Hasil)
  const [routineDate, setRoutineDate] = useState(() => todayDateKey);
  const [routineType, setRoutineType] = useState<RoutineCheckType>('blood_pressure');
  const [routineValue, setRoutineValue] = useState('');

  // Hasil MCU form fields (strictly NO status field — auto Normal / Abnormal!)
  const [mcuDate, setMcuDate] = useState(() => todayDateKey);
  const [mcuTestName, setMcuTestName] = useState('');
  const [mcuResult, setMcuResult] = useState('');
  const [mcuStandard, setMcuStandard] = useState('');
  const [mcuUnit, setMcuUnit] = useState('');

  // Medical Record Penyakit Lain form fields
  const [illDate, setIllDate] = useState(() => todayDateKey);
  const [illComplaint, setIllComplaint] = useState('');
  const [illDiagnosis, setIllDiagnosis] = useState('');
  const [illStatus, setIllStatus] = useState<'Rawat Jalan' | 'Rawat Inap'>('Rawat Jalan');

  // Legacy qualitative / history / vital edit fields
  const [legacyDate, setLegacyDate] = useState(() => todayDateKey);
  const [legacyTitle, setLegacyTitle] = useState('');
  const [legacyDetails, setLegacyDetails] = useState('');
  const [legacyStatus, setLegacyStatus] = useState<MedicalStatus>('Normal');

  // Sync hero "Input Hasil MCU" modalOpen prop
  useEffect(() => {
    if (modalOpen) {
      setEditingRecord(null);
      setMcuDate(todayDateKey);
      setMcuTestName('');
      setMcuResult('');
      setMcuStandard('');
      setMcuUnit('');
      setActiveModalKind('mcu');
    }
  }, [modalOpen, todayDateKey]);

  useEffect(() => {
    if (prevCurrentYearRef.current !== currentYear) {
      prevCurrentYearRef.current = currentYear;
      setSelectedYear(currentYear);
    }
  }, [currentYear]);

  useEffect(() => {
    if (prevTodayKeyRef.current !== todayDateKey) {
      prevTodayKeyRef.current = todayDateKey;
      if (!editingRecord) {
        setRoutineDate(todayDateKey);
        setMcuDate(todayDateKey);
        setIllDate(todayDateKey);
        setLegacyDate(todayDateKey);
      }
    }
  }, [editingRecord, todayDateKey]);

  const closeAnyModal = () => {
    setActiveModalKind(null);
    setEditingRecord(null);
    if (modalOpen) onCloseModal();
  };

  // Partition records cleanly — INCLUDING legacy data so nothing is hidden!
  const routineRecords = useMemo(
    () =>
      medicalRecords
        .filter((r) => r.category === 'routine')
        .sort((a, b) => {
          const da = a.recordDate || '';
          const db = b.recordDate || '';
          if (da !== db) return db.localeCompare(da);
          return b.id.localeCompare(a.id);
        }),
    [medicalRecords]
  );

  const legacyVitalsRows = useMemo(
    () =>
      medicalRecords.filter(
        (r) => r.category === 'biomarker' && r.icon === 'vital_signs'
      ),
    [medicalRecords]
  );

  const legacyVitals = useMemo(
    () => extractLegacyVitals(medicalRecords),
    [medicalRecords]
  );

  // Unified MCU list (both new `mcu` AND legacy `biomarker` excluding vital_signs/ecg_heart)
  const allMcuNormalized = useMemo<NormalizedMcuRecord[]>(() => {
    const rawMcu = medicalRecords.filter(
      (r) =>
        r.category === 'mcu' ||
        (r.category === 'biomarker' && r.icon !== 'vital_signs' && r.icon !== 'ecg_heart')
    );
    return rawMcu.map(normalizeMcuRecord).sort((a, b) => {
      const da = a.recordDate || '';
      const db = b.recordDate || '';
      if (da !== db) return db.localeCompare(da);
      return a.raw.title.localeCompare(b.raw.title);
    });
  }, [medicalRecords]);

  const illnessRecords = useMemo(
    () =>
      medicalRecords
        .filter((r) => r.category === 'illness')
        .sort((a, b) => {
          const da = a.recordDate || '';
          const db = b.recordDate || '';
          if (da !== db) return db.localeCompare(da);
          return b.id.localeCompare(a.id);
        }),
    [medicalRecords]
  );

  const legacyHistory = useMemo(
    () => medicalRecords.filter((r) => r.category === 'history'),
    [medicalRecords]
  );

  // Latest routine check values per metric powering Clinical Vitals (with automatic fallback to legacy vital_signs!)
  const latestWeightRoutine = useMemo(
    () => routineRecords.find((r) => typeof r.weightKg === 'number' && Number.isFinite(r.weightKg)),
    [routineRecords]
  );
  const latestWaistRoutine = useMemo(
    () => routineRecords.find((r) => typeof r.waistCm === 'number' && Number.isFinite(r.waistCm)),
    [routineRecords]
  );
  const latestBpRoutine = useMemo(
    () =>
      routineRecords.find(
        (r) => Boolean(r.bloodPressure && r.bloodPressure.trim() && r.bloodPressure.trim() !== '-')
      ),
    [routineRecords]
  );

  const latestWeightKg = latestWeightRoutine?.weightKg ?? hub.weightKg ?? legacyVitals.weightKg;
  const latestWaistCm = latestWaistRoutine?.waistCm ?? hub.waistCm ?? legacyVitals.waistCm;
  const latestBp =
    latestBpRoutine?.bloodPressure ||
    (hub.bp && hub.bp !== '-' ? hub.bp : undefined) ||
    legacyVitals.bloodPressure;
  const latestWeightDate = latestWeightRoutine?.recordDate;
  const latestWaistDate = latestWaistRoutine?.recordDate;
  const latestBpDate = latestBpRoutine?.recordDate;
  const latestRoutineDate = routineRecords[0]?.recordDate ?? hub.routineDate;
  const hasUnsyncedLegacyVitals =
    routineRecords.length === 0 &&
    (legacyVitals.weightKg !== undefined ||
      legacyVitals.waistCm !== undefined ||
      legacyVitals.bloodPressure !== undefined);

  const tdeeFallback = useMemo(() => readTdeePhysicalFallback(), []);
  const effectiveAge = hub.age ?? tdeeFallback.age;
  const effectiveGender = hub.gender ?? tdeeFallback.gender;
  const effectiveHeightCm = hub.heightCm ?? tdeeFallback.heightCm;
  const hasUnsyncedTdeeProfile =
    ((!hub.age && tdeeFallback.age !== undefined) ||
      (!hub.gender && tdeeFallback.gender !== undefined) ||
      (!hub.heightCm && tdeeFallback.heightCm !== undefined));

  const computedBmiNum =
    latestWeightKg && effectiveHeightCm && effectiveHeightCm >= 50
      ? latestWeightKg / Math.pow(effectiveHeightCm / 100, 2)
      : null;
  const computedBmiStr = computedBmiNum ? computedBmiNum.toFixed(1) : undefined;
  const bmiInfo = computedBmiNum ? getBmiCategory(computedBmiNum) : null;

  const handleSyncTdeeProfile = async () => {
    if (!hasUnsyncedTdeeProfile || syncingProfile) return;
    setSyncingProfile(true);
    try {
      await updatePhysicalProfile({
        age: effectiveAge,
        gender: effectiveGender,
        heightCm: effectiveHeightCm,
      });
    } finally {
      setSyncingProfile(false);
    }
  };

  // Available years across ALL records
  const { availableYears, yearCounts } = useMemo(() => {
    const counts: Record<number, number> = { [currentYear]: 0 };
    [
      ...allMcuNormalized.map((x) => x.raw),
      ...routineRecords,
      ...illnessRecords,
      ...legacyHistory,
    ].forEach((r) => {
      const yr = extractRecordYear(r, currentYear);
      counts[yr] = (counts[yr] || 0) + 1;
    });
    const years = Object.keys(counts)
      .map(Number)
      .sort((a, b) => b - a);
    return { availableYears: years, yearCounts: counts };
  }, [allMcuNormalized, currentYear, illnessRecords, legacyHistory, routineRecords]);

  const scopedMcu = useMemo(() => {
    if (selectedYear === 'ALL') return allMcuNormalized;
    return allMcuNormalized.filter((item) => extractRecordYear(item.raw, currentYear) === selectedYear);
  }, [allMcuNormalized, currentYear, selectedYear]);

  const scopedRoutine = useMemo(() => {
    if (selectedYear === 'ALL') return routineRecords;
    return routineRecords.filter((r) => extractRecordYear(r, currentYear) === selectedYear);
  }, [currentYear, routineRecords, selectedYear]);

  const scopedIllness = useMemo(() => {
    if (selectedYear === 'ALL') return illnessRecords;
    return illnessRecords.filter((r) => extractRecordYear(r, currentYear) === selectedYear);
  }, [currentYear, illnessRecords, selectedYear]);

  const scopedLegacyHistory = useMemo(() => {
    if (selectedYear === 'ALL') return legacyHistory;
    return legacyHistory.filter((r) => extractRecordYear(r, currentYear) === selectedYear);
  }, [currentYear, legacyHistory, selectedYear]);

  const totalDatedRecords =
    allMcuNormalized.length + routineRecords.length + illnessRecords.length + legacyHistory.length;

  const yearLabel =
    selectedYear === 'ALL'
      ? 'Semua Tahun'
      : selectedYear === currentYear
        ? `${selectedYear} · Tahun Berjalan`
        : `Arsip ${selectedYear}`;

  const normalMcuCount = scopedMcu.filter((r) => r.status === 'Normal').length;
  const abnormalMcuCount = scopedMcu.filter(
    (r) => r.status === 'Abnormal' || r.status === 'Borderline'
  ).length;
  const totalMcuCount = scopedMcu.length;
  const normalPct = totalMcuCount > 0 ? Math.round((normalMcuCount / totalMcuCount) * 100) : 0;

  // Chartable numeric MCU records
  const chartableMcu = useMemo(
    () => scopedMcu.filter((item) => item.canChart && item.standardValue && item.standardValue > 0),
    [scopedMcu]
  );

  const mcuTestNames = useMemo(() => {
    const set = new Set<string>();
    chartableMcu.forEach((r) => set.add(r.raw.title));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [chartableMcu]);

  useEffect(() => {
    if (selectedMcuTestFilter !== 'ALL' && !mcuTestNames.includes(selectedMcuTestFilter)) {
      setSelectedMcuTestFilter('ALL');
    }
  }, [mcuTestNames, selectedMcuTestFilter]);

  const chartMcuRecords = useMemo(() => {
    const base =
      selectedMcuTestFilter === 'ALL'
        ? chartableMcu
        : chartableMcu.filter((r) => r.raw.title === selectedMcuTestFilter);
    return [...base].sort((a, b) => (a.recordDate || '').localeCompare(b.recordDate || ''));
  }, [chartableMcu, selectedMcuTestFilter]);

  // Live preview of auto MCU status inside form
  const liveMcuResultNum = mcuResult.trim() === '' ? NaN : Number(mcuResult);
  const liveMcuStandardNum = mcuStandard.trim() === '' ? NaN : Number(mcuStandard);
  const liveMcuAutoStatus: 'Normal' | 'Abnormal' | null =
    Number.isFinite(liveMcuResultNum) &&
    Number.isFinite(liveMcuStandardNum) &&
    liveMcuStandardNum >= 0
      ? computeMcuStatus(liveMcuResultNum, liveMcuStandardNum)
      : null;

  const handleSyncLegacyVitals = async () => {
    if (!hasUnsyncedLegacyVitals || syncingLegacy) return;
    setSyncingLegacy(true);
    try {
      const parts = [
        legacyVitals.weightKg !== undefined ? `BB ${fmtNum(legacyVitals.weightKg)} kg` : null,
        legacyVitals.waistCm !== undefined ? `LP ${fmtNum(legacyVitals.waistCm)} cm` : null,
        legacyVitals.bloodPressure ? `TD ${legacyVitals.bloodPressure}` : null,
      ].filter(Boolean);
      await addMedicalRecord({
        category: 'routine',
        title: `Cek Rutin · ${formatDisplayDate(todayDateKey)}`,
        details: parts.join(' · ') || 'Sinkronisasi data lama',
        status: 'Normal',
        icon: 'vital_signs',
        badgeLabel: 'Tercatat',
        recordDate: todayDateKey,
        ...(legacyVitals.weightKg !== undefined ? { weightKg: legacyVitals.weightKg } : {}),
        ...(legacyVitals.waistCm !== undefined ? { waistCm: legacyVitals.waistCm } : {}),
        ...(legacyVitals.bloodPressure ? { bloodPressure: legacyVitals.bloodPressure } : {}),
      });
      showToast('Data cek rutin lama berhasil disinkronkan ke Clinical Vitals');
    } finally {
      setSyncingLegacy(false);
    }
  };

  // Reset / open form helpers
  const openCreateModal = (kind: 'routine' | 'mcu' | 'illness') => {
    setEditingRecord(null);
    if (kind === 'routine') {
      setRoutineDate(todayDateKey);
      setRoutineType('blood_pressure');
      setRoutineValue('');
    } else if (kind === 'mcu') {
      setMcuDate(todayDateKey);
      setMcuTestName('');
      setMcuResult('');
      setMcuStandard('');
      setMcuUnit('');
    } else {
      setIllDate(todayDateKey);
      setIllComplaint('');
      setIllDiagnosis('');
      setIllStatus('Rawat Jalan');
    }
    setActiveModalKind(kind);
  };

  const openEditMcuItem = (item: NormalizedMcuRecord) => {
    setEditingRecord(item.raw);
    if (item.canChart && item.resultValue !== undefined && item.standardValue !== undefined) {
      setMcuDate(item.recordDate || todayDateKey);
      setMcuTestName(item.raw.title);
      setMcuResult(String(item.resultValue));
      setMcuStandard(String(item.standardValue));
      setMcuUnit(item.unit || '');
      setActiveModalKind('mcu');
    } else {
      setLegacyDate(item.recordDate || todayDateKey);
      setLegacyTitle(item.raw.title);
      setLegacyDetails(stripTrailingDate(item.raw.details));
      setLegacyStatus(item.status === 'Abnormal' || item.status === 'Borderline' ? 'Abnormal' : 'Normal');
      setActiveModalKind('legacy_text');
    }
  };

  const openEditRecord = (rec: MedicalRecord) => {
    setEditingRecord(rec);
    if (rec.category === 'routine') {
      setRoutineDate(rec.recordDate || todayDateKey);
      if (rec.bloodPressure && rec.bloodPressure.trim() && rec.bloodPressure.trim() !== '-') {
        setRoutineType('blood_pressure');
        setRoutineValue(rec.bloodPressure);
      } else if (typeof rec.waistCm === 'number') {
        setRoutineType('waist');
        setRoutineValue(String(rec.waistCm));
      } else if (typeof rec.weightKg === 'number') {
        setRoutineType('weight');
        setRoutineValue(String(rec.weightKg));
      } else {
        setRoutineType('blood_pressure');
        setRoutineValue(rec.details || '');
      }
      setActiveModalKind('routine');
    } else if (rec.category === 'mcu') {
      setMcuDate(rec.recordDate || todayDateKey);
      setMcuTestName(rec.title);
      setMcuResult(rec.resultValue != null ? String(rec.resultValue) : '');
      setMcuStandard(rec.standardValue != null ? String(rec.standardValue) : '');
      setMcuUnit(rec.unit || '');
      setActiveModalKind('mcu');
    } else if (rec.category === 'illness') {
      setIllDate(rec.recordDate || todayDateKey);
      setIllComplaint(rec.complaint || rec.title);
      setIllDiagnosis(rec.diagnosis || rec.details);
      setIllStatus(rec.status === 'Rawat Inap' ? 'Rawat Inap' : 'Rawat Jalan');
      setActiveModalKind('illness');
    } else if (rec.icon === 'vital_signs') {
      setLegacyTitle(rec.title);
      setLegacyDetails(rec.details === '-' ? '' : rec.details);
      setLegacyStatus(rec.status);
      setActiveModalKind('legacy_vital');
    } else {
      setLegacyDate(rec.recordDate || parseFlexibleDateFromText(rec.details) || todayDateKey);
      setLegacyTitle(rec.title);
      setLegacyDetails(stripTrailingDate(rec.details));
      setLegacyStatus(rec.status);
      setActiveModalKind('legacy_text');
    }
  };

  const handleRoutineSubmit = async (e: React.FormEvent, fromModal: boolean) => {
    e.preventDefault();
    const rawVal = routineValue.trim().replace(',', '.');
    if (!rawVal) return;

    const opt = getRoutineOption(routineType);
    let title = opt.label;
    let details = rawVal;
    const metricPayload: {
      weightKg?: number | null;
      waistCm?: number | null;
      bloodPressure?: string | null;
    } = {};

    if (routineType === 'blood_pressure') {
      const normalizedBp = /mmhg/i.test(rawVal) ? rawVal : `${rawVal} mmHg`;
      details = normalizedBp;
      metricPayload.bloodPressure = normalizedBp;
      if (fromModal && editingRecord) {
        metricPayload.weightKg = null;
        metricPayload.waistCm = null;
      }
    } else if (routineType === 'waist') {
      const num = Number(rawVal);
      if (!Number.isFinite(num) || num < 30 || num > 250) return;
      details = `${fmtNum(num)} cm`;
      metricPayload.waistCm = num;
      if (fromModal && editingRecord) {
        metricPayload.weightKg = null;
        metricPayload.bloodPressure = null;
      }
    } else {
      const num = Number(rawVal);
      if (!Number.isFinite(num) || num < 10 || num > 300) return;
      details = `${fmtNum(num)} kg`;
      metricPayload.weightKg = num;
      if (fromModal && editingRecord) {
        metricPayload.waistCm = null;
        metricPayload.bloodPressure = null;
      }
    }

    if (fromModal && editingRecord) {
      await updateMedicalRecord(editingRecord.id, {
        title,
        details,
        status: 'Normal',
        badgeLabel: 'Tercatat',
        recordDate: routineDate,
        ...metricPayload,
      });
      closeAnyModal();
    } else {
      const createPayload: {
        weightKg?: number;
        waistCm?: number;
        bloodPressure?: string;
      } = {};
      if (typeof metricPayload.weightKg === 'number') createPayload.weightKg = metricPayload.weightKg;
      if (typeof metricPayload.waistCm === 'number') createPayload.waistCm = metricPayload.waistCm;
      if (typeof metricPayload.bloodPressure === 'string') {
        createPayload.bloodPressure = metricPayload.bloodPressure;
      }
      await addMedicalRecord({
        category: 'routine',
        title,
        details,
        status: 'Normal',
        icon: 'vital_signs',
        badgeLabel: 'Tercatat',
        recordDate: routineDate,
        ...createPayload,
      });
      setRoutineValue('');
      if (fromModal) closeAnyModal();
      else onCloseQuick();
    }
  };

  const handleMcuSubmit = async (e: React.FormEvent, fromModal: boolean) => {
    e.preventDefault();
    const name = mcuTestName.trim();
    const resNum = Number(mcuResult);
    const stdNum = Number(mcuStandard);
    const unit = mcuUnit.trim();
    if (!name || !Number.isFinite(resNum) || !Number.isFinite(stdNum)) return;

    const autoStatus = computeMcuStatus(resNum, stdNum);
    const unitSuffix = unit ? ` ${unit}` : '';
    const details = `Hasil ${fmtNum(resNum)}${unitSuffix} · Standar ≤ ${fmtNum(stdNum)}${unitSuffix}`;

    if (fromModal && editingRecord) {
      await updateMedicalRecord(editingRecord.id, {
        title: name,
        details,
        status: autoStatus,
        badgeLabel: autoStatus,
        recordDate: mcuDate,
        resultValue: resNum,
        standardValue: stdNum,
        unit,
      });
      closeAnyModal();
    } else {
      await addMedicalRecord({
        category: 'mcu',
        title: name,
        details,
        status: autoStatus,
        icon: 'biotech',
        badgeLabel: autoStatus,
        recordDate: mcuDate,
        resultValue: resNum,
        standardValue: stdNum,
        unit,
      });
      setMcuTestName('');
      setMcuResult('');
      setMcuStandard('');
      setMcuUnit('');
      if (fromModal) closeAnyModal();
      else onCloseQuick();
    }
  };

  const handleIllnessSubmit = async (e: React.FormEvent, fromModal: boolean) => {
    e.preventDefault();
    const complaint = illComplaint.trim();
    const diagnosis = illDiagnosis.trim();
    if (!complaint || !diagnosis) return;

    if (fromModal && editingRecord) {
      await updateMedicalRecord(editingRecord.id, {
        title: complaint,
        details: `Diagnosa: ${diagnosis}`,
        status: illStatus,
        badgeLabel: illStatus,
        recordDate: illDate,
        complaint,
        diagnosis,
      });
      closeAnyModal();
    } else {
      await addMedicalRecord({
        category: 'illness',
        title: complaint,
        details: `Diagnosa: ${diagnosis}`,
        status: illStatus,
        icon: 'medical_services',
        badgeLabel: illStatus,
        recordDate: illDate,
        complaint,
        diagnosis,
      });
      setIllComplaint('');
      setIllDiagnosis('');
      setIllStatus('Rawat Jalan');
      if (fromModal) closeAnyModal();
      else onCloseQuick();
    }
  };

  const handleLegacyTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !legacyTitle.trim() || !legacyDetails.trim()) return;
    await updateMedicalRecord(editingRecord.id, {
      title: legacyTitle.trim(),
      details: legacyDetails.trim(),
      status: legacyStatus,
      badgeLabel: legacyStatus,
      recordDate: legacyDate,
    });
    closeAnyModal();
  };

  const handleLegacyVitalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !legacyTitle.trim()) return;
    const val = legacyDetails.trim() || '-';
    await updateMedicalRecord(editingRecord.id, {
      title: legacyTitle.trim(),
      details: val,
      status: legacyStatus,
      badgeLabel: legacyStatus,
    });
    closeAnyModal();
  };

  const handleDownloadPdf = () => {
    const exportedDateLabel = nowDate.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const pdfMcuRecords: MedicalRecord[] = scopedMcu.map((item) => ({
      ...item.raw,
      recordDate: item.recordDate,
      resultValue: item.resultValue,
      standardValue: item.standardValue,
      unit: item.unit,
      status: item.status,
      details: item.canChart ? item.raw.details : item.textResult,
    }));
    downloadMcuExecutivePdf({
      hub: {
        ...hub,
        ...(effectiveAge ? { age: effectiveAge } : {}),
        ...(effectiveGender ? { gender: effectiveGender } : {}),
        ...(effectiveHeightCm ? { heightCm: effectiveHeightCm } : {}),
      },
      yearLabel,
      selectedYear,
      exportedDateLabel,
      mcuRecords: pdfMcuRecords,
      routineRecords: scopedRoutine,
      illnessRecords: scopedIllness,
      legacyBiomarkers: [],
      latestWeightKg,
      latestWaistCm,
      latestBp,
      latestRoutineDate,
      computedBmi: computedBmiStr,
    });
    showToast('Executive Summary MCU (PDF) berhasil diunduh');
  };

  const openMedSettings = () => {
    try {
      sessionStorage.setItem('lazuverse_settings_tab', 'med');
    } catch {
      // ignore
    }
    setActiveModule('settings');
  };

  const renderRoutineFormFields = (onSubmit: (e: React.FormEvent) => void, isEdit: boolean) => {
    const selectedOpt = getRoutineOption(routineType);
    return (
      <form
        onSubmit={onSubmit}
        className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'} gap-3 items-end`}
      >
        <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tanggal
          </span>
          <input
            type="date"
            required
            value={routineDate}
            onChange={(e) => setRoutineDate(e.target.value)}
            className={`${inputCls} tabular-nums`}
          />
        </label>
        <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Jenis Cek
          </span>
          <select
            value={routineType}
            onChange={(e) => {
              setRoutineType(e.target.value as RoutineCheckType);
              setRoutineValue('');
            }}
            className={inputCls}
          >
            {ROUTINE_CHECK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.unit})
              </option>
            ))}
          </select>
        </label>
        <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Hasil ({selectedOpt.unit})
          </span>
          {selectedOpt.inputType === 'text' ? (
            <input
              type="text"
              required
              maxLength={24}
              value={routineValue}
              onChange={(e) => setRoutineValue(e.target.value)}
              placeholder={selectedOpt.placeholder}
              className={`${inputCls} tabular-nums`}
            />
          ) : (
            <input
              type="number"
              required
              min={selectedOpt.min}
              max={selectedOpt.max}
              step="0.1"
              value={routineValue}
              onChange={(e) => setRoutineValue(e.target.value)}
              placeholder={selectedOpt.placeholder}
              className={`${inputCls} tabular-nums`}
            />
          )}
        </label>
        <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              check
            </span>
            <span>{isEdit ? 'Perbarui' : 'Simpan'}</span>
          </button>
        </div>
      </form>
    );
  };

  const renderMcuFormFields = (onSubmit: (e: React.FormEvent) => void, isEdit: boolean) => (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div
        className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'} gap-3 items-end`}
      >
        <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tanggal Tes
          </span>
          <input
            type="date"
            required
            value={mcuDate}
            onChange={(e) => setMcuDate(e.target.value)}
            className={`${inputCls} tabular-nums`}
          />
        </label>
        <label className={`${isMobilePreview ? '' : 'md:col-span-4'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Jenis Tes / Cek
          </span>
          <input
            type="text"
            list="mcu-common-tests"
            required
            maxLength={120}
            value={mcuTestName}
            onChange={(e) => {
              const val = e.target.value;
              setMcuTestName(val);
              const matched = COMMON_MCU_TESTS.find(
                (t) => t.name.toLowerCase() === val.trim().toLowerCase()
              );
              if (matched) {
                if (!mcuUnit) setMcuUnit(matched.unit);
                if (!mcuStandard) setMcuStandard(matched.standard);
              }
            }}
            placeholder="mis. Kolesterol Total / HbA1c"
            className={inputCls}
          />
          <datalist id="mcu-common-tests">
            {COMMON_MCU_TESTS.map((t) => (
              <option key={t.name} value={t.name} />
            ))}
          </datalist>
        </label>
        <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Hasil
          </span>
          <input
            type="number"
            min={0}
            max={100000}
            step="any"
            required
            value={mcuResult}
            onChange={(e) => setMcuResult(e.target.value)}
            placeholder="mis. 185"
            className={`${inputCls} tabular-nums`}
          />
        </label>
        <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Standar (Maks)
          </span>
          <input
            type="number"
            min={0}
            max={100000}
            step="any"
            required
            value={mcuStandard}
            onChange={(e) => setMcuStandard(e.target.value)}
            placeholder="mis. 200"
            className={`${inputCls} tabular-nums`}
          />
        </label>
        <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Satuan (Opsional)
          </span>
          <input
            type="text"
            maxLength={24}
            value={mcuUnit}
            onChange={(e) => setMcuUnit(e.target.value)}
            placeholder="mg/dL, %"
            className={inputCls}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-body-sm font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span>Status otomatis:</span>
          {liveMcuAutoStatus ? (
            <span
              className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${statusBadgeCls(
                liveMcuAutoStatus
              )}`}
            >
              {liveMcuAutoStatus}
            </span>
          ) : (
            <span className="font-label text-label-sm opacity-75">
              Isi Hasil &amp; Standar
            </span>
          )}
          <span className="hidden sm:inline text-[12px]">
            (Hasil &gt; Standar = Abnormal · Hasil ≤ Standar = Normal)
          </span>
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            check
          </span>
          <span>{isEdit ? 'Perbarui Hasil MCU' : 'Simpan Hasil MCU'}</span>
        </button>
      </div>
    </form>
  );

  const renderIllnessFormFields = (onSubmit: (e: React.FormEvent) => void, isEdit: boolean) => (
    <form
      onSubmit={onSubmit}
      className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'} gap-3 items-end`}
    >
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Tanggal
        </span>
        <input
          type="date"
          required
          value={illDate}
          onChange={(e) => setIllDate(e.target.value)}
          className={`${inputCls} tabular-nums`}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Keluhan
        </span>
        <input
          type="text"
          required
          maxLength={200}
          value={illComplaint}
          onChange={(e) => setIllComplaint(e.target.value)}
          placeholder="mis. Demam & nyeri tenggorokan"
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-3'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Hasil Diagnosa
        </span>
        <input
          type="text"
          required
          maxLength={200}
          value={illDiagnosis}
          onChange={(e) => setIllDiagnosis(e.target.value)}
          placeholder="mis. Faringitis akut"
          className={inputCls}
        />
      </label>
      <label className={`${isMobilePreview ? '' : 'md:col-span-2'} flex flex-col gap-1`}>
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Status
        </span>
        <select
          value={illStatus}
          onChange={(e) => setIllStatus(e.target.value as 'Rawat Jalan' | 'Rawat Inap')}
          className={inputCls}
        >
          <option value="Rawat Jalan">Rawat Jalan</option>
          <option value="Rawat Inap">Rawat Inap</option>
        </select>
      </label>
      <div className={`${isMobilePreview ? '' : 'md:col-span-2'}`}>
        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            check
          </span>
          <span>{isEdit ? 'Perbarui' : 'Simpan'}</span>
        </button>
      </div>
    </form>
  );

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* Collapsible Quick Input with Separate Forms */}
      {quickOpen && (
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/80 dark:border-dark-outline-variant p-5 md:p-6 shadow-md flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Pilih jenis form input LAZUMed"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={quickTab === 'routine'}
                  onClick={() => setQuickTab('routine')}
                  className={`px-3.5 py-1.5 rounded-full font-label text-label-sm transition-colors ${
                    quickTab === 'routine'
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Cek Rutin
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={quickTab === 'mcu'}
                  onClick={() => setQuickTab('mcu')}
                  className={`px-3.5 py-1.5 rounded-full font-label text-label-sm transition-colors ${
                    quickTab === 'mcu'
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Hasil MCU
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={quickTab === 'illness'}
                  onClick={() => setQuickTab('illness')}
                  className={`px-3.5 py-1.5 rounded-full font-label text-label-sm transition-colors ${
                    quickTab === 'illness'
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Penyakit Lain
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseQuick}
              aria-label="Tutup form input"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </header>

          {quickTab === 'routine' && (
            <div className="flex flex-col gap-2">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Form Cek Rutin — pilih jenis cek (Tekanan Darah, Lingkar Pinggang, atau Berat Badan) untuk memperbarui Clinical Vitals secara otomatis.
              </p>
              {renderRoutineFormFields((e) => void handleRoutineSubmit(e, false), false)}
            </div>
          )}

          {quickTab === 'mcu' && (
            <div className="flex flex-col gap-2">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Form Hasil MCU — status otomatis menjadi <strong>Abnormal</strong> jika Hasil melebihi Standar, atau <strong>Normal</strong> jika kurang dari atau sama dengan Standar.
              </p>
              {renderMcuFormFields((e) => void handleMcuSubmit(e, false), false)}
            </div>
          )}

          {quickTab === 'illness' && (
            <div className="flex flex-col gap-2">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Form Medical Record Penyakit Lain — catat keluhan, diagnosa, dan status perawatan.
              </p>
              {renderIllnessFormFields((e) => void handleIllnessSubmit(e, false), false)}
            </div>
          )}
        </section>
      )}

      <div className={`grid ${gridCols} items-stretch`}>
        {/* Summary MCU Card (with PDF Executive Summary Download) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-gradient-to-br from-light-primary-container to-light-primary text-light-on-primary shadow-md flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-1">
            <h2 className="font-title text-title-lg text-light-on-primary">
              {totalMcuCount === 0
                ? 'MCU Summary: Belum Ada Data'
                : abnormalMcuCount > 0
                  ? 'MCU Summary: Perlu Perhatian'
                  : 'MCU Summary: Normal'}
            </h2>
            <p className="font-body text-body-sm text-light-on-primary-container tabular-nums">
              {yearLabel} · {totalMcuCount} tes MCU · {scopedIllness.length + scopedLegacyHistory.length} riwayat
            </p>
          </header>

          <div className="flex flex-col gap-2">
            {totalMcuCount > 0 ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-[10px] bg-light-on-primary/10 px-2.5 py-2">
                    <span className="font-label text-[11px] text-light-on-primary-container block">
                      Total
                    </span>
                    <span className="font-headline text-title-lg text-light-on-primary tabular-nums">
                      {totalMcuCount}
                    </span>
                  </div>
                  <div className="rounded-[10px] bg-light-on-primary/10 px-2.5 py-2">
                    <span className="font-label text-[11px] text-light-on-primary-container block">
                      Normal
                    </span>
                    <span className="font-headline text-title-lg text-light-on-primary tabular-nums">
                      {normalMcuCount}
                    </span>
                  </div>
                  <div className="rounded-[10px] bg-light-on-primary/10 px-2.5 py-2">
                    <span className="font-label text-[11px] text-light-on-primary-container block">
                      Abnormal
                    </span>
                    <span className="font-headline text-title-lg text-light-on-primary tabular-nums">
                      {abnormalMcuCount}
                    </span>
                  </div>
                </div>
                <p className="font-body text-body-sm text-light-on-primary-container">
                  {abnormalMcuCount > 0
                    ? `${normalPct}% normal. ${abnormalMcuCount} parameter melebihi batas standar / perlu tindak lanjut.`
                    : `Seluruh hasil pemeriksaan berada dalam batas standar (${normalPct}% normal).`}
                </p>
              </>
            ) : (
              <p className="font-body text-body-sm text-light-on-primary-container">
                Belum ada hasil MCU pada periode ini. Input hasil MCU untuk menghasilkan grafik dan kesimpulan eksekutif otomatis di PDF.
              </p>
            )}
          </div>

          <footer className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>Download Report PDF</span>
            </button>
          </footer>
        </article>

        {/* Clinical Vitals (6 required fields synced with Settings + latest Cek Rutin / legacy vital_signs) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-8 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Clinical Vitals
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Usia, Jenis Kelamin &amp; Tinggi Badan dari Settings · Berat Badan, Lingkar Pinggang &amp; Tekanan Darah dari Cek Rutin terakhir.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {computedBmiStr && bmiInfo && (
                <span className={`px-2.5 py-1 rounded-full font-label text-label-sm tabular-nums ${bmiInfo.cls}`}>
                  BMI {computedBmiStr} · {bmiInfo.label}
                </span>
              )}
              {hasUnsyncedLegacyVitals && (
                <button
                  type="button"
                  disabled={syncingLegacy}
                  onClick={() => void handleSyncLegacyVitals()}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    sync
                  </span>
                  <span>{syncingLegacy ? 'Menyinkronkan...' : 'Simpan Sinkronisasi'}</span>
                </button>
              )}
              {hasUnsyncedTdeeProfile && (
                <button
                  type="button"
                  disabled={syncingProfile}
                  onClick={() => void handleSyncTdeeProfile()}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    sync
                  </span>
                  <span>{syncingProfile ? 'Menyimpan...' : 'Simpan Profil dari Settings'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={openMedSettings}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  settings
                </span>
                <span>Profil</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('routine')}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-primary/10 text-light-primary dark:bg-dark-primary/15 dark:text-dark-primary hover:bg-light-primary hover:text-light-on-primary font-label text-label-sm transition-colors"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  add
                </span>
                <span>Cek Rutin</span>
              </button>
            </div>
          </header>

          <div
            className={`grid ${
              isMobilePreview ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
            } gap-3`}
          >
            {/* From Settings */}
            <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Usia
                </span>
                <button
                  type="button"
                  onClick={openMedSettings}
                  className="text-[10px] font-label text-light-primary/80 dark:text-dark-primary/80 hover:underline"
                >
                  Edit
                </button>
              </div>
              <p className="font-headline text-headline-sm md:text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {effectiveAge ? `${effectiveAge} thn` : '—'}
              </p>
            </div>

            <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Jenis Kelamin
                </span>
                <button
                  type="button"
                  onClick={openMedSettings}
                  className="text-[10px] font-label text-light-primary/80 dark:text-dark-primary/80 hover:underline"
                >
                  Edit
                </button>
              </div>
              <p className="font-headline text-headline-sm md:text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">
                {effectiveGender || '—'}
              </p>
            </div>

            <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tinggi Badan
                </span>
                <button
                  type="button"
                  onClick={openMedSettings}
                  className="text-[10px] font-label text-light-primary/80 dark:text-dark-primary/80 hover:underline"
                >
                  Edit
                </button>
              </div>
              <p className="font-headline text-headline-sm md:text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {effectiveHeightCm ? `${fmtNum(effectiveHeightCm)} cm` : '—'}
              </p>
            </div>

            {/* From latest Cek Rutin per metric or legacy vital_signs */}
            <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Berat Badan
                </span>
                <span className="text-[10px] font-label text-on-success-container dark:text-success">
                  {latestWeightDate ? formatDisplayDate(latestWeightDate).slice(0, 6) : 'Terakhir'}
                </span>
              </div>
              <p className="font-headline text-headline-sm md:text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {latestWeightKg ? `${fmtNum(latestWeightKg)} kg` : '—'}
              </p>
            </div>

            <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Lingkar Pinggang
                </span>
                <span className="text-[10px] font-label text-on-success-container dark:text-success">
                  {latestWaistDate ? formatDisplayDate(latestWaistDate).slice(0, 6) : 'Terakhir'}
                </span>
              </div>
              <p className="font-headline text-headline-sm md:text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {latestWaistCm ? `${fmtNum(latestWaistCm)} cm` : '—'}
              </p>
            </div>

            <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tekanan Darah
                </span>
                <span className="text-[10px] font-label text-on-success-container dark:text-success">
                  {latestBpDate ? formatDisplayDate(latestBpDate).slice(0, 6) : 'Terakhir'}
                </span>
              </div>
              <p className="font-headline text-headline-sm md:text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums truncate">
                {latestBp || '—'}
              </p>
            </div>
          </div>
        </article>

        {/* Year Filter Strip */}
        <div
          className={`${
            isMobilePreview ? 'p-3.5' : 'lg:col-span-12 px-5 py-3'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary"
              aria-hidden="true"
            >
              calendar_month
            </span>
            <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
              Riwayat Medis per Tahun
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              · {yearLabel}
            </span>
          </div>
          <div
            role="group"
            aria-label="Filter riwayat medis berdasarkan tahun"
            className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
          >
            {availableYears.map((yr) => {
              const active = selectedYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedYear(yr)}
                  className={`px-2.5 py-1 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                    active
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  {yr === currentYear ? `${yr} · Tahun Ini` : yr} ({yearCounts[yr] || 0})
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={selectedYear === 'ALL'}
              onClick={() => setSelectedYear('ALL')}
              className={`px-2.5 py-1 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                selectedYear === 'ALL'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              Semua Tahun ({totalDatedRecords})
            </button>
          </div>
        </div>

        {/* Grafik Hasil MCU (Hasil vs Batas Standar — automatically includes synced legacy numeric biomarkers!) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Grafik Hasil MCU (vs Batas Standar)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Garis putus-putus menandakan 100% batas standar. Nilai ≤ standar otomatis Normal (hijau), nilai &gt; standar otomatis Abnormal (merah).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-3 text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-success" aria-hidden="true" />
                  Normal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm bg-light-error dark:bg-dark-error"
                    aria-hidden="true"
                  />
                  Abnormal
                </span>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal('mcu')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  add
                </span>
                <span>Input Hasil MCU</span>
              </button>
            </div>
          </header>

          {mcuTestNames.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMcuTestFilter('ALL')}
                className={`px-3 py-1 rounded-full font-label text-label-sm transition-colors ${
                  selectedMcuTestFilter === 'ALL'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Semua Tes ({chartableMcu.length})
              </button>
              {mcuTestNames.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedMcuTestFilter(name)}
                  className={`px-3 py-1 rounded-full font-label text-label-sm transition-colors ${
                    selectedMcuTestFilter === name
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {chartMcuRecords.length === 0 ? (
            <div className="p-6 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center flex flex-col items-center gap-2">
              <span
                className="material-symbols-outlined text-[28px] text-light-on-surface-variant/60 dark:text-dark-on-surface-variant/60"
                aria-hidden="true"
              >
                bar_chart
              </span>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Belum ada hasil MCU numerik dengan batas standar pada {yearLabel}. Klik <strong>Input Hasil MCU</strong> untuk menambahkan data tes.
              </p>
            </div>
          ) : (
            <div className="flex flex-col pt-1 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              {/* Column Headers (desktop) */}
              {!isMobilePreview && (
                <div className="hidden md:grid md:grid-cols-[minmax(140px,1.4fr)_minmax(170px,2.2fr)_minmax(96px,0.85fr)_minmax(104px,0.9fr)_68px_92px_36px] gap-3 items-center px-2 py-2.5 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  <span>Pemeriksaan</span>
                  <span className="flex items-center justify-between gap-2">
                    <span>Grafik vs Standar</span>
                    <span className="text-[11px] font-normal opacity-80">Garis = 100%</span>
                  </span>
                  <span className="text-right">Hasil</span>
                  <span className="text-right">Standar</span>
                  <span className="text-right">% Std</span>
                  <span className="text-center">Status</span>
                  <span className="sr-only">Aksi</span>
                </div>
              )}

              <div className="flex flex-col divide-y divide-light-outline-variant/30 dark:divide-dark-outline-variant/30">
                {chartMcuRecords.map((item) => {
                  const resVal = item.resultValue ?? 0;
                  const stdVal = item.standardValue && item.standardValue > 0 ? item.standardValue : 1;
                  const ratioPct = Math.round((resVal / stdVal) * 100);
                  const barWidthPct = Math.max(2, Math.min(100, (resVal / (stdVal * 1.5)) * 100));
                  const isAbnormal = item.status === 'Abnormal';
                  const cmpSymbol = item.comparison === 'min' ? '≥' : '≤';

                  if (isMobilePreview) {
                    return (
                      <div key={item.raw.id} className="flex flex-col gap-2.5 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                              {item.raw.title}
                            </p>
                            <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                              {formatDisplayDate(item.recordDate)} · {ratioPct}% dari standar
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-full font-label text-label-sm ${statusBadgeCls(
                                item.status
                              )}`}
                            >
                              {item.status}
                            </span>
                            <button
                              type="button"
                              onClick={() => openEditMcuItem(item)}
                              aria-label={`Edit ${item.raw.title}`}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                edit
                              </span>
                            </button>
                          </div>
                        </div>

                        <div className="relative h-5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container overflow-hidden">
                          <div
                            className="absolute top-0 bottom-0 w-px border-l-2 border-dashed border-light-primary/70 dark:border-dark-primary/70 z-10"
                            style={{ left: '66.67%' }}
                            title="Batas Standar (100%)"
                          />
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isAbnormal ? 'bg-light-error dark:bg-dark-error' : 'bg-success'
                            }`}
                            style={{ width: `${barWidthPct}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 tabular-nums">
                          <div className="rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container px-2.5 py-1.5">
                            <span className="block font-label text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              Hasil
                            </span>
                            <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                              {fmtNum(resVal)}
                            </span>
                            {item.unit && (
                              <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                                {item.unit}
                              </span>
                            )}
                          </div>
                          <div className="rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container px-2.5 py-1.5">
                            <span className="block font-label text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              Standar
                            </span>
                            <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                              {cmpSymbol} {fmtNum(stdVal)}
                            </span>
                            {item.unit && (
                              <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                                {item.unit}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.raw.id}
                      className="grid grid-cols-1 md:grid-cols-[minmax(140px,1.4fr)_minmax(170px,2.2fr)_minmax(96px,0.85fr)_minmax(104px,0.9fr)_68px_92px_36px] gap-2 md:gap-3 items-center px-2 py-3 hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container/40 transition-colors rounded-[10px]"
                    >
                      {/* Pemeriksaan */}
                      <div className="min-w-0">
                        <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                          {item.raw.title}
                        </p>
                        <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {formatDisplayDate(item.recordDate)}
                        </p>
                      </div>

                      {/* Grafik vs Standar */}
                      <div className="relative h-6 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container overflow-hidden">
                        <div
                          className="absolute top-0 bottom-0 w-px border-l-2 border-dashed border-light-primary/70 dark:border-dark-primary/70 z-10"
                          style={{ left: '66.67%' }}
                          title="Batas Standar (100%)"
                        />
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isAbnormal ? 'bg-light-error dark:bg-dark-error' : 'bg-success'
                          }`}
                          style={{ width: `${barWidthPct}%` }}
                        />
                      </div>

                      {/* Dedicated Hasil column */}
                      <div className="flex md:flex-col items-baseline md:items-end justify-between md:justify-center tabular-nums">
                        <span className="md:hidden font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Hasil
                        </span>
                        <div className="text-right">
                          <span
                            className={`font-title text-title-sm block leading-tight ${
                              isAbnormal
                                ? 'text-light-error dark:text-dark-error font-semibold'
                                : 'text-light-on-surface dark:text-dark-on-surface'
                            }`}
                          >
                            {fmtNum(resVal)}
                          </span>
                          {item.unit && (
                            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block leading-tight">
                              {item.unit}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Dedicated Standar column */}
                      <div className="flex md:flex-col items-baseline md:items-end justify-between md:justify-center tabular-nums">
                        <span className="md:hidden font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Standar
                        </span>
                        <div className="text-right">
                          <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface block leading-tight">
                            {cmpSymbol} {fmtNum(stdVal)}
                          </span>
                          {item.unit && (
                            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block leading-tight">
                              {item.unit}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* % dari Standar */}
                      <div className="flex md:justify-end items-center justify-between tabular-nums">
                        <span className="md:hidden font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          % dari Standar
                        </span>
                        <span
                          className={`font-mono text-mono-sm ${
                            isAbnormal
                              ? 'text-light-error dark:text-dark-error font-semibold'
                              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          }`}
                        >
                          {ratioPct}%
                        </span>
                      </div>

                      {/* Status */}
                      <div className="flex md:justify-center items-center justify-between">
                        <span className="md:hidden font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Status
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 ${statusBadgeCls(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </div>

                      {/* Edit action */}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => openEditMcuItem(item)}
                          aria-label={`Edit ${item.raw.title}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors shrink-0"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            edit
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </article>

        {/* Daftar Hasil MCU (ALL new + synced legacy biomarker items, every item editable!) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Riwayat Hasil MCU ({scopedMcu.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {yearLabel} · Klik ikon Edit untuk mengubah setiap data yang tercatat
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal('mcu')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                add
              </span>
              <span>Tambah MCU</span>
            </button>
          </header>

          {scopedMcu.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Belum ada hasil MCU tercatat pada periode ini.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {scopedMcu.map((item) => {
                const unitSuffix = item.unit ? ` ${item.unit}` : '';
                const cmpSymbol = item.comparison === 'min' ? '≥' : '≤';
                return (
                  <li
                    key={item.raw.id}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                        {item.raw.title}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {formatDisplayDate(item.recordDate)} ·{' '}
                        {item.canChart ? (
                          <>
                            Hasil{' '}
                            <strong className="text-light-on-surface dark:text-dark-on-surface">
                              {fmtNum(item.resultValue)}{unitSuffix}
                            </strong>{' '}
                            · Standar {cmpSymbol} {fmtNum(item.standardValue)}{unitSuffix}
                          </>
                        ) : (
                          item.textResult
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full font-label text-label-sm ${statusBadgeCls(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditMcuItem(item)}
                        aria-label={`Edit ${item.raw.title}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          edit
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMedicalRecord(item.raw.id)}
                        aria-label={`Hapus ${item.raw.title}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Medical Record Penyakit Lain (dedicated column with edit/delete on every record!) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Medical Record Penyakit Lain ({scopedIllness.length + scopedLegacyHistory.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {yearLabel} · Keluhan, diagnosa &amp; status perawatan
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal('illness')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-light-primary/10 text-light-primary dark:bg-dark-primary/15 dark:text-dark-primary hover:bg-light-primary hover:text-light-on-primary font-label text-label-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                add
              </span>
              <span>Catat Penyakit</span>
            </button>
          </header>

          {scopedIllness.length === 0 && scopedLegacyHistory.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Belum ada catatan penyakit lain. Klik <strong>Catat Penyakit</strong> untuk menambahkan tanggal, keluhan, diagnosa, dan status rawat jalan/inap.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {scopedIllness.map((rec) => (
                <li
                  key={rec.id}
                  className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {formatDisplayDate(rec.recordDate)}
                      </span>
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {rec.complaint || rec.title}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 ${statusBadgeCls(
                        rec.status
                      )}`}
                    >
                      {rec.status}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <strong className="text-light-on-surface dark:text-dark-on-surface">
                      Diagnosa:
                    </strong>{' '}
                    {rec.diagnosis || rec.details}
                  </p>
                  <div className="flex items-center justify-end gap-1 pt-1 border-t border-light-outline-variant/30 dark:border-dark-outline-variant/30">
                    <button
                      type="button"
                      onClick={() => openEditRecord(rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-[11px] text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        edit
                      </span>
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteMedicalRecord(rec.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-[11px] text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        delete
                      </span>
                      Hapus
                    </button>
                  </div>
                </li>
              ))}

              {scopedLegacyHistory.map((rec) => (
                <li
                  key={rec.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-[12px] bg-light-surface-container-low/70 dark:bg-dark-surface-container/70"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      {rec.title}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {rec.details}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm ${statusBadgeCls(
                        rec.status
                      )}`}
                    >
                      {rec.badgeLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditRecord(rec)}
                      aria-label={`Edit ${rec.title}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        edit
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteMedicalRecord(rec.id)}
                      aria-label={`Hapus ${rec.title}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Riwayat Cek Rutin (including synced legacy vital_signs rows — every row editable!) */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Riwayat Cek Rutin ({scopedRoutine.length + legacyVitalsRows.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Input terbaru otomatis ditampilkan pada Berat Badan, Lingkar Pinggang &amp; Tekanan Darah di Clinical Vitals.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal('routine')}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                add
              </span>
              <span>Tambah Cek Rutin</span>
            </button>
          </header>

          {scopedRoutine.length === 0 && legacyVitalsRows.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Belum ada riwayat cek rutin pada {yearLabel}.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {scopedRoutine.length > 0 && (
                <div className="overflow-x-auto no-scrollbar">
                  <table className="w-full min-w-[520px] text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                        <th className="py-2 pr-3">Tanggal</th>
                        <th className="py-2 px-3">Jenis Cek</th>
                        <th className="py-2 px-3">Hasil</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 pl-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scopedRoutine.map((r) => {
                        const populatedCount =
                          (typeof r.weightKg === 'number' ? 1 : 0) +
                          (typeof r.waistCm === 'number' ? 1 : 0) +
                          (r.bloodPressure && r.bloodPressure.trim() && r.bloodPressure.trim() !== '-' ? 1 : 0);

                        let jenisLabel = r.title;
                        let hasilLabel = r.details;
                        if (populatedCount === 1) {
                          if (typeof r.weightKg === 'number') {
                            jenisLabel = 'Berat Badan';
                            hasilLabel = `${fmtNum(r.weightKg)} kg`;
                          } else if (typeof r.waistCm === 'number') {
                            jenisLabel = 'Lingkar Pinggang';
                            hasilLabel = `${fmtNum(r.waistCm)} cm`;
                          } else if (r.bloodPressure) {
                            jenisLabel = 'Tekanan Darah';
                            hasilLabel = r.bloodPressure;
                          }
                        } else if (populatedCount > 1) {
                          jenisLabel = 'Cek Rutin Lengkap';
                          hasilLabel = r.details;
                        }

                        const isLatest =
                          latestWeightRoutine?.id === r.id ||
                          latestWaistRoutine?.id === r.id ||
                          latestBpRoutine?.id === r.id;

                        return (
                          <tr
                            key={r.id}
                            className="border-b border-light-outline-variant/30 dark:border-dark-outline-variant/30 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface tabular-nums"
                          >
                            <td className="py-2.5 pr-3">{formatDisplayDate(r.recordDate)}</td>
                            <td className="py-2.5 px-3 font-medium">{jenisLabel}</td>
                            <td className="py-2.5 px-3 font-medium">{hasilLabel}</td>
                            <td className="py-2.5 px-3">
                              {isLatest ? (
                                <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                                  Terbaru
                                </span>
                              ) : (
                                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant text-[12px]">
                                  Riwayat
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditRecord(r)}
                                  aria-label="Edit cek rutin"
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container-low transition-colors"
                                >
                                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                    edit
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void deleteMedicalRecord(r.id)}
                                  aria-label="Hapus cek rutin"
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors"
                                >
                                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                    delete
                                  </span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {legacyVitalsRows.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Data Cek Rutin Tersimpan Sebelumnya ({legacyVitalsRows.length}) — klik Edit untuk memperbarui atau Hapus jika sudah digantikan:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {legacyVitalsRows.map((row) => (
                      <div
                        key={row.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                      >
                        <div className="min-w-0">
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block truncate">
                            {row.title}
                          </span>
                          <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                            {row.details}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditRecord(row)}
                            aria-label={`Edit ${row.title}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              edit
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteMedicalRecord(row.id)}
                            aria-label={`Hapus ${row.title}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </article>
      </div>

      {/* Dedicated Modal for Cek Rutin / Hasil MCU / Penyakit Lain / Legacy Record Edit */}
      {activeModalKind && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lazumed-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAnyModal();
          }}
        >
          <div className="w-full max-w-2xl rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 shadow-xl flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
            <header className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="lazumed-modal-title"
                  className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
                >
                  {activeModalKind === 'routine'
                    ? editingRecord
                      ? 'Edit Cek Rutin'
                      : 'Input Cek Rutin'
                    : activeModalKind === 'mcu'
                      ? editingRecord
                        ? 'Edit Hasil MCU'
                        : 'Input Hasil MCU'
                      : activeModalKind === 'illness'
                        ? editingRecord
                          ? 'Edit Medical Record Penyakit Lain'
                          : 'Catat Medical Record Penyakit Lain'
                        : activeModalKind === 'legacy_vital'
                          ? 'Edit Data Cek Rutin'
                          : 'Edit Hasil Pemeriksaan'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeModalKind === 'routine'
                    ? 'Pilih tanggal, jenis cek (Tekanan Darah, Lingkar Pinggang, atau Berat Badan), lalu isi hasilnya.'
                    : activeModalKind === 'mcu'
                      ? 'Status otomatis Abnormal jika Hasil > Standar, atau Normal jika Hasil ≤ Standar.'
                      : activeModalKind === 'illness'
                        ? 'Catat tanggal, keluhan, hasil diagnosa, serta status Rawat Jalan atau Rawat Inap.'
                        : 'Perbarui nilai data yang sudah tercatat agar selalu sinkron.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeAnyModal}
                aria-label="Tutup modal"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {activeModalKind === 'routine' &&
              renderRoutineFormFields((e) => void handleRoutineSubmit(e, true), Boolean(editingRecord))}
            {activeModalKind === 'mcu' &&
              renderMcuFormFields((e) => void handleMcuSubmit(e, true), Boolean(editingRecord))}
            {activeModalKind === 'illness' &&
              renderIllnessFormFields((e) => void handleIllnessSubmit(e, true), Boolean(editingRecord))}

            {activeModalKind === 'legacy_text' && (
              <form onSubmit={(e) => void handleLegacyTextSubmit(e)} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <label className="md:col-span-3 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Tanggal
                    </span>
                    <input
                      type="date"
                      required
                      value={legacyDate}
                      onChange={(e) => setLegacyDate(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </label>
                  <label className="md:col-span-5 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Jenis Tes / Nama Pemeriksaan
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={legacyTitle}
                      onChange={(e) => setLegacyTitle(e.target.value)}
                      className={inputCls}
                    />
                  </label>
                  <label className="md:col-span-4 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Status
                    </span>
                    <select
                      value={legacyStatus}
                      onChange={(e) => setLegacyStatus(e.target.value as MedicalStatus)}
                      className={inputCls}
                    >
                      <option value="Normal">Normal</option>
                      <option value="Abnormal">Abnormal</option>
                      <option value="Borderline">Borderline</option>
                      <option value="Verified">Verified</option>
                      <option value="Done">Done</option>
                      <option value="Active">Active</option>
                    </select>
                  </label>
                  <label className="md:col-span-12 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Hasil / Keterangan
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={240}
                      value={legacyDetails}
                      onChange={(e) => setLegacyDetails(e.target.value)}
                      className={inputCls}
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeAnyModal}
                    className="px-4 py-2 rounded-full border border-light-outline-variant text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            )}

            {activeModalKind === 'legacy_vital' && (
              <form onSubmit={(e) => void handleLegacyVitalSubmit(e)} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <label className="md:col-span-5 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Parameter Vital
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={legacyTitle}
                      onChange={(e) => setLegacyTitle(e.target.value)}
                      className={inputCls}
                    />
                  </label>
                  <label className="md:col-span-4 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Nilai
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={240}
                      value={legacyDetails}
                      onChange={(e) => setLegacyDetails(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </label>
                  <label className="md:col-span-3 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Status
                    </span>
                    <select
                      value={legacyStatus}
                      onChange={(e) => setLegacyStatus(e.target.value as MedicalStatus)}
                      className={inputCls}
                    >
                      <option value="Normal">Normal</option>
                      <option value="Abnormal">Abnormal</option>
                      <option value="Borderline">Borderline</option>
                    </select>
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeAnyModal}
                    className="px-4 py-2 rounded-full border border-light-outline-variant text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
