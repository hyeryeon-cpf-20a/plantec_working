# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Geom
        # 3차원 벡터/점 (mm, Float64). 불변 객체.
        class Vec3
          attr_reader :x, :y, :z

          def self.[](x, y, z)
            new(x, y, z)
          end

          def self.from_a(arr)
            new(arr[0], arr[1], arr[2])
          end

          def initialize(x, y, z)
            @x = x.to_f
            @y = y.to_f
            @z = z.to_f
            freeze
          end

          ZERO_LEN = 1e-12

          def +(o) = Vec3.new(@x + o.x, @y + o.y, @z + o.z)
          def -(o) = Vec3.new(@x - o.x, @y - o.y, @z - o.z)
          def -@ = Vec3.new(-@x, -@y, -@z)
          def *(s) = Vec3.new(@x * s, @y * s, @z * s)
          def /(s) = Vec3.new(@x / s, @y / s, @z / s)

          def dot(o) = (@x * o.x) + (@y * o.y) + (@z * o.z)

          def cross(o)
            Vec3.new((@y * o.z) - (@z * o.y), (@z * o.x) - (@x * o.z), (@x * o.y) - (@y * o.x))
          end

          def length2 = dot(self)
          def length = Math.sqrt(length2)

          def zero?(eps = ZERO_LEN) = length <= eps

          def normalize
            len = length
            raise ArgumentError, '길이가 0인 벡터는 정규화할 수 없습니다' if len <= ZERO_LEN

            Vec3.new(@x / len, @y / len, @z / len)
          end

          def dist(o) = (self - o).length

          # 두 벡터 사이 각도(라디안). atan2 방식이라 0°, 180° 근처에서도 정확.
          def angle_to(o)
            Math.atan2(cross(o).length, dot(o))
          end

          # 이 벡터에 수직인 임의의 단위벡터 (수평이 아니면 +Z 쪽을 선호)
          def any_perpendicular
            n = normalize
            ref = n.z.abs < 0.9 ? Vec3.new(0, 0, 1) : Vec3.new(1, 0, 0)
            (ref - (n * ref.dot(n))).normalize
          end

          def ==(other)
            other.is_a?(Vec3) && @x == other.x && @y == other.y && @z == other.z
          end
          alias eql? ==

          def hash = [@x, @y, @z].hash
          def to_a = [@x, @y, @z]
          def to_s = format('(%.4f, %.4f, %.4f)', @x, @y, @z)
          def inspect = "Vec3#{self}"
        end

        module_function

        # 점 p에서 선분 ab까지 거리
        def point_segment_distance(p, a, b)
          ab = b - a
          l2 = ab.length2
          return p.dist(a) if l2 <= Vec3::ZERO_LEN

          t = (p - a).dot(ab) / l2
          t = 0.0 if t < 0.0
          t = 1.0 if t > 1.0
          p.dist(a + (ab * t))
        end

        # 점 p에서 a,b를 지나는 무한 직선까지 거리
        def point_line_distance(p, a, b)
          ab = b - a
          len = ab.length
          return p.dist(a) if len <= Vec3::ZERO_LEN

          (p - a).cross(ab).length / len
        end

        # 엘보 중심선 호 위의 점들 (꼭짓점 v, 첫 포트 방향 u1, 꺾임 쪽 y, 중심~끝 a, 꺾임각 theta°).
        # 호 반지름은 a / tan(θ/2)로 잡아 두 포트에 정확히 닿게 한다 (45° 표준값처럼 a ≠ R·tan(θ/2)인 경우 포함).
        def elbow_arc(v, u1, y, a, theta_deg, segments)
          half = rad(theta_deg) / 2.0
          r = a / Math.tan(half)
          c = v + (u1 * a) + (y * r)
          (0..segments).map do |i|
            phi = rad(theta_deg) * i / segments
            c + (((-y) * Math.cos(phi)) + ((-u1) * Math.sin(phi))) * r
          end
        end

        def deg(rad) = rad * 180.0 / Math::PI
        def rad(deg) = deg * Math::PI / 180.0
      end
    end
  end
end
