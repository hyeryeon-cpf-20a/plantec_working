import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import AdmZip from 'adm-zip';
import { all, get, run, now, db, openDb, closeDb, DATA_DIR, DB_PATH, FILES_DIR, BACKUP_DIR } from '../db.js';
import { login, logout, hashPassword, verifyPassword, requireAuth, requireRole, publicUser, HttpError, ROLES } from '../auth.js';
import { ah } from '../util.js';
import { invalidateHolidays } from '../engine.js';

export const publicRouter = Router();
const r = Router();
const upload = multer({ dest: path.join(DATA_DIR, 'tmp'), limits: { fileSize: 4 * 1024 * 1024 * 1024 } });

publicRouter.post('/auth/login', ah((req, res) => {
  const out = login(String(req.body.username || ''), String(req.body.password || ''));
  if (!out) throw new HttpError(401, '아이디 또는 비밀번호가 올바르지 않습니다.');
  res.json(out);
}));

publicRouter.get('/app-info', ah((_req, res) => {
  res.json({ name: 'PLANTEC Permitting System', name_ko: '플랜텍 인허가 통합관리 시스템', version: '0.1.0', settings: Object.fromEntries(all('SELECT key, value FROM app_settings').map((x) => [x.key, x.value])) });
}));

r.use(requireAuth);

r.post('/auth/logout', ah((req, res) => { logout(req.token); res.json({ ok: true }); }));
r.get('/auth/me', ah((req, res) => res.json(req.user)));
r.post('/auth/password', ah((req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!verifyPassword(String(req.body.current || ''), u.password_hash)) throw new HttpError(400, '현재 비밀번호가 올바르지 않습니다.');
  if (String(req.body.next || '').length < 8) throw new HttpError(400, '새 비밀번호는 8자 이상이어야 합니다.');
  run('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?', hashPassword(req.body.next), now(), u.id);
  res.json({ ok: true });
}));

/* ------------------------------ 사용자 ------------------------------ */
r.get('/users', ah((req, res) => {
  const rows = all('SELECT * FROM users ORDER BY username').map(publicUser);
  res.json(req.user.role === 'ADMIN' ? rows : rows.map((u) => ({ id: u.id, username: u.username, display_name: u.display_name, dept: u.dept, role: u.role, active: u.active })));
}));

r.post('/users', requireRole('ADMIN'), ah((req, res) => {
  const { username, display_name: dn, dept, email, role, password } = req.body;
  if (!username || !dn) throw new HttpError(400, '아이디와 이름은 필수입니다.');
  if (!ROLES.includes(role)) throw new HttpError(400, '권한 값 오류');
  if (String(password || '').length < 8) throw new HttpError(400, '초기 비밀번호는 8자 이상');
  if (get('SELECT 1 FROM users WHERE username = ?', username)) throw new HttpError(400, '이미 있는 아이디');
  const id = Number(run('INSERT INTO users(username, display_name, dept, email, role, password_hash, must_change_password, created_at) VALUES(?,?,?,?,?,?,1,?)', username, dn, dept || null, email || null, role, hashPassword(password), now()).lastInsertRowid);
  res.json(publicUser(get('SELECT * FROM users WHERE id = ?', id)));
}));

r.put('/users/:id', requireRole('ADMIN'), ah((req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) throw new HttpError(404, '사용자 없음');
  const role = req.body.role ?? u.role;
  if (!ROLES.includes(role)) throw new HttpError(400, '권한 값 오류');
  const active = req.body.active == null ? u.active : (req.body.active ? 1 : 0);
  if (u.id === req.user.id && (role !== 'ADMIN' || !active)) throw new HttpError(400, '본인의 관리자 권한은 해제할 수 없습니다.');
  run('UPDATE users SET display_name = ?, dept = ?, email = ?, role = ?, active = ?, updated_at = ? WHERE id = ?', req.body.display_name ?? u.display_name, req.body.dept ?? u.dept, req.body.email ?? u.email, role, active, now(), u.id);
  if (req.body.password) {
    if (String(req.body.password).length < 8) throw new HttpError(400, '비밀번호는 8자 이상');
    run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', hashPassword(req.body.password), u.id);
    run('DELETE FROM sessions WHERE user_id = ?', u.id);
  }
  if (!active) run('DELETE FROM sessions WHERE user_id = ?', u.id);
  res.json(publicUser(get('SELECT * FROM users WHERE id = ?', u.id)));
}));

/* ------------------------------ 프로그램 설정 ------------------------------ */
r.get('/settings', ah((_req, res) => res.json(Object.fromEntries(all('SELECT key, value FROM app_settings').map((x) => [x.key, x.value])))));
r.get('/server-info', requireRole('ADMIN'), ah((_req, res) => {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '127.0.0.1';
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  res.json({
    host, port, lan_shared: host === '0.0.0.0',
    urls: host === '0.0.0.0' ? ips.map((ip) => `http://${ip}:${port}`) : [`http://${host}:${port}`],
    data_dir: DATA_DIR, backup_hour: process.env.PLANTEC_BACKUP_HOUR ?? '', backup_keep: process.env.PLANTEC_BACKUP_KEEP ?? '30',
    node: process.version, users: get('SELECT COUNT(*) n FROM users WHERE active = 1').n,
  });
}));

r.put('/settings', requireRole('ADMIN'), ah((req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) run('INSERT INTO app_settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v == null ? null : String(v));
  res.json({ ok: true });
}));

/* ------------------------------ 백업 및 복구 ------------------------------ */
function addDir(zip, dir, zipPath) {
  if (fs.existsSync(dir)) zip.addLocalFolder(dir, zipPath);
}

export function createBackup(label = 'manual') {
  const stamp = now().replace(/[-:T]/g, '').slice(0, 14);
  const tmpDb = path.join(BACKUP_DIR, `tmp-${stamp}.db`);
  fs.rmSync(tmpDb, { force: true });
  db.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`);
  const zip = new AdmZip();
  zip.addLocalFile(tmpDb, '', 'plantec.db');
  addDir(zip, FILES_DIR, 'files');
  addDir(zip, path.join(DATA_DIR, 'law_versions'), 'law_versions');
  zip.addFile('backup.json', Buffer.from(JSON.stringify({ created_at: now(), label, app: 'PLANTEC Permitting System' }, null, 2)));
  const name = `plantec-backup-${stamp}-${label.replace(/[^a-z0-9-]/gi, '')}.zip`;
  zip.writeZip(path.join(BACKUP_DIR, name));
  fs.rmSync(tmpDb, { force: true });
  return name;
}

r.get('/backups', requireRole('ADMIN'), ah((_req, res) => {
  res.json(fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.zip')).sort().reverse().map((f) => {
    const st = fs.statSync(path.join(BACKUP_DIR, f));
    return { name: f, size: st.size, created_at: st.mtime.toISOString() };
  }));
}));

r.post('/backups', requireRole('ADMIN'), ah((_req, res) => res.json({ name: createBackup('manual') })));

r.get('/backups/:name', requireRole('ADMIN'), ah((req, res) => {
  const name = path.basename(req.params.name);
  const file = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(file)) throw new HttpError(404, '백업 없음');
  res.download(file, name);
}));

function restoreFromZip(zipFile) {
  const zip = new AdmZip(zipFile);
  const entry = zip.getEntry('plantec.db');
  if (!entry || !zip.getEntry('backup.json')) throw new HttpError(400, 'PLANTEC 백업 파일이 아닙니다.');
  const safety = createBackup('pre-restore');
  closeDb();
  try {
    for (const ext of ['', '-wal', '-shm']) fs.rmSync(DB_PATH + ext, { force: true });
    fs.writeFileSync(DB_PATH, entry.getData());
    fs.rmSync(FILES_DIR, { recursive: true, force: true });
    fs.mkdirSync(FILES_DIR, { recursive: true });
    const lv = path.join(DATA_DIR, 'law_versions');
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      if (e.entryName.startsWith('files/')) fs.writeFileSync(path.join(FILES_DIR, path.basename(e.entryName)), e.getData());
      if (e.entryName.startsWith('law_versions/')) { fs.mkdirSync(lv, { recursive: true }); fs.writeFileSync(path.join(lv, path.basename(e.entryName)), e.getData()); }
    }
  } finally {
    openDb();
    invalidateHolidays();
  }
  return safety;
}

r.post('/backups/restore', requireRole('ADMIN'), upload.single('file'), ah((req, res) => {
  let file;
  if (req.file) file = req.file.path;
  else if (req.body.name) file = path.join(BACKUP_DIR, path.basename(req.body.name));
  if (!file || !fs.existsSync(file)) throw new HttpError(400, '복구할 백업 파일을 지정하세요.');
  const safety = restoreFromZip(file);
  if (req.file) fs.rmSync(req.file.path, { force: true });
  res.json({ ok: true, pre_restore_backup: safety, message: '복구 완료. 모든 사용자는 다시 로그인해야 할 수 있습니다.' });
}));

export default r;
