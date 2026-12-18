# frozen_string_literal: true

require 'securerandom'

module HyeRyeonTools
  module PipeRoute
    module Core
      # 인라인 부품 기록과 재생성 때 자리 찾기 (설계 5장).
      #
      # 기록(Hash, 문자열 키 — 라인 그룹 속성에 JSON으로 저장)
      #   직관 위 부품 : { 'id', 'type', 'anchor' => { 'run', 'pos', 'far', 'node' }, 'dist', 'rot', 'flanged' }
      #   꼭짓점 부품  : { 'id', 'type' => 'ANGLE' | 'END_FLANGE' | 'RED_OPT', 'pos', 'flange' / 'ecc' / 'flanged' }
      module Inline
        NODE_TYPES = %w[END_FLANGE RED_OPT].freeze

        module_function

        def new_id(prefix) = "#{prefix}-#{SecureRandom.hex(4)}"

        # 꼭짓점 부품인가 (앵글 밸브는 components.csv 배치방식 ANGLE로 판정하므로 호출하는 쪽이 type_row를 준다)
        def node_record?(rec, placement = nil)
          NODE_TYPES.include?(rec['type']) || placement == 'ANGLE' || rec['type'] == 'ANGLE'
        end

        # 직관 위 부품 하나의 배치 요청 (Planner가 씀)
        Item = Struct.new(:record, :run, :anchor_node, :far_node, :dist, keyword_init: true) do
          def id = record['id']
          def type = record['type']
          def rot = record['rot'].to_f
          def flanged = record['flanged']
        end

        Status = Struct.new(:record, :state, :message, keyword_init: true) # state :placed / :no_fit / :lost

        # 새 분석 결과(Analysis)에 기록을 맞춘다.
        #   m = Matcher.new(analysis, records, tol: 50.0).run
        #   m.run_pids   { run.id => 영구 직관 ID }   (Edge 속성 run_id로 다시 쓴다)
        #   m.items      { run.id => [Item] }
        #   m.node_opts  { node_id => { angle: rec, flange: true/false, ecc: 'FOT' } }
        #   m.lost       [기록]    m.matched [기록(anchor 갱신됨)]
        class Matcher
          attr_reader :run_pids, :items, :node_opts, :lost, :matched, :records

          def initialize(analysis, records, tol: 50.0, angle_tol_deg: 2.0, id_gen: -> { Inline.new_id('R') },
                         placement_of: ->(_type) {})
            @an = analysis
            @net = analysis.net
            @records = records.map { |r| deep_dup(r) }
            @tol = tol
            @cos_tol = Math.cos(Geom.rad(angle_tol_deg))
            @id_gen = id_gen
            @placement_of = placement_of
            @items = Hash.new { |h, k| h[k] = [] }
            @node_opts = Hash.new { |h, k| h[k] = {} }
            @lost = []
            @matched = []
          end

          def run
            assign_run_pids
            @records.each do |rec|
              if Inline.node_record?(rec, @placement_of.call(rec['type']))
                match_node(rec)
              else
                match_run(rec)
              end
            end
            self
          end

          private

          def pos(nid) = @net.node(nid).pos

          def old_ids(run)
            run.link_ids.filter_map { |lid| Graph::SpecCheck.blank_to_nil(@net.link(lid).info.attrs['run_id']) }.uniq
          end

          # 영구 직관 ID: 옛 ID를 이어받되, 한 옛 ID는 한 구간만 (긴 구간 우선). 나머지는 새 ID
          def assign_run_pids
            @run_pids = {}
            @runs_by_old = Hash.new { |h, k| h[k] = [] }
            claimed = {}
            sorted = @an.runs.sort_by { |r| [-@an.run_length(r), r.id] }
            sorted.each do |run|
              olds = old_ids(run)
              olds.each { |o| @runs_by_old[o] << run }
              pid = olds.find { |o| !claimed[o] }
              pid ||= @id_gen.call
              claimed[pid] = true
              @run_pids[run.id] = pid
            end
          end

          def vec(a) = a && Geom::Vec3.from_a(a)

          def match_run(rec)
            anc = rec['anchor'] || {}
            p = vec(anc['pos'])
            far = vec(anc['far'])
            return lose(rec, '기준점 정보가 없습니다') unless p

            cands = @runs_by_old[anc['run']] if anc['run']
            cands = geometric_candidates(p, far) if cands.nil? || cands.empty?
            return lose(rec, '원래 있던 직관 구간을 찾지 못했습니다') if cands.empty?

            run, node = cands.flat_map { |r| [r.start_node, r.end_node].map { |n| [r, n] } }
                             .min_by { |r, n| score(n, p, far) }
            other = run.start_node == node ? run.end_node : run.start_node
            rec['anchor'] = { 'run' => @run_pids[run.id], 'pos' => pos(node).to_a, 'far' => pos(other).to_a,
                              'node' => @an.nodes[node]&.kind.to_s }
            @items[run.id] << Item.new(record: rec, run: run, anchor_node: node, far_node: other, dist: rec['dist'].to_f)
            @matched << rec
          end

          # 기록의 기준점에 가깝고 반대쪽 점에서 먼 끝 (선을 옮겨도 같은 쪽을 고른다)
          def score(node, p, far)
            s = pos(node).dist(p)
            s -= pos(node).dist(far) * 1e-3 if far
            s
          end

          # 열쇠 2: 기준점이 허용거리 안에 있고 방향이 평행한 구간
          def geometric_candidates(p, far)
            dir = far && (far - p)
            dir = dir && !dir.zero? ? dir.normalize : nil
            @an.runs.select do |r|
              [[r.start_node, r.end_node], [r.end_node, r.start_node]].any? do |a, b|
                next false if pos(a).dist(p) > @tol

                dir.nil? || (pos(b) - pos(a)).normalize.dot(dir) >= @cos_tol
              end
            end
          end

          NODE_KINDS = { 'END_FLANGE' => %i[end], 'RED_OPT' => %i[size_change bend_reduce] }.freeze

          def match_node(rec)
            p = vec(rec['pos']) or return lose(rec, '위치 정보가 없습니다')
            kinds = NODE_KINDS[rec['type']] || %i[bend bend_reduce]
            best = @an.nodes.values.select { |n| kinds.include?(n.kind) }.min_by { |n| n.pos.dist(p) }
            return lose(rec, '가까운 위치에 맞는 꼭짓점이 없습니다') if best.nil? || best.pos.dist(p) > @tol

            rec['pos'] = best.pos.to_a
            opts = @node_opts[best.id]
            case rec['type']
            when 'END_FLANGE' then opts[:flange] = rec['flange'] != false
            when 'RED_OPT' then opts[:ecc] = rec['ecc'].to_s.upcase
            else opts[:angle] = rec
            end
            @matched << rec
          end

          def lose(rec, why)
            rec['lost_reason'] = why
            @lost << rec
            nil
          end

          def deep_dup(o)
            case o
            when Hash then o.to_h { |k, v| [k, deep_dup(v)] }
            when Array then o.map { |v| deep_dup(v) }
            else o
            end
          end
        end
      end
    end
  end
end
