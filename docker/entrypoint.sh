#!/bin/sh
set -e

SSL_DIR=/etc/nginx/ssl
mkdir -p "$SSL_DIR"

# 生成自签证书，SAN 包含：localhost、127.0.0.1，以及 SERVER_HOSTS 中传入的 IP/域名
# 例如 SERVER_HOSTS="172.29.184.249 192.168.16.3 support.school.local"
# 用去重逻辑避免 SERVER_HOSTS 里再写 localhost 时出现重复的 DNS:localhost
HOSTS="DNS:localhost,IP:127.0.0.1"

if [ -n "$SERVER_HOSTS" ]; then
    for h in $(echo "$SERVER_HOSTS" | tr ',' ' '); do
        h=$(echo "$h" | xargs)
        [ -z "$h" ] && continue
        # localhost 默认已加入，跳过重复项
        [ "$h" = "localhost" ] && continue
        case "$h" in
            [0-9]*.[0-9]*.[0-9]*.[0-9]*) entry="IP:$h" ;;
            *)                            entry="DNS:$h" ;;
        esac
        case ",$HOSTS," in
            *",$entry,"*) ;;                 # 已存在则跳过，避免重复
            *) HOSTS="$HOSTS,$entry" ;;
        esac
    done
fi

echo "[entrypoint] 生成自签证书，SAN = $HOSTS"
openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
    -keyout "$SSL_DIR/server.key" \
    -out "$SSL_DIR/server.crt" \
    -subj "/CN=remotecontrol/O=Campus IT/CN=remotecontrol" \
    -addext "subjectAltName=$HOSTS" \
    -addext "basicConstraints=CA:TRUE" \
    -addext "keyUsage=digitalSignature,keyEncipherment,keyCertSign" 2>/dev/null

chmod 600 "$SSL_DIR/server.key"
echo "[entrypoint] 证书已生成: $SSL_DIR/server.crt"

# 启动 Next.js（后台），再通过 nginx 提供 HTTPS（前台）
echo "[entrypoint] 启动 Next.js (port 3000)..."
npm run start &
NEXT_PID=$!

echo "[entrypoint] 启动 WebSocket 中继 (port 3100)..."
node relay/server.js &
RELAY_PID=$!

echo "[entrypoint] 启动 nginx (HTTPS 443 / HTTP 80 跳转)..."
nginx -g 'daemon off;' &
NGINX_PID=$!

# 任一进程退出则关闭其余进程（dash 不支持 wait -n，用轮询检测）
trap 'kill $NEXT_PID $RELAY_PID $NGINX_PID 2>/dev/null || true' EXIT INT TERM
while kill -0 $NEXT_PID 2>/dev/null && kill -0 $RELAY_PID 2>/dev/null && kill -0 $NGINX_PID 2>/dev/null; do
    sleep 2
done

echo "[entrypoint] 有进程退出，正在关闭其他进程..."
kill $NEXT_PID $RELAY_PID $NGINX_PID 2>/dev/null || true
