# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 부품 형상 메시 (로컬 좌표, mm). SketchUp 쪽은 Body마다 PolygonMesh로 옮겨 정의에 채운다.
      module Mesh
        V = Geom::Vec3

        # 닫힌 몸체 하나: 점 목록 + 다각형(점 번호 목록, 0부터). 다각형 꼭짓점 순서 = 바깥에서 볼 때 반시계(앞면이 바깥).
        class Body
          attr_reader :points, :polys

          def initialize
            @points = []
            @polys = []
          end

          def add_point(v)
            @points << v
            @points.size - 1
          end

          def add_poly(*idx)
            @polys << idx.flatten
            self
          end

          # 부호 있는 부피 (발산 정리, 다각형은 첫 점 기준 부채꼴 삼각형으로 나눔). 바깥이 앞면이면 양수.
          def signed_volume
            sum = 0.0
            @polys.each do |poly|
              a = @points[poly[0]]
              (1...(poly.size - 1)).each do |i|
                b = @points[poly[i]]
                c = @points[poly[i + 1]]
                sum += a.dot(b.cross(c))
              end
            end
            sum / 6.0
          end

          # 모든 모서리가 정확히 두 면에 반대 방향으로 쓰였는지 (닫힌 메시 + 면 방향 일관성)
          def closed?
            count = Hash.new(0)
            @polys.each do |poly|
              poly.each_with_index do |a, i|
                b = poly[(i + 1) % poly.size]
                return false if a == b

                count[[a, b]] += 1
              end
            end
            count.all? { |(a, b), n| n == 1 && count[[b, a]] == 1 }
          end

          # 면 방향을 바깥으로 맞춘다 (부피가 음수면 모든 다각형 뒤집기)
          def orient!
            @polys.map!(&:reverse) if signed_volume.negative?
            self
          end

          def transform!(origin, ex, ey, ez)
            @points.map! { |p| origin + (ex * p.x) + (ey * p.y) + (ez * p.z) }
            self
          end
        end

        # 단순 기본 형상. 모두 orient! 된 닫힌 Body를 돌려준다.
        module Prim
          module_function

          # X축 회전체. profile = [[x, r], ...] (r > 0), 양 끝은 원판으로 막음.
          def lathe(profile, segs)
            b = Body.new
            rings = profile.map do |x, r|
              (0...segs).map do |k|
                t = 2.0 * Math::PI * k / segs
                b.add_point(V[x, r * Math.cos(t), r * Math.sin(t)])
              end
            end
            rings.each_cons(2) { |r0, r1| quads(b, r0, r1, segs) }
            b.add_poly(rings.first)
            b.add_poly(rings.last.reverse)
            b.orient!
          end

          # X축 회전체 (축에 닿지 않는 닫힌 단면 → 고리). loop = [[x, r], ...]
          def lathe_loop(loop, segs)
            b = Body.new
            rings = loop.map do |x, r|
              (0...segs).map do |k|
                t = 2.0 * Math::PI * k / segs
                b.add_point(V[x, r * Math.cos(t), r * Math.sin(t)])
              end
            end
            (rings + [rings.first]).each_cons(2) { |r0, r1| quads(b, r0, r1, segs) }
            b.orient!
          end

          # 링(중심·반지름·축)들을 이어 만든 관 모양. 양 끝은 원판. ref = 링 기준 방향(비틀림 방지)
          def loft(centers, axes, radii, segs, ref)
            b = Body.new
            rings = centers.each_with_index.map do |c, i|
              ax = axes[i]
              p = (ref - (ax * ax.dot(ref))).normalize
              q = ax.cross(p)
              (0...segs).map do |k|
                t = 2.0 * Math::PI * k / segs
                b.add_point(c + (p * (Math.cos(t) * radii[i])) + (q * (Math.sin(t) * radii[i])))
              end
            end
            rings.each_cons(2) { |r0, r1| quads(b, r0, r1, segs) }
            b.add_poly(rings.first)
            b.add_poly(rings.last.reverse)
            b.orient!
          end

          # 두 점 사이 원기둥
          def cylinder(a, b, r, segs)
            ax = (b - a).normalize
            loft([a, b], [ax, ax], [r, r], segs, ax.any_perpendicular)
          end

          # 원환체 (고리) — 중심 c, 축 n, 큰 반지름 big, 단면 반지름 small
          def torus(c, n, big, small, segs, segs2 = 8)
            loop = (0...segs2).map do |k|
              t = 2.0 * Math::PI * k / segs2
              [small * Math.cos(t), big + (small * Math.sin(t))]
            end
            b = lathe_loop(loop, segs)
            ex = n.normalize
            ey = ex.any_perpendicular
            b.transform!(c, ex, ey, ex.cross(ey))
          end

          # 상자: 원점 o, 축 ex/ey/ez, 크기 lx/ly/lz (o는 상자의 한 모서리)
          def box(o, ex, ey, ez, lx, ly, lz)
            b = Body.new
            pts = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map do |i, j, k|
              b.add_point(o + (ex * (i * lx)) + (ey * (j * ly)) + (ez * (k * lz)))
            end
            b.add_poly(pts[0], pts[3], pts[2], pts[1])
            b.add_poly(pts[4], pts[5], pts[6], pts[7])
            b.add_poly(pts[0], pts[1], pts[5], pts[4])
            b.add_poly(pts[1], pts[2], pts[6], pts[5])
            b.add_poly(pts[2], pts[3], pts[7], pts[6])
            b.add_poly(pts[3], pts[0], pts[4], pts[7])
            b.orient!
          end

          def quads(b, r0, r1, segs)
            segs.times do |k|
              k2 = (k + 1) % segs
              b.add_poly(r0[k], r1[k], r1[k2], r0[k2])
            end
          end
        end
      end
    end
  end
end
