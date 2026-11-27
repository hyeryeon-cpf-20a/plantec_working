import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, fmtDT, Loading } from '../../ui/core';
import { DESIGN_REQ_CATEGORIES } from '../../shared';

export default function EngDashboard() {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const { data, reload } = useData(() => api.get(`/projects/${pid}/eng/dashboard`), [pid]);
  const run = useRun();
  const [warn, setWarn] = useState<string[]>([]);
  if (!data) return <Loading />;
  const cnt = (cat: string, res?: string) => data.by_category.filter((x: any) => x.category === cat && (!res || x.result === res)).reduce((a: number, x: any) => a + x.n, 0);
  return (
    <div>
      <div className="page-head"><h1>설계 Dashboard</h1><span className="sub">Engineering — 법적 설계 요구조건 및 기준값</span><div className="grow" />
        {canEdit && <button className="btn primary" onClick={async () => { const r = await run(() => api.post(`/projects/${pid}/eng/derive`), '도출 완료'); if (r) { setWarn(r.warnings); reload(); } }}>법적 요구조건 도출 실행</button>}</div>
      {warn.map((w) => <div key={w} className="banner danger">{w}</div>)}
      {data.test_rows > 0 && <div className="banner test">테스트(TEST) 설계기준 데이터로 도출된 결과 {data.test_rows}건 — 실제 설계 반영 금지</div>}
      {data.unassigned_fluid > 0 && <div className="banner warn">유체가 지정되지 않은 설비/배관 {data.unassigned_fluid}건 — 해당 요구조건은 "추가 정보 필요"로 처리됩니다.</div>}
      <div className="kpis">
        <a className="kpi clickable blue" href={`#/p/${pid}/eng/fluids`}><div className="v">{data.fluids}</div><div className="l">유체</div></a>
        <a className="kpi clickable blue" href={`#/p/${pid}/eng/equipment`}><div className="v">{data.equipment}</div><div className="l">설비</div></a>
        <a className="kpi clickable blue" href={`#/p/${pid}/eng/lines`}><div className="v">{data.lines}</div><div className="l">배관</div></a>
        <div className="kpi gray"><div className="v small" style={{ fontSize: 13 }}>{fmtDT(data.last_derived) || '미실행'}</div><div className="l">최종 도출</div></div>
      </div>
      <div className="panel"><div className="ph"><h3>분류별 도출 현황</h3></div>
        <table className="tbl"><thead><tr><th>분류</th><th className="right">적용</th><th className="right">추가 정보 필요</th><th>바로가기</th></tr></thead>
          <tbody>{DESIGN_REQ_CATEGORIES.map((c: string) => (
            <tr key={c}><td>{c}</td><td className="num">{cnt(c, '적용')}</td><td className="num" style={{ color: cnt(c, '추가 정보 필요') ? 'var(--orange)' : undefined }}>{cnt(c, '추가 정보 필요')}</td>
              <td><a href={`#/p/${pid}/eng/${['법정 안전거리', '설비 이격거리'].includes(c) ? 'distance' : ['방폭', '방폭기기 선정'].includes(c) ? 'hazloc' : ['매설깊이', '매설물 이격거리'].includes(c) ? 'buried' : 'other'}`}>보기</a></td></tr>))}</tbody></table>
      </div>
      <div className="panel"><div className="ph"><h3>설계 → 실행 연계</h3></div><div className="pb small">
        설계 모듈의 유체·설비·배관은 실행 모듈의 <a href={`#/p/${pid}/exe/import`}>설계 데이터 불러오기</a>로 가져갈 수 있습니다. 설계 데이터가 변경되면 실행 모듈에 변경 내용이 표시되며, 담당자 확인 후 반영됩니다. 설계 단계 적용 법령은 참고용이며 인허가 적용 여부는 실행 모듈 판정 엔진에서 별도로 재검토합니다.
      </div></div>
    </div>
  );
}
