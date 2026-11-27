import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { useProject, useUser } from '../../App';
import { useData, useRun, navigate } from '../../ui/core';
import { Form } from '../../ui/form';
import { PROJECT_FIELDS, PROJECT_SETTING_FIELDS } from '../../shared';
import { ExtFields } from '../../ui/extFields';

export default function ProjectSettings() {
  const { project, reload, isOwner, canEdit } = useProject();
  const me = useUser();
  const pid = encodeURIComponent(project.id);
  const [v, setV] = useState<any>(project);
  const [s, setS] = useState<any>(project);
  useEffect(() => { setV(project); setS(project); }, [project]);
  const run = useRun();
  const { data: members, reload: reloadM } = useData(() => api.get(`/projects/${pid}/members`), [pid]);
  const { data: users } = useData(() => api.get('/users'), []);
  const [m, setM] = useState<any[]>([]);
  useEffect(() => { if (members) setM(members.map((x: any) => ({ user_id: x.user_id, role: x.role }))); }, [members]);
  const pick = (obj: any, fields: any[]) => Object.fromEntries(fields.filter((f) => !f.readonly).map((f) => [f.name, obj[f.name]]));
  return (
    <div>
      <div className="page-head"><h1>프로젝트 설정</h1><span className="tag mono">{project.id}</span><span className="sub">프로젝트명을 변경해도 Project ID와 설계·인허가 정보, 첨부파일, 이력은 유지됩니다.</span></div>
      <div className="panel"><div className="ph"><h3>기본정보</h3>{canEdit && <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}`, { ...pick(v, PROJECT_FIELDS), ext: v.ext || {} }), '저장됨'); reload(); }}>저장</button>}</div>
        <div className="pb"><Form fields={PROJECT_FIELDS} value={v} onChange={setV} /><ExtFields targets={['PROJECT']} value={v.ext} onChange={(ext) => setV({ ...v, ext })} readonly={!canEdit} /></div></div>
      <div className="panel"><div className="ph"><h3>판정 · 일정 기본값</h3>{isOwner && <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}`, pick(s, PROJECT_SETTING_FIELDS)), '저장됨 — 일정 재산정은 실행 Dashboard에서 실행'); reload(); }}>저장</button>}</div>
        <div className="pb">
          <div className="banner info">내부 목표 여유일·서류 준비기간·검토기간·예상 보완기간은 <b>회사 내부 관리 기준</b>이며 법정 기한이 아닙니다. 법정 제출기한과 처리기간은 법령 DB에서만 산정됩니다.</div>
          {s.allow_unverified ? <div className="banner warn">검증 전 법령 데이터 포함 판정 중 — 결과에 "미검증 포함"이 표시되며 운영 판정에 사용하면 안 됩니다. 기본값(끔)은 검증 완료 REAL 데이터만 사용합니다.</div> : null}
          {s.use_test_data ? <div className="banner test">테스트 법령 데이터 사용 중 — 이 프로젝트의 판정·일정 결과에는 TEST가 표시되며 실제 인허가 판단에 사용하면 안 됩니다.</div> : null}
          <Form fields={PROJECT_SETTING_FIELDS} value={s} onChange={setS} />
        </div></div>
      <div className="panel"><div className="ph"><h3>사용자 권한 (프로젝트별 접근권한)</h3>{isOwner && <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}/members`, { members: m }), '권한 저장'); reloadM(); }}>저장</button>}</div>
        <div className="pb">
          <table className="tbl"><thead><tr><th>사용자</th><th>부서</th><th>시스템 권한</th><th>프로젝트 권한</th><th /></tr></thead>
            <tbody>{m.map((x, i) => { const u = (users || []).find((y: any) => y.id === x.user_id); return (
              <tr key={x.user_id}><td>{u?.display_name} ({u?.username})</td><td>{u?.dept}</td><td>{u?.role}</td>
                <td><select className="inp" style={{ width: 130 }} disabled={!isOwner} value={x.role} onChange={(e) => setM(m.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)))}><option>OWNER</option><option>EDITOR</option><option>VIEWER</option></select></td>
                <td>{isOwner && <button className="btn sm danger" onClick={() => setM(m.filter((_, j) => j !== i))}>제외</button>}</td></tr>); })}</tbody></table>
          {isOwner && <div className="row" style={{ marginTop: 8 }}><select className="inp" style={{ width: 260 }} id="addu" defaultValue="">{<option value="">사용자 추가…</option>}{(users || []).filter((u: any) => !m.some((x) => x.user_id === u.id)).map((u: any) => <option key={u.id} value={u.id}>{u.display_name} ({u.username})</option>)}</select>
            <button className="btn" onClick={() => { const el = document.getElementById('addu') as HTMLSelectElement; if (el.value) setM([...m, { user_id: Number(el.value), role: 'EDITOR' }]); }}>추가</button></div>}
          <p className="small muted">OWNER: 설정·권한 변경 / EDITOR: 데이터 등록·수정 / VIEWER: 조회만. 시스템 ADMIN은 모든 프로젝트에 접근합니다.</p>
        </div></div>
      {isOwner && <div className="panel"><div className="ph"><h3>보관</h3></div><div className="pb row">
        <span className="small muted">보관된 프로젝트는 목록에서 숨겨지며 데이터는 삭제되지 않습니다.</span>
        <button className="btn danger" onClick={async () => { if (!confirm(project.archived ? '보관 해제할까요?' : '프로젝트를 보관할까요?')) return; await run(() => api.post(`/projects/${pid}/archive`, { archived: !project.archived })); if (!project.archived) navigate('/'); else reload(); }}>{project.archived ? '보관 해제' : '프로젝트 보관'}</button>
      </div></div>}
      <p className="small muted">현재 사용자: {me.display_name}</p>
    </div>
  );
}
