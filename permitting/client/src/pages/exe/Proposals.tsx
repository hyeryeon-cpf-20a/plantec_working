import React from 'react';
import { api } from '../../api';
import { Badge, useRun } from '../../ui/core';

/** 일정 재조정안 목록. MILESTONE 유형은 담당자 확인 후 Work Package 공정일에 적용 가능 */
export function ProposalList({ pid, items, canEdit, onApplied, showSource = false }: { pid: string; items: any[]; canEdit: boolean; onApplied: () => void; showSource?: boolean }) {
  const run = useRun();
  if (!items?.length) return <div className="muted small">재조정안 없음 — 현재 계획으로 법정기한·선후행 조건 충족</div>;
  return (
    <table className="tbl">
      <thead><tr>{showSource && <th>구분</th>}<th>상태</th>{showSource && <th>대상</th>}<th>재조정안</th><th>현재</th><th>제안</th><th /></tr></thead>
      <tbody>{items.map((x, i) => (
        <tr key={i}>
          {showSource && <td className="small">{x.source}</td>}
          <td><Badge s={x.status || (x.type === 'INFEASIBLE' ? '착공일 조정 필요' : '선후행 충돌')} /></td>
          {showSource && <td className="small">{x.permit_uid ? `${x.permit_uid} ${x.permit_name}` : `${x.pred || ''} → ${x.succ || ''}`}</td>}
          <td className="small">{x.reason}</td>
          <td className="nowrap">{x.current || ''}</td>
          <td className="nowrap"><b>{x.proposed || ''}</b>{x.type === 'MILESTONE' ? <div className="small muted">{x.wp_code} {x.field_label}</div> : null}</td>
          <td>{canEdit && x.type === 'MILESTONE' && x.wp_id && (
            <button className="btn sm" onClick={async () => {
              if (!confirm(`${x.wp_code} ${x.field_label}을(를) ${x.current} → ${x.proposed}(으)로 변경할까요?\n관련 인허가·검사 일정이 재산정되며 변경 이력이 남습니다. 실제 제출·승인일은 바뀌지 않습니다.`)) return;
              const r = await run(() => api.put(`/projects/${pid}/wps/${x.wp_id}`, { [x.field]: x.proposed }), '공정일 변경 — 일정 재산정됨');
              if (r) onApplied();
            }}>적용</button>)}</td>
        </tr>))}</tbody>
    </table>
  );
}
