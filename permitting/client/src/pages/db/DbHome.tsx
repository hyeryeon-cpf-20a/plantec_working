import React from 'react';
import { api } from '../../api';
import { useUser } from '../../App';
import { useData, useRun, Loading, clearLookupCache, navigate, fmtDT } from '../../ui/core';

export default function DbHome() {
  const user = useUser();
  const admin = ['ADMIN', 'DB_ADMIN'].includes(user.role);
  const { data, reload } = useData(() => api.get('/master/meta'), []);
  const { data: recent } = useData(() => api.get('/master/history/recent'), []);
  const run = useRun();
  if (!data) return <Loading />;
  const groups = [...new Set(data.tables.map((t: any) => t.group))] as string[];
  return (
    <div>
      <div className="page-head"><h1>Master Database</h1><span className="sub">공통 법령 DB — 설계·실행 모듈 공용 · 프로젝트 업무 데이터와 분리</span></div>
      {Object.keys(data.unverified || {}).length > 0 && <div className="banner warn">검증 완료되지 않은 REAL 데이터 {Object.values(data.unverified).reduce((a: number, b: any) => a + b, 0)}건은 운영 판정에 사용되지 않습니다 ({Object.entries(data.unverified).map(([t, n]: any) => `${t} ${n}`).join(', ')}). 검증 후 verification_status 를 "검증 완료"로 변경하세요.</div>}
      <div className="banner info">실제 법령 DB는 별도 조사·검증 후 Excel/CSV로 등록합니다. 프로그램은 법령을 임의 생성하거나 외부 검색 결과를 판정값으로 사용하지 않습니다.</div>
      {groups.map((g) => (
        <div className="panel" key={g}><div className="ph"><h3>{g}</h3></div>
          <table className="tbl"><thead><tr><th>DB 명칭</th><th>테이블</th><th>설명</th><th className="right">전체</th><th className="right">REAL</th><th className="right">TEST</th><th className="right">검증 완료</th><th className="right">판정 제외(미검증)</th></tr></thead>
            <tbody>{data.tables.filter((t: any) => t.group === g).map((t: any) => { const c = data.counts[t.name]; return (
              <tr key={t.name} className="clickable" onClick={() => navigate(`/db/${t.name}`)}><td><b>{t.label}</b></td><td className="mono small">{t.name}</td><td className="small">{t.desc}</td><td className="num">{c.total}</td><td className="num">{c.REAL}</td><td className="num" style={{ color: c.TEST ? 'var(--test)' : undefined }}>{c.TEST}</td><td className="num">{c.verified}</td><td className="num" style={{ color: data.unverified?.[t.name] ? 'var(--orange)' : undefined }}>{data.unverified?.[t.name] || ''}</td></tr>); })}</tbody></table></div>
      ))}
      {admin && <div className="panel"><div className="ph"><h3>테스트 데이터 (기능 시연용 · 실제 법령 아님)</h3></div><div className="pb">
        <p className="small">TEST 데이터는 모든 키가 <span className="mono">TEST-</span>로 시작하고 명칭에 [TEST]가 표시되며 data_class=TEST로 실제 데이터와 완전히 분리됩니다. 프로젝트 설정에서 "테스트 법령 데이터 사용"을 켠 프로젝트에서만 판정에 사용됩니다.</p>
        <div className="row">
          <button className="btn" onClick={async () => { await run(() => api.post('/master/test-data', { action: 'load' }), 'TEST 데이터 등록'); clearLookupCache(); reload(); }}>TEST 법령 데이터 등록</button>
          <button className="btn" onClick={async () => { const r = await run(() => api.post('/master/test-data', { action: 'sample-project' }), '샘플 프로젝트 생성'); if (r) navigate(`/p/${encodeURIComponent(r.project_id)}/exe/dashboard`); }}>TEST 샘플 프로젝트 생성</button>
          <button className="btn danger" onClick={async () => { if (!confirm('모든 TEST 데이터를 비활성화할까요?')) return; await run(() => api.post('/master/test-data', { action: 'deactivate' }), 'TEST 데이터 비활성화'); clearLookupCache(); reload(); }}>TEST 데이터 비활성화</button>
        </div></div></div>}
      <div className="panel"><div className="ph"><h3>최근 Master DB 변경</h3></div>
        <table className="tbl"><thead><tr><th>일시</th><th>DB</th><th>키</th><th>rev</th><th>구분</th><th>사용자</th><th>Import</th></tr></thead>
          <tbody>{(recent || []).slice(0, 50).map((h: any) => <tr key={h.id}><td className="small">{fmtDT(h.at)}</td><td className="mono small">{h.table_name}</td><td>{h.record_key}</td><td>{h.rev}</td><td>{h.action}</td><td>{h.user_name}</td><td>{h.import_id ? `#${h.import_id}` : ''}</td></tr>)}</tbody></table></div>
    </div>
  );
}
