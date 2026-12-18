# frozen_string_literal: true

# 1단계 확인 스크립트 공용 부분: 엔진 불러오기 + 엔진 결과를 간단한 관 모양으로 그리기.
# (정식 형상 생성은 3단계. 여기 그리기는 위치 확인용 임시 형상)
require 'sketchup.rb'
require File.join(__dir__, '..', 'src', 'piperoute', 'core')
require File.join(__dir__, '..', 'src', 'piperoute', 'su', 'adapter')

module HyeRyeonTools
  module PipeRoute
    module Phase1
      Core = HyeRyeonTools::PipeRoute::Core
      A = HyeRyeonTools::PipeRoute::SU::Adapter
      V = Core::Geom::Vec3

      PREVIEW_NAME = 'PipeRoute 1단계 확인'
      MARKER_NAME = 'PipeRoute 확인표시'
      COLORS = { pipe: [150, 170, 190], elbow: [60, 170, 90], tee: [240, 150, 40], reducer: [150, 90, 200],
                 flange: [80, 80, 80] }.freeze
      SEV_LABEL = { error: '[오류]', warning: '[주의]', notice: '[참고]' }.freeze
      SEGMENTS = 16

      module_function

      def material(model, kind)
        name = "PR1_#{kind}"
        model.materials[name] || model.materials.add(name).tap { |m| m.color = Sketchup::Color.new(*COLORS[kind]) }
      end

      def erase_named(ents, name)
        ents.grep(Sketchup::Group).select { |g| g.name == name }.each(&:erase!)
      end

      # 원형 단면을 경로(centers)를 따라 쓸어 만든 메시. ref = 단면 기준 방향(비틀림 방지)
      def add_sweep(ents, centers, axes, radii, ref, mat)
        mesh = Geom::PolygonMesh.new
        rings = centers.each_with_index.map do |c, i|
          ax = axes[i]
          p = (ref - (ax * ax.dot(ref))).normalize
          q = ax.cross(p)
          (0...SEGMENTS).map do |k|
            t = 2 * Math::PI * k / SEGMENTS
            mesh.add_point(A.to_point(c + (p * (Math.cos(t) * radii[i])) + (q * (Math.sin(t) * radii[i]))))
          end
        end
        rings.each_cons(2) do |r0, r1|
          SEGMENTS.times do |k|
            k2 = (k + 1) % SEGMENTS
            mesh.add_polygon(r0[k], r0[k2], r1[k2], r1[k])
          end
        end
        mesh.add_polygon(*rings.first.reverse)
        mesh.add_polygon(*rings.last)
        ents.add_faces_from_mesh(mesh, 12, mat) # 12 = 부드럽게(AUTO_SOFTEN|SMOOTH_SOFT_EDGES)
      end

      def draw_placement(ents, pl, dims, model)
        mat = material(model, pl.kind)
        r1 = (dims.od(pl.size1) || pl.size1.to_f) / 2.0
        case pl.kind
        when :pipe
          add_sweep(ents, pl.ports, [pl.xaxis, pl.xaxis], [r1, r1], pl.xaxis.any_perpendicular, mat)
        when :elbow
          pts = Core::Geom.elbow_arc(pl.origin, pl.xaxis, pl.yaxis, pl.length, pl.angle, 12)
          th = Core::Geom.rad(pl.angle)
          axes = (0..12).map do |i|
            phi = th * i / 12
            ((pl.yaxis * Math.sin(phi)) - (pl.xaxis * Math.cos(phi))).normalize
          end
          add_sweep(ents, pts, axes, [r1] * pts.size, pl.xaxis.cross(pl.yaxis), mat)
        when :tee
          r2 = (dims.od(pl.size2) || pl.size2.to_f) / 2.0
          hx = (pl.ports[1] - pl.ports[0]).normalize
          add_sweep(ents, pl.ports[0, 2], [hx, hx], [r1, r1], pl.yaxis, mat)
          add_sweep(ents, [pl.origin, pl.ports[2]], [pl.yaxis, pl.yaxis], [r2, r2], pl.xaxis, mat)
        when :reducer
          r2 = (dims.od(pl.size2) || pl.size2.to_f) / 2.0
          add_sweep(ents, pl.ports, [pl.xaxis, pl.xaxis], [r1, r2], pl.yaxis, mat)
        when :flange
          face = pl.ports[0]
          add_sweep(ents, [face, face + (pl.xaxis * 20.0)], [pl.xaxis, pl.xaxis], [r1 * 2.0, r1 * 2.0], pl.yaxis, mat)
          add_sweep(ents, [face + (pl.xaxis * 20.0), pl.ports[1]], [pl.xaxis, pl.xaxis], [r1 * 1.3, r1],
                    pl.yaxis, mat)
        end
      end

      def draw_issues(ents, issues)
        issues.each do |iss|
          pt = A.to_point(iss.pos)
          ents.add_cpoint(pt)
          ents.add_text("#{SEV_LABEL[iss.severity]} #{iss.message}", pt, Geom::Vector3d.new(0, 0, 300.mm))
        end
      end
    end
  end
end
