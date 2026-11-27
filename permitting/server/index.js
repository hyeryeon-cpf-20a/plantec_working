// PLANTEC Permitting System — 서버 진입점
// 사내망/로컬 전용: 외부 API · 외부 AI · 외부 업로드 호출 없음.
import './config.js';
import express from 'express';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { openDb, get, DATA_DIR, BACKUP_DIR } from './db.js';
import { ensureAdmin, requireAuth, HttpError } from './auth.js';
import systemRouter, { publicRouter, createBackup } from './routes/system.js';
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
  // IT 모니터링용 상태 확인 (인증 불필요, 민감정보 없음)
  api.get('/health', (_req, res) => {
    try { get('SELECT 1 x'); res.json({ status: 'ok', app: 'PLANTEC Permitting System', time: new Date().toISOString() }); }
    catch (e) { res.status(500).json({ status: 'error', message: e.message }); }
  });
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

/** 매일 지정 시각 자동 백업 + 오래된 자동 백업 정리 */
function scheduleBackups() {
  const hour = process.env.PLANTEC_BACKUP_HOUR;
  if (hour === undefined || hour === '') return;
  const keep = Number(process.env.PLANTEC_BACKUP_KEEP || 30);
  let lastDay = null;
  const tick = () => {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    if (now.getHours() !== Number(hour) || lastDay === day) return;
    lastDay = day;
    try {
      const name = createBackup('auto');
      console.log(`[PLANTEC] 자동 백업 생성: ${name}`);
      const autos = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('-auto.zip')).sort();
      for (const f of autos.slice(0, Math.max(0, autos.length - keep))) fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
    } catch (e) { console.error('[PLANTEC] 자동 백업 실패', e); }
  };
  setTimeout(tick, 5000).unref();
  setInterval(tick, 60 * 1000).unref();
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '127.0.0.1';
  const app = createApp();
  scheduleBackups();
  const server = app.listen(port, host, () => {
    console.log('[PLANTEC] PLANTEC Permitting System 시작');
    console.log(`[PLANTEC] 데이터 위치: ${DATA_DIR}`);
    if (host === '0.0.0.0') {
      console.log('[PLANTEC] 직원 접속 주소:');
      for (const ip of lanAddresses()) console.log(`           http://${ip}:${port}`);
    } else {
      console.log(`[PLANTEC] 접속 주소: http://${host}:${port}  (이 PC에서만 접속 가능 — 사내 공유는 config.env 에서 HOST=0.0.0.0)`);
    }
    console.log('[PLANTEC] 외부 전송 기능 없음 · 종료: Ctrl+C');
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') console.error(`[PLANTEC] 포트 ${port}가 이미 사용 중입니다. config.env 의 PORT 를 바꾸거나 기존 프로그램을 종료하세요.`);
    else console.error(e);
    process.exit(1);
  });
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
