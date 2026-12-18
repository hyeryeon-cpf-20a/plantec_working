# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module DB
        # 배관 스펙 하나에 대한 치수 공급자 (Plan::Planner가 쓰는 모양: elbow/tee/reducer/flange/od).
        class ClassDims
          attr_reader :class_id

          def initialize(db, class_id)
            @db = db
            @class_id = class_id
          end

          def label = "스펙 #{@class_id}"

          def elbow_radius(size)
            @db.class_at(@class_id, size)&.elbow_default.to_s.upcase == 'SR' ? :sr : :lr
          end

          def allowed?(ca, type)
            list = ca.fittings_allowed
            list.nil? || list.empty? || list.include?(type)
          end

          def elbow(size, radius: :lr, angle: 90)
            ca = @db.class_at(@class_id, size) or return nil
            tag = radius == :sr ? 'SR' : 'LR'
            base = fit(ca, "ELL90_#{tag}", size) or return nil
            return { a: base[:a], r: base[:a] } if angle == 90

            row = fit(ca, "ELL#{angle}_#{tag}", size) or return nil
            { a: row[:a], r: base[:a] }
          end

          def tee(header, branch)
            ca = @db.class_at(@class_id, header) or return nil
            if header == branch
              row = fit(ca, 'TEE_EQ', header, header) || fit(ca, 'TEE_EQ', header)
              return row && row[:a] ? { c: row[:a], m: row[:b] || row[:a] } : nil
            end
            row = fit(ca, 'TEE_RED', header, branch)
            row && row[:a] && row[:b] ? { c: row[:a], m: row[:b] } : nil
          end

          def reducer(big, small)
            ca = @db.class_at(@class_id, big) or return nil
            row = fit(ca, 'RED_CON', big, small) || fit(ca, 'RED_ECC', big, small)
            row && row[:h] ? { h: row[:h] } : nil
          end

          def flange(size)
            ca = @db.class_at(@class_id, size) or return nil
            return nil unless ca.flange_std && ca.flange_type

            row = @db.flange(ca.flange_std, ca.flange_rating, ca.flange_type, size) or return nil
            { len: row[:len_thru_hub], row: row }
          end

          def od(size) = @db.pipe(@class_id, size)&.fetch(:od)

          def component_type(type_id) = @db.component_type(type_id)

          # 밸브·부품 치수 (스펙의 플랜지 등급 우선, 없으면 다른 등급 값으로 대체하고 substituted=true)
          def component(type_id, size)
            ca = @db.class_at(@class_id, size)
            row, sub = @db.component_dim(type_id, size, rating: ca&.flange_rating)
            row && { ftf: row[:ftf], row: row, substituted: sub }
          end

          def gasket(size)
            ca = @db.class_at(@class_id, size) or return nil
            return nil unless ca.flange_std && ca.gasket_type

            row = @db.gasket(ca.flange_std, ca.flange_rating, ca.gasket_type, size) or return nil
            row[:thk] ? { thk: row[:thk], row: row } : nil
          end

          private

          def fit(ca, type, dn1, dn2 = nil)
            return nil unless ca.fitting_std && allowed?(ca, type)

            row = @db.fitting(ca.fitting_std, type, dn1, dn2, ca.thk_class)
            row && !row[:_incomplete] ? row : nil
          end
        end

        # 치수를 줄 수 없는 경우 (스펙이 없거나 DB에 없는 스펙)
        class MissingDims
          def initialize(class_id) = (@class_id = class_id)
          def label = @class_id ? "스펙 #{@class_id}(DB에 없음)" : '배관 스펙 미지정'
          def elbow(*, **) = nil
          def tee(*) = nil
          def reducer(*) = nil
          def flange(*) = nil
          def od(*) = nil
          def component_type(*) = nil
          def component(*) = nil
          def gasket(*) = nil
        end

        # 선마다 배관 스펙이 다를 수 있으므로 선 → 스펙별 공급자로 연결한다.
        class DbDims
          def initialize(db, resolve_class: ->(attrs) { attrs['class_id'] })
            @db = db
            @resolve = resolve_class
            @cache = {}
          end

          def for_link(edge_info)
            cid = @resolve.call(edge_info.attrs)
            @cache[cid] ||= cid && @db.piping_class(cid) ? ClassDims.new(@db, cid) : MissingDims.new(cid)
          end
        end
      end
    end
  end
end
