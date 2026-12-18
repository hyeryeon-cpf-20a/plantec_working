# frozen_string_literal: true

require 'json'

module HyeRyeonTools
  module PipeRoute
    module SU
      Core = HyeRyeonTools::PipeRoute::Core

      # 속성 사전 이름 (한 곳에서만 정의)
      EDGE_DICT = 'PipeRoute'
      PART_DICT = 'PipeRoute_Part'
      GROUP_DICT = 'PipeRoute'
      DEF_DICT = 'PipeRoute_Def'

      # 태그 이름
      TAG_CENTER = 'PR-중심선'
      TAG_PIPE = 'PR-배관'
      TAG_VALVE = 'PR-밸브부품'
      TAG_MARK = 'PR-확인표시'
      MARKER_GROUP = 'PipeRoute 확인표시'

      module Util
        module_function

        def utf8(s) = s.to_s.dup.force_encoding(Encoding::UTF_8)

        def log(msg) = puts("[PipeRoute] #{msg}")

        # Undo 1회로 묶고, 오류는 한국어 메시지 + 콘솔 상세. 블록 결과를 돌려준다 (실패하면 nil)
        def operation(model, name)
          model.start_operation("PipeRoute: #{name}", true)
          result = yield
          model.commit_operation
          result
        rescue StandardError, ScriptError => e
          model.abort_operation
          report_error(name, e)
          nil
        end

        def report_error(name, e)
          log("#{name} 중 오류: #{e.class}: #{e.message}")
          e.backtrace&.first(25)&.each { |l| puts "    #{l}" }
          UI.messagebox("#{name} 중 오류가 발생해 아무것도 바꾸지 않았습니다.\n\n#{e.message}\n\n" \
                        '자세한 내용은 창 > Ruby 콘솔에 있습니다.')
        end

        # 메뉴 명령을 감싸 예외를 한국어로 보여준다 (작업 단위 밖의 오류용)
        def guard(name)
          yield
        rescue StandardError, ScriptError => e
          report_error(name, e)
          nil
        end

        # 그룹 편집 중이면 경고 (좌표계가 달라지므로 모델 최상위에서만 실행)
        def at_root?(model)
          return true if model.active_path.nil? || model.active_path.empty?

          UI.messagebox('그룹·컴포넌트를 편집하는 중입니다. 편집을 닫고(빈 곳 더블클릭 또는 Esc) 모델 최상위에서 다시 실행하세요.')
          false
        end

        def read_json(entity, dict, key, default)
          raw = entity.get_attribute(dict, key)
          return default if raw.nil? || raw.to_s.empty?

          JSON.parse(raw.to_s)
        rescue JSON::ParserError
          log("#{dict}/#{key} JSON을 읽을 수 없어 비워 둡니다")
          default
        end

        def write_json(entity, dict, key, value)
          entity.set_attribute(dict, key, JSON.generate(value))
        end

        def color(rgb) = Sketchup::Color.new(*Array(rgb).map(&:to_i))

        def material(model, name, rgb)
          m = model.materials[name]
          return m if m

          m = model.materials.add(name)
          m.color = color(rgb)
          m
        end

        def tag(model, name, rgb = nil)
          t = model.layers[name]
          return t if t

          t = model.layers.add(name)
          t.color = color(rgb) if rgb && t.respond_to?(:color=)
          t
        end
      end

      # 회사 DB와 프로젝트 설정 (세션마다 한 번 읽고, 설정에서 다시 읽기 가능)
      module Context
        module_function

        def db
          @db ||= begin
            d = ProjectStore.load_db
            unless d.ok?
              Util.log("회사 DB 오류 #{d.errors.size}개:")
              d.errors.each { |e| puts "    #{e}" }
            end
            d
          end
        end

        def reload_db! = (@db = nil)

        # 모델의 프로젝트 설정. 없으면 회사 기본 템플릿 (저장은 호출하는 쪽에서)
        def project(model)
          ProjectStore.read(model) || ProjectStore.template_settings
        rescue StandardError => e
          Util.log("프로젝트 설정을 읽지 못했습니다: #{e.message}")
          Core::Project::ProjectSettings.empty
        end

        def engine_settings(project)
          Core::EngineSettings.from_h(project.engine)
        end

        def db_ok?
          return true if db.ok?

          UI.messagebox("회사 DB에 오류가 #{db.errors.size}개 있어 실행할 수 없습니다.\n" \
                        "첫 오류: #{db.errors.first}\n\n창 > Ruby 콘솔에 전체 목록이 있습니다.")
          false
        end
      end
    end
  end
end
