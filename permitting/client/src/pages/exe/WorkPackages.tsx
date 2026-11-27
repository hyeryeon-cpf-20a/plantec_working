import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Modal, Badge, fieldLabel } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { Form } from '../../ui/form';
import { WP_FIELDS } from '../../shared';

export default function WorkPackages() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/wps`), [pid]);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <div className="page-head"><h1>Work Package 관리</h1><span className="sub">개별 인허가 대상 공사 범위 및 공정일 — 인허가 일정은 프로젝트 착공일이 아닌 각 WP 공정일로 산정</span><div className="grow" />{canEdit && <button className="btn primary" onClick={() => setEdit({})}>+ Work Package 등록</button>}</div>
      <div className="banner info">프로젝트 착공일 {project.construction_start_date || '(미입력)'}은 인허가 일정 기준일로 사용되지 않습니다. 법적으로 하나의 시설에 통합 허가가 필요한 경우 인허가 상세에서 여러 WP를 하나의 인허가에 연결할 수 있습니다.</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={setEdit} cols={[
          { key: 'wp_code', label: 'WP ID' }, { key: 'name', label: '공사명' }, { key: 'scope', label: '공사 범위', render: (w) => <span className="small">{w.scope}</span> },
          { key: 'assets', label: '설비/배관', render: (w) => w.assets.map((a: any) => <span key={a.id} className="tag">{a.tag_no}</span>) },
          { key: 'start_date', label: '인허가 대상 공사 착공일', render: (w) => <b style={{ color: 'var(--purple)' }}>{w.start_date || <Badge s="미입력" tone="orange" />}</b> },
          { key: 'installation_date', label: '설치' }, { key: 'burial_date', label: '매설' }, { key: 'completion_date', label: '공사 완료' }, { key: 'use_start_date', label: '사용개시' },
          { key: 'permits', label: '인허가', render: (w) => <span className="small">{w.permits.length}건</span> },
          { key: 'req', label: '필요 공정일 누락', render: (w) => { const miss = Object.keys(w.required_milestones || {}).filter((f) => !w[f]); return miss.length ? <Badge s={`${miss.length}개 누락`} tone="orange" /> : <Badge s="OK" tone="green" />; } },
          { key: 'adjust', label: '일정 재조정', render: (w) => w.adjust?.length ? <span>{[...new Set(w.adjust.map((x: any) => x.status))].map((st: any) => <Badge key={st} s={st} />)}<div className="small">{w.adjust.map((x: any) => `${x.field_label} → ${x.proposed} 이후 (${x.permit_uid})`).join(' / ')}</div></span> : '' },
          { key: 'manager', label: '담당자' },
        ]} />
      </div>
      {edit && <WpModal pid={pid} value={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

export function WpModal({ pid, value, onClose, onDone }: any) {
  const { canEdit } = useProject();
  const run = useRun();
  const [v, setV] = useState<any>(value);
  const [assetsSel, setAssetsSel] = useState<number[]>((value.assets || []).map((a: any) => a.id));
  const { data: assets } = useData(() => api.get(`/projects/${pid}/exe/assets`), [pid]);
  const [changes, setChanges] = useState<any[] | null>(null);
  const save = async () => {
    const body = Object.fromEntries(WP_FIELDS.filter((f: any) => !f.readonly).map((f: any) => [f.name, v[f.name] ?? null]));
    if (!v.id) { const r = await run(() => api.post(`/projects/${pid}/wps`, { ...body, asset_ids: assetsSel }), 'Work Package 등록'); if (r) onDone(); return; }
    const r = await run(() => api.put(`/projects/${pid}/wps/${v.id}`, body));
    const before = (value.assets || []).map((a: any) => a.id).sort().join(',');
    if (before !== [...assetsSel].sort().join(',')) await run(() => api.put(`/projects/${pid}/wps/${v.id}/assets`, { asset_ids: assetsSel }));
    if (r) { if (r.schedule_changes?.length) setChanges(r.schedule_changes); else { onDone(); } }
  };
  if (changes) return (
    <Modal title="공정일 변경에 따른 인허가 일정 재산정 결과" onClose={onDone} size="wide" footer={<button className="btn primary" onClick={onDone}>확인</button>}>
      <div className="banner info">이미 완료된 실제 제출일·승인일·검사일은 변경되지 않았습니다.</div>
      <table className="tbl"><thead><tr><th>대상</th><th>항목</th><th>변경 전</th><th>변경 후</th><th>영향</th></tr></thead>
        <tbody>{changes.map((c) => (
          <tr key={c.id}><td>{c.insp_uid ? `${c.insp_uid} ${c.insp_name}` : `${c.permit_uid} ${c.permit_name}`}</td><td>{fieldLabel(c.field)}</td><td>{c.before || '-'}</td><td><b>{c.after || '-'}</b></td>
            <td>{c.field === 'legal_deadline' || c.field === 'approval_required_date' ? <Badge s="제출기한 변경" tone="orange" /> : null}{c.after && c.after < new Date().toISOString().slice(0, 10) && c.field !== 'milestone_date' ? <Badge s="지연 발생" tone="red" /> : null}{c.inspection_id ? <Badge s="검사 일정 영향" tone="blue" /> : null}{c.actual_submit || c.actual_approval ? <Badge s="제출/승인 건 재검토 필요" tone="orange" /> : null}</td></tr>))}</tbody></table>
    </Modal>
  );
  return (
    <Modal title={v.id ? `${v.wp_code} ${v.name}` : 'Work Package 등록'} onClose={onClose} size="wide"
      footer={<>{v.id && canEdit && <button className="btn danger" onClick={async () => { if (confirm('삭제할까요? 연결된 인허가 일정이 재산정됩니다.')) { await run(() => api.del(`/projects/${pid}/wps/${v.id}`)); onDone(); } }}>삭제</button>}<div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={save}>저장</button>}</>}>
      {v.required_milestones && Object.keys(v.required_milestones).length > 0 && <div className="banner info">● 표시 항목은 연결된 인허가·검사 일정 산정에 필요한 공정일입니다.</div>}
      <Form fields={WP_FIELDS} value={v} onChange={setV} highlight={v.required_milestones} />
      <div className="fgroup" style={{ marginTop: 10 }}>관련 Equipment Tag No. / Line No. (실행 데이터)</div>
      <div className="checks" style={{ maxHeight: 180, overflow: 'auto' }}>
        {(assets || []).map((a: any) => <label key={a.id}><input type="checkbox" checked={assetsSel.includes(a.id)} onChange={() => setAssetsSel(assetsSel.includes(a.id) ? assetsSel.filter((x) => x !== a.id) : [...assetsSel, a.id])} />{a.tag_no}</label>)}
        {assets && !assets.length && <span className="muted small">실행 데이터 설비/배관이 없습니다 (설계 데이터 불러오기 또는 신규 등록).</span>}
      </div>
    </Modal>
  );
}
