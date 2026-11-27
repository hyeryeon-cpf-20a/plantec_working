# 사내 서버 설치 안내서 (IT 담당자용)

PLANTEC Permitting System을 회사 서버 1대에 설치하면, 직원들은 **별도 설치 없이 브라우저(Chrome·Edge)로 `http://서버주소:8080`에 접속**해 사용합니다. 데이터와 첨부파일은 그 서버에만 저장되며 외부로 전송되지 않습니다.

```
 직원 PC (브라우저) ──┐
 직원 PC (브라우저) ──┼── 사내망 ──► 사내 서버 (PLANTEC, 포트 8080)
 직원 PC (브라우저) ──┘                  └─ data\  (DB · 첨부파일 · 자동 백업)
```

## 1. 서버 준비

| 항목 | 권장 |
|---|---|
| OS | Windows Server 2016 이상 / Windows 10·11 / Linux (Ubuntu 22.04, RHEL 8 이상) |
| CPU / 메모리 | 2코어 / 4GB 이상 (동시 사용자 50명 내외 기준) |
| 디스크 | 프로그램 200MB + 첨부파일 용량 (data 폴더는 백업 대상 드라이브 권장) |
| 소프트웨어 | **Node.js 22 LTS (22.13 이상)** — nodejs.org 의 Windows Installer(.msi)를 받아 설치 |
| 네트워크 | 직원 PC → 서버 TCP 8080 (포트 변경 가능) |
| 고정 IP / DNS | 서버에 고정 IP 지정, 가능하면 사내 DNS 이름 등록 (예: `plantec.회사.local`) |

## 2. 설치 파일 받기

**방법 A — 오프라인 설치 패키지 (권장, 서버에 인터넷 불필요)**
인터넷이 되는 PC에서 한 번만:
```bash
cd permitting
npm install
npm run package
```
→ `release/plantec-permitting-0.1.0.zip` 생성 (화면·서버 구성요소 포함). 이 ZIP과 Node.js 설치 파일(.msi)을 서버로 복사합니다.

**방법 B — 저장소 그대로 복사**: 서버에서 `npm ci`가 실행되므로 인터넷 또는 사내 npm 미러가 필요합니다.

## 3-1. Windows 서버 설치

1. Node.js 22 LTS(.msi) 설치.
2. ZIP을 원하는 위치에 압축 해제 (예: `D:\PLANTEC\plantec-permitting`).
3. `deploy\windows\install.bat` 을 **마우스 오른쪽 클릭 → 관리자 권한으로 실행**.
   - `config.env` 생성 (사내망 공유, 포트 8080, 매일 02시 자동 백업)
   - Windows 방화벽 인바운드 TCP 8080 허용
   - 작업 스케줄러에 "PLANTEC Permitting System" 등록 → **서버 재부팅 시 자동 실행**
   - 서버 시작 후 직원 접속 주소 표시
4. 직원 PC 브라우저에서 표시된 주소로 접속 확인.

| 파일 | 용도 |
|---|---|
| `deploy\windows\install.bat` | 설치 / 설정 변경 후 재등록 (관리자) |
| `deploy\windows\start.bat` · `stop.bat` | 서버 시작 · 중지 |
| `deploy\windows\uninstall.bat` | 자동 실행·방화벽 규칙 제거 (데이터는 보존) |
| `logs\server.log` | 서버 로그 |

## 3-2. Linux 서버 설치

```bash
unzip plantec-permitting-0.1.0.zip && cd plantec-permitting
```
```bash
sudo ./deploy/linux/install.sh
```
systemd 서비스 `plantec`로 등록되어 부팅 시 자동 실행됩니다. 관리: `sudo systemctl status|restart|stop plantec`. 방화벽은 스크립트가 안내하는 명령으로 열어 주세요.

## 3-3. Docker

```bash
docker compose up -d
```
데이터는 `./data` 볼륨에 저장됩니다. (컨테이너 환경이 있는 경우)

## 4. 설정 (`config.env`)

| 항목 | 기본값 | 설명 |
|---|---|---|
| `HOST` | 0.0.0.0 | 사내망 접속 허용. `127.0.0.1`이면 서버 PC에서만 접속 |
| `PORT` | 8080 | 접속 포트 (변경 시 install.bat 재실행 → 방화벽 갱신) |
| `PLANTEC_DATA_DIR` | `data` | DB·첨부·백업 저장 위치 (예: `D:\PLANTEC\data`, 사내 백업 대상 드라이브) |
| `PLANTEC_MAX_UPLOAD_MB` | 500 | 첨부파일 최대 크기 |
| `PLANTEC_BACKUP_HOUR` | 2 | 매일 자동 백업 시각 (비우면 끔) |
| `PLANTEC_BACKUP_KEEP` | 30 | 자동 백업 보관 개수 |
| `PLANTEC_SESSION_HOURS` | 12 | 로그인 유지 시간 |

설정 변경 후 서비스 재시작(Windows: stop.bat → start.bat / Linux: `systemctl restart plantec`).

## 5. 최초 설정 (관리자)

1. `admin` / `admin` 로그인 → 비밀번호 변경 (필수).
2. **Settings → 사용자 관리**: 직원 계정 생성 (초기 비밀번호 전달 → 첫 로그인 시 본인 변경).
   - ADMIN: 시스템 관리 · DB_ADMIN: 법령 DB 관리 · USER: 업무 · VIEWER: 조회
3. 프로젝트 생성 후 **프로젝트 설정 → 사용자 권한**에서 참여자 지정 (OWNER/EDITOR/VIEWER).
4. 법령 DB 담당자(DB_ADMIN)가 **Database → Excel Import / Export**로 검증된 법령 데이터 등록 (`docs/03_operation-guide.md` 3장).

## 6. 백업 · 복구

- 자동: 매일 지정 시각 `data\backups\plantec-backup-날짜-auto.zip` (DB + 첨부 원본 + 법령 버전).
- 수동: Settings → 백업 및 복구 → 지금 백업 / 다운로드 / 복구.
- **`data` 폴더(또는 backups 폴더)를 사내 백업 시스템 대상에 포함**하세요. 서버 디스크 장애 대비.
- 서버 이전: 새 서버에 설치 → 백업 ZIP 업로드 복구 (또는 `data` 폴더 통째로 복사).

## 7. 업데이트

1. 지금 백업 실행.
2. `stop.bat` (또는 `systemctl stop plantec`).
3. 새 버전 ZIP을 같은 폴더에 덮어쓰기 — **`data` 폴더와 `config.env`는 유지**.
4. `install.bat` 재실행 (또는 `systemctl start plantec`). DB 구조는 시작 시 자동 갱신됩니다.

## 8. HTTPS (선택)

사내 보안 정책상 HTTPS가 필요하면 IIS(ARR 역방향 프록시) 또는 nginx 앞단에 사내 인증서를 적용하고 `http://127.0.0.1:8080`으로 전달하세요. 이 경우 `HOST=127.0.0.1`로 두어 직접 접속을 막을 수 있습니다.

## 9. 점검

| 증상 | 확인 |
|---|---|
| 직원 PC에서 접속 안 됨 | 서버에서 `http://127.0.0.1:8080` 접속되는지 → 방화벽(8080), `HOST=0.0.0.0` 확인 |
| 서버 시작 안 됨 | `logs\server.log` — "포트 사용 중"이면 `PORT` 변경 |
| 상태 모니터링 | `http://서버:8080/api/health` → `{"status":"ok"}` |
| 비밀번호 분실 | ADMIN이 사용자 관리에서 재설정 |
