# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Mesh
        # 부품별 형상. 입력은 치수 해시(mm), 출력은 닫힌 Body 목록 (로컬 좌표).
        #
        # 로컬 좌표 약속 (Plan::Placement와 같음)
        #   직관(단위 1000 mm) · 리듀서 · 플랜지 · 가스켓 · 인라인 밸브 : 원점 = 입구면 중심, +X = 흐름/길이, +Z = 손잡이
        #   엘보 · 티 · 앵글 밸브 : 원점 = 꼭짓점(작업점), +X = 첫 포트 쪽, +Y = 꺾임(분기) 쪽
        # 나중에 .skp 라이브러리로 바꿀 때도 같은 약속을 따르면 배치 변환을 그대로 쓴다.
        module Shapes
          UNIT_PIPE = 1000.0
          X = V[1, 0, 0]
          Y = V[0, 1, 0]
          Z = V[0, 0, 1]

          module_function

          # 분할 수: 간단 12~16, 상세 24~32
          def segments(dn, detail)
            small = dn.to_i <= 80
            if detail.to_s == 'detailed'
              small ? 24 : 32
            else
              small ? 12 : 16
            end
          end

          # 형상 키 → Body 목록. p = 치수 해시 (문자열/기호 키 모두 허용하지 않고 기호 키만)
          def build(shape, p)
            send("shape_#{shape}", p)
          rescue NoMethodError => e
            raise unless e.name.to_s.start_with?('shape_')

            shape_generic(p)
          end

          def r(od) = od.to_f / 2.0

          # ---------------- 배관 ----------------
          def shape_pipe(p)
            [Prim.lathe([[0.0, r(p[:od])], [UNIT_PIPE, r(p[:od])]], p[:segs])]
          end

          # 엘보: 원환체 조각. a = 중심~끝, rb = 굽힘 반지름, angle = 꺾임각(°)
          def shape_elbow(p)
            theta = p[:angle].to_f
            n = [2, (theta / 90.0 * p[:segs] / 2.0).ceil].max
            pts = Geom.elbow_arc(V[0, 0, 0], X, Y, p[:a].to_f, theta, n)
            th = Geom.rad(theta)
            axes = (0..n).map { |i| ((Y * Math.sin(th * i / n)) - (X * Math.cos(th * i / n))).normalize }
            [Prim.loft(pts, axes, [r(p[:od])] * pts.size, p[:segs], Z)]
          end

          # 티: 헤더 원기둥(+C ~ −C) + 분기 원기둥(중심 ~ +M·Y)
          def shape_tee(p)
            c = p[:c].to_f
            [Prim.cylinder(X * c, X * -c, r(p[:od1]), p[:segs]),
             Prim.cylinder(V[0, 0, 0], Y * p[:m].to_f, r(p[:od2]), p[:segs])]
          end

          # 리듀서: 큰 쪽(x=0) → 작은 쪽(x=h). 편심이면 작은 쪽 중심을 +Z(FOT) / −Z(FOB)로 옮겨 한쪽 면을 평평하게
          def shape_reducer(p)
            r1 = r(p[:od1])
            r2 = r(p[:od2])
            h = p[:h].to_f
            off = case p[:ecc].to_s
                  when 'FOT' then r1 - r2
                  when 'FOB' then r2 - r1
                  else 0.0
                  end
            [Prim.loft([V[0, 0, 0], V[h, 0, off]], [X, X], [r1, r2], p[:segs], Y)]
          end

          # 플랜지 (면 = x 0, 관 쪽 = +X). WN은 허브까지, SO·판형은 두께만
          def shape_flange(p)
            od = r(p[:fod])
            rf = r(p[:rf_dia] || (p[:fod].to_f * 0.65))
            rf_h = p[:rf_h].to_f
            thk = p[:thk].to_f
            len = [p[:len].to_f, rf_h + thk].max
            pipe_r = r(p[:od])
            prof = []
            if rf_h > 0.05 && rf < od
              prof << [0.0, rf] << [rf_h, rf] << [rf_h, od]
            else
              rf_h = 0.0
              prof << [0.0, od]
            end
            prof << [rf_h + thk, od]
            hub = p[:hub_x] ? r(p[:hub_x]) : nil
            if hub && len > rf_h + thk + 0.5
              prof << [rf_h + thk, [hub, od * 0.99].min] << [len, [pipe_r, hub].min]
            end
            [Prim.lathe(prof, p[:segs])]
          end

          # 가스켓: 고리 (두께 thk, 내경 id, 외경 od)
          def shape_gasket(p)
            ri = r(p[:id])
            ro = [r(p[:god]), ri + 1.0].max
            t = p[:thk].to_f
            [Prim.lathe_loop([[0.0, ri], [t, ri], [t, ro], [0.0, ro]], p[:segs])]
          end

          # ---------------- 밸브·부품 (원점 = 입구면, +X 흐름, +Z 손잡이) ----------------
          # p: :len(면간), :od(관 외경), :fod(밸브 몸체 끝 플랜지 외경), :height, :wheel_d, :lever_l, :segs
          def body_dims(p)
            l = p[:len].to_f
            rf = r(p[:fod] || (p[:od].to_f * 2.0))
            tf = [[l * 0.12, 6.0].max, l * 0.3].min
            h = p[:height]&.to_f || [rf * 3.2, l * 1.6].max
            [l, rf, tf, h]
          end

          def flanged_body(p, rb_factor: 0.72, bulge: 1.0)
            l, rf, tf, = body_dims(p)
            rb = rf * rb_factor
            prof = [[0.0, rf], [tf, rf], [tf, rb]]
            prof << [l / 2.0, rb * bulge] if bulge != 1.0
            prof << [l - tf, rb] << [l - tf, rf] << [l, rf]
            Prim.lathe(prof, p[:segs])
          end

          def stem_and_wheel(p, from_z, l)
            _, rf, _, h = body_dims(p)
            wd = (p[:wheel_d] || [rf * 1.6, 100.0].max).to_f
            sr = [rf * 0.07, 4.0].max
            c = V[l / 2.0, 0, 0]
            [Prim.cylinder(c + (Z * from_z), c + (Z * h), sr, 8),
             Prim.torus(c + (Z * h), Z, wd / 2.0, [wd * 0.04, 4.0].max, p[:segs])]
          end

          def bonnet(p, l, factor = 0.45, top = 0.55)
            _, rf, _, h = body_dims(p)
            c = V[l / 2.0, 0, 0]
            Prim.cylinder(c + (Z * (rf * 0.5)), c + (Z * (h * top)), rf * factor, p[:segs])
          end

          def lever(p, l, z)
            _, rf, = body_dims(p)
            ll = (p[:lever_l] || [rf * 3.0, l * 1.2].max).to_f
            w = [rf * 0.15, 8.0].max
            Prim.box(V[(l / 2.0) - (w / 2.0), -w / 2.0, z], X, Y, Z, ll, w, w * 0.6)
          end

          def shape_gate(p)
            l, = body_dims(p)
            [flanged_body(p), bonnet(p, l)] + stem_and_wheel(p, 0.0, l)
          end

          def shape_globe(p)
            l, = body_dims(p)
            [flanged_body(p, bulge: 1.35), bonnet(p, l, 0.4, 0.5)] + stem_and_wheel(p, 0.0, l)
          end

          def shape_ball(p)
            l, rf, = body_dims(p)
            c = V[l / 2.0, 0, 0]
            [flanged_body(p, bulge: 1.25), Prim.cylinder(c, c + (Z * (rf * 1.3)), [rf * 0.12, 5.0].max, 8),
             lever(p, l, rf * 1.3)]
          end

          def shape_plug(p)
            l, rf, = body_dims(p)
            c = V[l / 2.0, 0, 0]
            [flanged_body(p), Prim.cylinder(c, c + (Z * (rf * 1.2)), rf * 0.55, p[:segs]), lever(p, l, rf * 1.2)]
          end

          def shape_check(p)
            l, rf, = body_dims(p)
            c = V[l / 2.0, 0, 0]
            [flanged_body(p, bulge: 1.2), Prim.cylinder(c, c + (Z * (rf * 1.1)), rf * 0.5, p[:segs])]
          end

          def shape_needle(p)
            l, rf, = body_dims(p)
            c = V[l / 2.0, 0, 0]
            [flanged_body(p, rb_factor: 0.9), Prim.cylinder(c, c + (Z * (rf * 2.5)), rf * 0.35, 8),
             Prim.cylinder(c + (Z * (rf * 2.5)), c + (Z * (rf * 3.0)), rf * 0.8, p[:segs])]
          end

          def shape_y_strainer(p)
            l, rf, = body_dims(p)
            c = V[l / 2.0, 0, 0]
            leg = (X + (Z * -1.0)).normalize
            [flanged_body(p), Prim.cylinder(c, c + (leg * (rf * 2.2)), rf * 0.55, p[:segs])]
          end

          def shape_t_strainer(p)
            l, rf, = body_dims(p)
            c = V[l / 2.0, 0, 0]
            [flanged_body(p), Prim.cylinder(c, c + (Z * (rf * 2.4)), rf * 0.9, p[:segs])]
          end

          def shape_expansion(p)
            l, rf, tf = body_dims(p)
            rb = r(p[:od]) * 1.15
            n = 5
            prof = [[0.0, rf], [tf, rf], [tf, rb]]
            span = l - (2 * tf)
            (1..(2 * n - 1)).each { |i| prof << [tf + (span * i / (2.0 * n)), i.odd? ? rb * 1.25 : rb] }
            prof << [l - tf, rb] << [l - tf, rf] << [l, rf]
            [Prim.lathe(prof, p[:segs])]
          end

          # 웨이퍼형: 얇은 몸체 (양쪽 플랜지 사이)
          def shape_butterfly(p)
            l = p[:len].to_f
            rb = r(p[:fod] || (p[:od].to_f * 1.6)) * 0.8
            c = V[l / 2.0, 0, 0]
            [Prim.lathe([[0.0, rb], [l, rb]], p[:segs]), Prim.cylinder(c + (Z * (rb * 0.9)), c + (Z * (rb * 1.6)), [rb * 0.12, 5.0].max, 8),
             Prim.box(V[(l / 2.0) - 6.0, -6.0, rb * 1.6], X, Y, Z, [rb * 2.0, 150.0].max, 12.0, 8.0)]
          end

          def shape_wafer_check(p)
            l = p[:len].to_f
            rb = r(p[:fod] || (p[:od].to_f * 1.6)) * 0.8
            [Prim.lathe([[0.0, rb], [l * 0.2, rb * 1.03], [l * 0.8, rb * 1.03], [l, rb]], p[:segs])]
          end

          # 원형 댐퍼: 덕트 토막 + 축 + 레버
          def shape_damper(p)
            l = p[:len].to_f
            rd = r(p[:od]) * 1.03
            c = V[l / 2.0, 0, 0]
            [Prim.lathe([[0.0, rd], [l, rd]], p[:segs]), Prim.cylinder(c + (Z * rd), c + (Z * (rd + 40.0)), 5.0, 8),
             Prim.box(V[(l / 2.0) - 5.0, -5.0, rd + 40.0], X, Y, Z, [rd * 1.5, 120.0].max, 10.0, 6.0)]
          end

          # 앵글 밸브: 꼭짓점 원점. 입구 다리 +X(길이 a), 출구 다리 +Y(길이 a), 손잡이는 입구 반대쪽(−X)
          def shape_angle(p)
            a = p[:a].to_f
            rf = r(p[:fod] || (p[:od].to_f * 2.0))
            tf = [a * 0.15, 6.0].max
            rb = rf * 0.72
            o = V[0, 0, 0]
            h = p[:height]&.to_f || [rf * 3.0, a * 2.0].max
            wd = (p[:wheel_d] || [rf * 1.6, 100.0].max).to_f
            [Prim.loft([X * a, X * (a - tf), X * (a - tf), o - (X * rb)], [X, X, X, X], [rf, rf, rb, rb], p[:segs], Z),
             Prim.loft([Y * a, Y * (a - tf), Y * (a - tf), o], [Y, Y, Y, Y], [rf, rf, rb, rb], p[:segs], Z),
             Prim.cylinder(o - (X * rb), o - (X * h), [rf * 0.07, 4.0].max, 8),
             Prim.torus(o - (X * h), X, wd / 2.0, [wd * 0.04, 4.0].max, p[:segs])]
          end

          # DB에 형상이 없는 부품: 원기둥
          def shape_generic(p)
            l = p[:len].to_f
            l = 100.0 if l <= 0
            rb = r(p[:fod] || (p[:od].to_f * 1.5))
            [Prim.lathe([[0.0, rb], [l, rb]], p[:segs])]
          end

          # 확인표시: 팔면체 (중심 원점, 크기 s)
          def marker(s)
            b = Body.new
            pts = [X * s, X * -s, Y * s, Y * -s, Z * s, Z * -s].map { |v| b.add_point(v) }
            px, nx, py, ny, pz, nz = pts
            [[px, py, pz], [py, nx, pz], [nx, ny, pz], [ny, px, pz],
             [py, px, nz], [nx, py, nz], [ny, nx, nz], [px, ny, nz]].each { |t| b.add_poly(t) }
            [b.orient!]
          end
        end
      end
    end
  end
end
