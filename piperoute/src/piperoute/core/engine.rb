# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 경로 엔진 진입점. 중심선 검사와 배관 생성 모두 이것을 쓴다.
      #
      #   result = Engine.run(edge_infos, dims: ..., settings: ...,
      #                       unset: [미설정 EdgeInfo], open_end_points: [Vec3], flange_points: {Vec3 => true/false},
      #                       records: [인라인·꼭짓점 부품 기록])
      #   result.placements  부품 배치 목록
      #   result.issues      확인표시 목록 (심각도 순)
      #   result.run_pids    { run.id => 영구 직관 ID }  /  result.lost  위치 잃은 기록  /  result.matched 갱신된 기록
      module Engine
        Result = Struct.new(:network, :analysis, :planner, :issues, :matcher, keyword_init: true) do
          def placements = planner.placements
          def run_infos = planner.run_infos
          def errors = issues.select { |i| i.severity == :error }
          def ok? = errors.empty?
          def run_pids = matcher.run_pids
          def lost = matcher.lost
          def matched = matcher.matched
          def no_fit = planner.no_fit_records
        end

        SEVERITY_ORDER = { error: 0, warning: 1, notice: 2 }.freeze

        module_function

        def run(edge_infos, dims:, settings: EngineSettings.new, unset: [], open_end_points: [], flange_points: {},
                extra_issues: [], records: [], id_gen: nil)
          net = Graph::Network.build(edge_infos, tol: settings.merge_tol)
          open_nodes = open_end_points.filter_map { |p| net.find_node(p) }
          flange_nodes = {}
          flange_points.each { |p, v| (n = net.find_node(p)) && (flange_nodes[n] = v) }

          analysis = Graph::Analysis.new(net, settings, open_end_nodes: open_nodes)
          placement_of = lambda do |type|
            row = dims.respond_to?(:component_type) ? dims.component_type(type) : nil
            row && row[:placement]
          end
          mopts = { tol: settings.anchor_tol, placement_of: placement_of }
          mopts[:id_gen] = id_gen if id_gen
          matcher = Inline::Matcher.new(analysis, records, **mopts).run
          planner = Plan::Planner.new(analysis, dims, settings, flange_nodes: flange_nodes, inline: matcher.items,
                                      node_opts: matcher.node_opts).plan

          lost_issues = matcher.lost.map do |rec|
            at = rec['pos'] || rec.dig('anchor', 'pos')
            Graph::Issue.new(kind: :inline_lost, severity: :warning, pos: at ? Geom::Vec3.from_a(at) : Geom::Vec3[0, 0, 0],
                             message: "#{rec['type']} 위치 잃음: #{rec['lost_reason']}", data: { record_id: rec['id'] })
          end
          issues = analysis.issues + planner.issues + extra_issues + lost_issues +
                   Check::Inspector.new(net, analysis, settings, unset: unset).run
          issues.sort_by! { |i| [SEVERITY_ORDER[i.severity], i.kind.to_s] }
          Result.new(network: net, analysis: analysis, planner: planner, issues: issues, matcher: matcher)
        end
      end
    end
  end
end
