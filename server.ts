import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { env } from './server/config/env.ts';
import { connectDatabase, getDatabaseHealth } from './server/config/database.ts';
import { isGeminiConfigured } from './server/services/geminiService.ts';
import { apiLimiter, errorHandler, securityHeaders } from './server/middleware/security.ts';

import authRoutes from './server/routes/auth.ts';
import conversationsRoutes from './server/routes/conversations.ts';
import chatRoutes from './server/routes/chat.ts';
import tasksRoutes from './server/routes/tasks.ts';
import remindersRoutes from './server/routes/reminders.ts';
import memoriesRoutes from './server/routes/memories.ts';
import documentsRoutes from './server/routes/documents.ts';
import workspaceRoutes from './server/routes/workspace.ts';
import dashboardRoutes from './server/routes/dashboard.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Attempt MongoDB Atlas connection on startup (non-blocking if pending configuration)
  await connectDatabase();

  // Public health endpoint (exposes only safe boolean/status flags, never credentials)
  app.get('/api/health', async (_req, res) => {
    const db = getDatabaseHealth();
    res.json({
      status: db.connected && isGeminiConfigured() ? 'ready' : 'partial',
      database: {
        provider: 'MongoDB Atlas',
        configured: db.configured,
        connected: db.connected,
        status: db.status,
        lastConnectedAt: db.lastConnectedAt,
        error: db.error,
      },
      assistant: {
        configured: isGeminiConfigured(),
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Rate-limited REST API routes
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/conversations', conversationsRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/tasks', tasksRoutes);
  app.use('/api/reminders', remindersRoutes);
  app.use('/api/memories', memoriesRoutes);
  app.use('/api/documents', documentsRoutes);
  app.use('/api/workspace', workspaceRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  // Unknown API endpoints return structured JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use(errorHandler);

  // Frontend Vite dev middleware or production static assets
  if (env.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`[JARVIS] Server running on http://0.0.0.0:${env.port}`);
  });
}

startServer().catch((err) => {
  console.error('[JARVIS] Fatal startup error:', err);
  process.exit(1);
});
