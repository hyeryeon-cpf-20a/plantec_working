// Rule_Engine_Guide.md 의 조건식 예시가 실제 엔진에서 파싱·평가되는지 검증
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, test as t3, evaluate } from '../shared/expr.js';

const EXAMPLES = [
  'asset.design_pressure >= 1', 'asset.design_pressure <= 1', 'asset.design_pressure > 1', 'asset.design_pressure < 1',
  "asset.pipe_install == '지하매설'", "fluid.code in ['NH3', 'H2']", "asset.roles contains '저장'", "fluid.gas_class contains '독성'", 'agg.storage_kg / 1000',
  '(fluid.flammable or fluid.toxic) and asset.design_pressure >= 1', "fluid.toxic and not (asset.install_env == '실외')",
  "fluid.code in ['NH3', 'CL2'] and (agg.storage_kg >= 1000 or agg.handling_kg >= 1000)", 'exists(asset.capacity) and asset.capacity >= 1',
  'not exists(asset.design_pressure)', 'coalesce(asset.op_pressure, pf.op_pressure)', 'if(asset.storage_kg < 1000, 8, 12)', 'max(10, asset.storage_kg / 1000)',
  'round(asset.design_pressure * 1.5, 2)', '4 * cbrt(asset.storage_kg)', 'asset.design_pressure > 0.1 and asset.design_pressure < 1',
  'pf.concentration >= 25', 'agg.max_concentration >= 25', 'pf.mixture == false or pf.concentration >= 25',
  'agg.storage_kg >= 1000 and agg.storage_kg < 10000', 'agg.storage_kg >= 10000', 'fluid.toxic and agg.storage_kg >= 20000',
  "fluid.code == 'NH3' and agg.max_design_pressure >= 1", "fluid.chem_class contains '사고대비물질' and agg.storage_kg >= 10000",
  'asset.capacity < 0.04', "asset.change_type in ['증설', '변경'] and asset.existing_permit_codes contains 'P-GAS-MFG'",
  "asset.pipe_install == '지하매설' and asset.inside_site == false", 'if(asset.design_pressure >= 10, 15, if(asset.design_pressure >= 1, 10, 8))',
  'if(asset.storage_kg < 1000, 8, round(12 + 4 * cbrt(asset.storage_kg / 10000), 1))', "asset.kind == 'LINE'", "agg.kinds contains 'LINE'",
  'coalesce(asset.mawp, asset.design_pressure) >= 1', 'exists(asset.pressure_at_ref_temp) and asset.pressure_at_ref_temp >= 10', 'exists(asset.mawp) and asset.mawp >= 1',
  "comp_kg('NH3', 'storage') >= 10000", "comp_pct('NH3') >= 25", "ratio_sum('storage', 'NH3', 20000, 'H2', 5000) >= 1",
  "not (asset.release_grade == '2차' and asset.ventilation_type == '자연환기' and asset.dilution_degree == '고희석')",
  "fluid.flammable and asset.release_grade in ['연속', '1차']", 'asset.protection_plate == true', 'asset.protective_wall == true',
  "asset.pipe_install == '지하매설' and asset.rail_crossing == true", "asset.utility_relation in ['교차', '평행 및 교차']", 'asset.road_crossing == false',
  'round(if(asset.storage_kg < 1000, 8, if(asset.storage_kg < 10000, 12, 12 + 4 * cbrt(asset.storage_kg / 10000))), 1)', 'project.industrial_complex == true',
];

test('가이드 조건식 예시 전체 구문 통과', () => {
  for (const e of EXAMPLES) assert.equal(validate(e), null, e);
});

test('가이드 설명과 동일한 평가 결과', () => {
  assert.equal(t3('fluid.toxic and agg.storage_kg >= 20000', { fluid: { toxic: true } }).result, 'UNKNOWN');   // 값 없음 → 추가 정보 필요
  assert.equal(t3('fluid.toxic or agg.storage_kg >= 20000', { fluid: { toxic: true } }).result, 'TRUE');
  assert.equal(t3('fluid.toxic and agg.storage_kg >= 20000', { fluid: { toxic: false } }).result, 'FALSE');
  assert.equal(t3('storage_kg >= 1000', { agg: { storage_kg: 5000 } }).result, 'UNKNOWN');                     // 접두어 없는 실수
  assert.equal(t3('pf.mixture == false or pf.concentration >= 25', { pf: { mixture: false } }).result, 'TRUE');
  assert.equal(evaluate('if(asset.design_pressure >= 10, 15, if(asset.design_pressure >= 1, 10, 8))', { asset: { design_pressure: 9.5 } }).value, 10);
  assert.equal(evaluate('if(asset.storage_kg < 1000, 8, 12)', { asset: {} }).missing[0], 'asset.storage_kg');
  assert.ok(validate('asset.pipe_install == 지하매설'));  // 따옴표 없음 → 구문 오류
  // 불완전 합산: 결과가 좌우될 때만 UNKNOWN
  const fn = { comp_kg: (_a, note) => { note('V-1 부피 단위'); return 100; } };
  assert.equal(t3("comp_kg('H2', 'storage') >= 5000", { __fn: fn }).result, 'UNKNOWN');
  assert.equal(t3("fluid.toxic and comp_kg('H2', 'storage') >= 5000", { fluid: { toxic: false }, __fn: fn }).result, 'FALSE');
  assert.equal(t3("comp_kg('H2', 'storage') >= 50", { __fn: fn }).result, 'TRUE');
});
