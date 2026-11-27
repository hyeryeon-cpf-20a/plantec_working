// 통합 테스트: 임시 데이터 폴더에서 서버를 띄워 주요 흐름 검증
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantec-test-'));
process.env.PLANTEC_DATA_DIR = dir;
const { createApp } = await import('../server/index.js');
let server; let base; let token;

async function api(method, url, body, raw = false) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw) return res;
  const j = await res.json();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${j.error}`);
  return j;
}

before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  token = (await api('POST', '/auth/login', { username: 'admin', password: 'admin' })).token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('REAL DB 비어있을 때: 대상 없음이 아니라 미구축으로 표시', async () => {
  const p = await api('POST', '/projects', { name: '빈 DB 프로젝트' });
  const f = await api('POST', `/projects/${p.id}/exe/fluids`, { fluid_code: 'NH3' });
  await api('POST', `/projects/${p.id}/exe/assets`, { asset_kind: 'EQUIPMENT', tag_no: 'TK-1', fluid_id: f.id });
  const { run_id: runId } = await api('POST', `/projects/${p.id}/exe/determine`);
  const run = await api('GET', `/projects/${p.id}/exe/runs/${runId}`);
  assert.ok(run.run.warnings.some((w) => w.includes('판정 불가')));
  assert.ok(run.candidates.some((c) => c.status === '법령 DB 미구축'));
});

test('샘플 프로젝트(TEST): 판정·일정·검사·의제·면제', async () => {
  const { project_id: pid } = await api('POST', '/master/test-data', { action: 'sample-project' });
  const permits = await api('GET', `/projects/${pid}/permits`);
  const byCode = (c) => permits.filter((p) => p.permit_code === c);
  // 시설 단위 통합: TK-101 + TK-102 → 저장소 허가 1건
  assert.equal(byCode('TEST-P-GAS-STORE').length, 1);
  assert.equal(byCode('TEST-P-GAS-STORE')[0].applicability, '의제처리 검토');
  // 압력용기 개별(ASSET 단위): TK-101/102, V-201 적용, V-202 면제
  const pv = byCode('TEST-P-PV');
  assert.equal(pv.length, 5);
  assert.equal(pv.find((p) => p.unit_label === 'V-202').applicability, '면제');
  assert.ok(pv.some((p) => p.applicability === '면제'));
  // 제조허가: 착공일 기준 승인 필요, 처리기간 별도
  const mfg = byCode('TEST-P-GAS-MFG')[0];
  assert.equal(mfg.approval_required_date, '2027-04-30');   // 착공(05-01) "전" 승인 → BEFORE_EVENT 전일
  assert.equal(mfg.legal_processing_days, 20);
  assert.ok(mfg.internal_target_submit < mfg.approval_required_date);
  // 도로 점용: WP-001 착공일(04-15) 기준 5영업일 전, TEST 휴일 04-12 제외 → 04-07, 공사계획 신고로 의제처리 검토
  const road = byCode('TEST-P-ROAD')[0];
  assert.equal(road.approval_required_date, '2027-04-07');
  assert.equal(road.applicability, '의제처리 검토');
  // 위험물: LAW_COVERAGE 미조사 → 법령 DB 미구축 경고
  assert.ok(permits.some((p) => p.applicability === '법령 DB 미구축' && p.name.includes('위험물')));
  // 수소 저장설비: 시설 단위 합산 150 kg → 신고 대상, 설치일 14일 전 승인
  const h2 = byCode('TEST-P-H2-STORE')[0];
  assert.equal(h2.applicability, '적용 대상');
  assert.equal(h2.approval_required_date, '2027-06-25');    // 06-26(토) → 직전 영업일
  // 도시가스 매설배관: 공사계획 신고 (착공 7영업일 전 제출)
  const city = byCode('TEST-P-CITY-PLAN')[0];
  assert.equal(city.legal_deadline, '2027-04-05');
  // 화학: 농도 99.5% 및 합산 35 ton → 대상
  assert.equal(byCode('TEST-P-CHEM-PLAN')[0].applicability, '적용 대상');
  // 검사: 정기검사는 기준 공정 없음 → 산정 불가
  const detail = await api('GET', `/projects/${pid}/permits/${mfg.id}`);
  const reg = detail.inspections.find((i) => i.insp_code === 'TEST-I-MFG-REG');
  const cityDetail = await api('GET', `/projects/${pid}/permits/${city.id}`);
  const mid = cityDetail.inspections.find((i) => i.insp_code === 'TEST-I-CITY-MID');
  assert.equal(mid.planned_date, '2027-05-18');   // 매설 05-20 − 2일
  assert.equal(mid.hold_point, 1);
  assert.equal(cityDetail.doc_items.find((d) => d.doc_code === 'TEST-DOC-CITY-04').condition_result, 'TRUE'); // 사업소 밖
  assert.equal(reg.schedule_status, '산정 불가');
  assert.equal(reg.planned_date, null);
  const fin = detail.inspections.find((i) => i.insp_code === 'TEST-I-MFG-FIN');
  assert.equal(fin.planned_date, '2027-09-17');
  // 조건부 서류: 독성(NH3) 충족
  assert.equal(detail.doc_items.find((d) => d.doc_code === 'TEST-DOC-MFG-05').condition_result, 'TRUE');

  // WP 착공일 변경 → 재산정, 변경 전/후 반환
  const wps = await api('GET', `/projects/${pid}/wps`);
  const w2 = wps.find((w) => w.name.includes('암모니아'));
  await api('PUT', `/projects/${pid}/permits/${mfg.id}`, { actual_submit: '2027-03-20' });
  const upd = await api('PUT', `/projects/${pid}/wps/${w2.id}`, { start_date: '2027-05-15' });
  assert.ok(upd.schedule_changes.some((c) => c.permit_id === mfg.id && c.field === 'approval_required_date' && c.after === '2027-05-14'));
  const mfg2 = (await api('GET', `/projects/${pid}/permits/${mfg.id}`));
  assert.equal(mfg2.actual_submit, '2027-03-20');      // 실제 제출일 유지
  assert.equal(mfg2.needs_review, 1);                    // 제출 건 재검토

  const dash = await api('GET', `/projects/${pid}/exe/dashboard`);
  assert.ok(dash.total > 0);
  assert.ok(dash.test_data > 0);
  const cons = await api('GET', `/projects/${pid}/exe/constraints`);
  assert.ok(cons.some((c) => c.type === 'HOLD'));

  // 설계 변경 → 실행 표시
  const eng = await api('GET', `/projects/${pid}/eng/assets`);
  const tk = eng.find((a) => a.tag_no === 'TK-101');
  await api('PUT', `/projects/${pid}/eng/assets/${tk.id}`, { storage_qty: 40 });
  const changes = await api('GET', `/projects/${pid}/exe/design-changes`);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].diff[0].field, 'storage_qty');
  await api('POST', `/projects/${pid}/exe/design-changes/${changes[0].id}/accept`);
  assert.equal((await api('GET', `/projects/${pid}/exe/design-changes`)).length, 0);

  for (const t of ['permit-master', 'permit-schedule', 'document-checklist', 'inspection-plan', 'outstanding', 'completion-register', 'design-requirements']) {
    const rep = await api('GET', `/projects/${pid}/reports/${t}`);
    assert.ok(rep.columns.length);
    const x = await api('GET', `/projects/${pid}/reports/${t}.xlsx`, null, true);
    assert.equal(x.status, 200);
  }
  const reqs = await api('GET', `/projects/${pid}/eng/requirements`);
  assert.ok(reqs.some((r) => r.category === '법정 안전거리' && r.tag_no === 'TK-101' && r.value === 17.4)); // 25 ton → round(12 + 4·∛2.5, 1)
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-SD-02' && r.tag_no === 'V-201' && r.value === 10));
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-BD-01' && r.tag_no === '4"-NG-3001' && r.value === 0.9 && r.compliance === '적합'));   // 보호판 완화
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-BD-04' && r.value === 1.5 && r.compliance === '부적합'));
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-EX-02' && r.tag_no === 'TK-102' && r.result === '전문 검토 필요' && r.value == null));
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-SD-01' && r.tag_no === 'TK-102' && r.value === 8));   // 방호벽 완화
  // 혼합물·부피단위: 수소 합산 불완전 → 비대상 아님
  assert.equal(byCode('TEST-P-H2-LARGE')[0].applicability, '추가 정보 필요');
  // 착공일 조정 필요 + 재조정안
  const kgsH2 = byCode('TEST-P-KGS').find((p) => p.unit_label.includes('H2'));
  assert.equal(kgsH2.adjust_status, '착공일 조정 필요');
  assert.ok(kgsH2.adjust_proposal[0].proposed > '2027-01-05');
  const props = await api('GET', `/projects/${pid}/exe/proposals`);
  assert.ok(props.some((x) => x.type === 'MILESTONE' && x.field === 'start_date'));
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-MT-01' && r.tag_no === 'TK-101'));     // 농도 조건
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-VT-01' && r.tag_no === 'V-202'));     // 실내 환기
});

test('Excel Import 검증: 오류 시 반영 안 됨', async () => {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('PERMIT_DEADLINE');
  ws.addRow(['deadline_id', 'permit_code', 'milestone', 'offset_days', 'direction', 'day_type', 'requirement_kind', 'data_class', 'verification_status']);
  ws.addRow(['X1', 'NOPE', 'START', '30일', 'BEFORE', 'CALENDAR', 'SUBMIT', 'REAL', '미검증']);
  ws.addRow(['X1', 'TEST-P-KGS', 'BAD', 10, 'BEFORE', 'CALENDAR', 'SUBMIT', 'REAL', '미검증']);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const fd = new FormData();
  fd.append('file', new Blob([buf]), 'bad.xlsx');
  const res = await fetch(`${base}/master/import`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  const j = await res.json();
  assert.ok(j.error_count >= 4, JSON.stringify(j.tables.PERMIT_DEADLINE.errors));
  const msgs = j.tables.PERMIT_DEADLINE.errors.map((e) => e.message).join('\n');
  assert.match(msgs, /참조 ID 오류/);
  assert.match(msgs, /단위 오류/);
  assert.match(msgs, /중복/);
  assert.match(msgs, /허용값/);
  const c = await fetch(`${base}/master/import/${j.job_id}/commit`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(c.status, 400);
  const tpl = await api('GET', '/master/template.xlsx', null, true);
  assert.equal(tpl.status, 200);
});

test('백업 생성', async () => {
  const b = await api('POST', '/backups');
  assert.match(b.name, /plantec-backup/);
});

test('Export → Import 왕복: 오류 0, 변경 0', async () => {
  const x = await api('GET', '/master/export.xlsx', null, true);
  const buf = Buffer.from(await x.arrayBuffer());
  const fd = new FormData();
  fd.append('file', new Blob([buf]), 'export.xlsx');
  const res = await fetch(`${base}/master/import`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  const j = await res.json();
  assert.equal(j.error_count, 0, JSON.stringify(Object.values(j.tables).flatMap((t) => t.errors).slice(0, 5)));
  for (const [t, v] of Object.entries(j.tables)) assert.equal(v.counts.insert + v.counts.update, 0, t);
  assert.ok(j.tables.PERMIT_MASTER.counts.unchanged > 0);
});

test('CSV Import 및 버전 충돌', async () => {
  const csv = '﻿law_id,law_name,law_level,data_class,verification_status,_rev\r\nTEST-LAW-GAS,"[TEST] 변경명",법률,TEST,미검증,1\r\n';
  const fd = new FormData();
  fd.append('file', new Blob([csv]), 'law.csv');
  fd.append('table', 'LAW_DB');
  const j = await (await fetch(`${base}/master/import`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd })).json();
  // 샘플 생성 과정에서 rev가 1이므로 충돌 없음 → 변경 1건
  assert.equal(j.error_count, 0);
  assert.equal(j.tables.LAW_DB.counts.update, 1);
  await api('POST', `/master/import/${j.job_id}/commit`);
  // 같은 파일(rev 1)을 다시 올리면 DB rev 2 → 버전 충돌
  const fd2 = new FormData(); fd2.append('file', new Blob([csv.replace('변경명', '또 변경')]), 'law.csv'); fd2.append('table', 'LAW_DB');
  const j2 = await (await fetch(`${base}/master/import`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd2 })).json();
  assert.match(j2.tables.LAW_DB.errors[0].message, /버전 충돌/);
});

test('백업 → 복구 왕복', async () => {
  const p = await api('POST', '/projects', { name: '복구 전 이름' });
  const b = await api('POST', '/backups');
  await api('PUT', `/projects/${p.id}`, { name: '변경된 이름' });
  await api('POST', '/backups/restore', { name: b.name });
  token = (await api('POST', '/auth/login', { username: 'admin', password: 'admin' })).token;
  const after = await api('GET', `/projects/${p.id}`);
  assert.equal(after.name, '복구 전 이름');
});
