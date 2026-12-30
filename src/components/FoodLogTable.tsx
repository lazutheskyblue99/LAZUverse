import { useMemo, useState } from 'react';
import { formatShortDateFromKey, getLocalDateKey, parseLocalDateKey } from '../data/defaults';
import type { FoodLogEntry } from '../types/lazuverse';

interface FoodLogTableProps {
  entries: FoodLogEntry[];
  selectedDate: string;
  onChangeDate: (dateKey: string) => void;
  todayKey: string;
  isMobilePreview: boolean;
  daySummaryTotals: { calories: number; protein: number; carbs: number; fats: number };
  onUpdateEntry: (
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
  onDeleteEntry: (entryId: string) => Promise<void>;
  onSyncTotalsFromLogs: (dateKey: string) => Promise<void>;
}

const CONFIDENCE_STYLES: Record<
  FoodLogEntry['confidence'],
  { label: string; className: string }
> = {
  tinggi: {
    label: 'Tinggi',
    className: 'bg-success-container text-on-success-container',
  },
  sedang: {
    label: 'Sedang',
    className:
      'bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary',
  },
  perkiraan: {
    label: 'Perkiraan',
    className: 'bg-warning-container text-on-warning-container',
  },
};

function shiftDateKey(dateKey: string, days: number): string {
  const dt = parseLocalDateKey(dateKey);
  if (!dt) return dateKey;
  dt.setDate(dt.getDate() + days);
  return getLocalDateKey(dt);
}

function getMealPeriodLabel(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '';
  const hour = new Date(timestampMs).getHours();
  if (hour >= 4 && hour < 11) return 'Pagi';
  if (hour >= 11 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 18) return 'Sore';
  return 'Malam';
}

function formatTimeHm(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '—';
  return new Date(timestampMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatDateFromMs(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '';
  return new Date(timestampMs).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatFullWeekdayDate(dateKey: string): string {
  const dt = parseLocalDateKey(dateKey);
  if (!dt) return dateKey;
  return dt.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function FoodLogTable({
  entries,
  selectedDate,
  onChangeDate,
  todayKey,
  isMobilePreview,
  daySummaryTotals,
  onUpdateEntry,
  onDeleteEntry,
  onSyncTotalsFromLogs,
}: FoodLogTableProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [syncingTotals, setSyncingTotals] = useState(false);

  const [editDate, setEditDate] = useState(selectedDate);
  const [editName, setEditName] = useState('');
  const [editPortion, setEditPortion] = useState('');
  const [editCal, setEditCal] = useState('0');
  const [editPro, setEditPro] = useState('0');
  const [editCarb, setEditCarb] = useState('0');
  const [editFat, setEditFat] = useState('0');
  const [editSource, setEditSource] = useState('');

  const dayEntries = useMemo(
    () =>
      entries
        .filter((e) => e.dateKey === selectedDate)
        .sort((a, b) => a.loggedAtMs - b.loggedAtMs),
    [entries, selectedDate]
  );

  const dayTotals = useMemo(
    () =>
      dayEntries.reduce(
        (acc, e) => ({
          calories: acc.calories + e.calories,
          protein: acc.protein + e.protein,
          carbs: acc.carbs + e.carbs,
          fats: acc.fats + e.fats,
        }),
        { calories: 0, protein: 0, carbs: 0, fats: 0 }
      ),
    [dayEntries]
  );

  const hasTotalMismatch =
    dayEntries.length > 0 &&
    (dayTotals.calories !== daySummaryTotals.calories ||
      dayTotals.protein !== daySummaryTotals.protein ||
      dayTotals.carbs !== daySummaryTotals.carbs ||
      dayTotals.fats !== daySummaryTotals.fats);

  const recentLoggedDates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      if (!e.dateKey) continue;
      counts.set(e.dateKey, (counts.get(e.dateKey) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 6);
  }, [entries]);

  const openEdit = (item: FoodLogEntry) => {
    setEditingId(item.id);
    setEditDate(item.dateKey);
    setEditName(item.name);
    setEditPortion(item.portion);
    setEditCal(String(item.calories));
    setEditPro(String(item.protein));
    setEditCarb(String(item.carbs));
    setEditFat(String(item.fats));
    setEditSource(item.sourceNote);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const handleSaveEdit = async (item: FoodLogEntry) => {
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      const nextDate = editDate && /^\d{4}-\d{2}-\d{2}$/.test(editDate) ? editDate : item.dateKey;
      await onUpdateEntry(item.id, {
        dateKey: nextDate,
        name: editName.trim() || item.name,
        portion: editPortion.trim() || '1 porsi',
        calories: Number(editCal) || 0,
        protein: Number(editPro) || 0,
        carbs: Number(editCarb) || 0,
        fats: Number(editFat) || 0,
        sourceNote: editSource.trim(),
      });
      setEditingId(null);
      if (nextDate !== selectedDate) {
        onChangeDate(nextDate);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeleteEntry(id);
      if (editingId === id) setEditingId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSyncTotals = async () => {
    if (syncingTotals) return;
    setSyncingTotals(true);
    try {
      await onSyncTotalsFromLogs(selectedDate);
    } finally {
      setSyncingTotals(false);
    }
  };

  const canGoNext = selectedDate < todayKey;

  return (
    <article
      className={`${
        isMobilePreview ? 'order-8 p-4' : 'order-8 lg:col-span-12 p-5 md:p-6'
      } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
    >
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Log Makanan Harian (AI Agent)
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {formatFullWeekdayDate(selectedDate)} ·{' '}
              <span className="tabular-nums font-medium text-light-on-surface dark:text-dark-on-surface">
                {dayEntries.length} item
              </span>
              {dayEntries.length > 0 && (
                <span className="tabular-nums">
                  {' '}
                  · Akumulasi {dayTotals.calories.toLocaleString('en-US')} kcal
                </span>
              )}
            </p>
          </div>

          {/* Date Selector Controls right above table */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateKey(selectedDate, -1))}
              aria-label="Hari sebelumnya"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                chevron_left
              </span>
            </button>

            <input
              type="date"
              max={todayKey}
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  setEditingId(null);
                  onChangeDate(e.target.value);
                }
              }}
              aria-label="Pilih tanggal log makanan"
              className="rounded-full border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-1.5 focus:border-light-primary focus:outline-none"
            />

            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => {
                const next = shiftDateKey(selectedDate, 1);
                setEditingId(null);
                onChangeDate(next > todayKey ? todayKey : next);
              }}
              aria-label="Hari berikutnya"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                chevron_right
              </span>
            </button>

            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  onChangeDate(todayKey);
                }}
                className="px-3 py-1.5 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-primary/20 transition-colors"
              >
                Hari Ini
              </button>
            )}
          </div>
        </div>

        {/* Quick date chips for days that have logged food items */}
        {recentLoggedDates.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-label text-[11px] text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80 mr-0.5">
              Tanggal tercatat:
            </span>
            {recentLoggedDates.map(([dateKey, count]) => {
              const isSelected = dateKey === selectedDate;
              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    onChangeDate(dateKey);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-[12px] transition-colors tabular-nums ${
                    isSelected
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary hover:text-light-primary'
                  }`}
                >
                  <span>{formatShortDateFromKey(dateKey)}</span>
                  <span
                    className={`text-[10px] ${
                      isSelected ? 'text-light-on-primary/80' : 'text-light-on-surface-variant/70'
                    }`}
                  >
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {dayEntries.length === 0 ? (
        <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container p-6 text-center flex flex-col items-center gap-1.5">
          <span
            className="material-symbols-outlined text-[24px] text-light-on-surface-variant/60"
            aria-hidden="true"
          >
            receipt_long
          </span>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Belum ada log makanan dari AI Agent pada{' '}
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              {formatShortDateFromKey(selectedDate)}
            </span>
            .
          </p>
          <p className="font-body text-[12px] text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80">
            Input terpisah di pagi, siang, sore, maupun malam pada tanggal yang sama akan otomatis diakumulasikan di tabel ini.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[12px] border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
          <table className="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-[11px] uppercase tracking-wider">
                <th className="py-2.5 px-3 w-[124px]">Waktu Input</th>
                <th className="py-2.5 px-3">Makanan / Minuman</th>
                <th className="py-2.5 px-3 text-right w-[100px]">Kalori</th>
                <th className="py-2.5 px-3 text-right w-[86px]">Protein</th>
                <th className="py-2.5 px-3 text-right w-[86px]">Carbs</th>
                <th className="py-2.5 px-3 text-right w-[82px]">Fats</th>
                <th className="py-2.5 px-3 text-center w-[96px]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/35 dark:divide-dark-outline-variant/35 bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
              {dayEntries.map((item) => {
                const conf = CONFIDENCE_STYLES[item.confidence];
                const isDeleting = deletingId === item.id;
                const isEditing = editingId === item.id;
                const periodLabel = getMealPeriodLabel(item.loggedAtMs);

                if (isEditing) {
                  return (
                    <tr
                      key={item.id}
                      className="bg-light-primary/[0.04] dark:bg-dark-primary/[0.08]"
                    >
                      <td colSpan={7} className="p-3">
                        <div className="grid grid-cols-2 md:grid-cols-12 gap-2.5 items-end">
                          <label className="col-span-2 md:col-span-2 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              Tanggal Log
                            </span>
                            <input
                              type="date"
                              max={todayKey}
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2.5 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>
                          <label className="col-span-2 md:col-span-3 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              Nama Makanan / Minuman
                            </span>
                            <input
                              type="text"
                              maxLength={120}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2.5 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>
                          <label className="col-span-2 md:col-span-2 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              Porsi
                            </span>
                            <input
                              type="text"
                              maxLength={80}
                              value={editPortion}
                              onChange={(e) => setEditPortion(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2.5 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>
                          <label className="col-span-1 md:col-span-2 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              Kalori (kcal)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={5000}
                              value={editCal}
                              onChange={(e) => setEditCal(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2.5 py-1.5 font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>
                          <label className="col-span-1 md:col-span-1 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              P (g)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={editPro}
                              onChange={(e) => setEditPro(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2 py-1.5 font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>
                          <label className="col-span-1 md:col-span-1 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              C (g)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={editCarb}
                              onChange={(e) => setEditCarb(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2 py-1.5 font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>
                          <label className="col-span-1 md:col-span-1 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              F (g)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={editFat}
                              onChange={(e) => setEditFat(e.target.value)}
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2 py-1.5 font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>

                          <label className="col-span-2 md:col-span-8 flex flex-col gap-1">
                            <span className="font-label text-[11px] text-light-on-surface-variant">
                              Sumber / Catatan (opsional)
                            </span>
                            <input
                              type="text"
                              maxLength={120}
                              value={editSource}
                              onChange={(e) => setEditSource(e.target.value)}
                              placeholder="Mis. TKPI Kemenkes RI / label kemasan"
                              className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low px-2.5 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                            />
                          </label>

                          <div className="col-span-2 md:col-span-4 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={cancelEdit}
                              disabled={savingEdit}
                              className="px-3 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:bg-light-surface-container"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void handleSaveEdit(item)}
                              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-60"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                check
                              </span>
                              <span>{savingEdit ? 'Menyimpan...' : 'Simpan'}</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container/50 transition-colors"
                  >
                    <td className="py-3 px-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface tabular-nums">
                          {formatTimeHm(item.loggedAtMs)}
                        </span>
                        {periodLabel && (
                          <span className="font-label text-[10px] text-light-primary dark:text-dark-primary">
                            {periodLabel}
                          </span>
                        )}
                      </div>
                      <p className="font-body text-[11px] text-light-on-surface-variant/85 dark:text-dark-on-surface-variant/85 tabular-nums mt-0.5">
                        {formatDateFromMs(item.loggedAtMs)}
                      </p>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-title text-[14px] text-light-on-surface dark:text-dark-on-surface">
                          {item.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full font-label text-[10px] leading-none ${conf.className}`}
                        >
                          {conf.label}
                        </span>
                      </div>
                      <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                        {item.portion}
                        {item.sourceNote ? ` · ${item.sourceNote}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-title text-[14px] text-light-on-surface dark:text-dark-on-surface tabular-nums align-top whitespace-nowrap">
                      {item.calories.toLocaleString('en-US')}{' '}
                      <span className="font-body text-[11px] text-light-on-surface-variant">kcal</span>
                    </td>
                    <td className="py-3 px-3 text-right font-body text-body-sm text-on-success-container dark:text-success tabular-nums align-top whitespace-nowrap">
                      {item.protein}g
                    </td>
                    <td className="py-3 px-3 text-right font-body text-body-sm text-light-primary dark:text-dark-primary tabular-nums align-top whitespace-nowrap">
                      {item.carbs}g
                    </td>
                    <td className="py-3 px-3 text-right font-body text-body-sm text-light-tertiary dark:text-dark-tertiary tabular-nums align-top whitespace-nowrap">
                      {item.fats}g
                    </td>
                    <td className="py-3 px-3 text-center align-top">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit ${item.name}`}
                          title="Edit item & sesuaikan total harian"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-light-primary/10 hover:text-light-primary transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            edit
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(item.id)}
                          aria-label={`Hapus ${item.name}`}
                          title="Hapus & kurangi dari total harian"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-error-container/60 hover:text-error transition-colors disabled:opacity-40"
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
            <tfoot>
              <tr className="bg-light-surface-container-low dark:bg-dark-surface-container border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 font-title text-[14px] text-light-on-surface dark:text-dark-on-surface">
                <td colSpan={2} className="py-2.5 px-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      Total ({dayEntries.length} item · {formatShortDateFromKey(selectedDate)})
                    </span>
                    {hasTotalMismatch && (
                      <button
                        type="button"
                        disabled={syncingTotals}
                        onClick={() => void handleSyncTotals()}
                        className="px-2.5 py-0.5 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-[11px] hover:bg-light-primary/20 transition-colors disabled:opacity-50"
                        title={`Total harian saat ini ${daySummaryTotals.calories} kcal, berbeda dari jumlah tabel`}
                      >
                        {syncingTotals
                          ? 'Menyelaraskan...'
                          : `Selaraskan Total (saat ini ${daySummaryTotals.calories.toLocaleString('en-US')} kcal)`}
                      </button>
                    )}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                  {dayTotals.calories.toLocaleString('en-US')}{' '}
                  <span className="font-body text-[11px] text-light-on-surface-variant">kcal</span>
                </td>
                <td className="py-2.5 px-3 text-right text-on-success-container dark:text-success tabular-nums whitespace-nowrap">
                  {dayTotals.protein}g
                </td>
                <td className="py-2.5 px-3 text-right text-light-primary dark:text-dark-primary tabular-nums whitespace-nowrap">
                  {dayTotals.carbs}g
                </td>
                <td className="py-2.5 px-3 text-right text-light-tertiary dark:text-dark-tertiary tabular-nums whitespace-nowrap">
                  {dayTotals.fats}g
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </article>
  );
}
