import { useEffect, useMemo, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import {
  formatAutoTimestamp,
  MOOD_CATEGORIES,
  MOOD_META_MAP,
} from '../data/defaults';
import type { MoodType, ReflectionEntry } from '../types/lazuverse';

function extractEntryTimestampMs(entry: ReflectionEntry, fallbackIdx: number): number {
  if (typeof entry.createdAtMs === 'number' && entry.createdAtMs > 0) {
    return entry.createdAtMs;
  }
  const idMatch = /^ref-(\d{10,})$/.exec(entry.id);
  if (idMatch) {
    return Number(idMatch[1]);
  }
  const normalized = entry.dateLabel.replace(' · ', ' ');
  const parsed = Date.parse(normalized);
  if (!Number.isNaN(parsed)) {
    return parsed;
  }
  return fallbackIdx;
}

function extractEntryYear(entry: ReflectionEntry, fallbackYear: number): number {
  const ts = extractEntryTimestampMs(entry, 0);
  if (ts > 1_000_000_000_000) {
    const yr = new Date(ts).getFullYear();
    if (yr >= 2000 && yr <= 2100) return yr;
  }
  const match = /\b(20\d{2})\b/.exec(entry.dateLabel);
  if (match) {
    const yr = Number(match[1]);
    if (yr >= 2000 && yr <= 2100) return yr;
  }
  return fallbackYear;
}

function formatShortChartAxis(dateLabel: string): string {
  const parts = dateLabel.split(' · ');
  const datePart = parts[0]?.replace(/,\s*\d{4}$/, '') || dateLabel;
  const timePart = parts[1]?.slice(0, 5);
  return timePart ? `${datePart} ${timePart}` : datePart;
}

export function FeelingHero({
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
          LAZUMind
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Real-time mood tracking, automatic timestamped journaling, custom notes, and trend analytics.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-expanded={quickOpen}
          onClick={onToggleQuick}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-light-primary border border-light-on-primary/30 text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change"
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
            edit_note
          </span>
          <span className="font-label text-label-lg">New Journal Entry</span>
        </button>
      </div>
    </section>
  );
}

export function FeelingView({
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
    user,
    hub,
    reflections,
    todayDateKey,
    updateMoodAndEnergy,
    addReflection,
    updateReflection,
    deleteReflection,
    isMobilePreview,
  } = useLazu();

  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentYear = Number(todayDateKey.slice(0, 4)) || now.getFullYear();
  const [selectedYear, setSelectedYear] = useState<'ALL' | number>(currentYear);
  const prevCurrentYearRef = useRef<number>(currentYear);

  useEffect(() => {
    if (prevCurrentYearRef.current !== currentYear) {
      prevCurrentYearRef.current = currentYear;
      setSelectedYear(currentYear);
    }
  }, [currentYear]);

  // Live check-in + custom note state
  const [selectedMood, setSelectedMood] = useState<MoodType>(hub.activeMood);
  const [draftEnergy, setDraftEnergy] = useState<number>(hub.energyLevel);
  const [customNote, setCustomNote] = useState('');

  // Quick input bar state
  const [quickMood, setQuickMood] = useState<MoodType>(hub.activeMood);
  const [quickEnergy, setQuickEnergy] = useState(String(hub.energyLevel));
  const [quickNote, setQuickNote] = useState('');

  // Modal state
  const [modalMood, setModalMood] = useState<MoodType>(hub.activeMood);
  const [modalEnergy, setModalEnergy] = useState(String(hub.energyLevel));
  const [modalNote, setModalNote] = useState('');

  // Dashboard & journal filter states
  const [rangeFilter, setRangeFilter] = useState<'7' | '14' | 'all'>('7');
  const [chartMode, setChartMode] = useState<'trend' | 'breakdown'>('trend');
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [filterMood, setFilterMood] = useState<MoodType | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMood, setEditMood] = useState<MoodType>('Good');
  const [editEnergy, setEditEnergy] = useState('8');
  const [editNote, setEditNote] = useState('');

  useEffect(() => {
    setSelectedMood(hub.activeMood);
    setDraftEnergy(hub.energyLevel);
    setQuickMood(hub.activeMood);
    setQuickEnergy(String(hub.energyLevel));
  }, [hub.activeMood, hub.energyLevel]);

  const sortedNewestFirst = useMemo(() => {
    return [...reflections].sort((a, b) => {
      const tb = extractEntryTimestampMs(b, 0);
      const ta = extractEntryTimestampMs(a, 0);
      return tb - ta;
    });
  }, [reflections]);

  const { availableYears, yearCounts } = useMemo(() => {
    const counts: Record<number, number> = { [currentYear]: 0 };
    sortedNewestFirst.forEach((entry) => {
      const yr = extractEntryYear(entry, currentYear);
      counts[yr] = (counts[yr] || 0) + 1;
    });
    const years = Object.keys(counts)
      .map(Number)
      .sort((a, b) => b - a);
    return { availableYears: years, yearCounts: counts };
  }, [currentYear, sortedNewestFirst]);

  const yearScopedEntries = useMemo(() => {
    if (selectedYear === 'ALL') return sortedNewestFirst;
    return sortedNewestFirst.filter((entry) => extractEntryYear(entry, currentYear) === selectedYear);
  }, [currentYear, selectedYear, sortedNewestFirst]);

  const yearLabel =
    selectedYear === 'ALL'
      ? 'Semua Tahun'
      : selectedYear === currentYear
        ? `${selectedYear} · Tahun Berjalan`
        : `Arsip ${selectedYear}`;

  const trendEntries = useMemo(() => {
    const chronological = [...yearScopedEntries].reverse();
    if (rangeFilter === '7') return chronological.slice(-7);
    if (rangeFilter === '14') return chronological.slice(-14);
    return chronological;
  }, [rangeFilter, yearScopedEntries]);

  const dashboardStats = useMemo(() => {
    if (trendEntries.length === 0) {
      return {
        avgMoodScore: 0,
        avgEnergy: 0,
        topMood: hub.activeMood,
        positivePct: 0,
        counts: {} as Record<MoodType, number>,
      };
    }
    const counts = MOOD_CATEGORIES.reduce(
      (acc, m) => {
        acc[m.mood] = 0;
        return acc;
      },
      {} as Record<MoodType, number>
    );
    let totalScore = 0;
    let totalEnergy = 0;
    let positiveCount = 0;

    trendEntries.forEach((entry) => {
      const meta = MOOD_META_MAP[entry.mood] || MOOD_META_MAP.Good;
      totalScore += meta.score;
      totalEnergy += entry.energy;
      counts[entry.mood] = (counts[entry.mood] || 0) + 1;
      if (meta.tone === 'positive') positiveCount += 1;
    });

    let topMood: MoodType = trendEntries[trendEntries.length - 1].mood;
    let topCount = -1;
    MOOD_CATEGORIES.forEach((m) => {
      if ((counts[m.mood] || 0) > topCount) {
        topCount = counts[m.mood] || 0;
        topMood = m.mood;
      }
    });

    return {
      avgMoodScore: Math.round((totalScore / trendEntries.length) * 10) / 10,
      avgEnergy: Math.round((totalEnergy / trendEntries.length) * 10) / 10,
      topMood,
      positivePct: Math.round((positiveCount / trendEntries.length) * 100),
      counts,
    };
  }, [hub.activeMood, trendEntries]);

  const inspectedEntry = useMemo(() => {
    if (trendEntries.length === 0) return null;
    if (inspectedId) {
      const found = trendEntries.find((item) => item.id === inspectedId);
      if (found) return found;
    }
    return trendEntries[trendEntries.length - 1];
  }, [inspectedId, trendEntries]);

  const filteredJournal = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearScopedEntries.filter((entry) => {
      if (filterMood !== 'All' && entry.mood !== filterMood) return false;
      if (!q) return true;
      return (
        entry.note.toLowerCase().includes(q) ||
        entry.mood.toLowerCase().includes(q) ||
        entry.dateLabel.toLowerCase().includes(q)
      );
    });
  }, [filterMood, searchQuery, yearScopedEntries]);

  // SVG chart geometry
  const chartGeom = useMemo(() => {
    const width = 640;
    const height = 210;
    const padL = 34;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const count = trendEntries.length;

    const points = trendEntries.map((entry, idx) => {
      const meta = MOOD_META_MAP[entry.mood] || MOOD_META_MAP.Good;
      const x = count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
      const yMood = padT + ((10 - meta.score) / 9) * plotH;
      const yEnergy = padT + ((10 - entry.energy) / 9) * plotH;
      return {
        entry,
        meta,
        x,
        yMood,
        yEnergy,
      };
    });

    const moodPath =
      points.length > 0
        ? points.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.yMood.toFixed(1)}`).join(' ')
        : '';

    const areaPath =
      points.length > 1
        ? `${moodPath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const energyPath =
      points.length > 0
        ? points.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.yEnergy.toFixed(1)}`).join(' ')
        : '';

    return { width, height, padL, padR, padT, padB, plotW, plotH, points, moodPath, areaPath, energyPath };
  }, [trendEntries]);

  const handleLogCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    await addReflection({
      mood: selectedMood,
      energy: draftEnergy,
      note: customNote,
    });
    setCustomNote('');
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const energy = Math.min(10, Math.max(1, Number(quickEnergy) || 8));
    await addReflection({ mood: quickMood, energy, note: quickNote });
    setQuickNote('');
    onCloseQuick();
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalNote.trim()) return;
    const energy = Math.min(10, Math.max(1, Number(modalEnergy) || 8));
    await addReflection({ mood: modalMood, energy, note: modalNote });
    setModalNote('');
    onCloseModal();
  };

  const beginEdit = (entry: ReflectionEntry) => {
    setEditingId(entry.id);
    setEditMood(entry.mood);
    setEditEnergy(String(entry.energy));
    setEditNote(entry.note);
  };

  const saveEdit = async (entry: ReflectionEntry) => {
    if (!editNote.trim()) return;
    await updateReflection(entry.id, {
      dateLabel: entry.dateLabel,
      mood: editMood,
      energy: Math.min(10, Math.max(1, Number(editEnergy) || 8)),
      note: editNote,
    });
    setEditingId(null);
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* Collapsible Quick Check-In Input */}
      {quickOpen && (
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-5 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Quick Mood Log (Auto-Timestamped)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Pick any mood category, energy score, and custom note — timestamped automatically at{' '}
                <span className="font-mono tabular-nums">{formatAutoTimestamp(now)}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseQuick}
              aria-label="Close quick input"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
          <form
            onSubmit={handleQuickSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
          >
            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Mood Category
              </span>
              <select
                value={quickMood}
                onChange={(e) => setQuickMood(e.target.value as MoodType)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none"
              >
                {MOOD_CATEGORIES.map((m) => (
                  <option key={m.mood} value={m.mood}>
                    {m.mood}
                  </option>
                ))}
              </select>
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Energy (1–10)
              </span>
              <input
                type="number"
                min={1}
                max={10}
                required
                value={quickEnergy}
                onChange={(e) => setQuickEnergy(e.target.value)}
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>
            <label className="lg:col-span-5 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Custom Note
              </span>
              <input
                type="text"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="Write a custom note for this check-in..."
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none"
              />
            </label>
            <div className="lg:col-span-2 flex justify-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  check
                </span>
                <span>Log Entry</span>
              </button>
            </div>
          </form>
        </section>
      )}

      <div className={`grid ${gridCols} items-stretch`}>
        {/* Left: Real-Time Mood Tracking & Custom Journal Check-In */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Real-Time Mood Check-In
              </h2>
              <p className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-0.5">
                {formatAutoTimestamp(now)} · {user ? 'Cloud Sync' : 'Local Storage'}
              </p>
            </div>
            <span
              role="status"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${
                MOOD_META_MAP[hub.activeMood]?.badgeCls || 'bg-success-container text-on-success-container'
              }`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                {MOOD_META_MAP[hub.activeMood]?.icon || 'mood'}
              </span>
              <span className="font-label text-label-sm">{hub.activeMood}</span>
            </span>
          </header>

          <form onSubmit={handleLogCheckIn} className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-2">
              {MOOD_CATEGORIES.map((item) => {
                const selected = selectedMood === item.mood;
                return (
                  <button
                    key={item.mood}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedMood(item.mood);
                      void updateMoodAndEnergy(item.mood, draftEnergy);
                    }}
                    className={`flex flex-col items-center gap-1 p-2.5 rounded-[12px] border transition-colors duration-state-change ${
                      selected
                        ? 'bg-light-primary border-light-primary text-light-on-primary shadow-sm'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border-transparent text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[22px] ${
                        selected ? 'text-light-on-primary' : item.idleIconClass
                      }`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="font-label text-label-sm">{item.mood}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Energy Level
                </span>
                <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                  {draftEnergy} / 10
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={draftEnergy}
                aria-label="Adjust energy level"
                onChange={(e) => setDraftEnergy(Number(e.target.value))}
                onMouseUp={() => void updateMoodAndEnergy(selectedMood, draftEnergy)}
                onTouchEnd={() => void updateMoodAndEnergy(selectedMood, draftEnergy)}
                onKeyUp={() => void updateMoodAndEnergy(selectedMood, draftEnergy)}
                className="w-full accent-light-primary cursor-pointer"
              />
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Custom Journal Note
              </span>
              <textarea
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Write what is influencing your mood right now..."
                className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus:border-light-primary focus:outline-none resize-none"
              />
            </label>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                schedule_send
              </span>
              <span>Log Mood &amp; Timestamp</span>
            </button>
          </form>
        </article>

        {/* Right: Mood Trends Visualization Dashboard */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Mood Trends Dashboard
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {yearLabel} · Real-time valence &amp; energy trajectory across your logged entries
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {availableYears.length > 1 && (
                <>
                  <div
                    role="group"
                    aria-label="Pilih tahun tren mood"
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
                  >
                    {availableYears.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        aria-pressed={selectedYear === yr}
                        onClick={() => setSelectedYear(yr)}
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                          selectedYear === yr
                            ? 'bg-light-primary text-light-on-primary shadow-sm'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-pressed={selectedYear === 'ALL'}
                      onClick={() => setSelectedYear('ALL')}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm transition-colors ${
                        selectedYear === 'ALL'
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      All
                    </button>
                  </div>
                  <span className="w-px h-4 bg-light-outline-variant/60 mx-0.5" aria-hidden="true" />
                </>
              )}
              {(['7', '14', 'all'] as const).map((range) => {
                const active = rangeFilter === range;
                const label = range === '7' ? '7 Entries' : range === '14' ? '14 Entries' : 'All';
                return (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setRangeFilter(range)}
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                      active
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
              <span className="w-px h-4 bg-light-outline-variant/60 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setChartMode('trend')}
                className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                  chartMode === 'trend'
                    ? 'bg-light-secondary-container text-light-on-secondary-container'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Timeline
              </button>
              <button
                type="button"
                onClick={() => setChartMode('breakdown')}
                className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                  chartMode === 'breakdown'
                    ? 'bg-light-secondary-container text-light-on-secondary-container'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Categories
              </button>
            </div>
          </header>

          {/* 3-Column KPI Strip */}
          <div
            className={`grid ${
              isMobilePreview ? 'grid-cols-1 gap-2.5' : 'grid-cols-3 gap-3'
            } py-3 border-y border-light-outline-variant/50 dark:border-dark-outline-variant/50`}
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Avg Mood Score
              </span>
              <span className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {dashboardStats.avgMoodScore.toFixed(1)}{' '}
                <span className="font-body text-body-sm text-light-on-surface-variant">/ 10</span>
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Avg Energy
              </span>
              <span className="font-headline text-headline-sm text-light-primary dark:text-dark-primary tabular-nums">
                {dashboardStats.avgEnergy.toFixed(1)}{' '}
                <span className="font-body text-body-sm text-light-on-surface-variant">/ 10</span>
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Dominant Mood
              </span>
              <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {dashboardStats.topMood}{' '}
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  · {trendEntries.length} logs
                </span>
              </span>
            </div>
          </div>

          {trendEntries.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
              <span
                className="material-symbols-outlined text-[32px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                aria-hidden="true"
              >
                insights
              </span>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-sm">
                {reflections.length > 0 && selectedYear !== 'ALL'
                  ? `Belum ada catatan mood pada tahun ${selectedYear}. Pilih tahun lain atau lihat semua tahun.`
                  : 'No mood entries logged yet. Submit your first real-time mood check-in to visualize trends over time.'}
              </p>
              {reflections.length > 0 && selectedYear !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => setSelectedYear('ALL')}
                  className="px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                >
                  Lihat Semua Tahun
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                >
                  Log First Entry
                </button>
              )}
            </div>
          ) : chartMode === 'trend' ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
                    Mood Score
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span className="w-3 h-0.5 bg-success inline-block" />
                    Energy Level
                  </span>
                </div>
                <span className="font-label text-label-sm text-success tabular-nums">
                  {dashboardStats.positivePct}% positive check-ins
                </span>
              </div>

              <div className="w-full overflow-hidden">
                <svg
                  viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label="Mood score and energy level trend chart over time"
                >
                  <defs>
                    <linearGradient id="moodAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {[2, 4, 6, 8, 10].map((tick) => {
                    const y = chartGeom.padT + ((10 - tick) / 9) * chartGeom.plotH;
                    return (
                      <g key={tick}>
                        <line
                          x1={chartGeom.padL}
                          x2={chartGeom.width - chartGeom.padR}
                          y1={y}
                          y2={y}
                          stroke="currentColor"
                          strokeOpacity={0.12}
                          strokeDasharray="3 3"
                        />
                        <text
                          x={chartGeom.padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="10"
                          fill="currentColor"
                          opacity={0.55}
                        >
                          {tick}
                        </text>
                      </g>
                    );
                  })}

                  {chartGeom.areaPath && (
                    <path d={chartGeom.areaPath} fill="url(#moodAreaGrad)" />
                  )}

                  {chartGeom.energyPath && (
                    <path
                      d={chartGeom.energyPath}
                      fill="none"
                      stroke="#34D399"
                      strokeWidth="2.2"
                      strokeDasharray="5 4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {chartGeom.moodPath && (
                    <path
                      d={chartGeom.moodPath}
                      fill="none"
                      stroke="#60A5FA"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {chartGeom.points.map((pt, idx) => {
                    const isActive = inspectedEntry?.id === pt.entry.id;
                    const showLabel =
                      chartGeom.points.length <= 7 ||
                      idx === 0 ||
                      idx === chartGeom.points.length - 1 ||
                      idx % Math.ceil(chartGeom.points.length / 5) === 0;
                    return (
                      <g
                        key={pt.entry.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setInspectedId(pt.entry.id)}
                        onClick={() => setInspectedId(pt.entry.id)}
                      >
                        {isActive && (
                          <circle
                            cx={pt.x}
                            cy={pt.yMood}
                            r={10}
                            fill={pt.meta.hex}
                            fillOpacity={0.2}
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.yEnergy}
                          r={3.5}
                          fill="#34D399"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.yMood}
                          r={isActive ? 6 : 4.5}
                          fill={pt.meta.hex}
                          stroke="#FFFFFF"
                          strokeWidth="2"
                        />
                        {showLabel && (
                          <text
                            x={pt.x}
                            y={chartGeom.height - 10}
                            textAnchor="middle"
                            fontSize="10"
                            fill="currentColor"
                            opacity={isActive ? 0.95 : 0.6}
                          >
                            {formatShortChartAxis(pt.entry.dateLabel)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {inspectedEntry && (
                <div className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                        MOOD_META_MAP[inspectedEntry.mood]?.badgeCls || ''
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        {MOOD_META_MAP[inspectedEntry.mood]?.icon || 'mood'}
                      </span>
                      {inspectedEntry.mood}
                    </span>
                    <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {inspectedEntry.dateLabel}
                    </span>
                  </div>
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                    Score {MOOD_META_MAP[inspectedEntry.mood]?.score ?? 6}/10 · Energy {inspectedEntry.energy}/10
                  </span>
                  <p className="w-full font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">
                    {inspectedEntry.note}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 pt-1">
              {MOOD_CATEGORIES.map((item) => {
                const count = dashboardStats.counts[item.mood] || 0;
                const pct =
                  trendEntries.length > 0 ? Math.round((count / trendEntries.length) * 100) : 0;
                const isFiltered = filterMood === item.mood;
                return (
                  <button
                    key={item.mood}
                    type="button"
                    onClick={() => setFilterMood((prev) => (prev === item.mood ? 'All' : item.mood))}
                    className={`w-full flex items-center gap-3 p-1.5 rounded-[10px] text-left transition-colors ${
                      isFiltered
                        ? 'bg-light-surface-container dark:bg-dark-surface-container'
                        : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container/60'
                    }`}
                  >
                    <div className="w-28 shrink-0 flex items-center gap-2">
                      <span className={`material-symbols-outlined text-[18px] ${item.idleIconClass}`} aria-hidden="true">
                        {item.icon}
                      </span>
                      <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                        {item.mood}
                      </span>
                    </div>
                    <div className="flex-1 h-2.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${item.barCls}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-16 text-right font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                      {count} ({pct}%)
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </article>

        {/* Bottom: Searchable, Filterable Mood Journal History */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-12 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col gap-4`}
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Mood Journal &amp; Custom Notes ({filteredJournal.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {yearLabel} · Every check-in is logged with an automatic timestamp and persisted locally or in cloud sync
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <div className="relative flex-1 md:w-64">
                <span
                  className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes or dates..."
                  aria-label="Search mood journal notes"
                  className="w-full rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm pl-9 pr-3 py-1.5 focus:border-light-primary focus:outline-none"
                />
              </div>
              <select
                value={filterMood}
                onChange={(e) => setFilterMood(e.target.value as MoodType | 'All')}
                aria-label="Filter journal by mood category"
                className="rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm px-3 py-1.5 focus:border-light-primary focus:outline-none"
              >
                <option value="All">All Moods</option>
                {MOOD_CATEGORIES.map((m) => (
                  <option key={m.mood} value={m.mood}>
                    {m.mood}
                  </option>
                ))}
              </select>
            </div>
          </header>

          {/* Year Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
              Tahun:
            </span>
            <div
              role="group"
              aria-label="Filter jurnal mood berdasarkan tahun"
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
                Semua Tahun ({sortedNewestFirst.length})
              </button>
            </div>
          </div>

          {filteredJournal.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-center border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {reflections.length > 0 && selectedYear !== 'ALL' && filterMood === 'All' && !searchQuery
                  ? `Belum ada jurnal mood pada tahun ${selectedYear}.`
                  : 'No journal entries match the current filter.'}
              </p>
              {(filterMood !== 'All' || searchQuery || (selectedYear !== 'ALL' && reflections.length > 0)) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterMood('All');
                    setSearchQuery('');
                    if (selectedYear !== 'ALL' && yearScopedEntries.length === 0) {
                      setSelectedYear('ALL');
                    }
                  }}
                  className="px-4 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary"
                >
                  {selectedYear !== 'ALL' && yearScopedEntries.length === 0
                    ? 'Lihat Semua Tahun'
                    : 'Clear Filters'}
                </button>
              )}
            </div>
          ) : (
            <div
              className={`grid ${
                isMobilePreview ? 'grid-cols-1 gap-3' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
              }`}
            >
              {filteredJournal.map((entry) => {
                const meta = MOOD_META_MAP[entry.mood] || MOOD_META_MAP.Good;
                const isEditing = editingId === entry.id;
                return (
                  <div
                    key={entry.id}
                    className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {entry.dateLabel}
                        </span>
                        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          Energy {entry.energy}/10 · Score {meta.score}/10
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 ${meta.badgeCls}`}
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          {meta.icon}
                        </span>
                        {entry.mood}
                      </span>
                    </div>

                    {isEditing ? (
                      <div className="flex flex-col gap-2">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={editMood}
                            onChange={(e) => setEditMood(e.target.value as MoodType)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-1.5"
                          >
                            {MOOD_CATEGORIES.map((m) => (
                              <option key={m.mood} value={m.mood}>
                                {m.mood}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={editEnergy}
                            onChange={(e) => setEditEnergy(e.target.value)}
                            className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-1.5 tabular-nums"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          className="rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-2.5 py-1.5 resize-none"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1 rounded-full border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void saveEdit(entry)}
                            className="px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface text-pretty">
                          {entry.note}
                        </p>
                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-light-outline-variant/30 dark:border-dark-outline-variant/30">
                          <button
                            type="button"
                            onClick={() => beginEdit(entry)}
                            className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              edit
                            </span>
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteReflection(entry.id)}
                            className="inline-flex items-center gap-1 font-label text-label-sm text-light-error dark:text-dark-error hover:underline"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              delete
                            </span>
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>

      {/* New Journal Entry Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reflection-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseModal();
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-6 shadow-xl flex flex-col gap-5">
            <header className="flex items-center justify-between">
              <div>
                <h2
                  id="reflection-modal-title"
                  className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
                >
                  New Mood Journal Entry
                </h2>
                <p className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  Auto-timestamp: {formatAutoTimestamp(now)}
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

            <form onSubmit={handleModalSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Mood Category
                  </span>
                  <select
                    value={modalMood}
                    onChange={(e) => setModalMood(e.target.value as MoodType)}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                  >
                    {MOOD_CATEGORIES.map((m) => (
                      <option key={m.mood} value={m.mood}>
                        {m.mood}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Energy (1–10)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={modalEnergy}
                    onChange={(e) => setModalEnergy(e.target.value)}
                    className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Custom Journal Note
                </span>
                <textarea
                  rows={3}
                  required
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="What energized or challenged you?"
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                />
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
                  Save Journal Entry
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
