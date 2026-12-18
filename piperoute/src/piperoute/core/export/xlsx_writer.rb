# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Export
        # 외부 gem 없이 .xlsx를 만든다 (OOXML + ZipWriter). 문자열은 인라인 문자열, 수식은 <f>로 넣어
        # 엑셀이 열 때 계산한다 (calcPr fullCalcOnLoad).
        #
        #   x = XlsxWriter.new
        #   sh = x.sheet('재질별', widths: [12, 20])
        #   sh.row(['품목', 1.5, XlsxWriter.f('SUM(B2:B9)', :n3)], style: :text)
        #   x.write(path)
        class XlsxWriter
          STYLES = { default: 0, header: 1, n3: 2, n2: 3, input: 4, int: 5, title: 6, text: 7, total: 8 }.freeze

          Cell = Struct.new(:value, :style, :formula)

          def self.f(formula, style = nil) = Cell.new(nil, style, formula)
          def self.c(value, style) = Cell.new(value, style, nil)

          class Sheet
            attr_reader :name, :rows, :widths

            def initialize(name, widths)
              @name = name
              @rows = []
              @widths = widths
            end

            # style: 이 행의 기본 형식 (셀이 Cell이면 그 셀의 형식이 우선)
            def row(cells, style: nil)
              @rows << cells.map { |c| c.is_a?(Cell) ? c : Cell.new(c, style, nil) }
              @rows.size # 엑셀 행 번호 (1부터)
            end
          end

          def initialize
            @sheets = []
          end

          def sheet(name, widths: [])
            safe = name.to_s.tr('[]:*?/\\', '_')[0, 31]
            s = Sheet.new(safe, widths)
            @sheets << s
            s
          end

          def to_s
            zip = ZipWriter.new
            zip.add('[Content_Types].xml', content_types)
            zip.add('_rels/.rels', root_rels)
            zip.add('xl/workbook.xml', workbook)
            zip.add('xl/_rels/workbook.xml.rels', workbook_rels)
            zip.add('xl/styles.xml', styles)
            @sheets.each_with_index { |s, i| zip.add("xl/worksheets/sheet#{i + 1}.xml", sheet_xml(s)) }
            zip.to_s
          end

          def write(path) = File.binwrite(path, to_s)

          def self.col_name(i)
            s = +''
            n = i + 1
            while n.positive?
              n, r = (n - 1).divmod(26)
              s.prepend((65 + r).chr)
            end
            s
          end

          private

          HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
          RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

          def esc(s)
            s.to_s.gsub('&', '&amp;').gsub('<', '&lt;').gsub('>', '&gt;').gsub('"', '&quot;')
             .gsub(/[\x00-\x08\x0B\x0C\x0E-\x1F]/, '')
          end

          def content_types
            sheets = @sheets.each_index.map do |i|
              %(<Override PartName="/xl/worksheets/sheet#{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>)
            end.join
            "#{HEAD}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">" \
              '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' \
              '<Default Extension="xml" ContentType="application/xml"/>' \
              '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' \
              '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' \
              "#{sheets}</Types>"
          end

          def root_rels
            "#{HEAD}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" \
              '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' \
              '</Relationships>'
          end

          def workbook
            sheets = @sheets.each_with_index.map do |s, i|
              %(<sheet name="#{esc(s.name)}" sheetId="#{i + 1}" r:id="rId#{i + 1}"/>)
            end.join
            "#{HEAD}<workbook xmlns=\"#{NS}\" xmlns:r=\"#{RNS}\"><sheets>#{sheets}</sheets>" \
              '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'
          end

          def workbook_rels
            rels = @sheets.each_index.map do |i|
              %(<Relationship Id="rId#{i + 1}" Type="#{RNS}/worksheet" Target="worksheets/sheet#{i + 1}.xml"/>)
            end
            rels << %(<Relationship Id="rId#{@sheets.size + 1}" Type="#{RNS}/styles" Target="styles.xml"/>)
            "#{HEAD}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">#{rels.join}</Relationships>"
          end

          def styles
            border = '<left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right>' \
                     '<top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/>'
            "#{HEAD}<styleSheet xmlns=\"#{NS}\">" \
              '<numFmts count="2"><numFmt numFmtId="164" formatCode="0.000"/><numFmt numFmtId="165" formatCode="0.00"/></numFmts>' \
              '<fonts count="3"><font><sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>' \
              '<font><b/><sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>' \
              '<font><b/><sz val="13"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font></fonts>' \
              '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' \
              '<fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/><bgColor indexed="64"/></patternFill></fill>' \
              '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills>' \
              "<borders count=\"2\"><border><left/><right/><top/><bottom/><diagonal/></border><border>#{border}</border></borders>" \
              '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' \
              '<cellXfs count="9">' \
              '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' \
              '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' \
              '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' \
              '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' \
              '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' \
              '<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' \
              '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' \
              '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' \
              '<xf numFmtId="165" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' \
              '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
          end

          def sheet_xml(s)
            cols = s.widths.each_with_index.map do |w, i|
              %(<col min="#{i + 1}" max="#{i + 1}" width="#{w}" customWidth="1"/>)
            end.join
            rows = s.rows.each_with_index.map do |cells, ri|
              r = ri + 1
              cx = cells.each_with_index.filter_map { |c, ci| cell_xml(c, "#{XlsxWriter.col_name(ci)}#{r}") }.join
              %(<row r="#{r}">#{cx}</row>)
            end.join
            "#{HEAD}<worksheet xmlns=\"#{NS}\" xmlns:r=\"#{RNS}\">" \
              "#{cols.empty? ? '' : "<cols>#{cols}</cols>"}<sheetData>#{rows}</sheetData></worksheet>"
          end

          def cell_xml(c, ref)
            s = STYLES.fetch(c.style || :default, 0)
            sa = s.zero? ? '' : %( s="#{s}")
            if c.formula
              %(<c r="#{ref}"#{sa}><f>#{esc(c.formula)}</f></c>)
            elsif c.value.nil?
              s.zero? ? nil : %(<c r="#{ref}"#{sa}/>)
            elsif c.value.is_a?(Numeric)
              v = c.value.is_a?(Float) && !c.value.finite? ? 0 : c.value
              %(<c r="#{ref}"#{sa}><v>#{v}</v></c>)
            else
              %(<c r="#{ref}"#{sa} t="inlineStr"><is><t xml:space="preserve">#{esc(c.value)}</t></is></c>)
            end
          end
        end
      end
    end
  end
end
