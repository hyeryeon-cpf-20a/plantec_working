# frozen_string_literal: true

require_relative '../test_helper'
require 'tmpdir'
require 'json'
require 'open3'
require 'csv'

class MtoTest < Minitest::Test
  include PRTest
  M = PR::Mto

  def pipe(len, line: 'L1', fluid: 'CW', mat: 'A106B', wt: nil, src: '계산', size: '4"(100A)')
    { 'kind' => 'PIPE', 'desc' => '직관', 'size_text' => size, 'material' => mat, 'mat_name' => "관 #{mat}",
      'thk_class' => 'SCH40', 'cut_length' => len, 'wt' => wt || (len / 1000.0 * 16.0757), 'wt_src' => src,
      'line_no' => line, 'fluid' => fluid, 'stock_m' => 6.0, 'class_id' => 'CS150-SCH40' }
  end

  def part(kind, desc, wt, src, line: 'L1', fluid: 'CW', **extra)
    { 'kind' => kind, 'desc' => desc, 'size_text' => '4"(100A)', 'material' => 'A106B', 'mat_name' => '관',
      'part_material' => 'A234 WPB', 'thk_class' => 'SCH40', 'rating' => '150', 'wt' => wt, 'wt_src' => src,
      'line_no' => line, 'fluid' => fluid, 'class_id' => 'CS150-SCH40' }.merge(extra.transform_keys(&:to_s))
  end

  def sample
    [pipe(5000.0), pipe(4000.0), pipe(3500.0, line: 'L2', fluid: 'HW'),
     part('ELL', '90° LR 엘보', 3.83, '추정'), part('ELL', '90° LR 엘보', 3.83, '추정', line: 'L2', fluid: 'HW'),
     part('VALVE', '게이트밸브', 0.0, '미포함'),
     part('GSK', '가스켓 SPW', 0.0, '미포함', bolt_n: 8, bolt_size: '5/8"', bolt_len: 0.0),
     part('GSK', '가스켓 SPW', 0.0, '미포함', bolt_n: 8, bolt_size: '5/8"', bolt_len: 0.0)]
  end

  def report = M::Report.new(sample, lines: { 'L1' => { fluid: 'CW', centerline_mm: 9500.0 }, 'L2' => { fluid: 'HW', centerline_mm: 3800.0 } })

  def test_material_summary_sums_without_rounding
    items = report.by_material['A106B']
    p = items.find { |i| i.kind == 'PIPE' }
    assert_in_delta 12.5, p.qty, 1e-12
    assert_equal 3, p.pieces # 12.5 m ÷ 6 m = 2.08 → 3
    assert_in_delta 12.5 * 16.0757, p.weight, 1e-9
    e = items.find { |i| i.kind == 'ELL' }
    assert_equal 2.0, e.qty
    assert_equal '추정', e.flags
    v = items.find { |i| i.kind == 'VALVE' }
    assert_equal '중량 미포함', v.flags
    b = items.find { |i| i.kind == 'BOLT' }
    assert_equal 16.0, b.qty # 이음 2개 × 8세트
    assert_equal '5/8" × 길이 미입력', b.size_text
    assert_equal %w[PIPE ELL GSK BOLT VALVE], items.map(&:kind)
  end

  def test_pieces_exact_multiple_not_bumped
    r = M::Report.new([pipe(6000.0), pipe(6000.0)])
    assert_equal 2, r.by_material['A106B'].first.pieces
  end

  def test_fluid_and_line
    f = report.by_fluid
    assert_equal %w[CW HW], f.keys
    lines = report.by_line
    l1 = lines.find { |l| l.line_no == 'L1' }
    assert_in_delta 9.0, l1.pipe_m, 1e-12
    assert_in_delta 9.5, l1.centerline_m, 1e-12
    assert_equal 1, l1.fittings
    assert_equal 1, l1.valves
    assert_equal '추정, 중량 미포함', l1.flags
    assert_in_delta 13.3, report.total_centerline_m, 1e-12
  end

  def test_total_weight_unrounded
    w = sample.sum { |a| a['wt'] }
    assert_equal w, report.total_weight
  end

  def test_html_preview
    html = M::Html.page(report)
    assert_includes html, '재질별'
    assert_includes html, '12.500'
    assert_includes html, 'sketchup.save()'
  end

  def test_zip_roundtrip_with_python
    dir = Dir.mktmpdir('물량 테스트')
    path = File.join(dir, '압축.zip')
    z = PR::Export::ZipWriter.new
    z.add('a.txt', 'hello' * 100)
    z.add('한글/파일.txt', '안녕하세요')
    z.write(path)
    out, st = Open3.capture2('python3', '-c', <<~PY, path)
      import sys, zipfile, json
      z = zipfile.ZipFile(sys.argv[1])
      assert z.testzip() is None
      print(json.dumps({n: z.read(n).decode('utf-8') for n in z.namelist()}, ensure_ascii=False))
    PY
    assert st.success?, out
    data = JSON.parse(out)
    assert_equal 'hello' * 100, data['a.txt']
    assert_equal '안녕하세요', data['한글/파일.txt']
  ensure
    FileUtils.rm_rf(dir) if dir
  end

  def test_xlsx_opens_in_openpyxl_with_formulas
    skip 'python3 openpyxl 없음' unless system('python3 -c "import openpyxl" 2>/dev/null')
    dir = Dir.mktmpdir('엑셀')
    path = File.join(dir, '물량.xlsx')
    M::Workbook.build(report).write(path)
    out, st = Open3.capture2('python3', '-c', <<~PY, path)
      import sys, json, openpyxl
      wb = openpyxl.load_workbook(sys.argv[1])
      res = {}
      for ws in wb.worksheets:
          res[ws.title] = [[c.value for c in row] for row in ws.iter_rows()]
      print(json.dumps(res, ensure_ascii=False, default=str))
    PY
    assert st.success?, out
    wb = JSON.parse(out)
    assert_equal %w[재질별 유체별 상세 라인별], wb.keys
    mat = wb['재질별']
    assert_equal '여유율(%)', mat[0][0]
    head = mat[2]
    assert_equal %w[재질 구분 품목 규격 재질 두께·등급 단위 수량 여유포함수량 정척(m) 정척개수 중량(kg) 여유포함중량(kg) 비고], head
    pipe_row = mat.find { |r| r[1] == '직관' }
    assert_in_delta 12.5, pipe_row[7], 1e-12
    assert_match(/\A=IF\(\$B\$1="","",IF\(G\d+="m",ROUND\(H\d+\*\(1\+\$B\$1\/100\),3\)/, pipe_row[8])
    assert_match(/ROUNDUP/, pipe_row[10])
    total = mat.find { |r| r[10] == '합계' }
    assert_match(/\A=SUM\(L4:L\d+\)\z/, total[11])
    lines = wb['라인별']
    assert_equal 'L1', lines[2][0]
    assert_in_delta 9.5, lines[2][2], 1e-12
  ensure
    FileUtils.rm_rf(dir) if dir
  end

  # 여유율 10%를 넣었을 때 수식 결과를 LibreOffice로 계산해 확인
  def test_xlsx_formula_values_with_libreoffice_if_available
    skip 'LibreOffice 없음 (수식 계산 확인은 엑셀 체크리스트에서)' unless system('which soffice >/dev/null 2>&1')
    dir = Dir.mktmpdir('lo')
    x = M::Workbook.build(report)
    sheet = x.instance_variable_get(:@sheets).first
    sheet.rows[0][1] = PR::Export::XlsxWriter.c(10, :input)
    path = File.join(dir, 'mto.xlsx')
    x.write(path)
    _, st = Open3.capture2e('soffice', '--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1',
                            '--outdir', dir, path)
    assert st.success?
    rows = CSV.read(File.join(dir, 'mto.csv'), encoding: 'UTF-8')
    pipe_row = rows.find { |r| r[1] == '직관' }
    assert_in_delta 13.75, pipe_row[8].to_f, 1e-9   # 12.5 m × 1.1
    assert_equal '3', pipe_row[10]                  # 13.75 ÷ 6 → 3본
    ell = rows.find { |r| r[1] == '엘보' }
    assert_equal '3', ell[8]                        # 2개 × 1.1 = 2.2 → 올림 3
    assert_in_delta 7.66 * 1.1, ell[12].to_f, 0.01
  ensure
    FileUtils.rm_rf(dir) if dir
  end
end
