# frozen_string_literal: true

# 2단계 확인: 프로젝트 설정의 유체 코드표·스펙 코드표를 CSV로 내보내고 다시 읽어 같은지 확인한다.
# 한글이 들어간 폴더를 골라서 인코딩 문제를 확인하는 용도. 모델은 바뀌지 않는다.
#   load '.../sketchup_scripts/phase2_export_settings.rb'
require 'sketchup.rb'
require File.join(__dir__, '..', 'src', 'piperoute', 'core')
require File.join(__dir__, '..', 'src', 'piperoute', 'su', 'project_store')

module HyeRyeonTools
  module PipeRoute
    module Phase2Export
      Store = HyeRyeonTools::PipeRoute::SU::ProjectStore
      PS = HyeRyeonTools::PipeRoute::Core::Project::ProjectSettings

      module_function

      def run
        settings = Store.read(Sketchup.active_model) || Store.template_settings
        dir = UI.select_directory(title: 'CSV를 저장할 폴더 (한글 폴더 이름 권장)')
        return unless dir

        dir = dir.dup.force_encoding(Encoding::UTF_8)
        f1 = File.join(dir, '유체코드표.csv')
        f2 = File.join(dir, '스펙코드표.csv')
        File.write(f1, settings.export_fluids_csv, mode: 'w:UTF-8')
        File.write(f2, settings.export_spec_codes_csv, mode: 'w:UTF-8')

        back = PS.empty
        errs = back.import_fluids_csv(File.read(f1, mode: 'rb:BOM|UTF-8')) +
               back.import_spec_codes_csv(File.read(f2, mode: 'rb:BOM|UTF-8'))
        same = back.fluids.map(&:to_h) == settings.fluids.map(&:to_h) && back.spec_codes.size == settings.spec_codes.size
        msg = "저장: #{f1}\n      #{f2}\n\n다시 읽기: #{same && errs.empty? ? '내용이 같습니다 (정상)' : "차이 있음 #{errs.join(', ')}"}\n" \
              '엑셀에서 두 파일을 열어 한글이 깨지지 않는지도 확인하세요.'
        puts msg
        UI.messagebox(msg)
      end
    end
  end
end

HyeRyeonTools::PipeRoute::Phase2Export.run
