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
        (payload.activityHistory !== undefined && !Array.isArray(payload.activityHistory))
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
