import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Modal, Badge } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { Form } from '../../ui/form';
import { ASSET_FIELDS } from '../../shared';
import { ExtFields } from '../../ui/extFields';

export default function AssetsPage({ module, kind }: { module: 'eng' | 'exe'; kind: 'EQUIPMENT' | 'LINE' }) {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/${module}/assets?kind=${kind}`), [pid, module, kind]);
  const { data: fluids } = useData(() => api.get(`/projects/${pid}/${module}/fluids`), [pid, module]);
  const [edit, setEdit] = useState<any>(null);
  const eq = kind === 'EQUIPMENT';
  return (
    <div>
      <div className="page-head"><h1>{eq ? '설비 등록' : '배관 등록'}{module === 'exe' ? ' (실행)' : ''}</h1>
        <span className="sub">{eq ? 'Equipment Tag No. 기준' : 'Line No. 기준'} · 동일 "법적 시설 단위(그룹)"는 시설 단위 인허가 판정·통합 대상</span>
        <div className="grow" />{canEdit && <button className="btn primary" onClick={() => setEdit({ asset_kind: kind, pressure_unit: 'MPa', change_type: '신규', inside_site: 1 })}>+ {eq ? '설비' : '배관'} 추가</button>}</div>
      {fluids && !fluids.length && <div className="banner warn">등록된 유체가 없습니다. 먼저 유체를 등록하세요.</div>}
      <div className="panel">
        <DataTable rows={data || []} onRow={(r) => setEdit(r)} cols={[
          { key: 'tag_no', label: eq ? 'Tag No.' : 'Line No.' }, { key: 'name', label: '명칭' }, { key: 'type_code', label: '종류', filter: true },
          { key: 'fluid_uid', label: 'Fluid', render: (r) => r.fluid_uid ? `${r.fluid_uid} ${r.fluid_code || ''}` : <Badge s="유체 미지정" tone="orange" /> },
          ...(eq ? [
            { key: 'capacity', label: '용량', num: true, render: (r: any) => r.capacity != null ? `${r.capacity} ${r.capacity_unit || ''}` : '' },
            { key: 'storage_qty', label: '저장량', num: true, render: (r: any) => r.storage_qty != null ? `${r.storage_qty} ${r.storage_unit || ''}` : '' },
          ] : [
            { key: 'nominal_size', label: '구경(mm)', num: true }, { key: 'pipe_install', label: '설치 형태', filter: true }, { key: 'length_m', label: '길이(m)', num: true },
          ]),
          { key: 'design_pressure', label: '설계압력', num: true, render: (r) => r.design_pressure != null ? `${r.design_pressure} ${r.pressure_unit}` : <span className="muted small">유체값</span> },
          { key: 'roles', label: '시설 역할' }, { key: 'facility_group', label: '법적 시설 단위', filter: true }, { key: 'process_unit', label: '공정', filter: true },
          { key: 'change_type', label: '공사 범위', filter: true },
          ...(module === 'exe' ? [
            { key: 'wp_codes', label: 'Work Package', render: (r: any) => r.wp_codes || <Badge s="WP 미연결" tone="orange" /> },
            { key: 'permit_count', label: '인허가', num: true },
            { key: 'sync_status', label: '설계 연동', render: (r: any) => r.sync_status ? <Badge s={r.sync_status === 'SYNCED' ? '설계 일치' : r.sync_status === 'DESIGN_CHANGED' ? '설계 변경됨' : '설계 삭제됨'} tone={r.sync_status === 'SYNCED' ? 'green' : 'orange'} /> : <span className="muted small">실행 신규</span> },
          ] : [{ key: 'design_requirements_summary', label: '도출 요구조건', render: (r: any) => <span className="small">{r.design_requirements_summary || ''}</span> }]),
        ]} />
      </div>
      {edit && <AssetModal module={module} pid={pid} value={edit} fluids={fluids || []} canEdit={canEdit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

export function AssetModal({ module, pid, value, fluids, onClose, onDone, canEdit = true, groups }: any) {
  const [v, setV] = useState<any>(value);
  const run = useRun();
  const fields = groups ? ASSET_FIELDS.filter((f: any) => groups.includes(f.group) || f.name === 'tag_no') : ASSET_FIELDS;
  const save = async () => {
    const r = await run(() => (v.id ? api.put(`/projects/${pid}/${module}/assets/${v.id}`, v) : api.post(`/projects/${pid}/${module}/assets`, v)), '저장됨');
    if (r) onDone(r);
  };
  return (
    <Modal title={`${v.asset_kind === 'LINE' ? '배관' : '설비'} ${v.tag_no || '추가'}`} onClose={onClose} size="wide"
      footer={<>{v.id && canEdit && <button className="btn danger" onClick={async () => { if (confirm('삭제할까요? (이력은 보존)')) { const r = await run(() => api.del(`/projects/${pid}/${module}/assets/${v.id}`), '삭제됨'); if (r) onDone(); } }}>삭제</button>}<div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={save}>저장</button>}</>}>
      {v.sync_status === 'DESIGN_CHANGED' && <div className="banner warn">설계 데이터가 변경되었습니다. 실행 → 설계 데이터 불러오기 화면에서 변경 내용을 확인 후 반영하세요.</div>}
      <Form fields={fields} value={v} onChange={setV} kind={v.asset_kind} options={{ fluid_id: fluids.map((f: any) => ({ value: f.id, label: `${f.fluid_uid} ${f.fluid_code || ''} ${f.name || ''}` })) }} />
      <ExtFields targets={['ASSET', v.asset_kind]} value={v.ext} onChange={(ext) => setV({ ...v, ext })} readonly={!canEdit} />
      {module === 'eng' && v.design_laws && <div className="banner info" style={{ marginTop: 10 }}><b>설계 단계 적용 법령:</b> {v.design_laws}</div>}
    </Modal>
  );
}
