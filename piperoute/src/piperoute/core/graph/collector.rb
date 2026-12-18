# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Graph
        # 설계안 6.0: 선택한 선에서 출발해 연결된 선을 따라가며 생성 대상을 모은다.
        #
        # topology 객체는 다음 두 메서드를 가진다 (SketchUp 쪽은 su/adapter, 테스트는 ListTopology):
        #   keys_of(edge)   -> [꼭짓점키0, 꼭짓점키1]
        #   edges_at(key)   -> 그 꼭짓점에 붙은 EdgeInfo 배열
        #
        # 분류 규칙
        #   - 사양 완전          → included (계속 따라감)
        #   - 사양 없음 + (면 경계선 또는 숨김) → ignored (건물·장비 형상. 묻지 않음, 따라가지 않음)
        #   - 그 밖의 미완성 선   → unset (사용자에게 물어볼 대상, 계속 따라감)
        class Collector
          Result = Struct.new(:included, :unset, :ignored, :boundary_keys, keyword_init: true) do
            def all_set? = unset.empty?
            def unset_length = unset.sum(&:length)
          end

          def initialize(topology, spec_check: SpecCheck)
            @topo = topology
            @spec = spec_check
          end

          def collect(start_edges)
            included = []
            unset = []
            ignored = []
            seen = {}
            queue = []
            start_edges.each do |e|
              next if seen[e.id]

              seen[e.id] = true
              queue << e
            end

            until queue.empty?
              e = queue.shift
              case classify(e)
              when :included then included << e
              when :ignored
                ignored << e
                next
              else unset << e
              end
              @topo.keys_of(e).each do |k|
                @topo.edges_at(k).each do |n|
                  next if seen[n.id]

                  seen[n.id] = true
                  queue << n
                end
              end
            end

            Result.new(included: included, unset: unset, ignored: ignored,
                       boundary_keys: boundary_keys(included, unset))
          end

          def classify(edge)
            return :included if @spec.complete?(edge.attrs)
            return :ignored if !@spec.any?(edge.attrs) && (edge.on_face || edge.hidden)

            :unset
          end

          # 미설정 선마다 '가장 가까운 설정된 선'의 사양을 추천값으로 (설정하기 창 기본값)
          SUGGEST_KEYS = %w[line_no size spec material fluid line_uid].freeze

          def suggest(result)
            unset_ids = result.unset.to_h { |e| [e.id, e] }
            out = {}
            queue = []
            result.included.each do |inc|
              @topo.keys_of(inc).each do |k|
                @topo.edges_at(k).each do |n|
                  next unless unset_ids.key?(n.id) && !out.key?(n.id)

                  out[n.id] = inc.attrs.slice(*SUGGEST_KEYS)
                  queue << n
                end
              end
            end
            until queue.empty?
              e = queue.shift
              @topo.keys_of(e).each do |k|
                @topo.edges_at(k).each do |n|
                  next unless unset_ids.key?(n.id) && !out.key?(n.id)

                  out[n.id] = out[e.id]
                  queue << n
                end
              end
            end
            out
          end

          private

          def boundary_keys(included, unset)
            inc_keys = {}
            included.each { |e| @topo.keys_of(e).each { |k| inc_keys[k] = true } }
            keys = {}
            unset.each { |e| @topo.keys_of(e).each { |k| keys[k] = true if inc_keys[k] } }
            keys.keys
          end
        end

        # 테스트·순수 Ruby용 위상: 꼭짓점 키가 없으면 좌표를 격자에 맞춰 키로 쓴다.
        class ListTopology
          def initialize(edges, tol: 0.01)
            @tol = tol
            @at = Hash.new { |h, k| h[k] = [] }
            @keys = {}
            edges.each do |e|
              ks = [e.v0 || key(e.p0), e.v1 || key(e.p1)]
              @keys[e.id] = ks
              ks.uniq.each { |k| @at[k] << e }
            end
          end

          def keys_of(edge) = @keys.fetch(edge.id)
          def edges_at(key) = @at.fetch(key, [])

          private

          def key(p)
            [(p.x / @tol).round, (p.y / @tol).round, (p.z / @tol).round]
          end
        end
      end
    end
  end
end
