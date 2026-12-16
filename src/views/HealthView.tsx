import { useEffect, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import type { MedicalStatus } from '../types/lazuverse';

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
          Review your medical check-up (MCU) results, lab biomarkers, vitals, and clinical history.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-expanded={quickOpen}
          onClick={onToggleQuick}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-light-primary border border-light-on-primary/30 text-light-on-primary shadow-sm hover:bg-light-primary-container transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            tune
          </span>
          <span className="font-label text-label-lg">Quick Input</span>
        </button>
        <button
          type="button"
          onClick={onOpenModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            upload_file
          </span>
          <span className="font-label text-label-lg">Upload MCU Report</span>
        </button>
      </div>
    </section>
  );
}

type QuickInputMode = 'routine' | 'mcu';

const MEDICAL_STATUS_GUIDE: {
  status: MedicalStatus;
  tone: 'success' | 'warning' | 'neutral';
  desc: string;
}[] = [
  {
    status: 'Normal',
    tone: 'success',
    desc: 'Hasil pemeriksaan atau biomarker berada dalam rentang rujukan sehat.',
  },
  {
    status: 'Borderline',
    tone: 'warning',
    desc: 'Nilai berada di ambang batas atau belum mencapai target sehingga perlu pemantauan.',
  },
  {
    status: 'Verified',
    tone: 'success',
    desc: 'Laporan MCU, dokumen medis, atau riwayat vaksinasi sudah terverifikasi.',
  },
  {
    status: 'Done',
    tone: 'neutral',
    desc: 'Konsultasi, pemeriksaan, atau tindakan medis telah selesai dilakukan.',
  },
  {
    status: 'Active',
    tone: 'warning',
    desc: 'Konsumsi suplemen, terapi, atau pemantauan kesehatan masih berlangsung.',
  },
];

const getStatusDesc = (status: MedicalStatus) =>
  MEDICAL_STATUS_GUIDE.find((item) => item.status === status)?.desc || '';

const fmtVal = (v: string) => (!v || v === '-' ? '—' : v);
const toInputVal = (v: string) => (!v || v === '-' ? '' : v);

const getTodayIsoDate = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatRecordDate = (isoDate: string) => {
  if (!isoDate) return '';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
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
    addMedicalRecord,
    updateMedicalRecord,
    showToast,
    isMobilePreview,
  } = useLazu();

  const [quickMode, setQuickMode] = useState<QuickInputMode>('routine');
  const [routineCheck, setRoutineCheck] = useState<string>('');
  const [mcuCheck, setMcuCheck] = useState<string>('');

  const [quickValue, setQuickValue] = useState('');
  const [quickStatus, setQuickStatus] = useState<MedicalStatus>('Normal');

  const [recCategory, setRecCategory] = useState<'biomarker' | 'history'>('biomarker');
  const [recTitle, setRecTitle] = useState('');
  const [recDetails, setRecDetails] = useState('');
  const [recDate, setRecDate] = useState(() => getTodayIsoDate());
  const [recStatus, setRecStatus] = useState<MedicalStatus>('Normal');

  const customVitals = medicalRecords.filter(
    (r) => r.category === 'biomarker' && r.icon === 'vital_signs'
  );
  const customMetabolic = medicalRecords.filter(
    (r) => r.category === 'biomarker' && r.icon === 'ecg_heart'
  );
  const biomarkers = medicalRecords.filter(
    (r) => r.category === 'biomarker' && r.icon !== 'vital_signs' && r.icon !== 'ecg_heart'
  );
  const historyRecords = medicalRecords.filter((r) => r.category === 'history');

  useEffect(() => {
    if (quickMode === 'routine') {
      if (customVitals.length === 0) {
        if (routineCheck) setRoutineCheck('');
        setQuickValue('');
        setQuickStatus('Normal');
        return;
      }
      const target = customVitals.find((r) => r.id === routineCheck) ?? customVitals[0];
      if (routineCheck !== target.id) {
        setRoutineCheck(target.id);
      }
      setQuickValue(toInputVal(target.details));
      setQuickStatus(target.status);
    } else {
      if (customMetabolic.length === 0) {
        if (mcuCheck) setMcuCheck('');
        setQuickValue('');
        setQuickStatus('Normal');
        return;
      }
      const target = customMetabolic.find((r) => r.id === mcuCheck) ?? customMetabolic[0];
      if (mcuCheck !== target.id) {
        setMcuCheck(target.id);
      }
      setQuickValue(toInputVal(target.details));
      setQuickStatus(target.status);
    }
  }, [quickMode, routineCheck, mcuCheck, medicalRecords]);

  const selectedCustomVital =
    quickMode === 'routine'
      ? customVitals.find((r) => r.id === routineCheck) ?? customVitals[0]
      : undefined;
  const selectedCustomMetabolic =
    quickMode === 'mcu'
      ? customMetabolic.find((r) => r.id === mcuCheck) ?? customMetabolic[0]
      : undefined;
  const activeCustomItem =
    quickMode === 'routine' ? selectedCustomVital : selectedCustomMetabolic;

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = quickValue.trim();
    if (!val || !activeCustomItem) return;

    await updateMedicalRecord(activeCustomItem.id, {
      details: val,
      status: quickStatus,
      badgeLabel: quickStatus,
    });
    onCloseQuick();
  };

  const handleRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDetails = recDetails.trim();
    if (!recTitle.trim() || !trimmedDetails) return;
    const formattedDate = formatRecordDate(recDate);
    const combinedDetails = formattedDate
      ? `${trimmedDetails} · ${formattedDate}`
      : trimmedDetails;
    await addMedicalRecord({
      category: recCategory,
      title: recTitle,
      details: combinedDetails,
      status: recStatus,
    });
    setRecTitle('');
    setRecDetails('');
    setRecDate(getTodayIsoDate());
    setRecStatus('Normal');
    onCloseModal();
  };

  const legacyVitals = [
    { label: 'Blood Pressure', val: hub.bp },
    { label: 'Resting HR', val: hub.hr },
    { label: 'SpO2', val: hub.spo2 },
    { label: 'BMI', val: hub.bmi },
  ].filter((item) => item.val && item.val !== '-');

  const legacyMetabolic = [
    { label: 'Fasting Glucose', val: hub.glucose },
    { label: 'HbA1c', val: hub.hba1c },
    { label: 'Total Cholesterol', val: hub.chol },
  ].filter((item) => item.val && item.val !== '-');

  const hasAnyVitals =
    legacyVitals.length > 0 ||
    customVitals.some((cv) => cv.details && cv.details !== '-');
  const filledCustomMetabolic = customMetabolic.filter((m) => m.details && m.details !== '-');
  const totalMarkerCount = biomarkers.length + filledCustomMetabolic.length + legacyMetabolic.length;
  const attentionCount =
    biomarkers.filter((b) => b.status === 'Borderline' || b.status === 'Active').length +
    filledCustomMetabolic.filter((m) => m.status === 'Borderline' || m.status === 'Active').length;

  const handleDownloadMcuSummary = () => {
    const todayStr = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    const vitalLines = [
      ...legacyVitals.map((v) => `- ${v.label}: ${v.val}`),
      ...customVitals.map((v) => `- ${v.title}: ${fmtVal(v.details)} [${v.status}]`),
    ];
    const metabolicLines = [
      ...legacyMetabolic.map((m) => `- ${m.label}: ${m.val}`),
      ...customMetabolic.map((m) => `- ${m.title}: ${fmtVal(m.details)} [${m.status}]`),
    ];
    const lines = [
      'LAZUverse Personal Hub — MCU Summary',
      `Name: ${fmtVal(hub.displayName)} | Exported: ${todayStr}`,
      '',
      'CLINICAL VITALS',
      ...(vitalLines.length > 0 ? vitalLines : ['- No clinical vitals recorded']),
      '',
      'METABOLIC SUMMARY',
      ...(metabolicLines.length > 0 ? metabolicLines : ['- No metabolic items recorded']),
      '',
      'LAB BIOMARKERS',
      ...(biomarkers.length > 0
        ? biomarkers.map((b) => `- ${b.title}: ${b.details} [${b.status}]`)
        : ['- No lab biomarkers recorded']),
      '',
      'HISTORY & IMMUNIZATIONS',
      ...(historyRecords.length > 0
        ? historyRecords.map((h) => `- ${h.title}: ${h.details} [${h.badgeLabel}]`)
        : ['- No history records recorded']),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'LAZUMed_MCU_Summary.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Downloaded MCU Summary');
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* Collapsible Quick Input Panel */}
      {quickOpen && (
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/80 dark:border-dark-outline-variant p-6 shadow-md">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Quick Health &amp; MCU Input
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Update Clinical Vitals, Metabolic Summary, or add a new MCU marker directly.
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseQuick}
              aria-label="Close quick input"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </header>

          <form
            onSubmit={handleQuickSubmit}
            className={`grid ${
              isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
            } gap-3 items-end`}
          >
            {/* Dropdown 1: Entry Mode (Routine Check vs MCU Result) */}
            <label className={`${isMobilePreview ? '' : 'lg:col-span-6'} flex flex-col gap-1`}>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Check Category
              </span>
              <select
                value={quickMode}
                onChange={(e) => setQuickMode(e.target.value as QuickInputMode)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none"
              >
                <option value="routine">Routine Check (Cek Rutin)</option>
                <option value="mcu">MCU Result (Hasil MCU)</option>
              </select>
            </label>

            {/* Dropdown 2: Specific Check Selector (Settings-driven only) */}
            <label className={`${isMobilePreview ? '' : 'lg:col-span-6'} flex flex-col gap-1`}>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {quickMode === 'routine'
                  ? 'Routine Parameter (Clinical Vitals)'
                  : 'MCU Check Item (Metabolic)'}
              </span>
              {quickMode === 'routine' ? (
                <select
                  value={routineCheck}
                  disabled={customVitals.length === 0}
                  onChange={(e) => setRoutineCheck(e.target.value)}
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none disabled:opacity-60"
                >
                  {customVitals.length === 0 ? (
                    <option value="">Belum ada item — tambahkan di Settings &gt; LAZUMed</option>
                  ) : (
                    customVitals.map((cv) => (
                      <option key={cv.id} value={cv.id}>
                        {cv.title}
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <select
                  value={mcuCheck}
                  disabled={customMetabolic.length === 0}
                  onChange={(e) => setMcuCheck(e.target.value)}
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none disabled:opacity-60"
                >
                  {customMetabolic.length === 0 ? (
                    <option value="">Belum ada item — tambahkan di Settings &gt; LAZUMed</option>
                  ) : (
                    customMetabolic.map((cm) => (
                      <option key={cm.id} value={cm.id}>
                        {cm.title}
                      </option>
                    ))
                  )}
                </select>
              )}
            </label>

            {/* Dynamic Value Input per Check */}
            <label className={`${isMobilePreview ? '' : 'lg:col-span-8'} flex flex-col gap-1`}>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {activeCustomItem ? `${activeCustomItem.title} (Nilai)` : 'Nilai'}
              </span>
              <input
                type="text"
                required
                disabled={!activeCustomItem}
                value={quickValue}
                onChange={(e) => setQuickValue(e.target.value)}
                placeholder={
                  activeCustomItem
                    ? 'Masukkan hasil / nilai pengukuran...'
                    : 'Tambahkan item dulu di Settings → LAZUMed'
                }
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none disabled:opacity-60"
              />
            </label>

            {/* Status Selector */}
            <label className={`${isMobilePreview ? '' : 'lg:col-span-2'} flex flex-col gap-1`}>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Status
              </span>
              <select
                disabled={!activeCustomItem}
                value={quickStatus}
                onChange={(e) => setQuickStatus(e.target.value as MedicalStatus)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none disabled:opacity-60"
              >
                <option value="Normal">Normal</option>
                <option value="Borderline">Borderline</option>
                <option value="Verified">Verified</option>
                <option value="Active">Active</option>
              </select>
            </label>

            <div className={`${isMobilePreview ? '' : 'lg:col-span-2'} flex justify-end`}>
              <button
                type="submit"
                disabled={!activeCustomItem}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  check
                </span>
                <span>Apply</span>
              </button>
            </div>
            {activeCustomItem ? (
              <p
                className={`${
                  isMobilePreview ? '' : 'lg:col-span-12'
                } font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant`}
              >
                Status <strong>{quickStatus}</strong>: {getStatusDesc(quickStatus)}
              </p>
            ) : (
              <p
                className={`${
                  isMobilePreview ? '' : 'lg:col-span-12'
                } font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant`}
              >
                Belum ada item untuk kategori ini. Tambahkan item baru pada menu{' '}
                <strong>Settings → LAZUMed</strong> agar muncul di pilihan dropdown.
              </p>
            )}
          </form>
        </section>
      )}

      <div className={`grid ${gridCols} items-stretch`}>
        {/* Latest MCU Summary Card */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-gradient-to-br from-light-primary-container to-light-primary text-light-on-primary shadow-md flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-col gap-1">
            <h2 className="font-title text-title-lg text-light-on-primary">
              {totalMarkerCount === 0 && historyRecords.length === 0
                ? 'MCU Summary: No Data'
                : attentionCount > 0
                  ? 'MCU Summary: Needs Review'
                  : 'MCU Summary: Normal'}
            </h2>
            <p className="font-body text-body-sm text-light-on-primary-container">
              {totalMarkerCount === 0 && historyRecords.length === 0
                ? 'Ready for your first health check-up entry'
                : `${totalMarkerCount} lab marker${totalMarkerCount === 1 ? '' : 's'} · ${historyRecords.length} history record${historyRecords.length === 1 ? '' : 's'}`}
            </p>
          </header>
          <p className="font-body text-body-md text-light-on-primary-container text-pretty">
            {totalMarkerCount === 0 && historyRecords.length === 0
              ? 'No MCU results or lab biomarkers recorded yet. Use Quick Input or Upload MCU Report to start tracking.'
              : `${totalMarkerCount - attentionCount} of ${totalMarkerCount} recorded markers are in normal range.${
                  attentionCount > 0 ? ` ${attentionCount} item needs follow-up.` : ''
                }`}
          </p>
          <footer className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadMcuSummary}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                download
              </span>
              <span>Download MCU Report</span>
            </button>
          </footer>
        </article>

        {/* Clinical Vitals */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Clinical Vitals
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {hasAnyVitals ? 'Latest recorded vitals' : 'Not recorded yet'}
              </p>
            </div>
            <span
              role="status"
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full ${
                hasAnyVitals
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="font-label text-label-sm">
                {hasAnyVitals ? 'Recorded' : 'Empty'}
              </span>
            </span>
          </header>
          {legacyVitals.length === 0 && customVitals.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No clinical vitals configured yet. Add items in Settings → LAZUMed.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {legacyVitals.map((v) => (
                <div
                  key={v.label}
                  className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                >
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {v.label}
                  </span>
                  <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {v.val}
                  </p>
                </div>
              ))}
              {customVitals.map((cv) => (
                <div
                  key={cv.id}
                  className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                >
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate block">
                    {cv.title}
                  </span>
                  <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {fmtVal(cv.details)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Metabolic Summary */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Metabolic Summary
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Fasting lab panel
              </p>
            </div>
            <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {legacyMetabolic.length + customMetabolic.length} items
            </span>
          </header>
          {legacyMetabolic.length === 0 && customMetabolic.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No metabolic items configured yet. Add items in Settings → LAZUMed.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {legacyMetabolic.map((m) => (
                <li
                  key={m.label}
                  className="flex items-center justify-between p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                >
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {m.label}
                  </span>
                  <span className="font-mono text-mono-md text-on-success-container dark:text-success tabular-nums">
                    {m.val}
                  </span>
                </li>
              ))}
              {customMetabolic.map((cm) => (
                <li
                  key={cm.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                >
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    {cm.title}
                  </span>
                  <span
                    className={`font-mono text-mono-md tabular-nums shrink-0 ${
                      cm.status === 'Borderline'
                        ? 'text-on-warning-container dark:text-warning'
                        : 'text-on-success-container dark:text-success'
                    }`}
                  >
                    {fmtVal(cm.details)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Detailed MCU Lab Biomarkers */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                MCU Lab Biomarkers
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Detailed lab test results &amp; reference ranges
              </p>
            </div>
          </header>

          {biomarkers.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No MCU lab biomarkers recorded yet. Use Quick Input or Upload MCU Report to add lab results.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {biomarkers.map((item) => {
                const isBorderline = item.status === 'Borderline';
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                  >
                    <div>
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {item.title}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {item.details}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full font-label text-label-sm shrink-0 ${
                        isBorderline
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {item.badgeLabel}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Medical Record History */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Medical Record History
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Consultations, vaccines &amp; notes
              </p>
            </div>
          </header>

          {historyRecords.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No medical consultations or immunizations recorded yet.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {historyRecords.map((rec, index) => {
                const circleTone =
                  index === 0
                    ? 'bg-light-primary text-light-on-primary'
                    : index === 1
                      ? 'bg-success text-on-success'
                      : index === 2
                        ? 'bg-light-secondary text-light-on-secondary'
                        : 'bg-light-tertiary text-light-on-tertiary';
                const rightTone =
                  rec.badgeLabel === 'PDF'
                    ? 'font-mono text-mono-md text-light-primary dark:text-dark-primary'
                    : rec.status === 'Verified'
                      ? 'font-label text-label-sm text-on-success-container dark:text-success'
                      : rec.status === 'Active'
                        ? 'font-label text-label-sm text-on-warning-container dark:text-warning'
                        : 'font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant';
                return (
                  <li
                    key={rec.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 ${circleTone}`}
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          {rec.icon}
                        </span>
                      </span>
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {rec.title}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {rec.details}
                        </p>
                      </div>
                    </div>
                    <span className={`${rightTone} shrink-0`}>{rec.badgeLabel}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Status Legend / Keterangan Status MCU & History */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-12 p-4 md:p-5'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-3`}
        >
          <header>
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Keterangan Status Biomarker &amp; History
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Panduan arti label status pada hasil tes lab MCU dan riwayat medis.
            </p>
          </header>
          <div
            className={`grid ${
              isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
            } gap-2.5`}
          >
            {MEDICAL_STATUS_GUIDE.map((item) => {
              const badgeCls =
                item.tone === 'warning'
                  ? 'bg-warning-container text-on-warning-container'
                  : item.tone === 'success'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant';
              return (
                <div
                  key={item.status}
                  className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-1.5"
                >
                  <span
                    className={`self-start px-2.5 py-0.5 rounded-full font-label text-label-sm ${badgeCls}`}
                  >
                    {item.status}
                  </span>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </article>
      </div>

      {/* Add Medical / MCU Record Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="health-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseModal();
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-6 shadow-xl flex flex-col gap-5">
            <header className="flex items-center justify-between">
              <div>
                <h2
                  id="health-modal-title"
                  className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
                >
                  Add Medical / MCU Record
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Log a new lab biomarker, MCU report, or consultation.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close modal"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <form onSubmit={handleRecordSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Record Category
                </span>
                <select
                  value={recCategory}
                  onChange={(e) =>
                    setRecCategory(e.target.value as 'biomarker' | 'history')
                  }
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                >
                  <option value="biomarker">MCU Lab Biomarker</option>
                  <option value="history">Consultation / Vaccine</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Test or Visit Title
                </span>
                <input
                  type="text"
                  required
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  placeholder="e.g., Triglycerides or Annual Eye Exam"
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <label className="sm:col-span-7 flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    {recCategory === 'biomarker' ? 'Result / Reference' : 'Doctor / Clinic'}
                  </span>
                  <input
                    type="text"
                    required
                    value={recDetails}
                    onChange={(e) => setRecDetails(e.target.value)}
                    placeholder={
                      recCategory === 'biomarker'
                        ? 'e.g., 110 mg/dL (Ref: <150)'
                        : 'e.g., dr. Andi · Klinik Medika'
                    }
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none w-full"
                  />
                </label>

                <label className="sm:col-span-5 flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Date
                  </span>
                  <input
                    type="date"
                    required
                    value={recDate}
                    onChange={(e) => setRecDate(e.target.value)}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3 py-2.5 tabular-nums focus:border-light-primary focus:outline-none w-full"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Status
                </span>
                <select
                  value={recStatus}
                  onChange={(e) => setRecStatus(e.target.value as MedicalStatus)}
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                >
                  <option value="Normal">Normal</option>
                  <option value="Borderline">Borderline</option>
                  <option value="Verified">Verified</option>
                  <option value="Done">Done</option>
                  <option value="Active">Active</option>
                </select>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {getStatusDesc(recStatus)}
                </span>
              </label>

              <footer className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseModal}
                  className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  Save Record
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
