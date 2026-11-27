import React, { useMemo, useState } from 'react';
import { api, download } from '../../api';
import { useProject } from '../../App';
import { useData, Badge, TestBadge, fmtDT } from '../../ui/core';
import { valueText, measureText, notesOf } from './Requirements';

export default function DRS() {
  const { project } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data: reqs } = useData(() => api.get(`/projects/${pid}/eng/requirements`), [pid]);
  const { data: assets } = useData(() => api.get(`/projects/${pid}/eng/assets`), [pid]);
  const [sel, setSel] = useState<string>('ALL');
  const groups = useMemo(() => {
    const m = new Map<number, any[]>();
    for (const r of reqs || []) { if (!m.has(r.asset_id)) m.set(r.asset_id, []); m.get(r.asset_id)!.push(r); }
    return m;
  }, [reqs]);
  const list = (assets || []).filter((a: any) => sel === 'ALL' || String(a.id) === sel);
  const hasTest = (reqs || []).some((r: any) => r.data_class === 'TEST');
  return (
    <div>
      <div className="page-head no-print"><h1>Design Requirement Sheet</h1><span className="sub">설비/배관별 법적 설계 요구조건 시트</span><div className="grow" />
        <select className="inp" style={{ width: 240 }} value={sel} onChange={(e) => setSel(e.target.value)}><option value="ALL">전체 설비/배관</option>{(assets || []).map((a: any) => <option key={a.id} value={a.id}>{a.tag_no} {a.name || ''}</option>)}</select>
        <button className="btn" onClick={() => download(`/projects/${pid}/reports/design-requirements.xlsx`)}>Excel</button>
        <button className="btn primary" onClick={() => window.print()}>PDF / 인쇄</button></div>
      {hasTest && <div className="banner test">⚠ 테스트(TEST) 설계기준 데이터 기반 결과 포함 — 실제 설계에 사용 금지</div>}
      {list.map((a: any) => {
        const rows = groups.get(a.id) || [];
        return (
          <div className="panel" key={a.id} style={{ breakInside: 'avoid' }}>
            <div className="ph"><h3>{a.tag_no} — {a.name || ''}</h3><span className="small muted">{project.id} · {project.name} · 출력 {fmtDT(new Date().toISOString())}</span></div>
            <div className="pb">
              <div className="kv" style={{ gridTemplateColumns: '110px 1fr 110px 1fr 110px 1fr', marginBottom: 8 }}>
                <span className="k">구분</span><span>{a.asset_kind === 'LINE' ? '배관' : '설비'} · {a.type_code || '-'}</span>
                <span className="k">유체</span><span>{a.fluid_uid} {a.fluid_code}</span>
                <span className="k">설계압력/온도</span><span>{a.design_pressure ?? '(유체)'} {a.pressure_unit} / {a.design_temp ?? '-'} °C</span>
                <span className="k">용량/저장량</span><span>{a.capacity ?? '-'} {a.capacity_unit || ''} / {a.storage_qty ?? '-'} {a.storage_unit || ''}</span>
                <span className="k">설치</span><span>{a.install_env || '-'} · {a.pipe_install || ''} · 사업소 {a.inside_site == null ? '?' : a.inside_site ? '내' : '외'}</span>
                <span className="k">법적 시설</span><span>{a.legal_facility || '-'} / {a.facility_group || '-'}</span>
              </div>
              <table className="tbl"><thead><tr><th>분류</th><th>요구조건</th><th>판정</th><th>기준값</th><th>측정 기준</th><th>적합성</th><th>내용</th><th>법적 근거</th><th>필요 정보 · 비고</th><th>확인</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}><td>{r.category}</td><td>{r.title} <TestBadge dc={r.data_class} /></td><td><Badge s={r.result} /></td><td className="nowrap">{valueText(r)}</td><td className="small">{measureText(r)}</td><td>{r.compliance ? <Badge s={r.compliance} /> : ''}</td><td className="small">{r.requirement_text}</td><td className="small">{r.law_ref}</td><td className="small">{[...JSON.parse(r.missing || '[]'), ...notesOf(r)].join(' / ')}</td><td>{r.confirmed ? '✓' : ''}</td></tr>))}
                  {!rows.length && <tr><td className="empty" colSpan={10}>도출된 요구조건 없음 (도출 미실행 또는 Design Requirement DB 미구축 — "요구조건 없음"을 의미하지 않음)</td></tr>}</tbody></table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
