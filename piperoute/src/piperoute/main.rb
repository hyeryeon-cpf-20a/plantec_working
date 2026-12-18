# frozen_string_literal: true

# PipeRoute 배관 — 메뉴·툴바·우클릭 등록과 전체 불러오기
require 'sketchup.rb'

module HyeRyeonTools
  module PipeRoute
    DIR = File.dirname(__FILE__).dup.force_encoding(Encoding::UTF_8)

    require File.join(DIR, 'version')
    require File.join(DIR, 'core')
    %w[adapter project_store util builder commands tools ui example].each { |f| require File.join(DIR, 'su', f) }

    module Menus
      SU = HyeRyeonTools::PipeRoute::SU
      ICONS = File.join(DIR, 'icons')

      module_function

      def cmd(name, tip, icon = nil, &block)
        c = UI::Command.new(name) { SU::Util.guard(name, &block) }
        c.tooltip = name
        c.status_bar_text = tip
        if icon
          path = File.join(ICONS, "#{icon}.svg")
          c.small_icon = path
          c.large_icon = path
        end
        c
      end

      def types(placement)
        SU::Context.db.component_types.select { |t| placement.include?(t[:placement]) }
      rescue StandardError
        []
      end

      def choose_inline
        list = types(%w[INLINE WAFER DUCT FLANGE_JOINT])
        return UI.messagebox('회사 DB에 인라인 부품 종류가 없습니다.') if list.empty?

        names = list.map { |t| "#{t[:name]} (#{t[:type_id]})" }
        res = UI.inputbox(['부품'], [names.first], [names.join('|')], '인라인 부품 배치') or return
        t = list[names.index(res[0])]
        Sketchup.active_model.select_tool(SU::InlineTool.new(t[:type_id]))
      end

      def install
        assign = cmd('사양 지정…', '선택한 중심선에 라인번호·사이즈·스펙을 넣습니다', 'assign') { SU::Assign.command }
        inspect = cmd('중심선 검사', '근접 미연결·미세 꺾임·짧은 직관 등을 빨간 표시로 보여 줍니다', 'inspect') { SU::Commands.inspect }
        generate = cmd('배관 생성 / 재생성', '선택한 선과 이어진 배관을 만들거나 다시 만듭니다 (실행 취소 1번)', 'generate') { SU::Commands.generate }
        inline = cmd('인라인 부품 배치…', '밸브·스트레이너 등을 직관 위에 놓습니다', 'inline') { choose_inline }
        flange = cmd('끝점 플랜지 켜기/끄기', '끝점을 클릭해 플랜지를 넣거나 뺍니다', 'flange') do
          Sketchup.active_model.select_tool(SU::NodeTool.new(:end_flange))
        end
        mto = cmd('물량 보기 / 엑셀 저장', '생성된 부품의 물량을 집계합니다', 'mto') { SU::MtoCommand.show }

        menu = UI.menu('Extensions').add_submenu('PipeRoute 배관')
        menu.add_item(assign)
        menu.add_item(inspect)
        menu.add_item(cmd('확인표시 지우기', '빨강·주황·노랑 확인표시를 지웁니다') { SU::Commands.clear_markers })
        menu.add_item(generate)
        menu.add_separator
        sub = menu.add_submenu('인라인 부품 배치')
        types(%w[INLINE WAFER DUCT FLANGE_JOINT]).each do |t|
          sub.add_item(cmd(t[:name], "#{t[:name]}을(를) 직관 위에 놓습니다") { Sketchup.active_model.select_tool(SU::InlineTool.new(t[:type_id])) })
        end
        types(%w[ANGLE]).each do |t|
          menu.add_item(cmd("#{t[:name]} 넣기/빼기 (꺾임점 클릭)", '90° 꺾임점의 엘보를 앵글 밸브로 바꿉니다') do
            Sketchup.active_model.select_tool(SU::NodeTool.new(:angle, t[:type_id]))
          end)
        end
        menu.add_item(flange)
        menu.add_item(cmd('위치 잃은 부품 목록', '재생성 때 자리를 못 찾은 인라인 부품') { SU::LostDialog.show })
        menu.add_separator
        menu.add_item(mto)
        menu.add_separator
        ps = menu.add_submenu('프로젝트 설정')
        ps.add_item(cmd('회사 기본 템플릿 불러오기', '') { SU::SettingsCommands.load_template })
        ps.add_item(cmd('유체 코드표 CSV 가져오기…', '') { SU::SettingsCommands.import_csv(:fluids) })
        ps.add_item(cmd('유체 코드표 CSV 내보내기…', '') { SU::SettingsCommands.export_csv(:fluids) })
        ps.add_item(cmd('스펙 코드표 CSV 가져오기…', '') { SU::SettingsCommands.import_csv(:specs) })
        ps.add_item(cmd('스펙 코드표 CSV 내보내기…', '') { SU::SettingsCommands.export_csv(:specs) })
        ps.add_item(cmd('라인번호 형식…', '') { SU::SettingsCommands.line_format })
        ps.add_item(cmd('생성 설정…', '상세도·끝점 플랜지·엘보 반경·리듀서·손잡이 방향') { SU::SettingsCommands.engine })
        db = menu.add_submenu('회사 DB')
        db.add_item(cmd('공유 폴더 지정/해제…', '') { SU::SettingsCommands.shared_folder })
        db.add_item(cmd('다시 읽기', '') { SU::SettingsCommands.reload_db })
        db.add_item(cmd('DB 폴더 열기', '') { SU::SettingsCommands.open_db_folder })
        ex = menu.add_submenu('연습용 예제')
        ex.add_item(cmd('예제 중심선 그리기', '사양까지 넣은 연습용 중심선') { SU::Example.basic })
        ex.add_item(cmd('성능 확인용 라인 그리기…', '라인 여러 개를 그려 생성 속도를 확인') { SU::Example.many })
        menu.add_item(cmd('사용 설명서', '') { UI.openURL("file:///#{File.join(DIR, 'docs', 'USER_GUIDE.html').tr('\\', '/')}") })

        tb = UI::Toolbar.new('PipeRoute 배관')
        [assign, inspect, generate, inline, flange, mto].each { |c| tb.add_item(c) }
        tb.get_last_state == TB_NEVER_SHOWN ? tb.show : tb.restore

        UI.add_context_menu_handler do |m|
          SU::Util.guard('우클릭 메뉴') { SU::ContextMenu.add(m) }
        end
      end
    end

    unless file_loaded?(__FILE__)
      Menus.install
      file_loaded(__FILE__)
    end
  end
end
