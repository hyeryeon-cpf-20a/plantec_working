import React, { useState } from 'react';
import { api } from '../../api';
import { useProject } from '../../App';
import { useData, useRun, Badge, TestBadge, Modal, fmtDT } from '../../ui/core';
import { DataTable } from '../../ui/table';
import { DESIGN_MENU_CATEGORIES } from '../../shared';

const TITLES: Record<string, [string, string]> = {
  all: ['법적 설계 요구조건', '전체 분류'],
  distance: ['안전거리 및 이격거리', '법정 최소 안전거리 · 설비 및 배관 간 최소 이격거리'],
  hazloc: ['방폭', '방폭 적용 여부 · 위험장소 산정기준 · 방폭기기 선정조건'],
  buried: ['매설배관', '지하 매설배관 최소 매설깊이 · 타 지하매설물과의 최소 이격거리'],
  other: ['기타 설계기준', '배관·설비 설치기준 · 재질 및 구조 · 안전장치 · 환기 및 방출설비 · 소방 및 전기안전 · 시험 및 검사 기준'],
};

export function measureText(r: any) {
  const d = typeof r.detail === 'string' ? JSON.parse(r.detail || '{}') : r.detail || {};
  const parts = [d.base_facility && d.target_facility ? `${d.base_facility} ↔ ${d.target_facility}` : d.base_facility || d.target_facility, d.measure_from && d.measure_to ? `${d.measure_from} → ${d.measure_to}` : null, d.measure_method].filter(Boolean);
  return parts.join(' · ');
}
export function notesOf(r: any): string[] {
  const d = typeof r.detail === 'string' ? JSON.parse(r.detail || '{}') : r.detail || {};
  return d.notes || [];
}

export function valueText(r: any) {
  if (r.result === '전문 검토 필요') return <span className="small" style={{ color: 'var(--orange)' }}>전문 계산 필요 (값 미출력)</span>;
  if (r.result === '적용 제외') return <span className="muted small">예외 — 미적용</span>;
  if (r.value == null) return r.value_type === 'TEXT' ? '' : <span className="muted small">산정 불가</span>;
  return `${r.value_type === 'MIN' ? '≥ ' : r.value_type === 'MAX' ? '≤ ' : ''}${Math.round(r.value * 1000) / 1000} ${r.value_unit || ''}`;
}

export default function Requirements({ menu }: { menu: string }) {
  const { project, canEdit } = useProject();
  const pid = encodeURIComponent(project.id);
  const cats = menu === 'all' ? null : DESIGN_MENU_CATEGORIES[menu];
  const { data, reload } = useData(() => api.get(`/projects/${pid}/eng/requirements${cats ? `?categories=${encodeURIComponent(cats.join(','))}` : ''}`), [pid, menu]);
  const run = useRun();
  const [warn, setWarn] = useState<string[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const [t, sub] = TITLES[menu];
  return (
    <div>
      <div className="page-head"><h1>{t}</h1><span className="sub">{sub}</span><div className="grow" />
        {canEdit && <button className="btn primary" onClick={async () => { const r = await run(() => api.post(`/projects/${pid}/eng/derive`), '요구조건 도출 완료'); if (r) { setWarn(r.warnings); reload(); } }}>법적 요구조건 도출 실행</button>}
        <a className="btn" href={`#/p/${pid}/eng/drs`}>Design Requirement Sheet</a></div>
      {warn.map((w) => <div key={w} className="banner danger">{w}</div>)}
      <div className="banner info">요구조건은 Design Requirement DB의 규칙(조건식)으로 도출합니다. 입력값이 부족한 항목은 "추가 정보 필요"로 표시되며, 비적용을 의미하지 않습니다. 확인되지 않은 기준은 DB에 등록하지 마십시오.</div>
      <div className="panel">
        <DataTable rows={data || []} onRow={(r) => setEdit(r)} cols={[
          { key: 'tag_no', label: 'Tag/Line No.' }, { key: 'asset_name', label: '명칭' },
          { key: 'category', label: '분류', filter: true }, { key: 'title', label: '요구조건' },
          { key: 'result', label: '판정', filter: true, render: (r) => <Badge s={r.result} /> },
          { key: 'value', label: '기준값', render: valueText },
          { key: 'measure', label: '측정 기준', render: (r) => <span className="small">{measureText(r)}</span> },
          { key: 'compliance', label: '계획값 적합성', filter: true, render: (r) => r.compliance ? <span><Badge s={r.compliance} />{r.actual_value != null ? <span className="small"> 계획 {r.actual_value}</span> : null}</span> : '' },
          { key: 'requirement_text', label: '요구조건 내용', render: (r) => <span className="small">{r.requirement_text}</span> },
          { key: 'law_ref', label: '법적 근거', render: (r) => <span className="small">{r.law_ref}</span> },
          { key: 'missing', label: '필요 정보 · 비고', render: (r) => <span className="small">{[...JSON.parse(r.missing || '[]'), ...notesOf(r)].join(' / ')}</span> },
          { key: 'confirmed', label: '확인', render: (r) => r.confirmed ? <Badge s="확인" tone="green" /> : '' },
          { key: 'data_class', label: '', render: (r) => <TestBadge dc={r.data_class} /> },
        ]} />
      </div>
      {edit && (
        <Modal title={`${edit.tag_no} — ${edit.title}`} onClose={() => setEdit(null)} footer={canEdit && <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}/eng/requirements/${edit.id}`, { user_note: edit.user_note, confirmed: edit.confirmed }), '저장됨'); setEdit(null); reload(); }}>저장</button>}>
          <div className="kv">
            <span className="k">요구조건 ID</span><span>{edit.req_id} <TestBadge dc={edit.data_class} /></span>
            <span className="k">분류</span><span>{edit.category}</span>
            <span className="k">판정</span><span><Badge s={edit.result} /></span>
            <span className="k">내용</span><span className="pre">{edit.requirement_text}</span>
            <span className="k">기준값</span><span>{valueText(edit)}</span>
            <span className="k">법적 근거</span><span>{edit.law_ref || '-'}</span>
            <span className="k">적용 조건식</span><span className="mono">{JSON.parse(edit.master_snapshot || '{}').condition}</span>
            <span className="k">기준값 계산식</span><span className="mono">{JSON.parse(edit.master_snapshot || '{}').value_expr || '-'}</span>
            <span className="k">측정 기준</span><span>{measureText(edit) || '-'}</span>
            <span className="k">예외조건</span><span className="mono small">{JSON.parse(edit.master_snapshot || '{}').exception_condition || '-'} <span style={{ fontFamily: 'inherit' }}>{JSON.parse(edit.master_snapshot || '{}').exception_text || ''}</span></span>
            <span className="k">완화조건</span><span className="mono small">{JSON.parse(edit.master_snapshot || '{}').relaxation_condition || '-'} <span style={{ fontFamily: 'inherit' }}>{JSON.parse(edit.master_snapshot || '{}').relaxation_text || ''}</span></span>
            <span className="k">전문 검토 조건</span><span className="mono small">{JSON.parse(edit.master_snapshot || '{}').expert_condition || '-'}</span>
            <span className="k">계획값 적합성</span><span>{edit.compliance ? <><Badge s={edit.compliance} /> 계획값 {edit.actual_value ?? '-'} ({JSON.parse(edit.master_snapshot || '{}').actual_var})</> : '-'}</span>
            <span className="k">판정 비고</span><span className="pre">{notesOf(edit).join('\n') || '-'}</span>
            <span className="k">출처</span><span>{JSON.parse(edit.master_snapshot || '{}').source_ref || '-'} · 검증: {JSON.parse(edit.master_snapshot || '{}').verification_status}</span>
            <span className="k">도출일시</span><span>{fmtDT(edit.derived_at)} (DB rev {edit.master_rev})</span>
          </div>
          <div className="hr" />
          <div className="field"><label>검토 의견</label><textarea className="inp" value={edit.user_note || ''} onChange={(e) => setEdit({ ...edit, user_note: e.target.value })} /></div>
          <label className="small"><input type="checkbox" checked={!!edit.confirmed} onChange={(e) => setEdit({ ...edit, confirmed: e.target.checked ? 1 : 0 })} /> 담당자 확인 완료</label>
        </Modal>
      )}
    </div>
  );
}
