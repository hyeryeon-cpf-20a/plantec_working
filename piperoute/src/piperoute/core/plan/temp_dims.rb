# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      module Plan
        # 1단계용 임시 치수표 (ASME B16.9 / B16.5 150# 대표값). 2단계에서 회사 DB(CSV) 조회로 대체한다.
        # 치수 공급자는 아래 메서드만 가지면 된다 (DB 로더도 같은 모양으로 만든다). 모르면 nil.
        #   elbow(size, radius:, angle:) -> { a:, r: }   angle 90 또는 45
        #   tee(header, branch)         -> { c:, m: }
        #   reducer(big, small)         -> { h: }
        #   flange(size)                -> { len: }      (용접목 플랜지 허브 포함 길이)
        class TempDims
          NPS = { 15 => 0.5, 20 => 0.75, 25 => 1.0, 32 => 1.25, 40 => 1.5, 50 => 2.0, 65 => 2.5, 80 => 3.0,
                  90 => 3.5, 100 => 4.0, 125 => 5.0, 150 => 6.0, 200 => 8.0, 250 => 10.0, 300 => 12.0,
                  350 => 14.0, 400 => 16.0, 450 => 18.0, 500 => 20.0, 600 => 24.0 }.freeze

          # B16.9 90° LR 중심~끝 A (½"만 1.5D 규칙에서 벗어남)
          LR90 = NPS.to_h { |dn, nps| [dn, dn == 15 ? 38.1 : (nps * 1.5 * 25.4).round(1)] }.freeze
          # B16.9 45° LR 중심~끝 B
          LR45 = { 15 => 15.7, 20 => 19.1, 25 => 22.4, 32 => 25.4, 40 => 28.4, 50 => 35.1, 65 => 44.5,
                   80 => 50.8, 90 => 57.2, 100 => 63.5, 125 => 79.2, 150 => 95.3, 200 => 127.0,
                   250 => 158.8, 300 => 190.5, 350 => 222.3, 400 => 254.0, 450 => 285.8,
                   500 => 317.5, 600 => 381.0 }.freeze
          # B16.9 동경 티 중심~끝 C
          TEE_C = { 15 => 25.4, 20 => 28.6, 25 => 38.1, 32 => 47.6, 40 => 57.2, 50 => 63.5, 65 => 76.2,
                    80 => 85.7, 90 => 95.3, 100 => 104.8, 125 => 123.8, 150 => 142.9, 200 => 177.8,
                    250 => 215.9, 300 => 254.0, 350 => 279.4, 400 => 304.8, 450 => 342.9,
                    500 => 381.0, 600 => 431.8 }.freeze
          # B16.9 리듀서 길이 H (큰 쪽 기준)
          RED_H = { 20 => 38.1, 25 => 50.8, 32 => 50.8, 40 => 63.5, 50 => 76.2, 65 => 88.9, 80 => 88.9,
                    90 => 101.6, 100 => 101.6, 125 => 127.0, 150 => 139.7, 200 => 152.4, 250 => 177.8,
                    300 => 203.2, 350 => 330.2, 400 => 355.6, 450 => 381.0, 500 => 508.0, 600 => 508.0 }.freeze
          # B16.5 150# 용접목 플랜지 허브 포함 길이 Y
          WN150_Y = { 15 => 47.8, 20 => 52.3, 25 => 55.6, 32 => 57.2, 40 => 61.9, 50 => 63.5, 65 => 69.9,
                      80 => 69.9, 90 => 71.4, 100 => 76.2, 125 => 88.9, 150 => 88.9, 200 => 101.6,
                      250 => 101.6, 300 => 114.3, 350 => 127.0, 400 => 127.0, 450 => 139.7,
                      500 => 144.5, 600 => 152.4 }.freeze

          # ASME B36.10 관 외경 (형상 확인용)
          OD = { 15 => 21.3, 20 => 26.7, 25 => 33.4, 32 => 42.2, 40 => 48.3, 50 => 60.3, 65 => 73.0, 80 => 88.9,
                 90 => 101.6, 100 => 114.3, 125 => 141.3, 150 => 168.3, 200 => 219.1, 250 => 273.0, 300 => 323.8,
                 350 => 355.6, 400 => 406.4, 450 => 457.0, 500 => 508.0, 600 => 610.0 }.freeze

          def od(size) = OD[size]

          def label = '1단계 임시 치수표'

          def elbow(size, radius: :lr, angle: 90)
            nps = NPS[size] or return nil
            if radius == :sr
              return nil if size < 25

              r = nps * 25.4
              return { a: angle == 90 ? r : (r * Math.tan(Math::PI / 8)).round(1), r: r }
            end
            r = LR90[size]
            { a: angle == 90 ? r : LR45[size], r: r }
          end

          def tee(header, branch)
            c = TEE_C[header] or return nil
            return nil unless TEE_C[branch]

            # 이경 티 분기 M: 1단계 임시로 동경 C 사용 (2단계 DB에서 실제 M)
            { c: c, m: c }
          end

          def reducer(big, small)
            return nil unless NPS[small]

            h = RED_H[big] or return nil
            { h: h }
          end

          def flange(size)
            y = WN150_Y[size] or return nil
            { len: y, row: { type: 'WN', bolt_n: 8, bolt_size: '5/8"', bolt_len: nil } }
          end

          # 테스트용 부품 종류·치수 (면간거리 = 사이즈 × 2 + 30, 웨이퍼 = 50)
          TYPES = {
            'GATE' => { type_id: 'GATE', name: '게이트밸브', placement: 'INLINE', shape: 'gate', flanged_default: true },
            'BALL_SW' => { type_id: 'BALL_SW', name: '소켓 볼밸브', placement: 'INLINE', shape: 'ball', flanged_default: false },
            'BFV' => { type_id: 'BFV', name: '버터플라이밸브', placement: 'WAFER', shape: 'butterfly', flanged_default: false },
            'FJOINT' => { type_id: 'FJOINT', name: '플랜지이음', placement: 'FLANGE_JOINT', shape: 'none', flanged_default: true },
            'ANGLE' => { type_id: 'ANGLE', name: '앵글밸브', placement: 'ANGLE', shape: 'angle', flanged_default: true }
          }.freeze

          def component_type(type_id) = TYPES[type_id]

          def component(type_id, size)
            t = TYPES[type_id] or return nil
            ftf = t[:placement] == 'WAFER' ? 50.0 : (size * 2.0) + 30.0
            { ftf: ftf, row: { ftf: ftf, weight: nil }, substituted: false }
          end

          def gasket(size) = NPS[size] ? { thk: 3.0, row: { gasket_type: 'SPW' } } : nil
        end
      end
    end
  end
end
