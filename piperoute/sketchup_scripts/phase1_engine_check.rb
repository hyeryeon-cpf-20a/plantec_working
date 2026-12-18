# frozen_string_literal: true

# 1단계 확인: 선택한 중심선에서 연결된 선을 따라가며 엔진을 돌리고, 결과를 임시 관 모양 + 확인표시로 그린다.
# 사용법: 중심선 하나 이상 선택 → Ruby 콘솔에서  load '.../sketchup_scripts/phase1_engine_check.rb'
# 전체가 Undo 한 번으로 되돌아간다.
require File.join(__dir__, 'phase1_lib')

module HyeRyeonTools
  module PipeRoute
    module Phase1
      module_function

      # 확인용 설정 (바꿔 보면서 테스트할 수 있음)
      def settings
        Core::EngineSettings.new(
          end_flanges: false,   # true: 끝점 플랜지
          elbow_radius: :lr,    # :sr
          reducer_type: :con    # :ecc
        )
      end

      def run_check
        model = Sketchup.active_model
        selected = model.selection.grep(Sketchup::Edge)
        if selected.empty?
          UI.messagebox('중심선(선)을 하나 이상 선택한 뒤 다시 실행하세요.')
          return
        end

        t0 = Time.now
        topo = A::Topology.new
        col = Core::Graph::Collector.new(topo)
        res = col.collect(selected.map { |e| topo.info(e) })
        open_points = []

        unless res.all_set?
          msg = "선택한 선과 연결된 선 중 배관 사양이 없는 선이 #{res.unset.size}개 " \
                "(총 #{format('%.3f', res.unset_length / 1000.0)} m) 있습니다.\n\n" \
                "[예] 설정하기 — 미설정 선을 선택해 둡니다 (사양 지정 창은 3단계에서 연결)\n" \
                "[아니요] 미설정 선을 빼고 진행\n" \
                '[취소] 중단'
          case UI.messagebox(msg, MB_YESNOCANCEL)
          when IDYES
            model.selection.clear
            model.selection.add(res.unset.map { |i| topo.edge(i) })
            return
          when IDNO
            open_points = res.boundary_keys.filter_map { |k| topo.vertex_position(k) }
          else
            return
          end
        end

        if res.included.empty?
          UI.messagebox('배관 사양이 지정된 선이 없습니다.')
          return
        end

        dims = Core::Plan::TempDims.new
        result = Core::Engine.run(res.included, dims: dims, settings: settings, open_end_points: open_points)
        t_engine = Time.now - t0

        model.start_operation('PipeRoute: 1단계 엔진 확인', true)
        begin
          ents = model.active_entities
          erase_named(ents, PREVIEW_NAME)
          erase_named(ents, MARKER_NAME)
          grp = ents.add_group
          grp.name = PREVIEW_NAME
          result.placements.each { |pl| draw_placement(grp.entities, pl, dims, model) }
          unless result.issues.empty?
            mk = ents.add_group
            mk.name = MARKER_NAME
            draw_issues(mk.entities, result.issues)
          end
          model.commit_operation
        rescue StandardError => e
          model.abort_operation
          puts "[PipeRoute] 오류: #{e.class}: #{e.message}"
          puts e.backtrace.first(15).join("\n")
          UI.messagebox("확인 중 오류가 발생했습니다: #{e.message}\n자세한 내용은 Ruby 콘솔을 보세요.")
          return
        end

        report(result, res, t_engine, Time.now - t0)
      end

      def report(result, res, t_engine, t_total)
        counts = result.placements.map(&:kind).tally
        names = { pipe: '직관', elbow: '엘보', tee: '티', reducer: '리듀서', flange: '플랜지' }
        lines = []
        lines << "대상 선 #{res.included.size}개 (무시한 면 경계선·숨긴 선 #{res.ignored.size}개)"
        lines << "라인 #{result.analysis.lines.size}개, 직관 구간 #{result.analysis.runs.size}개"
        lines << ('부품: ' + counts.map { |k, n| "#{names[k] || k} #{n}" }.join(', '))
        sev = result.issues.map(&:severity).tally
        lines << "확인표시: 오류 #{sev[:error] || 0}, 주의 #{sev[:warning] || 0}, 참고 #{sev[:notice] || 0}"
        lines << format('엔진 %.2f초, 전체 %.2f초', t_engine, t_total)

        puts '=' * 60
        puts '[PipeRoute 1단계 엔진 확인]'
        lines.each { |l| puts l }
        result.issues.each { |i| puts "  #{SEV_LABEL[i.severity]} #{i.message}  @ #{i.pos}" }
        puts '-- 직관 구간 --'
        result.run_infos.each do |ri|
          puts format('  %s %s DN%s 중심선 %.1f mm, 부품 점유 %.1f + %.1f, 직관 %.1f mm',
                      ri.run.id, ri.run.line_key, ri.run.size, ri.total, ri.occ_start, ri.occ_end, ri.pipe_len)
        end
        UI.messagebox(lines.join("\n") + "\n\n자세한 내용은 Ruby 콘솔(창 > Ruby 콘솔)을 보세요.")
      end
    end
  end
end

HyeRyeonTools::PipeRoute::Phase1.run_check
