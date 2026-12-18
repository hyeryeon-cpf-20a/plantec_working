# frozen_string_literal: true

# SketchUp API의 가짜 (테스트 전용). 플러그인의 SketchUp 쪽 코드를 SketchUp 없이 끝까지 돌려 보기 위한 것.
# 실제 API와 같은 이름·인자만 흉내 낸다 (단위: 내부 inch, Numeric#mm / #to_mm).

class Numeric
  def mm = to_f / 25.4
  def to_mm = to_f * 25.4
end

MB_YESNO = 4
MB_YESNOCANCEL = 3
IDYES = 6
IDNO = 7
IDCANCEL = 2
TB_NEVER_SHOWN = -1
GL_LINES = 1

$fake_loaded = {} # rubocop:disable Style/GlobalVars

def file_loaded?(f) = $fake_loaded[f] # rubocop:disable Style/GlobalVars
def file_loaded(f) = ($fake_loaded[f] = true) # rubocop:disable Style/GlobalVars

module Geom
  class Point3d
    attr_accessor :x, :y, :z

    def initialize(x = 0.0, y = 0.0, z = 0.0)
      @x = x.to_f
      @y = y.to_f
      @z = z.to_f
    end

    def to_a = [x, y, z]
    def ==(o) = o.respond_to?(:x) && (x - o.x).abs < 1e-9 && (y - o.y).abs < 1e-9 && (z - o.z).abs < 1e-9
    def distance(o) = Math.sqrt(((x - o.x)**2) + ((y - o.y)**2) + ((z - o.z)**2))
    def inspect = "Point3d(#{x.to_mm.round(3)}, #{y.to_mm.round(3)}, #{z.to_mm.round(3)} mm)"
  end

  class Vector3d < Point3d; end

  class Transformation
    attr_reader :m # 열 우선 16개 (SketchUp to_a와 같음)

    def initialize(arg = nil)
      @m = if arg.is_a?(Array) then arg.map(&:to_f)
           elsif arg.is_a?(Point3d) then [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, arg.x, arg.y, arg.z, 1].map(&:to_f)
           else [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1].map(&:to_f)
           end
    end

    def to_a = @m.dup
    def origin = Point3d.new(@m[12], @m[13], @m[14])
    def xaxis = Vector3d.new(@m[0], @m[1], @m[2])

    def at(r, c) = @m[(c * 4) + r]

    def *(o)
      if o.is_a?(Transformation)
        out = Array.new(16, 0.0)
        4.times { |c| 4.times { |r| out[(c * 4) + r] = (0..3).sum { |k| at(r, k) * o.at(k, c) } } }
        Transformation.new(out)
      else
        Point3d.new(*(0..2).map { |r| (at(r, 0) * o.x) + (at(r, 1) * o.y) + (at(r, 2) * o.z) + at(r, 3) })
      end
    end

    # 강체 + x 늘림만 쓰므로 일반 4x4 역행렬 (가우스 소거)
    def inverse
      a = (0..3).map { |r| (0..3).map { |c| at(r, c) } }
      inv = (0..3).map { |r| (0..3).map { |c| r == c ? 1.0 : 0.0 } }
      4.times do |i|
        p = (i..3).max_by { |r| a[r][i].abs }
        a[i], a[p] = a[p], a[i]
        inv[i], inv[p] = inv[p], inv[i]
        d = a[i][i]
        4.times { |c| a[i][c] /= d; inv[i][c] /= d } # rubocop:disable Style/Semicolon
        4.times do |r|
          next if r == i

          f = a[r][i]
          4.times { |c| a[r][c] -= f * a[i][c]; inv[r][c] -= f * inv[i][c] } # rubocop:disable Style/Semicolon
        end
      end
      Transformation.new((0..3).flat_map { |c| (0..3).map { |r| inv[r][c] } })
    end
  end

  class PolygonMesh
    AUTO_SOFTEN = 4
    SMOOTH_SOFT_EDGES = 8
    attr_reader :points, :polygons

    def initialize(_n = 0, _m = 0)
      @points = []
      @polygons = []
    end

    def add_point(p)
      @points << p
      @points.size # 1부터
    end

    def add_polygon(*idx)
      raise ArgumentError, '다각형 점 번호는 1부터' if idx.any? { |i| !i.is_a?(Integer) || i < 1 || i > @points.size }

      @polygons << idx
      @polygons.size
    end
  end

  class BoundingBox
    def add(*) = self
  end
end

module Sketchup
  class Color
    attr_reader :rgb

    def initialize(*rgb) = (@rgb = rgb)
  end

  class AttributeDictionary
    def initialize = (@h = {})
    def [](k) = @h[k]
    def []=(k, v)
      @h[k] = v
    end

    def delete_key(k) = @h.delete(k)
    def each_pair(&) = @h.each_pair(&)
    def to_h = @h.dup
  end

  class Entity
    @@next_id = 1 # rubocop:disable Style/ClassVars
    attr_reader :entityID
    attr_accessor :layer, :material, :hidden, :parent

    def initialize
      @entityID = @@next_id
      @@next_id += 1 # rubocop:disable Style/ClassVars
      @dicts = {}
      @valid = true
    end

    def valid? = @valid
    def deleted? = !@valid
    def hidden? = !!@hidden
    def attribute_dictionary(name, create = false) = (create ? (@dicts[name] ||= AttributeDictionary.new) : @dicts[name])
    def attribute_dictionaries = @dicts.values
    def set_attribute(d, k, v) = (attribute_dictionary(d, true)[k] = v)
    def get_attribute(d, k, default = nil) = @dicts[d]&.[](k) || default
    def delete_attribute(d, k = nil) = (k ? @dicts[d]&.delete_key(k) : @dicts.delete(d))

    def erase!
      @valid = false
      parent&.remove(self)
    end
  end

  class Vertex < Entity
    attr_accessor :position
    attr_reader :edges

    def initialize(pos)
      super()
      @position = pos
      @edges = []
    end
  end

  class Edge < Entity
    attr_reader :start, :end
    attr_accessor :curve

    def initialize(v0, v1)
      super()
      @start = v0
      @end = v1
      v0.edges << self
      v1.edges << self
    end

    def faces = []
    def length = @start.position.distance(@end.position)

    def erase!
      super
      @start.edges.delete(self)
      @end.edges.delete(self)
    end
  end

  class Text < Entity
    attr_reader :text

    def initialize(t) = (super(); @text = t) # rubocop:disable Style/Semicolon
  end

  class Entities
    include Enumerable
    attr_reader :owner, :mesh_count

    def initialize(owner, model)
      @owner = owner
      @model = model
      @list = []
      @mesh_count = 0
    end

    def each(&) = @list.each(&)
    def size = @list.size
    def to_a = @list.dup
    def remove(e) = @list.delete(e)

    def add(e)
      e.parent = self
      e.layer ||= @model.layers[0]
      @list << e
      e
    end

    def vertex_at(p)
      @list.grep(Edge).each { |e| [e.start, e.end].each { |v| return v if v.position.distance(p) < 1e-6 } }
      Vertex.new(Geom::Point3d.new(p.x, p.y, p.z))
    end

    def add_line(p0, p1)
      return nil if p0.distance(p1) < 1e-6

      add(Edge.new(vertex_at(p0), vertex_at(p1)))
    end

    def add_group
      g = Group.new(@model)
      add(g)
    end

    def add_instance(defn, tr)
      i = ComponentInstance.new(defn, tr)
      defn.instances << i
      add(i)
    end

    def add_text(t, _pt, _v = nil) = add(Text.new(t))

    def fill_from_mesh(mesh, _weld, _flags)
      raise '빈 Entities에만 채울 수 있습니다' unless @list.empty? && @mesh_count.zero?
      raise '빈 메시' if mesh.polygons.empty?

      @mesh_count = mesh.polygons.size
      true
    end

    def erase_entities(list) = Array(list).each(&:erase!)
  end

  class ComponentDefinition < Entity
    attr_reader :entities, :instances
    attr_accessor :name

    def initialize(model, name)
      super()
      @name = name
      @entities = Entities.new(self, model)
      @instances = []
    end

    def group? = false
  end

  class Group < Entity
    attr_accessor :name, :transformation
    attr_reader :definition

    def initialize(model)
      super()
      @name = ''
      @definition = ComponentDefinition.new(model, 'Group')
      @definition.instances << self
      @transformation = Geom::Transformation.new
    end

    def entities = @definition.entities
  end

  class ComponentInstance < Entity
    attr_reader :definition, :transformation

    def initialize(defn, tr)
      super()
      @definition = defn
      @transformation = tr
    end

    # SketchUp: 인스턴스의 parent = 그것을 담은 정의
    def parent = @entities_parent&.owner.is_a?(Group) ? @entities_parent.owner.definition : @entities_parent&.owner

    def parent=(ents)
      @entities_parent = ents
    end

    def erase!
      @valid = false
      @entities_parent&.remove(self)
    end
  end

  class Layer
    attr_accessor :name, :color, :visible

    def initialize(n) = (@name = n; @visible = true) # rubocop:disable Style/Semicolon
    def visible? = @visible
  end

  class Layers
    include Enumerable
    def initialize = (@list = [Layer.new('Layer0')])
    def [](k) = k.is_a?(Integer) ? @list[k] : @list.find { |l| l.name == k }
    def add(n) = (self[n] || (@list << Layer.new(n)).last)
    def each(&) = @list.each(&)
    def size = @list.size
  end

  class Material
    attr_accessor :name, :color

    def initialize(n) = (@name = n)
  end

  class Materials
    include Enumerable
    def initialize = (@list = [])
    def [](n) = @list.find { |m| m.name == n }
    def add(n) = (@list << Material.new(n)).last
    def each(&) = @list.each(&)
  end

  class DefinitionList
    include Enumerable
    def initialize(model) = (@model = model; @list = []) # rubocop:disable Style/Semicolon
    def each(&) = @list.each(&)
    def size = @list.size
    def add(name) = (@list << ComponentDefinition.new(@model, name)).last
  end

  class Selection
    include Enumerable
    def initialize = (@list = [])
    def to_a = @list.dup
    def each(&) = @list.each(&)
    def clear = @list.clear
    def add(*e) = @list.concat(e.flatten)
    def size = @list.size
    def first = @list.first
  end

  class Model < Entity
    attr_reader :entities, :layers, :materials, :definitions, :selection, :rendering_options, :ops
    attr_accessor :active_path, :path, :tool

    def initialize
      super()
      @layers = Layers.new
      @entities = Entities.new(self, self)
      @materials = Materials.new
      @definitions = DefinitionList.new(self)
      @selection = Selection.new
      @rendering_options = { 'EdgeColorMode' => 1 }
      @ops = []
      @open = nil
      @path = ''
    end

    def active_entities = @entities

    def start_operation(name, *)
      raise "작업이 겹침: #{@open} 안에서 #{name}" if @open

      @open = name
    end

    def commit_operation
      @ops << @open
      @open = nil
    end

    def abort_operation
      @ops << "취소: #{@open}"
      @open = nil
    end

    def select_tool(t) = (@tool = t)
  end

  @status = ''
  @defaults = {}
  class << self
    attr_accessor :active_model, :status_text, :vcb_label, :vcb_value

    def read_default(sec, key, d = nil) = @defaults.fetch([sec, key], d)
    def write_default(sec, key, v) = (@defaults[[sec, key]] = v)
  end
end

module UI
  # 테스트가 다음 응답을 넣어 둔다
  @answers = { messagebox: [], inputbox: [], savepanel: [] }
  @shown = []
  class << self
    attr_reader :answers, :shown

    def messagebox(msg, type = 0)
      @shown << msg
      a = @answers[:messagebox].shift
      a.nil? ? (type.zero? ? 1 : IDYES) : a
    end

    def inputbox(*args)
      @shown << args
      @answers[:inputbox].shift
    end

    def savepanel(*) = @answers[:savepanel].shift
    def openpanel(*) = nil
    def select_directory(*) = nil
    def beep = nil
    def openURL(*) = nil
    def menu(_n = nil) = FakeMenu.new
    def add_context_menu_handler(&b) = (@ctx = b)
    def context_handler = @ctx
  end

  class FakeMenu
    attr_reader :items

    def initialize = (@items = [])
    def add_submenu(n) = FakeMenu.new.tap { |m| @items << [n, m] }
    def add_item(c, &b) = @items << [c.is_a?(String) ? c : c.name, b || c]
    def add_separator = nil

    def find(label)
      @items.each do |n, v|
        return v if n == label
        return v.find(label) if v.is_a?(FakeMenu) && v.find(label)
      end
      nil
    end
  end

  class Command
    attr_accessor :tooltip, :status_bar_text, :small_icon, :large_icon
    attr_reader :name

    def initialize(name, &b) = (@name = name; @b = b) # rubocop:disable Style/Semicolon
    def call = @b.call
  end

  class Toolbar
    def initialize(_n) = (@items = [])
    def add_item(c) = @items << c
    def get_last_state = TB_NEVER_SHOWN
    def show = true
    def restore = true
  end

  class HtmlDialog
    STYLE_DIALOG = 0
    attr_reader :html, :callbacks

    def initialize(**) = (@callbacks = {})
    def set_html(h) = (@html = h)
    def add_action_callback(n, &b) = (@callbacks[n] = b)
    def show = true
    def close = true
  end
end
