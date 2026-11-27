import crypto from 'node:crypto';
import { all, get, run, now } from './db.js';

export const ROLES = ['ADMIN', 'DB_ADMIN', 'USER', 'VIEWER'];
export const PROJECT_ROLES = ['OWNER', 'EDITOR', 'VIEWER'];
const SESSION_HOURS = Number(process.env.PLANTEC_SESSION_HOURS || 12);

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const hash = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

export function ensureAdmin() {
  const n = get('SELECT COUNT(*) n FROM users').n;
  if (n === 0) {
    run(`INSERT INTO users(username, display_name, role, password_hash, must_change_password, created_at)
         VALUES('admin', '시스템 관리자', 'ADMIN', ?, 1, ?)`, hashPassword('admin'), now());
    console.log('[PLANTEC] 초기 관리자 계정 생성: admin / admin (최초 로그인 시 변경 필요)');
  }
}

export function login(username, password) {
  const u = get('SELECT * FROM users WHERE username = ? AND active = 1', username);
  if (!u || !verifyPassword(password, u.password_hash)) return null;
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString();
  run('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES(?,?,?,?)', token, u.id, now(), exp);
  run('DELETE FROM sessions WHERE expires_at < ?', now());
  return { token, user: publicUser(u) };
}

export function logout(token) {
  run('DELETE FROM sessions WHERE token = ?', token);
}

export function publicUser(u) {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  return rest;
}

export function userFromToken(token) {
  if (!token) return null;
  const s = get('SELECT * FROM sessions WHERE token = ? AND expires_at > ?', token, now());
  if (!s) return null;
  const u = get('SELECT * FROM users WHERE id = ? AND active = 1', s.user_id);
  return u ? publicUser(u) : null;
}

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

/** Express middleware: 인증 */
export function requireAuth(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query.token || null);
  const user = userFromToken(token);
  if (!user) return next(new HttpError(401, '로그인이 필요합니다.'));
  req.user = user;
  req.token = token;
  next();
}

export const isAdmin = (u) => u?.role === 'ADMIN';
export const isDbAdmin = (u) => u?.role === 'ADMIN' || u?.role === 'DB_ADMIN';

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.role)) return next(new HttpError(403, '권한이 없습니다.'));
    next();
  };
}

/** 프로젝트 접근권한: ADMIN 은 전체, 그 외는 멤버만 */
export function projectRole(user, projectId) {
  if (isAdmin(user)) return 'OWNER';
  const m = get('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?', projectId, user.id);
  if (!m) return null;
  if (user.role === 'VIEWER') return 'VIEWER';
  return m.role;
}

export function assertProject(user, projectId, write = false) {
  const p = get('SELECT id FROM projects WHERE id = ?', projectId);
  if (!p) throw new HttpError(404, '프로젝트를 찾을 수 없습니다.');
  const role = projectRole(user, projectId);
  if (!role) throw new HttpError(403, '이 프로젝트에 대한 접근권한이 없습니다.');
  if (write && role === 'VIEWER') throw new HttpError(403, '조회 권한만 있습니다.');
  return role;
}

export function visibleProjectIds(user) {
  if (isAdmin(user)) return null; // all
  return all('SELECT project_id FROM project_members WHERE user_id = ?', user.id).map((r) => r.project_id);
}
