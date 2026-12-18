# frozen_string_literal: true

# 선택한 선의 PipeRoute 속성을 Ruby 콘솔에 출력한다 (선 도구로 직접 선을 나눈 뒤 확인할 때 사용).
require 'sketchup.rb'

Sketchup.active_model.selection.grep(Sketchup::Edge).each do |e|
  d = e.attribute_dictionary('PipeRoute')
  attrs = d ? d.each_pair.map { |k, v| "#{k}=#{v.inspect}" }.join(', ') : '(속성 없음)'
  puts format('[PipeRoute] 선 %s  길이 %.1f mm  %s', e.entityID, e.length.to_mm, attrs)
end
