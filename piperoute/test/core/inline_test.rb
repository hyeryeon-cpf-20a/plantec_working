# frozen_string_literal: true

require_relative '../test_helper'

# 인라인 부품 배치와 재생성 때 자리 찾기 (설계 5장 시나리오)
class InlineTest < Minitest::Test
  include PRTest

  # ㄷ자 경로: A(0,0) → B(3000,0) → C(3000,2000), A 앞에 엘보를 만들기 위해 (0,-1500)에서 시작
  #   구간 R(A→B)는 양 끝이 엘보 (DN100 LR 152.4)
  def path(run_id: 'R-old1', ax: 0.0, extra_split: false)
    pts = [[ax, -1500, 0], [ax, 0, 0], [3000, 0, 0], [3000, 2000, 0]]
    edges = [edge('e0', pts[0], pts[1], 'run_id' => 'R-a'), nil, edge('e2', pts[2], pts[3], 'run_id' => 'R-c')]
    edges[1] = if extra_split
                 [edge('e1a', pts[1], [1200, 0, 0], 'run_id' => run_id), edge('e1b', [1200, 0, 0], pts[2], 'run_id' => run_id)]
               else
                 edge('e1', pts[1], pts[2], 'run_id' => run_id)
               end
    edges.flatten
  end

  def gate(dist, id: 'P-1', run: 'R-old1', pos: [0, 0, 0], far: [3000, 0, 0], **extra)
    { 'id' => id, 'type' => 'GATE', 'anchor' => { 'run' => run, 'pos' => pos, 'far' => far }, 'dist' => dist,
      'rot' => 0, 'flanged' => nil }.merge(extra.transform_keys(&:to_s))
  end

  def ids = -> { "R-new#{@n = (@n || 0) + 1}" }

  def valve(result, id = 'P-1') = result.placements.find { |p| p.kind == :valve && p.data[:record_id] == id }

  def valve_center(pl) = pl.origin + (pl.xaxis * (pl.length / 2.0))

  def test_gate_is_placed_with_flanges_and_splits_pipe
    r = run_engine(path, records: [gate(1000)], id_gen: ids)
    v = valve(r)
    refute_nil v
    assert_vec V[1000, 0, 0], valve_center(v)
    parts = r.placements.select { |p| p.data[:record_id] == 'P-1' }.map(&:kind)
    assert_equal %i[flange gasket valve gasket flange], parts
    pipes = of_kind(r, :pipe).select { |p| p.ports.all? { |q| q.y.abs < 1e-9 && q.x > 1 } }
    assert_equal 2, pipes.size
    # 직관 끝 = 플랜지 허브 끝 (정확히 일치)
    flanges = r.placements.select { |p| p.kind == :flange && p.data[:record_id] }
    hub_ends = flanges.map { |f| f.ports[1] }
    pipe_ends = pipes.flat_map(&:ports)
    hub_ends.each { |h| assert(pipe_ends.any? { |q| q.dist(h) < 1e-9 }, "허브 끝 #{h}에 직관이 닿지 않음") }
    # 길이 합 = 구간 - 엘보 2개
    total = pipes.sum(&:length) + r.placements.select { |p| p.data[:record_id] }.sum(&:length)
    assert_in_delta 3000 - (2 * 152.4), total, 1e-9
    assert_empty r.lost
    assert_equal 'R-old1', r.run_pids[r.analysis.run_of_link['e1'].id]
  end

  def test_flange_faces_point_to_valve
    r = run_engine(path, records: [gate(1000)], id_gen: ids)
    f1, f2 = r.placements.select { |p| p.kind == :flange && p.data[:record_id] }
    assert_vec V[-1, 0, 0], f1.xaxis # 앞 플랜지는 뒤집힘 (허브가 앞쪽 관으로)
    assert_vec V[1, 0, 0], f2.xaxis
    g = r.placements.find { |p| p.kind == :gasket }
    assert_vec f1.origin, g.origin # 앞 플랜지 면 = 가스켓 시작
  end

  def test_valve_handle_up_and_rotation
    r = run_engine(path, records: [gate(1000, rot: 90)], id_gen: ids)
    v = valve(r)
    z = v.xaxis.cross(v.yaxis)
    assert_vec V[0, -1, 0], z # +Z를 X축으로 90° 돌림 → −Y
    r0 = run_engine(path, records: [gate(1000)], id_gen: ids)
    v0 = valve(r0)
    assert_vec V[0, 0, 1], v0.xaxis.cross(v0.yaxis)
  end

  def test_too_close_to_elbow_is_red_and_kept
    r = run_engine(path, records: [gate(200)], id_gen: ids)
    assert_nil valve(r)
    assert_includes issue_kinds(r), :inline_no_fit
    assert_empty r.lost
    assert_includes r.no_fit.keys, 'P-1'
    assert_equal 1, of_kind(r, :pipe).count { |p| p.ports[0].y.abs < 1e-9 && p.ports[1].y.abs < 1e-9 }
  end

  def test_overlapping_second_part_is_skipped
    r = run_engine(path, records: [gate(1000), gate(1100, id: 'P-2')], id_gen: ids)
    refute_nil valve(r, 'P-1')
    assert_nil valve(r, 'P-2')
    assert_equal ['P-2'], r.no_fit.keys
  end

  def test_moved_anchor_vertex_keeps_distance
    # 사용자가 A를 x=-500으로 옮김 → 같은 쪽 꺾임점에서 같은 거리
    r = run_engine(path(ax: -500.0), records: [gate(1000)], id_gen: ids)
    assert_vec V[500, 0, 0], valve_center(valve(r))
    rec = r.matched.first
    assert_equal [-500.0, 0.0, 0.0], rec['anchor']['pos']
  end

  def test_split_edge_keeps_run_id
    r = run_engine(path(extra_split: true), records: [gate(1000)], id_gen: ids)
    assert_vec V[1000, 0, 0], valve_center(valve(r))
  end

  def test_redrawn_edges_without_attrs_use_geometry
    r = run_engine(path(run_id: nil), records: [gate(1000)], id_gen: ids)
    assert_vec V[1000, 0, 0], valve_center(valve(r))
    assert_match(/\AR-new/, r.matched.first['anchor']['run'])
  end

  def test_far_anchor
    r = run_engine(path, records: [gate(800, pos: [3000, 0, 0], far: [0, 0, 0])], id_gen: ids)
    v = valve(r)
    assert_vec V[2200, 0, 0], valve_center(v)
    assert_vec V[-1, 0, 0], v.xaxis # 흐름 = 기준점 → 반대쪽
  end

  def test_new_bend_in_middle_keeps_anchor_side
    pts = [[0, -1500, 0], [0, 0, 0], [1500, 0, 0], [3000, 0, 500], [3000, 2000, 500]]
    es = [edge('e0', pts[0], pts[1]), edge('e1a', pts[1], pts[2], 'run_id' => 'R-old1'),
          edge('e1b', pts[2], pts[3], 'run_id' => 'R-old1'), edge('e2', pts[3], pts[4])]
    r = run_engine(es, records: [gate(700)], id_gen: ids)
    assert_vec V[700, 0, 0], valve_center(valve(r))
    pids = r.run_pids.values
    assert_equal 1, pids.count('R-old1') # 옛 ID는 한 구간만
  end

  def test_deleted_run_goes_to_lost
    es = [edge('x0', [0, 5000, 0], [2000, 5000, 0])]
    r = run_engine(es, records: [gate(1000)], id_gen: ids)
    assert_equal ['P-1'], r.lost.map { |x| x['id'] }
    assert_includes issue_kinds(r), :inline_lost
  end

  def test_wafer_and_flange_joint_stacks
    r = run_engine(path, records: [{ 'id' => 'W', 'type' => 'BFV', 'anchor' => { 'run' => 'R-old1', 'pos' => [0, 0, 0] }, 'dist' => 800 },
                                   { 'id' => 'J', 'type' => 'FJOINT', 'anchor' => { 'run' => 'R-old1', 'pos' => [0, 0, 0] }, 'dist' => 2000 }],
                   id_gen: ids)
    w = r.placements.select { |p| p.data[:record_id] == 'W' }.map(&:kind)
    j = r.placements.select { |p| p.data[:record_id] == 'J' }.map(&:kind)
    assert_equal %i[flange gasket valve gasket flange], w
    assert_equal %i[flange gasket flange], j
    assert_in_delta 50.0, valve(r, 'W').length, 1e-9
  end

  def test_unflanged_inline_valve
    rec = gate(1000).merge('type' => 'BALL_SW')
    r = run_engine(path, records: [rec], id_gen: ids)
    assert_equal [:valve], r.placements.select { |p| p.data[:record_id] == 'P-1' }.map(&:kind)
  end

  def test_angle_valve_replaces_elbow
    rec = { 'id' => 'AV', 'type' => 'ANGLE', 'pos' => [3000, 0, 0] }
    r = run_engine(path, records: [rec], id_gen: ids)
    av = valve(r, 'AV')
    refute_nil av
    assert_vec V[3000, 0, 0], av.origin
    elbows = of_kind(r, :elbow)
    assert_equal 1, elbows.size # 남은 엘보는 A 하나
    assert_equal 2, r.placements.count { |p| p.kind == :flange && p.data[:record_id] == 'AV' }
    # 출구 쪽 직관이 앵글 밸브 다리(중심~면 + 가스켓 + 플랜지) 뒤에서 시작
    occ = av.length + 3.0 + 76.2
    assert(of_kind(r, :pipe).any? { |p| p.ports.any? { |q| q.dist(V[3000, occ, 0]) < 1e-9 } })
  end

  def test_end_flange_and_reducer_option_records
    es = [edge('a', [0, 0, 0], [1000, 0, 0], 'size' => 150), edge('b', [1000, 0, 0], [2000, 0, 0], 'size' => 100)]
    recs = [{ 'id' => 'F1', 'type' => 'END_FLANGE', 'pos' => [2010, 0, 0], 'flange' => true },
            { 'id' => 'X1', 'type' => 'RED_OPT', 'pos' => [1000, 0, 0], 'ecc' => 'FOB' }]
    r = run_engine(es, records: recs, id_gen: ids)
    assert_equal 1, of_kind(r, :flange).size
    assert_equal 'RED_ECC_FOB', of_kind(r, :reducer).first.subtype
    assert_includes issue_kinds(r), :ecc_offset
    # 끝점에서 너무 멀면 위치 잃음
    far = [{ 'id' => 'F2', 'type' => 'END_FLANGE', 'pos' => [2500, 0, 0], 'flange' => true }]
    assert_equal ['F2'], run_engine(es, records: far, id_gen: ids).lost.map { |x| x['id'] }
  end

  def test_large_coordinates_inline_precision
    o = V[1_234_567.891, -987_654.321, 45_678.9]
    d = V[0.6, 0.64, 0.48] # 단위벡터
    a = o
    b = o + (d * 7300.0)
    es = [edge('p0', (a + V[0, 0, -2000]).to_a, a.to_a), edge('p1', a.to_a, b.to_a, 'run_id' => 'R1'),
          edge('p2', b.to_a, (b + V[0, 0, 3000]).to_a)]
    recs = (1..5).map { |i| gate(i * 1200.0, id: "G#{i}", run: 'R1', pos: a.to_a, far: b.to_a) }
    r = run_engine(es, records: recs, id_gen: ids)
    worst = 0.0
    rid = r.analysis.run_of_link['p1'].id
    on_run = r.placements.select { |p| p.run_id == rid }
    assert_equal 5 * 5 + 6, on_run.size
    on_run.each { |p| p.ports.each { |q| worst = [worst, PR::Geom.point_line_distance(q, a, b)].max } }
    assert_operator worst, :<, 1e-6
    recs.each { |rc| assert_in_delta rc['dist'], valve_center(valve(r, rc['id'])).dist(a), 1e-6 }
  end
end
