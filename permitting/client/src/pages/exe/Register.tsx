import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Badge, TestBadge } from '../../ui/core';
import { Form } from '../../ui/form';
import { FLUID_FIELDS, ASSET_FIELDS } from '../../shared';
import { POSITIVE } from './util';

const STEPS = ['유체 선택', '유체 운전조건', '설비/배관 선택', '상세정보', '설치환경', '공사 범위 · 기존 허가', '공사 착공일', '적용조건 판정', '절차 · 서류 도출', '일정 생성'];

export default function Register() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const run = useRun();
  const { data: fluids, reload: rf } = useData(() => api.get(`/projects/${pid}/exe/fluids`), [pid]);
  const { data: wps, reload: rw } = useData(() => api.get(`/projects/${pid}/wps`), [pid]);
  const [step, setStep] = useState(0);
  const [fluidMode, setFluidMode] = useState<'existing' | 'new'>('new');
  const [fluidId, setFluidId] = useState<number | null>(null);
  const [fluid, setFluid] = useState<any>({ pressure_unit: 'MPa' });
  const [asset, setAsset] = useState<any>({ asset_kind: 'EQUIPMENT', pressure_unit: 'MPa', change_type: '신규', inside_site: 1 });
  const [wpMode, setWpMode] = useState<'existing' | 'new'>('new');
  const [wpId, setWpId] = useState<number | null>(null);
  const [wp, setWp] = useState<any>({});
  const [saved, setSaved] = useState<any>(null);
  const [runData, setRunData] = useState<any>(null);
  const [applied, setApplied] = useState<any[] | null>(null);
  const g = (groups: string[]) => ASSET_FIELDS.filter((f: any) => groups.includes(f.group));
  const opFields = FLUID_FIELDS.filter((f: any) => ['pressure_unit', 'op_pressure', 'design_pressure', 'op_temp', 'design_temp'].includes(f.name));
  const idFields = FLUID_FIELDS.filter((f: any) => !opFields.includes(f));

  const saveAll = async () => {
    let fid = fluidId;
    if (fluidMode === 'new') { const f = await run(() => api.post(`/projects/${pid}/exe/fluids`, fluid)); if (!f) return; fid = f.id; setFluidId(f.id); setFluidMode('existing'); rf(); }
    else if (fid) { await run(() => api.put(`/projects/${pid}/exe/fluids/${fid}`, { ...fluid })); }
    let w = wpId;
    if (wpMode === 'new') { const nw = await run(() => api.post(`/projects/${pid}/wps`, wp)); if (!nw) return; w = nw.id; setWpId(nw.id); setWpMode('existing'); rw(); }
    const a = saved?.id ? await run(() => api.put(`/projects/${pid}/exe/assets/${saved.id}`, { ...asset, fluid_id: fid })) : await run(() => api.post(`/projects/${pid}/exe/assets`, { ...asset, fluid_id: fid, wp_ids: w ? [w] : [] }));
    if (!a) return;
    if (saved?.id && w) { const cur = (await api.get(`/projects/${pid}/wps`)).find((x: any) => x.id === w); await api.put(`/projects/${pid}/wps/${w}/assets`, { asset_ids: [...new Set([...(cur?.assets || []).map((x: any) => x.id), a.id])] }); }
    setSaved(a);
    setStep(7);
  };
  const determine = async () => {
    const r = await run(() => api.post(`/projects/${pid}/exe/determine`));
    if (!r) return;
    setRunData(await api.get(`/projects/${pid}/exe/runs/${r.run_id}`));
    setStep(8);
  };
  const mine = (runData?.candidates || []).filter((c: any) => c.asset_ids.includes(saved?.id) || c.unit_key === 'SITE' || c.unit_key.startsWith('COV:'));
  const apply = async () => {
    const ids = mine.filter((c: any) => [...POSITIVE, '면제', '적용 제외'].includes(c.status)).map((c: any) => c.id);
    if (!ids.length) { setApplied([]); setStep(9); return; }
    const r = await run(() => api.post(`/projects/${pid}/exe/runs/${runData.run.id}/apply`, { candidate_ids: ids }), '인허가 절차 · 제출서류 · 검사 도출 완료');
    if (!r) return;
    const permits = await api.get(`/projects/${pid}/permits`);
    setApplied(permits.filter((p: any) => p.assets.some((x: any) => x.id === saved.id) || [...r.created, ...r.updated].includes(p.id)));
    setStep(9);
  };

  if (!canEdit) return <div className="banner warn">조회 권한으로는 신규 등록할 수 없습니다.</div>;
  return (
    <div>
      <div className="page-head"><h1>신규 인허가 대상 등록</h1><span className="sub">방식 B — 설계 모듈 없이 실행 모듈 독립 사용 (공통 Fluid/Equipment/Law DB 사용)</span><div className="grow" />
        <a className="btn" href={`#/p/${pid}/exe/fluids`}>실행 유체 목록</a><a className="btn" href={`#/p/${pid}/exe/equipment`}>실행 설비 목록</a><a className="btn" href={`#/p/${pid}/exe/lines`}>실행 배관 목록</a></div>
      <div className="row" style={{ marginBottom: 12, gap: 4 }}>{STEPS.map((s, i) => <span key={s} className={`badge ${i === step ? 'blue' : i < step ? 'green' : 'gray'} plain`} style={{ cursor: i < 7 || (i <= step) ? 'pointer' : 'default' }} onClick={() => { if (i < 7 && step < 7) setStep(i); }}>{i + 1}. {s}</span>)}</div>
      <div className="panel"><div className="ph"><h3>{step + 1}. {STEPS[step]}</h3></div><div className="pb">
        {step === 0 && <>
          <div className="row" style={{ marginBottom: 8 }}><label><input type="radio" checked={fluidMode === 'existing'} onChange={() => setFluidMode('existing')} /> 등록된 실행 유체 선택</label><label><input type="radio" checked={fluidMode === 'new'} onChange={() => setFluidMode('new')} /> 새 유체 (Fluid DB 선택)</label></div>
          {fluidMode === 'existing' ? <select className="inp" style={{ width: 360 }} value={fluidId || ''} onChange={(e) => { const id = Number(e.target.value); setFluidId(id); setFluid((fluids || []).find((f: any) => f.id === id) || {}); }}><option value="">선택…</option>{(fluids || []).map((f: any) => <option key={f.id} value={f.id}>{f.fluid_uid} {f.fluid_code} {f.name}</option>)}</select>
            : <Form fields={idFields} value={fluid} onChange={setFluid} />}
        </>}
        {step === 1 && <Form fields={opFields} value={fluid} onChange={setFluid} />}
        {step === 2 && <>
          <div className="row" style={{ marginBottom: 8 }}><label><input type="radio" checked={asset.asset_kind === 'EQUIPMENT'} onChange={() => setAsset({ ...asset, asset_kind: 'EQUIPMENT', type_code: null })} /> 설비 (Equipment)</label><label><input type="radio" checked={asset.asset_kind === 'LINE'} onChange={() => setAsset({ ...asset, asset_kind: 'LINE', type_code: null })} /> 배관 (Line)</label></div>
          <Form fields={ASSET_FIELDS.filter((f: any) => ['tag_no', 'name', 'type_code'].includes(f.name))} value={asset} onChange={setAsset} kind={asset.asset_kind} />
        </>}
        {step === 3 && <Form fields={g(['용량/수량', '운전조건', '배관'])} value={asset} onChange={setAsset} kind={asset.asset_kind} />}
        {step === 4 && <Form fields={g(['설치환경'])} value={asset} onChange={setAsset} kind={asset.asset_kind} />}
        {step === 5 && <Form fields={g(['법적 분류', '공사 범위'])} value={asset} onChange={setAsset} kind={asset.asset_kind} />}
        {step === 6 && <>
          <div className="banner info">프로젝트 착공일({project.construction_start_date || '미입력'})이 아닌 <b>이 인허가 대상 공사의 착공일</b>을 입력합니다.</div>
          <div className="row" style={{ marginBottom: 8 }}><label><input type="radio" checked={wpMode === 'existing'} onChange={() => setWpMode('existing')} /> 기존 Work Package에 포함</label><label><input type="radio" checked={wpMode === 'new'} onChange={() => setWpMode('new')} /> 새 Work Package</label></div>
          {wpMode === 'existing' ? <select className="inp" style={{ width: 360 }} value={wpId || ''} onChange={(e) => setWpId(Number(e.target.value))}><option value="">선택…</option>{(wps || []).map((w: any) => <option key={w.id} value={w.id}>{w.wp_code} {w.name} (착공 {w.start_date || '미입력'})</option>)}</select>
            : <div className="form"><div className="field"><label>공사명 *</label><input className="inp" value={wp.name || ''} onChange={(e) => setWp({ ...wp, name: e.target.value })} /></div><div className="field"><label>인허가 대상 공사 착공일</label><input className="inp" type="date" value={wp.start_date || ''} onChange={(e) => setWp({ ...wp, start_date: e.target.value })} /></div><div className="field"><label>공사 완료예정일</label><input className="inp" type="date" value={wp.completion_date || ''} onChange={(e) => setWp({ ...wp, completion_date: e.target.value })} /></div><div className="field"><label>사용개시예정일</label><input className="inp" type="date" value={wp.use_start_date || ''} onChange={(e) => setWp({ ...wp, use_start_date: e.target.value })} /></div></div>}
          <p className="small muted">기타 공정일(제작·설치·매설·시험 등)은 Work Package 관리에서 입력하며, 필요한 공정일은 인허가 종류에 따라 표시됩니다.</p>
        </>}
        {step === 7 && <>
          <div className="banner info">저장됨: {saved?.tag_no}. 실행 데이터 전체(사업장 단위 합산 포함)를 대상으로 인허가 적용조건을 판정합니다.</div>
          <button className="btn primary" onClick={determine}>인허가 적용조건 판정 실행</button>
        </>}
        {step === 8 && runData && <>
          {runData.run.warnings.length > 0 && <div className="banner warn"><ul>{runData.run.warnings.map((w: string) => <li key={w}>{w}</li>)}</ul></div>}
          <table className="tbl"><thead><tr><th>인허가</th><th>신청 단위</th><th>판정</th><th>사유 / 필요 정보</th></tr></thead>
            <tbody>{mine.filter((c: any) => c.status !== '적용 비대상').map((c: any) => <tr key={c.id}><td>{c.permit_name} <TestBadge dc={c.data_class} /></td><td>{c.unit_label}</td><td><Badge s={c.status} /></td><td className="small">{c.reasons.join(' / ')}{c.missing.length ? <div style={{ color: 'var(--orange)' }}>필요 정보: {c.missing.join(', ')}</div> : null}</td></tr>)}
              {!mine.filter((c: any) => c.status !== '적용 비대상').length && <tr><td className="empty" colSpan={4}>해당 설비 관련 후보 없음</td></tr>}</tbody></table>
          <div className="row" style={{ marginTop: 8 }}><button className="btn primary" onClick={apply}>인허가 절차 · 제출서류 자동 도출 (반영)</button><a className="btn" href={`#/p/${pid}/exe/determination/${runData.run.id}`}>전체 판정 결과 보기</a></div>
        </>}
        {step === 9 && applied && <>
          <table className="tbl"><thead><tr><th>Permit ID</th><th>인허가</th><th>판정</th><th>기준 공정</th><th>법정 제출기한</th><th>승인 필요일</th><th>내부 목표 제출</th><th>산정</th><th>서류</th></tr></thead>
            <tbody>{applied.map((p) => <tr key={p.id}><td className="mono">{p.permit_uid}</td><td><a href={`#/p/${pid}/exe/permits/${p.id}`}>{p.name}</a></td><td><Badge s={p.applicability} /></td><td className="small">{p.milestone_label} {p.milestone_date}</td><td>{p.legal_deadline}</td><td>{p.approval_required_date}</td><td>{p.internal_target_submit}</td><td><Badge s={p.schedule_status} /></td><td>{p.docs.total}건</td></tr>)}
              {!applied.length && <tr><td className="empty" colSpan={9}>반영된 인허가 없음</td></tr>}</tbody></table>
          <div className="row" style={{ marginTop: 8 }}><a className="btn primary" href={`#/p/${pid}/exe/dashboard`}>실행 Dashboard</a><button className="btn" onClick={() => { setStep(0); setSaved(null); setRunData(null); setApplied(null); setAsset({ asset_kind: 'EQUIPMENT', pressure_unit: 'MPa', change_type: '신규', inside_site: 1 }); }}>다른 설비 등록</button></div>
        </>}
      </div>
        {step < 7 && <div className="row" style={{ padding: '0 12px 12px', justifyContent: 'flex-end' }}>
          {step > 0 && <button className="btn" onClick={() => setStep(step - 1)}>이전</button>}
          {step < 6 ? <button className="btn primary" disabled={(step === 0 && fluidMode === 'existing' && !fluidId) || (step === 2 && !asset.tag_no)} onClick={() => setStep(step + 1)}>다음</button>
            : <button className="btn primary" disabled={(wpMode === 'new' && !wp.name) || (wpMode === 'existing' && !wpId)} onClick={saveAll}>저장 후 판정 단계로</button>}
        </div>}
      </div>
    </div>
  );
}
