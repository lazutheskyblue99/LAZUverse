import { useEffect, useMemo, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import type { ModuleId } from '../types/lazuverse';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
}

interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  module: ModuleId;
  moduleLabel: string;
  icon: string;
}

export function SearchModal({ open, onClose }: SearchModalProps) {
  const {
    setActiveModule,
    workouts,
    gymPlans,
    medicalRecords,
    reflections,
    activityHistory,
  } = useLazu();
  const [queryText, setQueryText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQueryText('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allHits = useMemo<SearchHit[]>(() => {
    const moduleEntries: SearchHit[] = [
      {
        id: 'mod-overview',
        title: 'Overview Dashboard',
        subtitle: 'Wellness summary, expense link & reminders',
        module: 'overview',
        moduleLabel: 'Overview',
        icon: 'dashboard',
      },
      {
        id: 'mod-fit',
        title: 'LAZUFit · Fitness Tracker',
        subtitle: 'Training volume, splits & weekly gym reminders',
        module: 'fit',
        moduleLabel: 'LAZUFit',
        icon: 'fitness_center',
      },
      {
        id: 'mod-eat',
        title: 'LAZUEat · Diet & Hydration',
        subtitle: 'Daily calories, protein/carbs/fats & hydration',
        module: 'eat',
        moduleLabel: 'LAZUEat',
        icon: 'restaurant',
      },
      {
        id: 'mod-med',
        title: 'LAZUMed · Medical & MCU',
        subtitle: 'Clinical vitals, lab biomarkers & MCU records',
        module: 'med',
        moduleLabel: 'LAZUMed',
        icon: 'monitor_heart',
      },
      {
        id: 'mod-mind',
        title: 'LAZUMind · Mood & Reflections',
        subtitle: 'Daily mood check-in, energy score & journal',
        module: 'mind',
        moduleLabel: 'LAZUMind',
        icon: 'mood',
      },
      {
        id: 'mod-history',
        title: 'History · Activity Tracker',
        subtitle: 'Log real-time input dari LAZUFit, LAZUEat, LAZUMed & LAZUMind',
        module: 'history',
        moduleLabel: 'History',
        icon: 'history',
      },
      {
        id: 'mod-settings',
        title: 'Settings · All Pages Hub Config',
        subtitle: 'Enter and modify values across Overview, Fit, Eat, Med & Mind',
        module: 'settings',
        moduleLabel: 'Settings',
        icon: 'settings',
      },
    ];

    const itemHits: SearchHit[] = [
      ...workouts.map((w) => ({
        id: `hit-${w.id}`,
        title: w.name,
        subtitle: `${w.details} · ${w.status}`,
        module: 'fit' as ModuleId,
        moduleLabel: 'LAZUFit',
        icon: 'fitness_center',
      })),
      ...gymPlans.map((gp) => ({
        id: `hit-${gp.id}`,
        title: gp.focus,
        subtitle: `${gp.day} · ${gp.time}`,
        module: 'fit' as ModuleId,
        moduleLabel: 'LAZUFit',
        icon: 'notifications_active',
      })),
      ...medicalRecords.map((mr) => ({
        id: `hit-${mr.id}`,
        title: mr.title,
        subtitle: mr.details,
        module: 'med' as ModuleId,
        moduleLabel: 'LAZUMed',
        icon: mr.icon,
      })),
      ...reflections.map((rf) => ({
        id: `hit-${rf.id}`,
        title: `${rf.mood} (${rf.dateLabel})`,
        subtitle: rf.note,
        module: 'mind' as ModuleId,
        moduleLabel: 'LAZUMind',
        icon: 'self_improvement',
      })),
      ...activityHistory.slice(0, 20).map((act) => ({
        id: `hit-${act.id}`,
        title: `${act.module} · ${act.title}`,
        subtitle: `${act.timeLabel}${act.details ? ` · ${act.details}` : ''}`,
        module: 'history' as ModuleId,
        moduleLabel: 'History',
        icon: 'history',
      })),
    ];

    return [...moduleEntries, ...itemHits];
  }, [activityHistory, gymPlans, medicalRecords, reflections, workouts]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return allHits.slice(0, 8);
    return allHits
      .filter(
        (h) =>
          h.title.toLowerCase().includes(q) ||
          h.subtitle.toLowerCase().includes(q) ||
          h.moduleLabel.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [allHits, queryText]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-light-scrim/50 p-4 pt-16 sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-labelledby="search-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 shadow-xl flex flex-col gap-3">
        <div className="flex items-center gap-2.5 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 pb-3">
          <span
            className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary"
            aria-hidden="true"
          >
            search
          </span>
          <input
            ref={inputRef}
            id="search-modal-title"
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search modules, workouts, MCU biomarkers, skills..."
            aria-label="Search LAZUverse"
            className="w-full bg-transparent text-light-on-surface dark:text-dark-on-surface font-body text-body-md placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <ul className="max-h-80 overflow-y-auto flex flex-col gap-1.5">
          {filtered.length === 0 ? (
            <li className="p-4 text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No matching records found for "{queryText}".
            </li>
          ) : (
            filtered.map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveModule(hit.module);
                    onClose();
                  }}
                  className="w-full text-left flex items-center justify-between gap-3 p-2.5 rounded-[12px] hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {hit.icon}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                        {hit.title}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {hit.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-label text-label-sm shrink-0">
                    {hit.moduleLabel}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
