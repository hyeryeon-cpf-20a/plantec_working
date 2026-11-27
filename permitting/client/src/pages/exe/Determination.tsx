import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Badge, TestBadge, fmtDT, navigate, Loading } from '../../ui/core';
import { EVAL_SCOPE_LABEL, POSITIVE } from './util';

export default function Determination({ runId }: { runId?: number }) {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data: runs, reload: rr } = useData(() => api.get(`/projects/${pid}/exe/runs`), [pid]);
  const current = runId || runs?.[0]?.id;
  const { data, reload } = useData(() => (current ? api.get(`/projects/${pid}/exe/runs/${current}`) : Promise.resolve(null)), [pid, current]);
  const [sel, setSel] = useState<number[]>([]);
  const [showNon, setShowNon] = useState(false);
  const [trace, setTrace] = useState<number | null>(null);
  const run = useRun();
  useEffect(() => { if (data) setSel(data.candidates.filter((c: any) => !c.applied && [...POSITIVE, '면제', '적용 제외'].includes(c.status)).map((c: any) => c.id)); }, [data]);
  const exec = async () => { const r = await run(() => api.post(`/projects/${pid}/exe/determine`), '판정 완료'); if (r) { rr(); navigate(`/p/${pid}/exe/determination/${r.run_id}`); } };
  if (!runs) return <Loading />;
  const cands = (data?.candidates || []).filter((c: any) => showNon || c.status !== '적용 비대상');
  return (
    <div>
      <div className="page-head"><h1>인허가 적용조건 판정</h1><span className="sub">유체·설비·배관·사업장 정보로 모든 법령의 허가·신고·승인·협의·심사·검사·감리 절차를 독립적으로 검토</span><div className="grow" />
        <select className="inp" style={{ width: 260 }} value={current || ''} onChange={(e) => navigate(`/p/${pid}/exe/determination/${e.target.value}`)}>{runs.map((r: any) => <option key={r.id} value={r.id}>#{r.id} {fmtDT(r.run_at)} {r.run_by}</option>)}</select>
        {canEdit && <button className="btn primary" onClick={exec}>판정 실행</button>}</div>
      {!current && <div className="banner info">판정 이력이 없습니다. "판정 실행"을 누르세요.</div>}
      {data && <>
        <div className="row" style={{ marginBottom: 8 }}>
          {Object.entries(data.run.summary).map(([k, v]: any) => <span key={k}><Badge s={k} /> <b>{v}</b></span>)}
          <span className="small muted">법령 기준일 {data.run.law_basis_date || '(전체)'} · 테스트 데이터 {data.run.use_test_data ? '사용' : '미사용'}</span>
        </div>
        {data.run.warnings.length > 0 && <div className="banner warn"><b>판정 경고</b><ul>{data.run.warnings.map((w: string) => <li key={w}>{w}</li>)}</ul></div>}
        <div className="banner info">정보가 부족하거나 법령 DB가 미구축된 경우 비대상으로 처리하지 않고 "추가 정보 필요" / "법령 DB 미구축"으로 표시합니다. 판정 결과는 담당자가 확인 후 반영하며, 반영 시 기존 인허가 건과 이력은 삭제되지 않습니다.</div>
        <div className="panel">
          <div className="ph"><h3>판정 후보 ({cands.length})</h3>
            <label className="small"><input type="checkbox" checked={showNon} onChange={(e) => setShowNon(e.target.checked)} /> 적용 비대상 포함 (판단 근거 확인)</label>
            {canEdit && <button className="btn primary" disabled={!sel.length} onClick={async () => { const r = await run(() => api.post(`/projects/${pid}/exe/runs/${current}/apply`, { candidate_ids: sel })); if (r) { alert(`반영 완료: 신규 ${r.created.length}건, 판정 변경 ${r.updated.length}건\n제출서류 체크리스트 · 검사 · 일정이 자동 생성되었습니다.`); reload(); } }}>선택 후보 인허가 목록에 반영 ({sel.length})</button>}</div>
          <table className="tbl"><thead><tr><th style={{ width: 26 }} /><th>인허가</th><th>분야</th><th>신청 단위</th><th>판정</th><th>관련 설비</th><th>적용 사유 / 필요 정보</th><th>기존 건</th><th /></tr></thead>
            <tbody>{cands.map((c: any) => (
              <React.Fragment key={c.id}>
                <tr className={c.applied ? 'applied' : ''}>
                  <td>{c.status !== '적용 비대상' && <input type="checkbox" checked={sel.includes(c.id)} onChange={() => setSel(sel.includes(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id])} />}</td>
                  <td><b>{c.permit_name}</b> <TestBadge dc={c.data_class} /><div className="small muted mono">{c.permit_code}</div></td>
                  <td>{c.category}</td><td className="small">{EVAL_SCOPE_LABEL[c.unit_scope] || c.unit_scope}<div>{c.unit_label}</div></td>
                  <td><Badge s={c.status} />{c.deemed_by && <div className="small">상위: {c.deemed_by.host_name}{c.deemed_by.needs_consultation ? ' · 협의 필요' : ''}</div>}</td>
                  <td className="small">{c.assets.filter(Boolean).join(', ')}</td>
                  <td className="small">{c.reasons.map((r: string, i: number) => <div key={i}>{r}</div>)}{c.missing.length > 0 && <div style={{ color: 'var(--orange)' }}>필요 정보: {c.missing.join(', ')}</div>}</td>
                  <td className="small">{c.existing_permit_id ? <a href={`#/p/${pid}/exe/permits/${c.existing_permit_id}`}>보기</a> : '신규'}{c.applied ? ' · 반영됨' : ''}</td>
                  <td><button className="btn sm" onClick={() => setTrace(trace === c.id ? null : c.id)}>근거</button></td>
                </tr>
                {trace === c.id && <tr><td /><td colSpan={8}><div className="trace">{c.trace.map((t: any) => `[${t.kind}] ${t.id}${t.scope ? ` · ${t.scope}` : ''}${t.context ? ` · ${t.context}` : ''}\n  조건: ${t.condition || '(없음)'}\n  결과: ${t.result || '-'}${t.missing?.length ? ` (누락: ${t.missing.join(', ')})` : ''}${t.exemptions ? `\n  제외/면제: ${t.exemptions.map((e: any) => `${e.id}=${e.result}`).join(', ')}` : ''}${t.law ? `\n  근거: ${t.law}` : ''}${t.members?.length ? `\n  대상: ${t.members.join(', ')}` : ''}`).join('\n\n') || '근거 없음'}</div></td></tr>}
              </React.Fragment>))}
              {!cands.length && <tr><td className="empty" colSpan={9}>후보 없음</td></tr>}</tbody></table>
        </div>
      </>}
    </div>
  );
}
