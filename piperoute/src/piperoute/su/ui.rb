# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # 우클릭 메뉴: 인라인 부품 (반대쪽 기준 · 거리 · 손잡이 회전 · 플랜지 · 삭제), 리듀서 (동심/편심)
      module ContextMenu
        module_function

        def part_of(sel)
          return nil unless sel.size == 1 && sel.first.is_a?(Sketchup::ComponentInstance)

          inst = sel.first
          inst.attribute_dictionary(PART_DICT) ? inst : nil
        end

        def line_group(inst)
          p = inst.parent
          return nil unless p.is_a?(Sketchup::ComponentDefinition)

          p.instances.find { |g| g.get_attribute(GROUP_DICT, 'role') == 'line' }
        end

        def add(menu)
          m = Sketchup.active_model
          inst = part_of(m.selection.to_a) or return
          group = line_group(inst) or return
          rid = inst.get_attribute(PART_DICT, 'record_id').to_s
          kind = inst.get_attribute(PART_DICT, 'kind')
          sub = menu.add_submenu('PipeRoute 배관')
          if !rid.empty?
            rec = Util.read_json(group, GROUP_DICT, 'inline', []).find { |r| r['id'] == rid } or return
            name = inst.get_attribute(PART_DICT, 'desc')
            if rec['anchor']
              sub.add_item("#{name}: 반대쪽 꼭짓점 기준으로 바꾸기") { edit(group, rid, '기준점 바꾸기') { |r| flip(r) } }
              sub.add_item("#{name}: 거리 입력… (지금 #{rec['dist'].to_f.round} mm)") { ask_dist(group, rec) }
              sub.add_item("#{name}: 손잡이 90° 돌리기") { edit(group, rid, '손잡이 회전') { |r| r['rot'] = (r['rot'].to_f + 90) % 360 } }
              sub.add_item("#{name}: 손잡이 각도 입력…") { ask_rot(group, rec) }
              sub.add_item("#{name}: 양쪽 플랜지 포함 켜기/끄기") { edit(group, rid, '플랜지 포함') { |r| r['flanged'] = !flanged?(r) } }
            end
            sub.add_item("#{name}: 삭제") { edit(group, rid, '인라인 부품 삭제') { |_r| :delete } }
          elsif kind == 'RED'
            pos = inst.get_attribute(PART_DICT, 'node_pos').to_s.split(',').map(&:to_f)
            return if pos.size != 3

            { 'FOT' => '편심 FOT(위 평평)', 'FOB' => '편심 FOB(아래 평평)', 'CON' => '동심' }.each do |k, label|
              sub.add_item("리듀서: #{label}") { reducer(group, pos, k) }
            end
          end
          sub.add_item('이 라인 다시 생성') { regen(group) }
        end

        def flanged?(r)
          return r['flanged'] unless r['flanged'].nil?

          Context.db.component_type(r['type'])&.fetch(:flanged_default, false) == true
        end

        def flip(r)
          a = r['anchor']
          len = Core::Geom::Vec3.from_a(a['pos']).dist(Core::Geom::Vec3.from_a(a['far']))
          a['pos'], a['far'] = a['far'], a['pos']
          r['dist'] = (len - r['dist'].to_f).round(3)
        end

        def ask_dist(group, rec)
          res = UI.inputbox(['기준 꼭짓점에서 부품 중심까지(mm)'], [rec['dist'].to_f.round(1).to_s], '거리 입력') or return
          v = res[0].to_s.delete(',').to_f
          return UI.messagebox('0보다 큰 거리를 넣으세요.') unless v.positive?

          edit(group, rec['id'], '거리 변경') { |r| r['dist'] = v }
        end

        def ask_rot(group, rec)
          res = UI.inputbox(['손잡이 각도(°, 기본 방향에서 관 축으로 돌림)'], [rec['rot'].to_f.to_s], '손잡이 각도') or return
          edit(group, rec['id'], '손잡이 회전') { |r| r['rot'] = res[0].to_f % 360 }
        end

        def edit(group, rid, title)
          m = Sketchup.active_model
          Util.operation(m, title) do
            Scene.update_line_records(m, group) do |recs, _lost|
              r = recs.find { |x| x['id'] == rid }
              recs.delete(r) if r && yield(r) == :delete
            end
          end
        end

        def reducer(group, pos, kind)
          m = Sketchup.active_model
          Util.operation(m, '리듀서 형식') do
            Scene.update_line_records(m, group) do |recs, _lost|
              recs.reject! { |r| r['type'] == 'RED_OPT' && Core::Geom::Vec3.from_a(r['pos']).dist(Core::Geom::Vec3.from_a(pos)) < 1.0 }
              recs << { 'id' => Core::Inline.new_id('X'), 'type' => 'RED_OPT', 'pos' => pos, 'ecc' => kind }
            end
          end
        end

        def regen(group)
          m = Sketchup.active_model
          Util.operation(m, '라인 다시 생성') do
            Commands.regenerate_silent(m, Commands.edges_of_line(m, group.get_attribute(GROUP_DICT, 'line_uid')))
          end
        end
      end

      # 위치 잃음 목록 (다시 배치 / 삭제)
      module LostDialog
        module_function

        def show
          m = Sketchup.active_model
          rows = Builder.line_groups(m).flat_map do |g|
            Util.read_json(g, GROUP_DICT, 'lost', []).map { |r| [g, r] }
          end
          return UI.messagebox('위치 잃은 인라인 부품이 없습니다.') if rows.empty?

          @dlg&.close
          @dlg = UI::HtmlDialog.new(dialog_title: 'PipeRoute — 위치 잃은 부품', preferences_key: 'PipeRoute_Lost',
                                    width: 640, height: 420, scrollable: true, resizable: true,
                                    style: UI::HtmlDialog::STYLE_DIALOG)
          @rows = rows
          @dlg.set_html(html(rows))
          @dlg.add_action_callback('replace') { |_ctx, i| replace(i.to_i) }
          @dlg.add_action_callback('remove') { |_ctx, i| remove(i.to_i) }
          @dlg.show
        end

        def esc(s) = s.to_s.gsub('&', '&amp;').gsub('<', '&lt;').gsub('>', '&gt;')

        def html(rows)
          trs = rows.each_with_index.map do |(g, r), i|
            name = Context.db.component_type(r['type'])&.fetch(:name, nil) || r['type']
            "<tr><td>#{esc(g.name)}</td><td>#{esc(name)}</td><td>#{esc(r['lost_reason'])}</td>" \
              "<td><button onclick=\"sketchup.replace(#{i})\">다시 배치</button> " \
              "<button onclick=\"sketchup.remove(#{i})\">삭제</button></td></tr>"
          end.join
          '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:"Malgun Gothic",sans-serif;font-size:12px}' \
            'table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:3px 6px}th{background:#d9e1f2}</style></head><body>' \
            '<p>재생성 때 원래 자리를 찾지 못한 부품입니다. [다시 배치]를 누르고 직관 위를 클릭하세요.</p>' \
            "<table><tr><th>라인</th><th>부품</th><th>이유</th><th></th></tr>#{trs}</table></body></html>"
        end

        def replace(i)
          g, r = @rows[i]
          return unless g&.valid?

          if %w[END_FLANGE RED_OPT].include?(r['type']) || Context.db.component_type(r['type'])&.fetch(:placement, nil) == 'ANGLE'
            return UI.messagebox('꼭짓점 부품은 [끝점 플랜지]·[앵글 밸브] 도구로 다시 넣고, 이 목록에서는 삭제하세요.')
          end

          @dlg.close
          Sketchup.active_model.select_tool(InlineTool.new(r['type'], replace: { group: g, record: r }))
        end

        def remove(i)
          g, r = @rows[i]
          return unless g&.valid?

          m = Sketchup.active_model
          Util.operation(m, '위치 잃은 부품 삭제') do
            lost = Util.read_json(g, GROUP_DICT, 'lost', []).reject { |x| x['id'] == r['id'] }
            Util.write_json(g, GROUP_DICT, 'lost', lost)
          end
          @dlg.close
          show
        end
      end

      # 물량: 미리보기 창 + 엑셀 저장
      module MtoCommand
        module_function

        def collect(model)
          parts = []
          lines = {}
          Builder.line_groups(model).each do |g|
            lines[g.get_attribute(GROUP_DICT, 'name') || g.name] =
              { fluid: g.get_attribute(GROUP_DICT, 'fluid'), centerline_mm: g.get_attribute(GROUP_DICT, 'centerline_mm').to_f }
            g.entities.grep(Sketchup::ComponentInstance).each do |i|
              d = i.attribute_dictionary(PART_DICT) or next
              h = {}
              d.each_pair { |k, v| h[k.to_s] = v }
              parts << h
            end
          end
          Core::Mto::Report.new(parts, lines: lines)
        end

        def show
          m = Sketchup.active_model
          report = collect(m)
          return UI.messagebox('생성된 배관이 없습니다. 먼저 [배관 생성]을 하세요.') if report.parts.empty?

          @dlg&.close
          @dlg = UI::HtmlDialog.new(dialog_title: 'PipeRoute — 물량', preferences_key: 'PipeRoute_MTO', width: 1100,
                                    height: 700, scrollable: true, resizable: true, style: UI::HtmlDialog::STYLE_DIALOG)
          @dlg.set_html(Core::Mto::Html.page(report, note: '추정 = 형상·관 중량으로 계산한 대략값, 중량 미포함 = DB에 중량이 없어 합계에서 빠진 부품'))
          @dlg.add_action_callback('save') { |_c| save(Sketchup.active_model) }
          @dlg.add_action_callback('refresh') do |_c|
            @dlg.set_html(Core::Mto::Html.page(collect(Sketchup.active_model)))
          end
          @dlg.show
        end

        def save(model)
          report = collect(model)
          base = File.basename(model.path.to_s, '.skp')
          base = '배관' if base.empty?
          dir = model.path.to_s.empty? ? nil : File.dirname(model.path)
          path = UI.savepanel('물량 엑셀 저장', dir, "#{base}_물량.xlsx") or return
          path = Util.utf8(path)
          path += '.xlsx' unless path.downcase.end_with?('.xlsx')
          Core::Mto::Workbook.build(report, title: "#{base} 물량").write(path)
          UI.messagebox("저장했습니다:\n#{path}\n\n요약 시트 B1에 여유율(%)을 넣으면 여유 포함 열이 계산됩니다.")
        rescue StandardError => e
          Util.report_error('엑셀 저장', e)
        end
      end

      # 프로젝트 설정 · 회사 DB
      module SettingsCommands
        module_function

        def save(model, project, name)
          Util.operation(model, name) { ProjectStore.write(model, project) }
        end

        def load_template
          m = Sketchup.active_model
          return unless UI.messagebox("회사 기본 템플릿(유체 코드표·스펙 코드표·라인번호 형식)으로 이 모델의 설정을 바꿀까요?\n" \
                                      '(생성 설정과 간편 모드 번호는 유지)', MB_YESNO) == IDYES

          old = Context.project(m)
          t = ProjectStore.template_settings
          t.engine = old.engine
          t.seq = old.seq
          save(m, t, '회사 기본 템플릿 불러오기')
        end

        def import_csv(kind)
          m = Sketchup.active_model
          path = UI.openpanel("#{kind == :fluids ? '유체' : '스펙'} 코드표 CSV 선택", nil, 'CSV|*.csv||') or return
          text = File.read(Util.utf8(path), mode: 'rb:BOM|UTF-8')
          project = Context.project(m)
          replace = UI.messagebox("기존 표를 모두 바꿀까요?\n[예] 바꾸기  [아니요] 같은 코드만 덮어쓰고 나머지는 추가", MB_YESNO) == IDYES
          errs = kind == :fluids ? project.import_fluids_csv(text, replace: replace) : project.import_spec_codes_csv(text, replace: replace)
          save(m, project, "#{kind == :fluids ? '유체' : '스펙'} 코드표 가져오기")
          msg = errs.empty? ? '가져왔습니다.' : "가져왔습니다. 읽지 못한 행:\n#{errs.first(15).join("\n")}"
          v = project.validate(Context.db)
          msg += "\n\n주의:\n#{v.join("\n")}" unless v.empty?
          UI.messagebox(msg)
        rescue StandardError => e
          Util.report_error('CSV 가져오기', e)
        end

        def export_csv(kind)
          m = Sketchup.active_model
          project = Context.project(m)
          name = kind == :fluids ? 'fluids.csv' : 'spec_codes.csv'
          path = UI.savepanel('CSV 저장', nil, name) or return
          text = kind == :fluids ? project.export_fluids_csv : project.export_spec_codes_csv
          File.binwrite(Util.utf8(path), text.b)
          UI.messagebox("저장했습니다:\n#{Util.utf8(path)}")
        rescue StandardError => e
          Util.report_error('CSV 내보내기', e)
        end

        def line_format
          m = Sketchup.active_model
          project = Context.project(m)
          f = project.line_format
          res = UI.inputbox(['구분자', '항목 순서 (size, fluid, seq, spec 중에서 쉼표로)', '사이즈 표기'],
                            [f.separator, f.fields.join(','), f.size_style.to_s.downcase],
                            ['', '', 'inch|a|dn'], '라인번호 형식') or return
          fields = res[1].split(/[,\s]+/).reject(&:empty?)
          return UI.messagebox('항목 순서에 size가 있어야 합니다.') unless fields.include?('size')

          project.line_format = Core::Project::LineNumberFormat.new(separator: res[0], fields: fields,
                                                                     size_style: res[2].downcase.to_sym)
          save(m, project, '라인번호 형식')
          UI.messagebox("라인번호 형식: #{project.line_format.pattern_text}")
        end

        CHOICES = {
          detail: ['형상 상세도', { 'simple' => '간단', 'detailed' => '상세' }],
          end_flanges: ['끝점 플랜지 (기본)', { false => '없음', true => '전부' }],
          elbow_radius: ['엘보 반경', { nil => '스펙 기본', lr: 'LR', sr: 'SR' }],
          reducer_type: ['리듀서 (기본)', { con: '동심', ecc: '편심' }],
          ecc_flat: ['편심 평평한 쪽', { fot: 'FOT(위)', fob: 'FOB(아래)' }],
          vertical_handle: ['수직관 손잡이 방향', { '+X' => '+X', '-X' => '-X', '+Y' => '+Y', '-Y' => '-Y' }]
        }.freeze
        NUMBERS = { near_tol: '근접 미연결 경고 거리(mm)', anchor_tol: '인라인 자리 찾기 허용거리(mm)',
                    small_bend_max_deg: '미세 꺾임 경고 상한(°)' }.freeze

        def engine
          m = Sketchup.active_model
          project = Context.project(m)
          st = Context.engine_settings(project)
          prompts = CHOICES.values.map(&:first) + NUMBERS.values
          defaults = CHOICES.map { |k, (_, opts)| opts[st.send(k)] || opts.values.first } + NUMBERS.keys.map { |k| st.send(k).to_s }
          lists = CHOICES.values.map { |_, opts| opts.values.join('|') } + NUMBERS.map { '' }
          res = UI.inputbox(prompts, defaults, lists, '생성 설정 (이 모델)') or return
          h = project.engine.dup
          CHOICES.each_with_index do |(k, (_, opts)), i|
            v = opts.key(res[i])
            h[k.to_s] = v.nil? ? '' : v.to_s
          end
          NUMBERS.keys.each_with_index { |k, i| h[k.to_s] = res[CHOICES.size + i].to_s }
          Core::EngineSettings.from_h(h) # 확인
          project.engine = h
          save(m, project, '생성 설정')
          UI.messagebox('저장했습니다. 다음 [배관 생성]부터 적용됩니다 (이미 만든 라인은 다시 생성하세요).')
        end

        def shared_folder
          cur = ProjectStore.shared_db_dir
          if cur && UI.messagebox("지금 공유 DB 폴더:\n#{cur}\n\n지정을 해제할까요? ([아니요] = 다른 폴더 고르기)", MB_YESNO) == IDYES
            ProjectStore.shared_db_dir = ''
          else
            dir = UI.select_directory(title: '회사 DB 공유 폴더 (CSV가 있는 폴더)') or return
            ProjectStore.shared_db_dir = Util.utf8(dir)
          end
          reload_db
        end

        def reload_db
          Context.reload_db!
          db = Context.db
          msg = "회사 DB를 다시 읽었습니다.\n오류 #{db.errors.size}개, 주의 #{db.warnings.size}개"
          msg += "\n\n첫 오류: #{db.errors.first}" unless db.ok?
          db.sources.each { |s, p| puts format('  %-16s %4d행  %s', s, db.rows(s).size, p) }
          db.warnings.each { |w| puts "  [주의] #{w}" }
          UI.messagebox("#{msg}\n\n읽은 파일 목록은 Ruby 콘솔에 있습니다.")
        end

        def open_db_folder
          dir = ProjectStore.shared_db_dir || ProjectStore.default_db_dir
          UI.openURL("file:///#{dir.tr('\\', '/')}")
        end
      end
    end
  end
end
