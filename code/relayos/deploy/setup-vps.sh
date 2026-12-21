#!/usr/bin/env bash
# RelayOS: install or update on Ubuntu 22.04 / 24.04 with HTTPS.
# Usage:  sudo bash deploy/setup-vps.sh app.yourdomain.com [you@email.com]
# Re-run the same command later to deploy an updated copy of the code.
set -euo pipefail

DOMAIN="${1:-}"; EMAIL="${2:-}"
APP_DIR=/opt/relayos; APP_USER=relayos; PORT=3000
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die()  { printf '\n\033[31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run with sudo: sudo bash $0 <domain>"
[[ -n "$DOMAIN" ]] || die "Give your domain: sudo bash $0 app.yourdomain.com"
[[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$ ]] || die "That does not look like a domain: $DOMAIN"
[[ -f "$SRC_DIR/package.json" && -d "$SRC_DIR/app" ]] || die "Run this from inside the copied relayos folder (package.json not found in $SRC_DIR)"
. /etc/os-release; [[ "${ID:-}" == "ubuntu" ]] || die "This script supports Ubuntu only (found: ${PRETTY_NAME:-unknown})"

echo "Web server mode: nginx"
say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg rsync dnsutils openssl nginx certbot python3-certbot-nginx >/dev/null

# The service runs as a system user, so Node must be installed system-wide (not via nvm in a home folder)
NODE_BIN=$(command -v node || true)
if [[ -z "$NODE_BIN" || ! "$NODE_BIN" =~ ^/usr/(local/)?bin/ ]] || [[ $("$NODE_BIN" -p 'process.versions.node.split(".")[0]') -lt 20 ]]; then
  say "Installing Node.js 22 LTS"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
NODE_BIN=$(command -v node); [[ "$NODE_BIN" =~ ^/usr/(local/)?bin/ ]] || NODE_BIN=/usr/bin/node
echo "Node $("$NODE_BIN" -v) at $NODE_BIN"

# Next.js builds need ~1.5 GB RAM; add swap on small servers
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [[ $MEM_MB -lt 2000 ]] && [[ -z "$(swapon --show --noheadings)" ]]; then
  say "Adding 2 GB swap (server has ${MEM_MB} MB RAM)"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "Copying the app to $APP_DIR"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_DIR"
if [[ "$SRC_DIR" != "$APP_DIR" ]]; then
  rsync -a --delete --exclude node_modules --exclude .next --exclude .env --exclude '.env*.local' --exclude .git "$SRC_DIR"/ "$APP_DIR"/
fi

ENV_FILE="$APP_DIR/.env.local"
if [[ ! -f "$ENV_FILE" ]]; then
  say "Configuring secrets (stored only on this server, readable only by the app)"
  read -rp  "Supabase Project URL (https://xxxx.supabase.co): " SB_URL
  [[ "$SB_URL" =~ ^https://[a-z0-9]+\.supabase\.co/?$ ]] || die "Unexpected Supabase URL: $SB_URL"
  read -rp  "Supabase publishable / anon key: " SB_KEY
  [[ -n "$SB_KEY" && "$SB_KEY" != *service_role* && "$SB_KEY" != sb_secret_* ]] || die "Use the publishable/anon key, never the secret or service_role key"
  read -rsp "OpenAI API key (press Enter to skip, AI stays off): " OAI_KEY; echo
  umask 077
  cat > "$ENV_FILE" <<ENV
NEXT_PUBLIC_SUPABASE_URL=${SB_URL%/}
NEXT_PUBLIC_SUPABASE_ANON_KEY=$SB_KEY
NEXT_PUBLIC_SITE_URL=https://$DOMAIN
NEXT_PUBLIC_BRAND_NAME=RelayOS
OPENAI_API_KEY=$OAI_KEY
OPENAI_MODEL=gpt-6-luna
ENV
else
  echo "Keeping existing $ENV_FILE (delete it and re-run to enter new keys)"
  sed -i "s#^NEXT_PUBLIC_SITE_URL=.*#NEXT_PUBLIC_SITE_URL=https://$DOMAIN#" "$ENV_FILE"
fi
# Email: generated secrets (never leave this server) and the Supabase service role key for background mail sync
grep -q '^MAIL_ENCRYPTION_KEY=.\+' "$ENV_FILE" || echo "MAIL_ENCRYPTION_KEY=$(openssl rand -hex 32)" >> "$ENV_FILE"
grep -q '^CRON_SECRET=.\+' "$ENV_FILE" || echo "CRON_SECRET=$(openssl rand -hex 32)" >> "$ENV_FILE"
if ! grep -q '^SUPABASE_SERVICE_ROLE_KEY=.\+' "$ENV_FILE"; then
  if [[ -t 0 ]]; then
    say "Email needs the Supabase secret key (Project Settings -> API Keys -> secret / service_role). It stays on this server."
    read -rsp "Supabase secret key (press Enter to skip, email stays off): " SB_SECRET; echo
    if [[ -n "$SB_SECRET" ]]; then
      [[ "$SB_SECRET" == sb_secret_* || "$SB_SECRET" == eyJ* ]] || die "That does not look like a Supabase secret / service_role key"
      sed -i '/^SUPABASE_SERVICE_ROLE_KEY=/d' "$ENV_FILE"; echo "SUPABASE_SERVICE_ROLE_KEY=$SB_SECRET" >> "$ENV_FILE"
    fi
  else
    echo "Email stays off until SUPABASE_SERVICE_ROLE_KEY is added (re-run this script in a terminal to enter it)."
  fi
fi
if ! grep -q '^OPENAI_API_KEY=.\+' "$ENV_FILE" && [[ -t 0 ]]; then
  say "AI features and agents need an OpenAI API key (platform.openai.com/api-keys). It stays on this server."
  read -rsp "OpenAI API key (press Enter to skip, AI stays off): " OAI_NEW; echo
  if [[ -n "$OAI_NEW" ]]; then
    [[ "$OAI_NEW" == sk-* ]] || die "That does not look like an OpenAI API key (it should start with sk-)"
    sed -i '/^OPENAI_API_KEY=/d' "$ENV_FILE"; echo "OPENAI_API_KEY=$OAI_NEW" >> "$ENV_FILE"
  fi
fi
# Payments: run with SETUP_STRIPE=1 in a terminal to enter the Stripe keys (all stay on this server)
if [[ "${SETUP_STRIPE:-}" == 1 && -t 0 ]]; then
  say "Stripe billing: keys from dashboard.stripe.com -> Developers, price IDs from Product catalog. Enter skips a value."
  set_env() { sed -i "/^$1=/d" "$ENV_FILE"; echo "$1=$2" >> "$ENV_FILE"; }
  read -rsp "Stripe secret key (sk_live_... or sk_test_...): " V; echo; [[ -z "$V" ]] || { [[ "$V" == sk_* || "$V" == rk_* ]] || die "Not a Stripe secret key"; set_env STRIPE_SECRET_KEY "$V"; }
  read -rsp "Stripe webhook signing secret (whsec_...): " V; echo; [[ -z "$V" ]] || { [[ "$V" == whsec_* ]] || die "Not a webhook secret"; set_env STRIPE_WEBHOOK_SECRET "$V"; }
  for P in STARTER PRO BUSINESS; do read -rp "Price ID for $P (price_...): " V; [[ -z "$V" ]] || { [[ "$V" == price_* ]] || die "Not a price ID"; set_env "STRIPE_PRICE_$P" "$V"; }; done
  say "Webhook endpoint to add in Stripe: https://$DOMAIN/api/billing/webhook (events: checkout.session.completed, customer.subscription.*)"
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"; chmod 600 "$ENV_FILE"

say "Installing dependencies and building (2-5 minutes)"
sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR' && npm ci --no-audit --no-fund --loglevel=error && npm run build"

say "Creating the relayos service (starts on boot, restarts on crash)"
cat > /etc/systemd/system/relayos.service <<UNIT
[Unit]
Description=RelayOS web app
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
ExecStart=$NODE_BIN $APP_DIR/node_modules/next/dist/bin/next start -p $PORT -H 127.0.0.1
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$APP_DIR/.next

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable relayos >/dev/null 2>&1
systemctl restart relayos

say "Scheduling the email check (every minute)"
cat > /etc/systemd/system/relayos-mail.service <<UNIT
[Unit]
Description=RelayOS: fetch new email
After=relayos.service

[Service]
Type=oneshot
EnvironmentFile=$ENV_FILE
ExecStart=/bin/sh -c 'curl -fsS -m 240 -X POST -H "x-cron-secret: \$\$CRON_SECRET" http://127.0.0.1:$PORT/api/mail/poll >/dev/null'
UNIT
cat > /etc/systemd/system/relayos-mail.timer <<UNIT
[Unit]
Description=RelayOS: fetch new email every minute

[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
AccuracySec=10s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now relayos-mail.timer >/dev/null 2>&1

say "Configuring nginx for $DOMAIN (other sites on this server are left untouched)"
if systemctl is-active --quiet caddy 2>/dev/null; then
  echo "Stopping Caddy left over from an older version of this script (it blocks ports 80/443 for nginx)"
  systemctl disable --now caddy >/dev/null 2>&1 || true
fi
cat > /etc/nginx/sites-available/relayos <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    client_max_body_size 10m;
    proxy_buffer_size 32k;
    proxy_buffers 8 32k;
    proxy_busy_buffers_size 64k;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
NGINX
ln -sf /etc/nginx/sites-available/relayos /etc/nginx/sites-enabled/relayos
nginx -t
systemctl enable nginx >/dev/null 2>&1; systemctl reload nginx 2>/dev/null || systemctl restart nginx

# The firewall is not changed. If ufw is active, make sure web traffic is allowed.
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
fi

say "Checking"
for _ in $(seq 1 20); do curl -fsS -o /dev/null "http://127.0.0.1:$PORT" && break; sleep 2; done
if curl -fsS -o /dev/null "http://127.0.0.1:$PORT"; then echo "App is running on 127.0.0.1:$PORT"; else
  echo "App did not answer. Logs:"; journalctl -u relayos -n 40 --no-pager; exit 1; fi
SERVER_IP=$(curl -fsS4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
DNS_IP=$(dig +short A "$DOMAIN" | tail -1)
if [[ "$DNS_IP" != "$SERVER_IP" ]]; then
  echo "WARNING: $DOMAIN points to '${DNS_IP:-nothing}', this server is $SERVER_IP."
  echo "Create an A record: $DOMAIN -> $SERVER_IP. HTTPS starts working a few minutes after DNS updates."
fi

if [[ "$DNS_IP" == "$SERVER_IP" || -f /etc/letsencrypt/live/$DOMAIN/fullchain.pem ]]; then
  say "HTTPS certificate (Let's Encrypt)"
  if [[ -n "$EMAIL" ]]; then CB_MAIL=(-m "$EMAIL"); else CB_MAIL=(--register-unsafely-without-email); fi
  certbot --nginx -d "$DOMAIN" --redirect --non-interactive --agree-tos --keep-until-expiring "${CB_MAIL[@]}" \
    || echo "WARNING: certificate failed. Fix DNS, then run: certbot --nginx -d $DOMAIN --redirect"
fi

cat <<DONE

(web server: nginx, site file /etc/nginx/sites-available/relayos)

RelayOS is deployed: https://$DOMAIN

Last step in Supabase -> Authentication -> URL Configuration:
  Site URL:       https://$DOMAIN
  Redirect URLs:  https://$DOMAIN/auth/callback

Useful commands:
  sudo systemctl status relayos         # is it running
  sudo journalctl -u relayos -f         # live logs
  sudo bash ~/relayos/deploy/setup-vps.sh $DOMAIN  # redeploy after copying new code to ~/relayos
DONE
