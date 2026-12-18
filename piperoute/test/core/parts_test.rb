# frozen_string_literal: true

require_relative '../test_helper'

class PartsTest < Minitest::Test
  include PRTest

  CS = { 'class_id' => 'CS150-SCH40', 'size' => 100, 'line_no' => '4"-CW-101-A1' }.freeze

  def build(edges, records: [], settings: PR::EngineSettings.new)
    dims = PR::DB::DbDims.new(company_db)
    r = PR::Engine.run(edges, dims: dims, settings: settings, records: records, id_gen: -> { 'R-x' })
    pb = PR::Build::PartBuilder.new(company_db, settings, line_info: ->(k) { { name: k.sub(/\A\w:/, ''), fluid: 'CW', uid: 'L-1' } })
    [r, pb.build(r.placements)]
  end

  def l_path(attrs = CS)
    [edge('a', [0, 0, 0], [3000, 0, 0], attrs), edge('b', [3000, 0, 0], [3000, 2000, 0], attrs),
     edge('c', [3000, 2000, 0], [3000, 2000, 1500], attrs)]
  end

  def test_every_part_has_spec_and_attrs
    r, parts = build(l_path, records: [{ 'id' => 'G', 'type' => 'GATE', 'anchor' => { 'pos' => [0, 0, 0], 'far' => [3000, 0, 0] }, 'dist' => 1500 }])
    assert_empty r.errors.map(&:message)
    assert_equal r.placements.size, parts.size
    kinds = parts.map { |p| p.attrs['kind'] }.tally
    assert_equal({ 'PIPE' => 4, 'ELL' => 2, 'FLG' => 2, 'GSK' => 2, 'VALVE' => 1 }, kinds)
    parts.each do |p|
      assert_in_delta 1.0, p.xaxis.length, 1e-12
      assert_in_delta 0.0, p.xaxis.dot(p.yaxis), 1e-12
      assert_vec p.xaxis.cross(p.yaxis), p.zaxis, 1e-12
      assert_equal '4"-CW-101-A1', p.attrs['line_no']
      assert_equal 'A106B', p.attrs['material']
      bodies = PR::Mesh::Shapes.build(p.shape, p.params)
      bodies.each { |b| assert b.closed?, "#{p.def_key} 닫힘" }
    end
  end

  def test_pipe_weight_and_cut_length
    _, parts = build(l_path)
    pipe = parts.find { |p| p.attrs['kind'] == 'PIPE' && p.origin.y.abs < 1e-9 && p.origin.z.abs < 1e-9 }
    # 3000 - 152.4(엘보 A)  (시작 끝은 열린 끝)
    assert_in_delta 3000 - 152.4, pipe.attrs['length'], 1e-9
    assert_in_delta pipe.attrs['length'], pipe.attrs['cut_length'], 1e-9 # 맞대기 용접 = 삽입 없음
    assert_in_delta 16.08, pipe.attrs['unit_wt'], 0.01
    assert_in_delta 16.08 * (3000 - 152.4) / 1000.0, pipe.attrs['wt'], 0.05
    assert_equal '계산', pipe.attrs['wt_src']
    assert_in_delta (3000 - 152.4) / 1000.0, pipe.scale_x, 1e-12
    assert_equal 6.0, pipe.attrs['stock_m']
  end

  def test_elbow_estimate_and_shared_key
    _, parts = build(l_path)
    elbows = parts.select { |p| p.attrs['kind'] == 'ELL' }
    assert_equal 1, elbows.map(&:def_key).uniq.size # 같은 엘보 = 같은 정의
    e = elbows.first
    assert_equal '추정', e.attrs['wt_src']
    assert_in_delta 16.08 * 152.4 * Math::PI / 2 / 1000.0, e.attrs['wt'], 0.05
    assert_equal '90° LR 엘보', e.attrs['desc']
    assert_equal 'A234 WPB', e.attrs['part_material']
  end

  def test_valve_without_weight_is_flagged
    _, parts = build(l_path, records: [{ 'id' => 'G', 'type' => 'GATE', 'anchor' => { 'pos' => [0, 0, 0], 'far' => [3000, 0, 0] }, 'dist' => 1500 }])
    v = parts.find { |p| p.attrs['kind'] == 'VALVE' }
    assert_equal '미포함', v.attrs['wt_src']
    assert_equal 'G', v.attrs['record_id']
    assert_equal :valve, v.category
    assert_vec V[0, 0, 1], v.zaxis
    g = parts.find { |p| p.attrs['kind'] == 'GSK' }
    assert_equal 8, g.attrs['bolt_n']
    f = parts.find { |p| p.attrs['kind'] == 'FLG' }
    assert_equal '추정', f.attrs['wt_src']
    assert_operator f.attrs['wt'], :>, 3.0 # 4" 150# WN 약 7 kg
    assert_operator f.attrs['wt'], :<, 12.0
  end

  def test_eccentric_reducer_frame_up
    es = [edge('a', [0, 0, 0], [1000, 0, 0], CS.merge('size' => 150)), edge('b', [1000, 0, 0], [2000, 0, 0], CS)]
    _, parts = build(es, settings: PR::EngineSettings.new(reducer_type: :ecc))
    red = parts.find { |p| p.attrs['kind'] == 'RED' }
    assert_vec V[0, 0, 1], red.zaxis
    assert_equal '편심 리듀서(FOT)', red.attrs['desc']
    assert_equal '6"(150A)×4"(100A)', red.attrs['size_text']
  end

  def test_detail_level_changes_key_and_segments
    _, simple = build(l_path)
    _, detailed = build(l_path, settings: PR::EngineSettings.new(detail: 'detailed'))
    refute_equal simple.first.def_key, detailed.first.def_key
    assert_equal 32, detailed.first.params[:segs]
  end
end
