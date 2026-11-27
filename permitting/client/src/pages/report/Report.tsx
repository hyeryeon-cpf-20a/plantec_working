import React from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, Loading, ErrorBox, fmtDT } from '../../ui/core';

export default function ReportPage({ type }: { type: string }) {
  const { project } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, error } = useData(() => api.get(`/projects/${pid}/reports/${type}`), [pid, type]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div>
      <div className="page-head no-print"><h1>{data.title}</h1><div className="grow" />
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/${type}.xlsx`)}>Excel 출력</button>
        <button className="btn primary" onClick={() => window.print()}>PDF 저장 / 인쇄</button></div>
      <div className="print-only"><h2>{data.title}</h2></div>
      <div className="small" style={{ marginBottom: 6 }}>{project.id} · {project.name} · {project.project_no || ''} · {project.client || ''} · 출력 {fmtDT(data.generated_at)} · PLANTEC Permitting System</div>
      {data.warning && <div className="banner test">{data.warning}</div>}
      {(data.notes || []).map((n: string, i: number) => <div key={i} className="small muted">{n}</div>)}
      <div className="panel" style={{ marginTop: 8 }}><div className="tbl-wrap">
        <table className="tbl"><thead><tr>{data.columns.map((c: any) => <th key={c.key}>{c.label}</th>)}</tr></thead>
          <tbody>{data.rows.map((r: any, i: number) => <tr key={i}>{data.columns.map((c: any) => <td key={c.key} className="small pre">{r[c.key] == null ? '' : typeof r[c.key] === 'object' ? JSON.stringify(r[c.key]) : String(r[c.key])}</td>)}</tr>)}
            {!data.rows.length && <tr><td className="empty" colSpan={data.columns.length}>데이터 없음</td></tr>}</tbody></table></div></div>
      <p className="small muted no-print">PDF: 인쇄 대화상자에서 "PDF로 저장"을 선택하세요 (A4 가로). 신청서·기술보고서 등 제출 문서를 자동 작성하는 기능은 제공하지 않습니다.</p>
    </div>
  );
}
