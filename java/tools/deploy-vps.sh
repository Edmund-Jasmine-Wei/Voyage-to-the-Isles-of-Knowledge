#!/usr/bin/env bash
# 知屿行舟 · VPS 一键部署（从本机执行，支持 apt / dnf 两系）
# 用法: bash java/tools/deploy-vps.sh <公网IP> [域名]
#   口令首跑自动生成，存服务器 /etc/zhiyu.env（600）与本机 Temp
# 教训沉淀（2026-12-25 实机）：
#   - jar 必须是 spring-boot 肥包（>30MB）；8765 在跑时 package 会产出薄包，先杀进程
#   - systemd 必须 WorkingDirectory=/opt/zhiyu（肥包 codeSource 是 nested URI）
#   - sftp 传完必须远端 stat 校验大小
set -euo pipefail
IP="${1:?用法: deploy-vps.sh <公网IP> [域名]}"
DOMAIN="${2:-}"
JAR="java/target/zhiyu.jar"
SIZE=$(stat -c %s "$JAR" 2>/dev/null || wc -c <"$JAR")
[ "$SIZE" -gt 20000000 ] || { echo "jar 只有 $SIZE 字节，不是肥包：先杀占用进程再 mvn -f java/pom.xml package -DskipTests"; exit 1; }

SSH="ssh -o StrictHostKeyChecking=accept-new root@$IP"
$SSH 'if command -v apt-get >/dev/null; then export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq openjdk-21-jre-headless; else dnf install -y -q java-21-alibaba-dragonwell-headless 2>/dev/null || dnf install -y -q java-21-openjdk-headless; fi; java -version 2>&1 | head -1'
$SSH 'mkdir -p /opt/zhiyu/data'
tar czf /tmp/zhiyu-public.tgz -C public .
scp "$JAR" root@$IP:/opt/zhiyu/zhiyu.jar
scp /tmp/zhiyu-public.tgz root@$IP:/root/public.tgz
$SSH 'mkdir -p /opt/zhiyu/public && tar xzf /root/public.tgz -C /opt/zhiyu/public && rm /root/public.tgz && stat -c %s /opt/zhiyu/zhiyu.jar'

ALLOWED="$IP"; [ -n "$DOMAIN" ] && ALLOWED="$DOMAIN"
$SSH "test -f /etc/zhiyu.env || { PW=\$(head -c 24 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 22); printf 'ZHIYU_ACCESS_PASSWORD=%s\n' \"\$PW\" > /etc/zhiyu.env; }
grep -q ZHIYU_ALLOWED_HOST /etc/zhiyu.env || printf 'ZHIYU_ALLOWED_HOST=%s\nZHIYU_BIND=127.0.0.1\nZHIYU_DATA_DIR=/opt/zhiyu/data\nPORT=8080\n' '$ALLOWED' >> /etc/zhiyu.env
chmod 600 /etc/zhiyu.env
cat > /etc/systemd/system/zhiyu.service <<EOF
[Unit]
Description=Zhiyu Xingzhou
After=network.target
[Service]
WorkingDirectory=/opt/zhiyu
EnvironmentFile=/etc/zhiyu.env
ExecStart=/usr/bin/java -jar /opt/zhiyu/zhiyu.jar
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload && systemctl enable --now zhiyu && sleep 12 && systemctl is-active zhiyu && curl -s -m 5 http://127.0.0.1:8080/healthz"
echo
if [ -n "$DOMAIN" ] && $SSH 'command -v caddy' 2>/dev/null; then
  $SSH "grep -q '$DOMAIN' /etc/caddy/Caddyfile || printf '%s {\n  reverse_proxy 127.0.0.1:8080\n}\n' '$DOMAIN' >> /etc/caddy/Caddyfile; caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 && systemctl reload caddy"
  echo "==> https://$DOMAIN"
else
  echo "==> https://$IP （若平台已配 Caddy，把其 upstream 从旧端口改指 127.0.0.1:8080 即可白捡 HTTPS）"
fi
echo "==> 访问口令: $($SSH 'grep PASSWORD /etc/zhiyu.env | cut -d= -f2')"
