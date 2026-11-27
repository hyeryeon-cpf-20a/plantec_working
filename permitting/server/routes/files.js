// 공통 문서함 · 첨부파일 · Revision 관리. 원본 파일은 서버 data/files 에만 저장 (외부 업로드 없음)
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, now, tx, nextCode, FILES_DIR } from '../db.js';
import { assertProject, HttpError } from '../auth.js';
import { ah } from '../util.js';
import { logHistory } from '../history.js';

const r = Router();
const MAX_MB = Number(process.env.PLANTEC_MAX_UPLOAD_MB || 500);
const upload = multer({
  storage: multer.diskStorage({
    destination: FILES_DIR,
    filename: (_req, _file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`),
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
});
const U = (req) => req.user.display_name;
const fixName = (n) => { try { return Buffer.from(n, 'latin1').toString('utf8'); } catch { return n; } };

function sha256(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

const ENTITY_SQL = {
  DOC_ITEM: 'SELECT p.project_id, p.id permit_id, d.name label FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE d.id = ?',
  INSPECTION: 'SELECT project_id, permit_id, name label FROM project_inspection WHERE id = ?',
  SUPPLEMENT: 'SELECT p.project_id, p.id permit_id, s.content label FROM permit_supplement s JOIN project_permit p ON p.id = s.permit_id WHERE s.id = ?',
  CERTIFICATE: 'SELECT p.project_id, p.id permit_id, c.cert_type label FROM permit_certificate c JOIN project_permit p ON p.id = c.permit_id WHERE c.id = ?',
};
function entityOf(pid, type, id) {
  if (!ENTITY_SQL[type]) throw new HttpError(400, `알 수 없는 연결 대상: ${type}`);
  const e = get(ENTITY_SQL[type], id);
  if (!e || e.project_id !== pid) throw new HttpError(404, '연결 대상 없음');
  return e;
}

function nextRevision(docId) {
  const n = get('SELECT COUNT(*) n FROM document_revision WHERE document_id = ?', docId).n;
  return String(n);
}

function addRevision(docId, file, revision, note, user) {
  const rev = revision && String(revision).trim() ? String(revision).trim() : nextRevision(docId);
  if (get('SELECT 1 FROM document_revision WHERE document_id = ? AND revision = ? AND deleted = 0', docId, rev)) {
    fs.rmSync(file.path, { force: true });
    throw new HttpError(400, `Revision '${rev}'이 이미 있습니다.`);
  }
  const r2 = run(`INSERT INTO document_revision(document_id, revision, file_name, stored_name, mime, size, sha256, note, uploaded_by, uploaded_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
    docId, rev, fixName(file.originalname), path.basename(file.path), file.mimetype, file.size, sha256(file.path), note || null, user, now());
  const revId = Number(r2.lastInsertRowid);
  run('UPDATE project_document SET current_rev_id = ?, updated_at = ? WHERE id = ?', revId, now(), docId);
  return { revId, rev };
}

/** 문서 개정 시 연결된 인허가 제출서류 재검토 표시 */
function flagLinkedItems(pid, docId, rev, user) {
  const links = all('SELECT * FROM doc_link WHERE document_id = ?', docId);
  const affected = [];
  for (const l of links) {
    if (l.entity_type !== 'DOC_ITEM') continue;
    const item = get('SELECT d.*, p.permit_uid, p.name permit_name FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE d.id = ?', l.entity_id);
    if (!item) continue;
    run('UPDATE permit_doc_item SET needs_review = 1, review_reason = ? WHERE id = ?', `연결 문서 개정 (Rev ${rev}) — 내용 재검토${l.submitted_rev_id ? ' · 제출본 Revision은 별도 보존됨' : ''}`, item.id);
    logHistory({ projectId: pid, entity: 'DOC_ITEM', entityId: item.id, action: 'DOC_REVISED', note: `문서 ${docId} Rev ${rev}`, user });
    affected.push({ permit_uid: item.permit_uid, permit_name: item.permit_name, doc_uid: item.doc_uid, name: item.name, submitted: !!l.submitted_rev_id });
  }
  return affected;
}

function docDetail(doc) {
  return {
    ...doc,
    revisions: all('SELECT * FROM document_revision WHERE document_id = ? AND deleted = 0 ORDER BY id DESC', doc.id),
    links: all('SELECT l.*, lr.revision linked_revision, sr.revision submitted_revision FROM doc_link l LEFT JOIN document_revision lr ON lr.id = l.linked_rev_id LEFT JOIN document_revision sr ON sr.id = l.submitted_rev_id WHERE l.document_id = ?', doc.id).map((l) => {
      const e = ENTITY_SQL[l.entity_type] ? get(ENTITY_SQL[l.entity_type], l.entity_id) : null;
      const permit = e?.permit_id ? get('SELECT permit_uid, name FROM project_permit WHERE id = ?', e.permit_id) : null;
      return { ...l, label: e?.label, permit_uid: permit?.permit_uid, permit_name: permit?.name, outdated: l.linked_rev_id !== doc.current_rev_id };
    }),
  };
}

r.get('/projects/:pid/documents', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const common = req.query.common === '1';
  const docs = all(`SELECT d.*, r.revision current_revision, r.file_name current_file, r.size current_size, r.uploaded_at current_uploaded_at, r.uploaded_by current_uploaded_by,
      (SELECT COUNT(*) FROM doc_link l WHERE l.document_id = d.id) link_count
    FROM project_document d LEFT JOIN document_revision r ON r.id = d.current_rev_id WHERE d.project_id = ? AND d.deleted = 0 ${common ? 'AND d.is_common = 1' : ''} ORDER BY d.doc_uid`, req.params.pid);
  res.json(docs);
}));

r.get('/projects/:pid/documents/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const d = get('SELECT * FROM project_document WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!d) throw new HttpError(404, '문서 없음');
  res.json(docDetail(d));
}));

r.post('/projects/:pid/documents', upload.single('file'), ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  if (!req.file) throw new HttpError(400, '파일을 선택하세요.');
  const title = req.body.title || fixName(req.file.originalname);
  const id = tx(() => {
    const uid = nextCode(req.params.pid, 'DOC', 4);
    const r2 = run('INSERT INTO project_document(project_id, doc_uid, title, doc_no, doc_type, is_common, created_at, updated_at, created_by) VALUES(?,?,?,?,?,?,?,?,?)',
      req.params.pid, uid, title, req.body.doc_no || null, req.body.doc_type || null, req.body.is_common === '0' ? 0 : 1, now(), now(), U(req));
    const nid = Number(r2.lastInsertRowid);
    addRevision(nid, req.file, req.body.revision || '0', req.body.note, U(req));
    logHistory({ projectId: req.params.pid, entity: 'DOCUMENT', entityId: nid, action: 'CREATE', note: title, user: U(req) });
    return nid;
  });
  res.json(docDetail(get('SELECT * FROM project_document WHERE id = ?', id)));
}));

r.put('/projects/:pid/documents/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const d = get('SELECT * FROM project_document WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!d) throw new HttpError(404, '문서 없음');
  const title = req.body.title ?? d.title;
  run('UPDATE project_document SET title = ?, doc_no = ?, doc_type = ?, updated_at = ? WHERE id = ?', title, req.body.doc_no ?? d.doc_no, req.body.doc_type ?? d.doc_type, now(), d.id);
  logHistory({ projectId: req.params.pid, entity: 'DOCUMENT', entityId: d.id, action: 'UPDATE', note: JSON.stringify(req.body), user: U(req) });
  res.json(docDetail(get('SELECT * FROM project_document WHERE id = ?', d.id)));
}));

r.post('/projects/:pid/documents/:id/revisions', upload.single('file'), ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const d = get('SELECT * FROM project_document WHERE id = ? AND project_id = ? AND deleted = 0', req.params.id, req.params.pid);
  if (!d) throw new HttpError(404, '문서 없음');
  if (!req.file) throw new HttpError(400, '파일을 선택하세요.');
  const result = tx(() => {
    const { rev } = addRevision(d.id, req.file, req.body.revision, req.body.note, U(req));
    logHistory({ projectId: req.params.pid, entity: 'DOCUMENT', entityId: d.id, action: 'REVISION', note: `Rev ${rev}`, user: U(req) });
    return { rev, affected: flagLinkedItems(req.params.pid, d.id, rev, U(req)) };
  });
  res.json({ ...docDetail(get('SELECT * FROM project_document WHERE id = ?', d.id)), affected: result.affected });
}));

r.delete('/projects/:pid/documents/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const d = get('SELECT * FROM project_document WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!d) throw new HttpError(404, '문서 없음');
  if (get('SELECT 1 FROM doc_link WHERE document_id = ? AND submitted_rev_id IS NOT NULL', d.id)) throw new HttpError(400, '이미 제출된 서류에 연결된 문서는 삭제할 수 없습니다 (제출 이력 보존).');
  tx(() => {
    run('DELETE FROM doc_link WHERE document_id = ?', d.id);
    run('UPDATE project_document SET deleted = 1, updated_at = ? WHERE id = ?', now(), d.id);
    logHistory({ projectId: req.params.pid, entity: 'DOCUMENT', entityId: d.id, action: 'DELETE', note: d.title, user: U(req) });
  });
  res.json({ ok: true });
}));

r.delete('/projects/:pid/revisions/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const rv = get('SELECT r.*, d.project_id, d.current_rev_id FROM document_revision r JOIN project_document d ON d.id = r.document_id WHERE r.id = ?', req.params.id);
  if (!rv || rv.project_id !== req.params.pid) throw new HttpError(404, 'Revision 없음');
  if (get('SELECT 1 FROM doc_link WHERE submitted_rev_id = ?', rv.id)) throw new HttpError(400, '제출 당시 Revision은 삭제할 수 없습니다.');
  tx(() => {
    run('UPDATE document_revision SET deleted = 1 WHERE id = ?', rv.id);
    if (rv.current_rev_id === rv.id) {
      const prev = get('SELECT id FROM document_revision WHERE document_id = ? AND deleted = 0 ORDER BY id DESC LIMIT 1', rv.document_id);
      run('UPDATE project_document SET current_rev_id = ? WHERE id = ?', prev?.id ?? null, rv.document_id);
    }
    logHistory({ projectId: req.params.pid, entity: 'DOCUMENT', entityId: rv.document_id, action: 'REVISION_DELETE', note: `Rev ${rv.revision} ${rv.file_name}`, user: U(req) });
  });
  res.json({ ok: true });
}));

/** 항목에 직접 파일 첨부 (document_id 지정 시 해당 문서의 새 Revision = 교체) */
r.post('/projects/:pid/attach/:etype/:eid', upload.single('file'), ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const { etype } = req.params; const eid = Number(req.params.eid);
  const e = entityOf(req.params.pid, etype, eid);
  if (!req.file) throw new HttpError(400, '파일을 선택하세요.');
  const out = tx(() => {
    if (req.body.document_id) {
      const d = get('SELECT * FROM project_document WHERE id = ? AND project_id = ?', req.body.document_id, req.params.pid);
      if (!d) throw new HttpError(404, '문서 없음');
      const { revId, rev } = addRevision(d.id, req.file, req.body.revision, req.body.note, U(req));
      run('UPDATE doc_link SET linked_rev_id = ? WHERE entity_type = ? AND entity_id = ? AND document_id = ?', revId, etype, eid, d.id);
      const affected = flagLinkedItems(req.params.pid, d.id, rev, U(req)).filter((a) => !(etype === 'DOC_ITEM'));
      if (etype === 'DOC_ITEM') run('UPDATE permit_doc_item SET revision = ?, needs_review = 0, review_reason = NULL WHERE id = ?', rev, eid);
      logHistory({ projectId: req.params.pid, entity: etype, entityId: eid, action: 'FILE_REPLACE', note: `${d.doc_uid} Rev ${rev} ${fixName(req.file.originalname)}`, user: U(req) });
      return { document_id: d.id, affected };
    }
    const uid = nextCode(req.params.pid, 'DOC', 4);
    const r2 = run('INSERT INTO project_document(project_id, doc_uid, title, doc_no, doc_type, is_common, created_at, updated_at, created_by) VALUES(?,?,?,?,?,0,?,?,?)',
      req.params.pid, uid, req.body.title || fixName(req.file.originalname), req.body.doc_no || null, req.body.doc_type || null, now(), now(), U(req));
    const docId = Number(r2.lastInsertRowid);
    const { revId, rev } = addRevision(docId, req.file, req.body.revision || '0', req.body.note, U(req));
    run('INSERT INTO doc_link(entity_type, entity_id, document_id, linked_rev_id, linked_at, linked_by) VALUES(?,?,?,?,?,?)', etype, eid, docId, revId, now(), U(req));
    if (etype === 'DOC_ITEM') run('UPDATE permit_doc_item SET revision = COALESCE(revision, ?) WHERE id = ?', rev, eid);
    logHistory({ projectId: req.params.pid, entity: etype, entityId: eid, action: 'FILE_ATTACH', note: `${uid} ${fixName(req.file.originalname)}`, user: U(req) });
    if (e.permit_id) logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: e.permit_id, action: 'FILE_ATTACH', note: `${etype} ${e.label}: ${fixName(req.file.originalname)}`, user: U(req) });
    return { document_id: docId };
  });
  res.json(out);
}));

r.post('/projects/:pid/links', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const { entity_type: et, entity_id: eid, document_id: did } = req.body;
  entityOf(req.params.pid, et, eid);
  const d = get('SELECT * FROM project_document WHERE id = ? AND project_id = ? AND deleted = 0', did, req.params.pid);
  if (!d) throw new HttpError(404, '문서 없음');
  run('INSERT OR IGNORE INTO doc_link(entity_type, entity_id, document_id, linked_rev_id, linked_at, linked_by) VALUES(?,?,?,?,?,?)', et, eid, d.id, d.current_rev_id, now(), U(req));
  logHistory({ projectId: req.params.pid, entity: et, entityId: eid, action: 'LINK_DOCUMENT', note: `${d.doc_uid} ${d.title}`, user: U(req) });
  res.json({ ok: true });
}));

r.delete('/projects/:pid/links/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const l = get('SELECT l.*, d.project_id, d.doc_uid, d.title, d.is_common FROM doc_link l JOIN project_document d ON d.id = l.document_id WHERE l.id = ?', req.params.id);
  if (!l || l.project_id !== req.params.pid) throw new HttpError(404, '연결 없음');
  if (l.submitted_rev_id) throw new HttpError(400, '제출 완료된 서류의 첨부는 연결 해제할 수 없습니다 (제출본 보존). 새 Revision을 첨부하세요.');
  tx(() => {
    run('DELETE FROM doc_link WHERE id = ?', l.id);
    // 항목 전용 첨부(공통 문서 아님)이고 다른 연결이 없으면 문서도 휴지통 처리
    if (!l.is_common && !get('SELECT 1 FROM doc_link WHERE document_id = ?', l.document_id)) run('UPDATE project_document SET deleted = 1 WHERE id = ?', l.document_id);
    logHistory({ projectId: req.params.pid, entity: l.entity_type, entityId: l.entity_id, action: 'UNLINK_DOCUMENT', note: `${l.doc_uid} ${l.title}`, user: U(req) });
  });
  res.json({ ok: true });
}));

r.get('/files/:revId', ah((req, res) => {
  const rv = get('SELECT r.*, d.project_id FROM document_revision r JOIN project_document d ON d.id = r.document_id WHERE r.id = ?', req.params.revId);
  if (!rv) throw new HttpError(404, '파일 없음');
  assertProject(req.user, rv.project_id);
  const file = path.join(FILES_DIR, rv.stored_name);
  if (!fs.existsSync(file)) throw new HttpError(410, '원본 파일이 저장소에 없습니다.');
  const inline = req.query.inline === '1' && /^(application\/pdf|image\/)/.test(rv.mime || '');
  res.setHeader('Content-Type', rv.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(rv.file_name)}`);
  fs.createReadStream(file).pipe(res);
}));

export default r;
