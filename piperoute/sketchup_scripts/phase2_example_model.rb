# frozen_string_literal: true

# 2단계 예제 모델: 라인번호·스펙 코드·간편 모드·DB 치수를 확인하는 중심선.
# 사용법: 새 모델(mm)에서  load '.../sketchup_scripts/phase2_example_model.rb'   (Undo 한 번으로 지워짐)
require 'sketchup.rb'

module HyeRyeonTools
  module PipeRoute
    module Phase2Example
      DICT = 'PipeRoute'

      module_function

      def pt(x, y, z) = Geom::Point3d.new(x.mm, y.mm, z.mm)

      def line(ents, pts, attrs)
        pts.each_cons(2).map do |a, b|
          e = ents.add_line(pt(*a), pt(*b))
          attrs&.each { |k, v| e.set_attribute(DICT, k, v) } if e
          e
        end
      end

      def build
        model = Sketchup.active_model
        model.start_operation('PipeRoute: 2단계 예제 모델', true)
        ents = model.active_entities

        # (1) 라인번호만 입력 (사이즈·스펙은 라인번호에서 읽음): 6" 헤더 + 4" 이경 티 분기 + 3" 분기
        first = line(ents, [[0, 0, 3000], [4000, 0, 3000], [8000, 0, 3000], [8000, 5000, 3000]], { 'line_no' => '6"-CW-101-A1' }).first
        line(ents, [[4000, 0, 3000], [4000, 4000, 3000], [4000, 4000, 6000]], { 'line_no' => '4"-CW-102-A1' })
        line(ents, [[8000, 5000, 3000], [8000, 5000, 6000]], { 'line_no' => '3"-CW-103-A1' }) # 꺾임+사이즈 변화

        # (2) 분수 인치, KS 스펙(K1), 스테인리스(B1)
        line(ents, [[0, 10_000, 3000], [3000, 10_000, 3000], [3000, 12_000, 3000]], { 'line_no' => '1-1/2"-IA-201-K1' })
        line(ents, [[0, 14_000, 3000], [3000, 14_000, 3000], [3000, 16_000, 3000]], { 'line_no' => '2"-N2-301-B1' })

        # (3) 간편 모드: 라인번호 없이 사이즈 + 재질만
        line(ents, [[0, 20_000, 3000], [3000, 20_000, 3000], [3000, 22_000, 3000]], { 'size' => 50, 'material' => 'SPP' })

        # (4) 코드표에 없는 유체 BR → 이름·색을 물어봐야 함
        line(ents, [[0, 26_000, 3000], [3000, 26_000, 3000], [3000, 28_000, 3000]], { 'line_no' => '2"-BR-401-A1' })

        # (5) 오류 예: 형식이 틀린 라인번호 / 라인번호 사이즈(4")와 지정 사이즈(80) 다름 / DB에 치수가 없는 PVC
        line(ents, [[0, 32_000, 3000], [3000, 32_000, 3000]], { 'line_no' => '4"-CW-501', 'size' => 100, 'spec' => 'A1' })
        line(ents, [[0, 34_000, 3000], [3000, 34_000, 3000], [3000, 36_000, 3000]], { 'line_no' => '4"-CW-502-A1', 'size' => 80 })
        line(ents, [[0, 38_000, 3000], [3000, 38_000, 3000], [3000, 40_000, 3000]], { 'line_no' => '4"-DR-601-P1' })

        model.commit_operation
        model.selection.clear
        model.selection.add(first) if first
        UI.messagebox("2단계 예제 모델을 만들었습니다.\nCtrl+A로 전체 선택 후 phase2_check.rb 를 실행하세요.")
      rescue StandardError => e
        model.abort_operation
        puts "[PipeRoute] #{e.class}: #{e.message}\n#{e.backtrace.first(10).join("\n")}"
        UI.messagebox("예제 모델 생성 중 오류: #{e.message}")
      end
    end
  end
end

HyeRyeonTools::PipeRoute::Phase2Example.build
