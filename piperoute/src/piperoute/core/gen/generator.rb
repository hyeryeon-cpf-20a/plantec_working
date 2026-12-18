# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 생성·재생성 계획 (SketchUp API 없음). SketchUp 쪽은 이 결과대로 그룹을 지우고 다시 만든다.
      #
      #   gen = Gen::Generator.new(db: db, project: 프로젝트설정, settings: 엔진설정)
      #   plan = gen.run(edge_infos, open_end_points: [...], existing: [Gen::Existing ...])
      #   plan.lines        [LinePlan] 라인 그룹마다 이름·유체·uid·부품·기록
      #   plan.replaced     다시 만들기 위해 지울 기존 라인 그룹 (Existing)
      #   plan.edge_attrs   { edge_id => { 'run_id' =>, 'line_uid' => } }  원본 중심선에 다시 쓸 값
      #   plan.issues       확인표시
      module Gen
        # 모델에 이미 있는 라인 그룹 (SketchUp 쪽이 읽어서 넘김)
        Existing = Struct.new(:uid, :line_no, :name, :records, :lost, :ref, keyword_init: true) do
          def initialize(**kw)
            super
            self.records ||= []
            self.lost ||= []
          end
        end

        LinePlan = Struct.new(:key, :name, :fluid, :uid, :simple, :link_ids, :centerline_mm, :parts, :records, :lost,
                              :issues, keyword_init: true)

        Plan = Struct.new(:lines, :replaced, :edge_attrs, :issues, :result, :project_changed, keyword_init: true) do
          def parts = lines.flat_map(&:parts)
          def errors = issues.select { |i| i.severity == :error }
          def lost = lines.flat_map(&:lost)
        end

        class Generator
          attr_reader :resolver

          def initialize(db:, project:, settings:, uid_gen: -> { Inline.new_id('L') }, run_id_gen: nil)
            @db = db
            @project = project
            @st = settings
            @uid_gen = uid_gen
            @run_id_gen = run_id_gen
            @resolver = Project::Resolver.new(project, db)
          end

          def run(edge_infos, open_end_points: [], existing: [], unset: [])
            infos = @resolver.enrich(edge_infos)
            matched = match_existing(infos, existing)
            records = matched.flat_map(&:records)
            res = Engine.run(infos, dims: DB::DbDims.new(@db), settings: @st, open_end_points: open_end_points,
                                    unset: unset, extra_issues: @resolver.issues(infos), records: records,
                                    id_gen: @run_id_gen)
            changed = false
            an = res.analysis
            lines = an.lines.keys.sort.map do |key|
              lp, ch = line_plan(key, an, matched)
              changed ||= ch
              lp
            end
            by_key = lines.to_h { |l| [l.key, l] }
            distribute_records(res, by_key, matched)
            line_info = ->(k) { (l = by_key[k]) ? { name: l.name, fluid: l.fluid, uid: l.uid } : {} }
            parts = Build::PartBuilder.new(@db, @st, line_info: line_info).build(res.placements)
            parts.each { |p| (by_key[p.line_key] || lines.first).parts << p }

            edge_attrs = {}
            an.run_of_link.each do |lid, run|
              lp = by_key[an.line_of[lid]]
              edge_attrs[lid] = { 'run_id' => res.run_pids[run.id], 'line_uid' => lp.uid }
            end
            Plan.new(lines: lines, replaced: matched, edge_attrs: edge_attrs, issues: res.issues, result: res,
                     project_changed: changed)
          end

          private

          # 라인 그룹 찾기: 선의 line_uid → 라인번호 순서
          def match_existing(infos, existing)
            uids = infos.filter_map { |i| Graph::SpecCheck.blank_to_nil(i.attrs['line_uid']) }.uniq
            nos = infos.filter_map { |i| Graph::SpecCheck.blank_to_nil(i.attrs['line_no']) }.uniq
            existing.select { |e| uids.include?(e.uid) || (e.line_no && nos.include?(e.line_no)) }
          end

          def line_plan(key, an, matched)
            lids = an.lines[key]
            infos = lids.map { |lid| an.net.link(lid).info }
            uids = infos.filter_map { |i| Graph::SpecCheck.blank_to_nil(i.attrs['line_uid']) }
            line_no = key.start_with?('N:') ? key[2..] : nil
            old = matched.find { |e| uids.include?(e.uid) } || (line_no && matched.find { |e| e.line_no == line_no })
            uid = uids.tally.max_by { |_, n| n }&.first || old&.uid || @uid_gen.call
            fluid = infos.filter_map { |i| Graph::SpecCheck.blank_to_nil(i.attrs['fluid']) }.first
            fluid = nil unless line_no
            changed = false
            name = if line_no then line_no
                   elsif old && old.line_no.nil? && old.name then old.name # 간편 모드 이름 유지
                   end
            if name.nil? # 처음 생성하는 간편 라인, 또는 라인번호를 지운 라인
              name = @project.next_simple_name
              changed = true
            end
            cl = lids.sum { |lid| an.net.link(lid).info.length }
            [LinePlan.new(key: key, name: name, fluid: fluid, uid: uid, simple: line_no.nil?, link_ids: lids,
                          centerline_mm: cl, parts: [], records: [], lost: [], issues: []), changed]
          end

          # 자리를 찾은 기록은 그 직관(꼭짓점)이 속한 라인으로, 위치 잃은 기록은 원래 라인으로
          def distribute_records(res, by_key, matched)
            an = res.analysis
            owner_of = {}
            res.matcher.items.each_value { |list| list.each { |it| owner_of[it.id] = it.run.line_key } }
            res.matcher.node_opts.each do |nid, opts|
              key = an.nodes[nid]&.owner_line
              opts.each_value { |v| owner_of[v['id']] = key if v.is_a?(Hash) }
            end
            res.matched.each do |rec|
              key = owner_of[rec['id']] || node_owner(an, rec)
              (by_key[key] || by_key.values.first).records << rec
            end
            home = {}
            matched.each { |e| e.records.each { |r| home[r['id']] = e } }
            res.lost.each do |rec|
              e = home[rec['id']]
              lp = by_key.values.find { |l| e && l.uid == e.uid } || by_key.values.find { |l| e && l.name == e.name } ||
                   by_key.values.first
              lp.lost << rec
            end
            matched.each do |e| # 이전에 위치 잃은 기록은 그대로 목록에 남긴다
              lp = by_key.values.find { |l| l.uid == e.uid } || by_key.values.find { |l| l.name == e.name } ||
                   by_key.values.first
              lp.lost.concat(e.lost)
            end
          end

          def node_owner(an, rec)
            return nil unless rec['pos']

            p = Geom::Vec3.from_a(rec['pos'])
            an.nodes.values.min_by { |n| n.pos.dist(p) }&.owner_line
          end
        end
      end
    end
  end
end
