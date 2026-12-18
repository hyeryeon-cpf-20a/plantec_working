# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module DB
        # 회사 공통 DB. CSV 시트를 읽고 검증·색인해서 조회 메서드를 제공한다.
        #
        #   db = CompanyDB.load(플러그인db폴더, override_dir: 공유폴더)   # 공유 폴더에 있는 파일이 우선
        #   db.errors / db.warnings   (한국어 메시지)
        class CompanyDB
          ClassAtSize = Struct.new(:class_id, :name, :dn, :material, :pipe_std, :fitting_std, :flange_std, :thk_class,
                                   :joint_id, :flange_rating, :flange_type, :elbow_default, :reducer_default,
                                   :fittings_allowed, :gasket_type, keyword_init: true)

          attr_reader :errors, :warnings, :incomplete, :sources

          def self.load(dir, override_dir: nil)
            texts = {}
            sources = {}
            Schema::SHEETS.each_value do |sh|
              [override_dir, dir].compact.each do |d|
                path = File.join(d.to_s.dup.force_encoding(Encoding::UTF_8), sh.file)
                next unless File.file?(path)

                texts[sh.name] = File.read(path, mode: 'rb:BOM|UTF-8')
                sources[sh.name] = path
                break
              end
            end
            new(texts, sources)
          end

          # texts: { 시트이름(Symbol) => CSV 문자열 }
          def initialize(texts, sources = {})
            @errors = []
            @warnings = []
            @incomplete = Hash.new { |h, k| h[k] = [] }
            @sources = sources
            @rows = {}
            Schema::SHEETS.each_value do |sh|
              text = texts[sh.name]
              if text.nil?
                @errors << "#{sh.file}(#{sh.title}) 파일이 없습니다"
                @rows[sh.name] = []
                next
              end
              @rows[sh.name] = load_sheet(sh, text)
            end
            build_indexes
            cross_check
          end

          def ok? = @errors.empty?
          def rows(sheet) = @rows.fetch(sheet)

          # ---------------- 조회 ----------------
          def size(dn) = @size_by_dn[dn]
          def dn_from_nps(nps) = @size_by_nps[nps.to_f]&.fetch(:dn)
          def dn_from_a(a) = (@size_by_dn[a.to_i] ? a.to_i : nil)
          def dn_from_pe_od(od) = @size_by_pe[od.to_f]&.fetch(:dn)
          def sizes = rows(:sizes)

          def material(id) = @materials[id]
          def piping_class(id) = @classes[id]
          def class_ids = @classes.keys

          # 사이즈별 예외(class_sizes)를 반영한 배관 스펙
          def class_at(class_id, dn)
            c = @classes[class_id] or return nil
            h = {
              class_id: c[:class_id], name: c[:name], dn: dn, material: @materials[c[:material_id]],
              pipe_std: c[:pipe_std], fitting_std: c[:fitting_std], flange_std: c[:flange_std], thk_class: c[:thk_class],
              joint_id: c[:joint_id], flange_rating: c[:flange_rating], flange_type: c[:flange_type],
              elbow_default: c[:elbow_default] || 'LR', reducer_default: c[:reducer_default] || 'CON',
              fittings_allowed: c[:fittings_allowed], gasket_type: c[:gasket_type]
            }
            (@class_sizes[class_id] || []).each do |r|
              next unless dn && dn >= r[:dn_from] && dn <= r[:dn_to]

              %i[thk_class joint_id flange_type elbow_default].each { |k| h[k] = r[k] if r[k] }
            end
            ClassAtSize.new(**h)
          end

          def class_covers?(class_id, dn)
            c = @classes[class_id] or return false
            (c[:dn_min].nil? || dn >= c[:dn_min]) && (c[:dn_max].nil? || dn <= c[:dn_max])
          end

          def pipe_row(pipe_std, dn, thk_class) = @pipes[[pipe_std, dn, thk_class]]

          # 배관 스펙 + 사이즈 → 관 치수 행 (외경·두께가 있는 것만)
          def pipe(class_id, dn)
            ca = class_at(class_id, dn) or return nil
            pipe_row(ca.pipe_std, dn, ca.thk_class)
          end

          # 관 단위중량 kg/m: 표 값이 있으면 그 값, 없으면 외경·두께·밀도로 계산 π(D−t)t·ρ
          def pipe_unit_weight(class_id, dn)
            row = pipe(class_id, dn) or return nil
            return row[:unit_wt] if row[:unit_wt]

            rho = class_at(class_id, dn).material&.fetch(:density, nil) or return nil
            Math::PI * (row[:od] - row[:thk]) * row[:thk] * rho * 1e-6
          end

          # 피팅: 두께등급이 맞는 행 → 두께 무관 행 순서로 찾는다
          def fitting(std, type, dn1, dn2 = nil, thk_class = nil)
            (thk_class && @fittings[[std, type, dn1, dn2, thk_class]]) || @fittings[[std, type, dn1, dn2, nil]]
          end

          def flange(std, rating, type, dn) = @flanges[[std, rating.to_s, type, dn]]
          def gasket(std, rating, type, dn) = @gaskets[[std, rating.to_s, type, dn]]
          def component_type(id) = @components[id]
          def component_types = rows(:components)
          def part_material(material_id) = @part_materials[material_id]

          # 밸브·부품 치수. 같은 등급·끝단이 없으면 같은 종류의 다른 등급 값을 쓰고 substituted=true
          def component_dim(type_id, dn, rating: nil, end_type: nil)
            list = @component_dims[[type_id, dn]] || []
            exact = list.find { |r| (rating.nil? || r[:rating] == rating.to_s) && (end_type.nil? || r[:end_type] == end_type) }
            return [exact, false] if exact
            return [list.first, true] unless list.empty?

            [nil, false]
          end

          # 접합 방식: 사이즈 전용 행 → 공통 행(dn 빈칸)
          def joint(joint_id, dn)
            @joints[[joint_id, dn]] || @joints[[joint_id, nil]]
          end

          private

          def load_sheet(sh, text)
            table = CsvReader.parse(text, sh.file)
            missing = (sh.key + sh.required).uniq.map(&:to_s) - table.header
            unless missing.empty?
              @errors << "#{sh.file}: 필수 열이 없습니다 — #{missing.join(', ')}"
              return []
            end
            seen = {}
            out = []
            table.rows.each do |r|
              row = { _line: r.line }
              bad = false
              sh.cols.each do |col, type|
                val, err = Schema.convert(type, r.values[col.to_s])
                if err
                  @errors << "#{sh.file} #{r.line}행 '#{col}' 값 '#{r.values[col.to_s]}': #{err}"
                  bad = true
                end
                row[col] = val
              end
              next if bad

              blank = sh.required.select { |c| row[c].nil? }
              unless blank.empty?
                @errors << "#{sh.file} #{r.line}행: 필수 값이 비어 있습니다 — #{blank.join(', ')}"
                next
              end
              if row[:status] && !Schema::STATUSES.include?(row[:status])
                @warnings << "#{sh.file} #{r.line}행: 확인상태 '#{row[:status]}'는 #{Schema::STATUSES.join('/')} 중 하나여야 합니다"
              end
              key = sh.key.map { |k| row[k] }
              if seen[key]
                @errors << "#{sh.file} #{r.line}행: #{seen[key]}행과 같은 키(#{key.compact.join(' / ')})가 중복됩니다"
                next
              end
              seen[key] = r.line
              if sh.data.any? { |c| row[c].nil? }
                row[:_incomplete] = true
                @incomplete[sh.name] << row
              end
              if sh.name == :components && !Schema::PLACEMENTS.include?(row[:placement])
                @errors << "#{sh.file} #{r.line}행: 배치방식 '#{row[:placement]}'는 #{Schema::PLACEMENTS.join('/')} 중 하나여야 합니다"
                next
              end
              out << row
            end
            out
          end

          def complete(sheet) = rows(sheet).reject { |r| r[:_incomplete] }

          def build_indexes
            @size_by_dn = complete(:sizes).to_h { |r| [r[:dn], r] }
            @size_by_nps = complete(:sizes).to_h { |r| [r[:nps], r] }
            @size_by_pe = rows(:sizes).select { |r| r[:pe_od] }.to_h { |r| [r[:pe_od], r] }
            @materials = rows(:materials).to_h { |r| [r[:material_id], r] }
            @classes = rows(:piping_classes).to_h { |r| [r[:class_id], r] }
            @class_sizes = rows(:class_sizes).group_by { |r| r[:class_id] }
            @pipes = complete(:pipe_dims).select { |r| r[:dn] }.to_h { |r| [[r[:pipe_std], r[:dn], r[:thk_class]], r] }
            @fittings = rows(:fittings).to_h { |r| [[r[:fitting_std], r[:type], r[:dn1], r[:dn2], r[:thk_class]], r] }
            @flanges = complete(:flanges).to_h { |r| [[r[:flange_std], r[:rating], r[:type], r[:dn]], r] }
            @gaskets = complete(:gaskets).to_h { |r| [[r[:flange_std], r[:rating], r[:gasket_type], r[:dn]], r] }
            @components = rows(:components).to_h { |r| [r[:type_id], r] }
            @component_dims = complete(:component_dims).group_by { |r| [r[:type_id], r[:dn]] }
            @joints = rows(:joints).to_h { |r| [[r[:joint_id], r[:dn]], r] }
            @part_materials = rows(:part_materials).to_h { |r| [r[:material_id], r] }
          end

          def cross_check
            pipe_stds = rows(:pipe_dims).map { |r| r[:pipe_std] }.uniq
            fit_stds = rows(:fittings).map { |r| r[:fitting_std] }.uniq
            joints = rows(:joints).map { |r| r[:joint_id] }.uniq
            rows(:piping_classes).each do |c|
              where = "piping_classes.csv #{c[:_line]}행(#{c[:class_id]})"
              @errors << "#{where}: 재질 '#{c[:material_id]}'이(가) materials.csv에 없습니다" unless @materials[c[:material_id]]
              @warnings << "#{where}: 관 치수 체계 '#{c[:pipe_std]}' 행이 pipe_dims.csv에 없습니다" unless pipe_stds.include?(c[:pipe_std])
              if c[:fitting_std] && !fit_stds.include?(c[:fitting_std])
                @warnings << "#{where}: 피팅 치수 '#{c[:fitting_std]}' 행이 fittings.csv에 없어 엘보·티를 만들 수 없습니다"
              end
              @warnings << "#{where}: 접합 '#{c[:joint_id]}'이(가) joints.csv에 없습니다" unless joints.include?(c[:joint_id])
            end
            rows(:class_sizes).each do |r|
              next if @classes[r[:class_id]]

              @errors << "class_sizes.csv #{r[:_line]}행: 배관 스펙 '#{r[:class_id]}'이(가) 없습니다"
            end
            rows(:materials).each do |m|
              next if m[:default_class].nil? || @classes[m[:default_class]]

              @warnings << "materials.csv #{m[:_line]}행: 기본 스펙 '#{m[:default_class]}'이(가) piping_classes.csv에 없습니다"
            end
            rows(:component_dims).each do |r|
              next if @components[r[:type_id]]

              @errors << "component_dims.csv #{r[:_line]}행: 부품 종류 '#{r[:type_id]}'이(가) components.csv에 없습니다"
            end
            @incomplete.each do |sheet, list|
              groups = list.group_by { |r| r[:pipe_std] || r[:type_id] || r[:flange_std] || r[:fitting_std] || '' }
              desc = groups.map { |g, l| "#{g} #{l.size}행" }.join(', ')
              @warnings << "#{Schema::SHEETS[sheet].file}: 값이 비어 있어 쓰지 않는 행 #{list.size}개 (#{desc})"
            end
          end
        end
      end
    end
  end
end
