# frozen_string_literal: true

require 'sketchup.rb'
require 'csv'
require 'json'
require 'base64'

module HyeRyeonTools
  module FinalSafetycontrol
    extend self

    PLUGIN_NAME = 'PLANTEC_안전난간 도구'.freeze

    # =========================================================
    # 기본 치수
    # =========================================================

    POST_SPACING        = 1200.mm
    DEFAULT_RAIL_HEIGHT  = 1100.mm
    END_POST_HEIGHT_DIFF = 59.mm
    POST_DIAMETER       = 42.7.mm
    CORNER_POST_OFFSET  = 250.mm

    # 코너 사이 구간이 이 길이 이하로 짧으면, 양쪽 모서리에서
    # 각각 250mm씩 이격한 기둥 2개가 서로 겹치거나 위치가
    # 뒤바뀔 수 있으므로 구간 정중앙에 기둥 1개만 세운다.
    # (양쪽 250mm 이격 기준이므로 250 + 250 = 500mm가 임계값이다.)
    SHORT_CORNER_LIMIT = 500.mm

    # 코너 사이 구간이 이 길이 이하로 아주 짧으면, 기둥 1개를
    # 세울 공간조차 실익이 없다고 보고 기둥을 아예 설치하지 않는다.
    # (POST_OMIT_LIMIT < SHORT_CORNER_LIMIT 이어야 의미가 있다.)
    POST_OMIT_LIMIT = 300.mm

    LOWER_RAIL_DIAMETER  = 19.mm
    MIDDLE_RAIL_DIAMETER = 19.mm
    TOP_RAIL_DIAMETER    = 42.7.mm

    LOWER_MIDDLE_OFFSET = 20.mm
    TOE_BOARD_OFFSET    = 20.mm

    TOE_BOARD_BOTTOM       = 5.mm
    TOE_BOARD_HEIGHT       = 100.mm
    TOE_BOARD_THICKNESS    = 6.mm
    TOE_BOARD_END_TRIM     = 10.mm
    TOE_BOARD_INNER_TRIM   = 17.mm
    TOE_BOARD_OUTER_EXTEND = 23.mm

    # 발끝막이판 수평↔경사 전환구간 연장 거리
    # 경사 시작·종료 기둥(CORNER_POST_OFFSET, 250mm) 위치까지 그대로
    # 연장하면 수평 발끝막이판이 지나치게 길어지므로, 양쪽 전환구간
    # 모두 180mm씩 덜 연장한다.
    TOE_BOARD_SLOPE_TRANSITION_OFFSET = CORNER_POST_OFFSET - 180.mm

    # 안전난간 도장 색상 (RGB 255,204,0 / 노랑)
    RAIL_PAINT_COLOR = [255, 204, 0].freeze
    RAIL_MATERIAL_NAME = 'PLANTEC_안전난간_YELLOW'.freeze

    TOP_END_ELBOW_RADIUS = 60.mm
    TOP_RAIL_END_TRIM    = 58.mm
    SLOPE_END_ELBOW_ANGLE = 75.degrees
    NORMAL_END_ELBOW_ANGLE = 90.degrees

    CIRCLE_SEGMENTS = 12
    ELBOW_SEGMENTS  = 8

    # 선 진행 방향 기준 앞/뒤 방향
    # 핸드레일 생성 창의 '방향 반전' 체크박스로 매 생성 시 결정한다.
    # 체크 해제 = +1, 체크 = -1
    DEFAULT_FRONT_SIDE_SIGN = 1

    def front_side_sign
      @front_side_sign ||= DEFAULT_FRONT_SIDE_SIGN
    end

    TOLERANCE = 0.5.mm

    # =========================================================
    # 고정 사다리 (FIXED LADDER) 치수
    # 사내 표준도면(S02_1) + 사용자 지정 스펙 기준
    #
    # 플랜트 배치/간섭 검토용 간략 형상이다. 볼트·너트·앵커·
    # 용접부는 모두 생략하고, 부재는 사각 단면(또는 환봉)으로
    # 단순화한다.
    #
    # H(사다리 설치 높이) = 바닥 ~ 상부 도착 Platform 높이
    # 전체 사다리 높이 = H + LADDER_TOP_HANDLE_HEIGHT(900)
    #
    # 아래 "사용자 입력값"은 대화상자에서 조정 가능하며, 나머지는
    # 고정 치수다.
    # =========================================================

    LADDER_GROUP_NAME = 'FINAL_FIXED_LADDER'.freeze

    # ---- 사용자 입력값 기본값 ----
    LADDER_DEFAULT_HEIGHT              = 3000.mm # H (설치 높이)
    LADDER_DEFAULT_WIDTH               = 400.mm  # 사다리 폭
    LADDER_DEFAULT_RUNG_SPACING        = 300.mm  # 발판 간격
    LADDER_DEFAULT_BRACKET_SPACING     = 2000.mm # 브라켓 간격
    LADDER_DEFAULT_CAGE_START_HEIGHT   = 2500.mm # Safety Cage 시작 높이
    LADDER_DEFAULT_CAGE_FRAME_SPACING  = 1500.mm # Safety Cage 수평 프레임 간격

    # 사다리 기둥(전체) 높이가 이 값 이상이면 Safety Cage를
    # 기본값으로 체크해 준다 (사용자가 체크박스로 변경 가능).
    LADDER_CAGE_AUTO_TRIGGER_HEIGHT = 7000.mm

    # ---- 고정 치수 ----
    LADDER_RUNG_DIAMETER = 19.mm   # 발판: ROUND BAR Ø19

    LADDER_POST_SIZE      = 50.mm  # 수직 기둥: L-50x50x6t → 50x50 사각 단면으로 간략화
    LADDER_WALL_OFFSET    = 300.mm # 벽면과 사다리 사이 이격거리

    LADDER_BRACKET_SIZE      = 50.mm # 고정 브라켓: L-50x50x6t → 50x50 사각 단면으로 간략화
    LADDER_LOWEST_BRACKET_HEIGHT = 500.mm # 최하부 브라켓 설치 높이

    LADDER_TOP_HANDLE_HEIGHT = 900.mm # 상부 손잡이 연장 높이 (기둥만 연장, 발판 없음)

    LADDER_TOP_PLATFORM_DEPTH     = 400.mm # 상부 보조 발판 돌출 길이(개략)
    LADDER_TOP_PLATFORM_THICKNESS = 6.mm   # 상부 보조 발판: 6t 평판

    LADDER_FOOT_PLATE_SIZE      = 120.mm # 하부 기둥 밑판(개략)
    LADDER_FOOT_PLATE_THICKNESS = 6.mm

    # ---- Safety Cage(등받이울) ----
    # 평면 형상: 직선부 300(기둥에서 전방으로) + 반원부 R300의 U자형
    # (전체 폭 600 x 전체 깊이 600, 벽 쪽은 개방)
    LADDER_CAGE_STRAIGHT = 300.mm
    LADDER_CAGE_RADIUS   = 300.mm

    LADDER_CAGE_FRAME_HEIGHT    = 50.mm # 수평 프레임: FB-50x6t
    LADDER_CAGE_FRAME_THICKNESS = 6.mm
    LADDER_CAGE_STANCHION_DIAMETER = 16.mm # 수직 부재: ROUND BAR Ø16
    LADDER_CAGE_STANCHION_SPACING  = 300.mm # 수직 부재 배치 간격(개략, A-SECTION 참고)

    # =========================================================
    # 체크 플레이트(무늬 강판, Checker Plate) 치수/사양
    #
    # 선택한 평면(Face)의 가로·세로 크기에 맞춰 두께만큼 돌출시킨
    # 사각 판(육면체)으로 간략화해 생성한다. 두께별 단중은 제조사
    # 사양표(현대제철) 기준 실측값이며, 무늬(다이아몬드 엠보싱) 때문에
    # 평판 밀도 계산값보다 조금 더 무겁다.
    # =========================================================

    CHECKER_PLATE_GROUP_NAME = 'FINAL_CHECKER_PLATE'.freeze
    CHECKER_PLATE_MATERIAL_NAME = 'PLANTEC_체크플레이트_SILVER'.freeze
    CHECKER_PLATE_COLOR = [192, 192, 192].freeze # 은색 (텍스처 로드 실패 시 대체 색상)
    CHECKER_PLATE_TEXTURE_TILE_SIZE = 200.mm # 텍스처 1장이 매핑되는 실측 크기(개략)

    CHECKER_PLATE_DEFAULT_THICKNESS = 6.0 # mm

    # 두께(mm) => 단중(kg/m^2), 현대제철 체크 플레이트 사양표 기준
    CHECKER_PLATE_UNIT_WEIGHT = {
      3.2 => 26.79,
      4.5 => 37.00,
      6.0 => 48.77,
      8.0 => 64.47
    }.freeze

    # =========================================================
    # 전체 높이에 따른 중앙 난간대 자동 계산
    #
    # 1,200mm 미만 : 중앙 난간대 1개 (정중앙)
    # 1,200mm 이상 : 기본 2개 (등간격)
    # 난간대 사이 수직 간격이 600mm 이상이면 중앙 난간대를
    # 추가하여 모든 간격이 600mm 미만이 되도록 한다.
    #
    # 사용자가 핸드레일 생성 창에서 갯수를 직접 입력하면
    # 그 값을 우선 사용한다.
    # =========================================================

    def auto_intermediate_rail_count(overall_height)
      height_mm = overall_height.to_mm

      if height_mm < 1200.0
        1
      else
        [2, (height_mm / 600.0).floor].max
      end
    end

    def intermediate_rail_heights(overall_height, rail_count = nil)
      rail_count ||= auto_intermediate_rail_count(overall_height)
      rail_count = [rail_count, 0].max

      return [] if rail_count.zero?

      gap = overall_height / (rail_count + 1).to_f

      (1..rail_count).map do |index|
        gap * index
      end
    end

       # =========================================================
    # 물량 산출 설정
    # =========================================================

    SPPB_DENSITY = 7.85e-6 # kg/mm^3 (carbon steel / SPP(B) basis)
    BOM_DICTIONARY = 'HyeRyeonRailingBOM'.freeze

    PIPE_42_OD = 42.7
    PIPE_42_T  = 3.5
    PIPE_19_OD = 19.0
    # Ø19는 환봉(SOLID BAR)으로 계산
    PIPE_19_T  = nil

    TOE_BOARD_WIDTH_MM = 100.0
    TOE_BOARD_T_MM     = 6.0

    # 규격별 엘보 예상 무게 (kg / EA)
    ELBOW_WEIGHT_42_90 = 0.40
    ELBOW_WEIGHT_42_45 = 0.20
    ELBOW_WEIGHT_19_90 = 0.05
    ELBOW_WEIGHT_19_45 = 0.03

    def reset_quantity_data
      @quantity_data = {
        'PIPE_42' => 0.0,
        'PIPE_19' => 0.0,
        'TOE_BOARD' => 0.0,
        'ELBOW_42_90' => 0,
        'ELBOW_42_45' => 0,
        'ELBOW_19_90' => 0,
        'ELBOW_19_45' => 0
      }
    end

    def add_pipe_quantity(diameter, length)
      return unless @quantity_data
      return if length.nil? || length <= 0

      d_mm = diameter.to_mm
      key = if (d_mm - PIPE_42_OD).abs < 0.2
              'PIPE_42'
            elsif (d_mm - PIPE_19_OD).abs < 0.2
              'PIPE_19'
            end
      return unless key

      @quantity_data[key] += length.to_mm
    end

    def add_elbow_quantity(diameter, angle_degrees)
      return unless @quantity_data

      d_mm = diameter.to_mm
      diameter_key =
        if (d_mm - PIPE_42_OD).abs < 0.2
          '42'
        elsif (d_mm - PIPE_19_OD).abs < 0.2
          '19'
        end

      return unless diameter_key

      angle_key =
        if (angle_degrees - 90.0).abs < 1.0
          '90'
        elsif (angle_degrees - 45.0).abs < 1.0
          '45'
        end

      return unless angle_key

      @quantity_data["ELBOW_#{diameter_key}_#{angle_key}"] += 1
    end

    def add_toe_board_quantity(length)
      return unless @quantity_data
      return if length.nil? || length <= 0

      @quantity_data['TOE_BOARD'] += length.to_mm
    end

    def store_quantity_data(group)
      return unless @quantity_data

      @quantity_data.each do |key, value|
        group.set_attribute(BOM_DICTIONARY, key, value)
      end
      group.set_attribute(BOM_DICTIONARY, 'VERSION', 6)
    end

    def pipe_weight_kg(length_mm, od_mm, thickness_mm)
      id_mm = od_mm - (2.0 * thickness_mm)
      area_mm2 = Math::PI * (od_mm**2 - id_mm**2) / 4.0
      area_mm2 * length_mm * SPPB_DENSITY
    end

    # 환봉(SOLID ROUND BAR) 중량 계산
    def round_bar_weight_kg(length_mm, diameter_mm)
      area_mm2 = Math::PI * diameter_mm**2 / 4.0
      area_mm2 * length_mm * SPPB_DENSITY
    end

    # 고정 사다리 전체 중량(kg). 부재별 개수는 create_ladder_* 의
    # 생성 로직(while 루프/floor 나눗셈)과 동일한 식으로 다시 계산하며
    # (Scale하지 않고 재계산), 재질은 안전난간과 동일(SPP(B)/Carbon
    # Steel 밀도)로 본다.
    def ladder_total_weight_kg(
      width_mm,
      platform_height_mm,
      total_height_mm,
      rung_spacing_mm,
      bracket_spacing_mm,
      has_cage,
      cage_start_mm,
      cage_end_mm,
      cage_frame_spacing_mm
    )
      weight = 0.0
      tol = TOLERANCE.to_mm

      # 수직 기둥 2본 + 하부 베이스 플레이트 2개
      weight += 2 * plate_weight_kg(total_height_mm, LADDER_POST_SIZE.to_mm, LADDER_POST_SIZE.to_mm)

      weight += 2 * plate_weight_kg(
        LADDER_FOOT_PLATE_SIZE.to_mm,
        LADDER_FOOT_PLATE_SIZE.to_mm,
        LADDER_FOOT_PLATE_THICKNESS.to_mm
      )

      # 발판(RB-ø19)
      rung_count = (platform_height_mm / rung_spacing_mm).floor
      weight += rung_count * round_bar_weight_kg(width_mm, LADDER_RUNG_DIAMETER.to_mm)

      # 벽 브라켓(사각 50x50, 레벨당 좌우 2개)
      bracket_levels = 0
      z = LADDER_LOWEST_BRACKET_HEIGHT.to_mm

      while z <= total_height_mm + tol
        bracket_levels += 1
        z += bracket_spacing_mm
      end

      weight += bracket_levels * 2 * plate_weight_kg(
        LADDER_WALL_OFFSET.to_mm,
        LADDER_BRACKET_SIZE.to_mm,
        LADDER_BRACKET_SIZE.to_mm
      )

      # 상부 보조 발판(6t 평판)
      weight += plate_weight_kg(
        width_mm,
        LADDER_TOP_PLATFORM_DEPTH.to_mm,
        LADDER_TOP_PLATFORM_THICKNESS.to_mm
      )

      if has_cage && (cage_end_mm - cage_start_mm > tol)
        u_path_length_mm = (2 * LADDER_CAGE_STRAIGHT.to_mm) + (Math::PI * LADDER_CAGE_RADIUS.to_mm)

        frame_count = 0
        fz = cage_start_mm

        while fz < cage_end_mm - tol
          frame_count += 1
          fz += cage_frame_spacing_mm
        end

        frame_count += 1 # 사다리 최상단 프레임

        weight += frame_count * plate_weight_kg(
          u_path_length_mm,
          LADDER_CAGE_FRAME_HEIGHT.to_mm,
          LADDER_CAGE_FRAME_THICKNESS.to_mm
        )

        segments = [(u_path_length_mm / LADDER_CAGE_STANCHION_SPACING.to_mm).round, 2].max
        stanchion_count = segments + 1
        cage_height_mm = cage_end_mm - cage_start_mm

        weight += stanchion_count * round_bar_weight_kg(cage_height_mm, LADDER_CAGE_STANCHION_DIAMETER.to_mm)
      end

      weight
    end

    def pipe_paint_area_m2(length_mm, od_mm)
      Math::PI * od_mm * length_mm / 1_000_000.0
    end

    def plate_weight_kg(length_mm, width_mm, thickness_mm)
      length_mm * width_mm * thickness_mm * SPPB_DENSITY
    end

    def plate_paint_area_m2(length_mm, width_mm, thickness_mm)
      # 판재의 앞/뒤면 + 상/하면 + 양 끝단 전체 외표면적
      area_mm2 =
        2.0 * length_mm * width_mm +
        2.0 * length_mm * thickness_mm +
        2.0 * width_mm * thickness_mm
      area_mm2 / 1_000_000.0
    end

    def purchase_count_6m(length_mm)
      (length_mm / 6000.0).ceil
    end

    def format_number(value, digits = 2)
      format("%.#{digits}f", value)
    end

    def selected_bom_groups
      Sketchup.active_model.selection.grep(Sketchup::Group).select do |group|
        group.name == 'FINAL_SAFETY_RAILING' ||
          group.name == LADDER_GROUP_NAME ||
          group.name == CHECKER_PLATE_GROUP_NAME ||
          !group.get_attribute(BOM_DICTIONARY, 'VERSION').nil?
      end
    end

    # 그룹에 기록된 물량 데이터 종류를 판별한다.
    # TYPE 속성이 있으면 그대로 쓰고(고정 사다리/체크플레이트),
    # 없으면 VERSION 속성 유무로 구버전 안전난간 여부를 판단한다.
    # 둘 다 없으면 물량 데이터가 없는 것으로 보고 nil을 반환한다.
    def group_bom_type(group)
      explicit_type = group.get_attribute(BOM_DICTIONARY, 'TYPE')
      return explicit_type if explicit_type

      return 'RAILING' unless group.get_attribute(BOM_DICTIONARY, 'VERSION').nil?

      nil
    end

    # 선택된 그룹들의 물량을 종류별로 합산한다.
    # 반환값: [groups, has_railing, railing_totals, ladder_rows,
    #          checker_total_weight, checker_count, missing]
    # 선택된 그룹이 없으면 nil
    def gather_quantity_totals
      groups = selected_bom_groups

      return nil if groups.empty?

      railing_totals = {
        'PIPE_42' => 0.0,
        'PIPE_19' => 0.0,
        'TOE_BOARD' => 0.0,
        'ELBOW_42_90' => 0,
        'ELBOW_42_45' => 0,
        'ELBOW_19_90' => 0,
        'ELBOW_19_45' => 0
      }

      has_railing = false
      ladder_rows = []
      checker_total_weight = 0.0
      checker_count = 0
      missing = []

      groups.each do |group|
        case group_bom_type(group)
        when 'RAILING'
          has_railing = true

          railing_totals.each_key do |key|
            railing_totals[key] += group.get_attribute(BOM_DICTIONARY, key, 0.0).to_f
          end
        when 'LADDER'
          ladder_rows << {
            height_mm: group.get_attribute(BOM_DICTIONARY, 'TOTAL_HEIGHT_MM', 0.0).to_f,
            weight_kg: group.get_attribute(BOM_DICTIONARY, 'WEIGHT_KG', 0.0).to_f
          }
        when 'CHECKER_PLATE'
          checker_total_weight += group.get_attribute(BOM_DICTIONARY, 'WEIGHT_KG', 0.0).to_f
          checker_count += 1
        else
          missing << group
        end
      end

      [groups, has_railing, railing_totals, ladder_rows, checker_total_weight, checker_count, missing]
    end

    # 물량표에 표시할 행 데이터를 만든다.
    # 파이프/판재 행은 length_m·weight_kg·area_m2·count_6m을 사용하고
    # 엘보 행은 qty(EA)와 규격별 단위중량으로 계산한 weight_kg를 사용한다
    # (length_m·area_m2·count_6m은 nil → 표에서 '-' 로 표시).
    # 고정 사다리/체크플레이트 행은 weight_kg만 채우고 나머지는 nil로
    # 두며, 고정 사다리의 전체 높이는 spec 칸에 표시한다.
    def build_quantity_rows(
      has_railing,
      railing_totals,
      ladder_rows = [],
      checker_total_weight = 0.0,
      checker_count = 0
    )
      rows = []

      if has_railing
        pipe42_len = railing_totals['PIPE_42']
        pipe19_len = railing_totals['PIPE_19']
        toe_len    = railing_totals['TOE_BOARD']

        elbow_42_90_qty = railing_totals['ELBOW_42_90'].to_i
        elbow_42_45_qty = railing_totals['ELBOW_42_45'].to_i
        elbow_19_90_qty = railing_totals['ELBOW_19_90'].to_i
        elbow_19_45_qty = railing_totals['ELBOW_19_45'].to_i

        rows.concat(
          [
            {
              name: '상부난간 + 기둥',
              spec: 'SPP(B) PIPE 42.7×3.5t (32A)',
              length_m: pipe42_len / 1000.0,
              weight_kg: pipe_weight_kg(pipe42_len, PIPE_42_OD, PIPE_42_T),
              area_m2: pipe_paint_area_m2(pipe42_len, PIPE_42_OD),
              count_6m: purchase_count_6m(pipe42_len),
              qty: nil
            },
            {
              name: '중간 + 하부난간',
              spec: 'Ø19 Carbon Steel ROUND BAR',
              length_m: pipe19_len / 1000.0,
              weight_kg: round_bar_weight_kg(pipe19_len, PIPE_19_OD),
              area_m2: pipe_paint_area_m2(pipe19_len, PIPE_19_OD),
              count_6m: purchase_count_6m(pipe19_len),
              qty: nil
            },
            {
              name: '발끝막이판',
              spec: 'Carbon Steel PL 100×6t',
              length_m: toe_len / 1000.0,
              weight_kg: plate_weight_kg(toe_len, TOE_BOARD_WIDTH_MM, TOE_BOARD_T_MM),
              area_m2: plate_paint_area_m2(toe_len, TOE_BOARD_WIDTH_MM, TOE_BOARD_T_MM),
              count_6m: purchase_count_6m(toe_len),
              qty: nil
            },
            {
              name: '엘보 90°',
              spec: 'Ø42.7 SPP(B) 32A',
              length_m: nil,
              weight_kg: elbow_42_90_qty * ELBOW_WEIGHT_42_90,
              area_m2: nil, count_6m: nil,
              qty: elbow_42_90_qty
            },
            {
              name: '엘보 45°',
              spec: 'Ø42.7 SPP(B) 32A',
              length_m: nil,
              weight_kg: elbow_42_45_qty * ELBOW_WEIGHT_42_45,
              area_m2: nil, count_6m: nil,
              qty: elbow_42_45_qty
            },
            {
              name: '엘보 90°',
              spec: 'Ø19',
              length_m: nil,
              weight_kg: elbow_19_90_qty * ELBOW_WEIGHT_19_90,
              area_m2: nil, count_6m: nil,
              qty: elbow_19_90_qty
            },
            {
              name: '엘보 45°',
              spec: 'Ø19',
              length_m: nil,
              weight_kg: elbow_19_45_qty * ELBOW_WEIGHT_19_45,
              area_m2: nil, count_6m: nil,
              qty: elbow_19_45_qty
            }
          ]
        )
      end

      ladder_rows.each_with_index do |ladder, index|
        label = ladder_rows.length > 1 ? "고정 사다리 ##{index + 1}" : '고정 사다리'

        rows << {
          name: label,
          spec: "전체높이 #{format_number(ladder[:height_mm], 0)}mm",
          length_m: nil,
          weight_kg: ladder[:weight_kg],
          area_m2: nil, count_6m: nil,
          qty: nil
        }
      end

      if checker_count.positive?
        rows << {
          name: '체크플레이트',
          spec: "Carbon Steel Checker Plate(은색) #{checker_count}개소",
          length_m: nil,
          weight_kg: checker_total_weight,
          area_m2: nil, count_6m: nil,
          qty: nil
        }
      end

      rows
    end

    def export_quantity_csv
      result = gather_quantity_totals

      if result.nil?
        UI.messagebox('물량을 산출할 안전난간·고정 사다리·체크플레이트 그룹을 선택해 주세요.')
        return
      end

      groups, has_railing, railing_totals, ladder_rows, checker_total_weight, checker_count, missing = result

      if groups.length == missing.length
        UI.messagebox('선택한 항목에 물량 데이터가 없습니다. 새 버전으로 생성한 항목을 선택해 주세요.')
        return
      end

      rows = build_quantity_rows(has_railing, railing_totals, ladder_rows, checker_total_weight, checker_count)
      total_length = rows.sum { |row| row[:length_m] || 0 }
      total_weight = rows.sum { |row| row[:weight_kg] || 0 }
      total_area   = rows.sum { |row| row[:area_m2] || 0 }
      total_qty    = rows.sum { |row| row[:qty] || 0 }

      default_name = "물량산출_#{Time.now.strftime('%Y%m%d_%H%M')}.csv"
      path = UI.savepanel('물량표 저장', nil, default_name)
      return unless path
      path += '.csv' unless File.extname(path).downcase == '.csv'

      # Excel에서 한글을 안정적으로 인식하도록 UTF-8 BOM을 사용한다.
      File.open(path, 'wb') do |file|
        file.write("\xEF\xBB\xBF")
        csv = CSV.new(file, col_sep: ',', row_sep: "\r\n")
        csv << ['물량 산출표']
        csv << ['선택 항목 수', groups.length - missing.length]
        csv << ['재질', 'SPP(B) / Carbon Steel (체크플레이트는 은색 도장)']
        csv << []
        csv << ['구분', '규격', '길이 (m)', '무게 (kg)', '표면적 (m²)', '6m 구매본수', '수량 (EA)']

        rows.each do |row|
          csv << [
            row[:name], row[:spec],
            row[:length_m] ? format_number(row[:length_m], 3) : '-',
            row[:weight_kg] ? format_number(row[:weight_kg], 2) : '-',
            row[:area_m2] ? format_number(row[:area_m2], 3) : '-',
            row[:count_6m] || '-',
            row[:qty].nil? ? '-' : row[:qty]
          ]
        end

        csv << []
        csv << [
          '합계', '',
          format_number(total_length, 3),
          format_number(total_weight, 2),
          format_number(total_area, 3),
          '-',
          total_qty
        ]
        csv << []
        csv << ['비고', '6m 구매본수는 총길이÷6m 올림값이며 절단 최적화 및 로스는 반영하지 않음']
        csv.close
      end

      if missing.any?
        UI.messagebox("CSV 저장 완료. 단, 선택한 항목 중 #{missing.length}개는 물량 데이터가 없어 제외되었습니다.\n\n#{path}")
      else
        UI.messagebox("CSV 저장 완료!\nExcel에서 바로 열 수 있습니다.\n\n#{path}")
      end
    rescue StandardError => error
      UI.messagebox("물량표 저장 중 오류가 발생했습니다.\n\n#{error.message}")
      puts error.full_message
    end

    # =========================================================
    # 기본 유틸리티
    # =========================================================

    def point_key(point)
      [
        point.x.to_f.round(5),
        point.y.to_f.round(5),
        point.z.to_f.round(5)
      ]
    end

    def move_point(point, vector, distance)
      moved_vector = vector.clone

      return point if moved_vector.length < TOLERANCE

      moved_vector.length = distance
      point.offset(moved_vector)
    end

    def unit_vector(from_point, to_point)
      vector = to_point - from_point

      return nil if vector.length < TOLERANCE

      vector.normalize!
      vector
    end

    def front_vector(segment_direction)
      horizontal = Geom::Vector3d.new(
        segment_direction.x,
        segment_direction.y,
        0
      )

      return nil if horizontal.length < TOLERANCE

      horizontal.normalize!

      front = Z_AXIS.cross(horizontal)
      front.reverse! if front_side_sign < 0
      front.normalize!

      front
    end

    def offset_point_front(point, segment_direction, distance)
      front = front_vector(segment_direction)

      return point unless front

      move_point(
        point,
        front,
        distance
      )
    end

    # =========================================================
    # 원형 파이프 및 기둥 생성
    # =========================================================

    def create_pipe(entities, start_point, vector, diameter)
      return if vector.length < TOLERANCE

      circle = entities.add_circle(
        start_point,
        vector,
        diameter / 2.0,
        CIRCLE_SEGMENTS
      )

      face = entities.add_face(circle)

      return unless face

      face.reverse! if face.normal.dot(vector) < 0
      face.pushpull(vector.length)
      add_pipe_quantity(diameter, vector.length)
    end

    def create_post(entities, point, height)
      create_pipe(
        entities,
        point,
        Geom::Vector3d.new(
          0,
          0,
          height
        ),
        POST_DIAMETER
      )
    end

    # =========================================================
    # 선택한 선들을 하나의 경로로 정렬
    #
    # 끝점(degree 1 정점)이 2개면 열린 경로,
    # 끝점이 0개면 닫힌 경로(Closed Path / Loop)로 인식한다.
    #
    # 반환값: [ordered_edges, ordered_vertices, closed]
    # 닫힌 경로일 경우 ordered_vertices는 시작 정점으로
    # 되돌아와 끝나므로 (path_points.first == path_points.last)
    # 마지막 구간과 첫 구간이 자연스럽게 하나의 코너로 처리된다.
    # =========================================================

    def build_vertex_edges(edges)
      vertex_edges = Hash.new do |hash, vertex|
        hash[vertex] = []
      end

      edges.each do |edge|
        vertex_edges[edge.start] << edge
        vertex_edges[edge.end] << edge
      end

      vertex_edges
    end

    def ordered_path(edges)
      vertex_edges = build_vertex_edges(edges)

      if vertex_edges.values.any? { |connected| connected.length > 2 }
        raise(
          '분기된 경로는 지원하지 않습니다. ' \
          '하나의 연속 경로(열린 경로 또는 닫힌 루프)만 선택해 주세요.'
        )
      end

      endpoints = vertex_edges.select do |_vertex, connected|
        connected.length == 1
      end.keys

      if endpoints.length == 2
        ordered_edges, ordered_vertices = ordered_open_path(
          vertex_edges,
          edges,
          endpoints
        )

        return [ordered_edges, ordered_vertices, false]
      end

      unless endpoints.empty?
        raise(
          '끊어지거나 여러 갈래로 나뉜 경로는 지원하지 않습니다. ' \
          '시작점과 끝점이 있는 하나의 열린 경로이거나, ' \
          '하나의 닫힌 루프를 선택해 주세요.'
        )
      end

      ordered_edges, ordered_vertices = ordered_closed_path(
        vertex_edges,
        edges
      )

      [ordered_edges, ordered_vertices, true]
    end

    # 끝점이 2개인 열린 경로(Open Path)를 순서대로 정렬한다.
    def ordered_open_path(vertex_edges, edges, endpoints)
      start_vertex = endpoints.first
      current_vertex = start_vertex
      previous_edge = nil

      ordered_edges = []
      ordered_vertices = [start_vertex]

      loop do
        candidates = vertex_edges[current_vertex].reject do |edge|
          edge == previous_edge
        end

        break if candidates.empty?

        edge = candidates.first
        ordered_edges << edge

        next_vertex =
          if edge.start == current_vertex
            edge.end
          else
            edge.start
          end

        ordered_vertices << next_vertex

        previous_edge = edge
        current_vertex = next_vertex
      end

      unless ordered_edges.length == edges.length
        raise '선이 서로 완전히 연결되어 있지 않습니다.'
      end

      [ordered_edges, ordered_vertices]
    end

    # 끝점이 없는 닫힌 경로(Closed Path / Loop)를 순서대로 정렬한다.
    # 임의의 정점에서 출발해 한쪽 방향으로만 순환하며,
    # 다시 출발 정점으로 돌아오면 종료한다.
    def ordered_closed_path(vertex_edges, edges)
      start_vertex = vertex_edges.keys.first
      first_edge = vertex_edges[start_vertex].first

      ordered_edges = [first_edge]
      ordered_vertices = [start_vertex]

      current_vertex =
        if first_edge.start == start_vertex
          first_edge.end
        else
          first_edge.start
        end

      ordered_vertices << current_vertex
      previous_edge = first_edge

      until current_vertex == start_vertex
        candidates = vertex_edges[current_vertex].reject do |edge|
          edge == previous_edge
        end

        raise '선이 서로 완전히 연결되어 있지 않습니다.' if candidates.empty?

        edge = candidates.first
        ordered_edges << edge

        next_vertex =
          if edge.start == current_vertex
            edge.end
          else
            edge.start
          end

        ordered_vertices << next_vertex

        previous_edge = edge
        current_vertex = next_vertex
      end

      unless ordered_edges.length == edges.length
        raise '선이 서로 완전히 연결되어 있지 않습니다.'
      end

      [ordered_edges, ordered_vertices]
    end

    # =========================================================
    # 코너와 엘보 계산
    # =========================================================

    def corner_data(previous_point, corner_point, next_point)
      incoming = unit_vector(
        corner_point,
        previous_point
      )

      outgoing = unit_vector(
        corner_point,
        next_point
      )

      return nil unless incoming && outgoing

      angle = incoming.angle_between(outgoing)

      return nil if angle < 1.degrees
      return nil if angle > 179.degrees

      {
        incoming: incoming,
        outgoing: outgoing,
        angle: angle
      }
    end

    def fillet_geometry(
      previous_point,
      corner_point,
      next_point,
      radius
    )
      data = corner_data(
        previous_point,
        corner_point,
        next_point
      )

      return nil unless data

      incoming = data[:incoming]
      outgoing = data[:outgoing]
      angle = data[:angle]

      tangent_distance =
        radius / Math.tan(angle / 2.0)

      maximum_trim = [
        previous_point.distance(corner_point) * 0.45,
        next_point.distance(corner_point) * 0.45
      ].min

      tangent_distance = [
        tangent_distance,
        maximum_trim
      ].min

      tangent1 = move_point(
        corner_point,
        incoming,
        tangent_distance
      )

      tangent2 = move_point(
        corner_point,
        outgoing,
        tangent_distance
      )

      bisector = incoming + outgoing

      return nil if bisector.length < TOLERANCE

      bisector.normalize!

      center_distance =
        radius / Math.sin(angle / 2.0)

      center = move_point(
        corner_point,
        bisector,
        center_distance
      )

      {
        tangent1: tangent1,
        tangent2: tangent2,
        center: center,
        angle: angle
      }
    end

    def create_arc_pipe(
      entities,
      center,
      start_point,
      end_point,
      normal,
      diameter
    )
      radius_vector1 = start_point - center
      radius_vector2 = end_point - center

      return if radius_vector1.length < TOLERANCE
      return if radius_vector2.length < TOLERANCE

      sweep_angle = radius_vector1.angle_between(
        radius_vector2
      )

      return if sweep_angle < 0.5.degrees

      arc_normal = normal.clone
      arc_normal.normalize!

      cross = radius_vector1.cross(radius_vector2)

      arc_normal.reverse! if cross.dot(arc_normal) < 0

      arc_edges = entities.add_arc(
        center,
        radius_vector1,
        arc_normal,
        radius_vector1.length,
        0.degrees,
        sweep_angle,
        ELBOW_SEGMENTS
      )

      return if arc_edges.empty?

      path_start = arc_edges.first.start.position

      tangent =
        arc_edges.first.end.position -
        path_start

      return if tangent.length < TOLERANCE

      profile = entities.add_circle(
        path_start,
        tangent,
        diameter / 2.0,
        CIRCLE_SEGMENTS
      )

      face = entities.add_face(profile)

      return unless face

      face.reverse! if face.normal.dot(tangent) < 0
      face.followme(arc_edges)
      add_pipe_quantity(diameter, radius_vector1.length * sweep_angle)
    end

    # =========================================================
    # 상부 난간 양 끝 수직 90도 엘보
    #
    # 닫힌 경로(Closed Path)는 시작/끝이 없으므로 호출하지 않는다.
    # =========================================================

def create_vertical_end_elbow(
  entities,
  post_point,
  path_direction,
  is_start,
  top_rail_height
)
  direction = path_direction.clone

  return if direction.length < TOLERANCE

  direction.normalize!

  # 시작점은 경로 진행 방향,
  # 끝점은 경로 진행 방향 반대쪽
  elbow_direction = direction.clone
  elbow_direction.reverse! unless is_start

  horizontal_length = Math.sqrt(
    direction.x**2 +
    direction.y**2
  )

  # Z값이 변하면 경사구간으로 판단
  is_sloped =
    horizontal_length > TOLERANCE &&
    direction.z.abs > TOLERANCE

  # 경사구간은 45도 엘보
  # 수평구간은 90도 엘보
  elbow_angle =
    if is_sloped
      45.degrees
    else
      90.degrees
    end

  # 경사구간은 롱 엘보 반지름 150mm
  # 수평구간은 기존 반지름 사용
  elbow_radius =
    if is_sloped
      120.mm
    else
      TOP_END_ELBOW_RADIUS
    end

  # 경사 엘보만 기존보다 Z축으로 50mm 위에 생성
  elbow_z_offset =
    if is_sloped
      60.mm
    else
      0.mm
    end

  horizontal_direction = Geom::Vector3d.new(
    elbow_direction.x,
    elbow_direction.y,
    0
  )

  return if horizontal_direction.length < TOLERANCE

  horizontal_direction.normalize!

  # XY평면 기준으로 원호 방향 반전
  plane_normal =
    Z_AXIS.cross(horizontal_direction)

  return if plane_normal.length < TOLERANCE

  plane_normal.normalize!

  vertical_start = Geom::Point3d.new(
    post_point.x,
    post_point.y,
    post_point.z +
      top_rail_height -
      elbow_radius +
      elbow_z_offset
  )

  center = move_point(
    vertical_start,
    horizontal_direction,
    elbow_radius
  )

  start_radius_vector =
    vertical_start - center

  arc_edges = entities.add_arc(
    center,
    start_radius_vector,
    plane_normal,
    elbow_radius,
    0.degrees,
    elbow_angle,
    ELBOW_SEGMENTS
  )

  return if arc_edges.nil?
  return if arc_edges.empty?

  path_start =
    arc_edges.first.start.position

  tangent =
    arc_edges.first.end.position -
    path_start

  return if tangent.length < TOLERANCE

  profile = entities.add_circle(
    path_start,
    tangent,
    TOP_RAIL_DIAMETER / 2.0,
    CIRCLE_SEGMENTS
  )

  face = entities.add_face(profile)

  return unless face

  face.reverse! if face.normal.dot(tangent) < 0
  face.followme(arc_edges)
  add_pipe_quantity(TOP_RAIL_DIAMETER, elbow_radius * elbow_angle)
  add_elbow_quantity(TOP_RAIL_DIAMETER, elbow_angle * 180.0 / Math::PI)
end

    # =========================================================
    # 연속 가로난간 생성
    #
    # 하부·중간 난간:
    # 기준선 앞쪽 20mm
    #
    # 상부 난간:
    # 기준선 위에 생성
    # 열린 경로는 전체 시작·끝에서 58mm 단축
    # 닫힌 경로는 시작·끝이 없으므로 단축하지 않고
    # 마지막 구간과 첫 구간을 코너로 연결한다.
    # =========================================================

    def create_continuous_rail(
      entities,
      path_points,
      height,
      diameter,
      front_offset,
      end_trim = 0.mm,
      closed = false
    )
      segment_points = []

      (0...(path_points.length - 1)).each do |index|
        point1 = path_points[index]
        point2 = path_points[index + 1]

        direction = unit_vector(
          point1,
          point2
        )

        next unless direction

        if front_offset.zero?
          segment_points << [
            point1.offset(Z_AXIS, height),
            point2.offset(Z_AXIS, height)
          ]
        else
          offset1 = offset_point_front(
            point1,
            direction,
            front_offset
          )

          offset2 = offset_point_front(
            point2,
            direction,
            front_offset
          )

          segment_points << [
            offset1.offset(Z_AXIS, height),
            offset2.offset(Z_AXIS, height)
          ]
        end
      end

# 전체 경로 시작·끝에서만 난간을 줄인다. (닫힌 경로는 생략)
# 수평 끝단은 기존 58mm 단축.
# 경사 끝단은 20mm 덜 단축하여 난간을 20mm 연장한다.
if end_trim > 0 && !closed && !segment_points.empty?
  first_segment = segment_points.first

  first_direction = unit_vector(
    first_segment[0],
    first_segment[1]
  )

  if first_direction
    start_is_sloped =
      first_direction.z.abs > TOLERANCE

    start_trim =
      if start_is_sloped
        [end_trim - 20.mm, 0.mm].max
      else
        end_trim
      end

    if first_segment[0].distance(first_segment[1]) > start_trim
      first_segment[0] = move_point(
        first_segment[0],
        first_direction,
        start_trim
      )
    end
  end

  last_segment = segment_points.last

  last_direction = unit_vector(
    last_segment[0],
    last_segment[1]
  )

  if last_direction
    end_is_sloped =
      last_direction.z.abs > TOLERANCE

    final_end_trim =
      if end_is_sloped
        [end_trim - 20.mm, 0.mm].max
      else
        end_trim
      end

    if last_segment[0].distance(last_segment[1]) > final_end_trim
      reverse_direction =
        last_direction.clone

      reverse_direction.reverse!

      last_segment[1] = move_point(
        last_segment[1],
        reverse_direction,
        final_end_trim
      )
    end
  end
end

      trims = {}
      elbows = []

      # 내부 코너: (index-1, index) 쌍마다 처리.
      # 닫힌 경로는 마지막 구간과 첫 구간(segment_points.length-1, 0)도
      # 하나의 코너로 추가해 루프를 자연스럽게 연결한다.
      joints = (1...segment_points.length).map do |index|
        [index - 1, index]
      end

      if closed && segment_points.length > 1
        joints << [segment_points.length - 1, 0]
      end

      joints.each do |previous_index, next_index|
        previous_segment =
          segment_points[previous_index]

        next_segment =
          segment_points[next_index]

        previous_start =
          previous_segment[0]

        previous_end =
          previous_segment[1]

        next_start =
          next_segment[0]

        next_end =
          next_segment[1]

        # ---------------------------------------------------------
        # 두 구간이 사실상 같은 직선(수평선 두 개가 이어진 경우 등)이면
        # Geom.intersect_line_line은 두 직선이 완전히 평행하지 않는 한
        # 아주 멀리 떨어진 엉뚱한 교차점을 반환할 수 있다. 그 교차점을
        # 코너로 사용하면 각도 계산이 잘못되어 코너 필렛이 깨지고,
        # 결과적으로 그 구간의 난간이 생성되지 않는 것처럼 보인다.
        #
        # 두 구간 자체의 진행방향 각도가 0(같은 방향)에 가까우면
        # 같은 선으로 보고 코너 처리를 생략, 원래 구간 그대로 이어붙인다.
        # ---------------------------------------------------------
        previous_direction =
          unit_vector(previous_start, previous_end)

        next_direction =
          unit_vector(next_start, next_end)

        if previous_direction &&
           next_direction &&
           previous_direction.angle_between(next_direction) < 1.degrees

          next
        end

        intersection = Geom.intersect_line_line(
          [
            previous_start,
            previous_end - previous_start
          ],
          [
            next_start,
            next_end - next_start
          ]
        )

        corner =
          intersection ||
          Geom.linear_combination(
            0.5,
            previous_end,
            0.5,
            next_start
          )

        elbow_radius = [
          diameter * 1.5,
          30.mm
        ].max

        geometry = fillet_geometry(
          previous_start,
          corner,
          next_end,
          elbow_radius
        )

        next unless geometry

        # ---------------------------------------------------------
        # BOM: 상부난간 내부 꺾임부의 실제 방향전환각으로 ELBOW 수량 산출
        #
        # fillet_geometry의 angle은 코너에서 '이전점 방향'과 '다음점 방향'의
        # 끼인각이므로 실제 배관 진행 방향의 꺾임각(deflection)은
        #   180° - angle
        # 이다.
        # 예) 직각 코너: angle=90°  -> deflection=90°  -> 90° ELBOW
        #     수평↔45°경사: angle=135° -> deflection=45° -> 45° ELBOW
        # ---------------------------------------------------------
        corner_angle_deg = geometry[:angle] * 180.0 / Math::PI
        deflection_deg = 180.0 - corner_angle_deg

        # SketchUp 모델링 오차를 감안해 ±3° 범위에서 표준 엘보로 분류한다.
        # Ø42.7과 Ø19를 지름별로 따로 집계한다.
        if (deflection_deg - 90.0).abs <= 3.0
          add_elbow_quantity(diameter, 90.0)
        elsif (deflection_deg - 45.0).abs <= 3.0
          add_elbow_quantity(diameter, 45.0)
        end

        trims[
          [previous_index, :end]
        ] = geometry[:tangent1]

        trims[
          [next_index, :start]
        ] = geometry[:tangent2]

        plane_normal = (
          geometry[:tangent1] -
          geometry[:center]
        ).cross(
          geometry[:tangent2] -
          geometry[:center]
        )

        next if plane_normal.length < TOLERANCE

        elbows << {
          center: geometry[:center],
          start: geometry[:tangent1],
          end: geometry[:tangent2],
          normal: plane_normal
        }
      end

      segment_points.each_with_index do |segment, index|
        start_point =
          trims[[index, :start]] ||
          segment[0]

        end_point =
          trims[[index, :end]] ||
          segment[1]

        create_pipe(
          entities,
          start_point,
          end_point - start_point,
          diameter
        )
      end

      elbows.each do |elbow|
        create_arc_pipe(
          entities,
          elbow[:center],
          elbow[:start],
          elbow[:end],
          elbow[:normal],
          diameter
        )
      end
    end

    # =========================================================
    # 기둥 배치
    #
    # 모서리 양쪽으로 250mm 이격
    # 일반 구간은 최대 1100mm 간격
    # 코너 사이 구간이 POST_OMIT_LIMIT(300mm) 이하로 아주 짧으면
    # 기둥을 아예 설치하지 않는다.
    # 코너 사이 구간이 SHORT_CORNER_LIMIT(500mm) 이하로 짧으면
    # 기둥 2개 대신 구간 정중앙에 1개만 세운다.
    #
    # 위 조건들을 벗어난 일반 구간이라도, 일정 간격으로 기둥을
    # 배치하다 보면 마지막 중간 기둥이 모서리(코너/끝단) 기둥과
    # SHORT_CORNER_LIMIT(500mm) 이하로 가깝게 남는 경우가 있다.
    # 이때는 모서리에 더 가까운 그 마지막 기둥을 제거하고, 남은
    # 구간 정중앙에 기둥을 재배치하여 간격 기준(500mm 이상,
    # POST_SPACING 이하)을 다시 만족시킨다.
    #
    # 닫힌 경로는 시작·끝이 없으므로 모든 구간의 양쪽 끝을
    # 코너로 취급하고, 끝단 기둥 높이 보정(END_POST_HEIGHT_DIFF)도
    # 적용하지 않는다.
    # =========================================================

def create_posts_for_path(
  entities,
  path_points,
  overall_height,
  closed
)
  post_map = {}
  segment_count = path_points.length - 1

  (0...segment_count).each do |index|
    raw_start = path_points[index]
    raw_end = path_points[index + 1]

    direction = unit_vector(
      raw_start,
      raw_end
    )

    next unless direction

    raw_segment_length =
      raw_start.distance(raw_end)

    start_is_corner = closed || index > 0

    end_is_corner =
      closed || index < segment_count - 1

    # =====================================================
    # 양쪽이 모두 모서리이고 거리가 아주 짧은 구간(POST_OMIT_LIMIT 이하)
    #
    # 기둥을 세울 공간 자체가 부족하므로 기둥을 설치하지 않는다.
    # =====================================================

    if start_is_corner &&
       end_is_corner &&
       raw_segment_length <= POST_OMIT_LIMIT

      next
    end

    # =====================================================
    # 양쪽이 모두 모서리이고 거리가 짧은 구간(SHORT_CORNER_LIMIT 이하)
    #
    # 모서리에서 각각 250mm 이격하면 위치가 서로 넘어가므로
    # 구간 중앙에 기둥 하나만 설치한다.
    #
    # 500mm 구간 → 250mm 위치
    # 400mm 구간 → 200mm 위치
    # =====================================================

    if start_is_corner &&
       end_is_corner &&
       raw_segment_length <= SHORT_CORNER_LIMIT

      middle_point = Geom.linear_combination(
        0.5,
        raw_start,
        0.5,
        raw_end
      )

      post_map[
        point_key(middle_point)
      ] = {
        point: middle_point,
        height: overall_height
      }

      next
    end

    # =====================================================
    # 일반 구간
    # 모서리에서는 기존처럼 250mm 이격
    # =====================================================

    start_point =
      if start_is_corner
        move_point(
          raw_start,
          direction,
          CORNER_POST_OFFSET
        )
      else
        raw_start
      end

    reverse_direction =
      direction.clone

    reverse_direction.reverse!

    end_point =
      if end_is_corner
        move_point(
          raw_end,
          reverse_direction,
          CORNER_POST_OFFSET
        )
      else
        raw_end
      end

    segment_length =
      start_point.distance(end_point)

    next if segment_length < TOLERANCE

    start_height =
      if !closed && index.zero?
        overall_height - END_POST_HEIGHT_DIFF
      else
        overall_height
      end

    end_height =
      if !closed && index == segment_count - 1
        overall_height - END_POST_HEIGHT_DIFF
      else
        overall_height
      end

    post_map[
      point_key(start_point)
    ] = {
      point: start_point,
      height: start_height
    }

    post_map[
      point_key(end_point)
    ] = {
      point: end_point,
      height: end_height
    }

    # =====================================================
    # 일반 구간 중간 기둥
    # 최대 1,100mm 간격
    # =====================================================

    interior_distances = []
    distance = POST_SPACING

    while distance <
          segment_length - TOLERANCE

      interior_distances << distance

      distance += POST_SPACING
    end

    # =====================================================
    # 코너/끝단 근처 기둥 간격 보정
    #
    # POST_SPACING 간격으로 기둥을 순서대로 배치하면, 마지막
    # 중간 기둥과 모서리(코너 또는 끝단) 기둥 사이에 나머지
    # 구간이 SHORT_CORNER_LIMIT(500mm) 이하로 짧게 남을 수 있다.
    #
    # 이 경우 모서리에 더 가까운 마지막 중간 기둥을 제거하고,
    # 그 앞 기둥(또는 시작점) ~ 모서리 사이 남은 구간의 정중앙에
    # 기둥을 다시 배치한다. 이렇게 재배치하면 두 구간 모두
    # SHORT_CORNER_LIMIT 이하로 짧아지지 않으면서, 최대 간격
    # (POST_SPACING) 기준도 넘지 않는다.
    # =====================================================

    unless interior_distances.empty?
      tail_gap = segment_length - interior_distances.last

      if tail_gap <= SHORT_CORNER_LIMIT
        interior_distances.pop

        previous_distance =
          interior_distances.last || 0.mm

        interior_distances << (
          (previous_distance + segment_length) / 2.0
        )
      end
    end

    interior_distances.each do |interior_distance|
      point = move_point(
        start_point,
        direction,
        interior_distance
      )

      post_map[
        point_key(point)
      ] = {
        point: point,
        height: overall_height
      }
    end
  end

  post_map.each_value do |data|
    create_post(
      entities,
      data[:point],
      data[:height]
    )
  end
end

    # =========================================================
    # 발끝막이판 한 구간 생성
    #
    # 높이 100mm
    # 두께 6mm
    # 지면에서 5mm 띄움
    # 기준선 앞쪽 20mm
    # =========================================================

    def create_toe_board_segment(
      entities,
      start_point,
      end_point
    )
      direction = unit_vector(
        start_point,
        end_point
      )

      return unless direction

      front = front_vector(direction)

      return unless front

      center_start = offset_point_front(
        start_point,
        direction,
        TOE_BOARD_OFFSET
      )

      center_end = offset_point_front(
        end_point,
        direction,
        TOE_BOARD_OFFSET
      )

      thickness_vector =
        front.clone

      thickness_vector.length =
        TOE_BOARD_THICKNESS / 2.0

      bottom_vector = Geom::Vector3d.new(
        0,
        0,
        TOE_BOARD_BOTTOM
      )

      top_vector = Geom::Vector3d.new(
        0,
        0,
        TOE_BOARD_BOTTOM +
          TOE_BOARD_HEIGHT
      )

      p1 =
        center_start +
        bottom_vector +
        thickness_vector

      p2 =
        center_start +
        bottom_vector -
        thickness_vector

      p3 =
        center_start +
        top_vector -
        thickness_vector

      p4 =
        center_start +
        top_vector +
        thickness_vector

      p5 =
        center_end +
        bottom_vector +
        thickness_vector

      p6 =
        center_end +
        bottom_vector -
        thickness_vector

      p7 =
        center_end +
        top_vector -
        thickness_vector

      p8 =
        center_end +
        top_vector +
        thickness_vector

      entities.add_face(
        p1,
        p5,
        p8,
        p4
      )

      entities.add_face(
        p2,
        p3,
        p7,
        p6
      )

      entities.add_face(
        p4,
        p8,
        p7,
        p3
      )

      entities.add_face(
        p1,
        p2,
        p6,
        p5
      )

      entities.add_face(
        p1,
        p4,
        p3,
        p2
      )

      entities.add_face(
        p5,
        p6,
        p7,
        p8
      )

      add_toe_board_quantity(center_start.distance(center_end))
    end

    # =========================================================
    # 발끝막이판 모서리 방향 판별
    #
    # front_side_sign으로 정한 앞쪽 방향으로 꺾이면 안쪽,
    # 반대 방향으로 꺾이면 바깥쪽으로 판단
    # =========================================================

    def inside_corner?(
      previous_direction,
      next_direction
    )
      previous_horizontal =
        Geom::Vector3d.new(
          previous_direction.x,
          previous_direction.y,
          0
        )

      next_horizontal =
        Geom::Vector3d.new(
          next_direction.x,
          next_direction.y,
          0
        )

      return false if previous_horizontal.length < TOLERANCE
      return false if next_horizontal.length < TOLERANCE

      previous_horizontal.normalize!
      next_horizontal.normalize!

      turn_value = previous_horizontal.cross(
        next_horizontal
      ).dot(Z_AXIS)

      turn_value * front_side_sign > 0
    end

    # =========================================================
    # 발끝막이판 구간 전환(코너) 처리
    #
    # 수평 → 경사 / 경사 → 수평: 경사 시작·종료 기둥(250mm 위치)을
    # 수평면에 투영해 수평 발끝막이판을 연장하거나 시작점을 옮긴다.
    # 수평 → 수평: 안쪽 모서리는 17mm 단축, 바깥쪽 모서리는 23mm 연장한다.
    #
    # 열린 경로의 내부 코너, 닫힌 경로의 모든 코너(마지막-첫 구간
    # 포함)에 동일하게 사용한다.
    # =========================================================

    def apply_toe_board_transition(
      previous_segment,
      next_segment,
      segments
    )
      previous_horizontal =
        previous_segment[:horizontal]

      next_horizontal =
        next_segment[:horizontal]

      # =====================================================
      # 수평 → 경사
      #
      # 경사 시작 후 첫 기둥은 경사선을 따라 250mm 위치.
      # 그 기둥 위치를 수평면에 투영해 수평 발끝막이판을 연장한다.
      # =====================================================

      if previous_horizontal && !next_horizontal
        corner_point = next_segment[:start]

        slope_post_point = move_point(
          corner_point,
          next_segment[:direction],
          TOE_BOARD_SLOPE_TRANSITION_OFFSET
        )

        horizontal_end_point = Geom::Point3d.new(
          slope_post_point.x,
          slope_post_point.y,
          corner_point.z
        )

        # 수평 발끝막이판을 별도 연장구간으로 저장
        segments << {
          start: corner_point.clone,
          end: horizontal_end_point,
          direction: unit_vector(
            corner_point,
            horizontal_end_point
          ),
          horizontal: true,
          extension: true
        }

        return
      end

      # =====================================================
      # 경사 → 수평
      #
      # 경사의 마지막 기둥 위치를 수평면에 투영한 지점부터
      # 수평 발끝막이판을 시작한다.
      # =====================================================

      if !previous_horizontal && next_horizontal
        corner_point = next_segment[:start]

        reverse_slope_direction =
          previous_segment[:direction].clone

        reverse_slope_direction.reverse!

        slope_post_point = move_point(
          corner_point,
          reverse_slope_direction,
          TOE_BOARD_SLOPE_TRANSITION_OFFSET
        )

        horizontal_start_point = Geom::Point3d.new(
          slope_post_point.x,
          slope_post_point.y,
          corner_point.z
        )

        # 기존 수평 발끝막이판 시작점을 투영점으로 이동
        next_segment[:start] =
          horizontal_start_point

        return
      end

      # 수평 → 수평 모서리만 기존 절단·연장 규칙 적용
      return unless previous_horizontal &&
                    next_horizontal

      if inside_corner?(
        previous_segment[:direction],
        next_segment[:direction]
      )
        previous_reverse =
          previous_segment[:direction].clone

        previous_reverse.reverse!

        previous_segment[:end] = move_point(
          previous_segment[:end],
          previous_reverse,
          TOE_BOARD_INNER_TRIM
        )

        next_segment[:start] = move_point(
          next_segment[:start],
          next_segment[:direction],
          TOE_BOARD_INNER_TRIM
        )
      else
        previous_segment[:end] = move_point(
          previous_segment[:end],
          previous_segment[:direction],
          TOE_BOARD_OUTER_EXTEND
        )

        next_reverse =
          next_segment[:direction].clone

        next_reverse.reverse!

        next_segment[:start] = move_point(
          next_segment[:start],
          next_reverse,
          TOE_BOARD_OUTER_EXTEND
        )
      end
    end

    # =========================================================
    # 연속 발끝막이판
    #
    # 열린 경로: 전체 시작·끝 각각 60mm 단축
    # 닫힌 경로: 시작·끝이 없으므로 단축하지 않고, 마지막 구간과
    #            첫 구간 사이도 하나의 코너로 처리한다.
    # 안쪽 모서리: 양쪽 판 각각 17mm 단축
    # 바깥쪽 모서리: 양쪽 판 각각 23mm 연장
    # =========================================================
def create_continuous_toe_board(
  entities,
  path_points,
  closed = false
)
  return if path_points.length < 2

  segments = []

  (0...(path_points.length - 1)).each do |index|
    start_point = path_points[index].clone
    end_point = path_points[index + 1].clone

    direction = unit_vector(
      start_point,
      end_point
    )

    next unless direction

    is_horizontal =
      direction.z.abs < TOLERANCE

    segments << {
      start: start_point,
      end: end_point,
      direction: direction,
      horizontal: is_horizontal
    }
  end

  return if segments.empty?

  original_segment_count = segments.length

  unless closed
    # 실제 경로 시작점이 수평구간이면 60mm 단축
    first_segment = segments.first

    if first_segment[:horizontal]
      first_length = first_segment[:start].distance(
        first_segment[:end]
      )

      if first_length > TOE_BOARD_END_TRIM
        first_segment[:start] = move_point(
          first_segment[:start],
          first_segment[:direction],
          TOE_BOARD_END_TRIM
        )
      end
    end

    # 실제 경로 끝점이 수평구간이면 60mm 단축
    last_segment = segments.last

    if last_segment[:horizontal]
      last_length = last_segment[:start].distance(
        last_segment[:end]
      )

      if last_length > TOE_BOARD_END_TRIM
        reverse_last = last_segment[:direction].clone
        reverse_last.reverse!

        last_segment[:end] = move_point(
          last_segment[:end],
          reverse_last,
          TOE_BOARD_END_TRIM
        )
      end
    end
  end

  # 구간 전환 처리 (열린 경로의 내부 코너)
  (1...original_segment_count).each do |index|
    apply_toe_board_transition(
      segments[index - 1],
      segments[index],
      segments
    )
  end

  # 닫힌 경로: 마지막 구간과 첫 구간도 하나의 코너로 연결한다.
  if closed && original_segment_count > 1
    apply_toe_board_transition(
      segments[original_segment_count - 1],
      segments[0],
      segments
    )
  end

  # 수평구간과 수평 연장구간에만 발끝막이판 생성
  segments.each do |segment|
    next unless segment[:horizontal]

    direction = segment[:direction]
    next unless direction

    segment_length = segment[:start].distance(
      segment[:end]
    )

    next if segment_length < TOLERANCE

    create_toe_board_segment(
      entities,
      segment[:start],
      segment[:end]
    )
  end
end

    # =========================================================
    # 고정 사다리 (FIXED LADDER) 생성
    #
    # 선택한 기준선 1개의 시작점을 하단 기준점으로, 그 선의 수평
    # 방향을 벽면(고정면) 방향으로 삼아 수직으로 생성한다.
    # (front_vector로 계산한 전방이 사다리가 벽에서 투영되는
    # 방향이며, '방향 반전' 체크박스로 반전할 수 있다.)
    #
    # 설치 높이(H)·사다리 폭·발판 간격·브라켓 간격·Safety Cage
    # 설치 여부 및 관련 치수를 모두 사용자가 입력하며, 값이
    # 바뀌면 부재를 Scale하지 않고 모든 개수(발판·브라켓·Safety
    # Cage 프레임/수직재)를 다시 계산해 생성한다.
    # =========================================================

    def scaled_vector(vector, scalar)
      Geom::Vector3d.new(
        vector.x * scalar,
        vector.y * scalar,
        vector.z * scalar
      )
    end

    # move_point는 음수 거리를 허용하지 않으므로(Vector3d#length=
    # 가 음수를 거부) 축 방향 기준으로 음수/양수 거리를 모두
    # 다룰 수 있도록 감싼 헬퍼.
    def offset_along(point, axis_vec, signed_distance)
      return point if signed_distance.abs < TOLERANCE

      if signed_distance > 0
        move_point(point, axis_vec, signed_distance)
      else
        reversed = axis_vec.clone
        reversed.reverse!
        move_point(point, reversed, -signed_distance)
      end
    end

    # direction_vector 방향으로 axis_a(크기 size_a) x axis_b(크기
    # size_b) 사각 단면을 만들어 direction_vector 길이만큼
    # 돌출시킨다. (사다리 기둥·브라켓·발판·플레이트 공용 헬퍼)
    def create_rect_beam(
      entities,
      start_point,
      direction_vector,
      axis_a,
      size_a,
      axis_b,
      size_b
    )
      length = direction_vector.length

      return if length < TOLERANCE

      half_a = scaled_vector(axis_a, size_a / 2.0)
      half_b = scaled_vector(axis_b, size_b / 2.0)

      p1 = start_point + half_a + half_b
      p2 = start_point - half_a + half_b
      p3 = start_point - half_a - half_b
      p4 = start_point + half_a - half_b

      face = entities.add_face(p1, p2, p3, p4)

      return unless face

      face.reverse! if face.normal.dot(direction_vector) < 0
      face.pushpull(length)
    end

    # 사다리 전체 높이(H+900)가 이 값 이상이면 Safety Cage를
    # 기본 체크 상태로 보여준다 (사용자가 체크박스로 변경 가능).
    def ladder_cage_default?(height_mm)
      (height_mm.to_f + LADDER_TOP_HANDLE_HEIGHT.to_mm) >= LADDER_CAGE_AUTO_TRIGGER_HEIGHT.to_mm
    end

    # =========================================================
    # 수직 기둥(L-50x50x6t → 사각 단면 간략화) + 하부 베이스 플레이트
    # =========================================================

    def create_ladder_foot_plate(entities, point, side_vec, front_vec)
      create_rect_beam(
        entities,
        point,
        Geom::Vector3d.new(0, 0, LADDER_FOOT_PLATE_THICKNESS),
        side_vec,
        LADDER_FOOT_PLATE_SIZE,
        front_vec,
        LADDER_FOOT_PLATE_SIZE
      )
    end

    def create_ladder_post(entities, point, side_vec, front_vec, total_height)
      create_rect_beam(
        entities,
        point,
        Geom::Vector3d.new(0, 0, total_height),
        side_vec,
        LADDER_POST_SIZE,
        front_vec,
        LADDER_POST_SIZE
      )
    end

    def create_ladder_posts(entities, base_point, side_vec, front_vec, width, total_height)
      [width / 2.0, -(width / 2.0)].each do |offset|
        post_point = offset_along(base_point, side_vec, offset)

        create_ladder_foot_plate(entities, post_point, side_vec, front_vec)
        create_ladder_post(entities, post_point, side_vec, front_vec, total_height)
      end
    end

    # =========================================================
    # 발판(ROUND BAR ø19) @rung_spacing
    #
    # 상부 Platform(높이 H) 위의 손잡이 구간에는 생성하지 않는다.
    # =========================================================

    def create_ladder_rungs(entities, base_point, side_vec, width, platform_height, rung_spacing)
      return if rung_spacing < TOLERANCE

      rung_count = (platform_height / rung_spacing).floor

      (1..rung_count).each do |index|
        z = index * rung_spacing

        rung_start = offset_along(base_point, side_vec, width / 2.0).offset(Z_AXIS, z)
        rung_end = offset_along(base_point, side_vec, -(width / 2.0)).offset(Z_AXIS, z)

        create_pipe(
          entities,
          rung_start,
          rung_end - rung_start,
          LADDER_RUNG_DIAMETER
        )
      end
    end

    # =========================================================
    # 벽 고정 브라켓(L-50x50x6t → 사각 단면 간략화) @bracket_spacing
    # 최하부 LADDER_LOWEST_BRACKET_HEIGHT부터 전체 높이까지 설치
    # =========================================================

    def create_ladder_bracket_pair(entities, base_point, side_vec, front_vec, width, z)
      [width / 2.0, -(width / 2.0)].each do |offset|
        post_point = offset_along(base_point, side_vec, offset).offset(Z_AXIS, z)

        create_rect_beam(
          entities,
          post_point,
          scaled_vector(front_vec, -LADDER_WALL_OFFSET),
          Z_AXIS,
          LADDER_BRACKET_SIZE,
          side_vec,
          LADDER_BRACKET_SIZE
        )
      end
    end

    def create_ladder_brackets(
      entities,
      base_point,
      side_vec,
      front_vec,
      width,
      total_height,
      bracket_spacing,
      lowest_height
    )
      return if bracket_spacing < TOLERANCE

      z = lowest_height

      while z <= total_height + TOLERANCE
        create_ladder_bracket_pair(entities, base_point, side_vec, front_vec, width, z)
        z += bracket_spacing
      end
    end

    # =========================================================
    # 상부 보조 발판(6t 평판으로 간략화). 윗면이 설치 높이(H)에
    # 오도록, 사다리 기준면에서 전방으로 LADDER_TOP_PLATFORM_DEPTH
    # 만큼 돌출시킨다.
    # =========================================================

    def create_ladder_top_platform(entities, base_point, side_vec, front_vec, width, platform_height)
      base_at_height = base_point.offset(
        Z_AXIS,
        platform_height - LADDER_TOP_PLATFORM_THICKNESS
      )

      center = offset_along(base_at_height, front_vec, LADDER_TOP_PLATFORM_DEPTH / 2.0)

      create_rect_beam(
        entities,
        center,
        Geom::Vector3d.new(0, 0, LADDER_TOP_PLATFORM_THICKNESS),
        side_vec,
        width,
        front_vec,
        LADDER_TOP_PLATFORM_DEPTH
      )
    end

    # =========================================================
    # Safety Cage(등받이울) — U자형 평면
    #
    # 평면 경로: (side=-R, front=0) → (side=-R, front=STRAIGHT)
    # → [반원, R] → (side=+R, front=STRAIGHT) → (side=+R, front=0)
    # (R = LADDER_CAGE_RADIUS, STRAIGHT = LADDER_CAGE_STRAIGHT)
    #
    # ladder_cage_path_point(..., s)는 경로를 따라간 거리 s(호
    # 길이)에 대응하는 점을 돌려준다. 수평 프레임(FB) 스윕과
    # 수직재(RB) 배치에 공용으로 사용한다.
    # =========================================================

    def ladder_cage_path_point(base_point, side_vec, front_vec, z, s)
      half_width = LADDER_CAGE_RADIUS
      straight = LADDER_CAGE_STRAIGHT
      arc_length = Math::PI * half_width

      base_at_height = base_point.offset(Z_AXIS, z)

      if s <= straight
        point = offset_along(base_at_height, side_vec, -half_width)
        offset_along(point, front_vec, s)
      elsif s <= straight + arc_length
        arc_center = offset_along(base_at_height, front_vec, straight)
        theta = (s - straight) / half_width

        point = offset_along(arc_center, side_vec, -Math.cos(theta) * half_width)
        offset_along(point, front_vec, Math.sin(theta) * half_width)
      else
        remaining = s - straight - arc_length
        point = offset_along(base_at_height, side_vec, half_width)
        offset_along(point, front_vec, straight - remaining)
      end
    end

    def create_ladder_cage_frame(entities, base_point, side_vec, front_vec, z)
      straight = LADDER_CAGE_STRAIGHT
      arc_length = Math::PI * LADDER_CAGE_RADIUS

      point_a = ladder_cage_path_point(base_point, side_vec, front_vec, z, 0.mm)
      point_b = ladder_cage_path_point(base_point, side_vec, front_vec, z, straight)
      point_c = ladder_cage_path_point(base_point, side_vec, front_vec, z, straight + arc_length)
      point_d = ladder_cage_path_point(base_point, side_vec, front_vec, z, (2 * straight) + arc_length)

      arc_center = offset_along(base_point.offset(Z_AXIS, z), front_vec, straight)

      radius_vector1 = point_b - arc_center
      radius_vector2 = point_c - arc_center

      return if radius_vector1.length < TOLERANCE
      return if radius_vector2.length < TOLERANCE

      sweep_angle = radius_vector1.angle_between(radius_vector2)

      # 정확히 180도 호라서 cross product로는 방향을 가를 수 없어,
      # +Z 기준 90도 회전이 등받이울이 부풀어야 할 전방(front_vec)
      # 쪽을 향하는지로 호의 법선(normal)을 정한다.
      arc_normal = Z_AXIS.clone
      arc_normal.reverse! if Z_AXIS.cross(radius_vector1).dot(front_vec) <= 0

      arc_edges = entities.add_arc(
        arc_center,
        radius_vector1,
        arc_normal,
        radius_vector1.length,
        0.degrees,
        sweep_angle,
        ELBOW_SEGMENTS
      )

      return if arc_edges.empty?

      exact_b = arc_edges.first.start.position
      exact_c = arc_edges.last.end.position

      path_edges = entities.add_line(point_a, exact_b)
      path_edges += arc_edges
      path_edges += entities.add_line(exact_c, point_d)

      tangent = exact_b - point_a

      return if tangent.length < TOLERANCE

      half_height = scaled_vector(Z_AXIS, LADDER_CAGE_FRAME_HEIGHT / 2.0)
      half_thickness = scaled_vector(side_vec, LADDER_CAGE_FRAME_THICKNESS / 2.0)

      p1 = point_a + half_height + half_thickness
      p2 = point_a - half_height + half_thickness
      p3 = point_a - half_height - half_thickness
      p4 = point_a + half_height - half_thickness

      face = entities.add_face(p1, p2, p3, p4)

      return unless face

      face.reverse! if face.normal.dot(tangent) < 0
      face.followme(path_edges)
    end

    def create_ladder_cage_frames(
      entities,
      base_point,
      side_vec,
      front_vec,
      cage_start,
      cage_end,
      frame_spacing
    )
      return if cage_end - cage_start < TOLERANCE
      return if frame_spacing < TOLERANCE

      z = cage_start

      while z < cage_end - TOLERANCE
        create_ladder_cage_frame(entities, base_point, side_vec, front_vec, z)
        z += frame_spacing
      end

      create_ladder_cage_frame(entities, base_point, side_vec, front_vec, cage_end)
    end

    def create_ladder_cage_stanchions(
      entities,
      base_point,
      side_vec,
      front_vec,
      cage_start,
      cage_end
    )
      cage_height = cage_end - cage_start

      return if cage_height < TOLERANCE

      half_width = LADDER_CAGE_RADIUS
      straight = LADDER_CAGE_STRAIGHT
      arc_length = Math::PI * half_width
      total_length = (2 * straight) + arc_length

      segments = [(total_length / LADDER_CAGE_STANCHION_SPACING).round, 2].max

      (0..segments).each do |index|
        s = total_length * index / segments.to_f

        point = ladder_cage_path_point(base_point, side_vec, front_vec, cage_start, s)

        create_pipe(
          entities,
          point,
          Geom::Vector3d.new(0, 0, cage_height),
          LADDER_CAGE_STANCHION_DIAMETER
        )
      end
    end

    # 등받이울 전체: 시작 높이(cage_start)부터 사다리 최상단
    # (cage_end = 전체 높이)까지 수평 프레임 + 수직재를 설치한다.
    def create_ladder_cage(
      entities,
      base_point,
      side_vec,
      front_vec,
      cage_start,
      cage_end,
      frame_spacing
    )
      return if cage_end - cage_start < TOLERANCE

      create_ladder_cage_frames(
        entities,
        base_point,
        side_vec,
        front_vec,
        cage_start,
        cage_end,
        frame_spacing
      )

      create_ladder_cage_stanchions(
        entities,
        base_point,
        side_vec,
        front_vec,
        cage_start,
        cage_end
      )
    end

    # =========================================================
    # 고정 사다리 전체 생성
    #
    # '고정 사다리 생성' 창에서 입력한 설치 높이(H)·사다리 폭·
    # 발판 간격·브라켓 간격·Safety Cage 설치 여부/시작 높이/
    # 수평 프레임 간격과 방향 반전 여부를 받아 처리한다. 선택한
    # 선 1개의 시작점이 하단 기준점, 수평 방향이 벽면 방향이 된다.
    # =========================================================

    def create_fixed_ladder_with_params(
      height_mm,
      width_mm,
      rung_spacing_mm,
      bracket_spacing_mm,
      cage_enabled,
      cage_start_height_mm,
      cage_frame_spacing_mm,
      reverse_checked
    )
      model = Sketchup.active_model

      selected_edges = model.selection.grep(Sketchup::Edge)

      if selected_edges.length != 1
        UI.messagebox(
          '사다리 기준선을 1개만 선택해 주세요. ' \
          '선택한 선의 시작점이 사다리 하단 기준점이 되고, ' \
          '선의 수평 방향이 벽면(고정면) 방향이 됩니다.'
        )

        return false
      end

      if height_mm <= 0 || width_mm <= 0 || rung_spacing_mm <= 0 || bracket_spacing_mm <= 0
        UI.messagebox(
          '설치 높이·사다리 폭·발판 간격·브라켓 간격은 ' \
          '0mm보다 크게 입력해 주세요.'
        )

        return false
      end

      if cage_enabled && (cage_start_height_mm <= 0 || cage_frame_spacing_mm <= 0)
        UI.messagebox(
          'Safety Cage 시작 높이·수평 프레임 간격은 ' \
          '0mm보다 크게 입력해 주세요.'
        )

        return false
      end

      @front_side_sign = reverse_checked ? -1 : 1

      edge = selected_edges.first
      base_point = edge.start.position

      direction = unit_vector(
        edge.start.position,
        edge.end.position
      )

      if direction.nil?
        UI.messagebox('선택한 선의 길이가 너무 짧습니다.')
        return false
      end

      side_vec = Geom::Vector3d.new(direction.x, direction.y, 0)

      if side_vec.length < TOLERANCE
        UI.messagebox(
          '수평 성분이 있는 선을 선택해 주세요. ' \
          '(선택한 선의 수평 방향이 사다리가 붙는 벽면 방향이 됩니다.)'
        )

        return false
      end

      side_vec.normalize!

      front_vec = front_vector(direction)

      if front_vec.nil?
        UI.messagebox('선택한 선으로는 벽 방향(전방)을 계산할 수 없습니다.')
        return false
      end

      width = width_mm.mm
      rung_spacing = rung_spacing_mm.mm
      bracket_spacing = bracket_spacing_mm.mm
      cage_start = cage_start_height_mm.mm
      cage_frame_spacing = cage_frame_spacing_mm.mm

      platform_height = height_mm.mm
      total_height = platform_height + LADDER_TOP_HANDLE_HEIGHT

      has_cage = cage_enabled && (cage_start < total_height - TOLERANCE)

      model.start_operation(
        '고정 사다리 생성',
        true
      )

      begin
        group = model.active_entities.add_group
        group.name = LADDER_GROUP_NAME

        entities = group.entities

        create_ladder_posts(entities, base_point, side_vec, front_vec, width, total_height)
        create_ladder_rungs(entities, base_point, side_vec, width, platform_height, rung_spacing)

        create_ladder_brackets(
          entities,
          base_point,
          side_vec,
          front_vec,
          width,
          total_height,
          bracket_spacing,
          LADDER_LOWEST_BRACKET_HEIGHT
        )

        create_ladder_top_platform(entities, base_point, side_vec, front_vec, width, platform_height)

        if has_cage
          create_ladder_cage(
            entities,
            base_point,
            side_vec,
            front_vec,
            cage_start,
            total_height,
            cage_frame_spacing
          )
        end

        # 안전난간과 동일한 도장(노랑 RGB 255,204,0)
        group.material = railing_paint_material(model)

        weight_kg = ladder_total_weight_kg(
          width.to_mm,
          platform_height.to_mm,
          total_height.to_mm,
          rung_spacing.to_mm,
          bracket_spacing.to_mm,
          has_cage,
          cage_start.to_mm,
          total_height.to_mm,
          cage_frame_spacing.to_mm
        )

        group.set_attribute(BOM_DICTIONARY, 'TYPE', 'LADDER')
        group.set_attribute(BOM_DICTIONARY, 'VERSION', 1)
        group.set_attribute(BOM_DICTIONARY, 'TOTAL_HEIGHT_MM', total_height.to_mm)
        group.set_attribute(BOM_DICTIONARY, 'WEIGHT_KG', weight_kg)

        model.commit_operation

        model.selection.clear
        model.selection.add(group)
        model.active_view.zoom(group)

        cage_text =
          if has_cage
            "설치함 (#{format_number(cage_start.to_mm, 0)}mm ~ " \
            "#{format_number(total_height.to_mm, 0)}mm 구간)"
          else
            '미설치'
          end

        UI.messagebox(
          "고정 사다리 생성 완료\n\n" \
          "설치 높이(H): #{format_number(height_mm, 0)}mm\n" \
          "전체 높이(H+900): #{format_number(total_height.to_mm, 0)}mm\n" \
          "사다리 폭: #{format_number(width_mm, 0)}mm\n" \
          "발판(RB-ø19 @#{format_number(rung_spacing_mm, 0)}mm): " \
          "#{(platform_height / rung_spacing).floor}개\n" \
          "벽 브라켓(@#{format_number(bracket_spacing_mm, 0)}mm, " \
          "최하부 #{format_number(LADDER_LOWEST_BRACKET_HEIGHT.to_mm, 0)}mm부터)\n" \
          "Safety Cage: #{cage_text}\n" \
          "중량(물량 산출용): #{format_number(weight_kg, 2)} kg"
        )

        true
      rescue StandardError => error
        model.abort_operation

        UI.messagebox(
          "고정 사다리 생성 중 오류가 발생했습니다.\n\n#{error.message}"
        )

        puts error.full_message

        false
      end
    end

    # =========================================================
    # 안전난간 도장 색상 (RGB 255,204,0 / 노랑)
    #
    # 모델 내 재질을 재사용하고, 없으면 새로 만든다.
    # 그룹에 재질을 지정하면 별도 재질이 없는 하위 지오메트리가
    # 이 색으로 표시된다.
    # =========================================================

    def railing_paint_material(model)
      material = model.materials[RAIL_MATERIAL_NAME]
      material ||= model.materials.add(RAIL_MATERIAL_NAME)
      material.color = Sketchup::Color.new(*RAIL_PAINT_COLOR)
      material
    end

    # =========================================================
    # 체크 플레이트 재질 (은색 + 무늬 텍스처)
    #
    # 텍스처 파일 로드에 실패하면 은색 단색으로 대체한다.
    # =========================================================

    def checker_plate_paint_material(model)
      material = model.materials[CHECKER_PLATE_MATERIAL_NAME]
      return material if material

      material = model.materials.add(CHECKER_PLATE_MATERIAL_NAME)

      begin
        material.texture = checker_plate_texture_path
        material.texture.width = CHECKER_PLATE_TEXTURE_TILE_SIZE
      rescue StandardError
        material.color = Sketchup::Color.new(*CHECKER_PLATE_COLOR)
      end

      material
    end

    # =========================================================
    # 안전난간 전체 생성
    #
    # '핸드레일 생성' 창에서 입력한 높이(mm) / 중간난간대 갯수 /
    # 방향 반전 여부를 그대로 받아 처리한다.
    #
    # 선택한 선이 열린 경로(시작·끝이 있는 경로)이든
    # 닫힌 경로(Closed Path / Loop)이든 모두 처리한다.
    # =========================================================

    def create_railing_with_params(overall_height_mm, rail_count, reverse_checked)
      model = Sketchup.active_model

      selected_edges =
        model.selection.grep(
          Sketchup::Edge
        )

      if selected_edges.empty?
        UI.messagebox(
          '난간 경로로 사용할 연결된 선을 선택해 주세요.'
        )

        return false
      end

      if overall_height_mm <= 0
        UI.messagebox('전체 난간 높이는 0mm보다 크게 입력해 주세요.')
        return false
      end

      @front_side_sign = reverse_checked ? -1 : 1

      overall_height = overall_height_mm.mm
      intermediate_heights = intermediate_rail_heights(overall_height, rail_count)

      model.start_operation(
        '최종 안전난간 생성',
        true
      )

      begin
        _ordered_edges,
        ordered_vertices,
        closed_path =
          ordered_path(
            selected_edges
          )

        path_points =
          ordered_vertices.map(
            &:position
          )

        reset_quantity_data

        group =
          model.active_entities.add_group

        group.name =
          'FINAL_SAFETY_RAILING'

        entities =
          group.entities

        # 기둥 생성
        create_posts_for_path(
          entities,
          path_points,
          overall_height,
          closed_path
        )

        # 중앙 가로난간
        # 사용자가 지정(또는 자동 계산)한 개수만큼 등간격 배치
        # 기준선 앞 20mm / 기존 Ø19 규격 유지
        intermediate_heights.each do |rail_height|
          create_continuous_rail(
            entities,
            path_points,
            rail_height,
            MIDDLE_RAIL_DIAMETER,
            LOWER_MIDDLE_OFFSET,
            0.mm,
            closed_path
          )
        end

        # 상부 가로난간
        # 기준선 중심
        # 열린 경로는 전체 시작·끝에서 각각 58mm 단축
        # 닫힌 경로는 단축 없이 루프로 연결
        create_continuous_rail(
          entities,
          path_points,
          overall_height,
          TOP_RAIL_DIAMETER,
          0.mm,
          TOP_RAIL_END_TRIM,
          closed_path
        )

        unless closed_path
          first_direction = unit_vector(
            path_points[0],
            path_points[1]
          )

          last_direction = unit_vector(
            path_points[-2],
            path_points[-1]
          )

          # 상부 난간 시작점 90도 엘보
          create_vertical_end_elbow(
            entities,
            path_points[0],
            first_direction,
            true,
            overall_height
          )

          # 상부 난간 끝점 90도 엘보
          create_vertical_end_elbow(
            entities,
            path_points[-1],
            last_direction,
            false,
            overall_height
          )
        end

        # 발끝막이판
        create_continuous_toe_board(
          entities,
          path_points,
          closed_path
        )

        # 안전난간 도장 (노랑 RGB 255,204,0)
        group.material = railing_paint_material(model)

        store_quantity_data(group)

        model.commit_operation

        model.selection.clear
        model.selection.add(group)
        model.active_view.zoom(group)

        path_type_text =
          closed_path ? '닫힌 루프(Closed Path)' : '열린 경로(시작·끝 있음)'

        end_trim_text =
          if closed_path
            "상부 난간: 닫힌 루프이므로 시작·끝 절단 없이 연결\n" \
            "발끝막이판: 닫힌 루프이므로 시작·끝 절단 없이 연결\n" \
            "안쪽/바깥쪽 모서리: 안쪽 17mm 단축, 바깥쪽 23mm 연장"
          else
            "상부 난간: 전체 양 끝 58mm 절단\n" \
            "발끝막이판: 안쪽 17mm 단축, 바깥쪽 23mm 연장"
          end

        UI.messagebox(
          "안전난간 생성 완료\n\n" \
          "경로 형태: #{path_type_text}\n" \
          "전체 높이: #{format_number(overall_height_mm, 0)}mm\n" \
          "중앙 난간대: #{intermediate_heights.length}개 / 등간격 배치\n" \
          "기둥 최대 간격: 1,100mm\n" \
          "모서리 기둥 이격: 양쪽 250mm (구간이 짧으면 중앙 1개)\n" \
          "중앙난간·발끝막이판: 기준선 앞 20mm\n" \
          "#{end_trim_text}"
        )

        true
      rescue StandardError => error
        model.abort_operation

        UI.messagebox(
          "안전난간 생성 중 오류가 발생했습니다.\n\n" \
          "#{error.message}"
        )

        puts error.full_message

        false
      end
    end

    # =========================================================
    # 체크 플레이트(무늬 강판) 생성
    #
    # 선택한 평면(Face) 1개를 기준으로, 그 면의 가장 긴 변 방향을
    # 기준 축으로 삼아 외곽 꼭짓점들을 투영한 바운딩 사각형을 구하고
    # (다각형이어도 전체 크기에 맞는 사각형으로 간략화), 두께만큼
    # 면의 법선 반대 방향(면이 윗면이 되는 방향)으로 돌출시킨
    # 육면체 하나로 생성한다.
    # =========================================================

    def create_checker_plate_with_params(thickness_mm)
      model = Sketchup.active_model

      selected_faces = model.selection.grep(Sketchup::Face)

      if selected_faces.length != 1
        UI.messagebox('체크플레이트를 적용할 평면(Face)을 1개만 선택해 주세요.')
        return false
      end

      unit_weight = CHECKER_PLATE_UNIT_WEIGHT[thickness_mm]

      unless unit_weight
        UI.messagebox('지원하지 않는 두께입니다. (3.2 / 4.5 / 6.0 / 8.0mm 중에서 선택해 주세요.)')
        return false
      end

      face = selected_faces.first

      normal = face.normal.clone

      if normal.length < TOLERANCE
        UI.messagebox('선택한 면의 법선(방향)을 계산할 수 없습니다.')
        return false
      end

      normal.normalize!

      longest_edge = face.outer_loop.edges.max_by(&:length)
      u_axis = unit_vector(longest_edge.start.position, longest_edge.end.position)

      if u_axis.nil?
        UI.messagebox('선택한 면의 가장자리 방향을 계산할 수 없습니다.')
        return false
      end

      v_axis = normal.cross(u_axis)

      if v_axis.length < TOLERANCE
        UI.messagebox('선택한 면이 올바른 평면이 아닙니다.')
        return false
      end

      v_axis.normalize!

      origin = face.vertices.first.position

      us = []
      vs = []

      face.outer_loop.vertices.each do |vertex|
        rel = vertex.position - origin
        us << rel.dot(u_axis)
        vs << rel.dot(v_axis)
      end

      u_min = us.min
      v_min = vs.min
      width = us.max - u_min
      depth = vs.max - v_min

      if width < TOLERANCE || depth < TOLERANCE
        UI.messagebox('선택한 면의 크기를 계산할 수 없습니다.')
        return false
      end

      model.start_operation('체크플레이트 생성', true)

      begin
        corner = offset_along(offset_along(origin, u_axis, u_min), v_axis, v_min)
        center = offset_along(offset_along(corner, u_axis, width / 2.0), v_axis, depth / 2.0)

        group = model.active_entities.add_group
        group.name = CHECKER_PLATE_GROUP_NAME

        entities = group.entities

        create_rect_beam(
          entities,
          center,
          scaled_vector(normal, -thickness_mm.mm),
          u_axis,
          width,
          v_axis,
          depth
        )

        group.material = checker_plate_paint_material(model)

        area_m2 = (width.to_mm / 1000.0) * (depth.to_mm / 1000.0)
        weight_kg = area_m2 * unit_weight

        group.set_attribute(BOM_DICTIONARY, 'TYPE', 'CHECKER_PLATE')
        group.set_attribute(BOM_DICTIONARY, 'VERSION', 1)
        group.set_attribute(BOM_DICTIONARY, 'THICKNESS_MM', thickness_mm)
        group.set_attribute(BOM_DICTIONARY, 'AREA_M2', area_m2)
        group.set_attribute(BOM_DICTIONARY, 'WEIGHT_KG', weight_kg)

        model.commit_operation

        model.selection.clear
        model.selection.add(group)
        model.active_view.zoom(group)

        UI.messagebox(
          "체크플레이트 생성 완료\n\n" \
          "크기: #{format_number(width.to_mm, 0)} x #{format_number(depth.to_mm, 0)} mm\n" \
          "두께: #{format_number(thickness_mm, 1)}mm (단중 #{format_number(unit_weight, 2)} kg/m²)\n" \
          "중량(물량 산출용): #{format_number(weight_kg, 2)} kg"
        )

        true
      rescue StandardError => error
        model.abort_operation

        UI.messagebox(
          "체크플레이트 생성 중 오류가 발생했습니다.\n\n#{error.message}"
        )

        puts error.full_message

        false
      end
    end

    # =========================================================
    # 도구모음 아이콘 (노란색 핸드레일)
    #
    # PNG를 소스에 base64로 내장해 별도 이미지 파일 없이도
    # rb 파일 하나만으로 배포할 수 있게 한다.
    # =========================================================

    ICON_PNG_BASE64 =
      'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAi0lEQVR42u3XwQmAMBAAwfvZhW3Z' \
      'ki1YiAVY2Yk/EUUCConOwv0kwoCJiZAkSZJOm8fIlgfAEwC5dE0OAAAAAABwDAJ47xMoeUFt6wAA' \
      'AAAAAAAAAADwK+w2CAAAAJugYxAAAAAAAAAAAAAAAAAA/g3QD1Pu5+66eXz+ampZpxjgawMAAAAA' \
      'kiRJWytJClJBB1RhNwAAAABJRU5ErkJggg=='.freeze

    def icon_path
      @icon_path ||= begin
        dir = File.join(Sketchup.temp_dir, 'HyeRyeonTools_SafetyHandrail')
        Dir.mkdir(dir) unless Dir.exist?(dir)

        path = File.join(dir, 'handrail_icon.png')

        File.open(path, 'wb') do |file|
          file.write(Base64.decode64(ICON_PNG_BASE64))
        end

        path
      end
    end

    # =========================================================
    # 체크 플레이트(무늬 강판) 텍스처
    #
    # 제조사 사양 사진을 리사이즈·압축해 PNG 아이콘과 같은 방식으로
    # 소스에 base64로 내장한다 (rb 파일 하나만으로 배포 가능).
    # =========================================================

    CHECKER_PLATE_TEXTURE_JPEG_BASE64 =
      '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' \
      'B//Z'.freeze

    def checker_plate_texture_path
      @checker_plate_texture_path ||= begin
        dir = File.join(Sketchup.temp_dir, 'HyeRyeonTools_SafetyHandrail')
        Dir.mkdir(dir) unless Dir.exist?(dir)

        path = File.join(dir, 'checker_plate_texture.jpg')

        File.open(path, 'wb') do |file|
          file.write(Base64.decode64(CHECKER_PLATE_TEXTURE_JPEG_BASE64))
        end

        path
      end
    end

    # =========================================================
    # HTML 대화상자
    #
    # 대화상자 하나를 재사용하면서 화면(메인 메뉴 / 핸드레일 생성 /
    # 물량 산출)을 set_html로 전환한다.
    # 배색: 파랑 · 하늘 · 초록 · 노랑
    # =========================================================

    THEME_STYLE = <<~CSS.freeze
      :root {
        --blue: #1e5799;
        --sky: #4dabf7;
        --green: #2f9e44;
        --yellow: #ffc107;
        --bg: #f2f7fd;
        --card: #ffffff;
        --text: #1b2733;
        --muted: #66788f;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', Arial, sans-serif;
        background: var(--bg);
        color: var(--text);
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 16px 20px;
        background: linear-gradient(120deg, var(--blue), var(--sky));
        color: #ffffff;
      }
      .header h1 {
        margin: 0;
        font-size: 17px;
        font-weight: 700;
      }
      .body { padding: 18px 20px 20px; }
      .menu-btn {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        background: var(--card);
        border: 2px solid #e3ecf7;
        border-radius: 12px;
        padding: 14px 16px;
        margin-bottom: 14px;
        cursor: pointer;
        text-align: left;
        box-shadow: 0 2px 6px rgba(30, 87, 153, 0.08);
        transition: transform .12s ease, box-shadow .12s ease, border-color .12s ease;
      }
      .menu-btn:hover {
        border-color: var(--sky);
        transform: translateY(-1px);
        box-shadow: 0 6px 14px rgba(30, 87, 153, 0.16);
      }
      .menu-btn.create { border-left: 6px solid var(--yellow); }
      .menu-btn.quantity { border-left: 6px solid var(--green); }
      .menu-btn .label { font-size: 15px; font-weight: 700; color: var(--blue); display: block; }
      .menu-btn .desc { font-size: 12px; color: var(--muted); margin-top: 3px; display: block; }
      label { display: block; font-size: 13px; font-weight: 700; color: var(--blue); margin: 14px 0 6px; }
      input[type="number"] {
        width: 100%;
        padding: 10px 12px;
        font-size: 15px;
        border: 2px solid #cfe2f7;
        border-radius: 8px;
        background: #fbfdff;
        color: var(--text);
      }
      input[type="number"]:focus { outline: none; border-color: var(--sky); background: #ffffff; }
      .hint { font-size: 11px; color: var(--muted); margin-top: 5px; }
      .checkbox-row {
        margin-top: 18px;
        padding: 12px 14px;
        background: #fff8e1;
        border: 1px solid #ffe08a;
        border-radius: 10px;
      }
      .checkbox-row label {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        font-size: 13px;
        color: #7a5b00;
        cursor: pointer;
      }
      .checkbox-row input[type="checkbox"] { width: 16px; height: 16px; accent-color: var(--yellow); }
      .checkbox-row .sub { font-weight: 400; color: var(--muted); font-size: 11px; }
      .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
      button.primary, button.secondary {
        padding: 10px 20px;
        font-size: 13px;
        font-weight: 700;
        border: none;
        border-radius: 8px;
        cursor: pointer;
      }
      button.primary { background: var(--green); color: #ffffff; }
      button.primary:hover { background: #268239; }
      button.secondary { background: #e7edf5; color: #33475b; }
      button.secondary:hover { background: #d9e2ee; }
      .note { color: var(--muted); font-size: 12px; margin-bottom: 12px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #d9e4f2; padding: 8px; font-size: 13px; }
      th { background: var(--blue); color: #ffffff; text-align: center; }
      td.num { text-align: right; }
      tbody tr:nth-child(odd) { background: #f7fafe; }
      tr.elbow-row { background: #fffbea !important; }
      tfoot td { font-weight: 700; background: #eaf3ff; }
      .summary-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin: 0 0 14px;
      }
      .summary-bar .chip {
        border-radius: 10px;
        padding: 8px 14px;
        color: #ffffff;
        font-size: 12px;
        min-width: 120px;
      }
      .summary-bar .chip b { display: block; font-size: 18px; margin-top: 2px; }
      .chip.c1 { background: var(--blue); }
      .chip.c2 { background: var(--sky); }
      .chip.c3 { background: var(--green); }
      .chip.c4 { background: #c98e00; }
    CSS

    def handrail_svg(size = 34)
      <<~SVG
        <svg width="#{size}" height="#{size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
          <rect x="4" y="50" width="56" height="6" rx="1" fill="#1e5799"/>
          <rect x="8" y="16" width="8" height="35" fill="#b58800"/>
          <rect x="9" y="18" width="6" height="32" fill="#ffc107"/>
          <rect x="26" y="16" width="8" height="35" fill="#b58800"/>
          <rect x="27" y="18" width="6" height="32" fill="#ffc107"/>
          <rect x="44" y="16" width="8" height="35" fill="#b58800"/>
          <rect x="45" y="18" width="6" height="32" fill="#ffc107"/>
          <rect x="8" y="10" width="48" height="10" rx="2" fill="#b58800"/>
          <rect x="9" y="12" width="46" height="6" rx="1" fill="#ffc107"/>
          <rect x="8" y="30" width="48" height="6" rx="2" fill="#b58800"/>
          <rect x="9" y="31" width="46" height="4" rx="1" fill="#ffc107"/>
        </svg>
      SVG
    end

    def quantity_svg(size = 34)
      <<~SVG
        <svg width="#{size}" height="#{size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
          <rect x="10" y="6" width="44" height="54" rx="6" fill="#eaf4ff" stroke="#1e5799" stroke-width="3"/>
          <rect x="22" y="2" width="20" height="10" rx="3" fill="#4dabf7"/>
          <rect x="16" y="20" width="32" height="5" rx="2" fill="#2f9e44"/>
          <rect x="16" y="30" width="32" height="5" rx="2" fill="#4dabf7"/>
          <rect x="16" y="40" width="32" height="5" rx="2" fill="#ffc107"/>
          <rect x="16" y="50" width="20" height="5" rx="2" fill="#2f9e44"/>
        </svg>
      SVG
    end

    def ladder_svg(size = 34)
      <<~SVG
        <svg width="#{size}" height="#{size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
          <rect x="16" y="4" width="6" height="56" fill="#1e5799"/>
          <rect x="42" y="4" width="6" height="56" fill="#1e5799"/>
          <rect x="16" y="12" width="32" height="5" fill="#4dabf7"/>
          <rect x="16" y="26" width="32" height="5" fill="#4dabf7"/>
          <rect x="16" y="40" width="32" height="5" fill="#4dabf7"/>
          <rect x="16" y="54" width="32" height="5" fill="#4dabf7"/>
          <path d="M14 4 a18 18 0 0 1 36 0" fill="none" stroke="#2f9e44" stroke-width="5"/>
        </svg>
      SVG
    end

    def checker_plate_svg(size = 34)
      <<~SVG
        <svg width="#{size}" height="#{size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
          <rect x="6" y="6" width="52" height="52" rx="4" fill="#b0b8bf" stroke="#5a6570" stroke-width="3"/>
          <path d="M6 20 L20 6 M6 34 L34 6 M6 48 L48 6 M6 58 L58 6 M20 58 L58 20 M34 58 L58 34 M48 58 L58 48"
            stroke="#5a6570" stroke-width="2" fill="none"/>
        </svg>
      SVG
    end

    def dialog
      return @dialog if @dialog

      @dialog = UI::HtmlDialog.new(
        dialog_title: PLUGIN_NAME,
        preferences_key: 'HyeRyeonTools_SafetyHandrail',
        scrollable: true,
        resizable: true,
        width: 380,
        height: 320,
        style: UI::HtmlDialog::STYLE_DIALOG
      )

      @dialog.add_action_callback('menu_action') do |_context, action|
        case action
        when 'create'
          show_create_panel
        when 'ladder'
          show_ladder_panel
        when 'checker_plate'
          show_checker_plate_panel
        when 'quantity'
          show_quantity_panel
        end
      end

      @dialog.add_action_callback('back_to_menu') do |_context, _param|
        show_main_menu
      end

      @dialog.add_action_callback('submit_create') do |_context, payload|
        handle_submit_create(payload)
      end

      @dialog.add_action_callback('submit_ladder') do |_context, payload|
        handle_submit_ladder(payload)
      end

      @dialog.add_action_callback('submit_checker_plate') do |_context, payload|
        handle_submit_checker_plate(payload)
      end

      @dialog.add_action_callback('export_csv') do |_context, _param|
        export_quantity_csv
      end

      @dialog.add_action_callback('close_dialog') do |_context, _param|
        @dialog.close
      end

      @dialog.set_on_closed { @dialog = nil }

      @dialog
    end

    def main_menu_html
      <<~HTML
        <!doctype html>
        <html lang="ko">
        <head>
          <meta charset="UTF-8">
          <style>#{THEME_STYLE}</style>
        </head>
        <body>
          <div class="header">
            #{handrail_svg(30)}
            <h1>PLANTEC_안전난간</h1>
          </div>
          <div class="body">
            <button type="button" class="menu-btn create" onclick="window.location='skp:menu_action@create'">
              #{handrail_svg(36)}
              <span>
                <span class="label">핸드레일 생성</span>
                <span class="desc">선택한 선을 따라 안전난간을 생성합니다</span>
              </span>
            </button>
            <button type="button" class="menu-btn create" onclick="window.location='skp:menu_action@ladder'">
              #{ladder_svg(36)}
              <span>
                <span class="label">고정 사다리 생성</span>
                <span class="desc">선택한 기준선 위치에 높이 조절 가능한 고정 사다리를 생성합니다</span>
              </span>
            </button>
            <button type="button" class="menu-btn create" onclick="window.location='skp:menu_action@checker_plate'">
              #{checker_plate_svg(36)}
              <span>
                <span class="label">체크 플레이트 생성</span>
                <span class="desc">선택한 평면 크기에 맞는 체크 플레이트(무늬 강판)를 생성합니다</span>
              </span>
            </button>
            <button type="button" class="menu-btn quantity" onclick="window.location='skp:menu_action@quantity'">
              #{quantity_svg(36)}
              <span>
                <span class="label">물량 산출</span>
                <span class="desc">선택한 난간/사다리/체크플레이트의 물량표를 산출합니다</span>
              </span>
            </button>
          </div>
        </body>
        </html>
      HTML
    end

    def create_panel_html(default_height, default_count)
      <<~HTML
        <!doctype html>
        <html lang="ko">
        <head>
          <meta charset="UTF-8">
          <style>#{THEME_STYLE}</style>
        </head>
        <body>
          <div class="header">
            #{handrail_svg(30)}
            <h1>핸드레일 생성</h1>
          </div>
          <div class="body">
            <label for="height">전체 난간 높이 (mm)</label>
            <input type="number" id="height" value="#{default_height}" min="1" step="1" oninput="onHeightChange()">

            <label for="railCount">중간난간대 갯수</label>
            <input type="number" id="railCount" value="#{default_count}" min="0" step="1">
            <div class="hint">높이를 바꾸면 자동으로 계산되며, 직접 입력해 조정할 수도 있습니다.</div>

            <div class="checkbox-row">
              <label>
                <input type="checkbox" id="reverse">
                방향 반전
                <span class="sub">(체크 해제: +1 · 체크: -1)</span>
              </label>
            </div>

            <div class="actions">
              <button type="button" class="secondary" onclick="window.location='skp:back_to_menu@'">뒤로</button>
              <button type="button" class="primary" onclick="submitCreate()">핸드레일 생성</button>
            </div>
          </div>
          <script>
            function computeDefaultCount(heightMm) {
              if (heightMm < 1200) return 1;
              return Math.max(2, Math.floor(heightMm / 600));
            }
            function onHeightChange() {
              var h = parseFloat(document.getElementById('height').value) || 0;
              document.getElementById('railCount').value = computeDefaultCount(h);
            }
            function submitCreate() {
              var h = parseFloat(document.getElementById('height').value);
              var c = parseInt(document.getElementById('railCount').value, 10);
              var r = document.getElementById('reverse').checked;
              if (!h || h <= 0) { alert('전체 난간 높이를 입력해 주세요.'); return; }
              if (isNaN(c) || c < 0) { alert('중간난간대 갯수를 확인해 주세요.'); return; }
              var payload = encodeURIComponent(JSON.stringify({height: h, count: c, reverse: r}));
              window.location = 'skp:submit_create@' + payload;
            }
          </script>
        </body>
        </html>
      HTML
    end

    def ladder_panel_html(default_height, default_cage_checked)
      <<~HTML
        <!doctype html>
        <html lang="ko">
        <head>
          <meta charset="UTF-8">
          <style>#{THEME_STYLE}</style>
        </head>
        <body>
          <div class="header">
            #{ladder_svg(30)}
            <h1>고정 사다리 생성</h1>
          </div>
          <div class="body">
            <div class="note">
              기준선 1개를 선택한 후 생성해 주세요.<br>
              선택한 선의 시작점이 사다리 하단, 선의 수평 방향이
              벽면(고정면) 방향이 됩니다.
            </div>

            <label for="height">설치 높이 H (mm, 바닥 ~ 상부 Platform)</label>
            <input type="number" id="height" value="#{default_height}" min="1" step="1" oninput="onHeightChange()">
            <div class="hint">
              전체 사다리 높이 = H + 900mm(상부 손잡이 연장)이며,<br>
              H + 900 &ge; 7,000mm이면 Safety Cage가 기본으로 체크됩니다.
            </div>

            <label for="width">사다리 폭 (mm)</label>
            <input type="number" id="width" value="#{LADDER_DEFAULT_WIDTH.to_mm.round}" min="1" step="1">

            <label for="rungSpacing">발판 간격 (mm, ROUND BAR &Oslash;19)</label>
            <input type="number" id="rungSpacing" value="#{LADDER_DEFAULT_RUNG_SPACING.to_mm.round}" min="1" step="1">

            <label for="bracketSpacing">브라켓 간격 (mm, 최하부 500mm부터)</label>
            <input type="number" id="bracketSpacing" value="#{LADDER_DEFAULT_BRACKET_SPACING.to_mm.round}" min="1" step="1">
            <div class="hint">발판·브라켓 개수는 높이에 따라 자동으로 다시 계산됩니다.</div>

            <div class="checkbox-row">
              <label>
                <input type="checkbox" id="cageEnabled" onchange="onCageToggle()" #{default_cage_checked ? 'checked' : ''}>
                Safety Cage(등받이울) 설치
              </label>
            </div>

            <label for="cageStartHeight">Safety Cage 시작 높이 (mm)</label>
            <input type="number" id="cageStartHeight" value="#{LADDER_DEFAULT_CAGE_START_HEIGHT.to_mm.round}" min="1" step="1">

            <label for="cageFrameSpacing">Safety Cage 수평 프레임 간격 (mm)</label>
            <input type="number" id="cageFrameSpacing" value="#{LADDER_DEFAULT_CAGE_FRAME_SPACING.to_mm.round}" min="1" step="1">
            <div class="hint">
              시작 높이부터 사다리 최상단까지, U자형(직선 300 + 반원 R300)으로
              사다리 등 뒤를 감싸는 형태로 설치됩니다.
            </div>

            <div class="checkbox-row">
              <label>
                <input type="checkbox" id="reverse">
                방향 반전
                <span class="sub">(체크 해제: +1 · 체크: -1, 사다리가 투영되는 방향)</span>
              </label>
            </div>

            <div class="actions">
              <button type="button" class="secondary" onclick="window.location='skp:back_to_menu@'">뒤로</button>
              <button type="button" class="primary" onclick="submitLadder()">사다리 생성</button>
            </div>
          </div>
          <script>
            var cageManuallySet = false;

            function onCageToggle() {
              cageManuallySet = true;
            }

            function onHeightChange() {
              if (cageManuallySet) return;
              var h = parseFloat(document.getElementById('height').value) || 0;
              document.getElementById('cageEnabled').checked = (h + 900) >= 7000;
            }

            function submitLadder() {
              var h = parseFloat(document.getElementById('height').value);
              var w = parseFloat(document.getElementById('width').value);
              var rs = parseFloat(document.getElementById('rungSpacing').value);
              var bs = parseFloat(document.getElementById('bracketSpacing').value);
              var cageEnabled = document.getElementById('cageEnabled').checked;
              var cageStart = parseFloat(document.getElementById('cageStartHeight').value);
              var cageSpacing = parseFloat(document.getElementById('cageFrameSpacing').value);
              var r = document.getElementById('reverse').checked;

              if (!h || h <= 0) { alert('설치 높이(H)를 입력해 주세요.'); return; }
              if (!w || w <= 0) { alert('사다리 폭을 입력해 주세요.'); return; }
              if (!rs || rs <= 0) { alert('발판 간격을 입력해 주세요.'); return; }
              if (!bs || bs <= 0) { alert('브라켓 간격을 입력해 주세요.'); return; }
              if (cageEnabled && (!cageStart || cageStart <= 0)) { alert('Safety Cage 시작 높이를 입력해 주세요.'); return; }
              if (cageEnabled && (!cageSpacing || cageSpacing <= 0)) { alert('Safety Cage 수평 프레임 간격을 입력해 주세요.'); return; }

              var payload = encodeURIComponent(JSON.stringify({
                height: h,
                width: w,
                rungSpacing: rs,
                bracketSpacing: bs,
                cageEnabled: cageEnabled,
                cageStartHeight: cageStart || 2500,
                cageFrameSpacing: cageSpacing || 1500,
                reverse: r
              }));
              window.location = 'skp:submit_ladder@' + payload;
            }
          </script>
        </body>
        </html>
      HTML
    end

    def checker_plate_panel_html(default_thickness)
      <<~HTML
        <!doctype html>
        <html lang="ko">
        <head>
          <meta charset="UTF-8">
          <style>#{THEME_STYLE}</style>
        </head>
        <body>
          <div class="header">
            #{checker_plate_svg(30)}
            <h1>체크 플레이트 생성</h1>
          </div>
          <div class="body">
            <div class="note">
              체크플레이트를 적용할 평면(Face) 1개를 선택한 후 생성해 주세요.<br>
              선택한 면의 가로·세로 크기에 맞춰 두께만큼 돌출된 사각 판
              (육면체)이 생성되며, 면이 다각형이어도 전체 크기에 맞는
              사각형으로 간략화됩니다.
            </div>

            <label for="thickness">두께</label>
            <select id="thickness">
              <option value="3.2" #{default_thickness == 3.2 ? 'selected' : ''}>3.2T (단중 26.79 kg/m&sup2;)</option>
              <option value="4.5" #{default_thickness == 4.5 ? 'selected' : ''}>4.5T (단중 37.00 kg/m&sup2;)</option>
              <option value="6.0" #{default_thickness == 6.0 ? 'selected' : ''}>6.0T (단중 48.77 kg/m&sup2;)</option>
              <option value="8.0" #{default_thickness == 8.0 ? 'selected' : ''}>8.0T (단중 64.47 kg/m&sup2;)</option>
            </select>
            <div class="hint">단중(kg/m&sup2;)은 무늬(다이아몬드 엠보싱) 포함 제조사 사양표 실측값입니다.</div>

            <div class="actions">
              <button type="button" class="secondary" onclick="window.location='skp:back_to_menu@'">뒤로</button>
              <button type="button" class="primary" onclick="submitCheckerPlate()">체크플레이트 생성</button>
            </div>
          </div>
          <script>
            function submitCheckerPlate() {
              var t = parseFloat(document.getElementById('thickness').value);
              var payload = encodeURIComponent(JSON.stringify({thickness: t}));
              window.location = 'skp:submit_checker_plate@' + payload;
            }
          </script>
        </body>
        </html>
      HTML
    end

    def quantity_panel_html(selected_count, rows)
      total_length = rows.sum { |row| row[:length_m] || 0 }
      total_weight = rows.sum { |row| row[:weight_kg] || 0 }
      total_area   = rows.sum { |row| row[:area_m2] || 0 }
      total_qty    = rows.sum { |row| row[:qty] || 0 }

      table_rows = rows.map do |row|
        row_class = row[:qty].nil? ? '' : ' class="elbow-row"'
        <<~HTML
          <tr#{row_class}>
            <td>#{row[:name]}</td>
            <td>#{row[:spec]}</td>
            <td class="num">#{row[:length_m] ? format_number(row[:length_m], 3) : '-'}</td>
            <td class="num">#{row[:weight_kg] ? format_number(row[:weight_kg], 2) : '-'}</td>
            <td class="num">#{row[:area_m2] ? format_number(row[:area_m2], 3) : '-'}</td>
            <td class="num">#{row[:count_6m] || '-'}</td>
            <td class="num">#{row[:qty].nil? ? '-' : "#{row[:qty]} EA"}</td>
          </tr>
        HTML
      end.join

      <<~HTML
        <!doctype html>
        <html lang="ko">
        <head>
          <meta charset="UTF-8">
          <style>#{THEME_STYLE}</style>
        </head>
        <body>
          <div class="header">
            #{quantity_svg(30)}
            <h1>물량 산출</h1>
          </div>
          <div class="body">
            <div class="note">
              선택 항목: #{selected_count}개 / 재질: SPP(B) / Carbon Steel &middot;
              6m 구매수량은 총길이÷6m 올림값이며 절단 최적화 및 로스는 반영하지 않음
            </div>
            <table>
              <thead>
                <tr>
                  <th>구분</th><th>규격</th><th>길이 (m)</th>
                  <th>무게 (kg)</th><th>표면적 (m&sup2;)</th><th>6m 구매본수</th><th>수량 (EA)</th>
                </tr>
              </thead>
              <tbody>#{table_rows}</tbody>
              <tfoot>
                <tr>
                  <td colspan="2">합계</td>
                  <td class="num">#{format_number(total_length, 3)}</td>
                  <td class="num">#{format_number(total_weight, 2)}</td>
                  <td class="num">#{format_number(total_area, 3)}</td>
                  <td class="num">-</td>
                  <td class="num">#{total_qty} EA</td>
                </tr>
              </tfoot>
            </table>
            <div class="actions">
              <button type="button" class="secondary" onclick="window.location='skp:back_to_menu@'">뒤로</button>
              <button type="button" class="secondary" onclick="window.location='skp:export_csv@'">엑셀(CSV) 저장</button>
              <button type="button" class="primary" onclick="window.location='skp:close_dialog@'">닫기</button>
            </div>
          </div>
        </body>
        </html>
      HTML
    end

    def show_main_menu
      dialog.set_size(380, 320)
      dialog.set_html(main_menu_html)
      dialog.show
    end

    def show_create_panel
      default_height = DEFAULT_RAIL_HEIGHT.to_mm.round
      default_count = auto_intermediate_rail_count(DEFAULT_RAIL_HEIGHT)

      dialog.set_size(420, 500)
      dialog.set_html(create_panel_html(default_height, default_count))
      dialog.show
    end

    def show_ladder_panel
      default_height = LADDER_DEFAULT_HEIGHT.to_mm.round
      default_cage_checked = ladder_cage_default?(default_height)

      dialog.set_size(440, 700)
      dialog.set_html(ladder_panel_html(default_height, default_cage_checked))
      dialog.show
    end

    def show_checker_plate_panel
      dialog.set_size(420, 420)
      dialog.set_html(checker_plate_panel_html(CHECKER_PLATE_DEFAULT_THICKNESS))
      dialog.show
    end

    def show_quantity_panel
      result = gather_quantity_totals

      if result.nil?
        UI.messagebox('물량을 산출할 안전난간·고정 사다리·체크플레이트 그룹을 선택해 주세요.')
        return
      end

      groups, has_railing, railing_totals, ladder_rows, checker_total_weight, checker_count, missing = result

      if missing.any?
        UI.messagebox(
          "선택한 항목 중 #{missing.length}개는 물량 데이터가 없습니다.\n" \
          "이 파일의 새 버전으로 다시 생성한 항목만 정확히 산출할 수 있습니다."
        )
      end

      return if groups.length == missing.length

      rows = build_quantity_rows(has_railing, railing_totals, ladder_rows, checker_total_weight, checker_count)

      dialog.set_size(980, 580)
      dialog.set_html(quantity_panel_html(groups.length - missing.length, rows))
      dialog.show
    end

    def handle_submit_create(payload)
      data = JSON.parse(payload)

      success = create_railing_with_params(
        data['height'].to_f,
        data['count'].to_i,
        data['reverse'] == true
      )

      show_main_menu if success
    rescue StandardError => error
      UI.messagebox("입력값을 처리하는 중 오류가 발생했습니다.\n\n#{error.message}")
    end

    def handle_submit_ladder(payload)
      data = JSON.parse(payload)

      success = create_fixed_ladder_with_params(
        data['height'].to_f,
        data['width'].to_f,
        data['rungSpacing'].to_f,
        data['bracketSpacing'].to_f,
        data['cageEnabled'] == true,
        data['cageStartHeight'].to_f,
        data['cageFrameSpacing'].to_f,
        data['reverse'] == true
      )

      show_main_menu if success
    rescue StandardError => error
      UI.messagebox("입력값을 처리하는 중 오류가 발생했습니다.\n\n#{error.message}")
    end

    def handle_submit_checker_plate(payload)
      data = JSON.parse(payload)

      success = create_checker_plate_with_params(data['thickness'].to_f)

      show_main_menu if success
    rescue StandardError => error
      UI.messagebox("입력값을 처리하는 중 오류가 발생했습니다.\n\n#{error.message}")
    end

    # =========================================================
    # 메뉴 및 도구모음 등록
    #
    # 도구모음에는 노란색 핸드레일 아이콘 하나만 표시한다.
    # 클릭하면 '핸드레일 생성' / '물량 산출'을 고르는 메뉴가 열린다.
    # =========================================================

    unless file_loaded?(__FILE__)
      tool_command = UI::Command.new(PLUGIN_NAME) { show_main_menu }
      tool_command.tooltip = PLUGIN_NAME
      tool_command.status_bar_text = '핸드레일 생성 / 물량 산출 메뉴를 엽니다.'
      tool_command.small_icon = icon_path
      tool_command.large_icon = icon_path

      toolbar = UI::Toolbar.new(PLUGIN_NAME)
      toolbar.add_item(tool_command)
      toolbar.restore

      submenu = UI.menu('Extensions').add_submenu(PLUGIN_NAME)
      submenu.add_item(tool_command)

      file_loaded(__FILE__)
    end
  end
end
