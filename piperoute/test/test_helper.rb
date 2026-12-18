# frozen_string_literal: true

# 순수 Ruby 테스트 공용 도우미. (minitest는 테스트할 때만 쓰며 플러그인에는 들어가지 않는다)
require 'minitest/autorun'
require_relative '../src/piperoute/core'

module PRTest
  PR = HyeRyeonTools::PipeRoute::Core
  V = PR::Geom::Vec3

  DEFAULT_ATTRS = { 'size' => 100, 'spec' => 'A1', 'line_no' => 'L1' }.freeze

  def v(x, y, z = 0) = V[x, y, z]

  FLAGS = %i[on_face hidden curve].freeze

  # edge('id', [x,y,z], [x,y,z], 'size' => 50, on_face: true)  문자열 키 = 속성, 기호 키 = 플래그
  def edge(id, a, b, attrs = {}, **opts)
    flags = opts.select { |k, _| FLAGS.include?(k) }
    attrs = attrs.merge(opts.reject { |k, _| FLAGS.include?(k) })
    PR::Graph::EdgeInfo.new(id: id, p0: V.from_a(a), p1: V.from_a(b),
                            attrs: DEFAULT_ATTRS.merge(attrs.transform_keys(&:to_s)), **flags)
  end

  # 점 목록을 이어 선 목록으로
  def polyline(prefix, points, attrs = {})
    points.each_cons(2).with_index.map { |(a, b), i| edge("#{prefix}#{i}", a, b, attrs) }
  end

  def settings(**kw) = PR::EngineSettings.new(**kw)

  def run_engine(edges, settings: PR::EngineSettings.new, **opts)
    PR::Engine.run(edges, dims: PR::Plan::TempDims.new, settings: settings, **opts)
  end

  DB_DIR = File.expand_path('../src/piperoute/db', __dir__)
  TEMPLATE_DIR = File.expand_path('../src/piperoute/templates', __dir__)

  # 플러그인에 들어 있는 회사 DB (한 번만 읽음)
  def company_db = (PRTest.instance_variable_get(:@db) || PRTest.instance_variable_set(:@db, PR::DB::CompanyDB.load(DB_DIR)))

  def project_settings = PR::Project::ProjectSettings.from_template(TEMPLATE_DIR)

  def of_kind(result, kind) = result.placements.select { |p| p.kind == kind }
  def issue_kinds(result) = result.issues.map(&:kind)
  def node_kinds(result) = result.analysis.nodes.values.map(&:kind).tally

  def assert_vec(expected, actual, delta = 1e-9)
    assert_operator expected.dist(actual), :<=, delta, "기대 #{expected}, 실제 #{actual}"
  end
end
