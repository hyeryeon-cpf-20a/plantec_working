# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 물량(MTO) 집계. 입력은 부품 인스턴스의 PipeRoute_Part 속성 해시 목록 (형상과 무관).
      #   - 직관: 실제 길이(cut_length) 합, m. 정척 개수 = 올림(길이 ÷ 정척)
      #   - 중량: 반올림 없이 합산, 표시할 때만 반올림. 추정이 섞이면 '추정', 중량 없는 부품이 있으면 '중량 미포함'
      #   - 경계 부품(티·리듀서)은 생성 때 한 라인에만 들어가므로 중복 집계 없음
      module Mto
        KIND_ORDER = %w[PIPE ELL TEE RED FLG GSK BOLT VALVE].freeze
        KIND_NAME = { 'PIPE' => '직관', 'ELL' => '엘보', 'TEE' => '티', 'RED' => '리듀서', 'FLG' => '플랜지',
                      'GSK' => '가스켓', 'BOLT' => '볼트·너트', 'VALVE' => '밸브·부품' }.freeze

        Item = Struct.new(:key, :kind, :desc, :size_text, :material, :grade, :unit, :qty, :weight, :estimated,
                          :missing, :stock_m, :count, keyword_init: true) do
          def kind_name = KIND_NAME[kind] || kind
          def length_m = unit == 'm' ? qty : nil
          def pieces = unit == 'm' && stock_m.to_f.positive? ? (qty / stock_m - 1e-9).ceil : nil

          def flags
            f = []
            f << '추정' if estimated
            f << '중량 미포함' if missing
            f.join(', ')
          end
        end

        LineSum = Struct.new(:line_no, :fluid, :centerline_m, :pipe_m, :pipe_wt, :fittings, :flanges, :valves,
                             :weight, :estimated, :missing, keyword_init: true) do
          def flags
            f = []
            f << '추정' if estimated
            f << '중량 미포함' if missing
            f.join(', ')
          end
        end

        class Report
          attr_reader :parts, :lines

          # parts: [attrs Hash]  lines: { line_no => { fluid:, centerline_mm: } }
          def initialize(parts, lines: {})
            @parts = parts
            @lines = lines
          end

          def by_material = aggregate(@parts) { |a| a['material'].to_s.empty? ? '(재질 없음)' : a['material'] }
          def by_fluid = aggregate(@parts) { |a| a['fluid'].to_s.empty? ? '미지정' : a['fluid'] }
          def detail = aggregate(@parts) { |a| a['line_no'].to_s }

          def total_weight = @parts.sum { |a| a['wt'].to_f }
          def total_pipe_m = @parts.select { |a| a['kind'] == 'PIPE' }.sum { |a| a['cut_length'].to_f } / 1000.0
          def total_centerline_m = @lines.values.sum { |l| l[:centerline_mm].to_f } / 1000.0

          def by_line
            names = (@parts.map { |a| a['line_no'].to_s } + @lines.keys).uniq.sort
            names.map do |ln|
              list = @parts.select { |a| a['line_no'].to_s == ln }
              info = @lines[ln] || {}
              pipes = list.select { |a| a['kind'] == 'PIPE' }
              LineSum.new(line_no: ln, fluid: info[:fluid] || list.first&.fetch('fluid', ''),
                          centerline_m: info[:centerline_mm].to_f / 1000.0,
                          pipe_m: pipes.sum { |a| a['cut_length'].to_f } / 1000.0,
                          pipe_wt: pipes.sum { |a| a['wt'].to_f },
                          fittings: list.count { |a| %w[ELL TEE RED].include?(a['kind']) },
                          flanges: list.count { |a| a['kind'] == 'FLG' },
                          valves: list.count { |a| a['kind'] == 'VALVE' },
                          weight: list.sum { |a| a['wt'].to_f },
                          estimated: list.any? { |a| a['wt_src'] == '추정' },
                          missing: list.any? { |a| a['wt_src'] == '미포함' && a['kind'] != 'GSK' })
            end
          end

          # 그룹 → [Item] (그룹 이름 순, 그 안은 종류·품목·규격 순)
          def aggregate(list)
            groups = Hash.new { |h, k| h[k] = {} }
            list.each do |a|
              g = yield(a)
              entries(a).each do |e|
                it = (groups[g][e[:key]] ||= Item.new(**e.slice(:key, :kind, :desc, :size_text, :material, :grade, :unit,
                                                                 :stock_m), qty: 0.0, weight: 0.0, estimated: false,
                                                                                missing: false, count: 0))
                it.qty += e[:qty]
                it.count += 1
                it.weight += e[:weight].to_f
                it.estimated ||= e[:src] == '추정'
                it.missing ||= e[:src] == '미포함'
              end
            end
            groups.keys.sort.to_h do |g|
              [g, groups[g].values.sort_by { |i| [KIND_ORDER.index(i.kind) || 99, i.desc, size_sort(i), i.material.to_s] }]
            end
          end

          private

          def size_sort(item) = -(item.size_text.to_s[/\d+(\.\d+)?/].to_f)

          def entries(a)
            kind = a['kind'].to_s
            material = if kind == 'PIPE' || a['part_material'].to_s.empty? then a['mat_name'].to_s
                       else a['part_material'].to_s
                       end
            grade = %w[FLG GSK VALVE].include?(kind) ? a['rating'].to_s : a['thk_class'].to_s
            out = []
            unit = kind == 'PIPE' ? 'm' : 'EA'
            qty = kind == 'PIPE' ? a['cut_length'].to_f / 1000.0 : 1.0
            key = [kind, a['desc'], a['size_text'], material, grade, a['class_id']].join('|')
            out << { key: key, kind: kind, desc: a['desc'].to_s, size_text: a['size_text'].to_s, material: material,
                     grade: grade, unit: unit, qty: qty, weight: a['wt'].to_f, src: a['wt_src'],
                     stock_m: a['stock_m'].to_f }
            if kind == 'GSK' && a['bolt_n'].to_i.positive?
              bl = a['bolt_len'].to_f.positive? ? "L#{a['bolt_len'].to_f.round}" : '길이 미입력'
              size = "#{a['bolt_size']} × #{bl}"
              out << { key: "BOLT|#{size}", kind: 'BOLT', desc: '스터드볼트·너트 세트', size_text: size, material: '',
                       grade: a['rating'].to_s, unit: '세트', qty: a['bolt_n'].to_f, weight: 0.0, src: 'DB', stock_m: 0.0 }
            end
            out
          end
        end

        # 엑셀 파일 (재질별 · 유체별 · 상세 · 라인별). 요약 시트 B1 = 여유율(%) 입력 칸 (비우면 여유 열도 빈칸)
        module Workbook
          X = Export::XlsxWriter

          module_function

          def build(report, title: 'PipeRoute 물량')
            x = X.new
            summary(x, '재질별', '재질', report.by_material, title)
            summary(x, '유체별', '유체', report.by_fluid, title)
            detail(x, report)
            by_line(x, report)
            x
          end

          SUM_HEAD = %w[구분 품목 규격 재질 두께·등급 단위 수량 여유포함수량 정척(m) 정척개수 중량(kg) 여유포함중량(kg) 비고].freeze

          def summary(x, name, group_label, groups, title)
            sh = x.sheet(name, widths: [14, 10, 30, 22, 22, 12, 7, 11, 13, 9, 10, 12, 15, 16])
            sh.row([X.c('여유율(%)', :header), X.c(nil, :input), "← 여유율을 넣으면 '여유 포함' 열이 계산됩니다 (예: 10)"])
            sh.row([X.c("#{title} — #{name} 집계", :title)])
            sh.row([group_label] + SUM_HEAD, style: :header)
            first = nil
            last = nil
            groups.each do |g, items|
              items.each do |it|
                r = sh.rows.size + 1
                first ||= r
                last = r
                n = it.unit == 'm' ? X.c(it.qty, :n3) : X.c(it.qty.round, :int)
                stock = it.unit == 'm' && it.stock_m.positive? ? X.c(it.stock_m, :n2) : X.c(nil, :text)
                sh.row([X.c(g, :text), X.c(it.kind_name, :text), X.c(it.desc, :text), X.c(it.size_text, :text),
                        X.c(it.material, :text), X.c(it.grade, :text), X.c(it.unit, :text), n,
                        X.f(allow_qty(r), it.unit == 'm' ? :n3 : :int), stock,
                        X.f(%(IF(J#{r}="","",ROUNDUP(IF($B$1="",H#{r},H#{r}*(1+$B$1/100))/J#{r}-0.0000001,0))), :int),
                        X.c(it.weight, :n2), X.f(%(IF($B$1="","",L#{r}*(1+$B$1/100))), :n2), X.c(it.flags, :text)])
              end
            end
            return sh unless first

            sh.row(['', '', '', '', '', '', '', '', '', '', X.c('합계', :header), X.f("SUM(L#{first}:L#{last})", :total),
                    X.f(%(IF($B$1="","",SUM(M#{first}:M#{last}))), :total)])
            sh
          end

          def allow_qty(r)
            %(IF($B$1="","",IF(G#{r}="m",ROUND(H#{r}*(1+$B$1/100),3),ROUNDUP(H#{r}*(1+$B$1/100),0))))
          end

          def detail(x, report)
            sh = x.sheet('상세', widths: [22, 8, 10, 30, 22, 22, 12, 7, 11, 11, 15])
            sh.row([X.c('물량 상세 (라인별 품목)', :title)])
            sh.row(%w[라인번호 유체 구분 품목 규격 재질 두께·등급 단위 수량 중량(kg) 비고], style: :header)
            fluid_of = report.by_line.to_h { |l| [l.line_no, l.fluid] }
            report.detail.each do |ln, items|
              items.each do |it|
                n = it.unit == 'm' ? X.c(it.qty, :n3) : X.c(it.qty.round, :int)
                sh.row([X.c(ln, :text), X.c(fluid_of[ln].to_s, :text), X.c(it.kind_name, :text), X.c(it.desc, :text),
                        X.c(it.size_text, :text), X.c(it.material, :text), X.c(it.grade, :text), X.c(it.unit, :text), n,
                        X.c(it.weight, :n2), X.c(it.flags, :text)])
              end
            end
            sh
          end

          def by_line(x, report)
            sh = x.sheet('라인별', widths: [22, 8, 14, 14, 13, 8, 8, 10, 13, 15])
            sh.row([X.c('라인별 합계', :title)])
            sh.row(%w[라인번호 유체 중심선길이(m) 실제직관길이(m) 직관중량(kg) 피팅 플랜지 밸브·부품 전체중량(kg) 비고], style: :header)
            first = sh.rows.size + 1
            report.by_line.each do |l|
              sh.row([X.c(l.line_no, :text), X.c(l.fluid.to_s, :text), X.c(l.centerline_m, :n3), X.c(l.pipe_m, :n3),
                      X.c(l.pipe_wt, :n2), X.c(l.fittings, :int), X.c(l.flanges, :int), X.c(l.valves, :int),
                      X.c(l.weight, :n2), X.c(l.flags, :text)])
            end
            last = sh.rows.size
            if last >= first
              sh.row([X.c('합계', :header), X.c('', :header), X.f("SUM(C#{first}:C#{last})", :n3),
                      X.f("SUM(D#{first}:D#{last})", :n3), X.f("SUM(E#{first}:E#{last})", :total), '', '', '',
                      X.f("SUM(I#{first}:I#{last})", :total)])
            end
            sh
          end
        end

        # 플러그인 안 미리보기 (HtmlDialog에 넣는 HTML 조각)
        module Html
          module_function

          def esc(s) = s.to_s.gsub('&', '&amp;').gsub('<', '&lt;').gsub('>', '&gt;').gsub('"', '&quot;')

          def num(v, d) = v.nil? ? '' : format("%.#{d}f", v)

          def table(groups, group_label)
            head = [group_label, '구분', '품목', '규격', '재질', '두께·등급', '수량', '단위', '정척개수', '중량(kg)', '비고']
            rows = groups.flat_map do |g, items|
              items.map do |it|
                q = it.unit == 'm' ? num(it.qty, 3) : it.qty.round.to_s
                cells = [g, it.kind_name, it.desc, it.size_text, it.material, it.grade, q, it.unit, it.pieces.to_s,
                         num(it.weight, 2), it.flags]
                "<tr>#{cells.map.with_index { |c, i| "<td#{[6, 8, 9].include?(i) ? ' class="n"' : ''}>#{esc(c)}</td>" }.join}</tr>"
              end
            end
            "<table><thead><tr>#{head.map { |h| "<th>#{esc(h)}</th>" }.join}</tr></thead><tbody>#{rows.join}</tbody></table>"
          end

          def line_table(report)
            head = %w[라인번호 유체 중심선(m) 실제직관(m) 피팅 플랜지 밸브·부품 중량(kg) 비고]
            rows = report.by_line.map do |l|
              cells = [l.line_no, l.fluid, num(l.centerline_m, 3), num(l.pipe_m, 3), l.fittings, l.flanges, l.valves,
                       num(l.weight, 2), l.flags]
              "<tr>#{cells.map.with_index { |c, i| "<td#{(2..7).cover?(i) ? ' class="n"' : ''}>#{esc(c)}</td>" }.join}</tr>"
            end
            "<table><thead><tr>#{head.map { |h| "<th>#{esc(h)}</th>" }.join}</tr></thead><tbody>#{rows.join}</tbody></table>"
          end

          def page(report, note: '')
            css = 'body{font-family:"Malgun Gothic",sans-serif;font-size:12px;margin:8px}' \
                  'table{border-collapse:collapse;margin-bottom:14px}th,td{border:1px solid #bbb;padding:2px 6px}' \
                  'th{background:#d9e1f2}td.n{text-align:right}h3{margin:10px 0 4px}' \
                  '.bar{position:sticky;top:0;background:#fff;padding:4px 0}button{font-size:13px;margin-right:6px}'
            summary = format('전체 중량 %.2f kg (반올림은 표시만) · 실제 직관 %.3f m · 중심선 합계 %.3f m',
                             report.total_weight, report.total_pipe_m, report.total_centerline_m)
            "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><style>#{css}</style></head><body>" \
              '<div class="bar"><button onclick="sketchup.save()">엑셀로 저장…</button>' \
              '<button onclick="sketchup.refresh()">다시 집계</button></div>' \
              "<p>#{esc(summary)}</p><p>#{esc(note)}</p>" \
              "<h3>재질별</h3>#{table(report.by_material, '재질')}<h3>유체별</h3>#{table(report.by_fluid, '유체')}" \
              "<h3>라인별</h3>#{line_table(report)}</body></html>"
          end
        end
      end
    end
  end
end
