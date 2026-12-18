# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module DB
        # 회사 공통 DB 시트 정의. 열 이름(영문 키)·형식·필수 여부·키.
        #   형식: :str :int :float :list(';' 구분) :yn(Y/N)
        #   required: 비면 그 행을 쓸 수 없는 열 (오류)
        #   data: 비어 있으면 '값 미입력 행'으로 경고하고 조회에서 제외
        module Schema
          COMMON = { source: :str, status: :str, note: :str }.freeze
          STATUSES = %w[대표값 확인됨 미입력].freeze

          Sheet = Struct.new(:name, :file, :title, :cols, :key, :required, :data, keyword_init: true)

          def self.sheet(name, file, title, cols, key:, required:, data: [])
            Sheet.new(name: name, file: file, title: title, cols: cols.merge(COMMON), key: key, required: required,
                      data: data)
          end

          SHEETS = [
            sheet(:sizes, 'sizes.csv', '사이즈 대응표',
                  { dn: :int, nps: :float, nps_label: :str, a_name: :str, pe_od: :float, pvc_nominal: :str },
                  key: %i[dn], required: %i[dn], data: %i[nps]),
            sheet(:piping_classes, 'piping_classes.csv', '배관 스펙 목록',
                  { class_id: :str, name: :str, material_id: :str, pipe_std: :str, fitting_std: :str, flange_std: :str,
                    thk_class: :str, joint_id: :str, flange_rating: :str, flange_type: :str, elbow_default: :str,
                    reducer_default: :str, fittings_allowed: :list, gasket_type: :str, dn_min: :int, dn_max: :int },
                  key: %i[class_id], required: %i[class_id material_id pipe_std thk_class joint_id]),
            sheet(:class_sizes, 'class_sizes.csv', '배관 스펙 사이즈별 예외',
                  { class_id: :str, dn_from: :int, dn_to: :int, thk_class: :str, joint_id: :str, flange_type: :str,
                    elbow_default: :str },
                  key: %i[class_id dn_from dn_to], required: %i[class_id dn_from dn_to]),
            sheet(:materials, 'materials.csv', '재질',
                  { material_id: :str, name: :str, group: :str, standard: :str, density: :float, stock_length_m: :float,
                    color: :str, default_class: :str },
                  key: %i[material_id], required: %i[material_id group], data: %i[density stock_length_m]),
            sheet(:pipe_dims, 'pipe_dims.csv', '관 치수',
                  { pipe_std: :str, dn: :int, nominal: :str, od: :float, thk_class: :str, thk: :float, unit_wt: :float },
                  key: %i[pipe_std nominal thk_class], required: %i[pipe_std nominal thk_class], data: %i[od thk]),
            sheet(:fittings, 'fittings.csv', '피팅 치수',
                  { fitting_std: :str, type: :str, dn1: :int, dn2: :int, thk_class: :str, a: :float, b: :float, h: :float,
                    unit_wt: :float },
                  key: %i[fitting_std type dn1 dn2 thk_class], required: %i[fitting_std type dn1]),
            sheet(:flanges, 'flanges.csv', '플랜지 치수',
                  { flange_std: :str, rating: :str, type: :str, dn: :int, od: :float, thk: :float, hub_x: :float,
                    len_thru_hub: :float, rf_dia: :float, rf_h: :float, bcd: :float, bolt_n: :int, bolt_size: :str,
                    bolt_len: :float, unit_wt: :float },
                  key: %i[flange_std rating type dn], required: %i[flange_std rating type dn], data: %i[len_thru_hub od]),
            sheet(:gaskets, 'gaskets.csv', '가스켓',
                  { flange_std: :str, rating: :str, gasket_type: :str, dn: :int, id: :float, od: :float, thk: :float,
                    unit_wt: :float },
                  key: %i[flange_std rating gasket_type dn], required: %i[flange_std rating gasket_type dn], data: %i[thk]),
            sheet(:components, 'components.csv', '부품 종류',
                  { type_id: :str, name: :str, placement: :str, shape: :str, flanged_default: :yn, handle: :str, tag: :str,
                    mto_group: :str, lib_file: :str },
                  key: %i[type_id], required: %i[type_id name placement shape]),
            sheet(:component_dims, 'component_dims.csv', '밸브·부품 치수',
                  { type_id: :str, rating: :str, end_type: :str, dn: :int, ftf: :float, height: :float, wheel_d: :float,
                    lever_l: :float, weight: :float },
                  key: %i[type_id rating end_type dn], required: %i[type_id dn], data: %i[ftf]),
            sheet(:joints, 'joints.csv', '접합 방식',
                  { joint_id: :str, name: :str, dn: :int, insert_depth: :float, gap: :float },
                  key: %i[joint_id dn], required: %i[joint_id name]),
            sheet(:part_materials, 'part_materials.csv', '피팅 재질 대응',
                  { material_id: :str, fitting: :str, flange: :str, bolt: :str, nut: :str, gasket: :str, valve_body: :str },
                  key: %i[material_id], required: %i[material_id])
          ].to_h { |s| [s.name, s] }.freeze

          PLACEMENTS = %w[INLINE WAFER ANGLE DUCT FLANGE_JOINT].freeze

          module_function

          # 문자열 → 형식 변환. 실패하면 [nil, 오류문]
          def convert(type, raw)
            return [nil, nil] if raw.nil?

            case type
            when :str then [raw, nil]
            when :int
              v = Integer(raw, 10, exception: false) || (f = Float(raw, exception: false)) && f == f.round && f.to_i
              v ? [v, nil] : [nil, '정수가 아닙니다']
            when :float
              v = Float(raw.delete(','), exception: false)
              v ? [v, nil] : [nil, '숫자가 아닙니다']
            when :list then [raw.split(/[;|]/).map(&:strip).reject(&:empty?), nil]
            when :yn
              case raw.upcase
              when 'Y', 'YES', '1', 'TRUE', '예' then [true, nil]
              when 'N', 'NO', '0', 'FALSE', '아니오' then [false, nil]
              else [nil, 'Y 또는 N이어야 합니다']
              end
            end
          end
        end
      end
    end
  end
end
