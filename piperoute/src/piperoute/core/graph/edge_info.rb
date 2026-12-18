# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Graph
        # SketchUp Edge를 순수 데이터로 옮긴 것. (su/adapter가 만들고 테스트는 직접 만든다)
        #   id     : 고유 ID (SketchUp persistent_id 등)
        #   p0,p1  : 양 끝점 Vec3 (mm, 절대좌표)
        #   v0,v1  : 양 끝 꼭짓점 키 (SketchUp 꼭짓점 ID). nil이면 좌표로 판정
        #   attrs  : 배관 속성 Hash (문자열 키: line_no, size, spec, material, fluid, line_uid, run_id ...)
        #   on_face: 면의 경계선인가 / hidden: 숨김·꺼진 태그 / curve: 호·원 조각
        EdgeInfo = Struct.new(:id, :p0, :p1, :v0, :v1, :attrs, :on_face, :hidden, :curve,
                              keyword_init: true) do
          def initialize(**kw)
            super
            self.attrs ||= {}
            self.on_face ||= false
            self.hidden ||= false
            self.curve ||= false
          end

          def length = p0.dist(p1)
          def size = SpecCheck.size_of(attrs)
          def line_no = SpecCheck.blank_to_nil(attrs['line_no'])
        end

        # 배관 사양이 '완전'한지 판정 (사이즈 + 스펙 또는 재질)
        module SpecCheck
          module_function

          def blank_to_nil(v)
            return nil if v.nil?

            s = v.to_s.strip
            s.empty? ? nil : s
          end

          def size_of(attrs)
            v = attrs['size']
            return nil if v.nil? || v.to_s.strip.empty?

            n = Integer(v.to_s.strip, exception: false) || Float(v.to_s.strip, exception: false)
            n && n.positive? ? n : nil
          end

          def complete?(attrs)
            return false if attrs.nil?

            !size_of(attrs).nil? && !(blank_to_nil(attrs['spec']) || blank_to_nil(attrs['material'])).nil?
          end

          # 사양이 하나라도 들어 있는가 (사용자가 '배관으로 쓰려던 선'인지 추정)
          def any?(attrs)
            return false if attrs.nil?

            %w[line_no size spec material line_uid].any? { |k| blank_to_nil(attrs[k]) }
          end
        end
      end
    end
  end
end
