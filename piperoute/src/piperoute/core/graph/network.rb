# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Graph
        # 연결 그래프. 같은 점 판정은 공간 격자(해시)로 O(n).
        # 노드 좌표는 처음 들어온 점의 좌표를 그대로 쓴다 (평균내지 않음 → 사용자가 그린 좌표 보존).
        class Network
          Node = Struct.new(:id, :pos, :edge_ids)
          Link = Struct.new(:id, :n0, :n1, :info) do
            def other(node_id) = (n0 == node_id ? n1 : n0)
            def size = info.size
          end

          attr_reader :nodes, :links, :degenerate, :duplicates, :tol

          def self.build(edge_infos, tol:)
            new(tol).tap { |g| edge_infos.each { |e| g.add_edge(e) } }
          end

          def initialize(tol)
            @tol = tol.to_f
            @cell = @tol * 2.0
            @grid = Hash.new { |h, k| h[k] = [] }
            @nodes = []
            @links = {}
            @pair = {}
            @degenerate = []   # 길이 0 선
            @duplicates = []   # 같은 두 점을 잇는 중복 선
          end

          def add_edge(info)
            a = node_for(info.p0)
            b = node_for(info.p1)
            if a == b
              @degenerate << info
              return nil
            end
            pk = a < b ? [a, b] : [b, a]
            if @pair[pk]
              @duplicates << info
              return nil
            end
            @pair[pk] = info.id
            link = Link.new(info.id, a, b, info)
            @links[info.id] = link
            @nodes[a].edge_ids << info.id
            @nodes[b].edge_ids << info.id
            link
          end

          # 기존 노드 중 tol 이내인 것을 찾는다 (없으면 nil)
          def find_node(p)
            cx, cy, cz = cell_of(p)
            best = nil
            best_d = nil
            (-1..1).each do |dx|
              (-1..1).each do |dy|
                (-1..1).each do |dz|
                  @grid.fetch([cx + dx, cy + dy, cz + dz], nil)&.each do |nid|
                    d = @nodes[nid].pos.dist(p)
                    next if d > @tol
                    next if best_d && d >= best_d

                    best = nid
                    best_d = d
                  end
                end
              end
            end
            best
          end

          def node(id) = @nodes[id]
          def link(id) = @links[id]
          def degree(node_id) = @nodes[node_id].edge_ids.size
          def links_at(node_id) = @nodes[node_id].edge_ids.map { |eid| @links[eid] }

          # 노드에서 선을 따라 나가는 단위 방향
          def dir_from(node_id, link)
            (@nodes[link.other(node_id)].pos - @nodes[node_id].pos).normalize
          end

          private

          def cell_of(p)
            [(p.x / @cell).floor, (p.y / @cell).floor, (p.z / @cell).floor]
          end

          def node_for(p)
            found = find_node(p)
            return found if found

            id = @nodes.size
            @nodes << Node.new(id, p, [])
            @grid[cell_of(p)] << id
            id
          end
        end
      end
    end
  end
end
