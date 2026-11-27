import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Modal, Badge } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { Form } from '../../ui/form';
import { FLUID_FIELDS } from '../../shared';
import { ExtFields } from '../../ui/extFields';
import { useLookup } from '../../ui/core';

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
          { key: 'composition', label: '혼합물 구성', render: (r) => r.components?.length ? <span className="small">{r.components.map((c: any) => `${c.component_code || c.component_name} ${c.wt_pct ?? '?'}wt%`).join(', ')}</span> : r.composition },
          { key: 'concentration', label: '농도(wt%)', num: true },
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
      <Components list={v.components || []} onChange={(components) => setV({ ...v, components, mixture: components.length ? 1 : v.mixture })} readonly={!canEdit} />
      <ExtFields targets={['FLUID']} value={v.ext} onChange={(ext) => setV({ ...v, ext })} readonly={!canEdit} />
    </Modal>
  );
}

/** 혼합유체 구성 성분 (성분별 wt% → 설비 질량 × wt% 로 법령별 성분량 계산) */
function Components({ list, onChange, readonly }: { list: any[]; onChange: (l: any[]) => void; readonly?: boolean }) {
  const fluids = useLookup('FLUID_DB');
  const sum = list.reduce((a, c) => a + (Number(c.wt_pct) || 0), 0);
  const set = (i: number, k: string, val: any) => onChange(list.map((c, j) => (j === i ? { ...c, [k]: val } : c)));
  return (
    <div style={{ marginTop: 10 }}>
      <div className="fgroup">혼합물 구성 성분 <span className="small muted" style={{ fontWeight: 400 }}>· 조건식 comp_kg('코드','storage'), comp_pct('코드'), ratio_sum(...)에서 사용</span></div>
      <table className="tbl"><thead><tr><th>성분 (Fluid DB)</th><th>성분명</th><th>질량농도 wt%</th><th>부피(몰)농도 vol%</th><th /></tr></thead>
        <tbody>{list.map((c, i) => (
          <tr key={i}>
            <td><select className="inp" disabled={readonly} value={c.component_code || ''} onChange={(e) => set(i, 'component_code', e.target.value || null)}><option value="">(DB 미등록 성분)</option>{fluids.map((f) => <option key={f.key} value={f.key}>{f.key} {f.label}</option>)}</select></td>
            <td><input className="inp" readOnly={readonly} value={c.component_name || ''} onChange={(e) => set(i, 'component_name', e.target.value)} /></td>
            <td><input className="inp" type="number" step="any" readOnly={readonly} value={c.wt_pct ?? ''} onChange={(e) => set(i, 'wt_pct', e.target.value === '' ? null : Number(e.target.value))} /></td>
            <td><input className="inp" type="number" step="any" readOnly={readonly} value={c.vol_pct ?? ''} onChange={(e) => set(i, 'vol_pct', e.target.value === '' ? null : Number(e.target.value))} /></td>
            <td>{!readonly && <button className="btn sm danger" onClick={() => onChange(list.filter((_, j) => j !== i))}>삭제</button>}</td>
          </tr>))}
          {!list.length && <tr><td className="empty" colSpan={5}>단일 물질 (성분 미등록) — 순물질이면 위 "혼합물"을 아니오로 입력</td></tr>}</tbody></table>
      <div className="row" style={{ marginTop: 4 }}>{!readonly && <button className="btn sm" onClick={() => onChange([...list, { wt_pct: null }])}>+ 성분 추가</button>}
        <span className={`small ${sum > 100.5 ? '' : 'muted'}`} style={sum > 100.5 ? { color: 'var(--red)' } : undefined}>wt% 합계 {Math.round(sum * 100) / 100}{sum && Math.abs(sum - 100) > 0.5 ? ' — 100이 아니면 나머지 성분은 미등록으로 간주' : ''}</span></div>
      <p className="small muted">성분 질량 = 설비 저장·취급량(질량 단위) × wt%. 부피 단위로 입력된 설비나 wt%가 없는 성분은 합산이 "불완전"으로 표시되며, 기준 미만이어도 비대상으로 판정하지 않습니다.</p>
    </div>
  );
}
