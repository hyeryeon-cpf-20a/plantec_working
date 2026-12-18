# frozen_string_literal: true

# PipeRoute 배관 — SketchUp 확장 프로그램 등록 (이 파일과 piperoute 폴더가 Plugins 폴더에 들어간다)
require 'sketchup.rb'
require 'extensions.rb'

module HyeRyeonTools
  module PipeRoute
    dir = File.dirname(__FILE__).dup.force_encoding(Encoding::UTF_8)
    require File.join(dir, 'piperoute', 'version')

    unless file_loaded?(__FILE__)
      ext = SketchupExtension.new('PipeRoute 배관', File.join(dir, 'piperoute', 'main'))
      ext.description = '중심선에서 배관(직관·엘보·티·리듀서·플랜지·밸브)을 만들고 물량을 뽑습니다.'
      ext.version = VERSION
      ext.creator = 'HyeRyeonTools'
      ext.copyright = 'HyeRyeonTools'
      Sketchup.register_extension(ext, true)
      file_loaded(__FILE__)
    end
  end
end
