# frozen_string_literal: true

# 1단계 예제 모델: 검사 항목이 모두 나오도록 중심선과 사양 속성을 자동으로 만든다.
# 사용법: 빈 모델(템플릿 mm 권장)에서  load '.../sketchup_scripts/phase1_example_model.rb'
# Undo 한 번으로 모두 지워진다.
require 'sketchup.rb'

module HyeRyeonTools
  module PipeRoute
    module Phase1Example
      DICT = 'PipeRoute'
      BASE = [0.0, 0.0, 0.0].freeze # 큰 좌표 시험: 예) [1_000_000.0, 2_000_000.0, 0.0]

      module_function

      def pt(x, y, z)
        Geom::Point3d.new((BASE[0] + x).mm, (BASE[1] + y).mm, (BASE[2] + z).mm)
      end

      def line(ents, pts, attrs)
        pts.each_cons(2).map do |a, b|
          e = ents.add_line(pt(*a), pt(*b))
          attrs.each { |k, v| e.set_attribute(DICT, k, v) } if e && attrs
          e
        end
      end

      def cw(line_no, size)
        { 'line_no' => line_no, 'size' => size, 'spec' => 'A1', 'fluid' => 'CW' }
      end

      def build
        model = Sketchup.active_model
        model.start_operation('PipeRoute: 1단계 예제 모델', true)
        ents = model.active_entities

        # (1) 메인 라인 4"-CW-101-A1: 끊어 그린 직관, 90°/45°/수직 꺾임, 사이즈 변화(100→80)
        a = cw('4"-CW-101-A1', 100)
        first = line(ents, [[0, 0, 3000], [3000, 0, 3000], [6000, 0, 3000], [6000, 4000, 3000],
                            [10_000, 8000, 3000], [10_000, 8000, 6000], [16_000, 8000, 6000]], a).first
        line(ents, [[16_000, 8000, 6000], [20_000, 8000, 6000]], cw('4"-CW-101-A1', 80))

        # (2) 분기 라인 2"-CW-102-A1: 메인의 (3000,0) 점에서 이경 티로 분기 후 아래로 꺾임
        line(ents, [[3000, 0, 3000], [3000, -3000, 3000], [3000, -3000, 500]], cw('2"-CW-102-A1', 50))

        # (3) 라인 3"-CW-103-A1: 30° 꺾임(잘라 쓴 엘보), 2° 미세 꺾임, 짧은 직관, 끝점 5 mm 근접 미연결
        c = cw('3"-CW-103-A1', 80)
        p30 = [4000 + (4000 * Math.cos(Math::PI / 6)), 20_000 + (4000 * Math.sin(Math::PI / 6)), 3000]
        a2 = (Math::PI / 6) + (2 * Math::PI / 180)
        p2 = [p30[0] + (3000 * Math.cos(a2)), p30[1] + (3000 * Math.sin(a2)), 3000]
        line(ents, [[0, 20_000, 3000], [4000, 20_000, 3000], p30, p2], c)
        line(ents, [[0, 24_000, 3000], [3000, 24_000, 3000], [3000, 24_150, 3000], [6000, 24_150, 3000]], c) # 짧은 직관
        line(ents, [[6005, 24_150, 3000], [9000, 24_150, 3000]], c) # 5 mm 떨어진 끝점

        # (4) 라인 4"-CW-104-A1: 중간 한 토막 사양 미설정 → 생성 전에 물어봄
        d = cw('4"-CW-104-A1', 100)
        line(ents, [[0, 30_000, 3000], [3000, 30_000, 3000]], d)
        line(ents, [[3000, 30_000, 3000], [5000, 30_000, 3000]], nil)
        line(ents, [[5000, 30_000, 3000], [9000, 30_000, 3000], [9000, 33_000, 3000]], d)

        # (5) 건물 상자: 메인 라인 시작점에 모서리가 닿음 (면 경계선 → 묻지 않고 무시되어야 함)
        box = [pt(-2000, -2000, 3000), pt(0, -2000, 3000), pt(0, 0, 3000), pt(-2000, 0, 3000)]
        face = ents.add_face(box)
        face.pushpull(-3000.mm) if face

        # (6) 4갈래 점, (7) 호 조각
        e4 = cw('1"-CW-105-A1', 25)
        [[1000, 0, 0], [-1000, 0, 0], [0, 1000, 0], [0, -1000, 0]].each do |q|
          line(ents, [[0, 40_000, 3000], [q[0], 40_000 + q[1], 3000]], e4)
        end
        arc = ents.add_arc(pt(5000, 40_000, 3000), Geom::Vector3d.new(1, 0, 0), Geom::Vector3d.new(0, 0, 1), 1000.mm,
                           0, Math::PI / 2, 6)
        arc.each { |e| cw('1"-CW-106-A1', 25).each { |k, v| e.set_attribute(DICT, k, v) } }

        model.commit_operation
        model.selection.clear
        model.selection.add(first) if first
        UI.messagebox("예제 모델을 만들었습니다.\n메인 라인 첫 선을 선택해 두었습니다. " \
                      "이제 phase1_engine_check.rb 를 실행하세요.\n(다른 라인은 그 라인의 선을 하나 선택하고 실행)")
      rescue StandardError => e
        model.abort_operation
        puts "[PipeRoute] #{e.class}: #{e.message}\n#{e.backtrace.first(10).join("\n")}"
        UI.messagebox("예제 모델 생성 중 오류: #{e.message}")
      end
    end
  end
end

HyeRyeonTools::PipeRoute::Phase1Example.build
