import React, { useMemo, useState } from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Loading, Modal, navigate, Badge } from '../../ui/core';
import { Form } from '../../ui/form';
import { PermitCard } from './PermitCard';
import { PERMIT_EDIT_FIELDS, APPLICABILITY, PERMIT_STATUS, PERMIT_CATEGORIES } from '../../shared';

export default function PermitList({ focus }: { focus?: number }) {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const [archived, setArchived] = useState(false);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/permits${archived ? '?archived=1' : ''}`), [pid, archived]);
  const { data: assets } = useData(() => api.get(`/projects/${pid}/exe/assets`), [pid]);
  const { data: wps } = useData(() => api.get(`/projects/${pid}/wps`), [pid]);
  const [open, setOpen] = useState<number | null>(focus ?? null);
  const [q, setQ] = useState(''); const [fa, setFa] = useState(''); const [fs, setFs] = useState(''); const [fc, setFc] = useState(''); const [fw, setFw] = useState('');
  const [hideNon, setHideNon] = useState(false);
  const [add, setAdd] = useState(false);
  const [dup, setDup] = useState(false);
  const rows = useMemo(() => (data || []).filter((p: any) =>
    (!fa || p.applicability === fa) && (!fs || p.status === fs) && (!fc || p.category === fc) && (!fw || p.wps.some((w: any) => String(w.id) === fw)) &&
    (!hideNon || !['적용 비대상', '적용 제외', '면제'].includes(p.applicability)) &&
    (!q || [p.permit_uid, p.name, p.law_ref, p.unit_label, p.owner, ...p.assets.map((a: any) => a.tag_no)].some((v) => v && String(v).toLowerCase().includes(q.toLowerCase())))), [data, q, fa, fs, fc, fw, hideNon]);
  if (!data) return <Loading />;
  return (
    <div>
      <div className="page-head"><h1>인허가 Master List</h1><span className="sub">프로젝트에 적용되는 전체 인허가 목록 · 하나의 설비에 복수 인허가, 여러 설비에 하나의 인허가</span><div className="grow" />
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/permit-master.xlsx`)}>Excel</button>
        <a className="btn" href={`#/p/${pid}/report/permit-master`}>PDF/인쇄</a>
        <button className="btn" onClick={() => setDup(true)}>중복 인허가 확인</button>
        {canEdit && <button className="btn" onClick={() => setAdd(true)}>+ 수동 등록</button>}
        {canEdit && <button className="btn primary" onClick={async () => { const r = await api.post(`/projects/${pid}/exe/determine`); navigate(`/p/${pid}/exe/determination/${r.run_id}`); }}>판정 실행</button>}</div>
      <div className="row" style={{ marginBottom: 10 }}>
        <input className="search" placeholder="Permit ID, 명칭, 법령, 설비 Tag 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="inp" style={{ width: 150 }} value={fa} onChange={(e) => setFa(e.target.value)}><option value="">판정: 전체</option>{APPLICABILITY.map((s: string) => <option key={s}>{s}</option>)}</select>
        <select className="inp" style={{ width: 150 }} value={fs} onChange={(e) => setFs(e.target.value)}><option value="">진행: 전체</option>{PERMIT_STATUS.map((s: string) => <option key={s}>{s}</option>)}</select>
        <select className="inp" style={{ width: 130 }} value={fc} onChange={(e) => setFc(e.target.value)}><option value="">분야: 전체</option>{PERMIT_CATEGORIES.map((s: string) => <option key={s}>{s}</option>)}</select>
        <select className="inp" style={{ width: 200 }} value={fw} onChange={(e) => setFw(e.target.value)}><option value="">WP: 전체</option>{(wps || []).map((w: any) => <option key={w.id} value={w.id}>{w.wp_code} {w.name}</option>)}</select>
        <label className="small"><input type="checkbox" checked={hideNon} onChange={(e) => setHideNon(e.target.checked)} /> 비대상/제외/면제 숨기기</label>
        <label className="small"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> 보관(통합) 건</label>
        <span className="small muted">{rows.length}건</span>
      </div>
      {rows.map((p: any) => <PermitCard key={p.id} pid={pid} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onChanged={reload} canEdit={canEdit} assets={assets} wps={wps} />)}
      {!rows.length && <div className="muted">해당 인허가 없음</div>}
      {add && <ManualPermit pid={pid} assets={assets || []} wps={wps || []} onClose={() => setAdd(false)} onDone={() => { setAdd(false); reload(); }} />}
      {dup && <Duplicates pid={pid} onClose={() => setDup(false)} onDone={() => { setDup(false); reload(); }} />}
    </div>
  );
}

function ManualPermit({ pid, assets, wps, onClose, onDone }: any) {
  const run = useRun();
  const [v, setV] = useState<any>({ applicability: '추가 정보 필요', status: '미검토' });
  const [code, setCode] = useState('');
  const [a, setA] = useState<number[]>([]); const [w, setW] = useState<number[]>([]);
  const F = PERMIT_EDIT_FIELDS.filter((f: any) => !['actual_submit', 'actual_approval', 'unit_scope', 'internal_target_submit_override', 'supplement_days'].includes(f.name));
  return (
    <Modal title="인허가 수동 등록" onClose={onClose} size="wide" footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" onClick={async () => { const r = await run(() => api.post(`/projects/${pid}/permits`, { ...v, permit_code: code || null, asset_ids: a, wp_ids: w }), '등록됨'); if (r) onDone(); }}>등록</button></>}>
      <div className="banner info">판정 엔진이 도출하지 못한 인허가(DB 미구축 분야 등)를 수동으로 관리합니다. Permit DB 코드를 지정하면 해당 DB의 서류·검사·기한이 적용됩니다.</div>
      <div className="field" style={{ marginBottom: 8 }}><label>Permit DB 코드 (선택)</label><PermitCodeSelect value={code} onChange={setCode} /></div>
      <Form fields={F} value={v} onChange={setV} />
      <div className="grid g2" style={{ marginTop: 10 }}>
        <div><h3>관련 설비/배관</h3>{assets.map((x: any) => <label key={x.id} className="small" style={{ display: 'block' }}><input type="checkbox" checked={a.includes(x.id)} onChange={() => setA(a.includes(x.id) ? a.filter((y) => y !== x.id) : [...a, x.id])} /> {x.tag_no} {x.name}</label>)}</div>
        <div><h3>관련 Work Package</h3>{wps.map((x: any) => <label key={x.id} className="small" style={{ display: 'block' }}><input type="checkbox" checked={w.includes(x.id)} onChange={() => setW(w.includes(x.id) ? w.filter((y) => y !== x.id) : [...w, x.id])} /> {x.wp_code} {x.name}</label>)}</div>
      </div>
    </Modal>
  );
}

function PermitCodeSelect({ value, onChange }: any) {
  const { data } = useData(() => api.get('/master/lookup/PERMIT_MASTER'), []);
  return <select className="inp" value={value} onChange={(e) => onChange(e.target.value)}><option value="">(없음 — 완전 수동)</option>{(data || []).map((x: any) => <option key={x.key} value={x.key}>{x.key} {x.label}{x.data_class === 'TEST' ? ' [TEST]' : ''}</option>)}</select>;
}

function Duplicates({ pid, onClose, onDone }: any) {
  const run = useRun();
  const { data } = useData(() => api.get(`/projects/${pid}/permits/duplicates`), [pid]);
  const [target, setTarget] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<Record<string, number[]>>({});
  return (
    <Modal title="중복 인허가 후보 확인 및 통합" onClose={onClose} size="wide">
      <div className="banner info">동일 인허가 코드로 여러 건이 생성된 경우입니다. 법적 시설 범위·신청 단위를 검토한 후 통합하세요. 통합된 건은 삭제되지 않고 보관되며 이력이 남습니다.</div>
      {(data || []).map((g: any) => (
        <div className="panel" key={g.permit_code}><div className="ph"><h3>{g.permit_code}</h3>
          <button className="btn sm primary" disabled={!target[g.permit_code] || !(sel[g.permit_code] || []).length} onClick={async () => { const note = prompt('통합 사유 (법적 근거 등)') ?? ''; await run(() => api.post(`/projects/${pid}/permits/merge`, { target_id: target[g.permit_code], source_ids: sel[g.permit_code], note }), '통합 완료'); onDone(); }}>선택 건 통합</button></div>
          <table className="tbl"><thead><tr><th>대상(유지)</th><th>통합</th><th>Permit ID</th><th>명칭</th><th>신청 단위</th><th>판정</th><th>진행</th></tr></thead>
            <tbody>{g.permits.map((p: any) => (
              <tr key={p.id}><td><input type="radio" name={`t-${g.permit_code}`} checked={target[g.permit_code] === p.id} onChange={() => setTarget({ ...target, [g.permit_code]: p.id })} /></td>
                <td><input type="checkbox" disabled={target[g.permit_code] === p.id} checked={(sel[g.permit_code] || []).includes(p.id)} onChange={() => { const l = sel[g.permit_code] || []; setSel({ ...sel, [g.permit_code]: l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id] }); }} /></td>
                <td className="mono">{p.permit_uid}</td><td>{p.name}</td><td>{p.unit_label}</td><td><Badge s={p.applicability} /></td><td><Badge s={p.status} /></td></tr>))}</tbody></table></div>
      ))}
      {data && !data.length && <p className="muted">중복 후보 없음</p>}
    </Modal>
  );
}
