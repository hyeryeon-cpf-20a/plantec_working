# frozen_string_literal: true

require_relative '../test_helper'
require_relative 'fake_sketchup'
require 'tmpdir'
$LOAD_PATH.unshift(File.join(__dir__, 'stubs'))
load File.expand_path('../../src/piperoute.rb', __dir__)
require File.expand_path('../../src/piperoute/main', __dir__)

# 플러그인 SketchUp 쪽 전체 흐름을 가짜 SketchUp으로 끝까지 돌린다:
# 사양 지정 → 생성 → 밸브 배치 → 선 이동 후 재생성 → 우클릭 수정 → 물량 엑셀 → 검사 → 미설정 선 빼고 생성
class PluginFlowTest < Minitest::Test
  SU = HyeRyeonTools::PipeRoute::SU

  class FakeView
    attr_accessor :tooltip

    def invalidate = nil
  end

  def setup
    @m = Sketchup::Model.new
    Sketchup.active_model = @m
    UI.answers.each_value(&:clear)
    UI.shown.clear
  end

  def pt(x, y, z = 0) = Geom::Point3d.new(x.mm, y.mm, z.mm)

  def line(a, b) = @m.entities.add_line(pt(*a), pt(*b))

  def assign(edges, line_no, size: '(라인번호에서)', spec: '(라인번호에서)', mat: '(없음)')
    @m.selection.clear
    @m.selection.add(edges)
    UI.answers[:inputbox] << [line_no, size, spec, mat]
    SU::Assign.command
  end

  def generate(edges)
    @m.selection.clear
    @m.selection.add(edges)
    SU::Commands.generate
  end

  # 헤더 6" (0→3000→6000→ 꺾여 (6000,4000)) + 분기 4" (3000에서 위로 3000, 다시 Y로 2500)
  def draw_model
    @h1 = line([0, 0, 0], [3000, 0, 0])
    @h2 = line([3000, 0, 0], [6000, 0, 0])
    @h3 = line([6000, 0, 0], [6000, 4000, 0])
    @b1 = line([3000, 0, 0], [3000, 0, 3000])
    @b2 = line([3000, 0, 3000], [3000, 2500, 3000])
    assign([@h1, @h2, @h3], '6"-CW-101-A1')
    assign([@b1, @b2], '4"-CW-102-A1')
  end

  def fluid_groups = SU::Builder.fluid_groups(@m)
  def line_groups = SU::Builder.line_groups(@m)
  def group_named(n) = line_groups.find { |g| g.name == n }
  def parts(g) = g.entities.grep(Sketchup::ComponentInstance)
  def kinds(g) = parts(g).map { |i| i.get_attribute(SU::PART_DICT, 'kind') }.tally

  def center_mm(inst)
    t = inst.transformation
    len = inst.get_attribute(SU::PART_DICT, 'length')
    o = t.origin
    x = t.xaxis
    n = Math.sqrt((x.x**2) + (x.y**2) + (x.z**2))
    [o.x.to_mm + (x.x / n * len / 2), o.y.to_mm + (x.y / n * len / 2), o.z.to_mm + (x.z / n * len / 2)]
  end

  def valve(g) = parts(g).find { |i| i.get_attribute(SU::PART_DICT, 'kind') == 'VALVE' }

  def place_gate(dist)
    tool = SU::InlineTool.new('GATE')
    tool.activate
    scene = tool.instance_variable_get(:@scene)
    r = scene[:runs].find { |x| [x.a, x.b].any? { |p| p.dist(HyeRyeonTools::PipeRoute::Core::Geom::Vec3[0, 0, 0]) < 1e-6 } }
    refute_nil r, '원점에서 시작하는 직관 구간'
    from_start = r.a.length < 1e-6
    tool.instance_variable_set(:@hover, tool.evaluate(r, from_start, dist))
    assert tool.instance_variable_get(:@hover)[:ok], tool.instance_variable_get(:@hover)[:why]
    tool.place(FakeView.new)
  end

  def test_full_flow
    draw_model
    assert_equal ['PipeRoute: 사양 지정', 'PipeRoute: 사양 지정'], @m.ops
    assert_equal 0, @m.rendering_options['EdgeColorMode']
    assert_equal 'PR_DN150', @h1.material.name
    assert_equal 'PR-중심선', @h1.layer.name
    refute_nil SU::ProjectStore.read(@m), '첫 사양 지정 때 프로젝트 설정 저장'

    generate([@h1])
    assert_equal 'PipeRoute: 배관 생성', @m.ops.last
    assert_equal 1, fluid_groups.size
    assert_equal 'CW', fluid_groups.first.get_attribute(SU::GROUP_DICT, 'fluid')
    assert_equal 'PR-유체-CW', fluid_groups.first.layer.name
    hdr = group_named('6"-CW-101-A1')
    br = group_named('4"-CW-102-A1')
    refute_nil hdr
    refute_nil br
    assert_equal({ 'PIPE' => 3, 'TEE' => 1, 'ELL' => 1 }, kinds(hdr))
    assert_equal({ 'PIPE' => 2, 'ELL' => 1 }, kinds(br))
    assert(parts(hdr).all? { |i| i.layer.name == 'PR-배관' })
    snap = hdr.entities.grep(Sketchup::Group).first
    assert_equal '중심선', snap.name
    assert snap.hidden?
    assert_equal 3, snap.entities.grep(Sketchup::Edge).size
    rid = @h1.get_attribute(SU::EDGE_DICT, 'run_id')
    refute_nil rid
    assert_equal hdr.get_attribute(SU::GROUP_DICT, 'line_uid'), @h1.get_attribute(SU::EDGE_DICT, 'line_uid')
    # 같은 형상은 같은 정의
    ells = parts(hdr).select { |i| i.get_attribute(SU::PART_DICT, 'kind') == 'ELL' } + parts(br).select { |i| i.get_attribute(SU::PART_DICT, 'kind') == 'ELL' }
    assert_equal 2, ells.map(&:definition).uniq.size # 6"와 4"는 다른 정의
    defs_before = @m.definitions.size

    # 밸브 배치 (원점 쪽 꼭짓점에서 1500 mm)
    place_gate(1500.0)
    hdr = group_named('6"-CW-101-A1')
    v = valve(hdr)
    refute_nil v
    c = center_mm(v)
    assert_in_delta 1500.0, c[0], 1e-6
    assert_in_delta 0.0, c[1], 1e-6
    assert_equal({ 'PIPE' => 4, 'TEE' => 1, 'ELL' => 1, 'FLG' => 2, 'GSK' => 2, 'VALVE' => 1 }, kinds(hdr))
    assert_equal 'PR-밸브부품', v.layer.name
    assert_equal 1, SU::Util.read_json(hdr, SU::GROUP_DICT, 'inline', []).size
    assert_operator @m.definitions.size, :>, defs_before
    assert_equal 'PipeRoute: 게이트밸브 배치', @m.ops.last

    # 사용자가 원점 꼭짓점을 x=-1000으로 옮김 → 같은 꼭짓점에서 1500 mm 유지
    @h1.start.position = pt(-1000, 0, 0)
    generate([@h1])
    hdr = group_named('6"-CW-101-A1')
    assert_in_delta 500.0, center_mm(valve(hdr))[0], 1e-6
    assert_equal 1, line_groups.count { |g| g.name == '6"-CW-101-A1' }, '옛 그룹은 지워짐'

    # 우클릭: 반대쪽 기준 → 위치 그대로, 거리는 반대쪽에서
    @m.selection.clear
    @m.selection.add(valve(hdr))
    menu = UI::FakeMenu.new
    SU::ContextMenu.add(menu)
    flip = menu.find('게이트밸브: 반대쪽 꼭짓점 기준으로 바꾸기')
    refute_nil flip
    flip.call
    hdr = group_named('6"-CW-101-A1')
    assert_in_delta 500.0, center_mm(valve(hdr))[0], 1e-6
    rec = SU::Util.read_json(hdr, SU::GROUP_DICT, 'inline', []).first
    assert_in_delta 2500.0, rec['dist'], 1e-6 # 구간 4000 mm(이동 후) − 1500

    # 손잡이 90° → 밸브 z축이 바뀜
    @m.selection.clear
    @m.selection.add(valve(hdr))
    menu = UI::FakeMenu.new
    SU::ContextMenu.add(menu)
    menu.find('게이트밸브: 손잡이 90° 돌리기').call
    hdr = group_named('6"-CW-101-A1')
    assert_equal 90.0, SU::Util.read_json(hdr, SU::GROUP_DICT, 'inline', []).first['rot']

    # 물량 엑셀 저장 (한글 폴더)
    dir = Dir.mktmpdir('물량 저장')
    path = File.join(dir, '배관_물량.xlsx')
    UI.answers[:savepanel] << path
    report = SU::MtoCommand.collect(@m)
    assert_equal [3, 1, 2], [report.by_line.sum(&:fittings), report.by_line.sum(&:valves), report.by_line.sum(&:flanges)]
    SU::MtoCommand.save(@m)
    assert File.file?(path)
    assert_equal 'PK', File.binread(path, 2)
    lines = report.by_line.to_h { |l| [l.line_no, l] }
    assert_in_delta 11.0, lines['6"-CW-101-A1'].centerline_m, 1e-6 # 이동 후 4000 + 3000 + 4000

    # 삭제
    @m.selection.clear
    @m.selection.add(valve(hdr))
    menu = UI::FakeMenu.new
    SU::ContextMenu.add(menu)
    menu.find('게이트밸브: 삭제').call
    hdr = group_named('6"-CW-101-A1')
    assert_nil valve(hdr)
    assert_empty SU::Util.read_json(hdr, SU::GROUP_DICT, 'inline', [])
  ensure
    FileUtils.rm_rf(dir) if dir
  end

  def test_unset_edge_excluded_leaves_open_end_notice
    draw_model
    free = line([6000, 4000, 0], [7000, 4000, 0]) # 사양 없는 자유선
    UI.answers[:messagebox] << IDNO # [빼고 생성]
    generate([@h1])
    assert_equal 'PipeRoute: 배관 생성', @m.ops.last
    marks = @m.entities.grep(Sketchup::Group).find { |g| g.name == SU::MARKER_GROUP }
    refute_nil marks
    assert(marks.entities.grep(Sketchup::Text).any? { |t| t.text.include?('미설정 선을 빼고') })
    assert_nil free.get_attribute(SU::EDGE_DICT, 'run_id')
  end

  def test_unset_edge_set_up_then_generated_in_one_undo
    draw_model
    free = line([6000, 4000, 0], [7000, 4000, 0])
    ops = @m.ops.size
    UI.answers[:messagebox] << IDYES # [설정하기]
    UI.answers[:inputbox] << ['6"-CW-101-A1', '(라인번호에서)', '(라인번호에서)', '(없음)']
    generate([@h1])
    assert_equal ['PipeRoute: 배관 생성'], @m.ops[ops..]
    refute_nil free.get_attribute(SU::EDGE_DICT, 'run_id')
    assert_equal({ 'PIPE' => 4, 'TEE' => 1, 'ELL' => 2 }, kinds(group_named('6"-CW-101-A1')))
  end

  def test_cancel_changes_nothing
    draw_model
    line([6000, 4000, 0], [7000, 4000, 0])
    ops = @m.ops.size
    UI.answers[:messagebox] << IDCANCEL
    generate([@h1])
    assert_equal ops, @m.ops.size
    assert_empty fluid_groups
  end

  def test_simple_mode_then_line_number_moves_group
    s1 = line([0, 0, 0], [2000, 0, 0])
    s2 = line([2000, 0, 0], [2000, 1500, 0])
    assign([s1, s2], '', size: '50A (2")', mat: 'A106B 탄소강관 A106 Gr.B')
    generate([s1])
    assert_equal ['미지정'], fluid_groups.map(&:name)
    assert_equal ['LINE-001'], line_groups.map(&:name)
    uid = line_groups.first.get_attribute(SU::GROUP_DICT, 'line_uid')
    assign([s1, s2], '2"-HW-201-A1')
    generate([s1])
    assert_equal ['HW 온수'], fluid_groups.map(&:name)
    assert_equal ['2"-HW-201-A1'], line_groups.map(&:name)
    assert_equal uid, line_groups.first.get_attribute(SU::GROUP_DICT, 'line_uid')
  end

  def test_inspect_draws_markers_for_problems
    a = line([0, 0, 0], [3000, 0, 0])
    b = line([3000, 0, 0], [3000, 60, 0]) # 짧은 꺾임 → 엘보가 안 들어감
    line([3005, 60, 0], [5000, 60, 0])    # 5 mm 떨어진 근접 미연결
    assign([a, b], '6"-CW-101-A1')
    @m.selection.clear
    SU::Commands.inspect
    marks = @m.entities.grep(Sketchup::Group).find { |g| g.name == SU::MARKER_GROUP }
    texts = marks.entities.grep(Sketchup::Text).map(&:text)
    assert(texts.any? { |t| t.include?('직관이 짧아') }, texts.join("\n"))
    assert_equal 'PipeRoute: 중심선 검사', @m.ops.last
  end

  def test_end_flange_tool_and_lost_list
    draw_model
    generate([@h1])
    tool = SU::NodeTool.new(:end_flange)
    tool.activate
    nodes = tool.instance_variable_get(:@scene)[:nodes]
    tool.instance_variable_set(:@hover, nodes.find { |n| n.kind == :end && n.pos.length < 1e-6 })
    tool.onLButtonDown(0, 0, 0, FakeView.new)
    hdr = group_named('6"-CW-101-A1')
    assert_equal 1, kinds(hdr)['FLG']
    # 위치 잃음: 기록이 가리키는 구간을 지움
    place_gate(1500.0)
    @h1.erase!
    @h2.erase!
    @h3.erase!
    generate([@b1])
    lost = line_groups.flat_map { |g| SU::Util.read_json(g, SU::GROUP_DICT, 'lost', []) }
    # 헤더 선이 모두 지워져 헤더 라인 그룹은 남지 않음 → 분기 라인만 재생성
    assert_equal [], lost
  end

  def test_example_model_generates_excluding_unset_edge
    SU::Example.basic(@m)
    edges = @m.entities.grep(Sketchup::Edge)
    header = edges.find { |e| e.get_attribute(SU::EDGE_DICT, 'line_no') == '6"-CW-101-A1' }
    UI.answers[:messagebox] << IDNO # 사양 없는 선은 빼고 생성
    generate([header])
    names = line_groups.map(&:name).sort
    assert_equal ['3"-CW-103-A1', '4"-CW-102-A1', '6"-CW-101-A1'], names
    simple = edges.find { |e| e.get_attribute(SU::EDGE_DICT, 'size') == 50 }
    generate([simple])
    assert_includes line_groups.map(&:name), 'LINE-001'
  end

  def test_many_lines_generate_fast
    SU::Example.many(@m, 300)
    t0 = Time.now
    generate(@m.entities.grep(Sketchup::Edge))
    sec = Time.now - t0
    assert_equal 300, line_groups.size
    assert_operator sec, :<, 30, "300라인 생성 #{sec.round(2)}초"
    puts "  [성능] 300라인 생성 #{sec.round(2)}초 (가짜 SketchUp)"
  end
end
