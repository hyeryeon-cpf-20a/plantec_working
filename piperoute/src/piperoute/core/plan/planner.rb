# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Plan
        # 부품 하나의 배치 정보. 좌표는 모두 절대좌표(mm).
        #   origin/xaxis/yaxis : 형상 배치용 로컬 좌표계
        #     - 엘보·티  : origin = 꼭짓점(작업점), xaxis = 첫 포트 방향, yaxis = 꺾임/분기 쪽
        #     - 직관·리듀서·플랜지 : origin = 첫 포트(면 중심), xaxis = 길이 방향
        #   ports : 접속점 목록 (직관과 맞닿는 면 중심)
        Placement = Struct.new(:kind, :subtype, :size1, :size2, :angle, :origin, :xaxis, :yaxis, :length,
                               :ports, :line_key, :node_id, :run_id, :data, keyword_init: true) do
          def initialize(**kw)
            super
            self.data ||= {}
          end
        end

        RunInfo = Struct.new(:run, :total, :occ_start, :occ_end, :pipe_len, :ok, keyword_init: true)

        # 자동 부품(엘보/티/리듀서/끝점 플랜지)과 직관을 계획한다.
        #
        # 원칙: 모든 접속점 = (그 꼭짓점의 절대좌표) + (그 점에서 직관 방향 단위벡터) × (DB 치수).
        #       앞 부품 끝점에 이어 붙이는 계산은 하지 않는다 → 오차가 쌓이지 않는다.
        class Planner
          attr_reader :placements, :issues, :run_infos

          def initialize(analysis, dims, settings, flange_nodes: {})
            @an = analysis
            @net = analysis.net
            @dims = dims
            @st = settings
            @flange_nodes = flange_nodes
            @placements = []
            @issues = []
            @occ = Hash.new(0.0) # [node_id, link_id] => 그 꼭짓점에서 해당 직관 방향으로 부품이 차지하는 길이
            @run_infos = []
          end

          def plan
            @an.nodes.each_value { |info| plan_node(info) }
            @an.runs.each { |run| plan_run(run) }
            self
          end

          private

          def pos(node_id) = @net.node(node_id).pos

          # 꼭짓점에서 링크가 속한 직관 구간 방향 (구간 양 끝 꼭짓점으로 계산)
          def dir(node_id, link_id)
            @an.run_dir_from(@an.run_of_link[link_id], node_id)
          end

          def size_of(link_id) = @net.link(link_id).size

          # 선마다 배관 스펙이 다를 수 있으므로 치수 공급자를 선 기준으로 고른다
          def dims_for(link_id)
            @dims.respond_to?(:for_link) ? @dims.for_link(@net.link(link_id).info) : @dims
          end

          def plan_node(info)
            case info.kind
            when :end then plan_end(info)
            when :bend then plan_bend(info)
            when :bend_reduce then plan_bend(info, reduce: true)
            when :size_change then plan_reducer(info, info.small, info.big, 0.0)
            when :tee then plan_tee(info)
            end
          end

          def plan_end(info)
            want = @flange_nodes.key?(info.id) ? @flange_nodes[info.id] : @st.end_flanges
            return unless want

            lid = info.link_ids.first
            size = size_of(lid)
            dims = dims_for(lid)
            d = dims.flange(size)
            return missing(info, "#{size} 플랜지", dims) unless d

            v = info.pos
            u = dir(info.id, lid)
            @occ[[info.id, lid]] = d[:len]
            add(kind: :flange, subtype: d[:row] ? d[:row][:type] : 'WN', size1: size, origin: v, xaxis: u, yaxis: u.any_perpendicular,
                length: d[:len], ports: [v, v + (u * d[:len])], info: info, dims: dims)
          end

          def plan_bend(info, reduce: false)
            a, b = info.link_ids
            if reduce
              a, b = info.big, info.small
            end
            size = size_of(a)
            v = info.pos
            u1 = dir(info.id, a)
            u2 = dir(info.id, b)
            theta = 180.0 - Geom.deg(u1.angle_to(u2))
            dims = dims_for(a)
            el = elbow_dims(dims, size, theta)
            return missing(info, "#{size} 엘보", dims) unless el

            len = el[:a]
            @occ[[info.id, a]] = len
            @occ[[info.id, b]] = len
            yaxis = (u2 - (u1 * u1.dot(u2))).normalize
            add(kind: :elbow, subtype: el[:subtype], size1: size, angle: theta, origin: v, xaxis: u1, yaxis: yaxis,
                length: len, ports: [v + (u1 * len), v + (u2 * len)], info: info, data: { r: el[:r] }, dims: dims)
            plan_reducer(info, b, a, len) if reduce
          end

          # 표준 각도면 DB 값, 그 밖의 각도(또는 45° 값이 없는 사이즈)는 90° 엘보를 잘라 씀: A = R·tan(θ/2)
          # 엘보 반경: 엔진 설정에 지정이 있으면 그것, 없으면 배관 스펙 기본값, 그것도 없으면 LR
          def elbow_dims(dims, size, theta)
            radius = @st.elbow_radius ||
                     (dims.respond_to?(:elbow_radius) ? dims.elbow_radius(size) : nil) || :lr
            tag = radius == :sr ? 'SR' : 'LR'
            tol = @st.std_angle_tol_deg
            if (theta - 90.0).abs <= tol
              d = dims.elbow(size, radius: radius, angle: 90) or return nil
              return { a: d[:a], r: d[:r], subtype: "ELL90_#{tag}" }
            end
            if (theta - 45.0).abs <= tol
              d = dims.elbow(size, radius: radius, angle: 45)
              return { a: d[:a], r: d[:r], subtype: "ELL45_#{tag}" } if d
            end
            d = dims.elbow(size, radius: radius, angle: 90) or return nil
            { a: d[:r] * Math.tan(Geom.rad(theta) / 2.0), r: d[:r], subtype: "ELL90_#{tag}_CUT" }
          end

          # 리듀서: 큰 쪽 끝면을 (꼭짓점에서 offset 떨어진 곳)에 두고 작은 쪽 구간으로 들어간다
          def plan_reducer(info, small_link, big_link, offset)
            big = size_of(big_link)
            small = size_of(small_link)
            dims = dims_for(big_link)
            d = dims.reducer(big, small)
            return missing(info, "#{big}×#{small} 리듀서", dims) unless d

            v = info.pos
            u = dir(info.id, small_link)
            @occ[[info.id, small_link]] = offset + d[:h]
            vertical = u.z.abs > 0.999
            ecc = @st.reducer_type == :ecc && !vertical
            subtype = ecc ? "RED_ECC_#{@st.ecc_flat.to_s.upcase}" : 'RED_CON'
            add(kind: :reducer, subtype: subtype, size1: big, size2: small, origin: v + (u * offset), xaxis: u,
                yaxis: u.any_perpendicular, length: d[:h],
                ports: [v + (u * offset), v + (u * (offset + d[:h]))], info: info,
                line_key: @an.line_of[big_link], dims: dims)
          end

          def plan_tee(info)
            h1, h2 = info.header
            br = info.branch
            hs = size_of(h1)
            bs = size_of(br)
            dims = dims_for(h1)
            d = dims.tee(hs, bs)
            return missing(info, "#{hs}×#{bs} 티", dims) unless d

            v = info.pos
            uh1 = dir(info.id, h1)
            uh2 = dir(info.id, h2)
            ub = dir(info.id, br)
            @occ[[info.id, h1]] = d[:c]
            @occ[[info.id, h2]] = d[:c]
            @occ[[info.id, br]] = d[:m]
            yaxis = (ub - (uh1 * uh1.dot(ub))).normalize
            add(kind: :tee, subtype: hs == bs ? 'TEE_EQ' : 'TEE_RED', size1: hs, size2: bs, origin: v,
                xaxis: uh1, yaxis: yaxis, length: d[:c],
                ports: [v + (uh1 * d[:c]), v + (uh2 * d[:c]), v + (ub * d[:m])], info: info,
                data: { branch_len: d[:m], branch_line: @an.line_of[br] }, dims: dims)
          end

          def plan_run(run)
            s = run.start_node
            e = run.end_node
            if s == e
              return @issues << Graph::Issue.new(kind: :loop, severity: :error, pos: pos(s), link_ids: run.link_ids,
                                                 message: '시작과 끝이 같은 직관 구간입니다')
            end

            total = pos(s).dist(pos(e))
            os = @occ[[s, run.link_ids.first]]
            oe = @occ[[e, run.link_ids.last]]
            len = total - os - oe
            ok = len >= @st.min_pipe_len - 1e-9
            @run_infos << RunInfo.new(run: run, total: total, occ_start: os, occ_end: oe, pipe_len: len, ok: ok)
            unless ok
              mid = pos(s) + ((pos(e) - pos(s)) * 0.5)
              return @issues << Graph::Issue.new(
                kind: :short_run, severity: :error, pos: mid, link_ids: run.link_ids,
                message: format('직관이 짧아 부품이 들어가지 않습니다 (필요 %.1f mm, 실제 %.1f mm)', os + oe, total),
                data: { need: os + oe, have: total, run_id: run.id }
              )
            end
            return if len <= 1e-9 # 부품끼리 바로 맞붙음 (직관 없음)

            us = @an.run_dir_from(run, s)
            ue = @an.run_dir_from(run, e)
            p0 = pos(s) + (us * os)
            p1 = pos(e) + (ue * oe)
            @placements << Placement.new(kind: :pipe, subtype: 'PIPE', size1: run.size, origin: p0, xaxis: us,
                                         yaxis: us.any_perpendicular, length: len, ports: [p0, p1],
                                         line_key: run.line_key, run_id: run.id,
                                         data: class_data(dims_for(run.link_ids.first)))
          end

          def add(kind:, subtype:, size1:, origin:, xaxis:, yaxis:, length:, ports:, info:, size2: nil, angle: nil,
                  data: {}, line_key: nil, dims: nil)
            @placements << Placement.new(kind: kind, subtype: subtype, size1: size1, size2: size2, angle: angle,
                                         origin: origin, xaxis: xaxis, yaxis: yaxis, length: length, ports: ports,
                                         line_key: line_key || info.owner_line, node_id: info.id,
                                         data: class_data(dims).merge(data))
          end

          def class_data(dims)
            dims.respond_to?(:class_id) && dims.class_id ? { class_id: dims.class_id } : {}
          end

          def missing(info, what, dims = nil)
            where = dims.respond_to?(:label) ? "(#{dims.label})" : ''
            @issues << Graph::Issue.new(kind: :no_dims, severity: :error, pos: info.pos, node_id: info.id,
                                        link_ids: info.link_ids,
                                        message: "치수 DB#{where}에 #{what} 값이 없어 건너뜁니다")
            nil
          end
        end
      end
    end
  end
end
