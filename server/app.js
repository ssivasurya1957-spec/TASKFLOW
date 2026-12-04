import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { getConfig } from './config.js';
import { initDatabase } from './db.js';
import { createAuthMiddleware } from './auth.js';
import { createRealtimeHub } from './ws.js';
import { createAuthRouter } from './routes/auth.js';
import { createTasksRouter } from './routes/tasks.js';

export function createApp(overrides = {}) {
  const config = getConfig(overrides);
  const db = initDatabase(config.dbPath, { seedDemo: config.seedDemo });
  const app = express();
  const server = http.createServer(app);
  const realtimeHub = createRealtimeHub({ server, db, config });
  const requireAuth = createAuthMiddleware({ db, config });

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      realtimeClients: realtimeHub.getClientCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter({ db, config, requireAuth }));
  app.use('/api', createTasksRouter({ db, requireAuth, realtimeHub }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  function close() {
    realtimeHub.close();
    server.close();
    db.close();
  }

  return { app, server, db, config, realtimeHub, close };
}
