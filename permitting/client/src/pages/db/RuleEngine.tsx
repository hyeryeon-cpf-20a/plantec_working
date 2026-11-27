import React, { useState } from 'react';
import { api } from '../../api';
import { useData, useRun, Tabs } from '../../ui/core';
import MasterTable from './MasterTable';

const RULE_TABLES = [
  ['PERMIT_APPLICABILITY', '적용조건'], ['PERMIT_EXEMPTION', '제외 · 면제'], ['PERMIT_CHANGE_RULE', '변경허가 · 변경신고'], ['PERMIT_DEEMED_APPROVAL', '의제처리'],
  ['PERMIT_SEQUENCE', '선후행 관계'], ['PERMIT_PROCESSING_TIME', '법정 처리기간'], ['PERMIT_AUTHORITY', '기관'], ['FACILITY_MASTER', '법적 시설 분류'], ['HOLIDAY', '공휴일'], ['DESIGN_REQ_DB', '설계 요구조건'],
];

export default function RuleEngine() {
  const [tab, setTab] = useState('PERMIT_APPLICABILITY');
  const { data: meta } = useData(() => api.get('/master/meta'), []);
  const { data: projects } = useData(() => api.get('/projects'), []);
  const [expr, setExpr] = useState("fluid.toxic and agg.storage_kg >= 1000");
  const [pid, setPid] = useState('');
  const [aid, setAid] = useState('');
  const { data: assets } = useData(() => (pid ? api.get(`/projects/${encodeURIComponent(pid)}/exe/assets`) : Promise.resolve([])), [pid]);
  const [ctxText, setCtxText] = useState('{\n  "fluid": { "code": "TEST-NH3", "toxic": true },\n  "agg": { "storage_kg": 25000 }\n}');
  const [res, setRes] = useState<any>(null);
  const run = useRun();
  return (
    <div>
      <div className="page-head"><h1>Rule Engine</h1><span className="sub">인허가 적용조건 · 제외/면제 · 변경 · 의제 · 선후행 · 설계 요구조건 규칙 편집 및 조건식 시험</span></div>
      <div className="grid g2">
        <div className="panel"><div className="ph"><h3>조건식 시험기</h3></div><div className="pb">
          <div className="field"><label>조건식</label><textarea className="inp mono" rows={3} value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} /></div>
          <div className="row" style={{ marginTop: 6 }}>
            <select className="inp" style={{ width: 220 }} value={pid} onChange={(e) => { setPid(e.target.value); setAid(''); }}><option value="">직접 입력 컨텍스트(JSON)</option>{(projects || []).map((p: any) => <option key={p.id} value={p.id}>{p.id} {p.name}</option>)}</select>
            {pid && <select className="inp" style={{ width: 200 }} value={aid} onChange={(e) => setAid(e.target.value)}><option value="">실행 설비 선택…</option>{(assets || []).map((a: any) => <option key={a.id} value={a.id}>{a.tag_no}</option>)}</select>}
            <button className="btn primary" onClick={async () => { let context; if (!pid) { try { context = JSON.parse(ctxText); } catch { alert('JSON 형식 오류'); return; } } const r = await run(() => api.post('/master/rule-test', { expr, project_id: pid || undefined, asset_id: aid || undefined, context })); if (r) setRes(r); }}>평가</button>
          </div>
          {!pid && <div className="field" style={{ marginTop: 6 }}><label>컨텍스트 (JSON)</label><textarea className="inp mono" rows={6} value={ctxText} onChange={(e) => setCtxText(e.target.value)} /></div>}
          {res && (res.error ? <div className="banner danger" style={{ marginTop: 8 }}>구문 오류: {res.error}</div> : <div style={{ marginTop: 8 }}>
            <div className={`banner ${res.value === true ? 'info' : res.value === 'UNKNOWN' ? 'warn' : ''}`}>결과: <b>{String(res.value)}</b>{res.value === 'UNKNOWN' && ' → 판정 엔진에서 "추가 정보 필요"'}{res.missing?.length ? ` · 누락 변수: ${res.missing.join(', ')}` : ''}</div>
            <div className="trace">{JSON.stringify(res.context, null, 2)}</div></div>)}
        </div></div>
        <div className="panel"><div className="ph"><h3>조건식 문법 · 변수 사전</h3></div><div className="pb small">
          <p>연산자: <span className="mono">and or not == != &gt; &gt;= &lt; &lt;= in [..] contains + - * /</span> · 함수: <span className="mono">exists(x) coalesce(a,b) min max lower upper</span></p>
          <p>3치 논리: 변수가 없거나 비어 있으면 UNKNOWN → "추가 정보 필요" (비대상으로 처리하지 않음). <span className="mono">exists()</span>로 명시적 확인 가능.</p>
          <div style={{ maxHeight: 380, overflow: 'auto' }}><table className="tbl" style={{ tableLayout: 'fixed' }}><tbody>{(meta?.variables || []).map(([k, d]: any) => <tr key={k}><td className="mono" style={{ width: '46%', wordBreak: 'break-all' }}>{k}</td><td>{d}</td></tr>)}</tbody></table></div>
        </div></div>
      </div>
      <Tabs tabs={RULE_TABLES.map(([k, l]) => ({ key: k, label: l, count: meta?.counts?.[k]?.total }))} value={tab} onChange={setTab} />
      <MasterTable table={tab} embedded key={tab} />
    </div>
  );
}
