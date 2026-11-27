import React from 'react';
import { api } from '../../api';
import { useData, Loading, Badge } from '../../ui/core';
import MasterTable from './MasterTable';
import { PERMIT_CATEGORIES, COVERAGE_DONE } from '../../shared';

export default function Coverage() {
  const { data } = useData(() => api.get('/master/LAW_COVERAGE'), []);
  const { data: meta } = useData(() => api.get('/master/meta'), []);
  if (!data || !meta) return <Loading />;
  return (
    <div>
      <div className="page-head"><h1>법령 조사 및 검증 현황</h1><span className="sub">LAW_COVERAGE · SOURCE_HISTORY — 조사 범위 및 누락 관리</span></div>
      <div className="banner info">구축 완료/검증 완료가 아닌 분야는 판정 시 "법령 DB 미구축"으로 표시되어, DB 미구축을 "인허가 없음"으로 오인하지 않도록 합니다. 등록되지 않은 분야도 "조사 범위 미등록"으로 경고합니다.</div>
      <div className="panel"><div className="ph"><h3>분야별 현황</h3></div>
        <table className="tbl"><thead><tr><th>분야</th><th>조사 항목</th><th>상태</th></tr></thead>
          <tbody>{PERMIT_CATEGORIES.map((c: string) => { const rows = data.filter((r: any) => r.category === c); return (
            <tr key={c}><td><b>{c}</b></td><td className="small">{rows.map((r: any) => r.topic).join(', ') || <span className="muted">조사 범위 미등록</span>}</td>
              <td>{rows.length ? rows.map((r: any) => <span key={r.coverage_id} style={{ marginRight: 4 }}><Badge s={r.coverage_status} tone={COVERAGE_DONE.includes(r.coverage_status) ? 'green' : 'red'} /></span>) : <Badge s="미등록" tone="red" />}</td></tr>); })}</tbody></table></div>
      <div className="grid g2">
        <div className="panel"><div className="ph"><h3>DB별 데이터 구분 / 검증</h3></div>
          <table className="tbl"><thead><tr><th>DB</th><th className="right">REAL</th><th className="right">TEST</th><th className="right">검증 완료</th><th className="right">미검증 REAL</th></tr></thead>
            <tbody>{meta.tables.map((t: any) => { const c = meta.counts[t.name]; return <tr key={t.name}><td>{t.label}</td><td className="num">{c.REAL}</td><td className="num">{c.TEST}</td><td className="num">{c.verified}</td><td className="num" style={{ color: c.REAL - c.verified > 0 ? 'var(--orange)' : undefined }}>{Math.max(0, c.REAL - c.verified)}</td></tr>; })}</tbody></table></div>
        <div />
      </div>
      <h2 style={{ margin: '10px 0' }}>LAW_COVERAGE</h2>
      <MasterTable table="LAW_COVERAGE" embedded />
      <h2 style={{ margin: '10px 0' }}>SOURCE_HISTORY (법적 근거 및 검증 이력)</h2>
      <MasterTable table="SOURCE_HISTORY" embedded />
    </div>
  );
}
