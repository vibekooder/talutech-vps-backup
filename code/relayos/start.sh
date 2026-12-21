#!/bin/bash
# RelayOS: üks käsk, mis kontrollib eeldused ja käivitab rakenduse localhostis.
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js puudub. Paigalda LTS versioon lehelt https://nodejs.org ja käivita see käsk uuesti."; open https://nodejs.org 2>/dev/null || true; exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$major" -lt 20 ]; then echo "Vaja on Node 20 või uuemat. Sul on $(node -v)."; exit 1; fi
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo "Lõin faili .env.local. Täida seal Supabase URL ja anon key (vajadusel OPENAI_API_KEY), salvesta ja käivita see käsk uuesti."
  open -e .env.local 2>/dev/null || true; exit 1
fi
if grep -q "YOUR-PROJECT\|YOUR-ANON-KEY" .env.local; then
  echo "Failis .env.local on veel näidisväärtused. Täida Supabase URL ja anon key ning käivita uuesti."; open -e .env.local 2>/dev/null || true; exit 1
fi
[ -d node_modules ] || { echo "Paigaldan pakette (esimesel korral 1–2 minutit)…"; npm install; }
(sleep 8; open http://localhost:3000 2>/dev/null || true) &
echo "Käivitan RelayOS-i: http://localhost:3000  (peatamiseks vajuta Ctrl+C)"
npm run dev
