# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Check
        # 그래프 분석·부품 계획에서 나오지 않는 나머지 검사 항목.
        # (미세 꺾임, 90° 초과, 4갈래, 티 문제, 직관 부족은 Analysis/Planner가 낸다)
        class Inspector
          Issue = Graph::Issue

          def initialize(network, analysis, settings, unset: [])
            @net = network
            @an = analysis
            @st = settings
            @unset = unset
            @out = []
          end

          def run
            check_near_miss
            check_edges
            check_unset
            check_degenerate
            @out
          end

          private

          # 끝점 근처에 연결 안 된 선(또는 점)이 있는가. 선 중간에 닿기만 하고 나뉘지 않은 경우도 포함.
          def check_near_miss
            tol = @st.near_tol
            links = @net.links.values
            boxes = links.map do |l|
              a = @net.node(l.n0).pos
              b = @net.node(l.n1).pos
              [[a.x, b.x].min - tol, [a.x, b.x].max + tol, [a.y, b.y].min - tol, [a.y, b.y].max + tol,
               [a.z, b.z].min - tol, [a.z, b.z].max + tol]
            end
            @net.nodes.each do |n|
              next unless @net.degree(n.id) == 1

              p = n.pos
              own = n.edge_ids.first
              best = nil
              links.each_with_index do |l, i|
                next if l.id == own

                bx = boxes[i]
                next if p.x < bx[0] || p.x > bx[1] || p.y < bx[2] || p.y > bx[3] || p.z < bx[4] || p.z > bx[5]
                next if l.n0 == n.id || l.n1 == n.id

                d = Geom.point_segment_distance(p, @net.node(l.n0).pos, @net.node(l.n1).pos)
                best = [d, l] if d <= tol && (best.nil? || d < best[0])
              end
              next unless best

              msg = if best[0] <= @st.merge_tol
                      '끝점이 다른 선 중간에 닿아 있지만 연결(선 나누기)되지 않았습니다'
                    else
                      format('끝점에서 %.2f mm 떨어진 곳에 다른 선이 있지만 연결되지 않았습니다', best[0])
                    end
              @out << Issue.new(kind: :near_miss, severity: :error, pos: p, node_id: n.id,
                                link_ids: [own, best[1].id], message: msg, data: { distance: best[0] })
            end
          end

          def check_edges
            @net.links.each_value do |l|
              info = l.info
              mid = midpoint(l)
              if info.curve
                @out << Issue.new(kind: :curve, severity: :error, pos: mid, link_ids: [l.id],
                                  message: '호·원 조각 선입니다 — 직선으로 다시 그려 주세요')
              end
              ln_size = info.attrs['line_no_size']
              if ln_size && info.size && ln_size.to_f != info.size.to_f
                @out << Issue.new(kind: :size_mismatch, severity: :error, pos: mid, link_ids: [l.id],
                                  message: "라인번호의 사이즈(#{ln_size})와 지정 사이즈(#{info.size})가 다릅니다")
              end
            end
          end

          def check_unset
            @unset.each do |e|
              @out << Issue.new(kind: :unset, severity: :warning, pos: e.p0 + ((e.p1 - e.p0) * 0.5),
                                link_ids: [e.id], message: '배관 사양이 지정되지 않은 선입니다')
            end
          end

          def check_degenerate
            @net.degenerate.each do |e|
              @out << Issue.new(kind: :zero_length, severity: :warning, pos: e.p0, link_ids: [e.id],
                                message: '길이가 0에 가까운 선입니다 (무시함)')
            end
            @net.duplicates.each do |e|
              @out << Issue.new(kind: :duplicate, severity: :warning, pos: e.p0 + ((e.p1 - e.p0) * 0.5),
                                link_ids: [e.id], message: '같은 두 점을 잇는 겹친 선입니다 (하나만 사용)')
            end
          end

          def midpoint(l)
            a = @net.node(l.n0).pos
            b = @net.node(l.n1).pos
            a + ((b - a) * 0.5)
          end
        end
      end
    end
  end
end
