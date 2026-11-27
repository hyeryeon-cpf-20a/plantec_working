import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, setToken, getToken, setUnauthorizedHandler } from './api';
import { useHashPath, navigate, useData, Loading, ErrorBox, useRun, Modal } from './ui/core';
import ProjectList from './pages/ProjectList';
import ProjectHome from './pages/project/ProjectHome';
import Overview from './pages/project/Overview';
import ProjectSettings from './pages/project/ProjectSettings';
import CommonDocs from './pages/project/CommonDocs';
import EngDashboard from './pages/eng/EngDashboard';
import FluidsPage from './pages/eng/Fluids';
import AssetsPage from './pages/eng/Assets';
import EnvironmentPage from './pages/eng/Environment';
import Requirements from './pages/eng/Requirements';
import DRS from './pages/eng/DRS';
import ExeDashboard from './pages/exe/ExeDashboard';
import WorkPackages from './pages/exe/WorkPackages';
import ImportDesign from './pages/exe/ImportDesign';
import Register from './pages/exe/Register';
import PermitList from './pages/exe/PermitList';
import SchedulePage from './pages/exe/Schedule';
import DocumentsPage from './pages/exe/Documents';
import InspectionsPage from './pages/exe/Inspections';
import SupplementsPage from './pages/exe/Supplements';
import CertificatesPage from './pages/exe/Certificates';
import Outstanding from './pages/exe/Outstanding';
import Determination from './pages/exe/Determination';
import MasterTable from './pages/db/MasterTable';
import DbHome from './pages/db/DbHome';
import RuleEngine from './pages/db/RuleEngine';
import Coverage from './pages/db/Coverage';
import ImportExport from './pages/db/ImportExport';
import ReportPage from './pages/report/Report';
import Users from './pages/settings/Users';
import ProgramSettings from './pages/settings/ProgramSettings';
import Backup from './pages/settings/Backup';

export type User = { id: number; username: string; display_name: string; role: string; dept?: string; must_change_password?: number };
const UserCtx = createContext<User | null>(null);
export const useUser = () => useContext(UserCtx)!;

type ProjectCtxT = { project: any; reload: () => void; canEdit: boolean; isOwner: boolean };
const ProjectCtx = createContext<ProjectCtxT | null>(null);
export const useProject = () => useContext(ProjectCtx)!;

const LAST_PROJECT = 'plantec.lastProject';
function rememberProject(pid: string) { try { sessionStorage.setItem(LAST_PROJECT, pid); } catch { /* ignore */ } }
function lastProject(): string | null { try { return sessionStorage.getItem(LAST_PROJECT); } catch { return null; } }

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    setUnauthorizedHandler(() => { setToken(null); setUser(null); });
    if (!getToken()) { setChecking(false); return; }
    api.get('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setChecking(false));
  }, []);
  if (checking) return <Loading />;
  if (!user) return <Login onLogin={setUser} />;
  return (
    <UserCtx.Provider value={user}>
      {user.must_change_password ? <ChangePassword onDone={() => setUser({ ...user, must_change_password: 0 })} forced /> : null}
      <Router user={user} onLogout={() => { api.post('/auth/logout').catch(() => {}); setToken(null); setUser(null); }} />
    </UserCtx.Provider>
  );
}

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="login-wrap">
      <form className="login" onSubmit={async (e) => {
        e.preventDefault();
        try { const r = await api.post('/auth/login', { username: u, password: p }); setToken(r.token); onLogin(r.user); } catch (x: any) { setErr(x.message); }
      }}>
        <h1>PLANTEC Permitting System</h1>
        <div className="sub">플랜텍 인허가 통합관리 시스템</div>
        <div className="field"><label>아이디</label><input className="inp" autoFocus value={u} onChange={(e) => setU(e.target.value)} /></div>
        <div className="field" style={{ marginTop: 8 }}><label>비밀번호</label><input className="inp" type="password" value={p} onChange={(e) => setP(e.target.value)} /></div>
        {err && <div className="banner danger" style={{ marginTop: 10 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%', marginTop: 14, height: 34, justifyContent: 'center' }}>로그인</button>
        <p className="small muted" style={{ marginTop: 14 }}>사내망 전용 · 프로젝트 데이터와 첨부파일은 사내 서버에만 저장됩니다.</p>
      </form>
    </div>
  );
}

export function ChangePassword({ onDone, forced }: { onDone: () => void; forced?: boolean }) {
  const run = useRun();
  const [cur, setCur] = useState(''); const [n1, setN1] = useState(''); const [n2, setN2] = useState('');
  return (
    <Modal title={forced ? '초기 비밀번호 변경 필요' : '비밀번호 변경'} onClose={() => { if (!forced) onDone(); }} size="narrow"
      footer={<button className="btn primary" onClick={async () => {
        if (n1 !== n2) { alert('새 비밀번호가 일치하지 않습니다.'); return; }
        const r = await run(() => api.post('/auth/password', { current: cur, next: n1 }), '비밀번호 변경됨');
        if (r) onDone();
      }}>변경</button>}>
      <div className="form" style={{ gridTemplateColumns: '1fr' }}>
        <div className="field"><label>현재 비밀번호</label><input className="inp" type="password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
        <div className="field"><label>새 비밀번호 (8자 이상)</label><input className="inp" type="password" value={n1} onChange={(e) => setN1(e.target.value)} /></div>
        <div className="field"><label>새 비밀번호 확인</label><input className="inp" type="password" value={n2} onChange={(e) => setN2(e.target.value)} /></div>
      </div>
    </Modal>
  );
}

/* ------------------------------ routing ------------------------------ */
function Router({ user, onLogout }: { user: User; onLogout: () => void }) {
  const full = useHashPath();
  const path = full.split('?')[0];
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'p' && parts[1]) {
    const pid = decodeURIComponent(parts[1]);
    rememberProject(pid);
    return <ProjectScope pid={pid} rest={parts.slice(2)} user={user} onLogout={onLogout} />;
  }
  if (parts[0] === 'db' || parts[0] === 'settings') {
    const pid = lastProject();
    return pid ? <ProjectScope pid={pid} rest={parts} user={user} onLogout={onLogout} global /> : <Shell user={user} onLogout={onLogout} pid={null}><GlobalPage parts={parts} /></Shell>;
  }
  return <ProjectList user={user} onLogout={onLogout} />;
}

function ProjectScope({ pid, rest, user, onLogout, global }: { pid: string; rest: string[]; user: User; onLogout: () => void; global?: boolean }) {
  const { data: project, error, reload } = useData(() => api.get(`/projects/${encodeURIComponent(pid)}`), [pid]);
  if (error) {
    if (global) return <Shell user={user} onLogout={onLogout} pid={null}><GlobalPage parts={rest} /></Shell>;
    return <Shell user={user} onLogout={onLogout} pid={null}><ErrorBox error={error} /><a href="#/">프로젝트 목록으로</a></Shell>;
  }
  if (!project) return <Loading />;
  const ctx = { project, reload, canEdit: project.my_role !== 'VIEWER', isOwner: project.my_role === 'OWNER' };
  return (
    <ProjectCtx.Provider value={ctx}>
      <Shell user={user} onLogout={onLogout} pid={pid} project={project}>
        {global ? <GlobalPage parts={rest} /> : <ProjectPage rest={rest} />}
      </Shell>
    </ProjectCtx.Provider>
  );
}

function ProjectPage({ rest }: { rest: string[] }) {
  const [mod, page, sub] = rest;
  const key = `${mod || ''}/${page || ''}`;
  switch (mod) {
    case undefined: return <ProjectHome />;
    case 'overview': return <Overview />;
    case 'settings': return <ProjectSettings />;
    case 'docs': return <CommonDocs />;
    case 'report': return <ReportPage type={page} />;
    default: break;
  }
  switch (key) {
    case 'eng/dashboard': return <EngDashboard />;
    case 'eng/fluids': return <FluidsPage module="eng" />;
    case 'eng/equipment': return <AssetsPage module="eng" kind="EQUIPMENT" />;
    case 'eng/lines': return <AssetsPage module="eng" kind="LINE" />;
    case 'eng/environment': return <EnvironmentPage />;
    case 'eng/requirements': return <Requirements menu="all" />;
    case 'eng/distance': return <Requirements menu="distance" />;
    case 'eng/hazloc': return <Requirements menu="hazloc" />;
    case 'eng/buried': return <Requirements menu="buried" />;
    case 'eng/other': return <Requirements menu="other" />;
    case 'eng/drs': return <DRS />;
    case 'exe/dashboard': return <ExeDashboard />;
    case 'exe/wps': return <WorkPackages />;
    case 'exe/import': return <ImportDesign />;
    case 'exe/register': return <Register />;
    case 'exe/fluids': return <FluidsPage module="exe" />;
    case 'exe/equipment': return <AssetsPage module="exe" kind="EQUIPMENT" />;
    case 'exe/lines': return <AssetsPage module="exe" kind="LINE" />;
    case 'exe/permits': return <PermitList focus={sub ? Number(sub) : undefined} />;
    case 'exe/determination': return <Determination runId={sub ? Number(sub) : undefined} />;
    case 'exe/schedule': return <SchedulePage />;
    case 'exe/documents': return <DocumentsPage />;
    case 'exe/inspections': return <InspectionsPage />;
    case 'exe/supplements': return <SupplementsPage />;
    case 'exe/certificates': return <CertificatesPage />;
    case 'exe/outstanding': return <Outstanding />;
    default: return <ErrorBox error={`페이지 없음: ${rest.join('/')}`} />;
  }
}

function GlobalPage({ parts }: { parts: string[] }) {
  const [a, b] = parts;
  if (a === 'db') {
    if (!b) return <DbHome />;
    if (b === 'rules') return <RuleEngine />;
    if (b === 'coverage') return <Coverage />;
    if (b === 'import') return <ImportExport />;
    return <MasterTable table={b} />;
  }
  if (a === 'settings') {
    if (b === 'users') return <Users />;
    if (b === 'backup') return <Backup />;
    return <ProgramSettings />;
  }
  return null;
}

/* ------------------------------ shell ------------------------------ */
const MENU = (pid: string) => [
  { title: 'Project', cls: '', items: [['프로젝트 개요', `/p/${pid}/overview`], ['프로젝트 설정', `/p/${pid}/settings`], ['공통 문서함', `/p/${pid}/docs`]] },
  { title: 'Engineering · 설계', cls: 'eng', items: [['설계 Dashboard', `/p/${pid}/eng/dashboard`], ['유체 등록', `/p/${pid}/eng/fluids`], ['설비 등록', `/p/${pid}/eng/equipment`], ['배관 등록', `/p/${pid}/eng/lines`], ['설치환경', `/p/${pid}/eng/environment`], ['법적 설계 요구조건', `/p/${pid}/eng/requirements`], ['안전거리 및 이격거리', `/p/${pid}/eng/distance`], ['방폭', `/p/${pid}/eng/hazloc`], ['매설배관', `/p/${pid}/eng/buried`], ['기타 설계기준', `/p/${pid}/eng/other`], ['Design Requirement Sheet', `/p/${pid}/eng/drs`]] },
  { title: 'Execution · 실행', cls: 'exe', items: [['실행 Dashboard', `/p/${pid}/exe/dashboard`], ['Work Package 관리', `/p/${pid}/exe/wps`], ['설계 데이터 불러오기', `/p/${pid}/exe/import`], ['신규 인허가 대상 등록', `/p/${pid}/exe/register`], ['인허가 판정 결과', `/p/${pid}/exe/determination`], ['인허가 Master List', `/p/${pid}/exe/permits`], ['인허가 통합 Schedule', `/p/${pid}/exe/schedule`], ['제출서류 관리', `/p/${pid}/exe/documents`], ['검사 및 감리 관리', `/p/${pid}/exe/inspections`], ['보완요청 관리', `/p/${pid}/exe/supplements`], ['허가증 및 검사증명서', `/p/${pid}/exe/certificates`], ['미완료 사항 관리', `/p/${pid}/exe/outstanding`]] },
  { title: 'Database', cls: '', items: [['Fluid DB', '/db/FLUID_DB'], ['Equipment DB', '/db/EQUIPMENT_DB'], ['Piping DB', '/db/PIPING_DB'], ['Law DB', '/db/LAW_DB'], ['Design Requirement DB', '/db/DESIGN_REQ_DB'], ['Permit DB', '/db/PERMIT_MASTER'], ['Deadline DB', '/db/PERMIT_DEADLINE'], ['Document DB', '/db/PERMIT_DOCUMENT'], ['Inspection DB', '/db/PERMIT_INSPECTION'], ['Variable DB (판정 변수)', '/db/VARIABLE_DEF'], ['Rule Engine', '/db/rules'], ['법령 조사 및 검증 현황', '/db/coverage'], ['Excel Import / Export', '/db/import'], ['전체 Master DB', '/db']] },
  { title: 'Report', cls: '', items: [['Design Requirement Report', `/p/${pid}/report/design-requirements`], ['Permit Master List', `/p/${pid}/report/permit-master`], ['Permit Schedule', `/p/${pid}/report/permit-schedule`], ['Document Checklist', `/p/${pid}/report/document-checklist`], ['Inspection Plan', `/p/${pid}/report/inspection-plan`], ['Outstanding List', `/p/${pid}/report/outstanding`], ['Permit Completion Register', `/p/${pid}/report/completion-register`]] },
  { title: 'Settings', cls: '', items: [['사용자 관리', '/settings/users'], ['프로그램 설정', '/settings/program'], ['백업 및 복구', '/settings/backup']] },
];

function Shell({ user, onLogout, pid, project, children }: { user: User; onLogout: () => void; pid: string | null; project?: any; children: React.ReactNode }) {
  const path = useHashPath().split('?')[0];
  const [pw, setPw] = useState(false);
  const { data: projects } = useData(() => api.get('/projects'), []);
  const menu = pid ? MENU(encodeURIComponent(pid)) : MENU('').filter((m) => ['Database', 'Settings'].includes(m.title));
  const mod = path.includes('/eng/') ? 'eng' : path.includes('/exe/') ? 'exe' : '';
  return (
    <div className="app">
      <nav className="sidebar no-print">
        <div className="brand" onClick={() => navigate('/')}><b>PLANTEC</b><span>Permitting System · 인허가 통합관리</span></div>
        {menu.map((m) => (
          <div className="sec" key={m.title}>
            <div className={`sec-title ${m.cls}`}>{m.title}</div>
            {m.items.map(([label, href]) => <a key={href} href={`#${href}`} className={`item ${path === href ? 'active' : ''}`}>{label}</a>)}
          </div>
        ))}
      </nav>
      <div className="main">
        <header className="topbar no-print">
          <a href="#/" className="btn ghost" title="프로젝트 목록">☰ 프로젝트</a>
          {project && (
            <>
              <select className="inp" style={{ width: 280 }} value={project.id} onChange={(e) => navigate(`/p/${encodeURIComponent(e.target.value)}${mod ? `/${mod}/dashboard` : ''}`)} title="프로젝트 전환">
                {(projects || [project]).filter((p: any) => !p.archived || p.id === project.id).map((p: any) => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}
              </select>
              <div className="modtabs">
                <a href={`#/p/${encodeURIComponent(project.id)}/eng/dashboard`} className={`eng ${mod === 'eng' ? 'on' : ''}`}>Engineering 설계</a>
                <a href={`#/p/${encodeURIComponent(project.id)}/exe/dashboard`} className={`exe ${mod === 'exe' ? 'on' : ''}`}>Execution 실행</a>
              </div>
              {project.use_test_data ? <span className="badge test plain" title="이 프로젝트는 테스트 법령 데이터를 사용합니다">TEST 데이터 사용</span> : null}
              {project.my_role && <span className="tag">{project.my_role}</span>}
            </>
          )}
          <div className="spacer" />
          <span className="small muted">{user.display_name} ({user.role})</span>
          <button className="btn sm" onClick={() => setPw(true)}>비밀번호</button>
          <button className="btn sm" onClick={onLogout}>로그아웃</button>
        </header>
        <main className="content">{children}</main>
      </div>
      {pw && <ChangePassword onDone={() => setPw(false)} />}
    </div>
  );
}
