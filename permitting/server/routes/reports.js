import { Router } from 'express';
import ExcelJS from 'exceljs';
import { all, get, now } from '../db.js';
import { assertProject, HttpError } from '../auth.js';
import { ah, jparse } from '../util.js';
import { deadlineFlag, periodLabel } from '../engine.js';
import { docMetrics, outstandingData } from './execution.js';
import { MILESTONE_BY_KEY } from '../../shared/schema.js';

const r = Router();

const C = (key, label, width = 14) => ({ key, label, width });

function testWarning(rows) {
  if (rows.some((x) => x.data_class === 'TEST' || x.data_class === 'MIXED')) return '⚠ 테스트(TEST) 법령 데이터 기반 결과가 포함되어 있습니다. 실제 인허가 판단에 사용하지 마십시오.';
  if (rows.some((x) => x.data_class === 'UNVERIFIED')) return '⚠ 검증 완료되지 않은 법령 데이터가 포함된 검토용 결과입니다. 운영 판정에 사용하지 마십시오.';
  return null;
}

export function reportData(pid, type) {
  const project = get('SELECT * FROM projects WHERE id = ?', pid);
  const permits = all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0 ORDER BY permit_uid', pid);
  const assetsOf = (id) => all('SELECT a.tag_no FROM p_asset a JOIN permit_asset pa ON pa.asset_id = a.id WHERE pa.permit_id = ?', id).map((x) => x.tag_no).join(', ');
  const wpsOf = (id) => all('SELECT w.wp_code, w.name FROM work_package w JOIN permit_wp pw ON pw.wp_id = w.id WHERE pw.permit_id = ? AND w.deleted = 0', id).map((x) => `${x.wp_code} ${x.name}`).join(', ');
  const base = { project, generated_at: now() };
  switch (type) {
    case 'permit-master': {
      const rows = permits.map((p) => ({ ...p, assets: assetsOf(p.id), wps: wpsOf(p.id), deemed: jparse(p.deemed_info)?.host_name || '' }));
      return { ...base, title: 'Permit Master List — 인허가 목록', warning: testWarning(permits), rows,
        columns: [C('permit_uid', 'Permit ID', 11), C('name', '인허가 명칭', 36), C('permit_type', '유형', 8), C('category', '분야', 10), C('applicability', '판정', 14), C('applicability_reason', '적용 사유', 50), C('law_ref', '적용 법령', 30), C('authority', '관할기관', 18), C('unit_label', '신청 단위', 18), C('assets', '관련 설비/배관', 28), C('wps', 'Work Package', 28), C('deemed', '의제처리 상위', 20), C('status', '진행상태', 12), C('owner', '담당자', 10), C('confirmed_by', '담당자 확인', 10), C('data_class', '데이터', 7)] };
    }
    case 'permit-schedule': {
      const rows = permits.map((p) => ({ ...p, wps: wpsOf(p.id), flag: deadlineFlag(p, project)?.flag || '', proc_text: p.legal_processing_days != null ? periodLabel(p.legal_processing_days, ['MONTH', 'YEAR'].includes(p.processing_day_type) ? p.processing_day_type : 'DAY', p.processing_day_type) : '', proposal: jparse(p.adjust_proposal, []).map((x) => x.reason).join(' / ') }));
      return { ...base, title: 'Permit Schedule — 인허가 통합 일정표', warning: testWarning(permits), rows,
        notes: ['법정 제출기한/승인 필요일은 법령 DB 기준 산정값, 내부 목표일은 회사 기준(프로젝트 설정) 적용값입니다.', '"산정 불가"는 법정 기준일 또는 기한 DB가 없어 날짜를 생성하지 않은 건입니다.'],
        columns: [C('permit_uid', 'Permit ID', 11), C('name', '인허가명', 34), C('wps', '적용 공사', 26), C('milestone_label', '기준 공정', 18), C('milestone_date', '기준일', 11), C('prep_start', '서류 준비 시작', 11), C('review_start', '내부 검토 시작', 11), C('internal_target_submit', '내부 목표 제출일', 11), C('legal_deadline', '법정 제출기한', 11), C('approval_required_date', '승인 필요일', 11), C('proc_text', '법정 처리기간', 9), C('supplement_days', '예상 보완(일)', 8), C('approval_target', '승인 예상일', 11), C('actual_submit', '실제 제출일', 11), C('actual_approval', '실제 승인일', 11), C('schedule_status', '산정 상태', 10), C('flag', '기한', 9), C('adjust_status', '일정 재조정', 14), C('proposal', '재조정안', 40), C('status', '진행상태', 12), C('owner', '담당자', 10)] };
    }
    case 'document-checklist': {
      const rows = all(`SELECT d.*, p.permit_uid, p.name permit_name, p.data_class pdc,
          (SELECT group_concat(pd.doc_uid || ' Rev ' || COALESCE(cr.revision,'-') || ' ' || COALESCE(cr.file_name,''), '; ') FROM doc_link l JOIN project_document pd ON pd.id = l.document_id LEFT JOIN document_revision cr ON cr.id = pd.current_rev_id WHERE l.entity_type = 'DOC_ITEM' AND l.entity_id = d.id) files,
          (SELECT group_concat(sr.revision, ', ') FROM doc_link l JOIN document_revision sr ON sr.id = l.submitted_rev_id WHERE l.entity_type = 'DOC_ITEM' AND l.entity_id = d.id) submitted_rev
        FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE p.project_id = ? AND p.archived = 0 AND d.deleted = 0 ORDER BY p.permit_uid, d.sort_order, d.id`, pid)
        .map((d) => ({ ...d, cond: d.requirement === '조건부' ? ({ TRUE: '충족', FALSE: '미충족', UNKNOWN: '확인 필요' })[d.condition_result] : '', data_class: d.pdc }));
      const summary = permits.map((p) => ({ p, m: docMetrics(p.id) })).filter((x) => x.m.total).map((x) => `${x.p.permit_uid}: 첨부율 ${x.m.attach_rate ?? '-'}% · 준비율 ${x.m.ready_rate ?? '-'}% · 제출률 ${x.m.submit_rate ?? '-'}%`);
      return { ...base, title: 'Document Checklist — 제출서류 체크리스트', warning: testWarning(permits), rows, notes: summary,
        columns: [C('permit_uid', 'Permit ID', 11), C('permit_name', '인허가', 28), C('doc_uid', 'Document ID', 15), C('name', '제출서류명', 30), C('requirement', '구분', 7), C('cond', '조건', 8), C('law_ref', '근거', 24), C('dept', '담당부서', 12), C('owner', '담당자', 10), C('target_date', '작성 목표일', 11), C('status', '준비상태', 11), C('review_status', '검토상태', 10), C('files', '첨부파일', 36), C('revision', 'Rev', 6), C('submitted_rev', '제출 Rev', 8), C('actual_submit', '제출일', 11), C('supplement_needed', '보완', 5), C('received', '접수', 5)] };
    }
    case 'inspection-plan': {
      const rows = all(`SELECT i.*, p.permit_uid, p.name permit_name FROM project_inspection i LEFT JOIN project_permit p ON p.id = i.permit_id WHERE i.project_id = ? AND i.deleted = 0 AND (p.id IS NULL OR p.archived = 0) ORDER BY i.planned_date IS NULL, i.planned_date, i.id`, pid)
        .map((i) => ({ ...i, milestone_label: MILESTONE_BY_KEY[i.milestone]?.label || '', hold: i.hold_point ? 'HOLD' : '' }));
      return { ...base, title: 'Inspection & Supervision Plan — 검사 및 감리 계획표', warning: testWarning(rows), rows,
        notes: ['검사 예정일은 법정 검사 시점(기준 공정)과 Work Package 공정일을 연동하여 산정합니다. 착공일로 임의 산정하지 않습니다.'],
        columns: [C('insp_uid', 'Inspection ID', 11), C('name', '검사명', 30), C('kind', '종류', 10), C('insp_class', '구분', 10), C('permit_uid', '관련 인허가', 11), C('targets', '대상 설비/배관', 24), C('inspection_body', '검사기관', 16), C('milestone_label', '검사 시점', 12), C('milestone_date', '기준 공정일', 11), C('apply_deadline', '신청기한', 11), C('apply_date', '신청일', 11), C('planned_date', '예정일', 11), C('actual_date', '실제 검사일', 11), C('result', '결과', 9), C('hold', 'Hold Point', 8), C('hold_restriction', '공사 제한 근거', 28), C('status', '상태', 9), C('schedule_status', '산정', 9)] };
    }
    case 'outstanding': {
      const rows = outstandingData(pid);
      return { ...base, title: 'Outstanding List — 미완료 사항', warning: testWarning(permits), rows,
        columns: [C('type', '구분', 12), C('severity', '중요도', 8), C('permit_uid', 'Permit ID', 11), C('item', '항목', 40), C('detail', '내용', 50), C('due', '기한', 11), C('owner', '담당자', 10)] };
    }
    case 'completion-register': {
      const rows = all(`SELECT c.*, p.permit_uid, p.name permit_name, p.status permit_status, p.actual_approval, p.data_class,
          (SELECT group_concat(pd.doc_uid || ' ' || COALESCE(cr.file_name,''), '; ') FROM doc_link l JOIN project_document pd ON pd.id = l.document_id LEFT JOIN document_revision cr ON cr.id = pd.current_rev_id WHERE l.entity_type = 'CERTIFICATE' AND l.entity_id = c.id) files
        FROM permit_certificate c JOIN project_permit p ON p.id = c.permit_id WHERE p.project_id = ? AND c.deleted = 0 ORDER BY p.permit_uid, c.issue_date`, pid)
        .map((c) => ({ ...c, evidence: c.files ? '첨부' : '미첨부' }));
      const noCert = permits.filter((p) => (p.actual_approval || ['승인 완료', '검사 완료', '종료'].includes(p.status)) && !rows.some((c) => c.permit_id === p.id)).map((p) => `${p.permit_uid} ${p.name}: 완료 상태이나 허가증/증명서 미등록`);
      return { ...base, title: 'Permit Completion Register — 허가증 및 증명서 대장', warning: testWarning(permits), rows, notes: noCert,
        columns: [C('permit_uid', 'Permit ID', 11), C('permit_name', '인허가', 30), C('permit_status', '진행상태', 11), C('actual_approval', '승인일', 11), C('cert_type', '결과물', 14), C('cert_no', '발급번호', 16), C('issue_date', '발급일', 11), C('valid_until', '유효기간', 11), C('issuer', '발급기관', 16), C('conditions', '승인 조건', 30), C('next_action', '후속 관리', 18), C('next_action_date', '후속 관리일', 11), C('evidence', '증빙', 7), C('files', '첨부파일', 30)] };
    }
    case 'design-requirements': {
      const rows = all(`SELECT r.*, a.tag_no, a.asset_kind, a.name asset_name, f.fluid_uid FROM eng_requirement r JOIN p_asset a ON a.id = r.asset_id LEFT JOIN p_fluid f ON f.id = a.fluid_id WHERE r.project_id = ? ORDER BY a.tag_no, r.category, r.req_id`, pid)
        .map((x) => { const d = jparse(x.detail, {}) || {}; return { ...x, value_text: x.result === '전문 검토 필요' ? '전문 계산 필요' : x.value != null ? `${x.value_type === 'MIN' ? '≥ ' : x.value_type === 'MAX' ? '≤ ' : ''}${Math.round(x.value * 1000) / 1000} ${x.value_unit || ''}` : '', measure: [d.base_facility && d.target_facility ? `${d.base_facility}↔${d.target_facility}` : '', d.measure_from && d.measure_to ? `${d.measure_from}→${d.measure_to}` : '', d.measure_method || ''].filter(Boolean).join(' · '), compliance_text: x.compliance ? `${x.compliance}${x.actual_value != null ? ` (계획 ${x.actual_value})` : ''}` : '', missing_text: [...(jparse(x.missing, []) || []), ...(d.notes || [])].join(' / '), confirmed_text: x.confirmed ? '확인' : '' }; });
      return { ...base, title: 'Design Requirement Sheet — 법적 설계 요구조건', warning: testWarning(rows) || (rows.some((x) => x.data_class === 'UNVERIFIED') ? '⚠ 검증 완료되지 않은 법령 데이터가 포함된 검토용 결과입니다.' : null), rows,
        notes: ['"추가 정보 필요"는 입력값 부족으로 판정이 보류된 항목이며, 비적용을 의미하지 않습니다.'],
        columns: [C('tag_no', 'Tag/Line No.', 14), C('asset_name', '명칭', 20), C('fluid_uid', 'Fluid', 8), C('category', '분류', 14), C('title', '요구조건', 30), C('result', '판정', 12), C('requirement_text', '요구조건 내용', 50), C('value_text', '기준값', 14), C('measure', '측정 기준', 26), C('compliance_text', '계획값 적합성', 14), C('law_ref', '법적 근거', 30), C('missing_text', '필요 정보 · 비고', 30), C('confirmed_text', '확인', 6), C('user_note', '검토 의견', 24), C('data_class', '데이터', 7)] };
    }
    default: throw new HttpError(404, `알 수 없는 보고서: ${type}`);
  }
}

r.get('/projects/:pid/reports/:type', ah(async (req, res) => {
  assertProject(req.user, req.params.pid);
  const type = req.params.type.replace(/\.xlsx$/, '');
  const data = reportData(req.params.pid, type);
  if (!req.params.type.endsWith('.xlsx')) return res.json(data);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PLANTEC Permitting System';
  const ws = wb.addWorksheet(type.slice(0, 30), { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ws.addRow([data.title]).font = { bold: true, size: 14 };
  ws.addRow([`${data.project.id} · ${data.project.name} · ${data.project.project_no || ''} · ${data.project.client || ''}`]);
  ws.addRow([`출력일시: ${data.generated_at.slice(0, 16).replace('T', ' ')} · PLANTEC Permitting System`]);
  if (data.warning) { const w = ws.addRow([data.warning]); w.font = { bold: true, color: { argb: 'FFC00000' } }; }
  for (const n of data.notes || []) ws.addRow([n]).font = { italic: true, color: { argb: 'FF555555' } };
  ws.addRow([]);
  const header = ws.addRow(data.columns.map((c) => c.label));
  header.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
    c.alignment = { wrapText: true, vertical: 'middle' };
  });
  ws.views = [{ state: 'frozen', ySplit: header.number }];
  for (const row of data.rows) {
    const xr = ws.addRow(data.columns.map((c) => {
      const v = row[c.key];
      if (typeof v === 'object' && v) return JSON.stringify(v);
      return v ?? '';
    }));
    xr.alignment = { wrapText: true, vertical: 'top' };
  }
  data.columns.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
  ws.autoFilter = { from: { row: header.number, column: 1 }, to: { row: header.number, column: data.columns.length } };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${data.project.id}_${type}_${now().slice(0, 10)}.xlsx`)}`);
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}));

export default r;
