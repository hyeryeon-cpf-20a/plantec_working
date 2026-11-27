// 오프라인 설치 패키지 생성: release/plantec-permitting-<버전>.zip
// 인터넷이 되는 PC에서 실행 → ZIP 을 사내 서버로 복사 → 압축 해제 → deploy/windows/install.bat
// (사내 서버에는 Node.js 22 LTS 설치 파일만 별도로 필요)
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import AdmZip from 'adm-zip';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const stage = path.join(root, 'release', 'stage', 'plantec-permitting');
fs.rmSync(path.join(root, 'release', 'stage'), { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

console.log('1) 화면 빌드');
execSync('npm run build', { cwd: root, stdio: 'inherit' });

console.log('2) 파일 복사');
for (const item of ['server', 'shared', 'dist', 'deploy', 'docs', 'templates', 'scripts', 'package.json', 'package-lock.json', 'config.env.example', 'README.md', 'Dockerfile', 'docker-compose.yml', '.dockerignore']) {
  const src = path.join(root, item);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(stage, item), { recursive: true });
}

console.log('3) 운영용 구성요소 설치 (개발 도구 제외)');
execSync('npm ci --omit=dev --ignore-scripts', { cwd: stage, stdio: 'inherit' });

const out = path.join(root, 'release', `plantec-permitting-${pkg.version}.zip`);
const zip = new AdmZip();
zip.addLocalFolder(path.join(root, 'release', 'stage'));
zip.writeZip(out);
fs.rmSync(path.join(root, 'release', 'stage'), { recursive: true, force: true });
console.log(`완료: ${out} (${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
