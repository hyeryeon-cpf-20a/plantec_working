import React, { useState } from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, Badge } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { CertModal } from './modals';

export default function CertificatesPage() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/certificates`), [pid]);
  const { data: permits } = useData(() => api.get(`/projects/${pid}/permits`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  const t = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <div className="page-head"><h1>허가증 및 검사증명서</h1><span className="sub">허가증 · 신고증명서 · 승인서 · 검사증명서 · 시험성적서 · 기관 공문 · 승인 조건</span><div className="grow" />
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/completion-register.xlsx`)}>Completion Register Excel</button>
        {canEdit && <button className="btn primary" onClick={() => setEdit({})}>+ 결과물 등록</button>}</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={setEdit} cols={[
          { key: 'permit_uid', label: 'Permit', filter: true }, { key: 'permit_name', label: '인허가' }, { key: 'permit_status', label: '진행상태', render: (c) => <Badge s={c.permit_status} /> },
          { key: 'cert_type', label: '종류', filter: true }, { key: 'cert_no', label: '발급번호' }, { key: 'issue_date', label: '발급일' },
          { key: 'valid_until', label: '유효기간', render: (c) => c.valid_until ? <span style={{ color: c.valid_until < t ? 'var(--red)' : undefined }}>{c.valid_until}</span> : '' },
          { key: 'issuer', label: '발급기관' }, { key: 'conditions', label: '부대조건', render: (c) => <span className="small">{c.conditions}</span> },
          { key: 'next_action', label: '후속 관리', render: (c) => <span className="small">{c.next_action} {c.next_action_date}</span> },
          { key: 'files', label: '증빙', render: (c) => c.links.length ? <Badge s="첨부" tone="green" /> : <Badge s="미첨부" tone="gray" /> },
        ]} />
      </div>
      {edit && <CertModal pid={pid} item={edit.id ? edit : null} permits={permits} canEdit={canEdit} onClose={() => setEdit(null)} onDone={reload} />}
    </div>
  );
}
