# frozen_string_literal: true

require 'csv'

module HyeRyeonTools
  module PipeRoute
    module Core
      module DB
        # CSV(UTF-8, BOM 허용) 읽기. 첫 줄 = 열 이름, '#'으로 시작하는 줄 = 설명(무시), 빈 칸 = nil.
        # 한글이 들어간 Windows 경로에서도 동작하도록 경로를 UTF-8로 다룬다.
        module CsvReader
          Row = Struct.new(:line, :values) do
            def [](k) = values[k]
          end

          Table = Struct.new(:path, :header, :rows)

          module_function

          def read_file(path)
            path = path.to_s.dup.force_encoding(Encoding::UTF_8)
            text = File.read(path, mode: 'rb:BOM|UTF-8')
            parse(text, path)
          end

          def parse(text, path = '(문자열)')
            text = text.dup.force_encoding(Encoding::UTF_8)
            text = text.sub(/\A\uFEFF/, '')
            raise ArgumentError, "#{File.basename(path)}: UTF-8 형식이 아닙니다 (엑셀에서 'CSV UTF-8'로 저장하세요)" unless text.valid_encoding?

            header = nil
            rows = []
            CSV.parse(text, liberal_parsing: true).each_with_index do |cells, i|
              line = i + 1
              next if cells.nil? || cells.all? { |c| c.nil? || c.strip.empty? }
              next if cells[0].to_s.lstrip.start_with?('#')

              if header.nil?
                header = cells.map { |c| c.to_s.strip }
                next
              end
              vals = {}
              header.each_with_index do |h, k|
                next if h.empty?

                v = cells[k]&.strip
                vals[h] = v.nil? || v.empty? ? nil : v
              end
              rows << Row.new(line, vals)
            end
            Table.new(path, header || [], rows)
          end

          def generate(header, rows)
            out = +"\uFEFF"
            out << CSV.generate_line(header)
            rows.each { |r| out << CSV.generate_line(header.map { |h| r[h] }) }
            out
          end
        end
      end
    end
  end
end
