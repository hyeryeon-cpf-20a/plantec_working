# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # 메뉴 명령: 사양 지정 · 검사 · 생성/재생성
      module Commands
        module_function

        def model = Sketchup.active_model

        # ---------------- 대상 선 모으기 ----------------
        # 선택한 선 + 선택한 라인/유체 그룹의 원본 중심선 (모델 최상위의 선)
        def start_edges(model)
          sel = model.selection.to_a
          edges = sel.grep(Sketchup::Edge)
          uids = []
          sel.grep(Sketchup::Group).each do |g|
            case g.get_attribute(GROUP_DICT, 'role')
            when 'line' then uids << g.get_attribute(GROUP_DICT, 'line_uid')
            when 'fluid'
              g.entities.grep(Sketchup::Group).each { |lg| uids << lg.get_attribute(GROUP_DICT, 'line_uid') }
            end
          end
          sel.grep(Sketchup::ComponentInstance).each do |i|
            uid = i.get_attribute(PART_DICT, 'line_uid')
            uids << uid if uid
          end
          uids.compact!
          edges += pipe_edges(model).select { |e| uids.include?(e.get_attribute(EDGE_DICT, 'line_uid')) } unless uids.empty?
          edges.uniq
        end

        def pipe_edges(model)
          model.entities.grep(Sketchup::Edge).select { |e| e.attribute_dictionary(EDGE_DICT) }
        end

        Collected = Struct.new(:topo, :res, :resolver, :edges_by_id, keyword_init: true)

        # 연결된 선을 따라 모은다. 한 라인의 다른 토막(같은 라인번호·uid)도 함께 넣는다 (라인 그룹을 통째로 다시 만들기 때문)
        def collect(model, start, resolver)
          topo = Adapter::Topology.new
          col = Core::Graph::Collector.new(topo, spec_check: resolver.spec_check)
          res = col.collect(start.map { |e| topo.info(e) })
          keys = line_keys(res.included)
          more = pipe_edges(model).reject { |e| res.included.any? { |i| i.id == e.entityID } }.select do |e|
            a = Adapter.read_attrs(e)
            keys.include?(['N', a['line_no']]) || keys.include?(['U', a['line_uid']])
          end
          unless more.empty?
            topo = Adapter::Topology.new
            col = Core::Graph::Collector.new(topo, spec_check: resolver.spec_check)
            res = col.collect((start + more).uniq.map { |e| topo.info(e) })
          end
          by_id = {}
          (res.included + res.unset).each { |i| by_id[i.id] = topo.edge(i) }
          [Collected.new(topo: topo, res: res, resolver: resolver, edges_by_id: by_id), col]
        end

        def line_keys(infos)
          infos.flat_map do |i|
            k = []
            ln = Core::Graph::SpecCheck.blank_to_nil(i.attrs['line_no'])
            uid = Core::Graph::SpecCheck.blank_to_nil(i.attrs['line_uid'])
            k << ['N', ln] if ln
            k << ['U', uid] if uid
            k
          end.uniq
        end

        # ---------------- 생성 · 재생성 ----------------
        def generate
          m = model
          return unless Util.at_root?(m) && Context.db_ok?

          start = start_edges(m)
          if start.empty?
            return UI.messagebox("배관을 만들 중심선(선)이나 라인 그룹을 선택하세요.\n" \
                                 '선택한 선과 이어진 선을 모두 따라가며 만듭니다.')
          end

          project = Context.project(m)
          resolver = Core::Project::Resolver.new(project, Context.db)
          c, col = collect(m, start, resolver)
          open_points = []
          assign = nil
          unless c.res.all_set?
            edges = c.res.unset.map { |i| c.topo.edge(i) }
            m.selection.clear
            m.selection.add(edges)
            msg = "이어진 선 중 배관 사양이 없거나 불완전한 선이 #{c.res.unset.size}개 " \
                  "(총 #{format('%.3f', c.res.unset_length / 1000.0)} m) 있습니다. (지금 선택해 두었습니다)\n\n" \
                  "[예]  설정하기 — 사양을 넣고 이어서 생성\n[아니요]  빼고 생성 — 그 선은 제외 (끊긴 곳은 노란 표시)\n[취소]  중단"
            case UI.messagebox(msg, MB_YESNOCANCEL)
            when IDYES
              sug = col.suggest(c.res).values.tally.max_by { |_, n| n }&.first || {}
              assign = Assign.ask(m, project, edges, Adapter.read_attrs(edges.first).merge(sug.compact)) or return
            when IDNO
              open_points = c.res.boundary_keys.filter_map { |k| c.topo.vertex_position(k) }
            else return
            end
          end
          return UI.messagebox('배관 사양이 지정된 선이 없습니다. 먼저 [사양 지정]을 하세요.') if c.res.included.empty? && assign.nil?

          fluids_added = ask_unknown_fluids(project, resolver, c.res.included)
          plan = Util.operation(m, '배관 생성') do
            if assign
              Assign.apply(m, project, assign[:edges], assign[:attrs])
              resolver = Core::Project::Resolver.new(project, Context.db)
              c, = collect(m, start, resolver)
              open_points = c.res.boundary_keys.filter_map { |k| c.topo.vertex_position(k) } unless c.res.all_set?
            end
            p = build(m, project, c, open_points)
            ProjectStore.write(m, project) if fluids_added || p.project_changed
            p
          end
          report(plan) if plan
        end

        # 이미 모인 선으로 계획을 세우고 모델에 그린다 (작업 단위 안에서 부름)
        def build(m, project, c, open_points)
          t0 = Time.now
          gen = Core::Gen::Generator.new(db: Context.db, project: project, settings: Context.engine_settings(project))
          plan = gen.run(c.res.included, open_end_points: open_points, existing: Builder.existing_lines(m))
          Builder.apply(m, project, plan, c.edges_by_id)
          Builder.color_edges(m, Context.db, c.resolver, c.edges_by_id.values.compact)
          Builder.markers(m, plan.issues)
          Util.log(format('생성 %.2f초 (선 %d개, 라인 %d개, 부품 %d개)', Time.now - t0, c.res.included.size,
                          plan.lines.size, plan.parts.size))
          plan
        end

        # 도구·우클릭에서 부르는 재생성 (묻지 않음: 미설정 선은 빼고, 라인 그룹 통째로 다시)
        def regenerate_silent(m, start)
          project = Context.project(m)
          resolver = Core::Project::Resolver.new(project, Context.db)
          c, = collect(m, start, resolver)
          open_points = c.res.all_set? ? [] : c.res.boundary_keys.filter_map { |k| c.topo.vertex_position(k) }
          plan = build(m, project, c, open_points)
          ProjectStore.write(m, project) if plan.project_changed
          plan
        end

        def edges_of_line(m, uid) = pipe_edges(m).select { |e| e.get_attribute(EDGE_DICT, 'line_uid') == uid }

        def ask_unknown_fluids(project, resolver, infos)
          codes = resolver.unknown_fluids(infos)
          added = false
          codes.each do |code|
            res = UI.inputbox(%w[유체\ 이름 색(R;G;B)], ['', '128;128;128'],
                              "유체 코드표에 없는 '#{code}' — 이름과 색을 넣으면 코드표에 추가합니다")
            next unless res && !res[0].to_s.strip.empty?

            color = res[1].to_s.split(/[;,\s]+/).map(&:to_i)
            color = [128, 128, 128] unless color.size == 3
            project.add_fluid(code, name: res[0], color: color)
            added = true
          end
          added
        end

        def report(plan)
          sev = plan.issues.map(&:severity).tally
          counts = plan.parts.map { |p| p.attrs['kind'] }.tally
          names = { 'PIPE' => '직관', 'ELL' => '엘보', 'TEE' => '티', 'RED' => '리듀서', 'FLG' => '플랜지', 'GSK' => '가스켓',
                    'VALVE' => '밸브·부품' }
          lines = ["라인 #{plan.lines.size}개를 만들었습니다: #{plan.lines.map(&:name).first(8).join(', ')}#{plan.lines.size > 8 ? ' …' : ''}",
                   "부품: #{counts.map { |k, n| "#{names[k] || k} #{n}" }.join(', ')}",
                   "확인표시: 오류 #{sev[:error] || 0}, 주의 #{sev[:warning] || 0}, 참고 #{sev[:notice] || 0}"]
          lost = plan.lost.size
          lines << "위치 잃은 인라인 부품 #{lost}개 — [위치 잃음 목록]에서 다시 배치하거나 지우세요" if lost.positive?
          lines << "\n빨간 표시는 부품을 넣지 못한 곳입니다. 선을 고친 뒤 다시 [배관 생성]을 누르세요." if sev[:error]
          plan.issues.each { |i| puts "  #{Builder::SEV_LABEL[i.severity]} #{i.message}  @ #{i.pos}" }
          UI.messagebox(lines.join("\n"))
        end

        # ---------------- 검사 ----------------
        def inspect
          m = model
          return unless Util.at_root?(m) && Context.db_ok?

          start = start_edges(m)
          start = pipe_edges(m) if start.empty?
          return UI.messagebox('검사할 중심선이 없습니다. 선을 선택하거나 사양을 지정하세요.') if start.empty?

          project = Context.project(m)
          resolver = Core::Project::Resolver.new(project, Context.db)
          c, = collect(m, start, resolver)
          gen = Core::Gen::Generator.new(db: Context.db, project: project.dup, settings: Context.engine_settings(project))
          plan = gen.run(c.res.included, existing: [], unset: c.res.unset)
          curve_issues = (c.res.unset + c.res.included).select(&:curve).map do |i|
            Core::Graph::Issue.new(kind: :curve, severity: :error, pos: i.p0, message: '호·원 조각입니다 (직선으로 다시 그리세요)')
          end
          issues = (plan.issues + curve_issues).uniq { |i| [i.kind, i.pos.to_a.map { |v| v.round(1) }, i.message] }
          Util.operation(m, '중심선 검사') { Builder.markers(m, issues) }
          sev = issues.map(&:severity).tally
          issues.each { |i| puts "  #{Builder::SEV_LABEL[i.severity]} #{i.message}  @ #{i.pos}" }
          UI.messagebox("검사한 선 #{c.res.included.size + c.res.unset.size}개 (사양 없는 선 #{c.res.unset.size}개)\n" \
                        "오류 #{sev[:error] || 0}, 주의 #{sev[:warning] || 0}, 참고 #{sev[:notice] || 0}\n\n" \
                        "모델의 빨강·주황·노랑 표시(태그 #{TAG_MARK})를 확인하세요. 목록은 Ruby 콘솔에 있습니다.")
        end

        def clear_markers
          m = model
          Util.operation(m, '확인표시 지우기') { Builder.clear_markers(m) }
        end
      end

      # 사양 지정 (라인번호 · 사이즈 · 스펙 · 재질)
      module Assign
        NONE = '(라인번호에서)'
        NO_MAT = '(없음)'

        module_function

        def command
          m = Sketchup.active_model
          return unless Util.at_root?(m) && Context.db_ok?

          edges = m.selection.grep(Sketchup::Edge)
          return UI.messagebox('사양을 지정할 중심선(선)을 선택하세요.') if edges.empty?

          project = Context.project(m)
          current = Adapter.read_attrs(edges.first)
          a = ask(m, project, edges, current) or return
          Util.operation(m, '사양 지정') do
            apply(m, project, a[:edges], a[:attrs])
            ProjectStore.write(m, project) unless ProjectStore.read(m)
          end
        end

        # 창을 띄워 값을 받는다. 반환 { edges:, attrs: } 또는 nil
        def ask(_m, project, edges, defaults)
          db = Context.db
          sizes = db.sizes.map { |s| "#{s[:a_name]} (#{s[:nps_label]})" }
          specs = project.spec_codes.map { |c| "#{c.code} = #{c.class_id}" } + db.class_ids
          mats = db.rows(:materials).map { |r| "#{r[:material_id]} #{r[:name]}" }
          prompts = ["라인번호 (형식 #{project.line_format.pattern_text}, 비우면 간편 모드)", '사이즈', '배관 스펙', '재질 (간편 모드)']
          loop do
            d_size = defaults['size'] ? (sizes.find { |s| s.to_i == defaults['size'].to_i } || NONE) : NONE
            d_spec = if defaults['spec']
                       specs.find { |s| s.split(' ').first.casecmp?(defaults['spec'].to_s) } || NONE
                     else
                       NONE
                     end
            d_mat = defaults['material'] ? (mats.find { |s| s.split(' ').first == defaults['material'] } || NO_MAT) : NO_MAT
            res = UI.inputbox(prompts, [defaults['line_no'].to_s, d_size, d_spec, d_mat],
                              ['', ([NONE] + sizes).join('|'), ([NONE] + specs).join('|'), ([NO_MAT] + mats).join('|')],
                              "배관 사양 지정 — 선 #{edges.size}개")
            return nil unless res

            attrs = {
              'line_no' => Core::Graph::SpecCheck.blank_to_nil(res[0].to_s.strip),
              'size' => res[1] == NONE ? nil : res[1].to_i,
              'spec' => res[2] == NONE ? nil : res[2].split(' ').first,
              'material' => res[3] == NO_MAT ? nil : res[3].split(' ').first
            }
            r = Core::Project::Resolver.new(project, db).resolve(attrs)
            return { edges: edges, attrs: attrs } if r.complete? && r.errors.empty?

            msg = "이 사양으로는 배관을 만들 수 없습니다:\n- #{(r.errors + r.warnings).join("\n- ")}\n\n다시 입력할까요? ([아니요] = 그래도 저장)"
            case UI.messagebox(msg, MB_YESNOCANCEL)
            when IDNO then return { edges: edges, attrs: attrs }
            when IDYES then defaults = attrs
            else return nil
            end
          end
        end

        # 선에 속성을 쓴다 (작업 단위 안에서 부름). 같은 라인번호의 기존 uid를 이어받는다
        def apply(m, project, edges, attrs)
          db = Context.db
          uid = edges.filter_map { |e| e.get_attribute(EDGE_DICT, 'line_uid') }.first
          if attrs['line_no']
            same = Commands.pipe_edges(m).find { |e| e.get_attribute(EDGE_DICT, 'line_no') == attrs['line_no'] }
            uid = same.get_attribute(EDGE_DICT, 'line_uid') if same&.get_attribute(EDGE_DICT, 'line_uid')
          end
          uid ||= Core::Inline.new_id('L')
          center = Util.tag(m, TAG_CENTER)
          edges.each do |e|
            e.set_attribute(EDGE_DICT, 'v', 1)
            e.set_attribute(EDGE_DICT, 'line_uid', uid)
            attrs.each do |k, v|
              v.nil? ? e.delete_attribute(EDGE_DICT, k) : e.set_attribute(EDGE_DICT, k, v)
            end
            e.layer = center if e.layer.nil? || e.layer == m.layers[0]
          end
          Builder.color_edges(m, db, Core::Project::Resolver.new(project, db), edges)
        end
      end
    end
  end
end
