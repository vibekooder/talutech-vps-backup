#!/usr/bin/env bash
# Paigaldab/uuendab boti Ubuntu serveris. Käivita rootina kaustas, kuhu kood kopeeriti:
#   sudo bash deploy/install.sh
set -euo pipefail
APP=/opt/fatality-bot
SRC="$(cd "$(dirname "$0")/.." && pwd)"

apt-get install -y python3-venv >/dev/null
id fatalitybot >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin fatalitybot
mkdir -p "$APP/data"
tar -C "$SRC" --exclude=./.env --exclude=./products.json --exclude=./data --exclude=./venv -cf - . | tar -C "$APP" -xf -
[ -f "$APP/.env" ] || { cp "$APP/.env.example" "$APP/.env"; }
[ -f "$APP/products.json" ] || cp "$APP/products.example.json" "$APP/products.json"
python3 -m venv "$APP/venv"
"$APP/venv/bin/pip" install -q --upgrade pip
"$APP/venv/bin/pip" install -q -r "$APP/requirements.txt"
chown -R fatalitybot:fatalitybot "$APP"
chmod 600 "$APP/.env"
cp "$APP/deploy/fatality-bot.service" /etc/systemd/system/fatality-bot.service
systemctl daemon-reload
systemctl enable fatality-bot >/dev/null
echo "Paigaldatud. Täida $APP/.env ja $APP/products.json, siis: systemctl restart fatality-bot"
