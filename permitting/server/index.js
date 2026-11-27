// PLANTEC Permitting System — 서버 진입점
// 사내망/로컬 전용: 외부 API · 외부 AI · 외부 업로드 호출 없음.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { openDb } from './db.js';
import { ensureAdmin, requireAuth, HttpError } from './auth.js';
import systemRouter, { publicRouter } from './routes/system.js';
import projectRouter from './routes/projects.js';
import executionRouter from './routes/execution.js';
import filesRouter from './routes/files.js';
import masterRouter from './routes/master.js';
import reportRouter from './routes/reports.js';

process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(w); });

export function createApp() {
  openDb();
  ensureAdmin();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  const api = express.Router();
  api.use(publicRouter);
  api.use(systemRouter);            // requireAuth 포함
  api.use(requireAuth);
  api.use(projectRouter);
  api.use(executionRouter);
  api.use(filesRouter);
  api.use(masterRouter);
  api.use(reportRouter);
  api.use((_req, _res, next) => next(new HttpError(404, 'API 경로 없음')));
  app.use('/api', api);

  const dist = path.join(import.meta.dirname, '..', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: err.message || '서버 오류', details: err.details });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '127.0.0.1';
  createApp().listen(port, host, () => {
    console.log(`[PLANTEC] PLANTEC Permitting System — http://${host}:${port}`);
    console.log('[PLANTEC] 사내망 공유 시 HOST=0.0.0.0 으로 실행하세요. 외부 전송 기능 없음.');
  });
}
