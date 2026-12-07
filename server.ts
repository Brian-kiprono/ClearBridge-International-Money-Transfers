import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { z } from 'zod';
import { seedDemoDatabase } from './server/db/seed';
import { getDb } from './server/db/client';
import authRouter from './server/routes/auth';
import ratesRouter from './server/routes/rates';
import recipientsRouter from './server/routes/recipients';
import transfersRouter from './server/routes/transfers';
import { adminRouter, notificationsRouter } from './server/routes/adminAndNotifications';
import { createRateLimiter } from './server/middleware/auth';

dotenv.config();

export function createApp() {
  seedDemoDatabase();

  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '512kb' }));

  // Health & mode inspection endpoint (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      appMode: process.env.APP_MODE || 'demo',
      fxProvider: process.env.FX_PROVIDER || 'demo',
      timestamp: new Date().toISOString(),
    });
  });

  const contactLimiter = createRateLimiter(10, 60 * 1000);
  app.post('/api/public/contact', contactLimiter, (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160),
      subject: z.string().trim().min(3).max(140),
      message: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Please complete all required inquiry fields.',
        },
      });
      return;
    }
    const db = getDb();
    db.prepare(
      `INSERT INTO contact_inquiries (id, name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      parsed.data.name,
      parsed.data.email,
      parsed.data.subject,
      parsed.data.message,
      new Date().toISOString()
    );

    res.status(201).json({
      received: true,
      message: 'Your inquiry has been logged in the local demonstration database.',
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', ratesRouter);
  app.use('/api/recipients', recipientsRouter);
  app.use('/api', transfersRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/admin', adminRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API endpoint not found' } });
  });

  // Safe error handler (never leaks raw stack traces to clients)
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Server Error]', err.message);
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred. Please try again.' },
    });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ClearBridge server listening on http://localhost:${port} (mode=${process.env.APP_MODE || 'demo'})`);
  });
}

if (process.env.VITEST !== 'true') {
  startServer();
}
