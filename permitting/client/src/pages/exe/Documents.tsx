import React, { useMemo, useState } from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, Badge, Progress } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { DocItemModal } from './modals';
// @ts-ignore
import { DOC_READY_STATUS, DOC_SUBMITTED_STATUS } from '../../../../shared/schema.js';

export default function DocumentsPage() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/doc-items`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  const summary = useMemo(() => {
    const m = new Map<string, any>();
    for (const d of data || []) {
      if (!m.has(d.permit_uid)) m.set(d.permit_uid, { permit_uid: d.permit_uid, permit_name: d.permit_name, permit_id: d.permit_id, n: 0, files: 0, ready: 0, sub: 0 });
      const s = m.get(d.permit_uid);
      const app = d.status !== '해당 없음' && (d.requirement === '필수' || (d.requirement === '조건부' && d.condition_result !== 'FALSE'));
      if (!app) continue;
      s.n++; if (d.links.length) s.files++; if (DOC_READY_STATUS.includes(d.status)) s.ready++; if (DOC_SUBMITTED_STATUS.includes(d.status)) s.sub++;
    }
    return [...m.values()];
  }, [data]);
  return (
    <div>
      <div className="page-head"><h1>제출서류 관리</h1><span className="sub">인허가별 필요 제출서류 파악·준비·제출 관리 (서류 자동 작성 기능 없음)</span><div className="grow" />
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/document-checklist.xlsx`)}>Document Checklist Excel</button><a className="btn" href={`#/p/${pid}/report/document-checklist`}>PDF/인쇄</a></div>
      <div className="panel"><div className="ph"><h3>인허가별 준비율</h3><span className="small muted">필수 + 조건 충족 조건부 서류 기준 · 첨부율 / 준비율 / 제출률 구분</span></div>
        <table className="tbl"><thead><tr><th>Permit ID</th><th>인허가</th><th className="right">대상 서류</th><th style={{ width: 160 }}>파일 첨부율</th><th style={{ width: 160 }}>서류 준비율</th><th style={{ width: 160 }}>실제 제출률</th></tr></thead>
          <tbody>{summary.map((s) => { const p = (n: number) => (s.n ? Math.round((n / s.n) * 100) : null); return <tr key={s.permit_uid}><td className="mono">{s.permit_uid}</td><td><a href={`#/p/${pid}/exe/permits/${s.permit_id}`}>{s.permit_name}</a></td><td className="num">{s.n}</td><td><Progress pct={p(s.files)} /></td><td><Progress pct={p(s.ready)} /></td><td><Progress pct={p(s.sub)} /></td></tr>; })}</tbody></table></div>
      <div className="panel">
        <DataTable rows={data || []} onRow={setEdit} cols={[
          { key: 'permit_uid', label: 'Permit', filter: true }, { key: 'doc_uid', label: 'Document ID' }, { key: 'name', label: '제출서류명', render: (d) => <>{d.name} {d.needs_review ? <Badge s="재검토" tone="orange" /> : null}</> },
          { key: 'requirement', label: '구분', filter: true }, { key: 'condition_result', label: '조건', render: (d) => d.requirement === '조건부' ? <Badge s={({ TRUE: '충족', FALSE: '미충족', UNKNOWN: '확인 필요' } as any)[d.condition_result]} tone={d.condition_result === 'TRUE' ? 'green' : d.condition_result === 'FALSE' ? 'gray' : 'orange'} /> : '' },
          { key: 'law_ref', label: '근거', render: (d) => <span className="small">{d.law_ref}</span> }, { key: 'dept', label: '담당부서', filter: true }, { key: 'owner', label: '담당자' },
          { key: 'target_date', label: '작성 목표일' }, { key: 'status', label: '준비상태', filter: true, render: (d) => <Badge s={d.status} /> }, { key: 'review_status', label: '검토상태' },
          { key: 'files', label: '첨부', render: (d) => d.links.length ? `${d.links.length}개` : '-' }, { key: 'revision', label: 'Rev' }, { key: 'actual_submit', label: '제출일' },
          { key: 'supplement_needed', label: '보완', render: (d) => d.supplement_needed ? 'Y' : '' }, { key: 'received', label: '접수', render: (d) => d.received ? 'Y' : '' },
        ]} />
      </div>
      {edit && <DocItemModal pid={pid} item={edit} permitId={edit.permit_id} canEdit={canEdit} onClose={() => setEdit(null)} onDone={reload} />}
    </div>
  );
}
