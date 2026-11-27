#!/usr/bin/env bash
# PLANTEC Permitting System - Linux 서버 설치 (systemd 서비스)
# 사용: sudo ./deploy/linux/install.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
APPDIR="$(pwd)"
RUNUSER="${SUDO_USER:-root}"

[ "$(id -u)" -eq 0 ] || { echo "sudo 로 실행하세요."; exit 1; }
command -v node >/dev/null || { echo "Node.js 22.13 이상을 먼저 설치하세요."; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "Node.js 22 이상이 필요합니다: $(node -v)"; exit 1; }

echo "[1/4] 프로그램 준비"
if [ ! -f dist/index.html ]; then sudo -u "$RUNUSER" npm ci && sudo -u "$RUNUSER" npm run build
elif [ ! -d node_modules/express ]; then sudo -u "$RUNUSER" npm ci --omit=dev; fi

echo "[2/4] 설정 파일"
[ -f config.env ] || { cp config.env.example config.env; chown "$RUNUSER" config.env; echo "  config.env 생성"; }
mkdir -p logs data && chown -R "$RUNUSER" logs data

echo "[3/4] systemd 서비스 등록"
cat > /etc/systemd/system/plantec.service <<UNIT
[Unit]
Description=PLANTEC Permitting System
After=network.target

[Service]
Type=simple
User=${RUNUSER}
WorkingDirectory=${APPDIR}
ExecStart=$(command -v node) server/index.js
Restart=always
RestartSec=5
StandardOutput=append:${APPDIR}/logs/server.log
StandardError=append:${APPDIR}/logs/server.log

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now plantec

echo "[4/4] 확인"
PORT=$(grep -E '^PORT=' config.env | cut -d= -f2); PORT=${PORT:-8080}
sleep 3
if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null; then
  echo "설치 완료. 접속 주소:"; for ip in $(hostname -I); do echo "  http://${ip}:${PORT}"; done
  echo "최초 로그인: admin / admin (로그인 후 비밀번호 변경)"
  command -v firewall-cmd >/dev/null && echo "방화벽: sudo firewall-cmd --permanent --add-port=${PORT}/tcp && sudo firewall-cmd --reload"
  command -v ufw >/dev/null && echo "방화벽: sudo ufw allow ${PORT}/tcp"
else
  echo "서버 응답 없음 — journalctl -u plantec 또는 logs/server.log 확인"
fi
