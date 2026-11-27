// 필드 정의서(docs/02_field-definitions.md) + Excel Import Template(templates/*.xlsx) 생성
// 실행: npm run gen:docs   (DB 접속 없이 shared/schema.js 정의만 사용)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

process.env.PLANTEC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'plantec-gen-'));
const { MASTER_TABLES, RULE_VARIABLES, MILESTONES } = await import('../shared/schema.js');
const { openDb, closeDb } = await import('../server/db.js');
openDb();
const { workbookBuffer, fieldRows, TABLE_ORDER } = await import('../server/importer.js');
const P = await import('../shared/projectSchema.js');

const root = path.resolve(import.meta.dirname, '..');
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
let md = `# DB별 필드 정의서 (Field Definitions)

> 이 문서는 \`shared/schema.js\` / \`shared/projectSchema.js\` 에서 자동 생성됩니다 (\`npm run gen:docs\`). 직접 수정하지 마십시오.
> Excel Import Template: \`templates/PLANTEC_Import_Template_ALL.xlsx\` (전체), \`templates/by-table/<DB>.xlsx\` (DB별)

## 1. 공통 규칙

- **PK**: 각 DB의 고유 ID. 업로드 파일 내 중복 불가. 기존 ID와 같으면 "수정"으로 처리.
- **형식**: 문자 / 정수 / 숫자 / 날짜(YYYY-MM-DD) / 예·아니오(Y/N) / 선택값(허용값 중 하나) / 참조 ID / 조건식.
- **단위**: 숫자 칸에는 숫자만 입력. 단위는 항목에 고정되어 있으며(예: \`[일]\`, \`[ppm]\`) 단위 문자열이 포함되면 "단위 오류".
- **참조 ID**: 다른 DB의 PK. 같은 파일에서 함께 업로드하는 레코드도 참조 가능.
- **조건식**: Rule Engine 문법. 업로드 시 구문 검증.
- **공통 메타 필드** (모든 DB): \`data_class\`(REAL/TEST), \`verification_status\`, \`source_ref\`, \`effective_date\`, \`expiry_date\`, \`remarks\`.
- **버전**: Export 파일의 \`_rev\` 열을 유지하면 다른 사용자의 선행 수정과 충돌 시 "버전 충돌"로 반영이 거부됩니다.
- **삭제**: Master 레코드는 삭제하지 않고 비활성화하며 모든 변경은 rev와 함께 이력으로 보존됩니다.

## 2. 기준 공정일 (milestone) 코드

| 코드 | 의미 | Work Package 필드 |
|---|---|---|
${MILESTONES.map((m) => `| \`${m.key}\` | ${m.label} | ${m.wpField ? `\`${m.wpField}\`` : '(선행 인허가 / 증명서)'} |`).join('\n')}

## 3. 조건식 변수

| 변수 | 설명 |
|---|---|
${RULE_VARIABLES.map(([k, d]) => `| \`${esc(k)}\` | ${esc(d)} |`).join('\n')}

연산자: \`and or not == != > >= < <= in [..] contains + - * /\` · 함수: \`exists(x) coalesce(a,b) min max lower upper\`
3치 논리: 값이 없으면 UNKNOWN → 판정 "추가 정보 필요" (비대상 아님).

## 4. Master DB
`;
for (const t of TABLE_ORDER) {
  const d = MASTER_TABLES[t];
  md += `\n### ${t} — ${d.label}\n\n${d.desc} · PK: \`${d.pk}\`\n\n| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |\n|---|---|---|---|---|---|---|---|\n`;
  for (const f of fieldRows(t)) md += `| \`${f.field}\`${f.pk ? ' (PK)' : ''} | ${esc(f.label)} | ${f.type} | ${f.required} | ${esc(f.allowed)} | ${esc(f.unit)} | ${esc(f.ref)} | ${f.meta ? '[공통] ' : ''}${esc(f.desc)} |\n`;
}
md += `\n## 5. 프로젝트 업무 데이터 (화면 입력 항목)\n\nMaster DB와 분리된 프로젝트별 데이터입니다. (SQLite 테이블: projects, p_fluid, p_asset, work_package, project_permit, permit_doc_item, project_inspection, permit_supplement, permit_certificate)\n`;
for (const [name, label, fields] of [['PROJECT_FIELDS', '프로젝트 (PROJECT_MASTER)', P.PROJECT_FIELDS], ['PROJECT_SETTING_FIELDS', '프로젝트 설정', P.PROJECT_SETTING_FIELDS], ['FLUID_FIELDS', '프로젝트 유체 (p_fluid)', P.FLUID_FIELDS], ['ASSET_FIELDS', '설비·배관 (p_asset)', P.ASSET_FIELDS], ['WP_FIELDS', 'Work Package (WORK_PACKAGE)', P.WP_FIELDS], ['PERMIT_EDIT_FIELDS', '프로젝트 인허가 (PROJECT_PERMIT)', P.PERMIT_EDIT_FIELDS], ['DOC_ITEM_FIELDS', '제출서류 항목', P.DOC_ITEM_FIELDS], ['INSPECTION_FIELDS', '검사·감리 (PROJECT_INSPECTION)', P.INSPECTION_FIELDS], ['SUPPLEMENT_FIELDS', '보완요청 (PERMIT_SUPPLEMENT)', P.SUPPLEMENT_FIELDS], ['CERT_FIELDS', '허가증·증명서 (PERMIT_CERTIFICATE)', P.CERT_FIELDS]]) {
  md += `\n### ${label}\n\n| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |\n|---|---|---|---|---|---|---|\n`;
  for (const f of fields) md += `| \`${f.name}\` | ${esc(f.label)} | ${f.type}${f.readonly ? ' (자동)' : ''} | ${f.required ? 'Y' : ''} | ${esc(f.enum ? f.enum.filter(Boolean).join(' / ') : f.ref || '')} | ${esc(f.unit)} | ${esc(f.desc)} |\n`;
  void name;
}
fs.writeFileSync(path.join(root, 'docs', '02_field-definitions.md'), md);

fs.mkdirSync(path.join(root, 'templates', 'by-table'), { recursive: true });
fs.writeFileSync(path.join(root, 'templates', 'PLANTEC_Import_Template_ALL.xlsx'), await workbookBuffer(TABLE_ORDER));
for (const t of TABLE_ORDER) fs.writeFileSync(path.join(root, 'templates', 'by-table', `${t}.xlsx`), await workbookBuffer([t]));
closeDb();
fs.rmSync(process.env.PLANTEC_DATA_DIR, { recursive: true, force: true });
console.log('docs/02_field-definitions.md, templates/*.xlsx 생성 완료');
