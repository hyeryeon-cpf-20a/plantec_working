# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # SketchUp Edge ↔ 엔진 순수 데이터 변환. SketchUp 단위(inch)와 mm 변환은 여기서만 한다.
      module Adapter
        DICT = 'PipeRoute'
        Core = HyeRyeonTools::PipeRoute::Core

        module_function

        def to_vec(point)
          Core::Geom::Vec3.new(point.x.to_mm, point.y.to_mm, point.z.to_mm)
        end

        def to_point(vec)
          ::Geom::Point3d.new(vec.x.mm, vec.y.mm, vec.z.mm)
        end

        def to_vector(vec)
          ::Geom::Vector3d.new(vec.x, vec.y, vec.z)
        end

        def read_attrs(entity)
          attrs = {}
          entity.attribute_dictionary(DICT)&.each_pair { |k, v| attrs[k.to_s] = v }
          attrs
        end

        def hidden?(edge)
          return true if edge.hidden?

          layer = edge.layer
          layer && !layer.visible?
        end

        def edge_info(edge)
          Core::Graph::EdgeInfo.new(
            id: edge.entityID, p0: to_vec(edge.start.position), p1: to_vec(edge.end.position),
            v0: edge.start.entityID, v1: edge.end.entityID, attrs: read_attrs(edge),
            on_face: !edge.faces.empty?, hidden: hidden?(edge), curve: !edge.curve.nil?
          )
        end

        # Collector가 쓰는 위상 객체: SketchUp 꼭짓점 연결을 그대로 따라간다 (같은 편집 영역 안에서만).
        class Topology
          def initialize
            @infos = {}     # Edge => EdgeInfo
            @edges = {}     # id => Edge
            @vertices = {}  # id => Vertex
          end

          def info(edge)
            @infos[edge] ||= begin
              @edges[edge.entityID] = edge
              @vertices[edge.start.entityID] = edge.start
              @vertices[edge.end.entityID] = edge.end
              Adapter.edge_info(edge)
            end
          end

          def edge(info) = @edges[info.id]
          def keys_of(info) = [info.v0, info.v1]

          def edges_at(key)
            vtx = @vertices[key] or return []
            vtx.edges.map { |e| info(e) }
          end

          def vertex_position(key)
            vtx = @vertices[key]
            vtx && Adapter.to_vec(vtx.position)
          end
        end
      end
    end
  end
end
