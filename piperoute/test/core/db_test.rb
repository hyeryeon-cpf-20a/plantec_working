# frozen_string_literal: true

require_relative '../test_helper'
require 'tmpdir'
require 'fileutils'

# 회사 DB 로더 + 초기 데이터
class CompanyDBTest < Minitest::Test
  include PRTest
  D = PR::DB

  # ---------------- 초기 데이터 ----------------
  def test_shipped_db_loads_without_errors
    db = company_db
    assert_empty db.errors, db.errors.join("\n")
    assert_equal 12, D::Schema::SHEETS.size
  end

  def test_every_shipped_row_has_source_and_status
    db = company_db
    D::Schema::SHEETS.each_key do |sheet|
      db.rows(sheet).each do |r|
        refute_nil r[:source], "#{sheet} #{r[:_line]}행 출처 없음"
        assert_includes D::Schema::STATUSES, r[:status], "#{sheet} #{r[:_line]}행 확인상태"
      end
    end
  end

  def test_blank_values_are_marked_not_invented
    # 값이 비어 있는 행은 '미입력' 또는 비고에 사유가 있어야 함
    company_db.incomplete.each do |sheet, rows|
      rows.each do |r|
        assert(r[:status] == '미입력' || r[:note].to_s.include?('미입력'), "#{sheet} #{r[:_line]}행: 빈 값 사유 없음")
      end
    end
  end

  def test_steel_classes_cover_all_sizes_with_pipe_and_fittings
    db = company_db
    %w[CS150-SCH40 CS300-SCH80 SS150-10S].each do |cid|
      dims = D::ClassDims.new(db, cid)
      PR::Plan::TempDims::NPS.each_key do |dn|
        refute_nil db.pipe(cid, dn), "#{cid} DN#{dn} 관"
        refute_nil dims.elbow(dn), "#{cid} DN#{dn} 엘보"
        refute_nil dims.tee(dn, dn), "#{cid} DN#{dn} 티"
      end
    end
    PR::Plan::TempDims::NPS.each_key do |dn|
      next if dn == 90 || dn == 125 # B16.5 300# 표에서 비움 — 아래 목록 테스트에서 확인

      refute_nil D::ClassDims.new(db, 'CS300-SCH80').flange(dn), "300# DN#{dn} 플랜지"
    end
  end

  def test_known_reference_values
    db = company_db
    assert_in_delta 114.3, db.pipe('CS150-SCH40', 100)[:od], 1e-9
    assert_in_delta 6.02, db.pipe('CS150-SCH40', 100)[:thk], 1e-9
    assert_in_delta 16.07, db.pipe_unit_weight('CS150-SCH40', 100), 0.01 # 공개 표 단위중량
    assert_in_delta 42.55, db.pipe_unit_weight('CS150-SCH40', 200), 0.02 # 8" SCH40
    assert_equal 'SCH80', db.class_at('CS150-SCH40', 25).thk_class # 사이즈별 예외
    assert_equal 'STD', db.class_at('CS150-SCH40', 300).thk_class
    assert_in_delta 9.53, db.pipe('CS150-SCH40', 300)[:thk], 1e-9
    dims = D::ClassDims.new(db, 'CS150-SCH40')
    assert_equal({ c: 142.9, m: 130.2 }, dims.tee(150, 100)) # 검색 대조값 130 mm
    assert_in_delta 298.5, dims.tee(450, 200)[:m], 0.1       # 검색 대조값 298 mm
    assert_in_delta 76.2, dims.flange(100)[:len], 1e-9
    assert_in_delta 101.6, dims.reducer(100, 50)[:h], 1e-9
    assert_in_delta 114.3, D::ClassDims.new(db, 'KS-SPP-10K').od(100), 1e-9
    assert_in_delta 18.0, D::ClassDims.new(db, 'KS-SPP-10K').flange(100)[:len], 1e-9
  end

  def test_missing_45_elbow_returns_nil_so_planner_cuts_90
    dims = D::ClassDims.new(company_db, 'CS150-SCH40')
    assert_nil dims.elbow(20, angle: 45) # 3/4" 45°는 확인 못 해 비움
    edges = polyline('a', [[0, 0, 0], [1000, 0, 0], [2000, 1000, 0]], 'size' => 20, 'class_id' => 'CS150-SCH40')
    r = PR::Engine.run(edges, dims: D::DbDims.new(company_db))
    assert_equal 'ELL90_LR_CUT', of_kind(r, :elbow).first.subtype
  end

  def test_component_dim_substitutes_other_rating
    row, sub = company_db.component_dim('GATE', 100, rating: '10K', end_type: 'FL')
    assert sub
    assert_in_delta 229.0, row[:ftf], 1e-9
    row, sub = company_db.component_dim('BFV', 100, rating: '150', end_type: 'WAFER')
    refute sub
    assert_in_delta 52.0, row[:ftf], 1e-9
  end

  def test_joint_lookup_specific_then_generic
    db = company_db
    assert_in_delta 12.5, db.joint('SW', 25)[:insert_depth], 1e-9
    assert_in_delta 0.0, db.joint('BW', 300)[:insert_depth], 1e-9
  end

  # ---------------- 로더 동작 ----------------
  def minimal_texts
    D::Schema::SHEETS.values.to_h { |sh| [sh.name, sh.cols.keys.join(',') + "\n"] }
  end

  def test_missing_file_and_bad_values_are_reported_in_korean
    texts = minimal_texts
    texts.delete(:joints)
    texts[:materials] = "material_id,name,group,density,stock_length_m\nX1,테스트,CS,abc,6\n"
    db = D::CompanyDB.new(texts)
    assert(db.errors.any? { |e| e.include?('joints.csv') && e.include?('없습니다') })
    assert(db.errors.any? { |e| e.include?("materials.csv 2행 'density'") && e.include?('숫자가 아닙니다') })
  end

  def test_duplicate_keys_and_bad_placement
    texts = minimal_texts
    texts[:sizes] = "dn,nps,source,status\n100,4,s,대표값\n100,4,s,대표값\n"
    texts[:components] = "type_id,name,placement,shape\nX,엑스,SIDEWAYS,box\n"
    db = D::CompanyDB.new(texts)
    assert(db.errors.any? { |e| e.include?('중복') })
    assert(db.errors.any? { |e| e.include?('배치방식') })
  end

  def test_comment_rows_bom_and_blank_cells
    t = D::CsvReader.parse("\uFEFFa,b,c\n#설명,설명,설명\n1,,3\n\n")
    assert_equal %w[a b c], t.header
    assert_equal 1, t.rows.size
    assert_nil t.rows[0]['b']
    assert_equal 3, t.rows[0].line
  end

  def test_override_dir_and_korean_path
    Dir.mktmpdir do |tmp|
      base = File.join(tmp, '회사 DB 기본')
      shared = File.join(tmp, '공유 폴더(배관)')
      FileUtils.mkdir_p([base, shared])
      Dir[File.join(DB_DIR, '*.csv')].each { |f| FileUtils.cp(f, base) }
      text = File.read(File.join(base, 'materials.csv'), mode: 'rb:BOM|UTF-8').sub('7850,6,"120,120,120",CS150-SCH40', '7850,12,"120,120,120",CS150-SCH40')
      File.write(File.join(shared, 'materials.csv'), text, mode: 'w:UTF-8')
      db = D::CompanyDB.load(base, override_dir: shared)
      assert_empty db.errors
      assert_in_delta 12.0, db.material('A106B')[:stock_length_m], 1e-9
      assert_includes db.sources[:materials], '공유 폴더(배관)'
      assert_includes db.sources[:pipe_dims], '회사 DB 기본'
    end
  end

  def test_non_utf8_file_gives_clear_message
    err = assert_raises(ArgumentError) { D::CsvReader.parse("a,b\n\xB0\xA1,1\n".b) }
    assert_match(/UTF-8/, err.message)
  end
end
