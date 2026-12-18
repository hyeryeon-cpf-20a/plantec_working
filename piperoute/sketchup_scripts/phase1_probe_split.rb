# frozen_string_literal: true

# 1단계 확인: 선이 나뉠 때 PipeRoute 속성이 새 조각에도 복사되는지 검사한다 (인라인 부품 식별 방식의 전제).
# 임시 그룹 안에서만 시험하고 끝나면 되돌리므로 모델은 바뀌지 않는다.
# 사용법: load '.../sketchup_scripts/phase1_probe_split.rb'  → 결과 창 + Ruby 콘솔
require 'sketchup.rb'

module HyeRyeonTools
  module PipeRoute
    module Phase1Probe
      DICT = 'PipeRoute'

      module_function

      def axis_edges(ents)
        ents.grep(Sketchup::Edge).select { |e| e.start.position.y.abs < 0.001 && e.end.position.y.abs < 0.001 }
            .sort_by { |e| [e.start.position.x, e.end.position.x].min }
      end

      def describe(ents)
        axis_edges(ents).map do |e|
          xs = [e.start.position.x.to_mm, e.end.position.x.to_mm].sort
          run = e.get_attribute(DICT, 'run_id').inspect
          format('  %.0f~%.0f mm  run_id=%s  size=%s  pid=%s', xs[0], xs[1], run,
                 e.get_attribute(DICT, 'size').inspect, e.respond_to?(:persistent_id) ? e.persistent_id : '-')
        end
      end

      def run_probe
        model = Sketchup.active_model
        out = []
        final = []
        model.start_operation('PipeRoute 속성 복사 검사', true)
        begin
          ents = model.active_entities.add_group.entities
          e = ents.add_line([0, 0, 0], [1000.mm, 0, 0])
          e.set_attribute(DICT, 'run_id', 'R-TEST')
          e.set_attribute(DICT, 'size', 100)
          out << '처음 (0~1000 한 줄):'
          out.concat(describe(ents))

          ents.add_line([500.mm, 0, 0], [500.mm, 500.mm, 0])
          out << '경우 1) 500 지점에 끝점이 닿는 선 추가 후:'
          out.concat(describe(ents))

          ents.add_line([250.mm, -200.mm, 0], [250.mm, 200.mm, 0])
          out << '경우 2) 250 지점을 가로지르는 선 추가 후:'
          out.concat(describe(ents))

          last = axis_edges(ents).last
          last&.split(0.5)
          out << '경우 3) Edge#split API로 마지막 조각을 반으로 나눈 후:'
          final = describe(ents)
          out.concat(final)
        ensure
          model.abort_operation
        end

        ok = !final.empty? && final.all? { |l| l.include?('"R-TEST"') }
        verdict = ok ? '결과: 모든 조각에 속성이 복사됨 → 설계안 5.2 방식 사용 가능' : '결과: 속성이 빠진 조각 있음 → 기하 보조 방식(5.3) 비중을 높여야 함'
        puts '=' * 60
        puts '[PipeRoute 속성 복사 검사]'
        out.each { |l| puts l }
        puts verdict
        UI.messagebox((out + ['', verdict]).join("\n"))
      end
    end
  end
end

HyeRyeonTools::PipeRoute::Phase1Probe.run_probe
