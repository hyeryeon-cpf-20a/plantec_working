# frozen_string_literal: true

require_relative '../test_helper'

class GeneratorTest < Minitest::Test
  include PRTest
  G = PR::Gen

  def setup
    @n = 0
    @project = project_settings
  end

  def gen
    G::Generator.new(db: company_db, project: @project, settings: PR::EngineSettings.new,
                     uid_gen: -> { "L-#{@n += 1}" }, run_id_gen: -> { "R-#{@n += 1}" })
  end

  def header(attrs)
    [edge('h0', [0, 0, 0], [4000, 0, 0], attrs), edge('h1', [4000, 0, 0], [8000, 0, 0], attrs)]
  end

  CW = { 'line_no' => '6"-CW-101-A1', 'size' => nil, 'spec' => nil }.freeze
  BR = { 'line_no' => '4"-CW-102-A1', 'size' => nil, 'spec' => nil }.freeze

  def tee_model
    header(CW) + [edge('b0', [4000, 0, 0], [4000, 3000, 0], BR), edge('b1', [4000, 3000, 0], [6000, 3000, 0], BR)]
  end

  def test_lines_named_by_line_number_with_fluid
    plan = gen.run(tee_model)
    assert_equal ['4"-CW-102-A1', '6"-CW-101-A1'], plan.lines.map(&:name).sort
    assert(plan.lines.all? { |l| l.fluid == 'CW' && !l.simple })
    hdr = plan.lines.find { |l| l.name.start_with?('6') }
    assert(hdr.parts.any? { |p| p.attrs['kind'] == 'TEE' }, '티는 헤더 라인 소속')
    br = plan.lines.find { |l| l.name.start_with?('4') }
    refute(br.parts.any? { |p| p.attrs['kind'] == 'TEE' })
    assert_in_delta 8000.0, hdr.centerline_mm, 1e-9
    assert_equal %w[h0 h1 b0 b1].sort, plan.edge_attrs.keys.sort
    assert(plan.edge_attrs.values.all? { |a| a['run_id'] && a['line_uid'] })
    assert_empty plan.errors.map(&:message)
  end

  def test_simple_mode_names_and_keeps_name
    simple = { 'line_no' => nil, 'size' => 50, 'spec' => nil, 'material' => 'A106B' }
    es = [edge('s0', [0, 0, 0], [2000, 0, 0], simple), edge('s1', [2000, 0, 0], [2000, 2000, 0], simple)]
    plan = gen.run(es)
    l = plan.lines.first
    assert_equal 'LINE-001', l.name
    assert l.simple
    assert_nil l.fluid
    assert plan.project_changed
    # 재생성: 선에 uid가 써졌고 옛 그룹이 있으면 이름 유지
    es2 = es.map { |e| e.dup.tap { |c| c.attrs = e.attrs.merge(plan.edge_attrs[e.id]) } }
    old = G::Existing.new(uid: l.uid, line_no: nil, name: 'LINE-001')
    plan2 = gen.run(es2, existing: [old])
    assert_equal 'LINE-001', plan2.lines.first.name
    assert_equal [old], plan2.replaced
    refute plan2.project_changed
    # 라인번호를 나중에 넣으면 그 이름·유체 그룹으로
    es3 = es2.map { |e| e.dup.tap { |c| c.attrs = e.attrs.merge('line_no' => '2"-HW-201-A1', 'size' => nil) } }
    plan3 = gen.run(es3, existing: [old])
    assert_equal '2"-HW-201-A1', plan3.lines.first.name
    assert_equal 'HW', plan3.lines.first.fluid
    assert_equal l.uid, plan3.lines.first.uid
    assert_equal [old], plan3.replaced
  end

  def test_records_follow_their_line_and_lost_stays_home
    plan = gen.run(tee_model)
    es = tee_model.map { |e| e.dup.tap { |c| c.attrs = e.attrs.merge(plan.edge_attrs[e.id]) } }
    hdr = plan.lines.find { |l| l.name.start_with?('6') }
    rid = plan.edge_attrs['h0']['run_id']
    gate = { 'id' => 'P-1', 'type' => 'GATE', 'anchor' => { 'run' => rid, 'pos' => [4000, 0, 0], 'far' => [0, 0, 0] }, 'dist' => 2000 }
    ghost = { 'id' => 'P-2', 'type' => 'GATE', 'anchor' => { 'run' => 'R-gone', 'pos' => [0, 9000, 0] }, 'dist' => 100 }
    old_lost = { 'id' => 'P-3', 'type' => 'BALL', 'lost_reason' => '예전' }
    ex = G::Existing.new(uid: hdr.uid, line_no: hdr.name, name: hdr.name, records: [gate, ghost], lost: [old_lost])
    plan2 = gen.run(es, existing: [ex])
    h2 = plan2.lines.find { |l| l.name.start_with?('6') }
    assert_equal ['P-1'], h2.records.map { |r| r['id'] }
    assert_equal %w[P-2 P-3], h2.lost.map { |r| r['id'] }.sort
    v = h2.parts.find { |p| p.attrs['kind'] == 'VALVE' }
    assert_equal 'P-1', v.attrs['record_id']
    assert_equal h2.name, v.attrs['line_no']
  end

  def test_unknown_spec_reports_issue
    bad = { 'line_no' => '4"-CW-103-ZZ', 'size' => nil, 'spec' => nil }
    plan = gen.run([edge('x', [0, 0, 0], [1000, 0, 0], bad)])
    assert_includes plan.issues.map(&:kind), :spec_error
  end
end
