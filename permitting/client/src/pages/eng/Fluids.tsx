import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Modal, Badge } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { Form } from '../../ui/form';
import { FLUID_FIELDS } from '../../shared';

export default function FluidsPage({ module }: { module: 'eng' | 'exe' }) {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/${module}/fluids`), [pid, module]);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <div className="page-head"><h1>{module === 'eng' ? '유체 등록' : '실행 유체 (인허가 대상)'}</h1>
        <span className="sub">{module === 'eng' ? '설계 모듈 유체 — Fluid DB(공통) 기준 물성/위험성 연동' : '실행 모듈 유체 — 설계 데이터와 고유 ID로 연동'}</span>
        <div className="grow" />{canEdit && <button className="btn primary" onClick={() => setEdit({ pressure_unit: 'MPa' })}>+ 유체 추가</button>}</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={(r) => setEdit(r)} cols={[
          { key: 'fluid_uid', label: 'Fluid ID' }, { key: 'fluid_code', label: '유체 종류', filter: true }, { key: 'name', label: '유체명' }, { key: 'state', label: '상태' },
          { key: 'composition', label: '혼합물 구성' }, { key: 'concentration', label: '농도(wt%)', num: true },
          { key: 'op_pressure', label: '운전압력', num: true, render: (r) => r.op_pressure != null ? `${r.op_pressure} ${r.pressure_unit}` : '' },
          { key: 'design_pressure', label: '설계압력', num: true, render: (r) => r.design_pressure != null ? `${r.design_pressure} ${r.pressure_unit}` : '' },
          { key: 'op_temp', label: '운전온도(°C)', num: true }, { key: 'design_temp', label: '설계온도(°C)', num: true },
          { key: 'asset_count', label: '사용 설비/배관', num: true },
          ...(module === 'exe' ? [{ key: 'sync_status', label: '설계 연동', render: (r: any) => r.sync_status ? <Badge s={r.sync_status === 'SYNCED' ? '설계 일치' : r.sync_status === 'DESIGN_CHANGED' ? '설계 변경됨' : '설계 삭제됨'} tone={r.sync_status === 'SYNCED' ? 'green' : 'orange'} /> : <span className="muted small">실행 신규</span> }] : []),
        ]} />
      </div>
      {edit && <FluidModal module={module} pid={pid} value={edit} canEdit={canEdit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

export function FluidModal({ module, pid, value, onClose, onDone, canEdit = true }: any) {
  const [v, setV] = useState<any>(value);
  const run = useRun();
  const save = async () => {
    const r = await run(() => (v.id ? api.put(`/projects/${pid}/${module}/fluids/${v.id}`, v) : api.post(`/projects/${pid}/${module}/fluids`, v)), '저장됨');
    if (r) onDone(r);
  };
  return (
    <Modal title={v.id ? `유체 ${v.fluid_uid}` : '유체 추가'} onClose={onClose}
      footer={<>{v.id && canEdit && <button className="btn danger" onClick={async () => { if (confirm('삭제할까요?')) { const r = await run(() => api.del(`/projects/${pid}/${module}/fluids/${v.id}`), '삭제됨'); if (r) onDone(); } }}>삭제</button>}<div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={save}>저장</button>}</>}>
      {!v.id && <p className="small muted">Fluid ID를 비우면 자동 부여됩니다 (F-001…).</p>}
      <Form fields={FLUID_FIELDS} value={v} onChange={setV} />
    </Modal>
  );
}
