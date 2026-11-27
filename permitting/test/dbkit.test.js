// db-kit 엑셀이 실제 HTTP 업로드 경로(화면의 Import 버튼과 동일)로 등록되고 판정에 쓰이는지 검증
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantec-kit-test-'));
process.env.PLANTEC_DATA_DIR = dir;
const { createApp } = await import('../server/index.js');
let server; let base; let token;
const KIT = path.join(import.meta.dirname, '..', 'db-kit');
const api = async (m, u, b) => { const r = await fetch(base + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const upload = async (file) => { const fd = new FormData(); fd.append('file', new Blob([fs.readFileSync(path.join(KIT, file))]), file); return (await fetch(`${base}/master/import`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd })).json(); };

before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  token = (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin' }) })).json()).token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('DB_Import_Template.xlsx 빈 양식 업로드', async () => {
  const j = await upload('DB_Import_Template.xlsx');
  assert.equal(j.error_count, 0);
  const { MASTER_TABLE_NAMES } = await import('../shared/schema.js');
  assert.equal(Object.keys(j.tables).length, MASTER_TABLE_NAMES.length);
});

test('DB_Sample_Data.xlsx 업로드 → 반영 → 판정·설계 도출', async () => {
  const j = await upload('DB_Sample_Data.xlsx');
  assert.equal(j.error_count, 0);
  assert.ok(!Object.keys(j.tables).some((t) => t.startsWith('CASE')));
  await api('POST', `/master/import/${j.job_id}/commit`);
  const { project_id: pid } = await api('POST', '/master/test-data', { action: 'sample-project-only' });
  const permits = await api('GET', `/projects/${pid}/permits`);
  for (const c of ['TEST-P-H2-STORE', 'TEST-P-CITY-PLAN', 'TEST-P-GAS-MFG', 'TEST-P-CHEM-PLAN']) assert.ok(permits.some((p) => p.permit_code === c), c);
  const reqs = await api('GET', `/projects/${pid}/eng/requirements`);
  assert.ok(reqs.some((r) => r.req_id === 'TEST-DR-BD-01' && r.value === 0.9));
});
