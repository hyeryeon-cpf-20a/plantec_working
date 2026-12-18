# frozen_string_literal: true

require_relative '../test_helper'

# 중심선 검사 항목
class InspectorTest < Minitest::Test
  include PRTest

  def test_near_miss_gap
    edges = [edge('a', [0, 0, 0], [1000, 0, 0]), edge('b', [1005, 0, 0], [2000, 0, 0])]
    r = run_engine(edges)
    nm = r.issues.select { |i| i.kind == :near_miss }
    assert_equal 2, nm.size
    assert_in_delta 5.0, nm.first.data[:distance], 1e-9
  end

  def test_end_touching_middle_of_edge_without_split
    edges = [edge('h', [0, 0, 0], [2000, 0, 0]), edge('b', [1000, 0, 0], [1000, 1000, 0], 'line_no' => 'B')]
    nm = run_engine(edges).issues.find { |i| i.kind == :near_miss }
    assert_match(/선 나누기/, nm.message)
  end

  def test_gap_beyond_tolerance_not_reported
    edges = [edge('a', [0, 0, 0], [1000, 0, 0]), edge('b', [1020, 0, 0], [2000, 0, 0])]
    refute_includes issue_kinds(run_engine(edges)), :near_miss
    assert_includes issue_kinds(run_engine(edges, settings: settings(near_tol: 25.0))), :near_miss
  end

  def test_points_within_merge_tol_are_connected
    edges = [edge('a', [0, 0, 0], [1000, 0, 0]), edge('b', [1000.005, 0, 0], [1000, 1000, 0])]
    r = run_engine(edges)
    assert_equal 1, of_kind(r, :elbow).size
    refute_includes issue_kinds(r), :near_miss
  end

  def test_small_bend_warning
    a = PR::Geom.rad(2)
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000 + (3000 * Math.cos(a)), 3000 * Math.sin(a), 0]])
    si = run_engine(edges).issues.find { |i| i.kind == :small_bend }
    refute_nil si
    assert_equal :warning, si.severity
  end

  def test_pass_point_deviation_accumulation_warned
    # 0.4°씩 같은 방향으로 꺾인 점 20개 → 각각은 일직선으로 보이지만 모이면 큰 휨
    pts = [[0.0, 0.0, 0.0]]
    ang = 0.0
    20.times do
      ang += PR::Geom.rad(0.4)
      last = pts.last
      pts << [last[0] + (500 * Math.cos(ang)), last[1] + (500 * Math.sin(ang)), 0.0]
    end
    assert_includes issue_kinds(run_engine(polyline('a', pts))), :pass_deviation
  end

  def test_curve_unset_size_mismatch_zero_dup
    edges = [edge('c', [0, 0, 0], [1000, 0, 0], {}, curve: true),
             edge('m', [1000, 0, 0], [2000, 0, 0], 'line_no_size' => 80),
             edge('z', [2000, 0, 0], [2000, 0, 0]),
             edge('d', [1000, 0, 0], [2000, 0, 0])]
    unset = [edge('u', [5000, 0, 0], [6000, 0, 0], 'size' => nil)]
    kinds = issue_kinds(run_engine(edges, unset: unset))
    %i[curve size_mismatch zero_length duplicate unset].each { |k| assert_includes kinds, k }
  end

  def test_issues_sorted_errors_first
    edges = [edge('c', [0, 0, 0], [1000, 0, 0], {}, curve: true)]
    r = run_engine(edges, unset: [edge('u', [5000, 0, 0], [6000, 0, 0], 'size' => nil)])
    assert_equal :error, r.issues.first.severity
    assert_equal :warning, r.issues.last.severity
  end
end
