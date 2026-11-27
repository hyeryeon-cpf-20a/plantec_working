import React, { useState } from 'react';
import { api, download } from '../../api';
import { useUser } from '../../App';
import { useData, useRun, FileDrop, Badge, fmtDT, clearLookupCache, Tabs } from '../../ui/core';
import { MASTER_TABLES } from '../../shared';

export default function ImportExport() {
  const user = useUser();
  const admin = ['ADMIN', 'DB_ADMIN'].includes(user.role);
  const { data: meta } = useData(() => api.get('/master/meta'), []);
  const { data: jobs, reload: rj } = useData(() => api.get('/master/import-jobs'), []);
  const { data: versions, reload: rv } = useData(() => api.get('/master/versions'), []);
  const { data: fdef } = useData(() => api.get('/master/field-definitions'), []);
  const [table, setTable] = useState('');
  const [result, setResult] = useState<any>(null);
  const [tab, setTab] = useState('import');
  const [defTable, setDefTable] = useState('PERMIT_MASTER');
  const run = useRun();
  return (
    <div>
      <div className="page-head"><h1>Excel Import / Export</h1><span className="sub">DB별 Import Template · 필드 정의서 · 업로드 검증 · 법령 버전 관리</span></div>
      <Tabs tabs={[{ key: 'import', label: 'Import / Export' }, { key: 'fields', label: '필드 정의서' }, { key: 'versions', label: '법령 버전 관리' }]} value={tab} onChange={setTab} />
      {tab === 'import' && <>
        <div className="panel"><div className="ph"><h3>Template · Export</h3></div><div className="pb row">
          <button className="btn primary" onClick={() => download('/master/template.xlsx')}>전체 DB Import Template (xlsx)</button>
          <button className="btn" onClick={() => download('/master/export.xlsx')}>전체 DB Export (xlsx)</button>
          <select className="inp" style={{ width: 240 }} id="tt" defaultValue="">{<option value="">DB 선택…</option>}{(meta?.order || []).map((t: string) => <option key={t} value={t}>{MASTER_TABLES[t].label} ({t})</option>)}</select>
          <button className="btn" onClick={() => { const t = (document.getElementById('tt') as HTMLSelectElement).value; if (t) download(`/master/template.xlsx?tables=${t}`); }}>선택 DB Template</button>
          <button className="btn" onClick={() => { const t = (document.getElementById('tt') as HTMLSelectElement).value; if (t) download(`/master/export.xlsx?tables=${t}`); }}>선택 DB Export</button>
          <button className="btn" onClick={() => { const t = (document.getElementById('tt') as HTMLSelectElement).value; if (t) download(`/master/${t}/export.csv`); }}>선택 DB CSV</button>
        </div></div>
        {admin ? <div className="panel"><div className="ph"><h3>업로드 (검증 후 반영)</h3></div><div className="pb">
          <p className="small">시트명이 DB 명칭(예: PERMIT_MASTER)이면 여러 DB를 한 파일로 업로드할 수 있습니다. CSV 또는 시트명이 다른 경우 대상 DB를 선택하세요. 필수 누락 · ID 중복 · 참조 오류 · 형식/단위/날짜/조건식 오류 · 버전 충돌이 하나라도 있으면 반영할 수 없습니다.</p>
          <div className="row" style={{ marginBottom: 6 }}><select className="inp" style={{ width: 260 }} value={table} onChange={(e) => setTable(e.target.value)}><option value="">대상 DB: 시트명으로 자동 인식</option>{(meta?.order || []).map((t: string) => <option key={t} value={t}>{t}</option>)}</select></div>
          <FileDrop multiple={false} accept=".xlsx,.xlsm,.csv" label="Excel(.xlsx) 또는 CSV 파일을 끌어다 놓기 / 클릭" onFiles={async (f) => { const r = await run(() => api.upload('/master/import', f[0], { table })); if (r) { setResult(r); rj(); } }} />
        </div></div> : <div className="banner warn">업로드는 DB 관리자 권한이 필요합니다.</div>}
        {result && <div className="panel"><div className="ph"><h3>검증 결과 — 작업 #{result.job_id}</h3>{result.error_count ? <Badge s={`오류 ${result.error_count}건 — 반영 불가`} tone="red" /> : <Badge s="오류 없음" tone="green" />}
          {!result.error_count && <button className="btn primary" onClick={async () => { const r = await run(() => api.post(`/master/import/${result.job_id}/commit`), 'DB 반영 완료'); if (r) { setResult({ ...result, committed: r }); clearLookupCache(); rj(); } }}>DB 반영</button>}</div>
          <div className="pb">
            {result.committed && <div className="banner info">반영 완료: {Object.entries(result.committed).map(([t, c]: any) => `${t} 신규 ${c.insert} · 수정 ${c.update} · 동일 ${c.unchanged}`).join(' / ')}</div>}
            {Object.entries(result.tables).map(([t, v]: any) => (
              <div key={t} style={{ marginBottom: 12 }}><h3>{t} <span className="small muted">전체 {v.counts.total} · 신규 {v.counts.insert} · 변경 {v.counts.update} · 동일 {v.counts.unchanged} · 오류 {v.counts.errors}</span></h3>
                {v.errors.length > 0 && <table className="tbl" style={{ marginTop: 4 }}><thead><tr><th>행</th><th>필드</th><th>오류</th></tr></thead><tbody>{v.errors.map((e: any, i: number) => <tr key={i}><td>{e.line}</td><td className="mono">{e.field}</td><td style={{ color: 'var(--red)' }}>{e.message}</td></tr>)}</tbody></table>}
                {v.changes.length > 0 && <details style={{ marginTop: 4 }}><summary className="small">기존 데이터와 변경사항 ({v.changes.length})</summary>
                  <table className="tbl"><thead><tr><th>행</th><th>키</th><th>구분</th><th>변경 내용</th></tr></thead><tbody>{v.changes.map((c: any) => <tr key={c.line}><td>{c.line}</td><td>{c.key}</td><td><Badge s={c.action === 'insert' ? '신규' : '변경'} tone={c.action === 'insert' ? 'blue' : 'orange'} /></td>
                    <td className="small">{c.action === 'update' ? c.changed.map((k: string) => `${k}: ${c.before?.[k] ?? ''} → ${c.after?.[k] ?? ''}`).join(' / ') : ''}</td></tr>)}</tbody></table></details>}
              </div>))}
          </div></div>}
        <div className="panel"><div className="ph"><h3>Import 이력</h3></div>
          <table className="tbl"><thead><tr><th>#</th><th>일시</th><th>파일</th><th>DB</th><th>결과</th><th>사용자</th><th>반영</th></tr></thead>
            <tbody>{(jobs || []).map((j: any) => <tr key={j.id}><td>{j.id}</td><td className="small">{fmtDT(j.at)}</td><td>{j.file_name}</td><td className="small mono">{j.table_name}</td><td><Badge s={({ ERROR: '오류', VALIDATED: '검증됨(미반영)', COMMITTED: '반영 완료' } as any)[j.status]} tone={({ ERROR: 'red', VALIDATED: 'orange', COMMITTED: 'green' } as any)[j.status]} /></td><td>{j.user_name}</td><td className="small">{fmtDT(j.committed_at)}</td></tr>)}</tbody></table></div>
      </>}
      {tab === 'fields' && fdef && <div className="panel"><div className="ph"><h3>필드 정의서</h3><select className="inp" style={{ width: 280 }} value={defTable} onChange={(e) => setDefTable(e.target.value)}>{Object.keys(fdef).map((t) => <option key={t} value={t}>{fdef[t].label} ({t})</option>)}</select><button className="btn" onClick={() => download('/master/template.xlsx')}>Template (FIELDS 시트 포함)</button></div>
        <div className="pb"><p className="small">{fdef[defTable].desc} · PK: <span className="mono">{fdef[defTable].pk}</span></p>
          <table className="tbl"><thead><tr><th>필드명</th><th>항목명</th><th>형식</th><th>필수</th><th>PK</th><th>허용값</th><th>단위</th><th>참조</th><th>설명</th></tr></thead>
            <tbody>{fdef[defTable].fields.map((f: any) => <tr key={f.field}><td className="mono">{f.field}</td><td>{f.label}</td><td>{f.type}</td><td>{f.required}</td><td>{f.pk}</td><td className="small">{f.allowed}</td><td>{f.unit}</td><td className="mono small">{f.ref}</td><td className="small">{f.meta ? `[${f.meta}] ` : ''}{f.desc}</td></tr>)}</tbody></table></div></div>}
      {tab === 'versions' && <div className="panel"><div className="ph"><h3>법령 DB 버전 스냅샷</h3>
        {admin && <button className="btn primary" onClick={async () => { const label = prompt('버전명 (예: 2027-1차 법령 DB)'); if (!label) return; const description = prompt('설명') ?? ''; await run(() => api.post('/master/versions', { label, description }), '버전 생성'); rv(); }}>현재 DB 버전 저장</button>}</div>
        <div className="pb"><p className="small muted">모든 Master 레코드 변경은 rev와 함께 이력(master_history)에 자동 기록됩니다. 버전 스냅샷은 특정 시점 전체 법령 DB를 보존합니다. 각 프로젝트 인허가 건은 판정 시점 근거를 별도 보존하므로 법령 DB가 개정되어도 기존 승인 이력과 검토 근거가 소실되지 않습니다.</p>
          <table className="tbl"><thead><tr><th>#</th><th>버전명</th><th>설명</th><th>생성</th><th>레코드 수</th><th /></tr></thead>
            <tbody>{(versions || []).map((v: any) => <tr key={v.id}><td>{v.id}</td><td><b>{v.label}</b></td><td>{v.description}</td><td className="small">{fmtDT(v.created_at)} {v.created_by}</td><td className="small">{Object.values(v.counts).reduce((a: number, b: any) => a + b, 0) as number}</td><td><button className="btn sm" onClick={() => download(`/master/versions/${v.id}/download`)}>JSON</button></td></tr>)}</tbody></table></div></div>}
    </div>
  );
}
