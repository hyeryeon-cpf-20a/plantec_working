# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # 배치 도구 공용: 생성된 배관의 직관 구간을 다시 계산해 화면에서 고르게 한다.
      module Scene
        RunRef = Struct.new(:run, :a, :b, :pid, :uid, :total, :occ_start, :occ_end, :busy, :size, :dims, :edges,
                            keyword_init: true)
        NodeRef = Struct.new(:node, :pos, :kind, :uid, :edges, keyword_init: true)

        module_function

        # 모델 최상위의 배관 중심선 전체로 분석 (현재 기록 포함 → 이미 놓인 부품 자리를 안다)
        def build(model)
          db = Context.db
          project = Context.project(model)
          resolver = Core::Project::Resolver.new(project, db)
          topo = Adapter::Topology.new
          edges = Commands.pipe_edges(model)
          infos = resolver.enrich(edges.map { |e| topo.info(e) }.select { |i| resolver.resolve(i.attrs).complete? })
          records = Builder.existing_lines(model).flat_map(&:records)
          settings = Context.engine_settings(project)
          dims = Core::DB::DbDims.new(db)
          res = Core::Engine.run(infos, dims: dims, settings: settings, records: records, id_gen: -> {})
          an = res.analysis
          busy = Hash.new { |h, k| h[k] = [] } # run.id => [[시작 기준 앞, 뒤]]
          res.placements.each do |pl|
            next unless pl.data[:record_id] && pl.run_id

            run = an.runs.find { |r| r.id == pl.run_id } or next
            s = an.net.node(run.start_node).pos
            offs = pl.ports.map { |q| (q - s).dot(an.run_dir_from(run, run.start_node)) }
            busy[run.id] << [offs.min, offs.max]
          end
          infos_by_run = res.run_infos.to_h { |ri| [ri.run.id, ri] }
          runs = an.runs.filter_map do |run|
            ri = infos_by_run[run.id] or next
            pids = run.link_ids.filter_map { |lid| an.net.link(lid).info.attrs['run_id'] }.uniq
            uid = an.net.link(run.link_ids.first).info.attrs['line_uid']
            RunRef.new(run: run, a: an.net.node(run.start_node).pos, b: an.net.node(run.end_node).pos,
                       pid: pids.size == 1 ? pids.first : res.run_pids[run.id], uid: uid, total: ri.total,
                       occ_start: ri.occ_start, occ_end: ri.occ_end, busy: busy[run.id], size: run.size,
                       dims: dims.for_link(an.net.link(run.link_ids.first).info),
                       edges: run.link_ids.map { |lid| topo.edge(an.net.link(lid).info) })
          end
          nodes = an.nodes.values.map do |n|
            l = an.net.link(n.link_ids.first)
            NodeRef.new(node: n, pos: n.pos, kind: n.kind, uid: l.info.attrs['line_uid'],
                        edges: n.link_ids.map { |lid| topo.edge(an.net.link(lid).info) })
          end
          generated = Builder.line_groups(model).to_h { |g| [g.get_attribute(GROUP_DICT, 'line_uid'), g] }
          { runs: runs, nodes: nodes, groups: generated, settings: settings, analysis: an }
        end

        # 화면 좌표에서 가장 가까운 직관 구간 (픽셀 거리 max_px 안)
        def pick_run(view, runs, x, y, max_px = 25)
          best = nil
          runs.each do |r|
            sa = view.screen_coords(Adapter.to_point(r.a))
            sb = view.screen_coords(Adapter.to_point(r.b))
            d, t = seg2d(x, y, sa, sb)
            next if d > max_px

            best = [d, r, t] if best.nil? || d < best[0]
          end
          return nil unless best

          r = best[1]
          [r, along(view, r, x, y)]
        end

        # 마우스 광선과 직관 직선의 최근접점 → 시작점에서의 거리(mm)
        def along(view, r, x, y)
          ray = view.pickray(x, y)
          p0 = Adapter.to_vec(ray[0])
          d0 = Core::Geom::Vec3[ray[1].x, ray[1].y, ray[1].z].normalize
          u = (r.b - r.a).normalize
          w0 = r.a - p0
          b = u.dot(d0)
          denom = 1.0 - (b * b)
          t = denom.abs < 1e-9 ? 0.0 : ((b * d0.dot(w0)) - u.dot(w0)) / denom
          t.clamp(0.0, r.total)
        end

        def seg2d(x, y, a, b)
          ax = a.x.to_f
          ay = a.y.to_f
          dx = b.x.to_f - ax
          dy = b.y.to_f - ay
          l2 = (dx * dx) + (dy * dy)
          t = l2.zero? ? 0.0 : (((x - ax) * dx) + ((y - ay) * dy)) / l2
          t = t.clamp(0.0, 1.0)
          px = ax + (t * dx)
          py = ay + (t * dy)
          [Math.hypot(x - px, y - py), t]
        end

        def pick_node(view, nodes, x, y, kinds, max_px = 20)
          nodes.select { |n| kinds.include?(n.kind) }.map do |n|
            s = view.screen_coords(Adapter.to_point(n.pos))
            [Math.hypot(s.x.to_f - x, s.y.to_f - y), n]
          end.select { |d, _| d <= max_px }.min_by(&:first)&.last
        end

        # 기록 추가·수정 뒤 해당 라인을 다시 만든다 (작업 단위 안에서)
        def update_line_records(model, group)
          recs = Util.read_json(group, GROUP_DICT, 'inline', [])
          lost = Util.read_json(group, GROUP_DICT, 'lost', [])
          yield recs, lost
          Util.write_json(group, GROUP_DICT, 'inline', recs)
          Util.write_json(group, GROUP_DICT, 'lost', lost)
          Commands.regenerate_silent(model, Commands.edges_of_line(model, group.get_attribute(GROUP_DICT, 'line_uid')))
        end
      end

      # 인라인 부품 배치 도구: 직관 위에 마우스를 올리면 초록(들어감)/빨강(안 들어감) 미리보기와 거리 표시.
      # 클릭하면 그 자리에, 거리를 입력하고 Enter면 기준점에서 그 거리에 놓는다.
      class InlineTool
        def initialize(type_id, replace: nil)
          @type = type_id
          @replace = replace # 위치 잃은 기록을 다시 놓을 때 { group:, record: }
          @row = Context.db.component_type(type_id) || {}
        end

        def activate
          @scene = Scene.build(Sketchup.active_model)
          @hover = nil
          Sketchup.vcb_label = '기준점에서 거리(mm)'
          status
        rescue StandardError => e
          Util.report_error('배치 도구 준비', e)
          Sketchup.active_model.select_tool(nil)
        end

        def deactivate(view)
          view.tooltip = ''
          view.invalidate
        end

        def resume(view)
          status
          view.invalidate
        end

        def onCancel(_reason, view)
          Sketchup.active_model.select_tool(nil)
          view.invalidate
        end

        def status
          Sketchup.status_text = "#{@row[:name] || @type} 배치: 직관 위를 클릭하거나, 기준점(가까운 꼭짓점)에서의 거리를 입력하고 Enter. Esc = 끝"
        end

        def enableVCB? = true

        def onMouseMove(_flags, x, y, view)
          @hover = nil
          hit = Scene.pick_run(view, @scene[:runs], x, y)
          if hit
            r, t = hit
            from_start = t <= r.total / 2.0
            dist = (from_start ? t : r.total - t).round
            @hover = evaluate(r, from_start, dist.to_f)
            Sketchup.vcb_value = dist.to_s
            view.tooltip = tooltip
          else
            view.tooltip = ''
          end
          view.invalidate
        end

        def tooltip
          h = @hover
          return h[:why].to_s unless h[:len]

          side = h[:from_start] ? '시작 쪽' : '끝 쪽'
          "기준점(#{side} 꼭짓점)에서 #{h[:dist].round} mm · 부품 길이 #{h[:len].round(1)} mm#{h[:ok] ? '' : "\n#{h[:why]}"}"
        end

        # 들어가는지 판단: 구간 양 끝 부품 점유 + 이미 놓인 부품과 겹치지 않아야 함
        def evaluate(r, from_start, dist)
          len, why = Core::Plan::Planner.item_length(@type, r.size, r.dims, nil)
          h = { run: r, from_start: from_start, dist: dist, len: len, why: why, ok: false }
          return h unless len

          c = from_start ? dist : r.total - dist
          a = c - (len / 2.0)
          b = c + (len / 2.0)
          h[:a] = a
          h[:b] = b
          if a < r.occ_start - 1e-6 || b > r.total - r.occ_end + 1e-6
            h[:why] = '구간 끝 부품(엘보·티 등)과 겹칩니다'
          elsif r.busy.any? { |x0, x1| a < x1 - 1e-6 && b > x0 + 1e-6 }
            h[:why] = '이미 놓인 부품과 겹칩니다'
          elsif r.pid.nil? || !@scene[:groups][r.uid]
            h[:why] = '이 라인은 아직 생성되지 않았습니다. 먼저 [배관 생성]을 하세요'
          else
            h[:ok] = true
          end
          h
        end

        def draw(view)
          h = @hover or return
          return unless h[:a]

          r = h[:run]
          u = (r.b - r.a).normalize
          p0 = Adapter.to_point(r.a + (u * h[:a]))
          p1 = Adapter.to_point(r.a + (u * h[:b]))
          view.drawing_color = h[:ok] ? Sketchup::Color.new(0, 190, 0) : Sketchup::Color.new(230, 0, 0)
          view.line_width = 8
          view.draw(GL_LINES, [p0, p1])
          view.line_width = 1
          anchor = Adapter.to_point(h[:from_start] ? r.a : r.b)
          view.line_stipple = '-'
          view.draw(GL_LINES, [anchor, Adapter.to_point(r.a + (u * ((h[:a] + h[:b]) / 2.0)))])
          view.line_stipple = ''
          view.draw_points([anchor], 10, 4, Sketchup::Color.new(0, 0, 255))
        end

        def getExtents
          bb = Geom::BoundingBox.new
          (@scene ? @scene[:runs] : []).each do |r|
            bb.add(Adapter.to_point(r.a))
            bb.add(Adapter.to_point(r.b))
          end
          bb
        end

        def onLButtonDown(_flags, _x, _y, view)
          place(view)
        end

        def onUserText(text, view)
          v = text.to_s.delete(',').to_f
          return UI.beep unless @hover && v.positive?

          @hover = evaluate(@hover[:run], @hover[:from_start], v)
          view.invalidate
          place(view)
        end

        def place(view)
          h = @hover
          return UI.beep unless h
          return UI.messagebox("여기에는 넣을 수 없습니다: #{h[:why]}") unless h[:ok]

          r = h[:run]
          a, b = h[:from_start] ? [r.a, r.b] : [r.b, r.a]
          rec = { 'id' => @replace ? @replace[:record]['id'] : Core::Inline.new_id('P'), 'type' => @type,
                  'anchor' => { 'run' => r.pid, 'pos' => a.to_a, 'far' => b.to_a }, 'dist' => h[:dist],
                  'rot' => 0.0, 'flanged' => nil }
          model = Sketchup.active_model
          group = @scene[:groups][r.uid]
          ok = Util.operation(model, "#{@row[:name] || @type} 배치") do
            if @replace
              old = @replace[:group]
              if old.valid? && old != group
                lost = Util.read_json(old, GROUP_DICT, 'lost', []).reject { |x| x['id'] == rec['id'] }
                Util.write_json(old, GROUP_DICT, 'lost', lost)
              end
            end
            Scene.update_line_records(model, group) do |recs, lost|
              recs << rec
              lost.reject! { |x| x['id'] == rec['id'] }
            end
            true
          end
          return unless ok

          if @replace
            model.select_tool(nil)
          else
            @scene = Scene.build(model)
            @hover = nil
            view.invalidate
          end
        end
      end

      # 꼭짓점 도구: 끝점 플랜지 켜기/끄기, 90° 꺾임점에 앵글 밸브 넣기/빼기
      class NodeTool
        MODES = {
          end_flange: { kinds: %i[end], text: '끝점을 클릭하면 플랜지를 켜고/끕니다' },
          angle: { kinds: %i[bend], text: '90° 꺾임점을 클릭하면 앵글 밸브를 넣고/뺍니다' }
        }.freeze

        def initialize(mode, type_id = 'ANGLE')
          @mode = mode
          @type = type_id
        end

        def activate
          @scene = Scene.build(Sketchup.active_model)
          Sketchup.status_text = "#{MODES[@mode][:text]}. Esc = 끝"
        rescue StandardError => e
          Util.report_error('꼭짓점 도구 준비', e)
          Sketchup.active_model.select_tool(nil)
        end

        def deactivate(view) = view.invalidate

        def onCancel(_r, _view) = Sketchup.active_model.select_tool(nil)

        def onMouseMove(_f, x, y, view)
          @hover = Scene.pick_node(view, @scene[:nodes], x, y, MODES[@mode][:kinds])
          view.tooltip = @hover ? (@mode == :end_flange ? '끝점 플랜지 켜기/끄기' : '앵글 밸브 넣기/빼기') : ''
          view.invalidate
        end

        def draw(view)
          return unless @hover

          view.draw_points([Adapter.to_point(@hover.pos)], 16, 2, Sketchup::Color.new(0, 120, 255))
        end

        def onLButtonDown(_f, _x, _y, _view)
          n = @hover or return UI.beep
          model = Sketchup.active_model
          group = @scene[:groups][n.uid]
          return UI.messagebox('이 라인은 아직 생성되지 않았습니다. 먼저 [배관 생성]을 하세요.') unless group

          default_on = @scene[:settings].end_flanges
          Util.operation(model, @mode == :end_flange ? '끝점 플랜지' : '앵글 밸브') do
            Scene.update_line_records(model, group) do |recs, _lost|
              type = @mode == :end_flange ? 'END_FLANGE' : @type
              near = recs.find { |r| r['type'] == type && r['pos'] && Core::Geom::Vec3.from_a(r['pos']).dist(n.pos) < 1.0 }
              if @mode == :end_flange
                if near
                  near['flange'] = !near['flange']
                else
                  recs << { 'id' => Core::Inline.new_id('E'), 'type' => 'END_FLANGE', 'pos' => n.pos.to_a, 'flange' => !default_on }
                end
              elsif near
                recs.delete(near)
              else
                recs << { 'id' => Core::Inline.new_id('A'), 'type' => @type, 'pos' => n.pos.to_a, 'flanged' => nil }
              end
            end
          end
          @scene = Scene.build(model)
        end
      end
    end
  end
end
