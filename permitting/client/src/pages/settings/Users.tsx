import React, { useState } from 'react';
import { api } from '../../api';
import { useUser } from '../../App';
import { useData, useRun, Modal, Badge, fmtDT } from '../../ui/core';
import { DataTable } from '../../ui/table';

export default function Users() {
  const me = useUser();
  const { data, reload } = useData(() => api.get('/users'), []);
  const [edit, setEdit] = useState<any>(null);
  const run = useRun();
  const admin = me.role === 'ADMIN';
  return (
    <div>
      <div className="page-head"><h1>사용자 관리</h1><span className="sub">ADMIN: 전체 관리 · DB_ADMIN: 법령/Master DB 관리 · USER: 프로젝트 업무 · VIEWER: 조회</span><div className="grow" />{admin && <button className="btn primary" onClick={() => setEdit({ role: 'USER', active: 1 })}>+ 사용자 추가</button>}</div>
      {!admin && <div className="banner warn">사용자 관리는 시스템 관리자(ADMIN)만 가능합니다.</div>}
      <div className="panel"><DataTable rows={data || []} onRow={(u) => admin && setEdit(u)} cols={[
        { key: 'username', label: '아이디' }, { key: 'display_name', label: '이름' }, { key: 'dept', label: '부서' }, { key: 'email', label: '이메일' },
        { key: 'role', label: '권한', filter: true }, { key: 'active', label: '상태', render: (u) => u.active ? <Badge s="활성" tone="green" /> : <Badge s="비활성" tone="gray" /> },
        { key: 'created_at', label: '등록일', render: (u) => fmtDT(u.created_at) },
      ]} /></div>
      {edit && <Modal title={edit.id ? `사용자 ${edit.username}` : '사용자 추가'} onClose={() => setEdit(null)} size="narrow"
        footer={<button className="btn primary" onClick={async () => { const r = await run(() => (edit.id ? api.put(`/users/${edit.id}`, edit) : api.post('/users', edit)), '저장됨'); if (r) { setEdit(null); reload(); } }}>저장</button>}>
        <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="field"><label>아이디</label><input className="inp" value={edit.username || ''} readOnly={!!edit.id} onChange={(e) => setEdit({ ...edit, username: e.target.value })} /></div>
          <div className="field"><label>이름</label><input className="inp" value={edit.display_name || ''} onChange={(e) => setEdit({ ...edit, display_name: e.target.value })} /></div>
          <div className="field"><label>부서</label><input className="inp" value={edit.dept || ''} onChange={(e) => setEdit({ ...edit, dept: e.target.value })} /></div>
          <div className="field"><label>이메일</label><input className="inp" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
          <div className="field"><label>권한</label><select className="inp" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}><option>ADMIN</option><option>DB_ADMIN</option><option>USER</option><option>VIEWER</option></select></div>
          <div className="field"><label>상태</label><select className="inp" value={edit.active ? '1' : '0'} onChange={(e) => setEdit({ ...edit, active: e.target.value === '1' ? 1 : 0 })}><option value="1">활성</option><option value="0">비활성</option></select></div>
          <div className="field full"><label>{edit.id ? '비밀번호 재설정 (비우면 유지)' : '초기 비밀번호 (8자 이상)'}</label><input className="inp" type="password" value={edit.password || ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /><div className="hint">사용자는 최초 로그인 시 비밀번호를 변경해야 합니다.</div></div>
        </div></Modal>}
    </div>
  );
}
