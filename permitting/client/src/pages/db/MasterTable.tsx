import React, { useState } from 'react';
import { api, download } from '../../api';
import { useUser } from '../../App';
import { useData, useRun, Modal, Badge, TestBadge, fmtDT, clearLookupCache, Loading } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { Form } from '../../ui/form';
import { MASTER_TABLES } from '../../shared';

export default function MasterTable({ table, embedded }: { table: string; embedded?: boolean }) {
  const def = MASTER_TABLES[table];
  const user = useUser();
  const admin = ['ADMIN', 'DB_ADMIN'].includes(user.role);
  const [inactive, setInactive] = useState(false);
  const { data, reload } = useData(() => api.get(`/master/${table}${inactive ? '?inactive=1' : ''}`), [table, inactive]);
  const [edit, setEdit] = useState<any>(null);
  if (!def) return <div className="banner danger">알 수 없는 DB: {table}</div>;
  const listCols = def.fields.filter((f: any) => !f.meta && f.type !== 'longtext').slice(0, 9);
  return (
    <div>
      {!embedded && <div className="page-head"><h1>{def.label}</h1><span className="tag mono">{table}</span><span className="sub">{def.desc}</span><div className="grow" />
        <button className="btn" onClick={() => download(`/master/template.xlsx?tables=${table}`)}>Import Template</button>
        <button className="btn" onClick={() => download(`/master/export.xlsx?tables=${table}`)}>Excel Export</button>
        <button className="btn" onClick={() => download(`/master/${table}/export.csv`)}>CSV Export</button>
        <a className="btn" href="#/db/import">Import</a>
        {admin && <button className="btn primary" onClick={() => setEdit(Object.fromEntries(def.fields.filter((f: any) => f.default !== undefined).map((f: any) => [f.name, f.default])))}>+ 추가</button>}</div>}
      {!embedded && <div className="banner warn">확인되지 않은 법령·조문·기한·처리기간은 등록하지 마십시오. 실제 법령 데이터는 data_class=REAL, 테스트 데이터는 TEST로 구분합니다. 삭제는 비활성화로 처리되어 이력과 기존 프로젝트 판정 근거가 보존됩니다.</div>}
      <div className="panel">
        <DataTable rows={data || []} rowKey={def.pk} onRow={(r) => setEdit(r)} rowClass={(r) => (r._active ? '' : 'inactive')}
          toolbar={<>{embedded && admin && <button className="btn sm primary" onClick={() => setEdit(Object.fromEntries(def.fields.filter((f: any) => f.default !== undefined).map((f: any) => [f.name, f.default])))}>+ 추가</button>}<label className="small"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> 비활성 포함</label></>}
          cols={[
            ...listCols.map((f: any) => ({ key: f.name, label: f.label, filter: f.type === 'enum' || f.type === 'ref', render: (r: any) => f.type === 'bool' ? (r[f.name] == null ? '' : r[f.name] ? 'Y' : 'N') : f.type === 'expr' ? <span className="mono small">{r[f.name]}</span> : r[f.name] })),
            { key: 'data_class', label: '구분', filter: true, render: (r: any) => r.data_class === 'TEST' ? <TestBadge dc="TEST" /> : <Badge s="REAL" tone="blue" plain /> },
            { key: 'verification_status', label: '검증', filter: true, render: (r: any) => <Badge s={r.verification_status} /> },
            { key: 'effective_date', label: '시행일' }, { key: '_rev', label: 'rev', num: true },
          ]} />
      </div>
      {edit && <MasterEdit table={table} value={edit} admin={admin} onClose={() => setEdit(null)} onDone={() => { setEdit(null); clearLookupCache(); reload(); }} />}
    </div>
  );
}

function MasterEdit({ table, value, admin, onClose, onDone }: any) {
  const def = MASTER_TABLES[table];
  const run = useRun();
  const isNew = value._rev == null;
  const [v, setV] = useState<any>(value);
  const { data: hist } = useData(() => (isNew ? Promise.resolve(null) : api.get(`/master/${table}/${encodeURIComponent(value[def.pk])}`)), [table, value[def.pk]]);
  const fields = def.fields.map((f: any) => (f.name === def.pk && !isNew ? { ...f, readonly: true } : f));
  return (
    <Modal title={`${def.label} — ${isNew ? '추가' : v[def.pk]}`} onClose={onClose} size="wide"
      footer={<>{!isNew && admin && v._active ? <button className="btn danger" onClick={async () => { if (confirm('비활성화할까요? (삭제하지 않고 이력 보존)')) { const r = await run(() => api.del(`/master/${table}/${encodeURIComponent(v[def.pk])}`), '비활성화됨'); if (r) onDone(); } }}>비활성화</button> : null}
        <div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{admin && <button className="btn primary" onClick={async () => { const r = await run(() => api.post(`/master/${table}`, v), '저장됨'); if (r) onDone(); }}>{!isNew && !v._active ? '재활성화 · 저장' : '저장'}</button>}</>}>
      {v.data_class === 'TEST' && <div className="banner test">테스트 데이터 — 실제 법령 아님</div>}
      {!isNew && <p className="small muted">rev {v._rev} · 최종 수정 {fmtDT(v._updated_at)} {v._updated_by} — 저장 시 rev 충돌을 검사합니다.</p>}
      <Form fields={fields} value={v} onChange={setV} />
      {hist?.history?.length > 0 && <>
        <h3 style={{ margin: '14px 0 6px' }}>변경 이력 (법령 버전 관리)</h3>
        <table className="tbl"><thead><tr><th>rev</th><th>구분</th><th>일시</th><th>사용자</th><th>변경 항목</th><th>Import</th></tr></thead>
          <tbody>{hist.history.map((h: any) => { const b = JSON.parse(h.before || 'null'); const a = JSON.parse(h.after || 'null'); const ch = a && b ? Object.keys(a).filter((k) => !k.startsWith('_') && String(a[k] ?? '') !== String(b[k] ?? '')) : []; return (
            <tr key={h.id}><td>{h.rev}</td><td>{h.action}</td><td className="small">{fmtDT(h.at)}</td><td>{h.user_name}</td><td className="small">{ch.map((k) => `${k}: ${b[k] ?? ''} → ${a[k] ?? ''}`).join(' / ')}</td><td>{h.import_id ? `#${h.import_id}` : ''}</td></tr>); })}</tbody></table>
      </>}
      {!hist && !isNew && <Loading />}
    </Modal>
  );
}
