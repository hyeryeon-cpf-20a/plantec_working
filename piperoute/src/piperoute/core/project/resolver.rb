# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Project
        # 선 속성(라인번호·사이즈·스펙·재질) + 프로젝트 설정 + 회사 DB → 생성에 쓸 값.
        #   - 라인번호가 있으면 해석해서 사이즈·유체·스펙을 채운다 (선에 직접 넣은 값이 있으면 그 값이 우선,
        #     라인번호의 사이즈는 line_no_size로 남겨 검사에서 불일치를 표시)
        #   - 라인번호가 없으면 간편 모드: 사이즈 + (배관 스펙 또는 재질)만 있으면 된다
        class Resolver
          Resolved = Struct.new(:mode, :line_no, :size, :fluid, :class_id, :material_id, :line_no_size, :errors,
                                :warnings, :unknown_fluid, keyword_init: true) do
            def complete? = !size.nil? && !class_id.nil?
            def simple? = mode == :simple

            def attrs
              h = { 'size' => size, 'class_id' => class_id, 'fluid' => fluid, 'line_no' => line_no }
              h['line_no_size'] = line_no_size if line_no_size
              h.compact
            end
          end

          def initialize(settings, db)
            @st = settings
            @db = db
            @cache = {}
          end

          def resolve(attrs)
            key = attrs.slice('line_no', 'size', 'spec', 'material', 'fluid')
            @cache[key] ||= compute(key)
          end

          # EdgeInfo 목록에 해석 결과를 합친 사본을 돌려준다
          def enrich(edge_infos)
            edge_infos.map do |e|
              r = resolve(e.attrs)
              e.dup.tap { |c| c.attrs = e.attrs.merge(r.attrs) }
            end
          end

          # 해석 오류·경고를 확인표시로 (선 하나마다 한 건)
          def issues(edge_infos)
            seen = {}
            edge_infos.flat_map do |e|
              key = e.attrs.slice('line_no', 'size', 'spec', 'material')
              next [] if seen[key] # 같은 사양의 선은 한 번만 표시

              seen[key] = true
              r = resolve(e.attrs)
              mid = e.p0 + ((e.p1 - e.p0) * 0.5)
              r.errors.map { |m| Graph::Issue.new(kind: :spec_error, severity: :error, pos: mid, link_ids: [e.id], message: m) } +
                r.warnings.map { |m| Graph::Issue.new(kind: :spec_warning, severity: :warning, pos: mid, link_ids: [e.id], message: m) }
            end
          end

          # 유체 코드표에 없는 유체 코드 (생성 전에 이름·색을 물어볼 대상)
          def unknown_fluids(edge_infos)
            edge_infos.filter_map { |e| resolve(e.attrs).unknown_fluid }.uniq.sort
          end

          # Collector용: '사양 완전' 판정을 해석 결과 기준으로
          def spec_check = SpecCheckAdapter.new(self)

          SpecCheckAdapter = Struct.new(:resolver) do
            def complete?(attrs) = !attrs.nil? && resolver.resolve(attrs).complete?
            def any?(attrs) = Graph::SpecCheck.any?(attrs)
          end

          private

          def blank(v) = Graph::SpecCheck.blank_to_nil(v)

          def compute(a)
            errors = []
            warnings = []
            line_no = blank(a['line_no'])
            size = Graph::SpecCheck.size_of(a)
            size = size.to_i if size
            spec = blank(a['spec'])
            fluid = blank(a['fluid'])&.upcase
            material = blank(a['material'])
            line_no_size = nil
            mode = :simple

            if line_no
              mode = :line
              parsed = @st.line_format.parse(line_no, @db)
              if parsed.ok
                line_no_size = parsed.size
                size ||= parsed.size
                fluid ||= parsed.fluid
                spec ||= parsed.spec
              else
                mode = :invalid
                errors << parsed.error
              end
            end

            class_id = nil
            if spec
              class_id = @st.class_id_for(spec, @db)
              errors << "스펙 코드 '#{spec}'이(가) 프로젝트 스펙 코드표와 회사 DB에 없습니다" unless class_id
            elsif material
              m = @db.material(material)
              if m.nil?
                errors << "재질 '#{material}'이(가) 회사 DB에 없습니다"
              elsif (class_id = m[:default_class]).nil?
                errors << "재질 '#{material}'에 간편 모드 기본 스펙이 지정되어 있지 않습니다"
              end
            end
            errors << '사이즈가 없습니다' unless size
            errors << '배관 스펙(또는 재질)이 없습니다' unless spec || material

            if size && class_id
              if !@db.class_covers?(class_id, size)
                warnings << "배관 스펙 #{class_id}의 사용 범위 밖 사이즈입니다 (DN#{size})"
              elsif @db.pipe(class_id, size).nil?
                warnings << "배관 스펙 #{class_id}에 DN#{size} 관 치수가 없습니다 (회사 DB 입력 필요)"
              end
            end

            unknown = fluid && mode == :line && @st.fluid(fluid).nil? ? fluid : nil
            Resolved.new(mode: mode, line_no: line_no, size: size, fluid: fluid, class_id: class_id,
                         material_id: material || (class_id && @db.piping_class(class_id)&.fetch(:material_id)),
                         line_no_size: line_no_size, errors: errors, warnings: warnings, unknown_fluid: unknown)
          end
        end
      end
    end
  end
end
