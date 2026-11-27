import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, Loading, useSessionState, Badge, useRun, fmtDT, fieldLabel } from '../../ui/core';
import { Gantt } from './Gantt';
import { PermitDetail } from './PermitCard';
import { ExeHeader } from './ExeDashboard';
import { Modal } from '../../ui/core';
import { ProposalList } from './Proposals';

export default function SchedulePage() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const [wpId, setWpId] = useSessionState<string>(`plantec.wp.${project.id}`, '');
  const [scale, setScale] = useSessionState<'month' | 'week' | 'day'>('plantec.scale', 'month');
  const { data: s, reload } = useData(() => api.get(`/projects/${pid}/exe/schedule${wpId ? `?wp_id=${wpId}` : ''}`), [pid, wpId]);
  const { data: cons, reload: rc } = useData(() => api.get(`/projects/${pid}/exe/constraints`), [pid]);
  const { data: changes, reload: rch } = useData(() => api.get(`/projects/${pid}/exe/schedule-changes`), [pid]);
  const { data: assets } = useData(() => api.get(`/projects/${pid}/exe/assets`), [pid]);
  const { data: props, reload: rp } = useData(() => api.get(`/projects/${pid}/exe/proposals`), [pid]);
  const [open, setOpen] = useState<number | null>(null);
  const run = useRun();
  const all = () => { reload(); rc(); rch(); rp(); };
  if (!s) return <Loading />;
  return (
    <div>
      <div className="page-head"><h1>인허가 통합 Schedule</h1><span className="sub">법정 제출기한 · 내부 목표일 · 심사기간 · 승인일 · 착공일 · 검사 일정</span></div>
      <ExeHeader wpId={wpId} setWpId={setWpId} onChanged={all} />
      <div className="panel">
        <div className="ph"><h3>Gantt Chart</h3>
          <div className="row" style={{ gap: 0 }}>{(['month', 'week', 'day'] as const).map((k) => <button key={k} className={`btn sm ${scale === k ? 'primary' : ''}`} onClick={() => setScale(k)}>{({ month: '월별', week: '주별', day: '일별' })[k]}</button>)}</div></div>
        <Gantt permits={s.permits} inspections={s.inspections} wps={wpId ? s.wps.filter((w: any) => String(w.id) === wpId) : s.wps} scale={scale} onPermit={setOpen} />
      </div>
      <div className="panel"><div className="ph"><h3>일정 재조정안</h3><span className="small muted">법정기한을 지킬 수 없거나 선행 절차보다 후속 절차가 먼저 배치된 경우 — 적용 전 담당자 확인</span></div>
        <div className="pb"><ProposalList pid={pid} items={props || []} canEdit={canEdit} onApplied={all} showSource /></div></div>
      <div className="panel"><div className="ph"><h3>선후행 관계 · 착공 제한 · Hold Point</h3><span className="small muted">법적 필수 선행조건과 회사 내부 업무 순서를 구분 표시</span></div>
        <table className="tbl"><thead><tr><th>구분</th><th>성격</th><th>선행</th><th>선행일</th><th>후행</th><th>후행일</th><th>상태</th><th>경계</th><th>내용</th><th>근거</th></tr></thead>
          <tbody>{(cons || []).map((c: any, i: number) => (
            <tr key={i}><td>{({ SEQUENCE: '선후행', RESTRICTION: '착공 제한', HOLD: 'Hold Point' } as any)[c.type]}</td><td>{c.relation === 'LEGAL' ? <Badge s="법적 필수" tone="red" plain /> : <Badge s="내부 업무 순서" tone="gray" plain />}</td>
              <td>{c.pred}{c.pred_done ? ' ✓' : ''}</td><td>{c.pred_date || '-'}</td><td>{c.succ}</td><td>{c.succ_date || '-'}</td>
              <td><Badge s={c.status === 'OK' ? '정상' : c.status === 'CONFLICT' ? `충돌${c.delay_days ? ` ${c.delay_days}일` : ''}` : c.status === 'OPEN' ? '제한 중' : '날짜 미확정'} tone={c.status === 'OK' ? 'green' : c.status === 'CONFLICT' ? 'red' : c.status === 'OPEN' ? 'orange' : 'gray'} /></td>
              <td className="small">{c.type === 'SEQUENCE' ? (c.boundary === 'BY_DATE' ? '같은 날 허용' : '선행 완료 후') : ''}</td><td className="small">{c.desc}{c.adjust ? <div><Badge s={c.adjust} /></div> : null}</td><td className="small">{c.law}</td></tr>))}
            {cons && !cons.length && <tr><td className="empty" colSpan={10}>선후행 관계 DB 미등록 또는 해당 없음</td></tr>}</tbody></table>
      </div>
      <div className="panel"><div className="ph"><h3>미확인 일정 변경 (변경 전 → 후)</h3>{canEdit && changes?.length ? <button className="btn sm" onClick={async () => { await run(() => api.post(`/projects/${pid}/exe/schedule-changes/ack`), '확인 처리'); rch(); }}>모두 확인</button> : null}</div>
        <table className="tbl"><thead><tr><th>일시</th><th>대상</th><th>항목</th><th>변경 전</th><th>변경 후</th><th>제출/승인</th><th>원인</th></tr></thead>
          <tbody>{(changes || []).map((c: any) => (
            <tr key={c.id}><td className="small">{fmtDT(c.changed_at)}</td><td>{c.insp_uid ? `${c.insp_uid} ${c.insp_name}` : `${c.permit_uid} ${c.permit_name}`}</td><td>{fieldLabel(c.field)}</td><td>{c.before || '-'}</td><td><b>{c.after || '-'}</b></td>
              <td>{c.actual_submit || c.actual_approval ? <Badge s="제출/승인 건 — 재검토" tone="orange" /> : ''}</td><td className="small">{c.cause}</td></tr>))}
            {changes && !changes.length && <tr><td className="empty" colSpan={7}>없음</td></tr>}</tbody></table>
      </div>
      {open != null && <Modal title="인허가 상세" size="wide" onClose={() => { setOpen(null); all(); }}><PermitDetail pid={pid} id={open} canEdit={canEdit} onChanged={all} assets={assets} wps={s.wps} /></Modal>}
    </div>
  );
}
