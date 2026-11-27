import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Badge, fmtDT } from '../../ui/core';
import { DataTable } from '../../ui/table';

export default function ImportDesign() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/exe/design-candidates`), [pid]);
  const { data: changes, reload: rc } = useData(() => api.get(`/projects/${pid}/exe/design-changes`), [pid]);
  const { data: wps } = useData(() => api.get(`/projects/${pid}/wps`), [pid]);
  const [sel, setSel] = useState<number[]>([]);
  const [wpSel, setWpSel] = useState<number[]>([]);
  const run = useRun();
  const doImport = async (ids: number[] | null) => {
    const r = await run(() => api.post(`/projects/${pid}/exe/import-design`, { asset_ids: ids, wp_ids: wpSel }));
    if (r) { alert(`불러오기 완료\n유체 ${r.fluids}건, 설비/배관 ${r.assets}건${r.skipped.length ? `\n이미 불러온 항목 제외: ${r.skipped.join(', ')}` : ''}\n\n다음 단계: Work Package 착공일·공정일 입력 → 인허가 적용조건 판정`); setSel([]); reload(); }
  };
  return (
    <div>
      <div className="page-head"><h1>설계 데이터 불러오기</h1><span className="sub">방식 A — 동일 프로젝트 설계 모듈의 유체·설비·배관을 실행 모듈로 가져오기 (고유 ID 연동)</span></div>
      <div className="banner info">설계 단계 적용 법령 목록은 그대로 인허가 목록으로 확정되지 않으며, 실행 모듈 판정 엔진에서 인허가 적용 여부를 다시 검토합니다. 불러오기 후 Work Package의 착공일과 주요 공정일을 별도로 입력하세요.</div>
      {changes && changes.length > 0 && (
        <div className="panel"><div className="ph"><h3>설계 변경 사항 ({changes.length})</h3><span className="small muted">담당자 확인 후 반영 — 기존 승인·검사 이력은 삭제되지 않으며 관련 인허가는 재검토 표시</span></div>
          <div className="pb">{changes.map((c: any) => (
            <div key={c.id} className="pcard"><div className="pb" style={{ padding: 10 }}>
              <div className="row"><b>{c.entity === 'FLUID' ? '유체' : '설비/배관'} {c.label}</b><Badge s={c.sync_status === 'DESIGN_CHANGED' ? '설계 변경됨' : '설계에서 삭제됨'} tone={c.sync_status === 'DESIGN_CHANGED' ? 'orange' : 'red'} />
                <span className="small muted">불러온 일시 {fmtDT(c.imported_at)}</span><div style={{ flex: 1 }} />
                {canEdit && <button className="btn sm primary" onClick={async () => { if (!confirm(c.sync_status === 'DESIGN_DELETED' ? '설계 삭제를 확인 처리합니다 (실행 데이터는 유지).' : '설계 변경 내용을 실행 데이터에 반영할까요?')) return; await run(() => api.post(`/projects/${pid}/exe/design-changes/${c.id}/accept`), '반영됨 — 관련 인허가 재검토 표시'); rc(); reload(); }}>{c.sync_status === 'DESIGN_DELETED' ? '확인' : '변경 반영'}</button>}</div>
              {c.diff.length > 0 && <table className="tbl" style={{ marginTop: 6 }}><thead><tr><th>항목</th><th>불러온 값</th><th>현재 설계값</th></tr></thead><tbody>{c.diff.map((d: any) => <tr key={d.field}><td>{d.field}</td><td>{String(d.imported ?? '')}</td><td><b>{String(d.design ?? '')}</b></td></tr>)}</tbody></table>}
              {c.permits.length > 0 && <div className="small" style={{ marginTop: 4 }}>영향 인허가: {c.permits.map((p: any) => <span key={p.id} className="tag">{p.permit_uid} {p.name} ({p.status})</span>)}</div>}
            </div></div>))}</div></div>
      )}
      <div className="panel">
        <div className="ph"><h3>설계 모듈 설비 / 배관</h3>
          <select className="inp" style={{ width: 'auto' }} multiple={false} value="" onChange={(e) => { const id = Number(e.target.value); if (id && !wpSel.includes(id)) setWpSel([...wpSel, id]); }}><option value="">불러온 설비를 WP에 연결 (선택)…</option>{(wps || []).map((w: any) => <option key={w.id} value={w.id}>{w.wp_code} {w.name}</option>)}</select>
          {wpSel.map((id) => <span key={id} className="tag">{(wps || []).find((w: any) => w.id === id)?.wp_code} <a onClick={() => setWpSel(wpSel.filter((x) => x !== id))} style={{ cursor: 'pointer' }}>✕</a></span>)}
          {canEdit && <><button className="btn" disabled={!sel.length} onClick={() => doImport(sel)}>선택 항목 불러오기 ({sel.length})</button><button className="btn primary" onClick={() => doImport(null)}>전체 불러오기</button></>}</div>
        <DataTable rows={data || []} selectable selection={sel} onSelection={setSel} cols={[
          { key: 'asset_kind', label: '구분', filter: true, text: (r) => r.asset_kind === 'LINE' ? '배관' : '설비', render: (r) => r.asset_kind === 'LINE' ? '배관' : '설비' },
          { key: 'tag_no', label: 'Tag / Line No.' }, { key: 'name', label: '명칭' }, { key: 'type_code', label: '종류' }, { key: 'fluid_uid', label: 'Fluid', render: (r) => `${r.fluid_uid || ''} ${r.fluid_code || ''}` },
          { key: 'design_pressure', label: '설계압력', num: true }, { key: 'design_laws', label: '설계 단계 적용 법령 (참고)', render: (r) => <span className="small">{r.design_laws}</span> },
          { key: 'sync_status', label: '실행 연동', render: (r) => r.exe_id ? <Badge s={r.sync_status === 'SYNCED' ? `불러옴 ${fmtDT(r.imported_at)}` : '설계 변경됨'} tone={r.sync_status === 'SYNCED' ? 'green' : 'orange'} /> : <Badge s="미연동" tone="gray" /> },
        ]} />
      </div>
    </div>
  );
}
