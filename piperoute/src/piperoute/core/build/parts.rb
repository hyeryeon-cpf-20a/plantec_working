# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 배치 계획(Placement) → 모델에 넣을 부품 명세 (형상 키·좌표계·물량 속성). SketchUp API 없음.
      module Build
        # def_key   같은 키 = 같은 ComponentDefinition (형상 공유)
        # shape/params  Mesh::Shapes.build(shape, params)
        # origin/xaxis/yaxis/zaxis  배치 좌표계 (mm, 정규직교, z = x × y)
        # scale_x   직관만 단위 길이(1000 mm) 정의를 늘림
        # category  :pipe (태그 PR-배관) / :valve (태그 PR-밸브부품)
        # attrs     물량 속성 (PipeRoute_Part 사전에 그대로 저장)
        PartSpec = Struct.new(:def_key, :def_name, :shape, :params, :origin, :xaxis, :yaxis, :zaxis, :scale_x,
                              :category, :line_key, :attrs, :color, :color_name, keyword_init: true)

        KIND_CODE = { pipe: 'PIPE', elbow: 'ELL', tee: 'TEE', reducer: 'RED', flange: 'FLG', gasket: 'GSK',
                      valve: 'VALVE' }.freeze
        VALVE_COLOR = [190, 50, 50].freeze
        GASKET_COLOR = [40, 40, 40].freeze
        DEFAULT_COLOR = [150, 160, 170].freeze

        class PartBuilder
          # line_info: ->(line_key) { { name:, fluid:, uid: } }
          def initialize(db, settings, line_info: ->(_k) { {} })
            @db = db
            @st = settings
            @line_info = line_info
            @vol_cache = {}
            @detail = settings.detail.to_s == 'detailed' ? 'detailed' : 'simple'
          end

          def build(placements)
            placements.filter_map { |pl| part(pl) }
          end

          def part(pl)
            cid = pl.data[:class_id]
            ca = cid && @db.class_at(cid, pl.size1)
            send("part_#{pl.kind}", pl, ca)
          end

          private

          def segs(size) = Mesh::Shapes.segments(size, @detail)

          def od(ca, size)
            row = ca && @db.pipe_row(ca.pipe_std, size, ca.thk_class)
            row ? row[:od] : nil
          end

          def pipe_row(ca, size) = ca && @db.pipe_row(ca.pipe_std, size, ca.thk_class)

          def od!(ca, size) = od(ca, size) || size.to_f

          def unit_wt(ca, size)
            return nil unless ca

            row = pipe_row(ca, size) or return nil
            return [row[:unit_wt], 'DB'] if row[:unit_wt]

            rho = ca.material && ca.material[:density] or return nil
            [Math::PI * (row[:od] - row[:thk]) * row[:thk] * rho * 1e-6, '계산']
          end

          def base_attrs(pl, ca, desc)
            li = @line_info.call(pl.line_key) || {}
            mat = ca&.material
            pm = mat && @db.part_material(mat[:material_id])
            row = pipe_row(ca, pl.size1)
            {
              'kind' => KIND_CODE[pl.kind], 'subtype' => pl.subtype.to_s, 'desc' => desc,
              'class_id' => ca&.class_id.to_s, 'material' => mat ? mat[:material_id] : '',
              'mat_name' => mat ? mat[:name] : '', 'mat_group' => mat ? mat[:group].to_s : '',
              'part_material' => part_material(pl.kind, pm).to_s,
              'size1' => pl.size1.to_i, 'size2' => pl.size2.to_i, 'size_text' => size_text(pl),
              'od1' => od(ca, pl.size1).to_f, 'od2' => pl.size2 ? od(ca, pl.size2).to_f : 0.0,
              'thk_class' => ca&.thk_class.to_s, 'thk' => row ? row[:thk].to_f : 0.0,
              'length' => pl.length.to_f, 'cut_length' => 0.0, 'angle' => pl.angle.to_f,
              'rating' => ca&.flange_rating.to_s, 'joint' => ca&.joint_id.to_s,
              'line_no' => li[:name].to_s, 'line_uid' => li[:uid].to_s, 'fluid' => li[:fluid].to_s,
              'owner' => li[:name].to_s, 'record_id' => pl.data[:record_id].to_s,
              'stock_m' => mat ? mat[:stock_length_m].to_f : 0.0,
              'unit_wt' => 0.0, 'wt' => 0.0, 'wt_src' => '미포함', 'qty' => 1,
              'node_pos' => pl.data[:node_pos] ? pl.data[:node_pos].map { |v| v.round(3) }.join(',') : ''
            }
          end

          def part_material(kind, pm)
            return '' unless pm

            case kind
            when :elbow, :tee, :reducer then pm[:fitting]
            when :flange then pm[:flange]
            when :gasket then pm[:gasket]
            when :valve then pm[:valve_body]
            else ''
            end
          end

          def size_text(pl)
            a = @db.size(pl.size1)
            t = a ? "#{a[:nps_label]}(#{a[:a_name]})" : "DN#{pl.size1}"
            return t unless pl.size2

            b = @db.size(pl.size2)
            "#{t}×#{b ? "#{b[:nps_label]}(#{b[:a_name]})" : "DN#{pl.size2}"}"
          end

          def set_weight(attrs, wt, src, unit: nil)
            return attrs if wt.nil?

            attrs['wt'] = wt.to_f
            attrs['unit_wt'] = unit.to_f if unit
            attrs['wt_src'] = src
            attrs
          end

          def frame(pl, z: nil)
            x = pl.xaxis.normalize
            if z
              z = (z - (x * x.dot(z))).normalize
              y = z.cross(x)
            else
              y = pl.yaxis.normalize
              z = x.cross(y)
            end
            { origin: pl.origin, xaxis: x, yaxis: y, zaxis: z }
          end

          def spec(pl, ca, key, name, shape, params, attrs, category: :pipe, scale_x: 1.0, z: nil, color: nil)
            mat = ca&.material
            color ||= parse_color(mat && mat[:color]) || DEFAULT_COLOR
            cname = "PR #{mat ? mat[:material_id] : '기본'}"
            cname = "PR #{category == :valve ? '밸브' : '가스켓'}" if [VALVE_COLOR, GASKET_COLOR].include?(color)
            PartSpec.new(def_key: "#{key}|#{@detail}", def_name: "PR #{name}", shape: shape, params: params,
                         scale_x: scale_x, category: category, line_key: pl.line_key, attrs: attrs, color: color,
                         color_name: cname, **frame(pl, z: z))
          end

          def parse_color(text)
            return nil if text.nil?

            n = text.to_s.split(/[;,\s]+/).map(&:to_i)
            n.size == 3 ? n : nil
          end

          def fmt(v) = format('%.1f', v.to_f)

          # ---------------- 종류별 ----------------
          def part_pipe(pl, ca)
            o = od!(ca, pl.size1)
            attrs = base_attrs(pl, ca, '직관')
            add = 0.0
            joint = ca && @db.joint(ca.joint_id, pl.size1)
            if joint && joint[:insert_depth]
              per = joint[:insert_depth].to_f - joint[:gap].to_f
              add = Array(pl.data[:ends]).count(:fitting) * per
            end
            attrs['cut_length'] = pl.length + add
            uw, src = unit_wt(ca, pl.size1)
            set_weight(attrs, uw && uw * attrs['cut_length'] / 1000.0, src, unit: uw)
            attrs['od1'] = o if attrs['od1'].zero?
            spec(pl, ca, "PIPE|#{fmt(o)}", "직관 DN#{pl.size1} OD#{fmt(o)}", :pipe, { od: o, segs: segs(pl.size1) },
                 attrs, scale_x: pl.length / Mesh::Shapes::UNIT_PIPE)
          end

          def elbow_desc(pl)
            rad = pl.subtype.to_s.include?('SR') ? 'SR' : 'LR'
            if pl.subtype.to_s.end_with?('_CUT')
              format('%s 엘보 (90°를 %.1f°로 잘라 씀)', rad, pl.angle)
            else
              "#{pl.subtype.to_s.start_with?('ELL45') ? 45 : 90}° #{rad} 엘보"
            end
          end

          def part_elbow(pl, ca)
            o = od!(ca, pl.size1)
            attrs = base_attrs(pl, ca, elbow_desc(pl))
            r = pl.data[:r] || pl.length
            row = ca && @db.fitting(ca.fitting_std, pl.subtype.to_s.sub('_CUT', ''), pl.size1, nil, ca.thk_class)
            if row && row[:unit_wt] && !pl.subtype.to_s.end_with?('_CUT')
              set_weight(attrs, row[:unit_wt], 'DB')
            elsif (uw, = unit_wt(ca, pl.size1))
              set_weight(attrs, uw * r * Geom.rad(pl.angle) / 1000.0, '추정')
            end
            ang = pl.angle.round(2)
            spec(pl, ca, "ELL|#{fmt(o)}|#{fmt(pl.length)}|#{ang}", "엘보 DN#{pl.size1} #{ang}°", :elbow,
                 { od: o, a: pl.length, angle: pl.angle, segs: segs(pl.size1) }, attrs)
          end

          def part_tee(pl, ca)
            o1 = od!(ca, pl.size1)
            o2 = od!(ca, pl.size2)
            attrs = base_attrs(pl, ca, pl.size1 == pl.size2 ? '동경 티' : '이경 티')
            m = pl.data[:branch_len]
            row = ca && @db.fitting(ca.fitting_std, pl.subtype, pl.size1, pl.size1 == pl.size2 ? nil : pl.size2, ca.thk_class)
            if row && row[:unit_wt]
              set_weight(attrs, row[:unit_wt], 'DB')
            else
              u1, = unit_wt(ca, pl.size1)
              u2, = unit_wt(ca, pl.size2)
              set_weight(attrs, ((u1 * 2 * pl.length) + (u2 * [m - (o1 / 2.0), 0].max)) / 1000.0, '추정') if u1 && u2
            end
            spec(pl, ca, "TEE|#{fmt(o1)}|#{fmt(o2)}|#{fmt(pl.length)}|#{fmt(m)}", "티 DN#{pl.size1}×#{pl.size2}", :tee,
                 { od1: o1, od2: o2, c: pl.length, m: m, segs: segs(pl.size1) }, attrs)
          end

          def part_reducer(pl, ca)
            o1 = od!(ca, pl.size1)
            o2 = od!(ca, pl.size2)
            ecc = pl.data[:ecc]
            attrs = base_attrs(pl, ca, ecc ? "편심 리듀서(#{ecc})" : '동심 리듀서')
            row = ca && @db.fitting(ca.fitting_std, ecc ? 'RED_ECC' : 'RED_CON', pl.size1, pl.size2, ca.thk_class)
            if row && row[:unit_wt]
              set_weight(attrs, row[:unit_wt], 'DB')
            else
              u1, = unit_wt(ca, pl.size1)
              u2, = unit_wt(ca, pl.size2)
              set_weight(attrs, (u1 + u2) / 2.0 * pl.length / 1000.0, '추정') if u1 && u2
            end
            up = Geom::Vec3[0, 0, 1]
            z = pl.xaxis.z.abs > 0.999 ? pl.xaxis.any_perpendicular : up
            spec(pl, ca, "RED|#{fmt(o1)}|#{fmt(o2)}|#{fmt(pl.length)}|#{ecc}", "리듀서 DN#{pl.size1}×#{pl.size2}#{ecc ? " #{ecc}" : ''}",
                 :reducer, { od1: o1, od2: o2, h: pl.length, ecc: ecc, segs: segs(pl.size1) }, attrs, z: z)
          end

          def flange_row(ca, type, size)
            return nil unless ca&.flange_std

            @db.flange(ca.flange_std, ca.flange_rating, type, size)
          end

          def flange_params(ca, pl)
            row = flange_row(ca, pl.subtype, pl.size1) || {}
            o = od!(ca, pl.size1)
            { od: o, fod: row[:od] || (o * 2.0), rf_dia: row[:rf_dia], rf_h: row[:rf_h] || 0.0,
              thk: row[:thk] || [pl.length * 0.3, 10.0].max, hub_x: row[:hub_x], len: pl.length, segs: segs(pl.size1) }
          end

          def part_flange(pl, ca)
            p = flange_params(ca, pl)
            row = flange_row(ca, pl.subtype, pl.size1)
            attrs = base_attrs(pl, ca, "#{pl.subtype} 플랜지 #{ca&.flange_rating}")
            if row && row[:unit_wt]
              set_weight(attrs, row[:unit_wt], 'DB')
            elsif ca&.material && ca.material[:density]
              key = "FLG|#{p.values_at(:od, :fod, :rf_dia, :rf_h, :thk, :hub_x, :len).map { |v| fmt(v) }.join('|')}"
              solid = @vol_cache[key] ||= Mesh::Shapes.shape_flange(p.merge(segs: 48)).sum(&:signed_volume)
              prow = pipe_row(ca, pl.size1)
              bore = prow ? (prow[:od] / 2.0) - prow[:thk] : p[:od] / 2.0 * 0.9
              vol = solid - (Math::PI * bore * bore * pl.length)
              set_weight(attrs, vol * ca.material[:density] * 1e-9, '추정')
            end
            key = "FLG|#{pl.subtype}|#{ca&.flange_rating}|#{fmt(p[:od])}|#{fmt(p[:fod])}|#{fmt(pl.length)}"
            spec(pl, ca, key, "플랜지 #{pl.subtype} DN#{pl.size1}", :flange, p, attrs)
          end

          def part_gasket(pl, ca)
            o = od!(ca, pl.size1)
            frow = flange_row(ca, ca&.flange_type, pl.size1) || {}
            grow = ca && ca.flange_std && @db.gasket(ca.flange_std, ca.flange_rating, ca.gasket_type, pl.size1)
            attrs = base_attrs(pl, ca, "가스켓 #{pl.subtype}")
            attrs['bolt_n'] = pl.data[:bolt_n].to_i
            attrs['bolt_size'] = pl.data[:bolt_size].to_s
            attrs['bolt_len'] = pl.data[:bolt_len].to_f
            set_weight(attrs, grow[:unit_wt], 'DB') if grow && grow[:unit_wt]
            god = (grow && grow[:od]) || frow[:rf_dia] || (o * 1.4)
            gid = (grow && grow[:id]) || o
            spec(pl, ca, "GSK|#{fmt(gid)}|#{fmt(god)}|#{fmt(pl.length)}", "가스켓 DN#{pl.size1}", :gasket,
                 { id: gid, god: god, thk: pl.length, segs: segs(pl.size1) }, attrs, category: :valve, color: GASKET_COLOR)
          end

          def part_valve(pl, ca)
            o = od!(ca, pl.size1)
            comp = pl.data[:comp] || {}
            frow = flange_row(ca, ca&.flange_type, pl.size1) || {}
            type = pl.subtype.to_s
            trow = @db.component_type(type) || {}
            attrs = base_attrs(pl, ca, pl.data[:name] || trow[:name] || type)
            attrs['mto_group'] = trow[:mto_group].to_s
            attrs['substituted'] = pl.data[:substituted] ? 'Y' : ''
            set_weight(attrs, comp[:weight], 'DB') if comp[:weight]
            shape = (pl.data[:shape] || trow[:shape] || 'generic').to_s
            p = { od: o, len: pl.length, a: pl.length, fod: frow[:od], height: comp[:height], wheel_d: comp[:wheel_d],
                  lever_l: comp[:lever_l], segs: segs(pl.size1) }
            key = "VALVE|#{type}|#{shape}|#{fmt(o)}|#{fmt(pl.length)}|#{fmt(frow[:od])}"
            spec(pl, ca, key, "#{trow[:name] || type} DN#{pl.size1}", shape.to_sym, p, attrs, category: :valve,
                 color: VALVE_COLOR)
          end
        end
      end
    end
  end
end
