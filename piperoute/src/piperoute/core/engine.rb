# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 경로 엔진 진입점. 중심선 검사와 배관 생성 모두 이것을 쓴다.
      #
      #   result = Engine.run(edge_infos, dims: ..., settings: ...,
      #                       unset: [미설정 EdgeInfo], open_end_points: [Vec3], flange_points: {Vec3 => true/false})
      #   result.placements  부품 배치 목록
      #   result.issues      확인표시 목록 (심각도 순)
      module Engine
        Result = Struct.new(:network, :analysis, :planner, :issues, keyword_init: true) do
          def placements = planner.placements
          def run_infos = planner.run_infos
          def errors = issues.select { |i| i.severity == :error }
          def ok? = errors.empty?
        end

        SEVERITY_ORDER = { error: 0, warning: 1, notice: 2 }.freeze

        module_function

        def run(edge_infos, dims:, settings: EngineSettings.new, unset: [], open_end_points: [], flange_points: {},
                extra_issues: [])
          net = Graph::Network.build(edge_infos, tol: settings.merge_tol)
          open_nodes = open_end_points.filter_map { |p| net.find_node(p) }
          flange_nodes = {}
          flange_points.each { |p, v| (n = net.find_node(p)) && (flange_nodes[n] = v) }

          analysis = Graph::Analysis.new(net, settings, open_end_nodes: open_nodes)
          planner = Plan::Planner.new(analysis, dims, settings, flange_nodes: flange_nodes).plan

          issues = analysis.issues + planner.issues + extra_issues +
                   Check::Inspector.new(net, analysis, settings, unset: unset).run
          issues.sort_by! { |i| [SEVERITY_ORDER[i.severity], i.kind.to_s] }
          Result.new(network: net, analysis: analysis, planner: planner, issues: issues)
        end
      end
    end
  end
end
