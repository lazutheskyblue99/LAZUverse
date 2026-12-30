import { useEffect, useMemo, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import { formatShortDateFromKey, parseLocalDateKey } from '../data/defaults';
import { authFetch } from '../lib/firebase';
import type { EstimatedFoodItem, FoodEstimateResponse } from '../types/foodAgent';

const EXAMPLE_PROMPTS = [
  'Nasi goreng kampung 1 porsi, telur ceplok 1, es teh manis 1 gelas',
  'Nasi padang ayam bakar, sayur nangka, sambal ijo',
  'Dada ayam bakar 150g, nasi merah 150g, kopi susu gula aren 1 cup',
];

export interface ExistingDayNutrition {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  waterLiters: number;
}

interface FoodAgentBarProps {
  todayKey: string;
  focusSignal: number;
  getDayRecord: (dateKey: string) => ExistingDayNutrition;
  onSaveEstimate: (payload: {
    dateKey: string;
    mode: 'add' | 'replace';
    items: EstimatedFoodItem[];
    total: { calories: number; protein: number; carbs: number; fats: number };
    waterToAdd: number;
    queryText: string;
  }) => Promise<void>;
}

const CONFIDENCE_STYLES: Record<EstimatedFoodItem['confidence'], { label: string; className: string }> = {
  tinggi: {
    label: 'Tinggi',
    className: 'bg-success-container text-on-success-container',
  },
  sedang: {
    label: 'Sedang',
    className: 'bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary',
  },
  perkiraan: {
    label: 'Perkiraan',
    className: 'bg-warning-container text-on-warning-container',
  },
};

export function FoodAgentBar({
  todayKey,
  focusSignal,
  getDayRecord,
  onSaveEstimate,
}: FoodAgentBarProps) {
  const { hub, user, isMobilePreview } = useLazu();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevTodayRef = useRef<string>(todayKey);

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [savingMode, setSavingMode] = useState<'add' | 'replace' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FoodEstimateResponse | null>(null);
  const [items, setItems] = useState<EstimatedFoodItem[]>([]);
  const [includeWater, setIncludeWater] = useState(true);

  useEffect(() => {
    if (prevTodayRef.current !== todayKey) {
      const oldToday = prevTodayRef.current;
      prevTodayRef.current = todayKey;
      setSelectedDate((prev) => (prev === oldToday ? todayKey : prev));
    }
  }, [todayKey]);

  useEffect(() => {
    if (focusSignal > 0 && inputRef.current) {
      inputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    }
  }, [focusSignal]);

  const computedTotal = useMemo(() => {
    return items.reduce(
      (acc, item) => ({
        calories: acc.calories + Math.max(0, Math.round(item.calories || 0)),
        protein: acc.protein + Math.max(0, Math.round(item.protein || 0)),
        carbs: acc.carbs + Math.max(0, Math.round(item.carbs || 0)),
        fats: acc.fats + Math.max(0, Math.round(item.fats || 0)),
      }),
      { calories: 0, protein: 0, carbs: 0, fats: 0 }
    );
  }, [items]);

  const waterSuggestion = result && includeWater ? result.waterLitersSuggestion : 0;
  const currentDay = getDayRecord(selectedDate);
  const projectedAdd = {
    calories: currentDay.calories + computedTotal.calories,
    protein: currentDay.protein + computedTotal.protein,
    carbs: currentDay.carbs + computedTotal.carbs,
    fats: currentDay.fats + computedTotal.fats,
    waterLiters: Math.round((currentDay.waterLiters + waterSuggestion) * 100) / 100,
  };
  const dateLabel = formatShortDateFromKey(selectedDate);

  const handleAnalyze = async (overrideQuery?: string) => {
    const trimmed = (overrideQuery ?? query).trim();
    if (!trimmed) {
      setError('Tuliskan dulu makanan atau minuman yang dikonsumsi hari ini.');
      return;
    }
    if (!user) {
      setError('Silakan login dengan akun Google terlebih dahulu untuk memakai AI Nutrition Agent.');
      return;
    }

    setError(null);
    setLoading(true);
    setResult(null);
    setItems([]);

    try {
      const safeDate = parseLocalDateKey(selectedDate) ? selectedDate : todayKey;
      const response = await authFetch('/api/eat/estimate-food', {
        method: 'POST',
        body: JSON.stringify({ query: trimmed, dateKey: safeDate, useWebSearch }),
      });

      const data = (await response.json().catch(() => null)) as
        | (FoodEstimateResponse & { error?: string })
        | null;

      if (!response.ok || !data || !Array.isArray(data.items)) {
        setError(data?.error || 'Gagal menghubungi AI Agent. Silakan coba lagi.');
        return;
      }

      setResult(data);
      setItems(data.items);
      setIncludeWater(data.waterLitersSuggestion > 0);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kendala jaringan.';
      setError(
        message.includes('signed in')
          ? 'Silakan login dengan akun Google terlebih dahulu untuk memakai AI Nutrition Agent.'
          : 'Gagal terhubung ke server AI Agent. Silakan coba lagi.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateItemField = (
    id: string,
    field: 'calories' | 'protein' | 'carbs' | 'fats',
    rawVal: string
  ) => {
    const num = Number(rawVal);
    const maxMap = { calories: 5000, protein: 500, carbs: 1000, fats: 500 };
    const safe = Number.isFinite(num) && num >= 0 ? Math.min(maxMap[field], Math.round(num)) : 0;
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [field]: safe } : it)));
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleCommit = async (mode: 'add' | 'replace') => {
    if (items.length === 0 || savingMode) return;
    setSavingMode(mode);
    try {
      await onSaveEstimate({
        dateKey: parseLocalDateKey(selectedDate) ? selectedDate : todayKey,
        mode,
        items,
        total: computedTotal,
        waterToAdd: waterSuggestion,
        queryText: result?.query || query.trim(),
      });
      setResult(null);
      setItems([]);
      setQuery('');
      setError(null);
    } finally {
      setSavingMode(null);
    }
  };

  const handleReset = () => {
    setResult(null);
    setItems([]);
    setError(null);
  };

  return (
    <section
      aria-label="AI Nutrition Agent"
      className={`rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm ${
        isMobilePreview ? 'p-4' : 'p-4 md:p-5'
      } flex flex-col gap-3.5`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary shrink-0 shadow-sm">
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              auto_awesome
            </span>
          </span>
          <div className="min-w-0">
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface leading-snug">
              AI Nutrition Agent
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Ketik makanan atau minuman yang dikonsumsi — AI akan mencari referensi database gizi &amp; menghitung estimasi kalori, protein, karbo, dan lemak.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-1.5 shrink-0">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tanggal
          </span>
          <input
            type="date"
            max={todayKey}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Tanggal konsumsi makanan"
            className="rounded-full border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-1.5 focus:border-light-primary focus:outline-none"
          />
        </label>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleAnalyze();
        }}
        className={`flex ${isMobilePreview ? 'flex-col' : 'flex-col md:flex-row'} gap-2.5 items-stretch md:items-end`}
      >
        <div className="flex-1 min-w-0">
          <textarea
            ref={inputRef}
            rows={isMobilePreview ? 2 : 1}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleAnalyze();
              }
            }}
            placeholder="Contoh: Sarapan bubur ayam 1 mangkuk + sate usus 2, siang nasi padang rendang, kopi susu gula aren..."
            disabled={loading}
            className="w-full resize-none rounded-[14px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 font-body text-body-sm px-3.5 py-2.5 leading-relaxed focus:border-light-primary focus:outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors shrink-0 disabled:opacity-50"
        >
          <span
            className={`material-symbols-outlined text-[18px] ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          >
            {loading ? 'progress_activity' : 'search_check'}
          </span>
          <span>{loading ? 'Mencari & Menghitung...' : 'Hitung Nutrisi'}</span>
        </button>
      </form>

      {/* Mode selector + Quick-start prompts */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={useWebSearch}
            onChange={(e) => setUseWebSearch(e.target.checked)}
            disabled={loading}
            className="accent-light-primary w-3.5 h-3.5 rounded"
          />
          <span className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Verifikasi Web (Google Search) —{' '}
            <span className="text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80">
              {useWebSearch
                ? 'aktif, lebih cocok untuk merek/produk khusus'
                : 'nonaktif (hemat kuota & lebih cepat)'}
            </span>
          </span>
        </label>
      </div>

      {/* Subtle quick-start prompts when idle */}
      {!result && !loading && !query.trim() && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80 mr-1">
            Coba cepat:
          </span>
          {EXAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setQuery(sample);
                void handleAnalyze(sample);
              }}
              className="px-2.5 py-1 rounded-full border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-low dark:bg-dark-surface-container font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors text-left"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {loading && (
        <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container px-4 py-3 flex items-center gap-2.5">
          <span
            className="material-symbols-outlined text-[18px] text-light-primary animate-spin"
            aria-hidden="true"
          >
            sync
          </span>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {useWebSearch
              ? 'Mencari referensi nutrisi di web lalu menghitung estimasi kalori & makro...'
              : 'Menghitung estimasi kalori & makro dengan mode cepat hemat kuota...'}
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[12px] bg-error-container/60 text-on-error-container px-3.5 py-2.5 flex items-start gap-2"
        >
          <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
            error
          </span>
          <p className="font-body text-body-sm">{error}</p>
        </div>
      )}

      {result && items.length > 0 && (
        <div className="rounded-[14px] bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-3.5 md:p-4 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                  Hasil Estimasi untuk {dateLabel} ({items.length} item)
                </p>
                <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {result.cached
                    ? 'Cache (0 kuota)'
                    : result.usedWebSearch
                      ? 'Verifikasi Web'
                      : 'Mode Hemat Kuota'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                {result.summary}
              </p>
              {result.notice && (
                <p className="font-body text-[12px] text-on-warning-container dark:text-warning mt-1">
                  {result.notice}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Tutup hasil estimasi"
              className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-light-surface-container-high transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          {/* Desktop header row */}
          {!isMobilePreview && (
            <div className="hidden md:grid md:grid-cols-12 gap-2 px-2 text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-[11px] uppercase tracking-wide">
              <span className="col-span-5">Makanan / Minuman &amp; Referensi</span>
              <span className="col-span-2 text-right">Kalori</span>
              <span className="col-span-1 text-right">Protein</span>
              <span className="col-span-1 text-right">Carbs</span>
              <span className="col-span-2 text-right">Fats</span>
              <span className="col-span-1 text-right">Hapus</span>
            </div>
          )}

          <ul className="flex flex-col gap-2">
            {items.map((item) => {
              const conf = CONFIDENCE_STYLES[item.confidence];
              return (
                <li
                  key={item.id}
                  className="rounded-[12px] bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-2.5 md:px-3 md:py-2"
                >
                  <div
                    className={`grid ${
                      isMobilePreview
                        ? 'grid-cols-4 gap-2'
                        : 'grid-cols-4 md:grid-cols-12 gap-2 md:items-center'
                    }`}
                  >
                    <div
                      className={`${
                        isMobilePreview ? 'col-span-4' : 'col-span-4 md:col-span-5'
                      } min-w-0 flex flex-col gap-0.5`}
                    >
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
                      <span className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {item.portion} · {item.sourceNote}
                      </span>
                    </div>

                    <label className={isMobilePreview ? 'col-span-1' : 'col-span-1 md:col-span-2'}>
                      <span className={`${isMobilePreview ? 'block' : 'block md:hidden'} font-label text-[10px] text-light-on-surface-variant`}>
                        kcal
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={item.calories}
                        onChange={(e) => handleUpdateItemField(item.id, 'calories', e.target.value)}
                        aria-label={`Kalori ${item.name}`}
                        className="w-full rounded-[8px] border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low dark:bg-dark-surface-container px-2 py-1 text-right font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    <label className="col-span-1">
                      <span className={`${isMobilePreview ? 'block' : 'block md:hidden'} font-label text-[10px] text-light-on-surface-variant`}>
                        P (g)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={item.protein}
                        onChange={(e) => handleUpdateItemField(item.id, 'protein', e.target.value)}
                        aria-label={`Protein ${item.name}`}
                        className="w-full rounded-[8px] border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low dark:bg-dark-surface-container px-1.5 py-1 text-right font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    <label className="col-span-1">
                      <span className={`${isMobilePreview ? 'block' : 'block md:hidden'} font-label text-[10px] text-light-on-surface-variant`}>
                        C (g)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={item.carbs}
                        onChange={(e) => handleUpdateItemField(item.id, 'carbs', e.target.value)}
                        aria-label={`Carbs ${item.name}`}
                        className="w-full rounded-[8px] border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low dark:bg-dark-surface-container px-1.5 py-1 text-right font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    <div
                      className={`${
                        isMobilePreview ? 'col-span-1 flex items-end gap-1' : 'col-span-1 md:col-span-2 flex items-end md:items-center gap-1'
                      }`}
                    >
                      <label className="flex-1 min-w-0">
                        <span className={`${isMobilePreview ? 'block' : 'block md:hidden'} font-label text-[10px] text-light-on-surface-variant`}>
                          F (g)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={item.fats}
                          onChange={(e) => handleUpdateItemField(item.id, 'fats', e.target.value)}
                          aria-label={`Fats ${item.name}`}
                          className="w-full rounded-[8px] border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low dark:bg-dark-surface-container px-1.5 py-1 text-right font-body text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:outline-none"
                        />
                      </label>
                      {isMobilePreview && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Hapus ${item.name}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:text-error shrink-0"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      )}
                    </div>

                    {!isMobilePreview && (
                      <div className="hidden md:flex md:col-span-1 justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Hapus ${item.name}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-error-container/50 hover:text-error transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {result.waterLitersSuggestion > 0 && (
            <label className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={includeWater}
                onChange={(e) => setIncludeWater(e.target.checked)}
                className="accent-light-primary w-4 h-4 rounded"
              />
              <span>
                Ikut tambahkan hidrasi{' '}
                <span className="font-semibold tabular-nums">+{result.waterLitersSuggestion}L</span>{' '}
                air putih ke {dateLabel}
              </span>
            </label>
          )}

          {/* Totals & Projected Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50">
            <div className="rounded-[12px] bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-3 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Total dari Input Ini
              </span>
              <p className="font-title text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                +{computedTotal.calories.toLocaleString('en-US')} kcal
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Protein +{computedTotal.protein}g · Carbs +{computedTotal.carbs}g · Fats +{computedTotal.fats}g
                {waterSuggestion > 0 ? ` · Air +${waterSuggestion}L` : ''}
              </p>
            </div>
            <div className="rounded-[12px] bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-3 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Total {dateLabel} Jika Ditambahkan
              </span>
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {projectedAdd.calories.toLocaleString('en-US')} / {hub.calorieTarget.toLocaleString('en-US')} kcal
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                P {projectedAdd.protein}/{hub.proteinTarget}g · C {projectedAdd.carbs}/{hub.carbsTarget}g · F{' '}
                {projectedAdd.fats}/{hub.fatsTarget}g
              </p>
            </div>
          </div>

          {/* Grounded Web Sources */}
          {result.sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                Sumber referensi:
              </span>
              {result.sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 font-body text-[11px] text-light-primary dark:text-dark-primary hover:underline max-w-[220px]"
                >
                  <span className="material-symbols-outlined text-[12px] shrink-0" aria-hidden="true">
                    open_in_new
                  </span>
                  <span className="truncate">{src.title}</span>
                </a>
              ))}
            </div>
          )}

          {/* Save actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingMode !== null}
              onClick={() => void handleCommit('replace')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary hover:text-light-primary transition-colors disabled:opacity-50"
            >
              <span>{savingMode === 'replace' ? 'Menyimpan...' : `Ganti Total ${dateLabel}`}</span>
            </button>
            <button
              type="button"
              disabled={savingMode !== null}
              onClick={() => void handleCommit('add')}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors shadow-sm disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                add_circle
              </span>
              <span>
                {savingMode === 'add' ? 'Menyimpan...' : `Tambahkan ke ${dateLabel}`}
              </span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
