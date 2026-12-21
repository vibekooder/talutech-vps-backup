#!/bin/bash
# Talutech VPS nightly backup -> private GitHub repo.
# Code/config in plain text, databases and secrets encrypted with age.
# Decrypt: age -d -i <private key file> file.age > file
set -euo pipefail
CONF=/etc/talutech-backup
REPO_DIR=/var/backups/talutech-git
RECIP=$(cat $CONF/recipient.txt)
export GIT_SSH_COMMAND="ssh -i /root/.ssh/talutech_backup_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
REMOTE=$(cat $CONF/remote.txt)

if [ ! -d "$REPO_DIR/.git" ]; then
  git clone -q "$REMOTE" "$REPO_DIR" 2>/dev/null || { mkdir -p "$REPO_DIR"; git -C "$REPO_DIR" init -q -b main; git -C "$REPO_DIR" remote add origin "$REMOTE"; }
fi
cd "$REPO_DIR"
git config user.name "talutech-vps"; git config user.email "backup@talutech.ee"

S="rsync -a --delete --delete-excluded"
EXC_SECRETS=(--exclude='.env' --exclude='.env.*' --exclude='*.env' --exclude='.secret' --exclude='*.db' --exclude='*.db-*' --exclude='__pycache__' --exclude='node_modules' --exclude='.next' --exclude='.npm' --exclude='venv' --exclude='.git')
mkdir -p code etc encrypted
$S "${EXC_SECRETS[@]}" /opt/talutech-admin/ code/talutech-admin/
$S "${EXC_SECRETS[@]}" /opt/talutech-klient/ code/talutech-klient/
$S "${EXC_SECRETS[@]}" /opt/relayos/ code/relayos/
$S "${EXC_SECRETS[@]}" /opt/owlet/src/ code/owlet-src/
$S "${EXC_SECRETS[@]}" --exclude='products.json' --exclude='data' /opt/fatality-bot/ code/fatality-bot/
for s in talutech portfolio demo; do $S /var/www/$s/ code/www-$s/; done
$S /etc/nginx/sites-available/ etc/nginx-sites/
mkdir -p etc/systemd etc/cron.d
for u in talutech-admin talutech-klient owlet relayos relayos-mail fatality-bot; do cp /etc/systemd/system/$u.* etc/systemd/ 2>/dev/null || true; done
cp /etc/cron.d/talutech-rik etc/cron.d/ 2>/dev/null || true
cp /usr/local/bin/talutech-backup.sh etc/

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
python3 - "$TMP/talutech.db" <<'PY'
import sqlite3, sys
src = sqlite3.connect("file:/opt/talutech-admin/talutech.db?mode=ro", uri=True)
dst = sqlite3.connect(sys.argv[1]); src.backup(dst); dst.close(); src.close()
PY
age -r "$RECIP" -o encrypted/talutech-admin.db.age "$TMP/talutech.db"
tar czf "$TMP/secrets.tgz" -C / --ignore-failed-read \
  opt/talutech-admin/.secret opt/talutech-klient/.secret etc/owlet.env \
  opt/relayos/.env.local opt/fatality-bot/.env opt/fatality-bot/products.json 2>/dev/null || true
age -r "$RECIP" -o encrypted/secrets.tgz.age "$TMP/secrets.tgz"

cat > README.md <<'MD'
# Talutech VPS varukoopia

Igaöine automaatne varukoopia serverist 185.80.131.227 (skript `etc/talutech-backup.sh`).

- `code/`, `etc/`: kood ja seadistused tavalisel kujul (ilma salasõnade, andmebaaside ja node_modules'ita).
- `encrypted/talutech-admin.db.age`: admini andmebaas (kliendid, projektid, arved), krüpteeritud.
- `encrypted/secrets.tgz.age`: .env failid ja võtmed, krüpteeritud.

Lahti krüpteerimine (vaja privaatvõtit, mida serveris ega siin repos pole):

    age -d -i talutech-varukoopia-votti.txt encrypted/talutech-admin.db.age > talutech.db
    age -d -i talutech-varukoopia-votti.txt encrypted/secrets.tgz.age | tar xz
MD

git add -A
if ! git diff --cached --quiet; then
  git commit -q -m "Varukoopia $(date -u +%Y-%m-%dT%H:%MZ)"
fi
git push -q origin main

# Local copies: drop ad-hoc backups older than 14 days
find /root/backups -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -rf {} + 2>/dev/null || true
echo "$(date -u +%FT%TZ) ok"
