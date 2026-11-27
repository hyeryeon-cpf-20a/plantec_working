import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Loading, useSessionState, navigate, Badge, fmtDT } from '../../ui/core';
import { Gantt } from './Gantt';
import { PermitCard } from './PermitCard';
import { WpModal } from './WorkPackages';

export function ExeHeader({ wpId, setWpId, onChanged }: { wpId: string; setWpId: (v: string) => void; onChanged: () => void }) {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data: wps, reload } = useData(() => api.get(`/projects/${pid}/wps`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  const wp = (wps || []).find((w: any) => String(w.id) === wpId);
  return (
    <div className="panel">
      <div className="pb">
        <div className="row" style={{ alignItems: 'flex-start', gap: 18 }}>
          <div><div className="pc-k">프로젝트</div><b>{project.name}</b> <span className="mono small muted">{project.id}</span></div>
          <div><div className="pc-k">Work Package</div>
            <select className="inp" style={{ width: 260 }} value={wpId} onChange={(e) => setWpId(e.target.value)}>
              <option value="">전체 (프로젝트 전체 인허가)</option>
              {(wps || []).map((w: any) => <option key={w.id} value={w.id}>{w.wp_code} {w.name}</option>)}
            </select></div>
          <div><div className="pc-k">공사명</div>{wp ? wp.name : <span className="muted">-</span>}</div>
          <div><div className="pc-k">프로젝트 착공일</div>{project.construction_start_date || '-'}</div>
          <div><div className="pc-k">인허가 대상 공사 착공일</div>{wp ? <b style={{ color: 'var(--purple)' }}>{wp.start_date || '미입력'}</b> : <span className="small muted">WP별 상이 ({(wps || []).map((w: any) => `${w.wp_code}:${w.start_date || '?'}`).join(' · ')})</span>}</div>
          <div><div className="pc-k">공사 완료예정일</div>{wp?.completion_date || '-'}</div>
          <div><div className="pc-k">담당자</div>{wp?.manager || project.manager || '-'}</div>
          <div style={{ flex: 1 }} />
          {canEdit && <div className="row">
            <a className="btn" href={`#/p/${pid}/exe/import`}>설계 데이터 불러오기</a>
            <a className="btn" href={`#/p/${pid}/exe/register`}>신규 실행 데이터 등록</a>
            <button className="btn" disabled={!wp} title={wp ? '' : 'Work Package를 선택하세요'} onClick={() => setEdit(wp)}>일정 수정</button>
          </div>}
        </div>
      </div>
      {edit && <WpModal pid={pid} value={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); onChanged(); }} />}
    </div>
  );
}

export default function ExeDashboard() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const [wpId, setWpId] = useSessionState<string>(`plantec.wp.${project.id}`, '');
  const { data: d, reload: rd } = useData(() => api.get(`/projects/${pid}/exe/dashboard`), [pid]);
  const { data: s, reload: rs } = useData(() => api.get(`/projects/${pid}/exe/schedule${wpId ? `?wp_id=${wpId}` : ''}`), [pid, wpId]);
  const { data: assets } = useData(() => api.get(`/projects/${pid}/exe/assets`), [pid]);
  const [scale, setScale] = useSessionState<'month' | 'week' | 'day'>('plantec.scale', 'month');
  const [open, setOpen] = useState<number | null>(null);
  const run = useRun();
  const reload = () => { rd(); rs(); };
  if (!d || !s) return <Loading />;
  const K = ({ v, l, tone, href }: any) => <a className={`kpi ${tone} ${href ? 'clickable' : ''}`} href={href ? `#/p/${pid}/exe/${href}` : undefined}><div className="v">{v}</div><div className="l">{l}</div></a>;
  return (
    <div>
      <div className="page-head"><h1>실행 Dashboard</h1><span className="sub">Execution — 인허가 일정 · 제출서류 · 검사 · 진행 현황</span><div className="grow" />
        {canEdit && <><button className="btn" onClick={async () => { await run(() => api.post(`/projects/${pid}/exe/recalc-all`), '전체 일정 재산정 완료'); reload(); }}>전체 일정 재산정</button>
          <button className="btn primary" onClick={async () => { const r = await run(() => api.post(`/projects/${pid}/exe/determine`), '판정 완료 — 결과를 확인 후 반영하세요'); if (r) navigate(`/p/${pid}/exe/determination/${r.run_id}`); }}>인허가 적용조건 판정 실행</button></>}</div>
      <ExeHeader wpId={wpId} setWpId={setWpId} onChanged={reload} />
      {d.test_data > 0 && <div className="banner test">테스트(TEST) 법령 데이터 기반 인허가 {d.test_data}건 — 실제 인허가 판단에 사용 금지</div>}
      {Object.keys(d.unverified_master || {}).length > 0 && (d.allow_unverified
        ? <div className="banner warn">검증 전 법령 데이터 포함 검토 판정 중 — 미검증·검증 중 데이터 {Object.values(d.unverified_master).reduce((a: number, b: any) => a + b, 0)}건 사용 (결과에 "미검증 포함" 표시, 운영 판정에 사용 금지)</div>
        : <div className="banner warn">검증 완료되지 않은 REAL 법령 데이터 {Object.values(d.unverified_master).reduce((a: number, b: any) => a + b, 0)}건은 판정에서 제외되었습니다 ({Object.entries(d.unverified_master).map(([t, n]: any) => `${t} ${n}`).join(', ')}). 해당 분야 판정이 누락될 수 있습니다.</div>)}
      {d.adjust_needed > 0 && <div className="banner danger row">법정기한 준수 불가 또는 선후행 충돌로 일정 재조정이 필요한 인허가 {d.adjust_needed}건{d.start_adjust ? ` (착공일 조정 필요 ${d.start_adjust})` : ''}<div style={{ flex: 1 }} /><a className="btn sm" href={`#/p/${pid}/exe/schedule`}>재조정안 보기</a></div>}
      {d.design_changes > 0 && <div className="banner warn row">설계 데이터 변경 {d.design_changes}건이 실행 데이터에 반영되지 않았습니다.<div style={{ flex: 1 }} /><a className="btn sm" href={`#/p/${pid}/exe/import`}>변경 내용 확인</a></div>}
      {d.needs_review > 0 && <div className="banner warn">재검토 필요 인허가 {d.needs_review}건 (설계 변경·재판정·일정 변경 등) — 아래 카드에서 확인</div>}
      {!d.last_run && <div className="banner info">아직 인허가 적용조건 판정을 실행하지 않았습니다. 실행 데이터(유체·설비·배관)와 Work Package 등록 후 판정을 실행하세요.</div>}
      {d.last_run && <div className="small muted" style={{ marginBottom: 8 }}>최근 판정: {fmtDT(d.last_run.run_at)} ({d.last_run.run_by}) · <a href={`#/p/${pid}/exe/determination/${d.last_run.id}`}>판정 결과 보기</a></div>}
      <div className="kpis">
        <K v={d.total} l="전체 인허가 대상" tone="blue" href="permits" />
        <K v={d.undecided} l="적용 여부 미확정" tone="orange" href="permits" />
        <K v={d.not_started} l="미착수" tone="gray" />
        <K v={d.preparing} l="서류 준비 중" tone="blue" href="documents" />
        <K v={d.submitted} l="제출 완료" tone="blue" />
        <K v={d.approved} l="승인 완료" tone="green" />
        <K v={d.supplement} l="보완요청" tone="orange" href="supplements" />
        <K v={d.imminent} l="제출기한 임박" tone="orange" href="outstanding" />
        <K v={d.overdue} l="제출기한 초과" tone="red" href="outstanding" />
        <K v={d.insp_waiting} l="검사 대기" tone="blue" href="inspections" />
        <K v={d.insp_done} l="검사 완료" tone="green" href="inspections" />
        <K v={d.restrictions} l="착공 제한 / Hold" tone={d.restrictions ? 'red' : 'gray'} href="schedule" />
        <K v={d.schedule_unavailable} l="일정 산정 불가" tone={d.schedule_unavailable ? 'red' : 'gray'} href="outstanding" />
        <K v={d.start_adjust} l="착공일 조정 필요" tone={d.start_adjust ? 'red' : 'gray'} href="schedule" />
      </div>
      <div className="panel">
        <div className="ph"><h3>인허가 통합 Schedule</h3><span className="small muted">{wpId ? '선택 Work Package' : '프로젝트 전체'} · 항목 클릭 시 상세로 이동</span>
          <div className="row" style={{ gap: 0 }}>{(['month', 'week', 'day'] as const).map((k) => <button key={k} className={`btn sm ${scale === k ? 'primary' : ''}`} onClick={() => setScale(k)}>{({ month: '월별', week: '주별', day: '일별' })[k]}</button>)}</div>
          <a className="btn sm" href={`#/p/${pid}/exe/schedule`}>크게 보기</a></div>
        <Gantt permits={s.permits} inspections={s.inspections} wps={wpId ? s.wps.filter((w: any) => String(w.id) === wpId) : s.wps} scale={scale} onPermit={(id) => setOpen(id)} />
      </div>
      <div className="panel">
        <div className="ph"><h3>인허가별 제출서류 및 진행관리</h3><span className="small muted">{s.permits.length}건</span></div>
        <div className="pb">
          {s.permits.map((p: any) => <PermitCard key={p.id} pid={pid} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onChanged={reload} canEdit={canEdit} assets={assets} wps={s.wps} />)}
          {!s.permits.length && <div className="muted">등록된 인허가 건이 없습니다.</div>}
        </div>
      </div>
      <div className="small muted">상태 색상: <Badge s="완료" tone="green" /> <Badge s="진행 중" tone="blue" /> <Badge s="기한 임박" tone="orange" /> <Badge s="지연·부적합" tone="red" /> <Badge s="미착수" tone="gray" /></div>
    </div>
  );
}
