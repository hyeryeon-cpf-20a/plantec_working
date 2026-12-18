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
          min_pipe_len: 0.0           # 이보다 짧은 직관은 '직관 부족'
        }.freeze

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
