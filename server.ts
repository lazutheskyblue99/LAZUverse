import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getOrCreateUser,
  getUserWorkspace,
  syncUserWorkspace,
  type WorkspacePayload,
} from './src/db/users.ts';
import { getGeminiClient } from './src/lib/gemini.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env['PORT']) || 3000;

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
      await getOrCreateUser(uid, email, displayName);
      const workspace = await getUserWorkspace(uid);
      res.json({ workspace });
    } catch (error: unknown) {
      console.error('Failed to fetch workspace:', error);
      const message = error instanceof Error ? error.message : 'Failed to fetch workspace';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
      const payload = req.body as WorkspacePayload | undefined;

      if (
        !payload ||
        !payload.hub ||
        !Array.isArray(payload.workouts) ||
        !Array.isArray(payload.gymPlans) ||
        !Array.isArray(payload.medicalRecords) ||
        !Array.isArray(payload.reflections) ||
        !Array.isArray(payload.cvItems) ||
        !Array.isArray(payload.targets) ||
        (payload.activityHistory !== undefined && !Array.isArray(payload.activityHistory)) ||
        (payload.dietLogs !== undefined && !Array.isArray(payload.dietLogs))
      ) {
        res.status(400).json({ error: 'Invalid workspace payload' });
        return;
      }

      await syncUserWorkspace(uid, email, displayName, payload);
      res.json({ ok: true });
    } catch (error: unknown) {
      console.error('Failed to sync workspace:', error);
      const message = error instanceof Error ? error.message : 'Failed to sync workspace';
      res.status(500).json({ error: message });
    }
  });

  type CachedFoodEntry = {
    expiresAt: number;
    payload: {
      query: string;
      items: Array<{
        id: string;
        name: string;
        portion: string;
        calories: number;
        protein: number;
        carbs: number;
        fats: number;
        confidence: 'tinggi' | 'sedang' | 'perkiraan';
        sourceNote: string;
      }>;
      total: { calories: number; protein: number; carbs: number; fats: number };
      waterLitersSuggestion: number;
      summary: string;
      sources: Array<{ url: string; title: string }>;
      usedWebSearch: boolean;
      notice?: string;
    };
  };
  const foodEstimateCache = new Map<string, CachedFoodEntry>();
  const FOOD_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
  const FOOD_CACHE_MAX_ITEMS = 120;

  const isQuotaError = (err: unknown): boolean => {
    const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota');
  };

  app.post('/api/eat/estimate-food', requireAuth, async (req: AuthRequest, res) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const dateKey =
      typeof req.body?.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateKey)
        ? req.body.dateKey
        : '';
    const requestWebSearch = Boolean(req.body?.useWebSearch);

    if (!rawQuery) {
      res.status(400).json({ error: 'Tuliskan dulu makanan atau minuman yang ingin dihitung.' });
      return;
    }
    if (rawQuery.length > 1000) {
      res.status(400).json({ error: 'Teks terlalu panjang (maksimal 1.000 karakter).' });
      return;
    }

    const normalizedCacheKey = `${requestWebSearch ? 'web' : 'fast'}:${rawQuery
      .toLowerCase()
      .replace(/\s+/g, ' ')}`;
    const cachedHit = foodEstimateCache.get(normalizedCacheKey);
    if (cachedHit && cachedHit.expiresAt > Date.now()) {
      res.json({
        ...cachedHit.payload,
        query: rawQuery,
        items: cachedHit.payload.items.map((it, idx) => ({
          ...it,
          id: `ai-food-${Date.now()}-${idx}`,
        })),
        cached: true,
      });
      return;
    }

    const clampNum = (val: unknown, max: number): number => {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) return 0;
      return Math.min(max, Math.round(n));
    };

    const clampFloat = (val: unknown, max: number): number => {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) return 0;
      return Math.min(max, Math.round(n * 100) / 100);
    };

    const responseSchema = {
      type: 'object' as const,
      properties: {
        items: {
          type: 'array' as const,
          items: {
            type: 'object' as const,
            properties: {
              name: {
                type: 'string' as const,
                description: 'Nama makanan/minuman spesifik.',
              },
              portion: {
                type: 'string' as const,
                description: 'Ukuran porsi yang digunakan, mis. 1 potong (~70g).',
              },
              calories: { type: 'number' as const, description: 'Energi (kcal).' },
              protein: { type: 'number' as const, description: 'Protein (g).' },
              carbs: { type: 'number' as const, description: 'Karbohidrat total (g).' },
              fats: { type: 'number' as const, description: 'Lemak total (g).' },
              confidence: {
                type: 'string' as const,
                enum: ['tinggi', 'sedang', 'perkiraan'],
              },
              sourceNote: {
                type: 'string' as const,
                description: 'Basis referensi singkat, mis. TKPI / FatSecret ID / USDA.',
              },
            },
            required: ['name', 'portion', 'calories', 'protein', 'carbs', 'fats', 'confidence', 'sourceNote'],
          },
        },
        waterLitersSuggestion: {
          type: 'number' as const,
          description: 'Liter air putih jika disebutkan; jika tidak, 0.',
        },
        summary: {
          type: 'string' as const,
          description: 'Ringkasan singkat 1-2 kalimat dalam Bahasa Indonesia.',
        },
      },
      required: ['items', 'waterLitersSuggestion', 'summary'],
    };

    try {
      const ai = getGeminiClient();
      const systemInstruction = [
        'Anda adalah analis nutrisi LAZUEat.',
        'Pecah input makanan/minuman (termasuk makanan Indonesia, warung, kue, minuman kekinian, maupun kemasan) menjadi item individual.',
        'Gunakan referensi basis data gizi (TKPI Kemenkes RI, FatSecret Indonesia, USDA FoodData Central, atau data resmi merek).',
        'Perhatikan metode masak dan porsi standar Indonesia jika tidak disebutkan. Pastikan kalori ≈ 4*P + 4*C + 9*F.',
        'Untuk air putih tanpa kalori isi waterLitersSuggestion (1 gelas = 0.25L), selain itu 0.',
        'Jawab ringkas dalam Bahasa Indonesia.',
      ].join(' ');

      const prompt = dateKey
        ? `Tanggal: ${dateKey}\nInput:\n${rawQuery}`
        : `Input:\n${rawQuery}`;

      const runEstimate = async (mode: 'web' | 'fast' | 'helium-low') => {
        if (mode === 'web') {
          return ai.interactions.create({
            model: 'gemini-helium',
            input: prompt,
            system_instruction: systemInstruction,
            tools: [{ type: 'google_search' }],
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: responseSchema,
            },
          });
        }
        if (mode === 'helium-low') {
          return ai.interactions.create({
            model: 'gemini-helium',
            input: prompt,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: responseSchema,
            },
          });
        }
        return ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: responseSchema,
          },
        });
      };

      let interaction;
      let usedWebSearch = false;
      let notice: string | undefined;

      if (requestWebSearch) {
        try {
          interaction = await runEstimate('web');
          usedWebSearch = true;
        } catch (webErr: unknown) {
          if (!isQuotaError(webErr)) throw webErr;
          console.warn('Web search quota reached, falling back to fast model:', webErr);
          interaction = await runEstimate('fast');
          usedWebSearch = false;
          notice =
            'Kuota pencarian web sedang penuh — hasil dihitung dengan mode cepat hemat kuota.';
        }
      } else {
        try {
          interaction = await runEstimate('fast');
        } catch (fastErr: unknown) {
          if (!isQuotaError(fastErr)) throw fastErr;
          console.warn('Fast model quota hit, trying helium-low once after brief pause:', fastErr);
          await new Promise((resolve) => setTimeout(resolve, 900));
          interaction = await runEstimate('helium-low');
        }
      }

      const rawText = (interaction.output_text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'AI Agent tidak mengembalikan hasil estimasi. Silakan coba lagi dengan deskripsi lebih jelas.',
        });
        return;
      }

      let parsed: {
        items?: Array<Record<string, unknown>>;
        waterLitersSuggestion?: unknown;
        summary?: unknown;
      };
      try {
        const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
        const jsonCandidate = fencedMatch ? fencedMatch[1] : rawText;
        const braceMatch = jsonCandidate.match(/\{[\s\S]*\}/);
        parsed = JSON.parse(braceMatch ? braceMatch[0] : jsonCandidate);
      } catch {
        res.status(502).json({
          error: 'Format hasil AI Agent belum bisa dibaca. Coba ulangi permintaan Anda.',
        });
        return;
      }

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      if (rawItems.length === 0) {
        res.status(422).json({
          error: 'Tidak ada item makanan atau minuman yang terdeteksi. Coba tulis nama makanan beserta porsinya.',
        });
        return;
      }

      const items = rawItems.slice(0, 30).map((it, idx) => {
        const confRaw = String(it['confidence'] ?? '').toLowerCase();
        const confidence: 'tinggi' | 'sedang' | 'perkiraan' =
          confRaw === 'tinggi' || confRaw === 'sedang' || confRaw === 'perkiraan'
            ? confRaw
            : 'perkiraan';
        const name = String(it['name'] ?? '').trim().slice(0, 120) || `Item ${idx + 1}`;
        const portion = String(it['portion'] ?? '').trim().slice(0, 80) || '1 porsi';
        const sourceNote = String(it['sourceNote'] ?? '').trim().slice(0, 120) || 'Estimasi nutrisi';
        return {
          id: `ai-food-${Date.now()}-${idx}`,
          name,
          portion,
          calories: clampNum(it['calories'], 5000),
          protein: clampNum(it['protein'], 500),
          carbs: clampNum(it['carbs'], 1000),
          fats: clampNum(it['fats'], 500),
          confidence,
          sourceNote,
        };
      });

      const total = {
        calories: clampNum(items.reduce((s, it) => s + it.calories, 0), 10000),
        protein: clampNum(items.reduce((s, it) => s + it.protein, 0), 1000),
        carbs: clampNum(items.reduce((s, it) => s + it.carbs, 0), 2000),
        fats: clampNum(items.reduce((s, it) => s + it.fats, 0), 1000),
      };

      const sourceMap = new Map<string, { url: string; title: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !sourceMap.has(ann.url)) {
                  let safeTitle =
                    typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : '';
                  if (!safeTitle) {
                    try {
                      safeTitle = new URL(ann.url).hostname.replace(/^www\./, '');
                    } catch {
                      safeTitle = ann.url;
                    }
                  }
                  sourceMap.set(ann.url, { url: ann.url, title: safeTitle });
                }
              }
            }
          }
        }
      }

      const waterLitersSuggestion = clampFloat(parsed.waterLitersSuggestion, 10);
      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 400)
          : 'Estimasi dihitung berdasarkan porsi umum dan referensi basis data nutrisi.';

      const payload = {
        query: rawQuery,
        items,
        total,
        waterLitersSuggestion,
        summary,
        sources: Array.from(sourceMap.values()).slice(0, 6),
        usedWebSearch,
        ...(notice ? { notice } : {}),
      };

      if (foodEstimateCache.size >= FOOD_CACHE_MAX_ITEMS) {
        const oldestKey = foodEstimateCache.keys().next().value;
        if (oldestKey) foodEstimateCache.delete(oldestKey);
      }
      foodEstimateCache.set(normalizedCacheKey, {
        expiresAt: Date.now() + FOOD_CACHE_TTL_MS,
        payload,
      });

      res.json({ ...payload, cached: false });
    } catch (error: unknown) {
      console.error('AI food estimation error:', error);
      const msg = error instanceof Error ? error.message : String(error);
      const lower = msg.toLowerCase();
      if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('gemini_api_key')) {
        res.status(500).json({
          error: 'Koneksi AI Agent belum aktif. Mohon periksa konfigurasi API key di panel Settings > Secrets.',
        });
        return;
      }
      if (isQuotaError(error)) {
        res.status(429).json({
          error: 'Kuota harian AI sedang penuh. Tunggu beberapa saat lalu coba lagi, atau tingkatkan tier API key di Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({
        error: 'Gagal menghitung nutrisi saat ini. Silakan coba lagi sebentar.',
      });
    }
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
