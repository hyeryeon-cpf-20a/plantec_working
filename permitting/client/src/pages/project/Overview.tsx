import React from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, fmtDT, fmtDate } from '../../ui/core';
import { DataTable } from '../../ui/table';

export default function Overview() {
  const { project: p } = useProject();
  const pid = encodeURIComponent(p.id);
  const { data: hist } = useData(() => api.get(`/projects/${pid}/history`), [pid]);
  const { data: dash } = useData(() => api.get(`/projects/${pid}/exe/dashboard`), [pid]);
  const { data: eng } = useData(() => api.get(`/projects/${pid}/eng/dashboard`), [pid]);
  return (
    <div>
      <div className="page-head"><h1>프로젝트 개요</h1><span className="tag mono">{p.id}</span><span className="sub">{p.name}</span></div>
      <div className="grid g2">
        <div className="panel"><div className="ph"><h3>기본 정보</h3><a className="btn sm" href={`#/p/${pid}/settings`}>수정</a></div>
          <div className="pb kv">
            {[['Project ID', p.id], ['Project Name', p.name], ['Project No.', p.project_no], ['Client', p.client], ['사업 종류', p.business_type], ['사업장 소재지', p.site_location], ['산업단지', p.industrial_complex == null ? '' : p.industrial_complex ? '예' : '아니오'], ['신규/증설/개조/이설/철거', p.project_kind], ['사업장 업종', p.site_industry], ['계약일', fmtDate(p.contract_date)], ['시작일', fmtDate(p.start_date)], ['프로젝트 착공일', fmtDate(p.construction_start_date)], ['준공예정일', fmtDate(p.completion_date)], ['담당자', p.manager], ['법령 기준일', fmtDate(p.law_basis_date) || '(전체 시행 데이터)'], ['테스트 데이터', p.use_test_data ? '사용 (결과에 TEST 표시)' : '미사용'], ['비고', p.remarks]].map(([k, v]) => <React.Fragment key={k as string}><span className="k">{k}</span><span className="pre">{v || '-'}</span></React.Fragment>)}
          </div>
        </div>
        <div>
          <div className="panel"><div className="ph"><h3>설계 현황</h3><a className="btn sm" href={`#/p/${pid}/eng/dashboard`}>이동</a></div>
            <div className="pb kv">{eng && <><span className="k">유체 / 설비 / 배관</span><span>{eng.fluids} / {eng.equipment} / {eng.lines}</span><span className="k">요구조건 최종 도출</span><span>{fmtDT(eng.last_derived) || '미실행'}</span></>}</div></div>
          <div className="panel"><div className="ph"><h3>실행 인허가 현황</h3><a className="btn sm" href={`#/p/${pid}/exe/dashboard`}>이동</a></div>
            <div className="pb kv">{dash && <><span className="k">인허가 대상</span><span>{dash.total}건 (미확정 {dash.undecided})</span><span className="k">승인 완료</span><span>{dash.approved}건</span><span className="k">기한 임박 / 초과</span><span>{dash.imminent} / {dash.overdue}</span><span className="k">보완요청</span><span>{dash.supplement}</span><span className="k">재검토 필요</span><span>{dash.needs_review}</span></>}</div></div>
        </div>
      </div>
      <div className="panel"><div className="ph"><h3>변경 이력</h3></div>
        <DataTable rows={hist || []} maxHeight={420} cols={[{ key: 'at', label: '일시', render: (h) => fmtDT(h.at) }, { key: 'entity', label: '대상', filter: true }, { key: 'entity_id', label: 'ID' }, { key: 'action', label: '구분', filter: true }, { key: 'field', label: '항목' }, { key: 'before', label: '변경 전' }, { key: 'after', label: '변경 후' }, { key: 'note', label: '비고' }, { key: 'user_name', label: '사용자' }]} />
      </div>
    </div>
  );
}
