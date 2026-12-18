# frozen_string_literal: true

require_relative '../test_helper'

# 라인번호 해석 + 프로젝트 설정 + 사양 해석(Resolver)
class ProjectTest < Minitest::Test
  include PRTest
  P = PR::Project

  def fmt(**kw) = P::LineNumberFormat.new(**kw)

  # ---------------- 사이즈 표기 ----------------
  def test_size_text_variants
    db = company_db
    { '4"' => 100, '4' => 100, '1-1/2"' => 40, '1.1/2"' => 40, '1 1/2"' => 40, '1/2"' => 15, '3/4' => 20, '1.5"' => 40,
      '100A' => 100, 'DN150' => 150, 'd110' => 100, '24"' => 600 }.each do |txt, dn|
      assert_equal dn, P::SizeText.parse(txt, db), txt
    end
    assert_nil P::SizeText.parse('7"', db)
    assert_equal 100, P::SizeText.parse('100', db, style: :a)
    assert_equal '1-1/2"', P::SizeText.format(40, db)
    assert_equal '40A', P::SizeText.format(40, db, style: :a)
  end

  # ---------------- 라인번호 ----------------
  def test_parse_default_format
    r = fmt.parse('4"-CW-101-A1', company_db)
    assert r.ok
    assert_equal [100, 'CW', '101', 'A1'], [r.size, r.fluid, r.seq, r.spec]
  end

  def test_parse_fractional_inch_with_dash_separator
    r = fmt.parse('1-1/2"-IA-205-B1', company_db)
    assert r.ok, r.error
    assert_equal 40, r.size
    assert_equal 'IA', r.fluid
  end

  def test_parse_a_style_and_other_order_and_separator
    f = fmt(separator: '_', fields: %w[fluid size seq spec], size_style: :a)
    r = f.parse('CW_100_101_A1', company_db)
    assert r.ok, r.error
    assert_equal 100, r.size
    f2 = fmt(separator: '-', fields: %w[area fluid seq size spec], size_style: :a)
    r2 = f2.parse('U1-CW-0001-150A-K1', company_db)
    assert r2.ok, r2.error
    assert_equal [150, 'U1'], [r2.size, r2.parts['area']]
  end

  def test_parse_errors_are_korean
    assert_match(/형식이 맞지 않습니다/, fmt.parse('4"-CW-101', company_db).error)
    assert_match(/사이즈 '7"'/, fmt.parse('7"-CW-101-A1', company_db).error)
    assert_match(/빈 항목/, fmt.parse('4"--101-A1', company_db).error)
  end

  def test_build_line_number
    assert_equal '1-1/2"-CW-101-A1', fmt.build(company_db, size: 40, fluid: 'CW', seq: '101', spec: 'A1')
    assert_equal '40A-CW-101-A1', fmt(size_style: :a).build(company_db, size: 40, fluid: 'CW', seq: '101', spec: 'A1')
  end

  # ---------------- 프로젝트 설정 ----------------
  def test_template_loads
    s = project_settings
    assert_equal '냉각수', s.fluid('cw').name
    assert_equal [0, 120, 255], s.fluid('CW').color
    assert_equal 'PR-유체-CW', s.fluid('CW').tag_name
    assert_equal 'CS150-SCH40', s.class_id_for('A1', company_db)
    assert_equal 'CS150-SCH40', s.class_id_for('CS150-SCH40', company_db)
    assert_nil s.class_id_for('Z9', company_db)
    assert_empty s.validate(company_db)
  end

  def test_json_roundtrip_and_version_guard
    s = project_settings
    s.add_fluid('BR', name: '브라인', color: [10, 20, 30])
    s.next_simple_name
    t = P::ProjectSettings.from_json(s.to_json)
    assert_equal '브라인', t.fluid('BR').name
    assert_equal 1, t.seq
    assert_equal 'LINE-002', t.next_simple_name
    assert_equal s.line_format.to_h, t.line_format.to_h
    future = JSON.parse(s.to_json).merge('version' => 99)
    assert_raises(ArgumentError) { P::ProjectSettings.from_json(JSON.generate(future)) }
  end

  def test_csv_export_import_roundtrip
    s = project_settings
    csv = s.export_fluids_csv
    t = P::ProjectSettings.empty
    assert_empty t.import_fluids_csv(csv)
    assert_equal s.fluids.map(&:to_h), t.fluids.map(&:to_h)
    assert_empty t.import_spec_codes_csv(s.export_spec_codes_csv)
    assert_equal s.spec_codes.size, t.spec_codes.size
  end

  def test_csv_import_merge_and_errors
    s = project_settings
    n = s.fluids.size
    errs = s.import_fluids_csv("code,name,color\nCW,냉각수(변경),1;2;3\nXX,신규,999;0;0\n,빈코드,\n", replace: false)
    assert_equal n + 1, s.fluids.size
    assert_equal '냉각수(변경)', s.fluid('CW').name
    assert_equal 2, errs.size # 잘못된 색 + 빈 코드
    assert_match(/필수 열/, P::ProjectSettings.empty.import_spec_codes_csv("code\nA1\n").first)
  end

  def test_add_fluid_duplicate
    s = project_settings
    assert_raises(ArgumentError) { s.add_fluid('cw', name: 'x') }
  end

  # ---------------- 사양 해석 ----------------
  def resolver = P::Resolver.new(project_settings, company_db)

  def test_resolve_from_line_number
    r = resolver.resolve('line_no' => '4"-CW-101-A1')
    assert r.complete?
    assert_equal [:line, 100, 'CW', 'CS150-SCH40'], [r.mode, r.size, r.fluid, r.class_id]
    assert_nil r.unknown_fluid
  end

  def test_explicit_size_wins_and_mismatch_is_kept
    r = resolver.resolve('line_no' => '4"-CW-101-A1', 'size' => 80)
    assert_equal 80, r.size
    assert_equal 100, r.line_no_size
  end

  def test_unknown_fluid_and_unknown_spec
    r = resolver.resolve('line_no' => '2"-ZZ-001-A1')
    assert_equal 'ZZ', r.unknown_fluid
    r2 = resolver.resolve('line_no' => '2"-CW-001-Q7')
    refute r2.complete?
    assert(r2.errors.any? { |e| e.include?("'Q7'") })
  end

  def test_simple_mode_with_material_only
    r = resolver.resolve('size' => 50, 'material' => 'SPP')
    assert r.simple?
    assert_equal 'KS-SPP-10K', r.class_id
    assert r.complete?
    refute resolver.resolve('size' => 50).complete?
    refute resolver.resolve('material' => 'SPP').complete?
  end

  def test_warning_when_db_has_no_pipe_dims
    r = resolver.resolve('size' => 100, 'spec' => 'P1')
    assert r.complete?
    assert(r.warnings.any? { |w| w.include?('관 치수가 없습니다') })
  end

  def test_end_to_end_line_numbers_through_engine_with_db
    db = company_db
    res = resolver
    edges = [edge('h1', [0, 0, 0], [3000, 0, 0], 'line_no' => '6"-CW-101-A1', 'size' => nil, 'spec' => nil),
             edge('h2', [3000, 0, 0], [6000, 0, 0], 'line_no' => '6"-CW-101-A1', 'size' => nil, 'spec' => nil),
             edge('b', [3000, 0, 0], [3000, 2000, 0], 'line_no' => '4"-CW-102-A1', 'size' => nil, 'spec' => nil),
             edge('b2', [3000, 2000, 0], [5000, 2000, 0], 'line_no' => '4"-CW-102-A1', 'size' => nil, 'spec' => nil),
             edge('m', [6000, 0, 0], [6000, 0, 1500], 'line_no' => '4"-CW-101-A1', 'size' => 80, 'spec' => nil)]
    topo = PR::Graph::ListTopology.new(edges)
    col = PR::Graph::Collector.new(topo, spec_check: res.spec_check).collect([edges.first])
    assert col.all_set?
    infos = res.enrich(col.included)
    r = PR::Engine.run(infos, dims: PR::DB::DbDims.new(db), extra_issues: res.issues(infos))
    tee = of_kind(r, :tee).first
    assert_equal 'TEE_RED', tee.subtype
    assert_in_delta 130.2, tee.data[:branch_len], 1e-9 # DB의 6x4 이경 티 M
    el = of_kind(r, :elbow)
    assert_equal 2, el.size
    assert(r.issues.any? { |i| i.kind == :size_mismatch }) # 4" 라인번호에 80 지정
  end
end
