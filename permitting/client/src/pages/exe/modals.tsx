import React, { useState } from 'react';
import { api } from '../../api';
import { useRun, Modal, Badge, TestBadge, useData } from '../../ui/core';
import { Form } from '../../ui/form';
import { Attachments } from '../../ui/attachments';
import { DOC_ITEM_FIELDS, INSPECTION_FIELDS, SUPPLEMENT_FIELDS, CERT_FIELDS, MILESTONE_BY_KEY } from '../../shared';

const pickEditable = (fields: any[], v: any) => Object.fromEntries(fields.filter((f) => !f.readonly).map((f) => [f.name, v[f.name] ?? null]));

export function DocItemModal({ pid, item, permitId, canEdit, onClose, onDone }: any) {
  const run = useRun();
  const [v, setV] = useState<any>(item || { requirement: '필수', status: '미작성' });
  const isNew = !v.id;
  const { data: fresh, reload } = useData(() => (v.id ? api.get(`/projects/${pid}/doc-items`).then((l) => l.find((x: any) => x.id === v.id)) : Promise.resolve(null)), [v.id]);
  const links = fresh?.links || item?.links || [];
  const save = async (extra: any = {}) => {
    const r = await run(() => (isNew ? api.post(`/projects/${pid}/permits/${permitId}/doc-items`, pickEditable(DOC_ITEM_FIELDS, v)) : api.put(`/projects/${pid}/doc-items/${v.id}`, { ...pickEditable(DOC_ITEM_FIELDS, v), ...extra })), '저장됨');
    if (r) { if (isNew) setV(r); onDone?.(); if (!isNew && !extra.ack_review) onClose(); }
  };
  return (
    <Modal title={isNew ? '제출서류 추가' : `${v.doc_uid} ${v.name}`} onClose={onClose} size="wide"
      footer={<>{!isNew && !v.doc_code && canEdit && <button className="btn danger" onClick={async () => { if (confirm('삭제할까요?')) { await run(() => api.del(`/projects/${pid}/doc-items/${v.id}`)); onDone?.(); onClose(); } }}>삭제</button>}<div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={() => save()}>저장</button>}</>}>
      {v.requirement === '조건부' && <div className={`banner ${v.condition_result === 'TRUE' ? 'info' : 'warn'}`}>조건부 서류 — 조건 <span className="mono">{v.condition_text}</span> : <b>{({ TRUE: '충족 (준비율 포함)', FALSE: '미충족 (준비율 제외)', UNKNOWN: '확인 필요 (준비율 포함)' } as any)[v.condition_result] || '-'}</b></div>}
      {v.needs_review ? <div className="banner warn row">재검토 필요: {v.review_reason} <div style={{ flex: 1 }} />{canEdit && <button className="btn sm" onClick={async () => { await save({ ack_review: 1 }); setV({ ...v, needs_review: 0 }); reload(); }}>검토 완료 처리</button>}</div> : null}
      <Form fields={DOC_ITEM_FIELDS} value={v} onChange={setV} />
      {!isNew && <div className="panel" style={{ marginTop: 12 }}><div className="ph"><h3>첨부파일</h3><span className="small muted">첨부 ≠ 제출 완료. 상태를 "제출 완료"로 바꾸면 그 시점 Revision이 제출본으로 보존됩니다.</span></div>
        <div className="pb"><Attachments pid={pid} entityType="DOC_ITEM" entityId={v.id} links={links} onChange={() => { reload(); onDone?.(); }} readonly={!canEdit} /></div></div>}
      {isNew && <p className="small muted">저장 후 파일을 첨부할 수 있습니다.</p>}
    </Modal>
  );
}

export function InspectionModal({ pid, item, permits, canEdit, onClose, onDone }: any) {
  const run = useRun();
  const [v, setV] = useState<any>(item || { status: '계획', result: '미실시', insp_class: '법정 검사' });
  const isNew = !v.id;
  const { data: fresh, reload } = useData(() => (v.id ? api.get(`/projects/${pid}/inspections`).then((l) => l.find((x: any) => x.id === v.id)) : Promise.resolve(null)), [v.id]);
  const cur = fresh || v;
  const save = async () => {
    const body = { ...pickEditable(INSPECTION_FIELDS, v), permit_id: v.permit_id };
    const r = await run(() => (isNew ? api.post(`/projects/${pid}/inspections`, body) : api.put(`/projects/${pid}/inspections/${v.id}`, body)), '저장됨');
    if (r) { onDone?.(); onClose(); }
  };
  return (
    <Modal title={isNew ? '검사·감리 추가' : `${v.insp_uid} ${v.name}`} onClose={onClose} size="wide"
      footer={<>{!isNew && v.manual && canEdit ? <button className="btn danger" onClick={async () => { if (confirm('삭제할까요?')) { await run(() => api.del(`/projects/${pid}/inspections/${v.id}`)); onDone?.(); onClose(); } }}>삭제</button> : null}<div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={save}>저장</button>}</>}>
      {isNew && permits && <div className="field" style={{ marginBottom: 8 }}><label>관련 인허가</label><select className="inp" value={v.permit_id || ''} onChange={(e) => setV({ ...v, permit_id: e.target.value ? Number(e.target.value) : null })}><option value="">(인허가 미지정)</option>{permits.map((p: any) => <option key={p.id} value={p.id}>{p.permit_uid} {p.name}</option>)}</select></div>}
      {!isNew && (
        <div className="grid g2" style={{ marginBottom: 10 }}>
          <div className="kv">
            <span className="k">검사 계획일</span><span><b>{cur.planned_date || '-'}</b> <Badge s={cur.schedule_status} /> <TestBadge dc={cur.data_class} /></span>
            <span className="k">검사 신청기한</span><span>{cur.apply_deadline || '-'}</span>
            <span className="k">검사 시점</span><span>{cur.timing_desc || MILESTONE_BY_KEY[cur.milestone]?.label || '-'}</span>
            <span className="k">기준 공정일</span><span>{cur.milestone_date || '-'}</span>
            <span className="k">적용 조건</span><span className="mono small">{cur.condition_text || '(항상)'} → {cur.condition_result || '-'}</span>
            {cur.hold_point ? <><span className="k">Hold Point</span><span><Badge s="HOLD" tone="red" /> {cur.hold_restriction}</span></> : null}
          </div>
          <div className="trace">{(cur.schedule_trace || []).join('\n') || '일정 산정 근거 없음'}</div>
        </div>
      )}
      <Form fields={INSPECTION_FIELDS} value={v} onChange={setV} />
      {!isNew && <div className="panel" style={{ marginTop: 12 }}><div className="ph"><h3>검사 성적서 · 첨부</h3></div>
        <div className="pb"><Attachments pid={pid} entityType="INSPECTION" entityId={v.id} links={cur.links || []} onChange={() => { reload(); onDone?.(); }} readonly={!canEdit} /></div></div>}
    </Modal>
  );
}

export function SupplementModal({ pid, item, permitId, permits, canEdit, onClose, onDone }: any) {
  const run = useRun();
  const [v, setV] = useState<any>(item || { status: '접수', request_date: new Date().toISOString().slice(0, 10) });
  const [pId, setPId] = useState<number | null>(permitId || item?.permit_id || null);
  const isNew = !v.id;
  const { data: fresh, reload } = useData(() => (v.id ? api.get(`/projects/${pid}/supplements`).then((l) => l.find((x: any) => x.id === v.id)) : Promise.resolve(null)), [v.id]);
  const save = async () => {
    if (isNew && !pId) { alert('인허가를 선택하세요.'); return; }
    const r = await run(() => (isNew ? api.post(`/projects/${pid}/permits/${pId}/supplements`, { ...pickEditable(SUPPLEMENT_FIELDS, v), parent_id: v.parent_id }) : api.put(`/projects/${pid}/supplements/${v.id}`, pickEditable(SUPPLEMENT_FIELDS, v))), '저장됨');
    if (r) { onDone?.(); if (isNew) setV(r); else onClose(); }
  };
  return (
    <Modal title={isNew ? '보완요청 등록' : `보완요청 — ${v.permit_uid || ''}`} onClose={onClose} size="wide"
      footer={<>{!isNew && canEdit && <button className="btn danger" onClick={async () => { if (confirm('삭제할까요? (이력 기록)')) { await run(() => api.del(`/projects/${pid}/supplements/${v.id}`)); onDone?.(); onClose(); } }}>삭제</button>}
        {!isNew && canEdit && <button className="btn" onClick={() => setV({ status: '접수', request_date: new Date().toISOString().slice(0, 10), parent_id: v.id })}>추가 보완요청 등록</button>}
        <div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={save}>저장</button>}</>}>
      {isNew && permits && <div className="field" style={{ marginBottom: 8 }}><label>인허가</label><select className="inp" value={pId || ''} onChange={(e) => setPId(e.target.value ? Number(e.target.value) : null)}><option value="">선택…</option>{permits.map((p: any) => <option key={p.id} value={p.id}>{p.permit_uid} {p.name}</option>)}</select></div>}
      {v.parent_id && isNew && <div className="banner info">추가 보완요청 (이전 요청 #{v.parent_id}의 후속)</div>}
      <p className="small muted">일정 영향(일)을 입력하면 승인 예상일이 재산정됩니다.</p>
      <Form fields={SUPPLEMENT_FIELDS} value={v} onChange={setV} />
      {!isNew && <div className="panel" style={{ marginTop: 12 }}><div className="ph"><h3>첨부파일 (보완요청 공문 · 보완서)</h3></div>
        <div className="pb"><Attachments pid={pid} entityType="SUPPLEMENT" entityId={v.id} links={fresh?.links || v.links || []} onChange={() => { reload(); onDone?.(); }} readonly={!canEdit} /></div></div>}
    </Modal>
  );
}

export function CertModal({ pid, item, permitId, permits, canEdit, onClose, onDone }: any) {
  const run = useRun();
  const [v, setV] = useState<any>(item || { cert_type: '허가증' });
  const [pId, setPId] = useState<number | null>(permitId || item?.permit_id || null);
  const isNew = !v.id;
  const { data: fresh, reload } = useData(() => (v.id ? api.get(`/projects/${pid}/certificates`).then((l) => l.find((x: any) => x.id === v.id)) : Promise.resolve(null)), [v.id]);
  const save = async () => {
    if (isNew && !pId) { alert('인허가를 선택하세요.'); return; }
    const r = await run(() => (isNew ? api.post(`/projects/${pid}/permits/${pId}/certificates`, pickEditable(CERT_FIELDS, v)) : api.put(`/projects/${pid}/certificates/${v.id}`, pickEditable(CERT_FIELDS, v))), '저장됨');
    if (r) { onDone?.(); if (isNew) setV(r); else onClose(); }
  };
  return (
    <Modal title={isNew ? '허가증 · 증명서 등록' : `${v.cert_type} ${v.cert_no || ''}`} onClose={onClose} size="wide"
      footer={<>{!isNew && canEdit && <button className="btn danger" onClick={async () => { if (confirm('삭제할까요?')) { await run(() => api.del(`/projects/${pid}/certificates/${v.id}`)); onDone?.(); onClose(); } }}>삭제</button>}<div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>닫기</button>{canEdit && <button className="btn primary" onClick={save}>저장</button>}</>}>
      {isNew && permits && <div className="field" style={{ marginBottom: 8 }}><label>인허가</label><select className="inp" value={pId || ''} onChange={(e) => setPId(e.target.value ? Number(e.target.value) : null)}><option value="">선택…</option>{permits.map((p: any) => <option key={p.id} value={p.id}>{p.permit_uid} {p.name}</option>)}</select></div>}
      <p className="small muted">인허가 완료 여부(진행상태)와 증빙파일 첨부 여부는 별도로 관리됩니다.</p>
      <Form fields={CERT_FIELDS} value={v} onChange={setV} />
      {!isNew ? <div className="panel" style={{ marginTop: 12 }}><div className="ph"><h3>증빙 파일</h3></div>
        <div className="pb"><Attachments pid={pid} entityType="CERTIFICATE" entityId={v.id} links={fresh?.links || v.links || []} onChange={() => { reload(); onDone?.(); }} readonly={!canEdit} /></div></div> : <p className="small muted">저장 후 파일을 첨부할 수 있습니다.</p>}
    </Modal>
  );
}
