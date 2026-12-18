# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module SU
      # 회사 DB 위치와 프로젝트 설정(모델 속성) 읽기·쓰기.
      module ProjectStore
        Core = HyeRyeonTools::PipeRoute::Core
        DICT = 'PipeRoute_Project'
        KEY = 'settings'
        PREF = 'PipeRoute'

        module_function

        def plugin_dir = File.expand_path('..', __dir__).dup.force_encoding(Encoding::UTF_8)
        def default_db_dir = File.join(plugin_dir, 'db')
        def template_dir = File.join(plugin_dir, 'templates')

        # PC별 설정: 공유 DB 폴더 (없으면 nil)
        def shared_db_dir
          d = Sketchup.read_default(PREF, 'shared_db_dir', '').to_s.dup.force_encoding(Encoding::UTF_8)
          d.empty? || !File.directory?(d) ? nil : d
        end

        def shared_db_dir=(dir)
          Sketchup.write_default(PREF, 'shared_db_dir', dir.to_s)
        end

        def load_db
          Core::DB::CompanyDB.load(default_db_dir, override_dir: shared_db_dir)
        end

        # 모델에 저장된 프로젝트 설정 (없으면 nil)
        def read(model)
          json = model.get_attribute(DICT, KEY)
          return nil if json.nil? || json.to_s.empty?

          Core::Project::ProjectSettings.from_json(json.to_s)
        end

        # 호출하는 쪽에서 start_operation/commit_operation으로 감싸야 Undo 한 번이 된다
        def write(model, settings)
          model.set_attribute(DICT, KEY, settings.to_json)
        end

        def template_settings
          Core::Project::ProjectSettings.from_template(template_dir)
        end
      end
    end
  end
end
