import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { pool, backendRoot } from './db.js';
import { HttpError } from './util.js';
import { llmConfigured, providerName } from './providers/llm.js';
import { searchConfigured } from './providers/search.js';
import { pdfSupported, FORMATS } from './docs.js';
import authRoutes from './routes/auth.js';
import memoryRoutes from './routes/memory.js';
import reminderRoutes from './routes/reminders.js';
import chatRoutes from './routes/chat.js';
import fileRoutes from './routes/files.js';
import buildRoutes, { previewHandler, liveBuildEnabled } from './routes/build.js';
import adminRoutes from './routes/admin.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // The Live Build preview has its own (sandboxing) security headers, so it is mounted before helmet.
  app.use('/api/preview', previewHandler);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"], 'script-src': ["'self'"], 'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:'], 'media-src': ["'self'", 'blob:'], 'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'"], 'frame-src': ["'self'"], 'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'self'"], 'frame-ancestors': ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false
  }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', async (_req, res) => {
    let db = true;
    try { await pool.query('SELECT 1'); } catch { db = false; }
    res.status(db ? 200 : 503).json({ ok: db, db });
  });
  app.get('/api/config', async (_req, res) => res.json({
    provider: providerName(), llm: llmConfigured(), webSearch: searchConfigured(), liveBuild: liveBuildEnabled(),
    pdf: await pdfSupported(), formats: FORMATS, registrationCode: !!process.env.REGISTRATION_CODE
  }));

  const slow = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes' } });
  const burst = rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'You are going too fast. Please wait a moment' } });
  app.use('/api/auth/login', slow);
  app.use('/api/auth/register', slow);
  app.use('/api/chat', burst);
  app.use('/api/documents', burst);

  app.use('/api/auth', authRoutes);
  app.use('/api/memories', memoryRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/build', buildRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', chatRoutes);
  app.use('/api', fileRoutes);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  // The website itself (the built frontend) is served by the same server, so one hosting service runs everything.
  const dist = path.resolve(backendRoot, '..', 'frontend', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(dist, { maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
    app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') ? res.sendFile(path.join(dist, 'index.html')) : next()));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The upload is too large' });
    console.error(`${req.method} ${req.path}:`, err.message);
    res.status(500).json({ error: 'Something went wrong. Please try again' });
  });
  return app;
}
