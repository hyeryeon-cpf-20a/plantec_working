# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # 생성 계획(Core::Gen::Plan)을 모델에 그린다. 반드시 Util.operation 안에서 부른다 (Undo 1회).
      module Builder
        SEV_COLOR = { error: [230, 30, 30], warning: [245, 140, 0], notice: [240, 210, 0] }.freeze
        SEV_LABEL = { error: '[오류]', warning: '[주의]', notice: '[참고]' }.freeze

        module_function

        def pt(v) = Adapter.to_point(v)

        # 절대좌표(mm) 좌표계 → SketchUp 변환 (x축만 늘림 가능)
        def transform(origin, x, y, z, sx = 1.0)
          Geom::Transformation.new([x.x * sx, x.y * sx, x.z * sx, 0.0, y.x, y.y, y.z, 0.0, z.x, z.y, z.z, 0.0,
                                    origin.x.mm, origin.y.mm, origin.z.mm, 1.0])
        end

        # 같은 형상 키 = 같은 정의 (모델에 이미 있으면 다시 씀)
        class Definitions
          def initialize(model)
            @model = model
            @by_key = {}
            model.definitions.each do |d|
              k = d.get_attribute(DEF_DICT, 'key')
              @by_key[k] = d if k
            end
          end

          def get(spec)
            d = @by_key[spec.def_key]
            return d if d&.valid? && d.entities.size.positive?

            d = @model.definitions.add(spec.def_name)
            d.set_attribute(DEF_DICT, 'key', spec.def_key)
            fill(d.entities, Core::Mesh::Shapes.build(spec.shape, spec.params))
            @by_key[spec.def_key] = d
          end

          def marker(model, severity)
            key = "MARK|#{severity}"
            d = @by_key[key]
            return d if d&.valid? && d.entities.size.positive?

            d = model.definitions.add("PR 확인표시 #{severity}")
            d.set_attribute(DEF_DICT, 'key', key)
            fill(d.entities, Core::Mesh::Shapes.marker(60.0))
            @by_key[key] = d
          end

          def fill(ents, bodies)
            npts = bodies.sum { |b| b.points.size }
            npolys = bodies.sum { |b| b.polys.size }
            mesh = Geom::PolygonMesh.new(npts, npolys)
            bodies.each do |b|
              idx = b.points.map { |p| mesh.add_point(Geom::Point3d.new(p.x.mm, p.y.mm, p.z.mm)) }
              b.polys.each { |poly| mesh.add_polygon(*poly.map { |i| idx[i] }) }
            end
            flags = Geom::PolygonMesh::AUTO_SOFTEN | Geom::PolygonMesh::SMOOTH_SOFT_EDGES
            ents.fill_from_mesh(mesh, true, flags)
          end
        end

        # ---------------- 그룹 찾기 ----------------
        def fluid_groups(model)
          model.entities.grep(Sketchup::Group).select { |g| g.get_attribute(GROUP_DICT, 'role') == 'fluid' }
        end

        def line_groups(model)
          fluid_groups(model).flat_map do |fg|
            fg.entities.grep(Sketchup::Group).select { |g| g.get_attribute(GROUP_DICT, 'role') == 'line' }
          end
        end

        def existing_lines(model)
          line_groups(model).map do |g|
            Core::Gen::Existing.new(uid: g.get_attribute(GROUP_DICT, 'line_uid'),
                                    line_no: Core::Graph::SpecCheck.blank_to_nil(g.get_attribute(GROUP_DICT, 'line_no')),
                                    name: g.get_attribute(GROUP_DICT, 'name') || g.name,
                                    records: Util.read_json(g, GROUP_DICT, 'inline', []),
                                    lost: Util.read_json(g, GROUP_DICT, 'lost', []), ref: g)
          end
        end

        def fluid_group(model, project, code)
          f = code && project.fluid(code)
          f ||= Core::Project::ProjectSettings::UNASSIGNED
          key = f.code.to_s
          g = fluid_groups(model).find { |x| x.get_attribute(GROUP_DICT, 'fluid').to_s == key }
          tag = Util.tag(model, f.tag_name, f.color)
          unless g
            g = model.entities.add_group
            g.set_attribute(GROUP_DICT, 'role', 'fluid')
            g.set_attribute(GROUP_DICT, 'fluid', key)
          end
          g.name = f.code.to_s.empty? ? f.name : f.group_name
          g.layer = tag
          [g, tag]
        end

        # ---------------- 생성 ----------------
        # plan: Core::Gen::Plan,  edges_by_id: { edge_id => Sketchup::Edge }
        def apply(model, project, plan, edges_by_id)
          defs = Definitions.new(model)
          plan.replaced.each { |e| e.ref.erase! if e.ref&.valid? }
          center_tag = Util.tag(model, TAG_CENTER)
          pipe_tag = Util.tag(model, TAG_PIPE)
          valve_tag = Util.tag(model, TAG_VALVE)
          mats = {}
          plan.lines.each_with_index do |lp, i|
            Sketchup.status_text = "PipeRoute: 라인 그룹 만드는 중 #{i + 1}/#{plan.lines.size} (#{lp.name})"
            fg, ftag = fluid_group(model, project, lp.fluid)
            inv = fg.transformation.inverse
            g = fg.entities.add_group
            g.name = lp.name
            g.layer = ftag
            { 'role' => 'line', 'line_uid' => lp.uid, 'line_no' => lp.simple ? '' : lp.name, 'name' => lp.name,
              'fluid' => lp.fluid.to_s, 'centerline_mm' => lp.centerline_mm,
              'gen_at' => Time.now.strftime('%Y-%m-%d %H:%M:%S') }.each { |k, v| g.set_attribute(GROUP_DICT, k, v) }
            Util.write_json(g, GROUP_DICT, 'inline', lp.records)
            Util.write_json(g, GROUP_DICT, 'lost', lp.lost)
            snapshot(g, lp, plan, edges_by_id, center_tag, inv)
            lp.parts.each do |spec|
              tr = inv * transform(spec.origin, spec.xaxis, spec.yaxis, spec.zaxis, spec.scale_x || 1.0)
              inst = g.entities.add_instance(defs.get(spec), tr)
              inst.layer = spec.category == :valve ? valve_tag : pipe_tag
              inst.material = (mats[spec.color_name] ||= Util.material(model, spec.color_name, spec.color))
              spec.attrs.each { |k, v| inst.set_attribute(PART_DICT, k, v) }
            end
          end
          fluid_groups(model).each { |fg| fg.erase! if fg.valid? && fg.entities.size.zero? }
          write_edges(plan, edges_by_id)
          Sketchup.status_text = ''
        end

        # 마지막 생성 때의 중심선 사본 (숨김). 재생성 비교·확인용
        def snapshot(g, lp, plan, edges_by_id, tag, inv)
          sub = g.entities.add_group
          sub.name = '중심선'
          sub.layer = tag
          lp.link_ids.each do |lid|
            e = edges_by_id[lid] or next
            ne = sub.entities.add_line(inv * e.start.position, inv * e.end.position)
            next unless ne

            (plan.edge_attrs[lid] || {}).each { |k, v| ne.set_attribute(EDGE_DICT, k, v) }
          end
          sub.hidden = true
        end

        def write_edges(plan, edges_by_id)
          plan.edge_attrs.each do |lid, h|
            e = edges_by_id[lid] or next
            h.each { |k, v| e.set_attribute(EDGE_DICT, k, v) }
          end
        end

        # ---------------- 확인표시 ----------------
        def clear_markers(model)
          model.entities.grep(Sketchup::Group).select { |g| g.name == MARKER_GROUP }.each(&:erase!)
        end

        def markers(model, issues)
          clear_markers(model)
          return if issues.empty?

          defs = Definitions.new(model)
          g = model.entities.add_group
          g.name = MARKER_GROUP
          g.layer = Util.tag(model, TAG_MARK)
          lift = Geom::Vector3d.new(0, 0, 400.mm)
          issues.each do |iss|
            inst = g.entities.add_instance(defs.marker(model, iss.severity), Geom::Transformation.new(pt(iss.pos)))
            inst.material = Util.material(model, "PR 확인표시 #{iss.severity}", SEV_COLOR[iss.severity])
            g.entities.add_text("#{SEV_LABEL[iss.severity]} #{iss.message}", pt(iss.pos), lift)
          end
        end

        # ---------------- 선 색 (사이즈별) ----------------
        PALETTE = [[230, 25, 75], [60, 180, 75], [0, 130, 200], [245, 130, 48], [145, 30, 180], [70, 200, 200],
                   [240, 50, 230], [160, 160, 0], [0, 128, 128], [170, 110, 40], [128, 0, 0], [0, 0, 128],
                   [128, 128, 0], [255, 120, 160], [90, 90, 255], [0, 160, 90], [200, 80, 0], [100, 60, 140],
                   [40, 120, 180], [180, 40, 40]].freeze

        def size_material(model, db, dn)
          return Util.material(model, 'PR_미지정', [255, 0, 0]) if dn.nil?

          idx = db.sizes.index { |s| s[:dn] == dn.to_i } || dn.to_i
          Util.material(model, "PR_DN#{dn.to_i}", PALETTE[idx % PALETTE.size])
        end

        def color_edges(model, db, resolver, edges)
          edges.each do |e|
            r = resolver.resolve(Adapter.read_attrs(e))
            e.material = size_material(model, db, r.complete? ? r.size : nil)
          end
          ro = model.rendering_options
          ro['EdgeColorMode'] = 0 if ro['EdgeColorMode'] != 0 # 0 = 재질별 색
        end
      end
    end
  end
end
