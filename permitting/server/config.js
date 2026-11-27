// 설정 파일 로드: permitting/config.env (KEY=VALUE). 환경변수가 이미 있으면 환경변수 우선.
// 반드시 다른 서버 모듈보다 먼저 import 되어야 함 (db.js 가 PLANTEC_DATA_DIR 을 읽음).
import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = path.resolve(process.env.PLANTEC_CONFIG || path.join(import.meta.dirname, '..', 'config.env'));

if (fs.existsSync(CONFIG_FILE)) {
  for (const line of fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^["']|["']$/g, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
