# frozen_string_literal: true

# PipeRoute 계산 엔진 (순수 Ruby, SketchUp API 없음). 이 파일 하나만 require하면 된다.
%w[
  geom/vec3
  settings
  graph/edge_info
  graph/collector
  graph/network
  graph/analysis
  plan/temp_dims
  plan/planner
  check/inspector
  inline/matcher
  engine
  mesh/mesh
  mesh/shapes
  build/parts
  export/zip_writer
  export/xlsx_writer
  mto/report
  gen/generator
  db/csv_reader
  db/schema
  db/company_db
  db/class_dims
  project/line_number
  project/settings
  project/resolver
].each { |f| require File.join(__dir__, 'core', f) }
