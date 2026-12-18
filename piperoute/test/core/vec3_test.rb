# frozen_string_literal: true

require_relative '../test_helper'

class Vec3Test < Minitest::Test
  include PRTest

  def test_basic_ops
    a = v(1, 2, 3)
    b = v(4, 5, 6)
    assert_equal v(5, 7, 9), a + b
    assert_equal 32.0, a.dot(b)
    assert_equal v(-3, 6, -3), a.cross(b)
    assert_in_delta 1.0, b.normalize.length, 1e-15
  end

  def test_angle_precise_near_zero_and_pi
    a = v(1, 0, 0)
    assert_in_delta 1e-9, a.angle_to(v(1, 1e-9, 0)), 1e-18
    assert_in_delta Math::PI - 1e-9, a.angle_to(v(-1, 1e-9, 0)), 1e-15
  end

  def test_normalize_zero_raises
    assert_raises(ArgumentError) { v(0, 0, 0).normalize }
  end

  def test_perpendicular_prefers_up
    up = v(1, 0, 0).any_perpendicular
    assert_vec v(0, 0, 1), up
    side = v(0, 0, 1).any_perpendicular
    assert_in_delta 0.0, side.dot(v(0, 0, 1)), 1e-12
  end

  def test_distances
    assert_in_delta 5.0, PR::Geom.point_segment_distance(v(0, 5), v(-1, 0), v(1, 0)), 1e-12
    assert_in_delta Math.sqrt(2), PR::Geom.point_segment_distance(v(3, 1), v(0, 0), v(2, 0)), 1e-12
    assert_in_delta 1.0, PR::Geom.point_line_distance(v(3, 1), v(0, 0), v(2, 0)), 1e-12
  end

  def test_elbow_arc_ends_exactly_on_both_ports
    r = run_engine(polyline('a', [[0, 0, 0], [1000, 0, 0], [2000, 1000, 500], [2000, 3000, 0]]))
    els = of_kind(r, :elbow)
    assert_equal 2, els.size
    els.each do |el|
      pts = PR::Geom.elbow_arc(el.origin, el.xaxis, el.yaxis, el.length, el.angle, 16)
      assert_vec el.ports[0], pts.first, 1e-9
      assert_vec el.ports[1], pts.last, 1e-9
    end
  end
end
