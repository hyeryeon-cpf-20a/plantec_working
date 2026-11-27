import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { useData, useRun, Badge, TestBadge, Tabs, Loading, fmtDT, Progress, Modal, fieldLabel, periodLabel } from '../../ui/core';
import { Form } from '../../ui/form';
import { DataTable } from '../../ui/table';
import { PERMIT_EDIT_FIELDS, PERMIT_STATUS, APPLICABILITY, EVAL_SCOPE_LABEL, DEADLINE_REQUIREMENT_LABEL } from '../../shared';
import { DocItemModal, InspectionModal, SupplementModal, CertModal } from './modals';
import { ProposalList } from './Proposals';

export function PermitCard({ pid, p, open, onToggle, onChanged, canEdit, assets, wps }: any) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [open]);
  return (
    <div className={`pcard ${open ? 'open' : ''}`} ref={ref} id={`permit-${p.id}`}>
      <div className="pc-head" onClick={onToggle}>
        <span>{open ? '▾' : '▸'}</span>
        <span className="mono small">{p.permit_uid}</span>
        <div>
          <div style={{ fontWeight: 700 }}>{p.name} <TestBadge dc={p.data_class} /> {p.adjust_status ? <Badge s={p.adjust_status} /> : null} {p.needs_review ? <Badge s="재검토 필요" tone="orange" /> : null} {p.manual ? <span className="tag">수동</span> : null}</div>
          <div className="small muted">{p.category} · {p.permit_type} · {p.unit_label} {p.assets?.length ? `· ${p.assets.map((a: any) => a.tag_no).join(', ')}` : ''}</div>
        </div>
        <div><div className="pc-k">판정</div><Badge s={p.applicability} />{p.confirmed_by ? <div className="small muted">확인: {p.confirmed_by}</div> : <div className="small" style={{ color: 'var(--orange)' }}>담당자 미확인</div>}</div>
        <div><div className="pc-k">{p.deadline_kind === 'APPROVE' ? '승인 필요일' : '법정 제출기한'}</div><div className="pc-v">{p.deadline_kind === 'APPROVE' ? p.approval_required_date : p.legal_deadline || <Badge s={p.schedule_status === '해당 없음' ? '해당 없음' : '산정 불가'} />}</div>{p.flag && <Badge s={p.flag.flag} tone={p.flag.flag === '기한 초과' ? 'red' : 'orange'} />}</div>
        <div><div className="pc-k">내부 목표 제출 / 실제</div><div className="pc-v">{p.internal_target_submit || '-'} / {p.actual_submit || '-'}</div></div>
        <div><div className="pc-k">서류 준비율</div><Progress pct={p.docs?.ready_rate} /><div className="small muted">첨부 {p.docs?.attach_rate ?? '-'}% · 제출 {p.docs?.submit_rate ?? '-'}%</div></div>
        <div><Badge s={p.status} />{p.open_supplements ? <div><Badge s={`보완 ${p.open_supplements}`} tone="orange" /></div> : null}</div>
      </div>
      {open && <div className="pc-body"><PermitDetail pid={pid} id={p.id} onChanged={onChanged} canEdit={canEdit} assets={assets} wps={wps} /></div>}
    </div>
  );
}

export function PermitDetail({ pid, id, onChanged, canEdit, assets, wps }: any) {
  const { data: p, reload } = useData(() => api.get(`/projects/${pid}/permits/${id}`), [id]);
  const [tab, setTab] = useState('info');
  const run = useRun();
  const [modal, setModal] = useState<any>(null);
  const changed = () => { reload(); onChanged?.(); };
  if (!p) return <Loading />;
  const tabs = [
    { key: 'info', label: '기본정보' }, { key: 'basis', label: '법적 근거 · 적용조건' }, { key: 'schedule', label: '제출기한 · 일정' },
    { key: 'docs', label: '제출서류', count: p.doc_items.length }, { key: 'status', label: '진행상태' }, { key: 'supp', label: '보완요청', count: p.supplements.length },
    { key: 'insp', label: '검사 · 감리', count: p.inspections.length }, { key: 'cert', label: '허가증 · 증명서', count: p.certificates.length }, { key: 'hist', label: '변경 이력', count: p.history.length },
  ];
  return (
    <div>
      {p.needs_review ? <div className="banner warn row">⚠ 재검토 필요: {p.review_reason}<div style={{ flex: 1 }} />{canEdit && <button className="btn sm" onClick={async () => { const note = prompt('검토 결과 메모'); if (note === null) return; await run(() => api.post(`/projects/${pid}/permits/${id}/ack-review`, { note }), '재검토 완료'); changed(); }}>검토 완료</button>}</div> : null}
      {p.data_class === 'TEST' || p.data_class === 'MIXED' ? <div className="banner test">테스트(TEST) 법령 데이터 기반 판정 — 실제 인허가 판단에 사용 금지</div> : null}
      {p.data_class === 'UNVERIFIED' ? <div className="banner warn">검증 완료되지 않은 법령 데이터가 포함된 검토용 판정 — 운영 판정에 사용 금지</div> : null}
      {p.adjust_status ? <div className="banner danger"><b>{p.adjust_status}</b> — 일정 재조정안은 "제출기한 · 일정" 탭에서 확인·적용할 수 있습니다.</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'info' && <InfoTab pid={pid} p={p} canEdit={canEdit} onSaved={changed} assets={assets} wps={wps} />}
      {tab === 'basis' && <BasisTab pid={pid} p={p} canEdit={canEdit} onSaved={changed} />}
      {tab === 'schedule' && <ScheduleTab pid={pid} p={p} canEdit={canEdit} onSaved={changed} />}
      {tab === 'docs' && (
        <div>
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="small">필수·조건충족 서류 {p.docs.applicable}건 · 첨부율 {p.docs.attach_rate ?? '-'}% · 준비율 {p.docs.ready_rate ?? '-'}% · 제출률 {p.docs.submit_rate ?? '-'}%</span>
            <div style={{ flex: 1 }} />{canEdit && <button className="btn sm" onClick={() => setModal({ kind: 'doc', item: null })}>+ 서류 추가</button>}
          </div>
          <table className="tbl"><thead><tr><th>No.</th><th>Document ID</th><th>제출서류명</th><th>구분</th><th>조건</th><th>근거</th><th>담당부서/자</th><th>목표일</th><th>준비상태</th><th>검토</th><th>첨부</th><th>Rev</th><th>제출일</th><th>보완</th><th>접수</th></tr></thead>
            <tbody>{p.doc_items.map((d: any, i: number) => (
              <tr key={d.id} className="clickable" onClick={() => setModal({ kind: 'doc', item: d })}>
                <td>{i + 1}</td><td className="mono small">{d.doc_uid}</td><td>{d.name} {d.needs_review ? <Badge s="재검토" tone="orange" /> : null}</td><td>{d.requirement}</td>
                <td>{d.requirement === '조건부' ? <Badge s={({ TRUE: '충족', FALSE: '미충족', UNKNOWN: '확인 필요' } as any)[d.condition_result]} tone={d.condition_result === 'TRUE' ? 'green' : d.condition_result === 'FALSE' ? 'gray' : 'orange'} /> : ''}</td>
                <td className="small">{d.law_ref}</td><td className="small">{d.dept} {d.owner}</td><td>{d.target_date}</td><td><Badge s={d.status} /></td><td>{d.review_status}</td>
                <td>{d.links.length ? `${d.links.length}개` : <span className="muted">-</span>}</td><td>{d.revision}</td><td>{d.actual_submit}</td><td>{d.supplement_needed ? 'Y' : ''}</td><td>{d.received ? 'Y' : ''}</td></tr>))}
              {!p.doc_items.length && <tr><td className="empty" colSpan={15}>제출서류 DB 미등록 — 필요 서류가 없다는 의미가 아닙니다. 직접 추가하거나 Document DB를 구축하세요.</td></tr>}</tbody></table>
        </div>
      )}
      {tab === 'status' && <StatusTab pid={pid} p={p} canEdit={canEdit} onSaved={changed} />}
      {tab === 'supp' && (
        <div>
          <div className="row" style={{ marginBottom: 6 }}><div style={{ flex: 1 }} />{canEdit && <button className="btn sm" onClick={() => setModal({ kind: 'supp', item: null })}>+ 보완요청 등록</button>}</div>
          <table className="tbl"><thead><tr><th>요청일</th><th>내용</th><th>관련 서류</th><th>담당</th><th>제출기한</th><th>실제 제출</th><th>상태</th><th>영향(일)</th><th>후속</th></tr></thead>
            <tbody>{p.supplements.map((s: any) => <tr key={s.id} className="clickable" onClick={() => setModal({ kind: 'supp', item: s })}><td>{s.request_date}</td><td className="pre">{s.content}</td><td>{s.related_docs}</td><td>{s.dept} {s.owner}</td><td>{s.due_date}</td><td>{s.actual_submit}</td><td><Badge s={s.status} /></td><td className="num">{s.impact_days}</td><td>{s.parent_id ? `#${s.parent_id} 후속` : ''}</td></tr>)}
              {!p.supplements.length && <tr><td className="empty" colSpan={9}>보완요청 없음</td></tr>}</tbody></table>
        </div>
      )}
      {tab === 'insp' && (
        <div>
          <div className="row" style={{ marginBottom: 6 }}><span className="small muted">법정 검사 시점(기준 공정)과 Work Package 공정일을 연동하여 산정. 착공일로 임의 산정하지 않음.</span><div style={{ flex: 1 }} />{canEdit && <button className="btn sm" onClick={() => setModal({ kind: 'insp', item: { permit_id: p.id, status: '계획', result: '미실시', insp_class: '법정 검사' } })}>+ 검사 추가</button>}</div>
          <table className="tbl"><thead><tr><th>ID</th><th>검사명</th><th>종류/구분</th><th>시점</th><th>신청기한</th><th>예정일</th><th>실제</th><th>결과</th><th>Hold</th><th>상태</th></tr></thead>
            <tbody>{p.inspections.map((i: any) => <tr key={i.id} className="clickable" onClick={() => setModal({ kind: 'insp', item: i })}><td className="mono small">{i.insp_uid}</td><td>{i.name} <TestBadge dc={i.data_class} /></td><td className="small">{i.kind} / {i.insp_class}</td><td className="small">{i.timing_desc}</td><td>{i.apply_deadline}</td><td>{i.planned_date || <Badge s={i.schedule_status} />}</td><td>{i.actual_date}</td><td><Badge s={i.result} /></td><td>{i.hold_point ? <Badge s="HOLD" tone="red" /> : ''}</td><td><Badge s={i.status} /></td></tr>)}
              {!p.inspections.length && <tr><td className="empty" colSpan={10}>검사·감리 DB 미등록</td></tr>}</tbody></table>
        </div>
      )}
      {tab === 'cert' && (
        <div>
          <div className="row" style={{ marginBottom: 6 }}><span className="small muted">인허가 완료 여부와 증빙파일 첨부 여부를 구분하여 관리합니다.</span><div style={{ flex: 1 }} />{canEdit && <button className="btn sm" onClick={() => setModal({ kind: 'cert', item: null })}>+ 결과물 등록</button>}</div>
          <table className="tbl"><thead><tr><th>종류</th><th>발급번호</th><th>발급일</th><th>유효기간</th><th>발급기관</th><th>조건</th><th>후속 관리</th><th>증빙</th></tr></thead>
            <tbody>{p.certificates.map((c: any) => <tr key={c.id} className="clickable" onClick={() => setModal({ kind: 'cert', item: c })}><td>{c.cert_type}</td><td>{c.cert_no}</td><td>{c.issue_date}</td><td>{c.valid_until}</td><td>{c.issuer}</td><td className="small">{c.conditions}</td><td className="small">{c.next_action} {c.next_action_date}</td><td>{c.links.length ? <Badge s="첨부" tone="green" /> : <Badge s="미첨부" tone="gray" />}</td></tr>)}
              {!p.certificates.length && <tr><td className="empty" colSpan={8}>등록된 결과물 없음</td></tr>}</tbody></table>
        </div>
      )}
      {tab === 'hist' && <DataTable rows={p.history} maxHeight={360} cols={[{ key: 'at', label: '일시', render: (h) => fmtDT(h.at) }, { key: 'action', label: '구분', filter: true }, { key: 'field', label: '항목' }, { key: 'before', label: '변경 전', render: (h) => <span className="small pre">{h.before}</span> }, { key: 'after', label: '변경 후', render: (h) => <span className="small pre">{h.after}</span> }, { key: 'note', label: '비고', render: (h) => <span className="small">{h.note}</span> }, { key: 'user_name', label: '사용자' }]} />}

      {modal?.kind === 'doc' && <DocItemModal pid={pid} item={modal.item} permitId={p.id} canEdit={canEdit} onClose={() => setModal(null)} onDone={changed} />}
      {modal?.kind === 'insp' && <InspectionModal pid={pid} item={modal.item} canEdit={canEdit} onClose={() => setModal(null)} onDone={changed} />}
      {modal?.kind === 'supp' && <SupplementModal pid={pid} item={modal.item} permitId={p.id} canEdit={canEdit} onClose={() => setModal(null)} onDone={changed} />}
      {modal?.kind === 'cert' && <CertModal pid={pid} item={modal.item} permitId={p.id} canEdit={canEdit} onClose={() => setModal(null)} onDone={changed} />}
    </div>
  );
}

function InfoTab({ pid, p, canEdit, onSaved, assets, wps }: any) {
  const run = useRun();
  const [v, setV] = useState<any>(p);
  const [links, setLinks] = useState(false);
  const fields = PERMIT_EDIT_FIELDS.filter((f: any) => !['status', 'actual_submit', 'actual_approval', 'internal_target_submit_override', 'supplement_days', 'applicability'].includes(f.name));
  return (
    <div className="grid g2">
      <div>
        <div className="kv" style={{ marginBottom: 10 }}>
          <span className="k">Permit ID</span><span className="mono">{p.permit_uid} {p.permit_code ? <span className="tag">{p.permit_code}</span> : null}</span>
          <span className="k">신청 단위</span><span>{EVAL_SCOPE_LABEL[p.unit_scope] || p.unit_scope} — {p.unit_label}</span>
          <span className="k">관련 설비/배관</span><span>{p.assets.map((a: any) => <span key={a.id} className="tag" style={a.deleted ? { textDecoration: 'line-through' } : undefined}>{a.tag_no}</span>)}{!p.assets.length && '-'}</span>
          <span className="k">관련 Work Package</span><span>{p.wps.map((w: any) => <span key={w.id} className="tag">{w.wp_code} {w.name} (착공 {w.start_date || '미입력'}){w.manual ? ' [수동]' : ''}</span>)}{!p.wps.length && <Badge s="WP 미연결 — 일정 산정 불가" tone="orange" />}</span>
          {p.deemed_by && <><span className="k">의제처리 상위</span><span>{p.deemed_by.permit_uid} {p.deemed_by.name}</span></>}
          {p.deemed_children?.length > 0 && <><span className="k">의제처리 대상</span><span>{p.deemed_children.map((c: any) => <span key={c.id} className="tag">{c.permit_uid} {c.name}</span>)}</span></>}
          <span className="k">최종 수정</span><span>{fmtDT(p.updated_at)} {p.updated_by}</span>
        </div>
        {canEdit && <button className="btn sm" onClick={() => setLinks(true)}>설비 / Work Package 연결 수정</button>}
      </div>
      <div>
        <Form fields={fields} value={v} onChange={setV} />
        {canEdit && <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={async () => { if (!confirm(p.archived ? '보관 해제할까요?' : '이 인허가 건을 보관할까요? (삭제되지 않음)')) return; const note = prompt('사유') ?? ''; await run(() => api.post(`/projects/${pid}/permits/${p.id}/archive`, { archived: !p.archived, note }), '처리됨'); onSaved(); }}>{p.archived ? '보관 해제' : '보관'}</button>
          <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}/permits/${p.id}`, Object.fromEntries(fields.filter((f: any) => !f.readonly).map((f: any) => [f.name, v[f.name]]))), '저장됨'); onSaved(); }}>저장</button>
        </div>}
      </div>
      {links && <LinkModal pid={pid} p={p} assets={assets} wps={wps} onClose={() => setLinks(false)} onDone={() => { setLinks(false); onSaved(); }} />}
    </div>
  );
}

function LinkModal({ pid, p, assets, wps, onClose, onDone }: any) {
  const run = useRun();
  const [a, setA] = useState<number[]>(p.assets.map((x: any) => x.id));
  const [w, setW] = useState<number[]>(p.wps.filter((x: any) => x.manual).map((x: any) => x.id));
  const tog = (l: number[], set: any, id: number) => set(l.includes(id) ? l.filter((x) => x !== id) : [...l, id]);
  return (
    <Modal title={`${p.permit_uid} 연결 수정`} onClose={onClose} footer={<button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}/permits/${p.id}/assets`, { asset_ids: a, wp_ids: w }), '저장 — 일정 재산정'); onDone(); }}>저장</button>}>
      <div className="grid g2">
        <div><h3>설비 / 배관</h3>{(assets || []).map((x: any) => <label key={x.id} className="small" style={{ display: 'block' }}><input type="checkbox" checked={a.includes(x.id)} onChange={() => tog(a, setA, x.id)} /> {x.tag_no} {x.name}</label>)}</div>
        <div><h3>Work Package (수동 추가 연결)</h3><p className="small muted">설비가 속한 WP는 자동 연결됩니다. 법적으로 통합 허가가 필요한 경우 추가 WP를 연결하세요.</p>{(wps || []).map((x: any) => <label key={x.id} className="small" style={{ display: 'block' }}><input type="checkbox" checked={w.includes(x.id)} onChange={() => tog(w, setW, x.id)} /> {x.wp_code} {x.name}</label>)}</div>
      </div>
    </Modal>
  );
}

function BasisTab({ pid, p, canEdit, onSaved }: any) {
  const run = useRun();
  const [appl, setAppl] = useState(p.applicability);
  const snap = p.basis_snapshot;
  return (
    <div className="grid g2">
      <div>
        <div className="kv">
          <span className="k">판정 상태</span><span><Badge s={p.applicability} /></span>
          <span className="k">적용 사유</span><span className="pre">{p.applicability_reason || '-'}</span>
          <span className="k">적용 법령</span><span>{p.law_ref || '-'}</span>
          <span className="k">시행령 / 시행규칙</span><span>{p.decree_ref || '-'}</span>
          <span className="k">적용 기술기준</span><span>{p.tech_standard || '-'}</span>
          <span className="k">담당 / 관할기관</span><span>{p.authority || '-'}</span>
          <span className="k">신청방법 / 주체</span><span>{p.application_method || '-'} / {p.applicant || '-'}</span>
          <span className="k">담당자 확인</span><span>{p.confirmed_by ? `${p.confirmed_by} (${fmtDT(p.confirmed_at)})` : '미확인'}</span>
        </div>
        {p.deemed_info && <div className="banner info" style={{ marginTop: 10 }}><b>의제처리 검토</b><div className="kv" style={{ marginTop: 4 }}>
          <span className="k">의제 대상 인허가</span><span>{p.name}</span><span className="k">의제처리 상위 인허가</span><span>{p.deemed_info.host_name || p.deemed_info.host_permit_code}</span>
          <span className="k">근거 법령</span><span>{p.deemed_info.law || '-'}</span><span className="k">적용조건</span><span className="mono">{p.deemed_info.condition || '(항상)'} → {p.deemed_info.condition_result}</span>
          <span className="k">관계기관 협의</span><span>{p.deemed_info.needs_consultation ? '필요' : '불필요'}</span><span className="k">처리 확인</span><span>{p.confirmed_by ? '확인됨' : '미확인'}</span></div></div>}
        {canEdit && <div className="panel" style={{ marginTop: 10 }}><div className="ph"><h3>담당자 확인 / 판정 확정</h3></div><div className="pb">
          <p className="small muted">최종 인허가 판단은 담당자 및 관할기관 확인을 거쳐 확정합니다. 판정을 변경하면 이력이 남습니다.</p>
          <div className="row"><select className="inp" style={{ width: 200 }} value={appl} onChange={(e) => setAppl(e.target.value)}>{APPLICABILITY.map((s: string) => <option key={s}>{s}</option>)}</select>
            <button className="btn primary" onClick={async () => { const note = prompt('확인 의견 (관할기관 협의 결과 등)') ?? ''; await run(() => api.post(`/projects/${pid}/permits/${p.id}/confirm`, { applicability: appl, note }), '확인 처리'); onSaved(); }}>확인 처리</button></div>
        </div></div>}
      </div>
      <div>
        <h3 style={{ marginBottom: 6 }}>판정 근거 스냅샷 (판정 시점 법령 DB)</h3>
        {snap ? <>
          <div className="small muted">캡처: {fmtDT(snap.captured_at)} · 법령 기준일 {snap.law_basis_date || '(전체)'} — 이후 법령 DB가 개정되어도 이 근거는 보존됩니다.</div>
          {(['PERMIT_APPLICABILITY', 'PERMIT_EXEMPTION', 'PERMIT_DEADLINE', 'PERMIT_PROCESSING_TIME'] as const).map((t) => (
            <div key={t} style={{ marginTop: 8 }}><b className="small">{t}</b>
              <table className="tbl"><tbody>{(snap[t] || []).map((r: any, i: number) => (
                <tr key={i}><td className="mono small">{r.rule_id || r.exemption_id || r.deadline_id || r.proc_id} <span className="muted">rev{r._rev}</span></td>
                  <td className="small">{r.condition ? <span className="mono">{r.condition}</span> : null}{r.milestone ? `${r.milestone} ${r.direction} ${periodLabel(r.offset_days, r.offset_unit || 'DAY', r.day_type)} · ${DEADLINE_REQUIREMENT_LABEL[r.requirement_kind]}${r.boundary === 'BEFORE_EVENT' ? ' · 행위 개시 전 완료' : ''}${r.condition ? ` · 조건 ${r.condition}` : ''}` : ''}{r.processing_days != null ? `처리기간 ${periodLabel(r.processing_days, r.processing_unit || 'DAY', r.day_type)}${r.condition ? ` · 조건 ${r.condition}` : ''}` : ''}
                    <div className="muted">{r.reason_text} {r.law_id} {r.article} · {r.source_ref} · {r.verification_status}</div></td></tr>))}
                {!(snap[t] || []).length && <tr><td className="muted small">(없음)</td></tr>}</tbody></table></div>))}
        </> : <p className="muted small">수동 등록 건 — DB 근거 없음</p>}
      </div>
    </div>
  );
}

function ScheduleTab({ pid, p, canEdit, onSaved }: any) {
  const run = useRun();
  const [v, setV] = useState<any>(p);
  const F = PERMIT_EDIT_FIELDS.filter((f: any) => ['internal_target_submit_override', 'supplement_days', 'actual_submit', 'actual_approval'].includes(f.name));
  return (
    <div className="grid g2">
      <div>
        <table className="tbl"><tbody>
          {[['기준 공정', `${p.milestone_label || '-'} ${p.milestone_date || ''}`], ['기한 성격', p.deadline_kind ? DEADLINE_REQUIREMENT_LABEL[p.deadline_kind] : '-'], ['법정 제출기한', p.legal_deadline], ['승인 필요일', p.approval_required_date],
            ['법정 처리기간', p.legal_processing_days != null ? periodLabel(p.legal_processing_days, p.processing_day_type) : '-'], ['서류 준비 시작 (내부)', p.prep_start], ['내부 검토 시작 (내부)', p.review_start],
            ['내부 목표 제출일', p.internal_target_submit], ['승인 예상일', p.approval_target], ['내부 목표 승인일', p.internal_target_approval], ['실제 제출일', p.actual_submit], ['실제 승인일', p.actual_approval]].map(([k, val]) => (
            <tr key={k as string}><td className="muted" style={{ width: 180 }}>{k}</td><td><b>{val || '-'}</b></td></tr>))}
          <tr><td className="muted">산정 상태</td><td><Badge s={p.schedule_status} /> {p.flag && <Badge s={p.flag.flag} tone={p.flag.flag === '기한 초과' ? 'red' : 'orange'} />}</td></tr>
        </tbody></table>
        <h3 style={{ margin: '10px 0 4px' }}>일정 재조정안 {p.adjust_status ? <Badge s={p.adjust_status} /> : null}</h3>
        <ProposalList pid={pid} items={p.adjust_proposal || []} canEdit={canEdit} onApplied={onSaved} />
        <h3 style={{ margin: '10px 0 4px' }}>산정 근거</h3>
        <div className="trace">{(p.schedule_trace || []).join('\n') || '-'}</div>
      </div>
      <div>
        <div className="banner info">법정 제출기한·처리기간은 DB 기준 자동 산정되며 직접 수정할 수 없습니다. 실제 제출일·승인일은 입력값이며 공정일이 변경되어도 자동 변경되지 않습니다.</div>
        <Form fields={F} value={v} onChange={setV} />
        {canEdit && <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={async () => { await run(() => api.post(`/projects/${pid}/permits/${p.id}/recalc`), '재산정'); onSaved(); }}>일정 재산정</button>
          <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}/permits/${p.id}`, Object.fromEntries(F.map((f: any) => [f.name, v[f.name]]))), '저장 — 재산정됨'); onSaved(); }}>저장</button></div>}
        <h3 style={{ margin: '12px 0 4px' }}>일정 변경 이력 (변경 전 → 후)</h3>
        <table className="tbl"><thead><tr><th>일시</th><th>항목</th><th>변경 전</th><th>변경 후</th><th>원인</th></tr></thead>
          <tbody>{p.schedule_changes.map((c: any) => <tr key={c.id}><td className="small">{fmtDT(c.changed_at)}</td><td>{fieldLabel(c.field)}</td><td>{c.before}</td><td><b>{c.after}</b></td><td className="small">{c.cause}</td></tr>)}
            {!p.schedule_changes.length && <tr><td className="empty" colSpan={5}>변경 없음</td></tr>}</tbody></table>
      </div>
    </div>
  );
}

function StatusTab({ pid, p, canEdit, onSaved }: any) {
  const run = useRun();
  const [s, setS] = useState(p.status);
  const statusHist = p.history.filter((h: any) => h.field === 'status' || ['SUPPLEMENT', 'INSPECTION', 'CREATE', 'CONFIRM'].includes(h.action));
  return (
    <div className="grid g2">
      <div>
        <div className="row"><select className="inp" style={{ width: 200 }} value={s} onChange={(e) => setS(e.target.value)} disabled={!canEdit}>{PERMIT_STATUS.map((x: string) => <option key={x}>{x}</option>)}</select>
          {canEdit && <button className="btn primary" onClick={async () => { await run(() => api.put(`/projects/${pid}/permits/${p.id}`, { status: s }), '상태 변경'); onSaved(); }}>상태 변경</button>}</div>
        <p className="small muted">진행상태는 담당자가 실제 상황에 맞게 변경하며 모든 변경은 이력으로 기록됩니다. 파일 첨부만으로 제출/승인 완료 처리되지 않습니다.</p>
        <div className="kv"><span className="k">현재 상태</span><span><Badge s={p.status} /></span><span className="k">보완 진행</span><span>{p.open_supplements}건</span><span className="k">검사</span><span>{p.inspections?.done || 0} / {p.inspections?.n || 0} 완료</span></div>
      </div>
      <div><h3>상태 변경 이력</h3>
        <table className="tbl"><thead><tr><th>일시</th><th>변경</th><th>사용자</th></tr></thead><tbody>
          {statusHist.map((h: any) => <tr key={h.id}><td className="small">{fmtDT(h.at)}</td><td className="small">{h.field === 'status' ? `${h.before} → ${h.after}` : `${h.action} ${h.note || ''}`}</td><td>{h.user_name}</td></tr>)}</tbody></table></div>
    </div>
  );
}
