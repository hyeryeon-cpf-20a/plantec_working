# frozen_string_literal: true

# .rbz 패키지 만들기 (외부 gem 없이 플러그인의 ZipWriter 사용)
#   ruby tools/build_rbz.rb            → dist/piperoute-<버전>.rbz
#   ruby tools/build_rbz.rb 출력경로.rbz
module BuildRbz
  ROOT = File.expand_path('..', __dir__)
  SRC = File.join(ROOT, 'src')
  require File.join(SRC, 'piperoute', 'core', 'export', 'zip_writer')
  require File.join(SRC, 'piperoute', 'version')

  module_function

  # .rbz에 넣을 파일: src/piperoute.rb + src/piperoute/ 아래 전부 (숨김 파일 제외)
  def files
    list = [File.join(SRC, 'piperoute.rb')]
    list += Dir.glob(File.join(SRC, 'piperoute', '**', '*'), File::FNM_DOTMATCH).select { |f| File.file?(f) }
    list.reject { |f| File.basename(f).start_with?('.') }.sort
  end

  def build(out)
    zip = HyeRyeonTools::PipeRoute::Core::Export::ZipWriter.new
    files.each { |f| zip.add(f.delete_prefix("#{SRC}/"), File.binread(f)) }
    File.binwrite(out, zip.to_s)
    zip.names
  end
end

if $PROGRAM_NAME == __FILE__
  out = ARGV[0] || File.join(BuildRbz::ROOT, 'dist', "piperoute-#{HyeRyeonTools::PipeRoute::VERSION}.rbz")
  require 'fileutils'
  FileUtils.mkdir_p(File.dirname(out))
  names = BuildRbz.build(out)
  puts "#{out} (#{names.size}개 파일, #{File.size(out) / 1024} KB)"
end
