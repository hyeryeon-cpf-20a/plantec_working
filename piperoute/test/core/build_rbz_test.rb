# frozen_string_literal: true

require_relative '../test_helper'
require 'tmpdir'
require 'open3'
require_relative '../../tools/build_rbz'

class BuildRbzTest < Minitest::Test
  def test_rbz_contents
    dir = Dir.mktmpdir('패키지')
    out = File.join(dir, 'piperoute.rbz')
    names = BuildRbz.build(out)
    must = %w[piperoute.rb piperoute/main.rb piperoute/version.rb piperoute/core.rb piperoute/su/commands.rb
              piperoute/su/builder.rb piperoute/su/tools.rb piperoute/su/ui.rb piperoute/db/fittings.csv
              piperoute/templates/fluids.csv piperoute/icons/generate.svg piperoute/docs/USER_GUIDE.html]
    must.each { |n| assert_includes names, n }
    refute(names.any? { |n| n.include?('test') || n.include?('sketchup_scripts') }, '테스트·확인 스크립트는 넣지 않음')
    out_s, st = Open3.capture2('python3', '-c', <<~PY, out)
      import sys, zipfile
      z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(len(z.namelist()))
    PY
    assert st.success?
    assert_equal names.size, out_s.to_i
    # 모든 .rb가 문법 오류 없이 읽히는지
    names.grep(/\.rb\z/).each do |n|
      _, err, s = Open3.capture3('ruby', '-c', File.join(BuildRbz::SRC, n))
      assert s.success?, "#{n}: #{err}"
    end
  ensure
    FileUtils.rm_rf(dir) if dir
  end
end
