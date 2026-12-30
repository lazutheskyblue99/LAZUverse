import { useEffect, useMemo, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import { formatAutoTimestamp, getLocalDateKey } from '../data/defaults';
import type { ActivityHistoryEntry, ActivityModule, ModuleId } from '../types/lazuverse';

const MODULE_META: Record<
  ActivityModule,
  {
    label: string;
    icon: string;
    targetModule: ModuleId;
    badgeCls: string;
    iconWrapCls: string;
  }
> = {
  LAZUFit: {
    label: 'LAZUFit',
    icon: 'fitness_center',
    targetModule: 'fit',
    badgeCls: 'bg-light-primary/15 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary',
    iconWrapCls: 'bg-light-primary/12 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary',
  },
  LAZUEat: {
    label: 'LAZUEat',
    icon: 'restaurant',
    targetModule: 'eat',
    badgeCls: 'bg-success-container text-on-success-container',
    iconWrapCls: 'bg-success-container text-on-success-container',
  },
  LAZUMed: {
    label: 'LAZUMed',
    icon: 'monitor_heart',
    targetModule: 'med',
    badgeCls: 'bg-warning-container text-on-warning-container',
    iconWrapCls: 'bg-warning-container text-on-warning-container',
  },
  LAZUMind: {
    label: 'LAZUMind',
    icon: 'mood',
    targetModule: 'mind',
    badgeCls:
      'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-surface-container-high dark:text-dark-on-surface',
    iconWrapCls:
      'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-surface-container-high dark:text-dark-on-surface',
  },
};

function formatGroupDate(dateKey: string, todayKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dateObj = new Date(y, m - 1, d);
  const formatted = dateObj.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  if (dateKey === todayKey) return `Hari Ini · ${formatted}`;
  const yesterdayObj = new Date();
  yesterdayObj.setDate(yesterdayObj.getDate() - 1);
  if (dateKey === getLocalDateKey(yesterdayObj)) return `Kemarin · ${formatted}`;
  return formatted;
}

export function HistoryHero() {
  const { activityHistory, isMobilePreview, todayDateKey } = useLazu();
  const [liveClock, setLiveClock] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setLiveClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentYear = Number(todayDateKey.slice(0, 4)) || liveClock.getFullYear();
  const currentYearCount = activityHistory.filter((e) =>
    e.dateKey.startsWith(`${currentYear}-`)
  ).length;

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
          History
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Riwayat tahun berjalan ({currentYear}) dan arsip tahun sebelumnya tercatat otomatis secara realtime.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-sm">
          <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
            schedule
          </span>
          <span className="font-mono text-label-md tabular-nums whitespace-nowrap">
            {formatAutoTimestamp(liveClock)}
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            history
          </span>
          <span className="font-label text-label-md tabular-nums whitespace-nowrap">
            {currentYear}: {currentYearCount} Aktivitas
          </span>
        </div>
      </div>
    </section>
  );
}

export function HistoryView() {
  const {
    activityHistory,
    deleteActivityEntry,
    clearActivityHistory,
    setActiveModule,
    hub,
    isMobilePreview,
    todayDateKey,
  } = useLazu();

  const todayKey = todayDateKey;
  const currentYear = Number(todayKey.slice(0, 4)) || new Date().getFullYear();

  const [moduleFilter, setModuleFilter] = useState<'ALL' | ActivityModule>('ALL');
  const [yearFilter, setYearFilter] = useState<'ALL' | number>(currentYear);
  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const prevCurrentYearRef = useRef<number>(currentYear);

  // Automatically follow the new running year in real time when Jan 1 arrives
  useEffect(() => {
    if (prevCurrentYearRef.current !== currentYear) {
      prevCurrentYearRef.current = currentYear;
      setYearFilter(currentYear);
    }
  }, [currentYear]);

  const { availableYears, yearCounts } = useMemo(() => {
    const counts = new Map<number, number>();
    counts.set(currentYear, 0);
    for (const entry of activityHistory) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)) {
        const yr = Number(entry.dateKey.slice(0, 4));
        if (yr >= 2000 && yr <= 2100) {
          counts.set(yr, (counts.get(yr) ?? 0) + 1);
        }
      }
    }
    const years = Array.from(counts.keys()).sort((a, b) => b - a);
    return { availableYears: years, yearCounts: counts };
  }, [activityHistory, currentYear]);

  const yearScopedEntries = useMemo(() => {
    if (yearFilter === 'ALL') return activityHistory;
    const prefix = `${yearFilter}-`;
    return activityHistory.filter((entry) => entry.dateKey.startsWith(prefix));
  }, [activityHistory, yearFilter]);

  const moduleCounts = useMemo(() => {
    const counts: Record<ActivityModule, number> = {
      LAZUFit: 0,
      LAZUEat: 0,
      LAZUMed: 0,
      LAZUMind: 0,
    };
    const latest: Partial<Record<ActivityModule, string>> = {};
    for (const entry of yearScopedEntries) {
      if (entry.module in counts) {
        counts[entry.module] += 1;
        if (!latest[entry.module]) {
          latest[entry.module] = entry.timeLabel;
        }
      }
    }
    return { counts, latest };
  }, [yearScopedEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return yearScopedEntries
      .filter((entry) => {
        if (moduleFilter !== 'ALL' && entry.module !== moduleFilter) return false;
        if (dateFilter && entry.dateKey !== dateFilter) return false;
        if (q) {
          const hay = `${entry.module} ${entry.action} ${entry.title} ${entry.details} ${entry.timeLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.timestampMs - a.timestampMs);
  }, [dateFilter, moduleFilter, searchText, yearScopedEntries]);

  const groupedEntries = useMemo(() => {
    const map = new Map<string, ActivityHistoryEntry[]>();
    for (const entry of filteredEntries) {
      const list = map.get(entry.dateKey);
      if (list) {
        list.push(entry);
      } else {
        map.set(entry.dateKey, [entry]);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredEntries]);

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1 flex flex-col gap-5`}
    >
      {/* 4 Module Activity Counters */}
      <section
        className={`grid ${
          isMobilePreview ? 'grid-cols-2 gap-3' : 'grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5'
        }`}
      >
        {(['LAZUFit', 'LAZUEat', 'LAZUMed', 'LAZUMind'] as ActivityModule[]).map((mod) => {
          const meta = MODULE_META[mod];
          const isSelected = moduleFilter === mod;
          const count = moduleCounts.counts[mod];
          const lastLabel = moduleCounts.latest[mod];
          return (
            <button
              key={mod}
              type="button"
              onClick={() => setModuleFilter((prev) => (prev === mod ? 'ALL' : mod))}
              className={`text-left rounded-xl p-4 md:p-5 border transition-colors shadow-sm flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/60 dark:border-dark-outline-variant/60 hover:border-light-primary/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="font-title text-title-md">{meta.label}</span>
                <span
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-full ${
                    isSelected
                      ? 'bg-light-surface-container-lowest/20 text-light-on-primary'
                      : meta.iconWrapCls
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {meta.icon}
                  </span>
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-headline text-headline-lg tabular-nums">{count}</span>
                <span
                  className={`font-body text-body-sm truncate ${
                    isSelected
                      ? 'text-light-on-primary/85'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {mod === 'LAZUEat'
                    ? `Hari ini: ${hub.waterLiters}L air`
                    : lastLabel
                      ? `Terakhir: ${lastLabel.split('·')[1]?.trim() || lastLabel}`
                      : 'Belum ada aktivitas'}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Filter & Search Bar */}
      <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-4 md:p-5 shadow-sm flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setModuleFilter('ALL')}
              className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors ${
                moduleFilter === 'ALL'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container'
              }`}
            >
              Semua ({yearScopedEntries.length})
            </button>
            {(['LAZUFit', 'LAZUEat', 'LAZUMed', 'LAZUMind'] as ActivityModule[]).map((mod) => (
              <button
                key={mod}
                type="button"
                onClick={() => setModuleFilter(mod)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors ${
                  moduleFilter === mod
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {MODULE_META[mod].icon}
                </span>
                <span>{mod}</span>
              </button>
            ))}
          </div>

          {activityHistory.length > 0 && (
            <div className="flex items-center gap-2">
              {!confirmClearOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error font-label text-label-sm hover:bg-light-error-container/40 transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    delete_sweep
                  </span>
                  <span>Bersihkan Riwayat</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await clearActivityHistory();
                      setConfirmClearOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full bg-light-error text-light-on-error font-label text-label-sm"
                  >
                    Ya, Hapus Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearOpen(false)}
                    className="px-3 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
          <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              calendar_month
            </span>
            <span>Tahun:</span>
          </span>
          {availableYears.map((yr) => {
            const count = yearCounts.get(yr) ?? 0;
            const active = yearFilter === yr;
            return (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setYearFilter(yr);
                  if (dateFilter && !dateFilter.startsWith(`${yr}-`)) {
                    setDateFilter('');
                  }
                }}
                aria-pressed={active}
                className={`px-3 py-1 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container'
                }`}
              >
                {yr === currentYear ? `${yr} · Tahun Ini` : yr} ({count})
              </button>
            );
          })}
          {availableYears.length > 1 && (
            <button
              type="button"
              onClick={() => setYearFilter('ALL')}
              aria-pressed={yearFilter === 'ALL'}
              className={`px-3 py-1 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                yearFilter === 'ALL'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container'
              }`}
            >
              Semua Tahun ({activityHistory.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-6 relative">
            <span
              className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Cari aktivitas, workout, menu makan, MCU, atau mood..."
              aria-label="Cari riwayat aktivitas"
              className="w-full pl-9 pr-3 py-2 rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm focus:border-light-primary focus:outline-none"
            />
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                const next = e.target.value;
                setDateFilter(next);
                if (next && /^\d{4}-\d{2}-\d{2}$/.test(next)) {
                  const yr = Number(next.slice(0, 4));
                  if (yr >= 2000 && yr <= 2100) {
                    setYearFilter(yr);
                  }
                }
              }}
              aria-label="Filter tanggal"
              className="w-full px-3 py-2 rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm tabular-nums focus:border-light-primary focus:outline-none"
            />
          </div>

          <div className="md:col-span-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (dateFilter === todayKey) {
                  setDateFilter('');
                } else {
                  setYearFilter(currentYear);
                  setDateFilter(todayKey);
                }
              }}
              className={`w-full px-3 py-2 rounded-[12px] font-label text-label-sm border transition-colors ${
                dateFilter === todayKey
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low'
              }`}
            >
              {dateFilter === todayKey ? 'Semua Tgl' : 'Hari Ini'}
            </button>
          </div>
        </div>
      </section>

      {/* Activity Timeline */}
      {groupedEntries.length === 0 ? (
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-8 shadow-sm text-center flex flex-col items-center gap-3">
          <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
              history
            </span>
          </span>
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Belum ada catatan aktivitas
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 max-w-md">
              Setiap input di LAZUFit, LAZUEat (termasuk +250ml Water &amp; rekap harian saat ganti tanggal), LAZUMed, dan LAZUMind akan otomatis tercatat di sini secara real-time.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 mt-1">
            {(['LAZUFit', 'LAZUEat', 'LAZUMed', 'LAZUMind'] as ActivityModule[]).map((mod) => (
              <button
                key={mod}
                type="button"
                onClick={() => setActiveModule(MODULE_META[mod].targetModule)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {MODULE_META[mod].icon}
                </span>
                <span>Buka {mod}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-5">
          {groupedEntries.map(([dateKey, entries]) => (
            <section
              key={dateKey}
              className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-4 md:p-6 shadow-sm flex flex-col gap-3.5"
            >
              <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/40">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary"
                    aria-hidden="true"
                  >
                    calendar_today
                  </span>
                  <h2 className="font-title text-title-md md:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    {formatGroupDate(dateKey, todayKey)}
                  </h2>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm tabular-nums">
                  {entries.length} log
                </span>
              </header>

              <ul className="flex flex-col gap-2.5">
                {entries.map((entry) => {
                  const meta = MODULE_META[entry.module] || MODULE_META.LAZUFit;
                  return (
                    <li
                      key={entry.id}
                      className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 mt-0.5 ${meta.iconWrapCls}`}
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            {meta.icon}
                          </span>
                        </span>
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full font-label text-label-sm ${meta.badgeCls}`}>
                              {meta.label}
                            </span>
                            <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                              {entry.action}
                            </span>
                          </div>
                          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                            {entry.title}
                          </p>
                          {entry.details && (
                            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {entry.details}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pl-12 sm:pl-0">
                        <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                          {entry.timeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveModule(meta.targetModule)}
                          title={`Buka ${meta.label}`}
                          aria-label={`Buka ${meta.label}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-primary dark:text-dark-primary hover:bg-light-primary hover:text-light-on-primary transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            north_east
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteActivityEntry(entry.id)}
                          title="Hapus riwayat ini"
                          aria-label="Hapus riwayat ini"
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-error-container hover:text-light-on-error-container transition-colors"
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
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
