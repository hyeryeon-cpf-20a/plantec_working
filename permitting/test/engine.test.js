import { test } from 'node:test';
import assert from 'node:assert/strict';
import { test as t3, validate, variablesOf } from '../shared/expr.js';
import { addBusinessDays, addDays } from '../shared/dates.js';

test('3치 논리: 누락 정보는 UNKNOWN (비대상 아님)', () => {
  assert.equal(t3('fluid.toxic and agg.storage_kg >= 1000', { fluid: { toxic: true } }).result, 'UNKNOWN');
  assert.equal(t3('fluid.toxic and agg.storage_kg >= 1000', { fluid: { toxic: false } }).result, 'FALSE');
  assert.equal(t3('fluid.toxic or agg.storage_kg >= 1000', { fluid: { toxic: true } }).result, 'TRUE');
  assert.deepEqual(t3('agg.storage_kg >= 1000', {}).missing, ['agg.storage_kg']);
  assert.equal(t3("asset.roles contains '저장'", { asset: { roles: ['제조', '저장'] } }).result, 'TRUE');
  assert.equal(t3("fluid.code in ['NH3','H2']", { fluid: { code: 'h2' } }).result, 'TRUE');
  assert.equal(t3("fluid.code not in ['NH3']", { fluid: { code: 'H2' } }).result, 'TRUE');
  assert.equal(t3('not exists(asset.capacity)', { asset: {} }).result, 'TRUE');
  assert.equal(t3('max(10, asset.storage_kg / 1000 * 1.2) > 20', { asset: { storage_kg: 25000 } }).result, 'TRUE');
});

test('조건식 구문 검증', () => {
  assert.equal(validate('a.b >= 1 and (c or d)'), null);
  assert.ok(validate('a.b >= '));
  assert.ok(validate('foo(1)'));
  assert.deepEqual(variablesOf('a.b > 1 and exists(c.d)').sort(), ['a.b', 'c.d']);
});

test('영업일/달력일 계산', () => {
  // 2027-04-15(목) 기준 5영업일 전 = 2027-04-08(목)
  assert.equal(addBusinessDays('2027-04-15', -5), '2027-04-08');
  // 공휴일 반영
  assert.equal(addBusinessDays('2027-04-15', -5, new Set(['2027-04-12'])), '2027-04-07');
  assert.equal(addDays('2027-03-01', -30, 'CALENDAR'), '2027-01-30');
});
