import React from 'react';
import { useProject } from '../../App';
import { fmtDate } from '../../ui/core';

export default function ProjectHome() {
  const { project: p } = useProject();
  const pid = encodeURIComponent(p.id);
  return (
    <div>
      <div className="page-head"><h1>{p.name}</h1><span className="tag mono">{p.id}</span><span className="sub">{p.client} · {p.site_location}</span></div>
      <div className="modsel">
        <a className="eng" href={`#/p/${pid}/eng/dashboard`}>
          <b>Engineering — 설계</b>
          법적 설계 요구조건 및 기준값 도출 (안전거리, 이격거리, 방폭, 매설배관, 재질·구조, 안전장치, Design Requirement Sheet)
          <div className="small muted" style={{ marginTop: 8 }}>설비/배관 {p.stats.eng_assets} · 도출 요구조건 {p.stats.eng_requirements}</div>
        </a>
        <a className="exe" href={`#/p/${pid}/exe/dashboard`}>
          <b>Execution — 실행</b>
          인허가 일정, 제출서류, 검사 및 감리, 보완요청, 허가증 및 진행 현황 관리
          <div className="small muted" style={{ marginTop: 8 }}>인허가 {p.stats.permits}건 (완료 {p.stats.permits_done}) · Work Package {p.stats.wps}</div>
        </a>
      </div>
      <div className="panel" style={{ marginTop: 14 }}>
        <div className="ph"><h3>프로젝트 정보</h3><a className="btn sm" href={`#/p/${pid}/settings`}>설정</a></div>
        <div className="pb kv">
          <span className="k">Project No.</span><span>{p.project_no || '-'}</span>
          <span className="k">사업 종류 / 구분</span><span>{p.business_type || '-'} / {p.project_kind || '-'}</span>
          <span className="k">산업단지</span><span>{p.industrial_complex == null ? '-' : p.industrial_complex ? '예' : '아니오'}</span>
          <span className="k">계약 / 시작 / 준공예정</span><span>{fmtDate(p.contract_date) || '-'} / {fmtDate(p.start_date) || '-'} / {fmtDate(p.completion_date) || '-'}</span>
          <span className="k">프로젝트 착공일</span><span>{fmtDate(p.construction_start_date) || '-'} <span className="muted small">(인허가 일정 기준일 아님 — Work Package별 착공일 사용)</span></span>
          <span className="k">담당자</span><span>{p.manager || '-'}</span>
        </div>
      </div>
    </div>
  );
}
