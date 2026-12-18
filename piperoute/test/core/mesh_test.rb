# frozen_string_literal: true

require_relative '../test_helper'

class MeshTest < Minitest::Test
  include PRTest
  M = PR::Mesh
  S = M::Shapes

  def assert_closed_positive(bodies, label)
    bodies.each_with_index do |b, i|
      assert b.closed?, "#{label} 몸체 #{i}: 닫힌 메시가 아님"
      assert_operator b.signed_volume, :>, 0, "#{label} 몸체 #{i}: 부피가 음수 (면이 안쪽을 봄)"
    end
  end

  # 정n각형 원기둥 부피 = n/2·r²·sin(2π/n)·h
  def poly_cyl(r, h, n) = n / 2.0 * r * r * Math.sin(2 * Math::PI / n) * h

  def test_cylinder_volume_exact
    b = M::Prim.lathe([[0, 50], [1000, 50]], 16)
    assert b.closed?
    assert_in_delta poly_cyl(50, 1000, 16), b.signed_volume, 1e-6
  end

  def test_reversed_mesh_is_fixed_by_orient
    b = M::Prim.lathe([[0, 50], [10, 50]], 12)
    b.polys.map!(&:reverse)
    assert_operator b.signed_volume, :<, 0
    b.orient!
    assert_operator b.signed_volume, :>, 0
    assert b.closed?
  end

  def test_open_mesh_detected
    b = M::Prim.lathe([[0, 50], [10, 50]], 12)
    b.polys.pop
    refute b.closed?
  end

  def test_torus_sector_volume_matches_pappus
    # 90° 엘보: 굽힘 반지름 152.4, 외경 114.3 → 부피 ≈ (단면적)·R·θ
    p = { od: 114.3, a: 152.4, angle: 90.0, segs: 32 }
    b = S.shape_elbow(p).first
    assert b.closed?
    n = 32
    area = n / 2.0 * (57.15**2) * Math.sin(2 * Math::PI / n)
    expect = area * 152.4 * (Math::PI / 2)
    assert_in_delta expect, b.signed_volume, expect * 0.03
  end

  def test_elbow_ports_match_planner_frame
    # 원환체 끝 링 중심 = 포트 (a·X, a·u2)
    p = { od: 60.3, a: 76.2, angle: 90.0, segs: 12 }
    b = S.shape_elbow(p).first
    first_ring = b.points[0, 12]
    c = first_ring.reduce(V[0, 0, 0]) { |s, q| s + q } / 12.0
    assert_vec V[76.2, 0, 0], c, 1e-9
    last_ring = b.points[-12..]
    c2 = last_ring.reduce(V[0, 0, 0]) { |s, q| s + q } / 12.0
    assert_vec V[0, 76.2, 0], c2, 1e-9
  end

  def test_annulus_volume
    b = S.shape_gasket(id: 100, god: 160, thk: 3, segs: 24)[0]
    assert b.closed?
    n = 24
    expect = (n / 2.0 * Math.sin(2 * Math::PI / n)) * ((80**2) - (50**2)) * 3
    assert_in_delta expect, b.signed_volume, 1e-6
  end

  def test_every_shape_is_closed_and_outward
    base = { od: 114.3, segs: 16, len: 229.0, fod: 228.6, a: 150.0 }
    shapes = {
      pipe: { od: 114.3, segs: 16 },
      elbow: { od: 114.3, a: 60.0, angle: 37.5, segs: 16 },
      tee: { od1: 168.3, od2: 114.3, c: 142.9, m: 130.2, segs: 16 },
      reducer: { od1: 168.3, od2: 88.9, h: 139.7, segs: 16 },
      flange: { od: 114.3, fod: 228.6, rf_dia: 157.2, rf_h: 1.6, thk: 22.3, hub_x: 134.9, len: 76.2, segs: 16 },
      gasket: { id: 114.3, god: 157.2, thk: 4.5, segs: 16 }
    }
    %i[gate globe ball plug check needle y_strainer t_strainer expansion butterfly wafer_check damper angle generic].each do |s|
      shapes[s] = base
    end
    shapes.each { |name, p| assert_closed_positive(S.build(name, p), name) }
    %w[FOT FOB].each { |e| assert_closed_positive(S.shape_reducer(shapes[:reducer].merge(ecc: e)), "reducer #{e}") }
    assert_closed_positive(S.shape_flange(od: 21.3, fod: 95, rf_dia: 51, rf_h: 1.0, thk: 12, len: 12, segs: 12), 'KS SO')
    assert_closed_positive(S.marker(50), 'marker')
    %w[simple detailed].each { |d| assert_closed_positive(S.build(:gate, base.merge(segs: S.segments(100, d))), d) }
  end

  def test_unknown_shape_falls_back_to_generic
    bodies = S.build(:no_such_shape, od: 50, len: 100, segs: 12)
    assert_equal 1, bodies.size
    assert_closed_positive(bodies, 'fallback')
  end

  def test_eccentric_reducer_flat_side
    b = S.shape_reducer(od1: 200, od2: 100, h: 150, ecc: 'FOT', segs: 16).first
    top = b.points.map(&:z).max
    assert_in_delta 100.0, top, 1e-9
    # 위쪽 선(최고점들)이 평평: 큰 쪽·작은 쪽 꼭대기 높이가 같다
    big_top = b.points[0, 16].map(&:z).max
    small_top = b.points[16, 16].map(&:z).max
    assert_in_delta big_top, small_top, 1e-9
  end

  def test_segments_by_detail
    assert_equal 12, S.segments(50, 'simple')
    assert_equal 16, S.segments(200, :simple)
    assert_equal 32, S.segments(200, 'detailed')
  end
end
