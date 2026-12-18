# frozen_string_literal: true

require_relative '../test_helper'

# 설계안 6.0: 선택한 선에서 연결된 선 따라가기 + 미설정 선 분류
class CollectorTest < Minitest::Test
  include PRTest

  UNSET = { 'size' => nil, 'spec' => nil, 'line_no' => nil }.freeze

  def collect(edges, start_ids)
    topo = PR::Graph::ListTopology.new(edges)
    col = PR::Graph::Collector.new(topo)
    [col, col.collect(edges.select { |e| start_ids.include?(e.id) })]
  end

  def test_all_set_connected_are_collected_from_one_selected_edge
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [1000, 1000, 0], [2000, 1000, 0]])
    _, r = collect(edges, ['a0'])
    assert_equal %w[a0 a1 a2], r.included.map(&:id).sort
    assert r.all_set?
  end

  def test_unset_free_edge_in_middle_is_reported_and_traversal_continues
    edges = [edge('s1', [0, 0, 0], [1000, 0, 0]),
             edge('u1', [1000, 0, 0], [2000, 0, 0], UNSET),
             edge('s2', [2000, 0, 0], [3000, 0, 0])]
    col, r = collect(edges, ['s1'])
    assert_equal %w[s1 s2], r.included.map(&:id).sort
    assert_equal ['u1'], r.unset.map(&:id)
    refute r.all_set?
    assert_in_delta 1000.0, r.unset_length, 1e-9
    assert_equal 2, r.boundary_keys.size # 끊기는 두 점
    sug = col.suggest(r)
    assert_equal 100, sug['u1']['size']
    assert_equal 'L1', sug['u1']['line_no']
  end

  def test_unset_face_edges_are_ignored_and_not_traversed
    edges = [edge('s1', [0, 0, 0], [1000, 0, 0]),
             edge('wall', [1000, 0, 0], [1000, 0, 3000], UNSET, on_face: true),
             edge('beyond', [1000, 0, 3000], [2000, 0, 3000])] # 벽 너머의 다른 배관
    _, r = collect(edges, ['s1'])
    assert_equal ['s1'], r.included.map(&:id)
    assert_equal ['wall'], r.ignored.map(&:id)
    assert_empty r.unset
  end

  def test_hidden_unset_edges_are_ignored
    edges = [edge('s1', [0, 0, 0], [1000, 0, 0]),
             edge('h', [1000, 0, 0], [1000, 500, 0], UNSET, hidden: true)]
    _, r = collect(edges, ['s1'])
    assert_equal ['h'], r.ignored.map(&:id)
  end

  def test_set_edge_on_face_is_still_included
    edges = [edge('s1', [0, 0, 0], [1000, 0, 0], {}, on_face: true),
             edge('s2', [1000, 0, 0], [1000, 1000, 0], {}, on_face: true)]
    _, r = collect(edges, ['s1'])
    assert_equal %w[s1 s2], r.included.map(&:id).sort
  end

  def test_partially_set_edge_on_face_is_unset_not_ignored
    edges = [edge('s1', [0, 0, 0], [1000, 0, 0]),
             edge('p', [1000, 0, 0], [2000, 0, 0], { 'spec' => nil }, on_face: true)]
    _, r = collect(edges, ['s1'])
    assert_equal ['p'], r.unset.map(&:id)
  end

  def test_unconnected_edges_are_not_collected
    edges = [edge('s1', [0, 0, 0], [1000, 0, 0]), edge('far', [5000, 0, 0], [6000, 0, 0])]
    _, r = collect(edges, ['s1'])
    assert_equal ['s1'], r.included.map(&:id)
  end

  def test_branches_beyond_tee_are_collected
    edges = [edge('h1', [0, 0, 0], [1000, 0, 0]), edge('h2', [1000, 0, 0], [2000, 0, 0]),
             edge('b1', [1000, 0, 0], [1000, 1000, 0], 'line_no' => 'L2', 'size' => 50)]
    _, r = collect(edges, ['b1'])
    assert_equal %w[b1 h1 h2], r.included.map(&:id).sort
  end
end
