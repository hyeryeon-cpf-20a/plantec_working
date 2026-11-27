import { run, all, now } from './db.js';
import { sameValue } from './master.js';

export function logHistory({ projectId, entity, entityId, action, field = null, before = null, after = null, note = null, user }) {
  run(`INSERT INTO history(project_id, entity, entity_id, action, field, before, after, note, user_name, at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`, projectId ?? null, entity, entityId == null ? null : String(entityId), action, field,
  before == null ? null : String(before), after == null ? null : String(after), note, user ?? null, now());
}

/** 변경된 필드마다 이력 기록. 반환: 변경 필드 목록 */
export function logChanges({ projectId, entity, entityId, before, after, user, fields, note }) {
  const changed = [];
  for (const f of fields ?? Object.keys(after)) {
    if (['updated_at', 'updated_by', 'created_at'].includes(f)) continue;
    if (!(f in after)) continue;
    if (!sameValue(before?.[f], after[f])) {
      changed.push(f);
      logHistory({ projectId, entity, entityId, action: 'UPDATE', field: f, before: before?.[f], after: after[f], user, note });
    }
  }
  return changed;
}

export function historyFor(entity, entityId) {
  return all('SELECT * FROM history WHERE entity = ? AND entity_id = ? ORDER BY id DESC', entity, String(entityId));
}
