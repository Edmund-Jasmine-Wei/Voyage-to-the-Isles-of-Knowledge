#!/usr/bin/env bash
# 知屿行舟 · 香港/海外 VPS 一键部署（从本机执行）
# 用法: bash java/tools/deploy-vps.sh <公网IP> [域名，可选]
#   有域名 → Caddy 自动 HTTPS；无域名 → 80 端口明文 + Basic 口令（建议尽快补域名）
# 需要: 服务器 root 密码已配好、安全组已放行 80/443；本机有 ssh/scp 与打好的 jar
set -euo pipefail
IP="${1:?用法: deploy-vps.sh <公网IP> [域名]}"
DOMAIN="${2:-}"
JAR="java/target/zhiyu.jar"
[ -f "$JAR" ] || { echo "先 mvn -q -f java/pom.xml package -DskipTests"; exit 1; }

ssh root@"$IP" 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq openjdk-21-jre-headless curl'
ssh root@"$IP" 'mkdir -p /opt/zhiyu/data /opt/zhiyu/public'
scp "$JAR" root@"$IP":/opt/zhiyu/zhiyu.jar
scp -r public/. root@"$IP":/opt/zhiyu/public/

# 口令：首次生成并落盘 600，之后重跑沿用
ssh root@"$IP" 'test -f /etc/zhiyu.env || { PW=$(head -c 24 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 22); printf "ZHIYU_ACCESS_PASSWORD=%s\n" "$PW" > /etc/zhiyu.env; chmod 600 /etc/zhiyu.env; }'

ALLOWED="$IP"
[ -n "$DOMAIN" ] && ALLOWED="$DOMAIN"
ssh root@"$IP" "grep -q ZHIYU_ALLOWED_HOST /etc/zhiyu.env || printf 'ZHIYU_ALLOWED_HOST=%s\nZHIYU_BIND=0.0.0.0\nZHIYU_DATA_DIR=/opt/zhiyu/data\nPORT=8080\n' '$ALLOWED' >> /etc/zhiyu.env"

ssh root@"$IP" 'cat > /etc/systemd/system/zhiyu.service <<EOF
[Unit]
Description=Zhiyu Xingzhou
After=network.target
[Service]
EnvironmentFile=/etc/zhiyu.env
ExecStart=/usr/bin/java -jar /opt/zhiyu/zhiyu.jar
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload && systemctl enable --now zhiyu.service && sleep 6 && curl -sf http://127.0.0.1:8080/healthz'

if [ -n "$DOMAIN" ]; then
  ssh root@"$IP" 'export DEBIAN_FRONTEND=noninteractive; apt-get install -y -qq caddy || { curl -1sLf "https://dl.cloudsmith.io/public/caddy/stable/setup.deb.sh" | bash && apt-get install -y -qq caddy; }'
  ssh root@"$IP" "printf '%s {\n  reverse_proxy 127.0.0.1:8080\n}\n' '$DOMAIN' > /etc/caddy/Caddyfile && systemctl restart caddy"
  echo "==> https://$DOMAIN  （口令见下）"
else
  echo "==> http://$IP  （明文传输，尽快补域名换 HTTPS）"
fi
echo "==> 访问口令: $(ssh root@"$IP" 'cat /etc/zhiyu.env | grep PASSWORD | cut -d= -f2')"
echo "==> 记得: 域名解析 A 记录指向 $IP；安全组放行 80/443"
