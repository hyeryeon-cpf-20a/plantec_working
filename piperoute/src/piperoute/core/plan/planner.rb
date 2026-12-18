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

          # inline    : { run.id => [Inline::Item] }  직관 위 인라인 부품
          # node_opts : { node_id => { angle: 기록, flange: true/false, ecc: 'FOT'|'FOB'|'CON' } }
          def initialize(analysis, dims, settings, flange_nodes: {}, inline: {}, node_opts: {})
            @an = analysis
            @net = analysis.net
            @dims = dims
            @st = settings
            @flange_nodes = flange_nodes
            @inline = inline
            @node_opts = node_opts
            @end_kind = {} # [node_id, link_id] => 직관 끝에 닿는 부품 종류 (:fitting/:flange/:valve/:open)
            @placements = []
            @issues = []
            @occ = Hash.new(0.0) # [node_id, link_id] => 그 꼭짓점에서 해당 직관 방향으로 부품이 차지하는 길이
            @run_infos = []
          end

          # 배치 도구 미리보기용: 인라인 부품 전체 길이(플랜지·가스켓 포함). 못 만들면 [nil, 이유]
          def self.item_length(type_id, size, dims, flanged)
            stack, why, = allocate.send(:item_stack, type_id, size, dims, flanged)
            stack ? [stack.sum { |p| p[1] }, nil] : [nil, why]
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
            when :bend
              opt = @node_opts[info.id]
              opt && opt[:angle] ? plan_angle(info, opt[:angle]) : plan_bend(info)
            when :bend_reduce then plan_bend(info, reduce: true)
            when :size_change then plan_reducer(info, info.small, info.big, 0.0)
            when :tee then plan_tee(info)
            end
          end

          def plan_end(info)
            opt = @node_opts[info.id] || {}
            want = if opt.key?(:flange) then opt[:flange]
                   elsif @flange_nodes.key?(info.id) then @flange_nodes[info.id]
                   else @st.end_flanges
                   end
            return unless want

            lid = info.link_ids.first
            size = size_of(lid)
            dims = dims_for(lid)
            d = dims.flange(size)
            return missing(info, "#{size} 플랜지", dims) unless d

            v = info.pos
            u = dir(info.id, lid)
            @occ[[info.id, lid]] = d[:len]
            @end_kind[[info.id, lid]] = :flange
            add(kind: :flange, subtype: d[:row] ? d[:row][:type] : 'WN', size1: size, origin: v, xaxis: u, yaxis: u.any_perpendicular,
                length: d[:len], ports: [v, v + (u * d[:len])], info: info, dims: dims, data: { end_flange: true })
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
            opt = (@node_opts[info.id] || {})[:ecc]
            ecc_kind = case opt
                       when 'FOT', 'FOB' then opt
                       when 'CON' then nil
                       else @st.reducer_type.to_s == 'ecc' ? @st.ecc_flat.to_s.upcase : nil
                       end
            ecc_kind = nil if vertical
            subtype = ecc_kind ? "RED_ECC_#{ecc_kind}" : 'RED_CON'
            if ecc_kind
              off = ((dims.od(big) || big).to_f - (dims.od(small) || small).to_f) / 2.0
              @issues << Graph::Issue.new(kind: :ecc_offset, severity: :notice, pos: v, node_id: info.id,
                                          message: format('편심 리듀서(%s): 작은 쪽 관 중심이 형상과 %.1f mm 어긋나 보입니다 (중심선은 그대로)', ecc_kind, off))
            end
            add(kind: :reducer, subtype: subtype, size1: big, size2: small, origin: v + (u * offset), xaxis: u,
                yaxis: u.any_perpendicular, length: d[:h],
                ports: [v + (u * offset), v + (u * (offset + d[:h]))], info: info,
                line_key: @an.line_of[big_link], dims: dims, data: { ecc: ecc_kind })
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
              (@inline[run.id] || []).each { |it| no_fit(it, mid, '구간 양 끝 부품만으로도 직관이 모자랍니다') }
              return @issues << Graph::Issue.new(
                kind: :short_run, severity: :error, pos: mid, link_ids: run.link_ids,
                message: format('직관이 짧아 부품이 들어가지 않습니다 (필요 %.1f mm, 실제 %.1f mm)', os + oe, total),
                data: { need: os + oe, have: total, run_id: run.id }
              )
            end

            us = @an.run_dir_from(run, s)
            # 인라인 부품: 구간 시작점 기준 [앞, 뒤] 구간으로 바꾸고 겹치거나 넘치면 건너뜀(빨간 표시)
            gaps = [[os, end_kind(s, run.link_ids.first)]]
            ends = []
            placed = layout_items(run, total, os, oe)
            placed.each do |a, b, kind|
              ends << [a, kind]
              gaps << [b, kind]
            end
            ends << [total - oe, end_kind(e, run.link_ids.last)]
            gaps.zip(ends).each_with_index do |((a, ka), (b, kb)), i|
              next if b - a <= 1e-9 # 부품끼리 바로 맞붙음 (직관 없음)

              p0 = pos(s) + (us * a)
              p1 = pos(s) + (us * b)
              p1 = pos(e) + (@an.run_dir_from(run, e) * oe) if i == ends.size - 1
              @placements << Placement.new(kind: :pipe, subtype: 'PIPE', size1: run.size, origin: p0, xaxis: us,
                                           yaxis: us.any_perpendicular, length: p0.dist(p1), ports: [p0, p1],
                                           line_key: run.line_key, run_id: run.id,
                                           data: class_data(dims_for(run.link_ids.first)).merge(ends: [ka, kb]))
            end
          end

          # 직관 끝에 닿는 부품 종류 (물량의 접합 삽입 깊이 계산용)
          def end_kind(node_id, link_id)
            return @end_kind[[node_id, link_id]] if @end_kind[[node_id, link_id]]

            case @an.nodes[node_id]&.kind
            when :bend, :tee, :size_change, :bend_reduce then :fitting
            when :line_break then :joint
            else :open
            end
          end

          # ---------------- 인라인 부품 ----------------
          # 부품 하나의 구성: [[종류, 길이, 행]] (흐름 방향 순서). 못 만들면 [nil, 이유]
          def item_stack(type_id, size, dims, flanged)
            row = dims.respond_to?(:component_type) ? dims.component_type(type_id) : nil
            return [nil, "부품 종류 '#{type_id}'이(가) 회사 DB(components.csv)에 없습니다"] unless row

            pl = row[:placement]
            flanged = row[:flanged_default] == true if flanged.nil?
            core = nil
            unless pl == 'FLANGE_JOINT'
              c = dims.component(type_id, size)
              return [nil, "#{row[:name]} DN#{size} 치수(면간거리)가 회사 DB에 없습니다"] unless c && c[:ftf]

              core = [:valve, c[:ftf].to_f, row, c]
            end
            need_flg = pl == 'WAFER' || pl == 'FLANGE_JOINT' || (%w[INLINE ANGLE].include?(pl) && flanged)
            return [[core], nil, row] unless need_flg

            f = dims.flange(size)
            return [nil, "DN#{size} 플랜지 치수가 없어 #{row[:name]}을(를) 넣을 수 없습니다 (#{dims.label})"] unless f

            g = dims.respond_to?(:gasket) ? dims.gasket(size) : nil
            return [nil, "DN#{size} 가스켓 두께가 없어 #{row[:name]}을(를) 넣을 수 없습니다"] unless g

            fl = [:flange, f[:len].to_f, f[:row]]
            gs = [:gasket, g[:thk].to_f, g[:row], f[:row]]
            stack = core ? [fl, gs, core, gs, fl] : [fl, gs, fl]
            [stack, nil, row]
          end

          def layout_items(run, total, os, oe)
            items = @inline[run.id] || []
            return [] if items.empty?

            dims = dims_for(run.link_ids.first)
            plans = items.map do |it|
              stack, why, row = item_stack(it.type, run.size, dims, flanged?(it))
              next no_fit(it, pos(it.anchor_node), why) unless stack

              tl = stack.sum { |p| p[1] }
              c = it.anchor_node == run.start_node ? it.dist : total - it.dist
              [it, stack, row, c - (tl / 2.0), c + (tl / 2.0)]
            end.compact.sort_by { |p| p[3] }

            out = []
            last = os
            plans.each do |it, stack, row, a, b|
              center = pos(it.anchor_node) + (dir(it.anchor_node, run.link_ids.first) * it.dist)
              if a < last - 1e-6 || b > total - oe + 1e-6
                why = a < last - 1e-6 ? '앞 부품과 겹치거나 구간 시작을 넘습니다' : '구간 끝을 넘습니다'
                no_fit(it, center, format('%s (필요 %.1f mm)', why, b - a))
                next
              end
              place_stack(it, run, stack, row, dims)
              last = b
              kind = stack.first[0] == :flange ? :flange : :valve
              out << [a, b, kind]
            end
            out
          end

          def flanged?(it)
            it.flanged.nil? ? nil : it.flanged
          end

          # 기준 꼭짓점에서 직접 계산: 부품 시작 = 기준점 + w·(거리 − 전체/2)
          def place_stack(it, run, stack, row, dims)
            v = pos(it.anchor_node)
            w = @an.run_dir_from(run, it.anchor_node)
            tl = stack.sum { |p| p[1] }
            off = it.dist - (tl / 2.0)
            zaxis = handle_axis(w, it.rot)
            last_flange = stack.rindex { |p| p[0] == :flange }
            stack.each_with_index do |(kind, l, r, extra), i|
              a = v + (w * off)
              b = v + (w * (off + l))
              base = { record_id: it.id, item_type: it.type }
              case kind
              when :flange
                up = i != last_flange # 앞쪽 플랜지는 면이 부품 쪽(+w)을 보도록 뒤집어 놓는다
                o, x = up ? [b, w * -1.0] : [a, w]
                add_inline(:flange, r[:type], run, o, x, x.any_perpendicular, l, [o, up ? a : b], dims,
                           base.merge(mating: true))
              when :gasket
                add_inline(:gasket, r ? r[:gasket_type] : 'GSK', run, a, w, w.any_perpendicular, l, [a, b], dims,
                           base.merge(bolt_n: extra && extra[:bolt_n], bolt_size: extra && extra[:bolt_size],
                                      bolt_len: extra && extra[:bolt_len]))
              when :valve
                add_inline(:valve, it.type, run, a, w, zaxis.cross(w), l, [a, b], dims,
                           base.merge(shape: r[:shape], placement: r[:placement], comp: extra[:row],
                                      substituted: extra[:substituted], name: r[:name]))
              end
              off += l
            end
          end

          def add_inline(kind, subtype, run, origin, xaxis, yaxis, length, ports, dims, data)
            @placements << Placement.new(kind: kind, subtype: subtype, size1: run.size, origin: origin, xaxis: xaxis,
                                         yaxis: yaxis, length: length, ports: ports, line_key: run.line_key,
                                         run_id: run.id, data: class_data(dims).merge(data))
          end

          # 손잡이 방향: 수평관은 위(+Z), 수직관은 설정 방향. rot(°)만큼 관 축으로 돌림
          def handle_axis(w, rot)
            up = Geom::Vec3[0, 0, 1]
            base = if w.z.abs > 0.999
                     VERTICAL_HANDLE.fetch(@st.vertical_handle.to_s, Geom::Vec3[0, 1, 0])
                   else
                     up
                   end
            z0 = (base - (w * w.dot(base))).normalize
            return z0 if rot.to_f.zero?

            t = Geom.rad(rot.to_f)
            ((z0 * Math.cos(t)) + (w.cross(z0) * Math.sin(t))).normalize
          end

          VERTICAL_HANDLE = { '+X' => Geom::Vec3[1, 0, 0], '-X' => Geom::Vec3[-1, 0, 0],
                              '+Y' => Geom::Vec3[0, 1, 0], '-Y' => Geom::Vec3[0, -1, 0] }.freeze

          def no_fit(item, at, why)
            @issues << Graph::Issue.new(kind: :inline_no_fit, severity: :error, pos: at, link_ids: item.run.link_ids,
                                        message: "#{item.type} 넣을 수 없음: #{why}", data: { record_id: item.id })
            @no_fit ||= {}
            @no_fit[item.id] = why
            nil
          end

          public

          def no_fit_records = (@no_fit || {})

          private

          # 앵글 밸브: 90° 꺾임점의 엘보 자리를 대신한다
          def plan_angle(info, rec)
            a, b = info.link_ids
            size = size_of(a)
            v = info.pos
            u1 = dir(info.id, a)
            u2 = dir(info.id, b)
            theta = 180.0 - Geom.deg(u1.angle_to(u2))
            dims = dims_for(a)
            if (theta - 90.0).abs > @st.std_angle_tol_deg
              @issues << Graph::Issue.new(kind: :angle_valve, severity: :warning, pos: v, node_id: info.id,
                                          message: format('앵글 밸브는 90° 꺾임에만 넣습니다 (%.1f°) — 엘보로 만듭니다', theta))
              return plan_bend(info)
            end
            stack, why, row = item_stack(rec['type'], size, dims, rec['flanged'])
            unless stack
              @issues << Graph::Issue.new(kind: :no_dims, severity: :error, pos: v, node_id: info.id, message: "앵글 밸브: #{why}")
              @no_fit ||= {}
              @no_fit[rec['id']] = why
              return plan_bend(info)
            end
            core = stack.find { |p| p[0] == :valve }
            c = core[1]
            legs = stack.drop_while { |p| p[0] != :valve }.drop(1) # 가스켓, 플랜지
            occ = c + legs.sum { |p| p[1] }
            yaxis = (u2 - (u1 * u1.dot(u2))).normalize
            add(kind: :valve, subtype: rec['type'], size1: size, angle: theta, origin: v, xaxis: u1, yaxis: yaxis,
                length: c, ports: [v + (u1 * c), v + (u2 * c)], info: info, dims: dims,
                data: { record_id: rec['id'], item_type: rec['type'], shape: row[:shape], placement: 'ANGLE',
                        comp: core[3][:row], substituted: core[3][:substituted], name: row[:name] })
            [[a, u1], [b, u2]].each do |lid, u|
              @occ[[info.id, lid]] = occ
              @end_kind[[info.id, lid]] = legs.empty? ? :valve : :flange
              off = c
              legs.each do |kind, l, r, extra|
                p0 = v + (u * off)
                p1 = v + (u * (off + l))
                d = { record_id: rec['id'], item_type: rec['type'] }
                if kind == :gasket
                  add(kind: :gasket, subtype: r ? r[:gasket_type] : 'GSK', size1: size, origin: p0, xaxis: u,
                      yaxis: u.any_perpendicular, length: l, ports: [p0, p1], info: info, dims: dims,
                      data: d.merge(bolt_n: extra && extra[:bolt_n], bolt_size: extra && extra[:bolt_size], bolt_len: extra && extra[:bolt_len]))
                else
                  add(kind: :flange, subtype: r[:type], size1: size, origin: p0, xaxis: u, yaxis: u.any_perpendicular,
                      length: l, ports: [p0, p1], info: info, dims: dims, data: d.merge(mating: true))
                end
                off += l
              end
            end
          end

          def add(kind:, subtype:, size1:, origin:, xaxis:, yaxis:, length:, ports:, info:, size2: nil, angle: nil,
                  data: {}, line_key: nil, dims: nil)
            @placements << Placement.new(kind: kind, subtype: subtype, size1: size1, size2: size2, angle: angle,
                                         origin: origin, xaxis: xaxis, yaxis: yaxis, length: length, ports: ports,
                                         line_key: line_key || info.owner_line, node_id: info.id,
                                         data: class_data(dims).merge(node_pos: info.pos.to_a).merge(data))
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
