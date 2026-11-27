import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, Badge } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { SupplementModal } from './modals';

export default function SupplementsPage() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/supplements`), [pid]);
  const { data: permits } = useData(() => api.get(`/projects/${pid}/permits`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <div className="page-head"><h1>보완요청 관리</h1><span className="sub">관할기관 보완요청 · 보완 제출 · 추가 보완요청 이력 · 승인예정일 영향</span><div className="grow" />{canEdit && <button className="btn primary" onClick={() => setEdit({})}>+ 보완요청 등록</button>}</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={(r) => setEdit(r)} cols={[
          { key: 'permit_uid', label: 'Permit', filter: true }, { key: 'permit_name', label: '인허가' }, { key: 'request_date', label: '요청일' },
          { key: 'content', label: '보완요청 내용', render: (s) => <span className="pre small">{s.content}</span> }, { key: 'related_docs', label: '관련 서류' },
          { key: 'dept', label: '담당부서' }, { key: 'owner', label: '담당자' }, { key: 'due_date', label: '보완 제출기한' }, { key: 'actual_submit', label: '실제 제출일' },
          { key: 'status', label: '상태', filter: true, render: (s) => <Badge s={s.status} /> }, { key: 'impact_days', label: '일정 영향(일)', num: true },
          { key: 'parent_id', label: '이력', render: (s) => s.parent_id ? `#${s.parent_id} 추가 보완` : '' }, { key: 'files', label: '첨부', render: (s) => s.links.length ? `${s.links.length}개` : '-' },
        ]} />
      </div>
      {edit && <SupplementModal pid={pid} item={edit.id ? edit : null} permits={permits} canEdit={canEdit} onClose={() => setEdit(null)} onDone={reload} />}
    </div>
  );
}
