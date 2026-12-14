# frozen_string_literal: true

# =============================================================
# PLANTEC_브레이싱 도구 (PIPERACK BRACING)
#
# S-Plus 등으로 만든 기둥(Column)·거더(Girder) 사이에
#   - ㄱ형강(L-Angle) 브레이싱
#   - 브레이싱 각도에 맞춰 회전하는 거셋 플레이트(Gusset Plate)
# 를 생성하고, 모델 안의 브레이싱 물량(형강 길이·중량, 플레이트 면적·중량)을
# 산출한다.
#
# 사용 방법 (사용자가 그린 선 기준)
#   0) 사각형(기둥·거더 위치) + 대각선(브레이싱 위치)을 선으로 그린다.
#   1) 판때기 기준선 2개를 클릭한다. (예: 양쪽 기둥 선)
#   2) 브레이싱이 될 선을 클릭하면 바로 생성된다.
#      같은 기준선으로 계속 클릭하면 한 세트로 합쳐서 다시 만든다.
#        - X : 교차하는 두 대각재는 판때기 양면에 엇갈려 붙는다.
#        - V : 두 사선이 만나는 꼭짓점에는 판때기 1장
#              (기준선 위가 아니면 두 사선의 이등분선에 직각 방향)
#
# 브레이싱 선 끝점이 놓인 기준선에 판때기가 붙고, 브레이싱 각도에 따라
# 판때기 형상과 각도가 자동으로 정해진다.
# =============================================================

begin
  require 'sketchup.rb'
rescue LoadError
  # SketchUp 밖(단위 테스트)에서 계산 모듈만 불러올 때
end
require 'json'
require 'base64'

module HyeRyeonTools
  module PiperackBracing
    extend self

    PLUGIN_NAME   = 'PLANTEC_브레이싱 도구'.freeze
    DICT          = 'PLANTEC_BRACING'.freeze
    PREF_KEY      = 'HyeRyeonTools_PiperackBracing'.freeze
    LAYER_NAME    = 'PLANTEC_BRACING'.freeze
    MATERIAL_NAME = 'PLANTEC_BRACING_RED'.freeze
    MATERIAL_RGB  = [235, 80, 80].freeze

    STEEL_DENSITY = 7.85e-6 # kg/mm^3 (일반 구조용 강재 7,850 kg/m^3)
    MM_PER_INCH   = 25.4

    # ---------------------------------------------------------
    # ㄱ형강 규격표  [이름, A(mm), B(mm), t(mm), 단위중량(kg/m)]
    # KS D 3502 / JIS G 3192 일반 구조용 등변·부등변 ㄱ형강 기준
    # A = 거셋 플레이트에 붙는 다리, B = 바깥으로 돌출되는 다리
    # ---------------------------------------------------------
    ANGLE_SECTIONS = [
      ['L-40x40x3',     40,  40,  3,  1.83],
      ['L-40x40x5',     40,  40,  5,  2.95],
      ['L-45x45x4',     45,  45,  4,  2.74],
      ['L-50x50x4',     50,  50,  4,  3.06],
      ['L-50x50x6',     50,  50,  6,  4.43],
      ['L-60x60x5',     60,  60,  5,  4.55],
      ['L-65x65x6',     65,  65,  6,  5.91],
      ['L-65x65x8',     65,  65,  8,  7.66],
      ['L-70x70x6',     70,  70,  6,  6.38],
      ['L-75x75x6',     75,  75,  6,  6.85],
      ['L-75x75x9',     75,  75,  9,  9.96],
      ['L-75x75x12',    75,  75, 12, 13.0],
      ['L-80x80x6',     80,  80,  6,  7.32],
      ['L-90x90x7',     90,  90,  7,  9.59],
      ['L-90x90x10',    90,  90, 10, 13.3],
      ['L-100x100x7',  100, 100,  7, 10.7],
      ['L-100x100x10', 100, 100, 10, 14.9],
      ['L-100x100x13', 100, 100, 13, 19.1],
      ['L-120x120x8',  120, 120,  8, 14.7],
      ['L-130x130x9',  130, 130,  9, 17.9],
      ['L-130x130x12', 130, 130, 12, 23.4],
      ['L-150x150x12', 150, 150, 12, 27.3],
      ['L-150x150x15', 150, 150, 15, 33.6],
      ['L-175x175x12', 175, 175, 12, 31.8],
      ['L-175x175x15', 175, 175, 15, 39.4],
      ['L-200x200x15', 200, 200, 15, 45.3],
      ['L-200x200x20', 200, 200, 20, 59.7],
      ['L-90x75x9',     90,  75,  9, 11.0],
      ['L-100x75x7',   100,  75,  7,  9.32],
      ['L-100x75x10',  100,  75, 10, 13.0],
      ['L-125x75x7',   125,  75,  7, 10.7],
      ['L-125x75x10',  125,  75, 10, 14.9],
      ['L-150x90x9',   150,  90,  9, 16.4],
      ['L-150x90x12',  150,  90, 12, 21.5],
      ['L-150x100x9',  150, 100,  9, 17.1]
    ].freeze

    CUSTOM_SECTION = '사용자 정의'.freeze

    DEFAULT_SETTINGS = {
      'section'    => 'L-75x75x6',
      'custom_a'   => 75.0,
      'custom_b'   => 75.0,
      'custom_t'   => 6.0,
      'gusset_t'   => 9.0,    # 거셋 플레이트 두께
      'conn_len'   => 150.0,  # 형강이 플레이트에 겹치는(볼트 접합) 길이
      'edge'       => 30.0,   # 형강 바깥으로 플레이트가 더 나오는 여유
      'gap'        => 20.0,   # 형강 끝 ~ 지지면(또는 다른 형강) 이격
      'ref_offset' => 0.0,    # 기준선 → 판때기 끝 거리 (기준선이 부재 중심선이면 H빔 춤/2)
      'flip_leg'   => false,  # ㄱ형강 돌출 다리 위치 반전
      'flip_side'  => false,  # 형강을 플레이트 반대 면에 붙임
      'loss_angle' => 5.0,    # 물량 할증률 (형강, %)
      'loss_plate' => 10.0    # 물량 할증률 (강판, %)
    }.freeze

    def section_info(settings)
      name = settings['section'].to_s
      if name == CUSTOM_SECTION
        a = settings['custom_a'].to_f
        b = settings['custom_b'].to_f
        t = settings['custom_t'].to_f
        raise '사용자 정의 형강 치수를 확인하세요. (A, B > t > 0)' unless t > 0 && a > t && b > t

        area = t * (a + b - t) # mm^2
        return {
          name: format('L-%gx%gx%g', a, b, t),
          a: a, b: b, t: t,
          unit_weight: (area * STEEL_DENSITY * 1000.0).round(2)
        }
      end

      row = ANGLE_SECTIONS.find { |r| r[0] == name } || ANGLE_SECTIONS.find { |r| r[0] == DEFAULT_SETTINGS['section'] }
      { name: row[0], a: row[1].to_f, b: row[2].to_f, t: row[3].to_f, unit_weight: row[4].to_f }
    end

    # =========================================================
    # 계산부 (SketchUp API 없이 mm 단위 배열 [x, y, z]로 계산)
    # =========================================================
    module Core
      module_function

      EPS = 1e-9
      Z = [0.0, 0.0, 1.0].freeze
      X = [1.0, 0.0, 0.0].freeze
      Y = [0.0, 1.0, 0.0].freeze

      def add(a, b)
        [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
      end

      def sub(a, b)
        [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
      end

      def scale(a, s)
        [a[0] * s, a[1] * s, a[2] * s]
      end

      def dot(a, b)
        a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
      end

      def len(a)
        Math.sqrt(dot(a, a))
      end

      def cross(a, b)
        [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
      end

      def norm(a)
        l = len(a)
        raise ArgumentError, '길이가 0인 벡터입니다.' if l < EPS

        scale(a, 1.0 / l)
      end

      # p + Σ vec_i * s_i
      def offset(p, *terms)
        terms.reduce(p.dup) { |acc, (v, s)| add(acc, scale(v, s)) }
      end

      # 평면 위로 투영
      def project(v, n)
        sub(v, scale(n, dot(v, n)))
      end

      # 법선 부호를 일정하게 (가장 큰 성분이 +가 되도록)
      def canonical(n)
        i = (0..2).max_by { |k| n[k].abs }
        n[i] < 0 ? scale(n, -1.0) : n
      end

      # 2D 볼록 껍질 (Andrew's monotone chain), 반시계 방향
      def convex_hull(points)
        pts = points.map { |p| [p[0].round(6), p[1].round(6)] }.uniq.sort
        return pts if pts.size < 3

        cross2 = ->(o, a, b) { (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) }
        lower = []
        pts.each do |p|
          lower.pop while lower.size >= 2 && cross2.call(lower[-2], lower[-1], p) <= 0
          lower << p
        end
        upper = []
        pts.reverse_each do |p|
          upper.pop while upper.size >= 2 && cross2.call(upper[-2], upper[-1], p) <= 0
          upper << p
        end
        lower[0...-1] + upper[0...-1]
      end

      def polygon_area(pts2)
        s = 0.0
        pts2.each_with_index do |p, i|
          q = pts2[(i + 1) % pts2.size]
          s += p[0] * q[1] - q[0] * p[1]
        end
        s.abs / 2.0
      end

      # -------------------------------------------------------
      # 선 기반 계획
      #   lines : 브레이싱이 될 선   [[시작점, 끝점], ...]   (mm)
      #   refs  : 판때기 기준선      [[시작점, 끝점], ...]   (mm)
      #   sec   : section_info 결과,  prm : 설정(Hash, 문자열 키)
      # 반환 : { braces: [...], gussets: [...] }
      #
      # 브레이싱 선의 끝점이 기준선(무한 직선) 위에 있으면 그 기준선에
      # 판때기가 붙는다. 기준선 위에 없는 끝점(예: V의 꼭짓점)은
      # 모이는 브레이싱들의 이등분선에 직각인 방향으로 판때기를 만든다.
      # -------------------------------------------------------
      REF_TOL   = 10.0 # 끝점이 기준선 위에 있다고 보는 거리 (mm)
      NODE_TOL  = 1.0  # 같은 절점으로 보는 거리 (mm)
      CROSS_TOL = 5.0  # 두 브레이싱이 교차한다고 보는 거리 (mm)

      def plan_lines(lines, refs, sec, prm)
        raise '브레이싱 선이 없습니다.' if lines.empty?

        nodes = []
        node_index = lambda do |pt|
          i = nodes.index { |n| len(sub(n[:pt], pt)) < NODE_TOL }
          return i if i

          nodes << { pt: pt.map(&:to_f) }
          nodes.size - 1
        end
        pairs = lines.map { |a, b| [node_index.call(a), node_index.call(b)] }
        pairs.each { |i, j| raise '길이가 0인 선입니다.' if i == j }

        ref_dirs = refs.map { |p, q| { p: p.map(&:to_f), d: norm(sub(q, p)) } }
        nodes.each do |n|
          best = ref_dirs.map { |r| [dist_to_line(n[:pt], r[:p], r[:d]), r] }.min_by(&:first)
          n[:axis] = best && best[0] < REF_TOL ? best[1][:d] : nil
        end

        # 브레이싱별 평면 법선
        normals = pairs.each_with_index.map do |(i, j), k|
          u = norm(sub(nodes[j][:pt], nodes[i][:pt]))
          cands = [nodes[i][:axis], nodes[j][:axis]].compact.map { |ax| cross(u, ax) }
          if cands.none? { |c| len(c) > 0.1 }
            pairs.each_with_index do |(i2, j2), k2|
              next if k2 == k || ([i2, j2] & [i, j]).empty?

              cands << cross(u, norm(sub(nodes[j2][:pt], nodes[i2][:pt])))
            end
          end
          cands << cross([u[0], u[1], 0.0], Z) << cross(u, X)
          c = cands.find { |v| len(v) > 0.1 }
          canonical(norm(c))
        end

        # 교차하는 브레이싱(X)은 판때기 반대쪽 면에 붙인다
        sides = []
        pairs.each_with_index do |(i, j), k|
          sides[k] = 1.0
          (0...k).each do |k2|
            i2, j2 = pairs[k2]
            if segments_cross?(nodes[i][:pt], nodes[j][:pt], nodes[i2][:pt], nodes[j2][:pt])
              sides[k] = -sides[k2]
              break
            end
          end
        end

        members = pairs.each_with_index.map { |(i, j), k| [i, j, sides[k], normals[k]] }
        plan_members(nodes, members, sec, prm)
      end

      def dist_to_line(pt, p, d)
        v = sub(pt, p)
        len(sub(v, scale(d, dot(v, d))))
      end

      # 두 선분이 서로의 내부에서 교차하는지
      def segments_cross?(a1, b1, a2, b2)
        d1 = sub(b1, a1)
        d2 = sub(b2, a2)
        r = sub(a1, a2)
        aa = dot(d1, d1)
        ee = dot(d2, d2)
        bb = dot(d1, d2)
        cc = dot(d1, r)
        ff = dot(d2, r)
        den = aa * ee - bb * bb
        return false if den.abs < 1e-9 * aa * ee # 평행

        s = (bb * ff - cc * ee) / den
        t = (aa * ff - bb * cc) / den
        return false unless s > 0.02 && s < 0.98 && t > 0.02 && t < 0.98

        len(sub(add(a1, scale(d1, s)), add(a2, scale(d2, t)))) < CROSS_TOL
      end

      # nodes   : [{ pt:, axis: 기준선 방향 | nil }]
      # members : [[시작 절점, 끝 절점, 면(+1/-1), 평면 법선], ...]
      def plan_members(nodes, members, sec, prm)
        gap   = prm['gap'].to_f
        conn  = prm['conn_len'].to_f
        edge  = prm['edge'].to_f
        tg    = prm['gusset_t'].to_f
        roff  = prm['ref_offset'].to_f
        raise '거셋 플레이트 두께는 0보다 커야 합니다.' unless tg > 0
        raise '접합 길이는 0보다 커야 합니다.' unless conn > 0

        side_sign = prm['flip_side'] ? -1.0 : 1.0
        hw = sec[:a] / 2.0 # 플레이트면 다리의 절반 (작업선 = 다리 중앙)

        braces = members.map do |i, j, side, n_p|
          pa = nodes[i][:pt]
          pb = nodes[j][:pt]
          wl = len(sub(pb, pa))
          raise '선이 너무 짧습니다.' if wl < 1.0

          u = norm(sub(pb, pa))
          v = norm(cross(n_p, u))
          { i: i, j: j, u: u, v: v, n: n_p, w: scale(n_p, side * side_sign),
            side: side * side_sign, work_len: wl, x: {} }
        end

        nodes.each_with_index do |node, k|
          node[:ends] = []
          braces.each_with_index do |br, bi|
            node[:ends] << { brace: bi, end_key: :i, d: br[:u] } if br[:i] == k
            node[:ends] << { brace: bi, end_key: :j, d: scale(br[:u], -1.0) } if br[:j] == k
          end
        end

        gussets = []
        nodes.each do |node|
          next if node[:ends].empty?

          n_p = braces[node[:ends][0][:brace]][:n]
          s = support_axis(node, n_p)
          m = norm(cross(n_p, s))
          m = scale(m, -1.0) if dot(m, node[:ends][0][:d]) < 0
          off = roff
          node[:s] = s
          node[:m] = m
          node[:off] = off
          node[:n] = n_p

          # 1) 지지선(+오프셋)에서의 이격 — 형강 모서리가 지지면을 넘지 않도록
          node[:ends].each do |e|
            br = braces[e[:brace]]
            dm = dot(e[:d], m)
            raise '브레이싱 선이 기준선과 거의 평행하거나 기준선 반대쪽으로 향합니다.' if dm < 0.08

            vm = dot(br[:v], m)
            x = [-hw, hw].map { |y| (gap + off - vm * y) / dm }.max
            e[:x] = [x, 0.0].max
          end

          # 2) 같은 절점에 모이는 같은 면 형강끼리의 간섭 방지 (V 꼭짓점 등)
          node[:ends].combination(2) do |e1, e2|
            next unless braces[e1[:brace]][:side] == braces[e2[:brace]][:side]

            th = Math.acos(dot(e1[:d], e2[:d]).clamp(-1.0, 1.0))
            next if th > Math::PI - 1e-3

            need = (hw + gap / 2.0) / Math.tan(th / 2.0)
            e1[:x] = [e1[:x], need].max
            e2[:x] = [e2[:x], need].max
          end

          node[:ends].each { |e| braces[e[:brace]][:x][e[:end_key]] = e[:x] }
          gussets << gusset_for(node, braces, sec, tg, conn, edge)
        end

        { braces: braces.map { |br| brace_solid(br, nodes, sec, tg, prm) }, gussets: gussets }
      end

      # 판때기가 붙는 지지선 방향 (브레이싱 평면 안의 단위벡터)
      def support_axis(node, n_p)
        if node[:axis]
          s = project(node[:axis], n_p)
          return norm(s) if len(s) > 0.5
        end

        ends = node[:ends]
        if ends.size >= 2
          bis = ends.reduce([0.0, 0.0, 0.0]) { |acc, e| add(acc, e[:d]) }
          if len(bis) > 1e-3
            s = cross(n_p, norm(bis))
            return norm(s) if len(s) > 0.5
          end
        end

        z_in = project(Z, n_p)
        return norm(z_in) if len(z_in) > 0.5

        d = ends[0][:d]
        cands = [X, Y].map { |c| project(c, n_p) }.select { |c| len(c) > 0.5 }.map { |c| norm(c) }
        cands.min_by { |c| dot(c, d).abs } || norm(cross(n_p, d))
      end

      def brace_solid(br, nodes, sec, tg, prm)
        xi = br[:x][:i] || 0.0
        xj = br[:x][:j] || 0.0
        length = br[:work_len] - xi - xj
        raise "브레이싱 길이가 너무 짧습니다. (#{length.round}mm)" if length < 100.0

        start = offset(nodes[br[:i]][:pt], [br[:u], xi])
        a = sec[:a]
        b = sec[:b]
        t = sec[:t]
        z0 = tg / 2.0
        dir = prm['flip_leg'] ? -1.0 : 1.0
        heel = -dir * a / 2.0

        # (y: 평면 안, z: 평면 밖) ㄱ형강 단면 6점
        prof2 = [
          [heel,           z0],
          [heel + dir * a, z0],
          [heel + dir * a, z0 + t],
          [heel + dir * t, z0 + t],
          [heel + dir * t, z0 + b],
          [heel,           z0 + b]
        ]
        profile = prof2.map { |y, z| offset(start, [br[:v], y], [br[:w], z]) }

        {
          section: sec[:name],
          unit_weight: sec[:unit_weight],
          length_mm: length,
          weight_kg: sec[:unit_weight] * length / 1000.0,
          start: start,
          end: offset(start, [br[:u], length]),
          dir: br[:u],
          profile: profile
        }
      end

      def gusset_for(node, braces, sec, tg, conn, edge)
        s = node[:s]
        m = node[:m]
        off = node[:off]
        n_p = node[:n]
        hw = sec[:a] / 2.0
        pts2 = []
        node[:ends].each do |e|
          br = braces[e[:brace]]
          [e[:x], e[:x] + conn].each do |x|
            [-hw - edge, hw + edge].each do |y|
              q = add(scale(e[:d], x), scale(br[:v], y))
              qs = dot(q, s)
              qm = [dot(q, m), off].max # 지지면 안쪽으로 파고들지 않게
              pts2 << [qs, qm]
              pts2 << [qs, off] # 지지면 위로 내린 점 → 플레이트가 지지면에 붙는다
            end
          end
        end
        hull = convex_hull(pts2)
        area = polygon_area(hull)
        base = offset(node[:pt], [n_p, -tg / 2.0])
        pts3 = hull.map { |ps, pm| offset(base, [s, ps], [m, pm]) }

        {
          thickness: tg,
          area_mm2: area,
          weight_kg: area * tg * STEEL_DENSITY,
          normal: n_p,
          points: pts3,
          outline2d: hull,
          node: node[:pt]
        }
      end
    end

    # =========================================================
    # 설정 저장 / 불러오기
    # =========================================================
    def settings
      @settings ||= begin
        raw = Sketchup.read_default(PREF_KEY, 'settings', nil)
        saved = raw ? JSON.parse(raw) : {}
        DEFAULT_SETTINGS.merge(saved.select { |k, _| DEFAULT_SETTINGS.key?(k) })
      rescue StandardError
        DEFAULT_SETTINGS.dup
      end
    end

    def save_settings(new_values)
      merged = settings.merge(new_values.select { |k, _| DEFAULT_SETTINGS.key?(k) })
      %w[custom_a custom_b custom_t gusset_t conn_len edge gap ref_offset loss_angle loss_plate].each do |k|
        merged[k] = merged[k].to_f
      end
      %w[flip_leg flip_side].each { |k| merged[k] = merged[k] == true || merged[k].to_s == 'true' }
      @settings = merged
      Sketchup.write_default(PREF_KEY, 'settings', JSON.generate(merged))
      merged
    end

    # =========================================================
    # SketchUp 형상 생성
    # =========================================================
    def to_in(v)
      v.to_f / MM_PER_INCH
    end

    def pt_in(p)
      Geom::Point3d.new(to_in(p[0]), to_in(p[1]), to_in(p[2]))
    end

    def bracing_material(model)
      mat = model.materials[MATERIAL_NAME]
      unless mat
        mat = model.materials.add(MATERIAL_NAME)
        mat.color = Sketchup::Color.new(*MATERIAL_RGB)
      end
      mat
    end

    def bracing_layer(model)
      model.layers[LAYER_NAME] || model.layers.add(LAYER_NAME)
    end

    # 바닥면을 만들어 dir 방향으로 distance 만큼 밀어올린 솔리드 그룹
    def extrude_group(parent_entities, points_mm, dir, distance_mm)
      group = parent_entities.add_group
      face = group.entities.add_face(points_mm.map { |p| pt_in(p) })
      raise '면을 만들 수 없습니다. (점이 너무 가깝거나 한 평면에 있지 않음)' unless face

      dvec = Geom::Vector3d.new(*dir)
      face.reverse! if face.normal.dot(dvec) < 0
      face.pushpull(to_in(distance_mm))
      group
    end

    # 브레이싱 선·기준선으로 한 세트(그룹)를 만든다.
    # old_group 이 있으면 지우고 다시 만든다 (같은 세트에 선을 추가할 때).
    # 성공하면 새 그룹, 실패하면 예외.
    def build_set(lines, refs, old_group = nil)
      model = Sketchup.active_model
      prm = settings
      sec = section_info(prm)
      result = Core.plan_lines(lines, refs, sec, prm)

      model.start_operation('PLANTEC 브레이싱 생성', true)
      begin
        old_group.erase! if old_group&.valid?
        mat = bracing_material(model)
        layer = bracing_layer(model)

        # 선 좌표는 항상 모델(전역) 좌표이므로 최상위 엔티티에 만든다.
        set_group = model.entities.add_group
        set_group.name = "BRACING #{sec[:name]} x#{result[:braces].size}"
        set_group.layer = layer
        set_group.set_attribute(DICT, 'kind', 'set')

        result[:braces].each_with_index do |br, idx|
          g = extrude_group(set_group.entities, br[:profile], br[:dir], br[:length_mm])
          g.name = format('BR%d %s L=%d', idx + 1, br[:section], br[:length_mm].round)
          g.material = mat
          g.layer = layer
          g.set_attribute(DICT, 'kind', 'brace')
          g.set_attribute(DICT, 'section', br[:section])
          g.set_attribute(DICT, 'unit_weight', br[:unit_weight])
          g.set_attribute(DICT, 'length_mm', br[:length_mm].round(1))
          g.set_attribute(DICT, 'weight_kg', br[:weight_kg].round(3))
        end

        result[:gussets].each_with_index do |gs, idx|
          g = extrude_group(set_group.entities, gs[:points], gs[:normal], gs[:thickness])
          g.name = format('GP%d PL-%gt', idx + 1, gs[:thickness])
          g.material = mat
          g.layer = layer
          g.set_attribute(DICT, 'kind', 'gusset')
          g.set_attribute(DICT, 'thickness_mm', gs[:thickness])
          g.set_attribute(DICT, 'area_mm2', gs[:area_mm2].round(1))
          g.set_attribute(DICT, 'weight_kg', gs[:weight_kg].round(3))
        end

        model.commit_operation
        total = result[:braces].sum { |b| b[:weight_kg] } + result[:gussets].sum { |g| g[:weight_kg] }
        Sketchup.status_text = format('브레이싱: 형강 %d본, 플레이트 %d매, %.1f kg',
                                      result[:braces].size, result[:gussets].size, total)
        set_group
      rescue StandardError
        model.abort_operation
        raise
      end
    end

    # =========================================================
    # 선 선택 도구
    #   1단계: 판때기 기준선 2개 클릭 (예: 양쪽 기둥 선)
    #   2단계: 브레이싱이 될 선을 클릭 → 바로 생성
    #          같은 기준선으로 계속 클릭하면 한 세트로 합쳐서 다시 만든다
    #          (V 꼭짓점 판때기 1장, X 교차재는 판때기 양면에 엇갈림)
    #   Esc : 기준선부터 다시 / Enter : 기준선 1개만으로 다음 단계
    # =========================================================
    class LineTool
      REF_COLOR   = [30, 110, 230].freeze
      BRACE_COLOR = [220, 40, 40].freeze
      HOVER_COLOR = [255, 150, 0].freeze

      def activate
        reset
      end

      def deactivate(view)
        view.invalidate
      end

      def resume(view)
        update_status
        view.invalidate
      end

      def onCancel(_reason, view)
        reset
        view.invalidate
      end

      def onReturn(view)
        return unless @stage == :ref && !@refs.empty?

        @stage = :brace
        update_status
        view.invalidate
      end

      def onMouseMove(_flags, x, y, view)
        @hover = pick_line(view, x, y)
        view.tooltip = @hover ? (@stage == :ref ? '판때기 기준선' : '브레이싱 선') : ''
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        line = pick_line(view, x, y)
        return unless line

        if @stage == :ref
          return if contains?(@refs, line)

          @refs << line
          @stage = :brace if @refs.size >= 2
        else
          return if contains?(@refs, line) || contains?(@lines, line)

          add_brace(line)
        end
        update_status
        view.invalidate
      end

      def draw(view)
        view.line_width = 5
        @refs.each { |a, b| draw_line(view, a, b, REF_COLOR) }
        @lines.each { |a, b| draw_line(view, a, b, BRACE_COLOR) }
        if @hover
          view.line_width = 3
          draw_line(view, @hover[0], @hover[1], HOVER_COLOR)
        end
      end

      def getExtents
        bb = Geom::BoundingBox.new
        (@refs + @lines + [@hover].compact).each { |a, b| bb.add(a, b) }
        bb
      end

      private

      def reset
        @stage = :ref
        @refs = []
        @lines = []
        @group = nil
        @hover = nil
        update_status
      end

      def add_brace(line)
        @group = nil unless @group&.valid? # 실행 취소 등으로 지워졌으면 새 세트로
        @lines = [] unless @group
        candidate = @lines + [line]
        mm = ->(ln) { ln.map { |p| [p.x.to_f, p.y.to_f, p.z.to_f].map { |v| v * MM_PER_INCH } } }
        @group = PiperackBracing.build_set(candidate.map(&mm), @refs.map(&mm), @group)
        @lines = candidate
      rescue StandardError => e
        UI.messagebox("브레이싱을 만들 수 없습니다.\n\n#{e.message}")
      end

      # 커서 아래의 선(Edge)을 전역 좌표 [시작점, 끝점]으로
      def pick_line(view, x, y)
        ph = view.pick_helper
        ph.do_pick(x, y)
        ph.count.times do |i|
          leaf = ph.leaf_at(i)
          next unless leaf.is_a?(Sketchup::Edge)

          tr = ph.transformation_at(i)
          return [leaf.start.position.transform(tr), leaf.end.position.transform(tr)]
        end
        edge = ph.picked_edge
        edge ? [edge.start.position, edge.end.position] : nil
      end

      def contains?(list, line)
        list.any? do |a, b|
          (a == line[0] && b == line[1]) || (a == line[1] && b == line[0])
        end
      end

      def draw_line(view, a, b, rgb)
        view.drawing_color = Sketchup::Color.new(*rgb)
        view.draw(GL_LINES, [a, b])
      end

      def update_status
        Sketchup.status_text =
          if @stage == :ref
            "1단계: 판때기 기준선 클릭 (#{@refs.size}/2)   Enter: 1개로 진행   Esc: 다시 시작"
          else
            "2단계: 브레이싱이 될 선 클릭 (#{@lines.size}개 생성됨)   Esc: 기준선부터 다시"
          end
      end
    end

    def start_tool
      Sketchup.active_model.select_tool(LineTool.new)
    end

    # =========================================================
    # 물량 산출
    # =========================================================
    def collect_members(entities, out)
      entities.each do |e|
        next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)

        kind = e.get_attribute(DICT, 'kind')
        if %w[brace gusset].include?(kind)
          out << e
        else
          collect_members(e.definition.entities, out)
        end
      end
      out
    end

    def quantity_data(scope)
      model = Sketchup.active_model
      source = scope == 'selection' ? model.selection.to_a : model.entities.to_a
      members = collect_members(source, [])

      angles = Hash.new { |h, k| h[k] = { section: k, count: 0, length_mm: 0.0, unit_weight: 0.0, weight_kg: 0.0 } }
      plates = Hash.new { |h, k| h[k] = { thickness: k, count: 0, area_mm2: 0.0, weight_kg: 0.0 } }
      detail = []

      members.each do |e|
        if e.get_attribute(DICT, 'kind') == 'brace'
          sec = e.get_attribute(DICT, 'section').to_s
          len = e.get_attribute(DICT, 'length_mm').to_f
          uw = e.get_attribute(DICT, 'unit_weight').to_f
          wt = uw * len / 1000.0
          row = angles[sec]
          row[:count] += 1
          row[:length_mm] += len
          row[:unit_weight] = uw
          row[:weight_kg] += wt
          detail << { type: 'ㄱ형강', spec: sec, size: format('L=%d', len.round), weight_kg: wt.round(2), name: e.name }
        else
          t = e.get_attribute(DICT, 'thickness_mm').to_f
          area = e.get_attribute(DICT, 'area_mm2').to_f
          wt = area * t * STEEL_DENSITY
          row = plates[t]
          row[:count] += 1
          row[:area_mm2] += area
          row[:weight_kg] += wt
          detail << { type: '거셋 플레이트', spec: format('PL-%gt', t), size: format('%.3f m²', area / 1e6),
                      weight_kg: wt.round(2), name: e.name }
        end
      end

      {
        scope: scope,
        angles: angles.values.sort_by { |r| r[:section] },
        plates: plates.values.sort_by { |r| r[:thickness] },
        detail: detail,
        loss_angle: settings['loss_angle'],
        loss_plate: settings['loss_plate']
      }
    end

    def export_csv(scope, loss_angle, loss_plate)
      data = quantity_data(scope)
      path = UI.savepanel('물량 산출 CSV 저장', '', 'PLANTEC_브레이싱_물량.csv')
      return unless path

      path += '.csv' unless path.downcase.end_with?('.csv')
      la = loss_angle.to_f
      lp = loss_plate.to_f
      rows = []
      rows << ['[ㄱ형강]', '', '', '', '', '', '']
      rows << ['규격', '수량(EA)', '총길이(m)', '단위중량(kg/m)', '순중량(kg)', "할증(#{la}%)", '할증포함(kg)']
      sa = 0.0
      data[:angles].each do |r|
        g = r[:weight_kg] * (1 + la / 100.0)
        sa += g
        rows << [r[:section], r[:count], (r[:length_mm] / 1000.0).round(3), r[:unit_weight],
                 r[:weight_kg].round(2), (g - r[:weight_kg]).round(2), g.round(2)]
      end
      rows << []
      rows << ['[거셋 플레이트]', '', '', '', '', '', '']
      rows << ['규격', '수량(EA)', '면적(m2)', '비중(t/m3)', '순중량(kg)', "할증(#{lp}%)", '할증포함(kg)']
      sp = 0.0
      data[:plates].each do |r|
        g = r[:weight_kg] * (1 + lp / 100.0)
        sp += g
        rows << [format('PL-%gt', r[:thickness]), r[:count], (r[:area_mm2] / 1e6).round(4), 7.85,
                 r[:weight_kg].round(2), (g - r[:weight_kg]).round(2), g.round(2)]
      end
      rows << []
      rows << ['합계(할증포함, kg)', '', '', '', '', '', (sa + sp).round(2)]
      rows << ['합계(할증포함, ton)', '', '', '', '', '', ((sa + sp) / 1000.0).round(3)]
      rows << []
      rows << ['[부재 목록]']
      rows << %w[구분 규격 치수 중량(kg) 이름]
      data[:detail].each { |d| rows << [d[:type], d[:spec], d[:size], d[:weight_kg], d[:name]] }

      csv = rows.map { |r| r.map { |c| csv_cell(c) }.join(',') }.join("\r\n")
      File.write(path, "﻿#{csv}\r\n", mode: 'w:UTF-8')
      UI.messagebox("저장했습니다.\n#{path}")
    rescue StandardError => e
      UI.messagebox("CSV 저장 중 오류가 발생했습니다.\n\n#{e.message}")
    end

    def csv_cell(value)
      s = value.to_s
      s =~ /[",\r\n]/ ? "\"#{s.gsub('"', '""')}\"" : s
    end

    # =========================================================
    # 대화상자 (HtmlDialog)
    # =========================================================
    STYLE = <<~CSS.freeze
      :root { --red:#d63b3b; --blue:#1e5799; --sky:#4dabf7; --bg:#f4f6f9; --text:#1b2733; --muted:#66788f; --line:#dbe3ec; }
      * { box-sizing: border-box; }
      body { margin:0; font-family:'Malgun Gothic','Apple SD Gothic Neo',Arial,sans-serif; background:var(--bg); color:var(--text); font-size:13px; }
      .header { display:flex; align-items:center; gap:10px; padding:14px 18px; background:linear-gradient(120deg,#8f1d1d,var(--red)); color:#fff; }
      .header h1 { margin:0; font-size:16px; }
      .body { padding:14px 18px 18px; }
      fieldset { border:1px solid var(--line); border-radius:10px; background:#fff; margin:0 0 12px; padding:10px 12px 12px; }
      legend { font-weight:700; color:var(--blue); padding:0 4px; }
      .row { display:flex; gap:8px; align-items:center; margin-top:8px; }
      .row label { flex:0 0 132px; color:#33475b; }
      .row input[type=number], .row select { flex:1; padding:6px 8px; border:1px solid #c8d6e5; border-radius:6px; font-size:13px; min-width:0; }
      .row small { color:var(--muted); }
      .chk { display:flex; gap:6px; align-items:center; margin-top:8px; color:#33475b; }
      .hint { color:var(--muted); font-size:11px; margin-top:6px; line-height:1.5; }
      .modes { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
      .mode-btn { background:#fff; border:2px solid var(--line); border-left:5px solid var(--red); border-radius:10px; padding:10px 8px; cursor:pointer; text-align:center; }
      .mode-btn:hover { border-color:var(--red); }
      .mode-btn b { display:block; color:#8f1d1d; font-size:13px; margin-top:4px; }
      .mode-btn span { display:block; color:var(--muted); font-size:11px; margin-top:2px; }
      .actions { display:flex; gap:8px; justify-content:flex-end; margin-top:10px; }
      button.primary, button.secondary { padding:8px 16px; border-radius:8px; font-weight:700; cursor:pointer; font-size:13px; }
      button.primary { background:var(--blue); color:#fff; border:none; }
      button.secondary { background:#fff; color:var(--blue); border:1px solid var(--blue); }
      table { width:100%; border-collapse:collapse; background:#fff; margin-bottom:12px; }
      th, td { border:1px solid var(--line); padding:5px 6px; text-align:right; font-size:12px; }
      th { background:#eef3f8; color:#33475b; text-align:center; }
      td:first-child { text-align:left; }
      tr.sum td { font-weight:700; background:#fff6f6; }
      h3 { margin:12px 0 6px; font-size:13px; color:var(--blue); }
      .total { font-size:15px; font-weight:700; color:#8f1d1d; text-align:right; margin:6px 0 10px; }
      .loss { display:flex; gap:12px; align-items:center; margin-bottom:8px; }
      .loss input { width:64px; padding:4px 6px; border:1px solid #c8d6e5; border-radius:6px; }
    CSS

    def dialog
      return @dialog if @dialog&.visible?

      @dialog = UI::HtmlDialog.new(
        dialog_title: PLUGIN_NAME,
        preferences_key: PREF_KEY,
        scrollable: true,
        resizable: true,
        width: 470,
        height: 720,
        style: UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.add_action_callback('start_tool') do |_ctx, payload|
        begin
          data = JSON.parse(payload)
          save_settings(data['settings'] || {})
          section_info(settings) # 사용자 정의 치수 검증
          start_tool
        rescue StandardError => e
          UI.messagebox("설정값을 확인하세요.\n\n#{e.message}")
        end
      end
      @dialog.add_action_callback('save_settings') do |_ctx, payload|
        save_settings(JSON.parse(payload))
      end
      @dialog.add_action_callback('show_quantity') do |_ctx, scope|
        show_quantity_panel(scope.to_s.empty? ? 'model' : scope)
      end
      @dialog.add_action_callback('show_main') { |_ctx, _p| show_main_panel }
      @dialog.add_action_callback('export_csv') do |_ctx, payload|
        data = JSON.parse(payload)
        save_settings('loss_angle' => data['loss_angle'], 'loss_plate' => data['loss_plate'])
        export_csv(data['scope'], data['loss_angle'], data['loss_plate'])
      end
      @dialog.add_action_callback('select_bracing') do |_ctx, scope|
        model = Sketchup.active_model
        source = scope == 'selection' ? model.selection.to_a : model.entities.to_a
        members = collect_members(source, [])
        model.selection.clear
        model.selection.add(members) unless members.empty?
      end
      @dialog.set_on_closed { @dialog = nil }
      @dialog
    end

    def show_main_panel
      dlg = dialog
      dlg.set_html(main_html)
      dlg.show unless dlg.visible?
    end

    def show_quantity_panel(scope)
      dlg = dialog
      dlg.set_html(quantity_html(quantity_data(scope)))
      dlg.show unless dlg.visible?
    end

    def h(text)
      text.to_s.gsub('&', '&amp;').gsub('<', '&lt;').gsub('>', '&gt;').gsub('"', '&quot;')
    end

    def json_for_script(obj)
      JSON.generate(obj).gsub('</', '<\/')
    end

    def mode_svg(mode)
      lines =
        case mode
        when 'single' then '<line x1="12" y1="10" x2="52" y2="50"/>'
        when 'x' then '<line x1="12" y1="10" x2="52" y2="50"/><line x1="12" y1="50" x2="52" y2="10"/>'
        else '<line x1="12" y1="10" x2="32" y2="34"/><line x1="52" y1="10" x2="32" y2="34"/>' \
             '<line x1="10" y1="35" x2="54" y2="35" stroke="#888" stroke-width="4"/>'
        end
      <<~SVG
        <svg width="56" height="48" viewBox="0 0 64 60" xmlns="http://www.w3.org/2000/svg">
          <rect x="4" y="2" width="6" height="56" fill="#999"/><rect x="54" y="2" width="6" height="56" fill="#999"/>
          <g stroke="#e05050" stroke-width="5" stroke-linecap="round">#{lines}</g>
        </svg>
      SVG
    end

    def main_html
      s = settings
      options = ANGLE_SECTIONS.map do |r|
        sel = r[0] == s['section'] ? ' selected' : ''
        "<option value=\"#{h(r[0])}\"#{sel}>#{h(r[0])}  (#{r[4]} kg/m)</option>"
      end
      custom_sel = s['section'] == CUSTOM_SECTION ? ' selected' : ''
      options << "<option value=\"#{CUSTOM_SECTION}\"#{custom_sel}>#{CUSTOM_SECTION}</option>"

      <<~HTML
        <!doctype html>
        <html lang="ko"><head><meta charset="UTF-8"><style>#{STYLE}</style></head>
        <body>
          <div class="header">#{mode_svg('x')}<h1>PLANTEC 파이프랙 브레이싱</h1></div>
          <div class="body">
            <fieldset>
              <legend>ㄱ형강 (L-Angle)</legend>
              <div class="row"><label>규격</label><select id="section" onchange="toggleCustom()">#{options.join}</select></div>
              <div id="custom" style="display:none">
                <div class="row"><label>A (플레이트면 다리)</label><input type="number" id="custom_a" value="#{s['custom_a']}"><small>mm</small></div>
                <div class="row"><label>B (돌출 다리)</label><input type="number" id="custom_b" value="#{s['custom_b']}"><small>mm</small></div>
                <div class="row"><label>t (두께)</label><input type="number" id="custom_t" value="#{s['custom_t']}"><small>mm</small></div>
              </div>
              <label class="chk"><input type="checkbox" id="flip_leg" #{'checked' if s['flip_leg']}> 돌출 다리 위치 반전</label>
              <label class="chk"><input type="checkbox" id="flip_side" #{'checked' if s['flip_side']}> 형강을 플레이트 반대쪽 면에 부착</label>
            </fieldset>

            <fieldset>
              <legend>거셋 플레이트 / 접합</legend>
              <div class="row"><label>플레이트 두께</label><input type="number" id="gusset_t" value="#{s['gusset_t']}" step="1"><small>mm</small></div>
              <div class="row"><label>접합(겹침) 길이</label><input type="number" id="conn_len" value="#{s['conn_len']}" step="10"><small>mm</small></div>
              <div class="row"><label>플레이트 여유폭</label><input type="number" id="edge" value="#{s['edge']}" step="5"><small>mm</small></div>
              <div class="row"><label>지지면 이격거리</label><input type="number" id="gap" value="#{s['gap']}" step="5"><small>mm</small></div>
              <div class="row"><label>기준선 → 판때기 거리</label><input type="number" id="ref_offset" value="#{s['ref_offset']}" step="10"><small>mm</small></div>
              <div class="hint">판때기는 기준선에 붙고, 브레이싱 각도에 맞춰 모양·각도가 자동으로 바뀝니다.<br>
                기준선을 기둥 <b>면</b>에 그렸으면 0, 기둥 <b>중심선</b>에 그렸으면 H빔 춤의 절반(예: H-300 → 150)을 넣으세요.</div>
            </fieldset>

            <fieldset>
              <legend>브레이싱 생성</legend>
              <div class="modes" style="grid-template-columns:1fr">
                <div class="mode-btn" onclick="go()">#{mode_svg('x')}<b>선 선택해서 브레이싱 만들기</b><span>기준선 2개 → 브레이싱 선 클릭</span></div>
              </div>
              <div class="hint">
                <b>먼저 선을 그려 두세요</b> — 사각형(기둥·거더 위치)과 대각선(브레이싱 위치).<br>
                ① <b style="color:#1e6ee6">판때기 기준선</b> 2개 클릭 (예: 양쪽 기둥 선) → 파란색 표시<br>
                ② <b style="color:#dc2828">브레이싱이 될 선</b> 클릭 → 바로 생성. 계속 클릭하면 한 세트로 합쳐집니다.<br>
                &nbsp;&nbsp;· X : 대각선 2개 클릭 (교차재는 판때기 양면에 엇갈려 붙음)<br>
                &nbsp;&nbsp;· V / 역V : 두 사선 클릭 (꼭짓점 판때기 1장, 이등분선에 직각)<br>
                · Esc : 기준선부터 다시 &nbsp;/&nbsp; Enter : 기준선 1개만으로 진행
              </div>
            </fieldset>

            <div class="actions">
              <button class="secondary" onclick="saveOnly(); sketchup.show_quantity('selection')">선택 항목 물량</button>
              <button class="primary" onclick="saveOnly(); sketchup.show_quantity('model')">전체 물량 산출</button>
            </div>
          </div>
          <script>
            function val(id){ return document.getElementById(id).value; }
            function collect(){
              return {
                section: val('section'), custom_a: val('custom_a'), custom_b: val('custom_b'), custom_t: val('custom_t'),
                gusset_t: val('gusset_t'), conn_len: val('conn_len'), edge: val('edge'), gap: val('gap'),
                ref_offset: val('ref_offset'),
                flip_leg: document.getElementById('flip_leg').checked,
                flip_side: document.getElementById('flip_side').checked
              };
            }
            function toggleCustom(){
              document.getElementById('custom').style.display = val('section') === '#{CUSTOM_SECTION}' ? 'block' : 'none';
            }
            function saveOnly(){ sketchup.save_settings(JSON.stringify(collect())); }
            function go(){ sketchup.start_tool(JSON.stringify({ settings: collect() })); }
            toggleCustom();
          </script>
        </body></html>
      HTML
    end

    def quantity_html(data)
      scope_label = data[:scope] == 'selection' ? '선택 항목' : '모델 전체'
      <<~HTML
        <!doctype html>
        <html lang="ko"><head><meta charset="UTF-8"><style>#{STYLE}</style></head>
        <body>
          <div class="header">#{mode_svg('x')}<h1>브레이싱 물량 산출 (#{scope_label})</h1></div>
          <div class="body">
            <div class="loss">
              <span>할증률</span>
              <label>형강 <input type="number" id="la" value="#{data[:loss_angle]}" step="1" oninput="render()"> %</label>
              <label>강판 <input type="number" id="lp" value="#{data[:loss_plate]}" step="1" oninput="render()"> %</label>
            </div>
            <div id="out"></div>
            <div class="hint">중량 = ㄱ형강 단위중량(KS/JIS) × 길이, 플레이트 = 면적 × 두께 × 7.85 t/m³</div>
            <div class="actions">
              <button class="secondary" onclick="sketchup.show_main()">← 돌아가기</button>
              <button class="secondary" onclick="sketchup.select_bracing(DATA.scope)">모델에서 선택</button>
              <button class="secondary" onclick="sketchup.show_quantity(DATA.scope)">새로고침</button>
              <button class="primary" onclick="exportCsv()">CSV 저장</button>
            </div>
          </div>
          <script>
            const DATA = #{json_for_script(data)};
            const f = (n, d) => Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
            function render(){
              const la = parseFloat(document.getElementById('la').value) || 0;
              const lp = parseFloat(document.getElementById('lp').value) || 0;
              let h = '';
              let sa = 0, sp = 0, na = 0, np = 0;
              h += '<h3>ㄱ형강</h3><table><tr><th>규격</th><th>수량</th><th>총길이(m)</th><th>kg/m</th><th>순중량(kg)</th><th>할증포함(kg)</th></tr>';
              if (!DATA.angles.length) h += '<tr><td colspan="6" style="text-align:center">없음</td></tr>';
              DATA.angles.forEach(r => {
                const g = r.weight_kg * (1 + la / 100); sa += g; na += r.weight_kg;
                h += `<tr><td>${r.section}</td><td>${r.count}</td><td>${f(r.length_mm / 1000, 3)}</td><td>${f(r.unit_weight, 2)}</td><td>${f(r.weight_kg, 1)}</td><td>${f(g, 1)}</td></tr>`;
              });
              h += `<tr class="sum"><td>소계</td><td></td><td></td><td></td><td>${f(na, 1)}</td><td>${f(sa, 1)}</td></tr></table>`;
              h += '<h3>거셋 플레이트</h3><table><tr><th>규격</th><th>수량</th><th>면적(m²)</th><th>순중량(kg)</th><th>할증포함(kg)</th></tr>';
              if (!DATA.plates.length) h += '<tr><td colspan="5" style="text-align:center">없음</td></tr>';
              DATA.plates.forEach(r => {
                const g = r.weight_kg * (1 + lp / 100); sp += g; np += r.weight_kg;
                h += `<tr><td>PL-${r.thickness}t</td><td>${r.count}</td><td>${f(r.area_mm2 / 1e6, 3)}</td><td>${f(r.weight_kg, 1)}</td><td>${f(g, 1)}</td></tr>`;
              });
              h += `<tr class="sum"><td>소계</td><td></td><td></td><td>${f(np, 1)}</td><td>${f(sp, 1)}</td></tr></table>`;
              h += `<div class="total">총 중량 ${f(sa + sp, 1)} kg (${f((sa + sp) / 1000, 3)} ton) &nbsp;/ 순중량 ${f(na + np, 1)} kg</div>`;
              document.getElementById('out').innerHTML = h;
            }
            function exportCsv(){
              sketchup.export_csv(JSON.stringify({ scope: DATA.scope,
                loss_angle: document.getElementById('la').value, loss_plate: document.getElementById('lp').value }));
            }
            render();
          </script>
        </body></html>
      HTML
    end

    # =========================================================
    # 아이콘
    # =========================================================
    ICON_PNG_BASE64 =
      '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'


    def icon_path
      @icon_path ||= begin
        dir = File.join(Sketchup.temp_dir, PREF_KEY)
        Dir.mkdir(dir) unless Dir.exist?(dir)
        path = File.join(dir, 'bracing_icon.png')
        File.binwrite(path, Base64.decode64(ICON_PNG_BASE64))
        path
      end
    end

    # =========================================================
    # 메뉴 및 도구모음 등록
    # =========================================================
    if defined?(UI::Toolbar) && !file_loaded?(__FILE__)
      cmd = UI::Command.new(PLUGIN_NAME) { show_main_panel }
      cmd.tooltip = PLUGIN_NAME
      cmd.status_bar_text = '파이프랙 브레이싱(ㄱ형강 + 거셋 플레이트) 생성 / 물량 산출'
      cmd.small_icon = icon_path
      cmd.large_icon = icon_path

      toolbar = UI::Toolbar.new(PLUGIN_NAME)
      toolbar.add_item(cmd)
      toolbar.restore

      submenu = UI.menu('Extensions').add_submenu(PLUGIN_NAME)
      submenu.add_item(cmd)
      submenu.add_separator
      submenu.add_item('선 선택해서 브레이싱 만들기') { start_tool }
      submenu.add_separator
      submenu.add_item('물량 산출') { show_quantity_panel('model') }

      file_loaded(__FILE__)
    end
  end
end
