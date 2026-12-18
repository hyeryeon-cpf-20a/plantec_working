# frozen_string_literal: true

module HyeRyeonTools
  module PipeRoute
    module Core
      # 경로 엔진 설정값 (프로젝트 설정에서 덮어쓸 수 있음). 길이 mm, 각도 °.
      class EngineSettings
        DEFAULTS = {
          merge_tol: 0.01,            # 같은 점 판정 거리
          near_tol: 10.0,             # 끝점 근접 미연결 경고 거리
          straight_deg: 0.5,          # 이 각도 미만 꺾임 = 일직선 통과
          small_bend_max_deg: 5.0,    # straight_deg ~ 이 값 = 미세 꺾임 경고
          std_angle_tol_deg: 0.5,     # 90°/45° 표준 엘보로 볼 허용 각도
          tee_angle_tol_deg: 1.0,     # 티 직각/일직선 허용 각도
          pass_dev_warn: 1.0,         # 일직선 통과점이 직관 직선에서 벗어난 거리 경고
          elbow_radius: nil,          # nil = 배관 스펙 기본값 / :lr / :sr
          reducer_type: :con,         # :con / :ecc
          ecc_flat: :fot,             # 편심일 때 :fot / :fob
          end_flanges: false,         # 끝점 플랜지 일괄
          min_pipe_len: 0.0,          # 이보다 짧은 직관은 '직관 부족'
          vertical_handle: '+Y',      # 수직관 밸브 손잡이 기본 방향 (+X/-X/+Y/-Y)
          anchor_tol: 50.0,           # 인라인 기록 자리 찾기 허용거리 (기준점이 이만큼 안에 있어야 함)
          detail: 'simple'            # 형상 상세도 simple / detailed
        }.freeze

        SYMBOL_KEYS = %i[elbow_radius reducer_type ecc_flat].freeze

        # 프로젝트 설정(JSON, 문자열 값)에서 만든다. 모르는 키·잘못된 값은 무시하고 기본값
        def self.from_h(hash)
          opts = {}
          (hash || {}).each do |k, v|
            key = k.to_sym
            next unless DEFAULTS.key?(key)

            dflt = DEFAULTS[key]
            opts[key] = if v.nil? || v.to_s.strip.empty? then dflt
                        elsif SYMBOL_KEYS.include?(key) then v.to_s.downcase.to_sym
                        elsif dflt.is_a?(Float) then Float(v, exception: false) || dflt
                        elsif dflt == true || dflt == false then [true, 'true', 'Y', 'y', '1', 1].include?(v)
                        else v.to_s
                        end
          end
          new(**opts)
        end

        attr_reader(*DEFAULTS.keys)

        def initialize(**opts)
          unknown = opts.keys - DEFAULTS.keys
          raise ArgumentError, "알 수 없는 설정: #{unknown.join(', ')}" unless unknown.empty?

          DEFAULTS.merge(opts).each { |k, v| instance_variable_set("@#{k}", v) }
          freeze
        end

        def with(**opts)
          EngineSettings.new(**to_h.merge(opts))
        end

        def to_h
          DEFAULTS.keys.to_h { |k| [k, send(k)] }
        end
      end
    end
  end
end
