# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Project
        # 사이즈 표기 해석: 4" / 4 / 1-1/2" / 1.1/2" / 1 1/2" / 1/2" / 1.5" / 100A / DN100 / d110
        # 결과는 호칭 DN(정수). 사이즈 대응표(DB sizes.csv)로 인치·PE 외경을 DN으로 바꾼다.
        module SizeText
          module_function

          # style: :inch / :a / :dn — 접미사가 없는 숫자만 있을 때 어떻게 읽을지
          def parse(text, db, style: :inch)
            s = text.to_s.strip.upcase.tr('＂“”″', '""""')
            s = s.gsub(%r{(\d)\s+(\d+/\d+)}, '\1-\2').delete(' ') # "1 1/2" → "1-1/2"
            return nil if s.empty?

            if (m = s.match(/\ADN(\d+)\z/)) || (m = s.match(/\A(\d+)A\z/))
              return db.dn_from_a(m[1].to_i)
            end
            if (m = s.match(/\AD(\d+(?:\.\d+)?)\z/))
              return db.dn_from_pe_od(m[1].to_f)
            end

            inch_mark = s.end_with?('"', "''", 'IN', 'INCH')
            core = s.sub(/(?:"|''|INCH|IN)\z/, '')
            if !inch_mark && style != :inch
              return nil unless core.match?(/\A\d+\z/)

              return db.dn_from_a(core.to_i)
            end
            nps = inch_value(core) or return nil
            db.dn_from_nps(nps)
          end

          def inch_value(core)
            case core
            when /\A(\d+)[-.](\d+)\/(\d+)\z/ then Regexp.last_match(1).to_i + (Regexp.last_match(2).to_f / Regexp.last_match(3).to_i)
            when /\A(\d+)\/(\d+)\z/ then Regexp.last_match(1).to_f / Regexp.last_match(2).to_i
            when /\A\d+(?:\.\d+)?\z/ then core.to_f
            end
          end

          def format(dn, db, style: :inch)
            row = db.size(dn)
            case style
            when :a then row ? row[:a_name] : "#{dn}A"
            when :dn then "DN#{dn}"
            else row ? row[:nps_label] : "DN#{dn}"
            end
          end
        end

        # 라인번호 형식 (프로젝트마다 다름): 구분자, 항목 순서, 사이즈 표기
        #   fields 항목: size / fluid / seq / spec / (그 밖의 이름은 그대로 보관만 함, 예: area)
        class LineNumberFormat
          Parsed = Struct.new(:ok, :text, :size, :fluid, :seq, :spec, :parts, :error, keyword_init: true)

          attr_reader :separator, :fields, :size_style

          def self.from_h(h)
            h ||= {}
            new(separator: h['separator'] || h[:separator] || '-',
                fields: (h['fields'] || h[:fields] || %w[size fluid seq spec]).map(&:to_s),
                size_style: (h['size_style'] || h[:size_style] || 'inch').to_sym)
          end

          def initialize(separator: '-', fields: %w[size fluid seq spec], size_style: :inch)
            raise ArgumentError, '구분자가 비어 있습니다' if separator.to_s.empty?

            @separator = separator.to_s
            @fields = fields.map(&:to_s)
            @size_style = size_style.to_sym
          end

          def to_h = { 'separator' => @separator, 'fields' => @fields, 'size_style' => @size_style.to_s }
          def pattern_text = @fields.map { |f| FIELD_NAMES[f] || f }.join(@separator)

          FIELD_NAMES = { 'size' => '사이즈', 'fluid' => '유체', 'seq' => '번호', 'spec' => '스펙' }.freeze

          def parse(text, db)
            str = text.to_s.strip
            return fail(str, '라인번호가 비어 있습니다') if str.empty?

            tokens = str.split(@separator, -1).map(&:strip)
            tokens = merge_size_tokens(tokens, db)
            if tokens.size != @fields.size
              return fail(str, "라인번호 형식이 맞지 않습니다 (기대: #{pattern_text}, 입력: #{str})")
            end

            parts = @fields.zip(tokens).to_h
            empty = parts.select { |_, v| v.empty? }.keys
            return fail(str, "라인번호에 빈 항목이 있습니다: #{empty.map { |f| FIELD_NAMES[f] || f }.join(', ')}") unless empty.empty?

            size = nil
            if parts['size']
              size = SizeText.parse(parts['size'], db, style: @size_style)
              return fail(str, "라인번호의 사이즈 '#{parts['size']}'를 읽을 수 없습니다") unless size
            end
            Parsed.new(ok: true, text: str, size: size, fluid: parts['fluid']&.upcase, seq: parts['seq'],
                       spec: parts['spec']&.upcase, parts: parts)
          end

          def build(db, size:, fluid:, seq:, spec:, **extra)
            vals = { 'size' => size && SizeText.format(size, db, style: @size_style), 'fluid' => fluid, 'seq' => seq,
                     'spec' => spec }.merge(extra.transform_keys(&:to_s))
            @fields.map { |f| vals[f].to_s }.join(@separator)
          end

          private

          def fail(str, msg) = Parsed.new(ok: false, text: str, error: msg)

          # 구분자가 '-'이면 1-1/2" 같은 사이즈가 두 조각으로 나뉘므로 다시 붙인다
          def merge_size_tokens(tokens, db)
            idx = @fields.index('size')
            return tokens if idx.nil? || tokens.size != @fields.size + 1

            joined = "#{tokens[idx]}#{@separator}#{tokens[idx + 1]}"
            return tokens unless SizeText.parse(joined, db, style: @size_style)

            tokens[0...idx] + [joined] + tokens[(idx + 2)..]
          end
        end
      end
    end
  end
end
