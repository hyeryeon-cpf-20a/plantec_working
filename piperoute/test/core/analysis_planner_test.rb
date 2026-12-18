# frozen_string_literal: true

require_relative '../test_helper'

# 점 판정 + 자동 부품 계획
class AnalysisPlannerTest < Minitest::Test
  include PRTest

  LR100 = 152.4

  def test_split_collinear_edges_become_one_straight_run
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [2500, 0, 0], [4000, 0, 0]])
    r = run_engine(edges)
    assert_equal({ end: 2, pass: 2 }, node_kinds(r))
    assert_equal 1, r.analysis.runs.size
    pipes = of_kind(r, :pipe)
    assert_equal 1, pipes.size
    assert_in_delta 4000.0, pipes[0].length, 1e-9
  end

  def test_90_degree_bend_places_lr_elbow_from_vertex
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000, 2000, 0]])
    r = run_engine(edges)
    el = of_kind(r, :elbow).first
    assert_equal 'ELL90_LR', el.subtype
    assert_in_delta 90.0, el.angle, 1e-9
    assert_vec v(1000 - LR100, 0, 0), el.ports[0]
    assert_vec v(1000, LR100, 0), el.ports[1]
    lens = of_kind(r, :pipe).map(&:length).sort
    assert_in_delta 1000 - LR100, lens[0], 1e-9
    assert_in_delta 2000 - LR100, lens[1], 1e-9
  end

  def test_45_degree_uses_standard_45_elbow
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [2000, 1000, 0]])
    el = of_kind(run_engine(edges), :elbow).first
    assert_equal 'ELL45_LR', el.subtype
    assert_in_delta 63.5, el.length, 1e-9
  end

  def test_other_angle_is_cut_from_90_elbow
    a = PR::Geom.rad(30)
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000 + (1000 * Math.cos(a)), 1000 * Math.sin(a), 0]])
    el = of_kind(run_engine(edges), :elbow).first
    assert_equal 'ELL90_LR_CUT', el.subtype
    assert_in_delta 30.0, el.angle, 1e-9
    assert_in_delta LR100 * Math.tan(PR::Geom.rad(15)), el.length, 1e-9
  end

  def test_short_radius_setting
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000, 1000, 0]])
    el = of_kind(run_engine(edges, settings: settings(elbow_radius: :sr)), :elbow).first
    assert_equal 'ELL90_SR', el.subtype
    assert_in_delta 101.6, el.length, 1e-9
  end

  def test_size_change_places_reducer_into_small_side_owned_by_big_line
    edges = [edge('big', [0, 0, 0], [1000, 0, 0], 'size' => 100, 'line_no' => 'BIG'),
             edge('small', [1000, 0, 0], [2000, 0, 0], 'size' => 50, 'line_no' => 'SMALL')]
    r = run_engine(edges)
    red = of_kind(r, :reducer).first
    assert_equal 'RED_CON', red.subtype
    assert_equal [100, 50], [red.size1, red.size2]
    assert_equal 'N:BIG', red.line_key
    assert_vec v(1000, 0, 0), red.ports[0]
    assert_vec v(1101.6, 0, 0), red.ports[1]
    small_pipe = of_kind(r, :pipe).find { |p| p.size1 == 50 }
    assert_in_delta 1000 - 101.6, small_pipe.length, 1e-9
  end

  def test_eccentric_reducer_setting_but_vertical_stays_concentric
    st = settings(reducer_type: :ecc)
    horiz = [edge('b', [0, 0, 0], [1000, 0, 0]), edge('s', [1000, 0, 0], [2000, 0, 0], 'size' => 50)]
    assert_equal 'RED_ECC_FOT', of_kind(run_engine(horiz, settings: st), :reducer).first.subtype
    vert = [edge('b', [0, 0, 0], [0, 0, 1000]), edge('s', [0, 0, 1000], [0, 0, 2000], 'size' => 50)]
    assert_equal 'RED_CON', of_kind(run_engine(vert, settings: st), :reducer).first.subtype
  end

  def test_bend_with_size_change_big_elbow_then_reducer
    edges = [edge('b', [0, 0, 0], [1000, 0, 0], 'size' => 100), edge('s', [1000, 0, 0], [1000, 1000, 0], 'size' => 50)]
    r = run_engine(edges)
    el = of_kind(r, :elbow).first
    red = of_kind(r, :reducer).first
    assert_equal 100, el.size1
    assert_vec el.ports[1], red.ports[0]
    assert_vec v(1000, LR100 + 101.6, 0), red.ports[1]
    small_pipe = of_kind(r, :pipe).find { |p| p.size1 == 50 }
    assert_in_delta 1000 - LR100 - 101.6, small_pipe.length, 1e-9
  end

  def test_tee_across_lines_header_owns_tee_and_branch_starts_at_tee_end
    edges = [edge('h1', [0, 0, 0], [1000, 0, 0], 'line_no' => 'HDR'),
             edge('h2', [1000, 0, 0], [2000, 0, 0], 'line_no' => 'HDR'),
             edge('b', [1000, 0, 0], [1000, 0, 1500], 'line_no' => 'BR', 'size' => 50)]
    r = run_engine(edges)
    tee = of_kind(r, :tee).first
    assert_equal 'TEE_RED', tee.subtype
    assert_equal 'N:HDR', tee.line_key
    assert_vec v(1000, 0, 104.8), tee.ports[2]
    br_pipe = of_kind(r, :pipe).find { |p| p.line_key == 'N:BR' }
    assert_vec tee.ports[2], br_pipe.ports[0]
    assert_in_delta 1500 - 104.8, br_pipe.length, 1e-9
    assert_equal 2, of_kind(r, :pipe).count { |p| p.line_key == 'N:HDR' }
  end

  def test_equal_tee_within_same_line
    edges = [edge('h1', [0, 0, 0], [1000, 0, 0]), edge('h2', [1000, 0, 0], [2000, 0, 0]),
             edge('b', [1000, 0, 0], [1000, 1000, 0])]
    assert_equal 'TEE_EQ', of_kind(run_engine(edges), :tee).first.subtype
  end

  def test_error_nodes
    four = [[1000, 0, 0], [-1000, 0, 0], [0, 1000, 0], [0, -1000, 0]].map.with_index { |p, i| edge("e#{i}", [0, 0, 0], p) }
    assert_includes issue_kinds(run_engine(four)), :degree

    over = polyline('a', [[0, 0, 0], [1000, 0, 0], [0, 500, 0]])
    assert_includes issue_kinds(run_engine(over)), :bend_over_90

    lateral = [edge('h1', [0, 0, 0], [1000, 0, 0]), edge('h2', [1000, 0, 0], [2000, 0, 0]),
               edge('b', [1000, 0, 0], [2000, 1000, 0])]
    assert_includes issue_kinds(run_engine(lateral)), :tee_lateral

    y = [edge('a', [0, 0, 0], [1000, 0, 0]), edge('b', [0, 0, 0], [-500, 866, 0]), edge('c', [0, 0, 0], [-500, -866, 0])]
    assert_includes issue_kinds(run_engine(y)), :tee_no_straight

    bigger = [edge('h1', [0, 0, 0], [1000, 0, 0], 'size' => 50), edge('h2', [1000, 0, 0], [2000, 0, 0], 'size' => 50),
              edge('b', [1000, 0, 0], [1000, 1000, 0], 'size' => 100, 'line_no' => 'B')]
    assert_includes issue_kinds(run_engine(bigger)), :tee_branch_bigger
  end

  def test_line_break_collinear_same_size_no_fitting
    edges = [edge('a', [0, 0, 0], [1000, 0, 0], 'line_no' => 'A'), edge('b', [1000, 0, 0], [2000, 0, 0], 'line_no' => 'B')]
    r = run_engine(edges)
    assert_includes node_kinds(r).keys, :line_break
    assert_equal 2, of_kind(r, :pipe).size
    assert_equal %i[pipe], r.placements.map(&:kind).uniq
  end

  def test_simple_mode_lines_split_by_connected_component
    attrs = { 'line_no' => nil, 'material' => 'CS', 'spec' => nil }
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0]], attrs) + polyline('b', [[0, 5000, 0], [1000, 5000, 0]], attrs)
    r = run_engine(edges)
    assert_equal 2, r.analysis.lines.size
    assert(r.analysis.lines.keys.all? { |k| k.start_with?('C:') })
  end

  def test_end_flanges_option_and_open_end_without_flange
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0]])
    r = run_engine(edges, settings: settings(end_flanges: true), open_end_points: [v(1000, 0, 0)])
    fl = of_kind(r, :flange)
    assert_equal 1, fl.size
    assert_vec v(0, 0, 0), fl[0].ports[0]
    assert_in_delta 1000 - 76.2, of_kind(r, :pipe).first.length, 1e-9
    assert_includes issue_kinds(r), :open_end
  end

  def test_per_end_flange_override
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0]])
    r = run_engine(edges, flange_points: { v(1000, 0, 0) => true })
    assert_equal 1, of_kind(r, :flange).size
  end

  def test_short_run_is_reported_and_pipe_skipped
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000, 200, 0], [2000, 200, 0]])
    r = run_engine(edges)
    si = r.issues.find { |i| i.kind == :short_run }
    refute_nil si
    assert_in_delta 2 * LR100, si.data[:need], 1e-9
    assert_equal 2, of_kind(r, :pipe).size
  end

  def test_close_coupled_fittings_no_pipe_no_error
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000, 2 * LR100, 0], [2000, 2 * LR100, 0]])
    r = run_engine(edges)
    refute_includes issue_kinds(r), :short_run
    assert_equal 2, of_kind(r, :pipe).size
  end
end
