import React, { useMemo, useState } from 'react';
import { api } from '../api';
import { useData, Loading, ErrorBox, Modal, useRun, navigate, Progress, useSessionState, fmtDate, fmtDT } from '../ui/core';
import { DataTable } from '../ui/table';
import { Form } from '../ui/form';
import { PROJECT_FIELDS, PROJECT_KINDS } from '../shared';
import type { User } from '../App';

export default function ProjectList({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { data, error, reload } = useData(() => api.get('/projects'), []);
  const [view, setView] = useSessionState<'card' | 'table'>('plantec.projView', 'card');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState('updated_at');
  const [create, setCreate] = useState(false);
  const run = useRun();
  const rows = useMemo(() => {
    let l = (data || []).filter((p: any) => (showArchived ? p.archived : !p.archived));
    if (kind) l = l.filter((p: any) => p.project_kind === kind);
    if (q.trim()) { const s = q.toLowerCase(); l = l.filter((p: any) => [p.id, p.name, p.project_no, p.client, p.site_location, p.manager, p.business_type].some((v) => v && String(v).toLowerCase().includes(s))); }
    return [...l].sort((a: any, b: any) => (sort === 'updated_at' ? String(b.updated_at).localeCompare(String(a.updated_at)) : String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), 'ko')));
  }, [data, q, kind, showArchived, sort]);

  return (
    <div className="app">
      <div className="main">
        <header className="topbar">
          <b style={{ color: 'var(--brand)', fontSize: 15 }}>PLANTEC Permitting System</b><span className="muted">플랜텍 인허가 통합관리 시스템</span>
          <div className="spacer" />
          <a className="btn sm" href="#/db">Database</a>
          <a className="btn sm" href="#/settings/users">Settings</a>
          <span className="small muted">{user.display_name} ({user.role})</span>
          <button className="btn sm" onClick={onLogout}>로그아웃</button>
        </header>
        <main className="content">
          <div className="page-head">
            <h1>프로젝트 관리</h1>
            <span className="sub">프로젝트를 선택하면 Engineering(설계) / Execution(실행) 모듈로 이동합니다.</span>
            <div className="grow" />
            {user.role !== 'VIEWER' && <button className="btn primary" onClick={() => setCreate(true)}>+ 신규 프로젝트 등록</button>}
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <input className="search" placeholder="프로젝트명, 번호, 발주처, 위치, 담당자 검색" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 320 }} />
            <select className="inp" style={{ width: 140 }} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">사업 유형: 전체</option>{PROJECT_KINDS.map((k: string) => <option key={k}>{k}</option>)}</select>
            <select className="inp" style={{ width: 150 }} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="updated_at">정렬: 최종 수정일</option><option value="name">정렬: 프로젝트명</option><option value="id">정렬: Project ID</option><option value="client">정렬: 발주처</option><option value="start_date">정렬: 시작일</option>
            </select>
            <label className="small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> 보관된 프로젝트</label>
            <div style={{ flex: 1 }} />
            <div className="row" style={{ gap: 0 }}>
              <button className={`btn ${view === 'card' ? 'primary' : ''}`} onClick={() => setView('card')}>카드</button>
              <button className={`btn ${view === 'table' ? 'primary' : ''}`} onClick={() => setView('table')}>테이블</button>
            </div>
          </div>
          {error && <ErrorBox error={error} />}
          {!data ? <Loading /> : view === 'card' ? (
            <div className="pgrid">
              {rows.map((p: any) => (
                <div key={p.id} className="proj-card" onClick={() => navigate(`/p/${encodeURIComponent(p.id)}`)}>
                  <div className="row"><span className="pid">{p.id}</span>{p.use_test_data ? <span className="badge test plain">TEST</span> : null}{p.archived ? <span className="badge gray plain">보관</span> : null}<div style={{ flex: 1 }} /><span className="tag">{p.project_kind || '-'}</span></div>
                  <div className="nm">{p.name}</div>
                  <div className="meta">
                    <span>Project No.</span><span>{p.project_no || '-'}</span>
                    <span>발주처</span><span>{p.client || '-'}</span>
                    <span>사업 유형</span><span>{p.business_type || '-'}</span>
                    <span>위치</span><span>{p.site_location || '-'}</span>
                    <span>기간</span><span>{fmtDate(p.start_date) || '?'} ~ {fmtDate(p.completion_date) || '?'}</span>
                    <span>담당자</span><span>{p.manager || '-'}</span>
                    <span>설계</span><span>설비/배관 {p.stats.eng_assets} · 요구조건 {p.stats.eng_requirements}{p.stats.eng_open ? ` (정보 필요 ${p.stats.eng_open})` : ''}</span>
                    <span>실행 인허가</span><span><Progress pct={p.stats.permits ? p.stats.permit_pct : null} /> <span className="small muted">{p.stats.permits_done}/{p.stats.permits}건 완료 · WP {p.stats.wps}</span></span>
                    <span>최종 수정</span><span>{fmtDT(p.updated_at)}</span>
                  </div>
                </div>
              ))}
              {!rows.length && <div className="muted">표시할 프로젝트가 없습니다.</div>}
            </div>
          ) : (
            <div className="panel"><DataTable rows={rows} search={false} onRow={(p) => navigate(`/p/${encodeURIComponent(p.id)}`)} cols={[
              { key: 'id', label: 'Project ID' }, { key: 'name', label: '프로젝트명' }, { key: 'project_no', label: 'Project No.' }, { key: 'client', label: '발주처' },
              { key: 'business_type', label: '사업 유형' }, { key: 'project_kind', label: '구분' }, { key: 'site_location', label: '사업장 위치' },
              { key: 'period', label: '프로젝트 기간', render: (p) => `${fmtDate(p.start_date)} ~ ${fmtDate(p.completion_date)}` }, { key: 'manager', label: '담당자' },
              { key: 'eng', label: '설계 진행', render: (p) => `${p.stats.eng_assets} 설비 · ${p.stats.eng_requirements} 요구조건` },
              { key: 'permit_pct', label: '인허가 진행', render: (p) => <Progress pct={p.stats.permits ? p.stats.permit_pct : null} /> },
              { key: 'updated_at', label: '최종 수정일', render: (p) => fmtDT(p.updated_at) },
              { key: 'act', label: '', sort: false, render: (p) => <button className="btn sm" onClick={async (e) => { e.stopPropagation(); await run(() => api.post(`/projects/${encodeURIComponent(p.id)}/archive`, { archived: !p.archived }), p.archived ? '보관 해제' : '보관됨'); reload(); }}>{p.archived ? '보관 해제' : '보관'}</button> },
            ]} />
            </div>
          )}
        </main>
      </div>
      {create && <NewProject onClose={() => setCreate(false)} onDone={(p) => navigate(`/p/${encodeURIComponent(p.id)}`)} />}
    </div>
  );
}

function NewProject({ onClose, onDone }: { onClose: () => void; onDone: (p: any) => void }) {
  const [v, setV] = useState<Record<string, any>>({ project_kind: '신규' });
  const run = useRun();
  return (
    <Modal title="신규 프로젝트 등록" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={async () => { const p = await run(() => api.post('/projects', v), '프로젝트 등록 완료'); if (p) onDone(p); }}>등록</button></>}>
      <div className="banner info">Project ID는 저장 시 자동 부여되며 프로젝트명이 변경되어도 바뀌지 않습니다. 프로젝트 착공일은 인허가 일정 기준일이 아니며, 인허가 일정은 Work Package별 착공일로 산정합니다.</div>
      <Form fields={PROJECT_FIELDS} value={v} onChange={setV} />
    </Modal>
  );
}
