# frozen_string_literal: true

# 2단계 확인: 회사 DB 읽기 + 프로젝트 설정(모델 저장) + 라인번호 해석 + DB 치수로 엔진 실행.
# 사용법: (선택 없이) 실행하면 DB·설정 요약만, 중심선을 선택하고 실행하면 엔진 결과까지 그린다.
#   load '.../sketchup_scripts/phase2_check.rb'
require File.join(__dir__, 'phase1_lib')
require File.join(__dir__, '..', 'src', 'piperoute', 'su', 'project_store')

module HyeRyeonTools
  module PipeRoute
    module Phase2
      Core = HyeRyeonTools::PipeRoute::Core
      P1 = HyeRyeonTools::PipeRoute::Phase1
      Store = HyeRyeonTools::PipeRoute::SU::ProjectStore
      A = HyeRyeonTools::PipeRoute::SU::Adapter

      module_function

      def run
        model = Sketchup.active_model
        t0 = Time.now
        db = Store.load_db
        report_db(db, Time.now - t0)
        unless db.ok?
          UI.messagebox("회사 DB에 오류가 #{db.errors.size}개 있습니다. Ruby 콘솔에서 목록을 확인하세요.")
          return
        end

        settings = Store.read(model)
        if settings.nil?
          if UI.messagebox("이 모델에 프로젝트 설정이 없습니다.\n회사 기본 템플릿(유체 코드표·스펙 코드표·라인번호 형식)을 불러와 모델에 저장할까요?\n" \
                           '[아니요]를 누르면 빈 설정(간편 모드)으로 진행합니다.', MB_YESNO) == IDYES
            settings = Store.template_settings
            save(model, settings, '프로젝트 설정: 회사 기본 템플릿 불러오기')
          else
            settings = Core::Project::ProjectSettings.empty
          end
        end
        puts "[프로젝트 설정] 유체 #{settings.fluids.size}개, 스펙 코드 #{settings.spec_codes.size}개, " \
             "라인번호 형식 #{settings.line_format.pattern_text} (사이즈 표기 #{settings.line_format.size_style})"
        settings.validate(db).each { |m| puts "  [주의] #{m}" }

        edges = model.selection.grep(Sketchup::Edge)
        if edges.empty?
          UI.messagebox("회사 DB와 프로젝트 설정을 읽었습니다. (Ruby 콘솔에 요약)\n중심선을 선택하고 다시 실행하면 엔진 결과를 그립니다.")
          return
        end
        run_engine(model, db, settings, edges)
      end

      def report_db(db, secs)
        puts '=' * 60
        puts format('[회사 DB] %.2f초', secs)
        db.sources.each { |sheet, path| puts format('  %-16s %4d행  %s', sheet, db.rows(sheet).size, path) }
        db.errors.each { |e| puts "  [오류] #{e}" }
        db.warnings.each { |w| puts "  [주의] #{w}" }
      end

      def save(model, settings, name)
        model.start_operation("PipeRoute: #{name}", true)
        Store.write(model, settings)
        model.commit_operation
      end

      # 코드표에 없는 유체를 그 자리에서 추가
      def ask_unknown_fluids(model, settings, codes)
        added = false
        codes.each do |code|
          res = UI.inputbox(%w[이름 색(R;G;B)], ['', '128;128;128'], "새 유체 코드 '#{code}' 추가")
          next unless res && !res[0].to_s.strip.empty?

          color = res[1].to_s.split(/[;,\s]+/).map(&:to_i)
          color = [128, 128, 128] unless color.size == 3
          settings.add_fluid(code, name: res[0], color: color)
          added = true
        end
        save(model, settings, '유체 코드 추가') if added
      end

      def run_engine(model, db, settings, selected)
        t0 = Time.now
        resolver = Core::Project::Resolver.new(settings, db)
        topo = A::Topology.new
        col = Core::Graph::Collector.new(topo, spec_check: resolver.spec_check)
        res = col.collect(selected.map { |e| topo.info(e) })
        open_points = []
        unless res.all_set?
          msg = "연결된 선 중 배관 사양이 없거나 불완전한 선이 #{res.unset.size}개 " \
                "(총 #{format('%.3f', res.unset_length / 1000.0)} m) 있습니다.\n\n" \
                "[예] 설정하기 — 해당 선을 선택해 둡니다\n[아니요] 빼고 진행\n[취소] 중단"
          case UI.messagebox(msg, MB_YESNOCANCEL)
          when IDYES
            model.selection.clear
            model.selection.add(res.unset.map { |i| topo.edge(i) })
            res.unset.each { |i| resolver.resolve(i.attrs).errors.each { |m| puts "  [미설정] 선 #{i.id}: #{m}" } }
            return
          when IDNO then open_points = res.boundary_keys.filter_map { |k| topo.vertex_position(k) }
          else return
          end
        end
        return UI.messagebox('배관 사양이 지정된 선이 없습니다.') if res.included.empty?

        unknown = resolver.unknown_fluids(res.included)
        ask_unknown_fluids(model, settings, unknown) unless unknown.empty?

        infos = resolver.enrich(res.included)
        result = Core::Engine.run(infos, dims: Core::DB::DbDims.new(db), settings: Core::EngineSettings.new,
                                  open_end_points: open_points, extra_issues: resolver.issues(infos))
        t_engine = Time.now - t0

        model.start_operation('PipeRoute: 2단계 엔진 확인', true)
        begin
          ents = model.active_entities
          P1.erase_named(ents, P1::PREVIEW_NAME)
          P1.erase_named(ents, P1::MARKER_NAME)
          grp = ents.add_group
          grp.name = P1::PREVIEW_NAME
          od_for = ->(pl, size) { (cid = pl.data[:class_id]) && db.pipe(cid, size)&.fetch(:od) }
          result.placements.each { |pl| P1.draw_placement(grp.entities, pl, od_for, model) }
          unless result.issues.empty?
            mk = ents.add_group
            mk.name = P1::MARKER_NAME
            P1.draw_issues(mk.entities, result.issues)
          end
          model.commit_operation
        rescue StandardError => e
          model.abort_operation
          puts "[PipeRoute] 오류: #{e.class}: #{e.message}\n#{e.backtrace.first(15).join("\n")}"
          return UI.messagebox("확인 중 오류가 발생했습니다: #{e.message}")
        end

        report(result, resolver, infos, t_engine)
      end

      def report(result, resolver, infos, t_engine)
        puts '-- 라인별 해석 --'
        infos.group_by { |i| i.attrs['line_no'] || "(간편) DN#{i.attrs['size']} #{i.attrs['material']}" }.each do |name, list|
          r = resolver.resolve(list.first.attrs)
          puts format('  %-22s 모드=%-7s DN%-4s 유체=%-4s 스펙=%s', name, r.mode, r.size, r.fluid, r.class_id)
        end
        P1.report(result, Struct.new(:included, :ignored).new(infos, []), t_engine, t_engine)
      end
    end
  end
end

HyeRyeonTools::PipeRoute::Phase2.run
