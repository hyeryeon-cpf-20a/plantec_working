# frozen_string_literal: true

require_relative '../test_helper'

# SketchUp 없이 su/adapter를 시험하기 위한 최소 가짜 객체 (테스트 전용)
module FakeSU
  INCH = 25.4
  Pt = Struct.new(:x, :y, :z) # inch 단위 Float
  class Vertex
    attr_reader :position, :edges, :entityID

    def initialize(id, pos)
      @entityID = id
      @position = pos
      @edges = []
    end
  end

  class Dict
    def initialize(h) = (@h = h)
    def each_pair(&) = @h.each_pair(&)
  end

  class Edge
    attr_reader :start, :end, :entityID, :faces, :layer, :curve

    def initialize(id, v0, v1, attrs, faces: [])
      @entityID = id
      @start = v0
      @end = v1
      @attrs = attrs
      @faces = faces
      @layer = nil
      @curve = nil
      v0.edges << self
      v1.edges << self
    end

    def hidden? = false
    def attribute_dictionary(_name) = (@attrs ? Dict.new(@attrs) : nil)
  end
end

class Float
  def to_mm = self * FakeSU::INCH unless method_defined?(:to_mm)
end

require_relative '../../src/piperoute/su/adapter'

class AdapterMockTest < Minitest::Test
  include PRTest
  SUA = HyeRyeonTools::PipeRoute::SU::Adapter

  def vtx(id, x_mm, y_mm) = FakeSU::Vertex.new(id, FakeSU::Pt.new(x_mm / 25.4, y_mm / 25.4, 0.0))

  def test_collector_follows_sketchup_topology_and_converts_to_mm
    a = vtx(1, 0, 0)
    b = vtx(2, 1000, 0)
    c = vtx(3, 2000, 0)
    d = vtx(4, 2000, 1000)
    set = { 'size' => 100, 'spec' => 'A1', 'line_no' => 'L1' }
    e1 = FakeSU::Edge.new(10, a, b, set)
    FakeSU::Edge.new(11, b, c, nil)                       # 미설정 자유선
    FakeSU::Edge.new(12, c, d, set)
    FakeSU::Edge.new(13, d, vtx(5, 0, 1000), nil, faces: [:face]) # 건물 면 경계선

    topo = SUA::Topology.new
    res = HyeRyeonTools::PipeRoute::Core::Graph::Collector.new(topo).collect([topo.info(e1)])
    assert_equal [10, 12], res.included.map(&:id).sort
    assert_equal [11], res.unset.map(&:id)
    assert_equal [13], res.ignored.map(&:id)
    assert_in_delta 1000.0, topo.info(e1).p1.x, 1e-9
    pts = res.boundary_keys.map { |k| topo.vertex_position(k) }
    assert_equal [1000.0, 2000.0], pts.map(&:x).sort.map { |x| x.round(6) }

    r = run_engine(res.included, open_end_points: pts)
    assert_equal 2, r.analysis.nodes.values.count { |n| n.kind == :open_end }
  end
end
