// SQLite (Node 내장 node:sqlite) — 로컬/사내 서버 파일 DB. 외부 전송 없음.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { MASTER_TABLES } from '../shared/schema.js';

export const DATA_DIR = path.resolve(process.env.PLANTEC_DATA_DIR || path.join(import.meta.dirname, '..', 'data'));
export const FILES_DIR = path.join(DATA_DIR, 'files');
export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
export const DB_PATH = path.join(DATA_DIR, 'plantec.db');

for (const d of [DATA_DIR, FILES_DIR, BACKUP_DIR]) fs.mkdirSync(d, { recursive: true });

export let db;

/** DB 열림 후 실행할 초기화 (예: 기본 판정 변수 등록) */
export const openHooks = [];

export function openDb() {
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate();
  for (const h of openHooks) h();
  return db;
}

export function closeDb() {
  try { db?.close(); } catch { /* ignore */ }
}

export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);

let txDepth = 0;
export function tx(fn) {
  if (txDepth > 0) return fn();
  db.exec('BEGIN');
  txDepth++;
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    txDepth--;
  }
}

export const now = () => new Date().toISOString();

/** 프로젝트 내 순번 코드 (예: WP-001). 삭제되어도 재사용하지 않음 */
export function nextCode(scope, prefix, width = 3) {
  const key = `${scope}:${prefix}`;
  const row = get('SELECT value FROM counters WHERE key = ?', key);
  const n = (row?.value ?? 0) + 1;
  run('INSERT INTO counters(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, n);
  return `${prefix}-${String(n).padStart(width, '0')}`;
}

function sqlType(f) {
  if (f.type === 'int' || f.type === 'bool') return 'INTEGER';
  if (f.type === 'num') return 'REAL';
  return 'TEXT';
}

function masterDDL(name, def) {
  const cols = def.fields.map((f) => `"${f.name}" ${sqlType(f)}${f.name === def.pk ? ' PRIMARY KEY' : ''}`);
  cols.push('_rev INTEGER NOT NULL DEFAULT 1', '_active INTEGER NOT NULL DEFAULT 1', '_updated_at TEXT', '_updated_by TEXT', '_import_id INTEGER');
  return `CREATE TABLE IF NOT EXISTS "${name}" (${cols.join(', ')})`;
}

const PROJECT_DDL = `
CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  dept TEXT,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'USER',      -- ADMIN | DB_ADMIN | USER | VIEWER
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT, expires_at TEXT);

-- PROJECT_MASTER
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,                      -- Project ID (자동 부여, 불변)
  name TEXT NOT NULL,
  project_no TEXT,
  client TEXT,
  business_type TEXT,
  site_location TEXT,
  industrial_complex INTEGER,
  project_kind TEXT,
  site_industry TEXT,
  existing_permit_codes TEXT,
  contract_date TEXT, start_date TEXT, construction_start_date TEXT, completion_date TEXT,
  manager TEXT,
  remarks TEXT,
  law_basis_date TEXT,                      -- 기본 적용 법령 기준일
  use_test_data INTEGER NOT NULL DEFAULT 0, -- 테스트 법령 데이터 사용 여부
  internal_buffer_days INTEGER NOT NULL DEFAULT 14,   -- 법정기한 대비 내부 목표 여유일 (회사 기준)
  doc_prep_days INTEGER NOT NULL DEFAULT 30,          -- 서류 준비기간 (회사 기준)
  internal_review_days INTEGER NOT NULL DEFAULT 7,    -- 내부 검토기간 (회사 기준)
  supplement_days INTEGER NOT NULL DEFAULT 0,         -- 예상 보완기간 (회사 기준)
  imminent_days INTEGER NOT NULL DEFAULT 14,          -- 기한 임박 판단일
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, created_by TEXT
);
CREATE TABLE IF NOT EXISTS project_members (
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'EDITOR',      -- OWNER | EDITOR | VIEWER
  PRIMARY KEY (project_id, user_id)
);

-- 프로젝트 유체 (설계 ENG / 실행 EXE 분리)
CREATE TABLE IF NOT EXISTS p_fluid (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id),
  module TEXT NOT NULL,                     -- ENG | EXE
  fluid_uid TEXT NOT NULL,                  -- Fluid ID (F-001)
  fluid_code TEXT,                          -- FLUID_DB 참조
  name TEXT,
  state TEXT,
  mixture INTEGER,
  composition TEXT,
  concentration REAL,
  op_pressure REAL, design_pressure REAL, pressure_unit TEXT DEFAULT 'MPa',
  op_temp REAL, design_temp REAL,
  remarks TEXT,
  design_ref_id INTEGER,                    -- EXE 레코드가 가져온 ENG 레코드
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);

-- 프로젝트 설비/배관 (Equipment Tag No. / Line No.)
CREATE TABLE IF NOT EXISTS p_asset (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id),
  module TEXT NOT NULL,                     -- ENG | EXE
  asset_kind TEXT NOT NULL,                 -- EQUIPMENT | LINE
  tag_no TEXT NOT NULL,
  name TEXT,
  type_code TEXT,                           -- EQUIPMENT_DB / PIPING_DB
  fluid_id INTEGER,                         -- p_fluid.id (같은 module)
  capacity REAL, capacity_unit TEXT,
  storage_qty REAL, storage_unit TEXT,
  handling_qty REAL, handling_unit TEXT,
  manufacture_qty REAL, manufacture_unit TEXT,
  use_qty REAL, use_unit TEXT,
  op_pressure REAL, design_pressure REAL, pressure_unit TEXT DEFAULT 'MPa',
  op_temp REAL, design_temp REAL,
  nominal_size REAL, pipe_install TEXT, length_m REAL, material TEXT,
  roles TEXT,                               -- 제조,저장,사용 ...
  legal_facility TEXT,                      -- FACILITY_MASTER
  process_unit TEXT, facility_group TEXT,
  inside_site INTEGER,
  install_env TEXT, install_location TEXT,
  burial_depth_m REAL, near_building_m REAL, adjacent_utilities TEXT, env_notes TEXT,
  change_type TEXT, existing_permit_codes TEXT,
  design_laws TEXT, design_requirements_summary TEXT,
  remarks TEXT,
  design_ref_id INTEGER,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);

-- 설계 요구조건 도출 결과
CREATE TABLE IF NOT EXISTS eng_requirement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  asset_id INTEGER,
  req_id TEXT, category TEXT, title TEXT,
  result TEXT,                              -- 적용 | 추가 정보 필요
  requirement_text TEXT, value_type TEXT, value REAL, value_unit TEXT,
  law_ref TEXT, missing TEXT, data_class TEXT, master_rev INTEGER, master_snapshot TEXT,
  user_note TEXT, confirmed INTEGER NOT NULL DEFAULT 0,
  derived_at TEXT
);

-- WORK_PACKAGE
CREATE TABLE IF NOT EXISTS work_package (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id),
  wp_code TEXT NOT NULL,
  name TEXT NOT NULL,
  scope TEXT,
  start_date TEXT, material_order_date TEXT, fabrication_date TEXT, delivery_date TEXT,
  foundation_date TEXT, installation_date TEXT, welding_date TEXT, burial_date TEXT, conceal_date TEXT,
  insulation_date TEXT, pressure_test_date TEXT, leak_test_date TEXT, completion_date TEXT,
  test_date TEXT, commissioning_date TEXT, use_start_date TEXT, operation_start_date TEXT, change_event_date TEXT,
  manager TEXT, remarks TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);
CREATE TABLE IF NOT EXISTS wp_asset (
  wp_id INTEGER NOT NULL REFERENCES work_package(id),
  asset_id INTEGER NOT NULL REFERENCES p_asset(id),
  PRIMARY KEY (wp_id, asset_id)
);

-- 판정 실행 및 후보
CREATE TABLE IF NOT EXISTS determination_run (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL, run_at TEXT, run_by TEXT,
  law_basis_date TEXT, use_test_data INTEGER, summary TEXT, warnings TEXT
);
CREATE TABLE IF NOT EXISTS permit_candidate (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL, project_id TEXT NOT NULL,
  permit_code TEXT, permit_name TEXT, category TEXT,
  unit_scope TEXT, unit_key TEXT, unit_label TEXT,
  status TEXT, reasons TEXT, missing TEXT, asset_ids TEXT, wp_ids TEXT,
  data_class TEXT, deemed_by TEXT, existing_permit_id INTEGER, applied INTEGER NOT NULL DEFAULT 0,
  trace TEXT
);

-- PROJECT_PERMIT (+ PROJECT_SCHEDULE 필드)
CREATE TABLE IF NOT EXISTS project_permit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id),
  permit_uid TEXT NOT NULL,                 -- Permit ID
  permit_code TEXT,                         -- PERMIT_MASTER (수동 등록 시 null 가능)
  name TEXT NOT NULL, permit_type TEXT, category TEXT,
  unit_scope TEXT, unit_key TEXT, unit_label TEXT,
  applicability TEXT NOT NULL DEFAULT '추가 정보 필요',
  applicability_reason TEXT,
  confirmed_by TEXT, confirmed_at TEXT,     -- 담당자 확인
  law_ref TEXT, decree_ref TEXT, tech_standard TEXT,
  authority TEXT, applicant TEXT, application_method TEXT,
  owner TEXT,
  status TEXT NOT NULL DEFAULT '미검토',
  -- 계획 일정 (자동 산정)
  milestone_date TEXT, milestone_label TEXT,
  legal_deadline TEXT, deadline_kind TEXT,  -- SUBMIT | APPROVE
  approval_required_date TEXT,
  legal_processing_days INTEGER, processing_day_type TEXT,
  supplement_days INTEGER,
  prep_start TEXT, review_start TEXT,
  internal_target_submit TEXT, internal_target_submit_override TEXT,
  approval_target TEXT, internal_target_approval TEXT,
  schedule_status TEXT, schedule_trace TEXT,
  -- 실제 일정 (자동 변경 금지)
  actual_submit TEXT, actual_approval TEXT,
  deemed_by_permit_id INTEGER, deemed_info TEXT,
  data_class TEXT, basis_snapshot TEXT,
  needs_review INTEGER NOT NULL DEFAULT 0, review_reason TEXT,
  manual INTEGER NOT NULL DEFAULT 0,
  remarks TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);
CREATE TABLE IF NOT EXISTS permit_asset (
  permit_id INTEGER NOT NULL REFERENCES project_permit(id),
  asset_id INTEGER NOT NULL REFERENCES p_asset(id),
  PRIMARY KEY (permit_id, asset_id)
);
CREATE TABLE IF NOT EXISTS permit_wp (
  permit_id INTEGER NOT NULL REFERENCES project_permit(id),
  wp_id INTEGER NOT NULL REFERENCES work_package(id),
  manual INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (permit_id, wp_id)
);
CREATE TABLE IF NOT EXISTS schedule_change (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT, permit_id INTEGER, inspection_id INTEGER,
  field TEXT, before TEXT, after TEXT, cause TEXT, changed_at TEXT, changed_by TEXT, acknowledged INTEGER NOT NULL DEFAULT 0
);

-- PROJECT_DOCUMENT / DOCUMENT_REVISION / DOCUMENT_MAPPING
CREATE TABLE IF NOT EXISTS project_document (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id),
  doc_uid TEXT NOT NULL,
  title TEXT NOT NULL, doc_no TEXT, doc_type TEXT,
  is_common INTEGER NOT NULL DEFAULT 0,     -- 공통 문서함
  current_rev_id INTEGER,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, created_by TEXT
);
CREATE TABLE IF NOT EXISTS document_revision (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES project_document(id),
  revision TEXT NOT NULL,
  file_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime TEXT, size INTEGER, sha256 TEXT,
  note TEXT, uploaded_by TEXT, uploaded_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS doc_link (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,                -- DOC_ITEM | INSPECTION | SUPPLEMENT | CERTIFICATE
  entity_id INTEGER NOT NULL,
  document_id INTEGER NOT NULL REFERENCES project_document(id),
  linked_rev_id INTEGER,                    -- 연결/검토 시점 Revision
  submitted_rev_id INTEGER,                 -- 제출 당시 Revision (보존)
  linked_at TEXT, linked_by TEXT,
  UNIQUE (entity_type, entity_id, document_id)
);

-- 인허가별 제출서류 체크리스트
CREATE TABLE IF NOT EXISTS permit_doc_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  permit_id INTEGER NOT NULL REFERENCES project_permit(id),
  doc_uid TEXT NOT NULL,                    -- Document ID
  doc_code TEXT, name TEXT NOT NULL,
  requirement TEXT NOT NULL DEFAULT '필수',
  condition_text TEXT, condition_result TEXT,  -- TRUE | FALSE | UNKNOWN
  requirement_desc TEXT, law_ref TEXT, common_doc_type TEXT,
  dept TEXT, owner TEXT, target_date TEXT,
  status TEXT NOT NULL DEFAULT '미작성',
  review_status TEXT,
  revision TEXT, actual_submit TEXT,
  supplement_needed INTEGER NOT NULL DEFAULT 0,
  received INTEGER NOT NULL DEFAULT 0,
  needs_review INTEGER NOT NULL DEFAULT 0, review_reason TEXT,
  remarks TEXT, sort_order INTEGER,
  data_class TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);

-- PROJECT_INSPECTION
CREATE TABLE IF NOT EXISTS project_inspection (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  permit_id INTEGER REFERENCES project_permit(id),
  insp_uid TEXT NOT NULL, insp_code TEXT,
  name TEXT NOT NULL, kind TEXT, insp_class TEXT,
  targets TEXT, inspection_body TEXT, condition_text TEXT, condition_result TEXT,
  milestone TEXT, milestone_date TEXT, timing_desc TEXT,
  apply_deadline TEXT, apply_date TEXT, planned_date TEXT, planned_override TEXT, actual_date TEXT,
  prep_items TEXT, required_docs TEXT,
  result TEXT NOT NULL DEFAULT '미실시', findings TEXT, reinspection INTEGER NOT NULL DEFAULT 0,
  completed_date TEXT,
  hold_point INTEGER NOT NULL DEFAULT 0, hold_restriction TEXT, law_ref TEXT,
  next_condition TEXT,
  status TEXT NOT NULL DEFAULT '계획',
  schedule_status TEXT, schedule_trace TEXT,
  owner TEXT, remarks TEXT, data_class TEXT, manual INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);

-- PERMIT_SUPPLEMENT
CREATE TABLE IF NOT EXISTS permit_supplement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  permit_id INTEGER NOT NULL REFERENCES project_permit(id),
  parent_id INTEGER,                        -- 추가 보완요청 이력
  request_date TEXT, content TEXT, related_docs TEXT,
  dept TEXT, owner TEXT, due_date TEXT, actual_submit TEXT,
  status TEXT NOT NULL DEFAULT '접수', impact_days INTEGER, remarks TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);

-- PERMIT_CERTIFICATE
CREATE TABLE IF NOT EXISTS permit_certificate (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  permit_id INTEGER REFERENCES project_permit(id),
  inspection_id INTEGER REFERENCES project_inspection(id),
  cert_type TEXT NOT NULL, cert_no TEXT, issue_date TEXT, valid_until TEXT,
  issuer TEXT, conditions TEXT, next_action TEXT, next_action_date TEXT, remarks TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT
);

-- DESIGN_EXE_MAPPING
CREATE TABLE IF NOT EXISTS design_exe_mapping (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  entity TEXT NOT NULL,                     -- FLUID | ASSET
  design_id INTEGER NOT NULL, exe_id INTEGER NOT NULL,
  imported_snapshot TEXT, imported_at TEXT, imported_by TEXT,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',  -- SYNCED | DESIGN_CHANGED | DESIGN_DELETED
  diff TEXT, checked_at TEXT,
  UNIQUE (entity, exe_id)
);

-- PERMIT_HISTORY (상태·변경 이력 / 감사 로그)
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT,
  entity TEXT NOT NULL, entity_id TEXT,
  action TEXT NOT NULL, field TEXT, before TEXT, after TEXT, note TEXT,
  user_name TEXT, at TEXT
);

-- Master DB 변경 이력 / Import / 버전
CREATE TABLE IF NOT EXISTS master_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT, record_key TEXT, rev INTEGER, action TEXT,
  before TEXT, after TEXT, user_name TEXT, at TEXT, import_id INTEGER, version_id INTEGER
);
CREATE TABLE IF NOT EXISTS import_job (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT, file_name TEXT, status TEXT, summary TEXT, errors TEXT, rows TEXT,
  user_name TEXT, at TEXT, committed_at TEXT
);
CREATE TABLE IF NOT EXISTS law_version (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL, description TEXT, created_by TEXT, created_at TEXT,
  snapshot_file TEXT, counts TEXT
);

-- 혼합유체 구성 성분
CREATE TABLE IF NOT EXISTS p_fluid_component (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fluid_id INTEGER NOT NULL REFERENCES p_fluid(id),
  component_code TEXT,                      -- FLUID_DB.fluid_code (없으면 이름만)
  component_name TEXT,
  wt_pct REAL,                              -- 질량 농도 wt%
  vol_pct REAL,                             -- 부피(몰) 농도 vol% (참고)
  sort_order INTEGER
);
CREATE INDEX IF NOT EXISTS ix_asset_proj ON p_asset(project_id, module);
CREATE INDEX IF NOT EXISTS ix_fluid_proj ON p_fluid(project_id, module);
CREATE INDEX IF NOT EXISTS ix_permit_proj ON project_permit(project_id);
CREATE INDEX IF NOT EXISTS ix_docitem_permit ON permit_doc_item(permit_id);
CREATE INDEX IF NOT EXISTS ix_hist_entity ON history(entity, entity_id);
CREATE INDEX IF NOT EXISTS ix_insp_proj ON project_inspection(project_id);
`;

// 기존 설치본 업그레이드용 컬럼 추가 (데이터 보존)
const ADDED_COLUMNS = {
  projects: [['ext', 'TEXT'], ['allow_unverified', 'INTEGER NOT NULL DEFAULT 0']],
  p_fluid: [['ext', 'TEXT']],
  p_asset: [['ext', 'TEXT']],
  project_permit: [['adjust_status', 'TEXT'], ['adjust_proposal', 'TEXT']],
  eng_requirement: [['compliance', 'TEXT'], ['actual_value', 'REAL'], ['detail', 'TEXT']],
};

function migrate() {
  db.exec(PROJECT_DDL);
  for (const [t, cols] of Object.entries(ADDED_COLUMNS)) {
    const have = new Set(all(`PRAGMA table_info("${t}")`).map((c) => c.name));
    for (const [c, type] of cols) if (!have.has(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`);
  }
  for (const [name, def] of Object.entries(MASTER_TABLES)) {
    db.exec(masterDDL(name, def));
    // 필드 추가 시 자동 ALTER
    const existing = new Set(all(`PRAGMA table_info("${name}")`).map((c) => c.name));
    for (const f of def.fields) {
      if (!existing.has(f.name)) db.exec(`ALTER TABLE "${name}" ADD COLUMN "${f.name}" ${sqlType(f)}`);
    }
  }
}
