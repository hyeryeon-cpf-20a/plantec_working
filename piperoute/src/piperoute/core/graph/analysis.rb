# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Graph
        # 확인표시 한 건. severity: :error(빨강) / :warning(주황) / :notice(노랑)
        Issue = Struct.new(:kind, :severity, :pos, :message, :node_id, :link_ids, :data, keyword_init: true) do
          def initialize(**kw)
            super
            self.link_ids ||= []
            self.data ||= {}
          end
        end

        # 그래프 분석: 라인 나누기 → 점 판정 → 직관 구간(run) 묶기
        class Analysis
          NodeInfo = Struct.new(:id, :kind, :pos, :link_ids, :deflection, :header, :branch,
                                :big, :small, :owner_line, keyword_init: true)

          Run = Struct.new(:id, :line_key, :size, :node_ids, :link_ids, keyword_init: true) do
            def start_node = node_ids.first
            def end_node = node_ids.last
          end

          # 점 종류
          #   :end        끝점            :open_end  미설정 선 제외로 끊긴 끝
          #   :pass       일직선 통과점    :line_break 라인번호만 바뀌는 일직선 점
          #   :bend       꺾임점(엘보)     :size_change 사이즈 변화점(리듀서)
          #   :bend_reduce 꺾임+사이즈 변화(큰 엘보 + 리듀서)
          #   :tee        T 분기점         :error  생성할 수 없는 점 (부품 없이 둠)
          STOP_KINDS = %i[end open_end line_break bend size_change bend_reduce tee error].freeze

          attr_reader :net, :settings, :line_of, :lines, :nodes, :runs, :run_of_link, :issues

          def initialize(network, settings, open_end_nodes: [])
            @net = network
            @settings = settings
            @open_end = open_end_nodes.to_h { |n| [n, true] }
            @issues = []
            assign_lines
            classify_nodes
            build_runs
          end

          def line_size(line_key)
            @lines[line_key].map { |lid| @net.link(lid).size || 0 }.max
          end

          def line_name(line_key)
            line_key.start_with?('N:') ? line_key[2..] : nil
          end

          # run 위에서 node를 기준으로 반대쪽 끝까지의 단위 방향
          def run_dir_from(run, node_id)
            far = run.start_node == node_id ? run.end_node : run.start_node
            (@net.node(far).pos - @net.node(node_id).pos).normalize
          end

          def run_length(run)
            @net.node(run.start_node).pos.dist(@net.node(run.end_node).pos)
          end

          private

          # ---------------- 라인 나누기 ----------------
          def assign_lines
            @line_of = {}
            rest = []
            @net.links.each_value do |l|
              ln = SpecCheck.blank_to_nil(l.info.attrs['line_no'])
              uid = SpecCheck.blank_to_nil(l.info.attrs['line_uid'])
              if ln then @line_of[l.id] = "N:#{ln}"
              elsif uid then @line_of[l.id] = "U:#{uid}"
              else rest << l
              end
            end
            # 라인번호·uid 모두 없는 선: 서로 이어진 덩어리마다 하나의 라인
            rest_ids = rest.to_h { |l| [l.id, true] }
            comp = 0
            rest.each do |l|
              next if @line_of[l.id]

              comp += 1
              key = "C:#{comp}"
              stack = [l]
              @line_of[l.id] = key
              until stack.empty?
                cur = stack.pop
                [cur.n0, cur.n1].each do |nid|
                  @net.links_at(nid).each do |nb|
                    next unless rest_ids[nb.id] && !@line_of[nb.id]

                    @line_of[nb.id] = key
                    stack << nb
                  end
                end
              end
            end
            @lines = Hash.new { |h, k| h[k] = [] }
            @line_of.each { |lid, key| @lines[key] << lid }
          end

          # ---------------- 점 판정 ----------------
          def classify_nodes
            @nodes = {}
            @net.nodes.each do |n|
              links = @net.links_at(n.id)
              info = NodeInfo.new(id: n.id, pos: n.pos, link_ids: links.map(&:id))
              case links.size
              when 0 then next
              when 1 then classify_end(info, links)
              when 2 then classify_two(info, links)
              when 3 then classify_tee(info, links)
              else
                info.kind = :error
                issue(:degree, :error, info, "한 점에 #{links.size}갈래가 모였습니다 (최대 3갈래)")
              end
              @nodes[n.id] = info
            end
          end

          def classify_end(info, links)
            info.kind = @open_end[info.id] ? :open_end : :end
            info.owner_line = @line_of[links[0].id]
            return unless info.kind == :open_end

            issue(:open_end, :notice, info, '미설정 선을 빼고 생성해서 끊긴 곳입니다')
          end

          def classify_two(info, links)
            a, b = links
            u1 = @net.dir_from(info.id, a)
            u2 = @net.dir_from(info.id, b)
            defl = 180.0 - Geom.deg(u1.angle_to(u2))
            info.deflection = defl
            s1 = a.size || 0
            s2 = b.size || 0
            la = @line_of[a.id]
            lb = @line_of[b.id]
            same_line = la == lb
            if s1 != s2
              info.big, info.small = s1 > s2 ? [a.id, b.id] : [b.id, a.id]
              info.owner_line = @line_of[info.big]
            else
              info.owner_line = [la, lb].min
            end

            if defl < @settings.straight_deg
              info.kind = if s1 != s2 then :size_change
                          elsif same_line then :pass
                          else :line_break
                          end
              return
            end

            if defl < @settings.small_bend_max_deg
              issue(:small_bend, :warning, info,
                    format('%.2f° 미세 꺾임 — 선을 잘못 그렸을 수 있습니다', defl))
            end
            if defl > 90.0 + @settings.std_angle_tol_deg
              info.kind = :error
              issue(:bend_over_90, :error, info, format('%.1f° 꺾임 — 90°를 넘는 엘보는 만들 수 없습니다', defl))
              return
            end
            info.kind = s1 == s2 ? :bend : :bend_reduce
          end

          def classify_tee(info, links)
            dirs = links.map { |l| @net.dir_from(info.id, l) }
            # 가장 일직선에 가까운 쌍 = 헤더 후보
            pairs = [[0, 1], [0, 2], [1, 2]].map do |i, j|
              [i, j, 180.0 - Geom.deg(dirs[i].angle_to(dirs[j]))]
            end
            i, j, defl = pairs.min_by { |p| p[2] }
            k = ([0, 1, 2] - [i, j]).first
            tol = @settings.tee_angle_tol_deg
            info.kind = :error
            if defl > tol
              return issue(:tee_no_straight, :error, info, 'T 분기에 일직선으로 이어지는 두 갈래가 없습니다 (Y형)')
            end

            branch_angle = Geom.deg(dirs[k].angle_to(dirs[i]))
            if (branch_angle - 90.0).abs > tol
              return issue(:tee_lateral, :error, info,
                           format('분기 각도 %.1f° — 직각이 아닌 분기(래터럴)는 지원하지 않습니다', branch_angle))
            end

            hs = [links[i].size || 0, links[j].size || 0]
            bs = links[k].size || 0
            if hs[0] != hs[1]
              return issue(:tee_header_size, :error, info, 'T 분기점에서 헤더 사이즈가 바뀝니다 (티 앞뒤로 나누어 주세요)')
            end
            if bs > hs[0]
              return issue(:tee_branch_bigger, :error, info, '분기 사이즈가 헤더보다 큽니다')
            end

            info.kind = :tee
            info.header = [links[i].id, links[j].id]
            info.branch = links[k].id
            info.owner_line = [@line_of[links[i].id], @line_of[links[j].id]].min
          end

          # ---------------- 직관 구간 ----------------
          def build_runs
            @runs = []
            @run_of_link = {}
            @net.links.each_value do |start|
              next if @run_of_link[start.id]

              link_ids = [start.id]
              node_ids = [start.n0, start.n1]
              extend_run(link_ids, node_ids, :forward)
              extend_run(link_ids, node_ids, :backward)
              run = Run.new(id: "R#{@runs.size + 1}", line_key: @line_of[start.id], size: start.size,
                            node_ids: node_ids, link_ids: link_ids)
              link_ids.each { |lid| @run_of_link[lid] = run }
              @runs << run
              check_pass_deviation(run)
            end
          end

          def extend_run(link_ids, node_ids, side)
            loop do
              tip = side == :forward ? node_ids.last : node_ids.first
              last_link = side == :forward ? link_ids.last : link_ids.first
              info = @nodes[tip]
              break unless info && info.kind == :pass

              nxt = info.link_ids.find { |lid| lid != last_link }
              break if nxt.nil? || link_ids.include?(nxt)

              far = @net.link(nxt).other(tip)
              if side == :forward
                link_ids << nxt
                node_ids << far
              else
                link_ids.unshift(nxt)
                node_ids.unshift(far)
              end
            end
          end

          def check_pass_deviation(run)
            return if run.node_ids.size <= 2

            a = @net.node(run.start_node).pos
            b = @net.node(run.end_node).pos
            worst = run.node_ids[1..-2].max_by { |nid| Geom.point_line_distance(@net.node(nid).pos, a, b) }
            dev = Geom.point_line_distance(@net.node(worst).pos, a, b)
            return if dev <= @settings.pass_dev_warn

            issue(:pass_deviation, :warning, @nodes[worst],
                  format('일직선으로 본 구간의 중간점이 직선에서 %.2f mm 벗어나 있습니다', dev),
                  link_ids: run.link_ids)
          end

          def issue(kind, severity, info, message, link_ids: nil)
            @issues << Issue.new(kind: kind, severity: severity, pos: info.pos, message: message,
                                 node_id: info.id, link_ids: link_ids || info.link_ids)
            nil
          end
        end
      end
    end
  end
end
