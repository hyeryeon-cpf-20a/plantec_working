// 검토 보완사항 검증: 검증 상태 필터, 판정 변수 추가, 기간 단위, 혼합물 합산
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantec-review-'));
process.env.PLANTEC_DATA_DIR = dir;
const { createApp } = await import('../server/index.js');
let server; let base; let token;
async function api(method, url, body, expectFail = false) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json();
  if (expectFail) { assert.ok(!res.ok, `${url} should fail`); return j; }
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${j.error}`);
  return j;
}
const M = (status) => ({ data_class: 'REAL', verification_status: status, source_ref: '단위 테스트 (가상)' });

before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  token = (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin' }) })).json()).token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('1. 미검증 REAL 데이터는 기본 판정 제외 + 경고, 검토용 옵션에서만 사용', async () => {
  await api('POST', '/master/FLUID_DB', { fluid_code: 'UT-A', name_ko: '가상유체', flammable: 'Y', ...M('검증 완료') });
  await api('POST', '/master/PERMIT_MASTER', { permit_code: 'UT-P', permit_name: '가상 인허가', permit_type: '신고', category: '기타', application_unit: 'SITE', ...M('검증 완료') });
  await api('POST', '/master/PERMIT_APPLICABILITY', { rule_id: 'UT-R', permit_code: 'UT-P', target_kind: 'ANY', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: 'fluid.flammable', result: '적용 대상', reason_text: '가상', ...M('미검증') });
  const p = await api('POST', '/projects', { name: '검증 필터' });
  const f = await api('POST', `/projects/${p.id}/exe/fluids`, { fluid_code: 'UT-A' });
  await api('POST', `/projects/${p.id}/exe/assets`, { asset_kind: 'EQUIPMENT', tag_no: 'E-1', fluid_id: f.id });
  let run = await api('GET', `/projects/${p.id}/exe/runs/${(await api('POST', `/projects/${p.id}/exe/determine`)).run_id}`);
  assert.ok(!run.candidates.some((c) => c.permit_code === 'UT-P'));
  assert.ok(run.run.warnings.some((w) => w.includes('판정에서 제외')));
  await api('PUT', `/projects/${p.id}`, { allow_unverified: 1 });
  run = await api('GET', `/projects/${p.id}/exe/runs/${(await api('POST', `/projects/${p.id}/exe/determine`)).run_id}`);
  const c = run.candidates.find((x) => x.permit_code === 'UT-P');
  assert.equal(c.status, '적용 대상');
  assert.equal(c.data_class, 'UNVERIFIED');
  assert.ok(run.run.warnings.some((w) => w.includes('검증 전 데이터 포함')));
  const meta = await api('GET', '/master/meta');
  assert.equal(meta.unverified.PERMIT_APPLICABILITY, 1);
});

test('10. 판정 변수 추가: 이름 검증, 입력값 검증, 조건식 사용', async () => {
  await api('POST', '/master/VARIABLE_DEF', { var_name: 'design_pressure', target: 'ASSET', label: 'x', data_type: 'num', ...M('검증 완료') }, true);   // 기본 변수명과 중복
  await api('POST', '/master/VARIABLE_DEF', { var_name: 'Bad-Name', target: 'ASSET', label: 'x', data_type: 'num', ...M('검증 완료') }, true);
  await api('POST', '/master/VARIABLE_DEF', { var_name: 'ut_zone', target: 'EQUIPMENT', label: '가상 구역', data_type: 'enum', ...M('검증 완료') }, true); // 허용값 누락
  await api('POST', '/master/VARIABLE_DEF', { var_name: 'ut_zone', target: 'EQUIPMENT', label: '가상 구역', data_type: 'enum', allowed_values: 'Z1,Z2', unit: '', ...M('검증 완료') });
  const defaults = await api('GET', '/master/VARIABLE_DEF');
  for (const v of ['road_crossing', 'release_grade', 'mawp', 'vertical_clearance_m']) assert.ok(defaults.some((d) => d.var_name === v), v);
  const p = await api('POST', '/projects', { name: '변수' });
  await api('POST', `/projects/${p.id}/exe/assets`, { asset_kind: 'EQUIPMENT', tag_no: 'E-9', ext: { ut_zone: 'Z9' } }, true);   // 허용값 아님
  const a = await api('POST', `/projects/${p.id}/exe/assets`, { asset_kind: 'EQUIPMENT', tag_no: 'E-2', ext: { ut_zone: 'Z2', mawp: '2.5' } });
  const t = await api('POST', '/master/rule-test', { expr: "asset.ut_zone == 'Z2' and asset.mawp > 2", project_id: p.id, asset_id: a.id });
  assert.equal(t.value, true);
});

test('9. 기간 단위: 개월 / 영업일은 DAY 단위만', async () => {
  await api('POST', '/master/PERMIT_DEADLINE', { deadline_id: 'UT-DL', permit_code: 'UT-P', milestone: 'START', offset_days: 1, offset_unit: 'MONTH', direction: 'BEFORE', day_type: 'BUSINESS', requirement_kind: 'SUBMIT', ...M('검증 완료') }, true);
  await api('POST', '/master/PERMIT_DEADLINE', { deadline_id: 'UT-DL', permit_code: 'UT-P', milestone: 'START', offset_days: 1, offset_unit: 'MONTH', direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...M('검증 완료') });
  await api('POST', '/master/PERMIT_APPLICABILITY', { rule_id: 'UT-R', permit_code: 'UT-P', target_kind: 'ANY', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: 'fluid.flammable', result: '적용 대상', reason_text: '가상', ...M('검증 완료'), _rev: 1 });
  const p = await api('POST', '/projects', { name: '개월' });
  const f = await api('POST', `/projects/${p.id}/exe/fluids`, { fluid_code: 'UT-A' });
  const a = await api('POST', `/projects/${p.id}/exe/assets`, { asset_kind: 'EQUIPMENT', tag_no: 'E-1', fluid_id: f.id });
  await api('POST', `/projects/${p.id}/wps`, { name: 'WP', start_date: '2027-03-31', asset_ids: [a.id] });
  const { run_id: rid } = await api('POST', `/projects/${p.id}/exe/determine`);
  const run = await api('GET', `/projects/${p.id}/exe/runs/${rid}`);
  await api('POST', `/projects/${p.id}/exe/runs/${rid}/apply`, { candidate_ids: run.candidates.filter((c) => c.permit_code === 'UT-P').map((c) => c.id) });
  const permit = (await api('GET', `/projects/${p.id}/permits`)).find((x) => x.permit_code === 'UT-P');
  assert.equal(permit.legal_deadline, '2027-02-28');   // 3/31 − 1개월 → 2월 말일 보정
});
