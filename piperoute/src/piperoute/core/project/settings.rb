# frozen_string_literal: true

require 'json'

module HyeRyeonTools
  module PipeRoute
    module Core
      module Project
        # 프로젝트 설정: 유체 코드표, 스펙 코드표, 라인번호 형식, 엔진 설정 덮어쓰기.
        # .skp 모델 속성에 JSON으로 저장한다 (저장·읽기는 su/project_store.rb).
        class ProjectSettings
          VERSION = 1
          Fluid = Struct.new(:code, :name, :color, :tag, keyword_init: true) do
            def tag_name = tag.to_s.empty? ? "PR-유체-#{code}" : tag
            def group_name = "#{code} #{name}"
            def to_h = { 'code' => code, 'name' => name, 'color' => color, 'tag' => tag }
          end
          SpecCode = Struct.new(:code, :class_id, :note, keyword_init: true) do
            def to_h = { 'code' => code, 'class_id' => class_id, 'note' => note }
          end

          UNASSIGNED = Fluid.new(code: '', name: '미지정', color: [160, 160, 160], tag: 'PR-유체-미지정')

          attr_reader :fluids, :spec_codes, :engine
          attr_writer :engine
          attr_accessor :line_format, :seq

          def self.empty
            new(fluids: [], spec_codes: [], line_format: LineNumberFormat.new, engine: {}, seq: 0)
          end

          # 회사 기본 템플릿 폴더(fluids.csv, spec_codes.csv, line_format.json)에서 만든다
          def self.from_template(dir)
            dir = dir.to_s.dup.force_encoding(Encoding::UTF_8)
            s = empty
            s.import_fluids_csv(File.read(File.join(dir, 'fluids.csv'), mode: 'rb:BOM|UTF-8'))
            s.import_spec_codes_csv(File.read(File.join(dir, 'spec_codes.csv'), mode: 'rb:BOM|UTF-8'))
            fmt = File.join(dir, 'line_format.json')
            s.line_format = LineNumberFormat.from_h(JSON.parse(File.read(fmt, mode: 'rb:BOM|UTF-8'))) if File.file?(fmt)
            s
          end

          def self.from_json(text)
            h = JSON.parse(text)
            ver = h['version'].to_i
            raise ArgumentError, "더 새로운 버전(#{ver})의 프로젝트 설정입니다. 플러그인을 업데이트하세요" if ver > VERSION

            new(fluids: (h['fluids'] || []).map { |f| Fluid.new(code: f['code'], name: f['name'], color: f['color'], tag: f['tag']) },
                spec_codes: (h['spec_codes'] || []).map { |c| SpecCode.new(code: c['code'], class_id: c['class_id'], note: c['note']) },
                line_format: LineNumberFormat.from_h(h['line_format']), engine: h['engine'] || {}, seq: h['seq'].to_i)
          end

          def initialize(fluids:, spec_codes:, line_format:, engine:, seq:)
            @fluids = fluids
            @spec_codes = spec_codes
            @line_format = line_format
            @engine = engine
            @seq = seq
          end

          def to_h
            { 'version' => VERSION, 'fluids' => @fluids.map(&:to_h), 'spec_codes' => @spec_codes.map(&:to_h),
              'line_format' => @line_format.to_h, 'engine' => @engine, 'seq' => @seq }
          end

          def to_json(*) = JSON.generate(to_h)

          def empty? = @fluids.empty? && @spec_codes.empty?

          def fluid(code) = @fluids.find { |f| f.code.casecmp?(code.to_s) }

          def add_fluid(code, name:, color: [128, 128, 128], tag: nil)
            raise ArgumentError, '유체 코드가 비어 있습니다' if code.to_s.strip.empty?
            raise ArgumentError, "유체 코드 '#{code}'가 이미 있습니다" if fluid(code)

            f = Fluid.new(code: code.to_s.strip.upcase, name: name.to_s.strip, color: color, tag: tag)
            @fluids << f
            f
          end

          def set_spec_code(code, class_id, note: nil)
            @spec_codes.reject! { |c| c.code.casecmp?(code) }
            @spec_codes << SpecCode.new(code: code.to_s.strip.upcase, class_id: class_id, note: note)
          end

          # 스펙 코드(A1) 또는 배관 스펙 ID(CS150-SCH40)를 배관 스펙 ID로
          def class_id_for(spec, db)
            s = spec.to_s.strip
            return nil if s.empty?

            hit = @spec_codes.find { |c| c.code.casecmp?(s) }
            return hit.class_id if hit
            return s if db.piping_class(s)

            nil
          end

          # 간편 모드 라인 이름 LINE-001 …
          def next_simple_name
            @seq += 1
            format('LINE-%03d', @seq)
          end

          # ---------------- CSV ----------------
          FLUID_HEADER = %w[code name color tag].freeze
          SPEC_HEADER = %w[code class_id note].freeze

          # replace: true면 기존 표를 비우고 넣음, false면 같은 코드는 덮어쓰고 나머지는 추가. 반환: 오류 목록
          def import_fluids_csv(text, replace: true)
            table = DB::CsvReader.parse(text, 'fluids.csv')
            errs = header_errors(table, %w[code name])
            return errs unless errs.empty?

            @fluids.clear if replace
            table.rows.each do |r|
              code = r['code']&.upcase
              next errs << "#{r.line}행: 유체 코드가 비어 있습니다" unless code

              color = parse_color(r['color'])
              errs << "#{r.line}행: 색 '#{r['color']}'을(를) 읽을 수 없습니다 (예: 0;120;255)" if r['color'] && !color
              @fluids.reject! { |f| f.code == code }
              @fluids << Fluid.new(code: code, name: r['name'] || code, color: color || [128, 128, 128], tag: r['tag'])
            end
            errs
          end

          def import_spec_codes_csv(text, replace: true)
            table = DB::CsvReader.parse(text, 'spec_codes.csv')
            errs = header_errors(table, %w[code class_id])
            return errs unless errs.empty?

            @spec_codes.clear if replace
            table.rows.each do |r|
              next errs << "#{r.line}행: 스펙 코드 또는 배관 스펙이 비어 있습니다" unless r['code'] && r['class_id']

              set_spec_code(r['code'], r['class_id'], note: r['note'])
            end
            errs
          end

          def export_fluids_csv
            DB::CsvReader.generate(FLUID_HEADER, @fluids.map do |f|
              { 'code' => f.code, 'name' => f.name, 'color' => Array(f.color).join(';'), 'tag' => f.tag }
            end)
          end

          def export_spec_codes_csv
            DB::CsvReader.generate(SPEC_HEADER, @spec_codes.map(&:to_h))
          end

          # 스펙 코드표가 가리키는 배관 스펙이 DB에 있는지
          def validate(db)
            @spec_codes.reject { |c| db.piping_class(c.class_id) }
                       .map { |c| "스펙 코드 #{c.code}: 배관 스펙 '#{c.class_id}'이(가) 회사 DB에 없습니다" }
          end

          private

          def header_errors(table, need)
            miss = need - table.header
            miss.empty? ? [] : ["필수 열이 없습니다: #{miss.join(', ')}"]
          end

          def parse_color(text)
            return nil if text.nil?

            nums = text.split(/[;,\s]+/).reject(&:empty?)
            return nil unless nums.size == 3 && nums.all? { |n| n.match?(/\A\d{1,3}\z/) && n.to_i <= 255 }

            nums.map(&:to_i)
          end
        end
      end
    end
  end
end
