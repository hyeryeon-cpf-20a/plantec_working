# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # 연습·확인용 중심선을 그린다 (사양까지 넣음, 생성은 사용자가 메뉴로).
      module Example
        module_function

        def pt(x, y, z) = Geom::Point3d.new(x.mm, y.mm, z.mm)

        def line(ents, pts, attrs)
          pts.each_cons(2).map do |a, b|
            e = ents.add_line(pt(*a), pt(*b))
            next unless e

            attrs.each { |k, v| e.set_attribute(EDGE_DICT, k, v) }
            e.layer = Util.tag(Sketchup.active_model, TAG_CENTER)
            e
          end.compact
        end

        def guard(model)
          Util.at_root?(model) && Context.db_ok?
        end

        def color(model, edges)
          project = Context.project(model)
          Builder.color_edges(model, Context.db, Core::Project::Resolver.new(project, Context.db), edges)
        end

        def zoom(model)
          model.active_view.zoom_extents if model.respond_to?(:active_view)
        end

        # 기본 예제: 헤더 + 이경 티 + 꺾임 + 수직 + 사이즈 변화 + 사양 없는 선 하나 + 간편 모드 라인.
        def basic(model = Sketchup.active_model)
          return unless guard(model)

          Util.operation(model, '연습용 예제 그리기') do
            ents = model.entities
            drawn = []
            drawn += line(ents, [[0, 0, 3000], [5000, 0, 3000], [10_000, 0, 3000], [10_000, 6000, 3000]], { 'line_no' => '6"-CW-101-A1' })
            drawn += line(ents, [[5000, 0, 3000], [5000, 4000, 3000], [5000, 4000, 6000]], { 'line_no' => '4"-CW-102-A1' })
            drawn += line(ents, [[10_000, 6000, 3000], [10_000, 6000, 0]], { 'line_no' => '3"-CW-103-A1' })
            # 사양 없는 선: 생성할 때 [설정하기 / 빼고 생성 / 취소]를 묻는다
            ents.add_line(pt(0, 0, 3000), pt(-3000, 0, 3000))
            # 간편 모드 (라인번호 없이 사이즈 + 재질)
            drawn += line(ents, [[0, 12_000, 1000], [4000, 12_000, 1000], [4000, 15_000, 1000]], { 'size' => 50, 'material' => 'SPP' })
            color(model, drawn)
            drawn.size
          end or return
          zoom(model)
          UI.messagebox("예제 중심선을 그렸습니다.\n\n1) [중심선 검사]\n2) 6\" 헤더 선 하나를 선택하고 [배관 생성]\n" \
                        "   → 사양 없는 선을 묻는 창에서 [아니요: 빼고 생성]\n3) 간편 모드 선을 선택하고 [배관 생성]\n" \
                        '4) [인라인 부품 배치]로 밸브를 놓고 [물량 보기]')
        end

        # 성능 확인: 꺾임 2개짜리 라인 count개.
        def many(model = Sketchup.active_model, count = nil)
          return unless guard(model)

          if count.nil?
            r = UI.inputbox(['라인 개수'], ['300'], '성능 확인용 라인 그리기')
            return unless r

            count = r[0].to_i
          end
          return if count <= 0

          Util.operation(model, "성능 확인용 #{count}라인 그리기") do
            ents = model.entities
            drawn = []
            sizes = [2, 3, 4, 6]
            count.times do |i|
              x = (i % 20) * 2000
              y = (i / 20) * 3000
              size = sizes[i % sizes.size]
              drawn += line(ents, [[x, y, 1000], [x, y + 2000, 1000], [x + 1200, y + 2000, 1000], [x + 1200, y + 2000, 2500]],
                   { 'line_no' => "#{size}\"-CW-#{format('%03d', i + 1)}-A1" })
            end
            color(model, drawn)
            drawn.size
          end or return
          zoom(model)
          UI.messagebox("#{count}개 라인을 그렸습니다. 모두 선택(Ctrl+A)한 뒤 [배관 생성]을 누르고\n" \
                        'Ruby 콘솔의 "[PipeRoute] 생성 ○○초" 줄을 확인하세요.')
        end
      end
    end
  end
end
