# frozen_string_literal: true

require_relative '../test_helper'

# 설계 원칙 2 증명: 큰 좌표의 긴 3D 경로에서 모든 부품 접속점이 중심선에서 1e-6 mm 이내.
class PrecisionTest < Minitest::Test
  include PRTest

  BASE = [1_234_567.891, -2_345_678.912, 345_678.123].freeze # 수 km 떨어진 큰 좌표
  BENDS = 300
  SIZES = [150, 100, 80].freeze

  # 무작위 3D 경로 (꺾임 10°~85° + 가끔 정확히 45°/90°, 일부 직관은 2~3토막으로 끊어 그림, 사이즈 변화 포함)
  def build_route(seed)
    rng = Random.new(seed)
    pts = [V.from_a(BASE)]
    d = V[1, 0.3, 0.1].normalize
    sizes = []
    BENDS.times do |i|
      leg = 2000.0 + (rng.rand * 6000.0)
      size = SIZES[(i / 40) % SIZES.size]
      a = pts.last
      b = a + (d * leg)
      pieces = 1 + rng.rand(3)
      (1...pieces).each do |k|
        pts << (a + ((b - a) * (k.to_f / pieces)))
        sizes << size
      end
      pts << b
      sizes << size
      theta = case rng.rand(10)
              when 0 then 90.0
              when 1 then 45.0
              else 10.0 + (rng.rand * 75.0)
              end
      r = V[rng.rand - 0.5, rng.rand - 0.5, rng.rand - 0.5]
      p = (r - (d * d.dot(r))).normalize
      t = PR::Geom.rad(theta)
      d = ((d * Math.cos(t)) + (p * Math.sin(t))).normalize
    end
    edges = pts.each_cons(2).with_index.map do |(a, b), i|
      PR::Graph::EdgeInfo.new(id: "e#{i}", p0: a, p1: b, attrs: { 'size' => sizes[i], 'spec' => 'A1', 'line_no' => 'L1' })
    end
    [pts, edges]
  end

  def test_all_ports_on_centerline_within_1e_6_mm
    [11, 22, 33].each do |seed|
      pts, edges = build_route(seed)
      r = run_engine(edges)
      assert_empty r.errors.map(&:message), "seed #{seed}: 오류가 없어야 함"

      segs = pts.each_cons(2).to_a
      worst = 0.0
      r.placements.each do |pl|
        pl.ports.each do |port|
          d = segs.map { |a, b| PR::Geom.point_segment_distance(port, a, b) }.min
          worst = d if d > worst
        end
      end
      assert_operator worst, :<=, 1e-6, "seed #{seed}: 접속점 최대 이탈 #{worst} mm"

      # 직관 양 끝은 이웃 부품 포트(또는 끝점)와 정확히 맞물려야 함
      fitting_ports = r.placements.reject { |p| p.kind == :pipe }.flat_map(&:ports) + [pts.first, pts.last]
      gap = r.placements.select { |p| p.kind == :pipe }.flat_map(&:ports).map do |pp|
        fitting_ports.map { |fp| fp.dist(pp) }.min
      end.max
      assert_operator gap, :<=, 1e-6, "seed #{seed}: 직관-부품 틈 #{gap} mm"

      counts = r.placements.map(&:kind).tally
      puts format("\n  [정밀도] seed %d: 꼭짓점 %d개, 부품 %s, 접속점 최대 이탈 %.3e mm, 직관-부품 최대 틈 %.3e mm",
                  seed, pts.size, counts.inspect, worst, gap)
    end
  end

  # 비교용: '앞 부품 끝점에 이어 붙이기' 방식 (길이 0.1 mm, 방향 0.01° 단위 반올림)을 흉내내면 오차가 쌓인다
  def test_chaining_method_drifts_for_comparison
    pts, = build_route(11)
    cursor = pts.first
    worst = 0.0
    pts.each_cons(2) do |a, b|
      seg = b - a
      len = seg.length.round(1)
      az = PR::Geom.deg(Math.atan2(seg.y, seg.x)).round(2)
      el = PR::Geom.deg(Math.asin(seg.z / seg.length)).round(2)
      dir = V[Math.cos(PR::Geom.rad(el)) * Math.cos(PR::Geom.rad(az)),
              Math.cos(PR::Geom.rad(el)) * Math.sin(PR::Geom.rad(az)), Math.sin(PR::Geom.rad(el))]
      cursor += dir * len
      dev = cursor.dist(b)
      worst = dev if dev > worst
    end
    puts format("\n  [비교] 이어 붙이기 방식 시뮬레이션: 경로 끝으로 갈수록 최대 %.1f mm 벗어남", worst)
    assert_operator worst, :>, 1.0
  end
end
