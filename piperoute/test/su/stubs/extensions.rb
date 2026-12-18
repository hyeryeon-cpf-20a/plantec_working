# 테스트용 (SketchUp 내장 extensions.rb 대신)
class SketchupExtension
  attr_accessor :description, :version, :creator, :copyright
  def initialize(name, path) = (@name = name; @path = path)
end
module Sketchup
  def self.register_extension(*) = true
end
