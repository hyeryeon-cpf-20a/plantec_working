import React from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, Badge } from '../../ui/core';
import { DataTable } from '../../ui/table';

export default function Outstanding() {
  const { project } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data } = useData(() => api.get(`/projects/${pid}/exe/outstanding`), [pid]);
  const counts = (data || []).reduce((a: any, r: any) => ({ ...a, [r.type]: (a[r.type] || 0) + 1 }), {});
  return (
    <div>
      <div className="page-head"><h1>미완료 사항 관리</h1><span className="sub">미준비 서류 · 기한 임박/초과 · 보완요청 · 미완료 인허가 · 검사 · 선후행 충돌 · 재검토</span><div className="grow" />
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/outstanding.xlsx`)}>Outstanding List Excel</button><a className="btn" href={`#/p/${pid}/report/outstanding`}>PDF/인쇄</a></div>
      <div className="row" style={{ marginBottom: 10 }}>{Object.entries(counts).map(([k, v]: any) => <span key={k} className="tag">{k} <b>{v}</b></span>)}</div>
      <div className="panel">
        <DataTable rows={(data || []).map((r: any, i: number) => ({ ...r, id: i }))} onRow={(r) => { if (r.permit_id) window.location.hash = `/p/${pid}/exe/permits/${r.permit_id}`; }} cols={[
          { key: 'severity', label: '중요도', filter: true, render: (r) => <Badge s={({ danger: '지연/초과', warn: '주의', info: '관리' } as any)[r.severity]} tone={({ danger: 'red', warn: 'orange', info: 'blue' } as any)[r.severity]} />, text: (r) => ({ danger: '지연/초과', warn: '주의', info: '관리' } as any)[r.severity] },
          { key: 'type', label: '구분', filter: true }, { key: 'permit_uid', label: 'Permit' }, { key: 'item', label: '항목' }, { key: 'detail', label: '내용', render: (r) => <span className="small">{r.detail}</span> },
          { key: 'due', label: '기한' }, { key: 'owner', label: '담당자', filter: true },
        ]} />
      </div>
    </div>
  );
}
