import React, { useState } from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, Badge, TestBadge } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { InspectionModal } from './modals';
// @ts-ignore
import { MILESTONE_BY_KEY } from '../../../../shared/schema.js';

export default function InspectionsPage() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/inspections`), [pid]);
  const { data: permits } = useData(() => api.get(`/projects/${pid}/permits`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <div className="page-head"><h1>검사 및 감리 관리</h1><span className="sub">제작·설치·중간·완성·사용전·정기검사, 시공감리, 내압·기밀시험 — 법정 검사·법정 시험·발주처·자체 품질검사 구분</span><div className="grow" />
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/inspection-plan.xlsx`)}>Inspection Plan Excel</button>
        {canEdit && <button className="btn primary" onClick={() => setEdit({ status: '계획', result: '미실시', insp_class: '법정 검사' })}>+ 검사 추가</button>}</div>
      <div className="banner info">중간검사는 착공일 이후 임의 일수로 배정하지 않습니다. DB에 등록된 법정 검사 시점(기초 시공, 배관 매설 전, 내압시험 등)과 Work Package 공정일을 연동합니다. 법적 제한이 있는 경우에만 Hold Point로 표시합니다.</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={setEdit} cols={[
          { key: 'insp_uid', label: 'Inspection ID' }, { key: 'name', label: '검사명', render: (i) => <>{i.name} <TestBadge dc={i.data_class} /></> },
          { key: 'kind', label: '종류', filter: true }, { key: 'insp_class', label: '구분', filter: true }, { key: 'permit_uid', label: '관련 인허가', filter: true },
          { key: 'targets', label: '대상', render: (i) => <span className="small">{i.targets}</span> }, { key: 'inspection_body', label: '검사기관' },
          { key: 'milestone', label: '검사 시점', render: (i) => <span className="small">{i.timing_desc || MILESTONE_BY_KEY[i.milestone]?.label}</span> },
          { key: 'apply_deadline', label: '신청기한' }, { key: 'apply_date', label: '신청일' },
          { key: 'planned_date', label: '예정일', render: (i) => i.planned_date || <Badge s={i.schedule_status || '산정 불가'} /> }, { key: 'actual_date', label: '실제 검사일' },
          { key: 'result', label: '결과', filter: true, render: (i) => <Badge s={i.result} /> }, { key: 'hold_point', label: 'Hold', render: (i) => i.hold_point ? <Badge s="HOLD" tone="red" /> : '' },
          { key: 'status', label: '상태', filter: true, render: (i) => <Badge s={i.status} /> }, { key: 'files', label: '성적서', render: (i) => i.links.length ? `${i.links.length}개` : '-' },
        ]} />
      </div>
      {edit && <InspectionModal pid={pid} item={edit} permits={permits} canEdit={canEdit} onClose={() => setEdit(null)} onDone={reload} />}
    </div>
  );
}
