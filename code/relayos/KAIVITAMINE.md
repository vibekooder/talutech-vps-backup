# RelayOS käivitamine sinu arvutis

1. Paigalda Node.js (LTS): https://nodejs.org. Kontrolli Terminalis: `node -v` peab näitama v20 või uuemat.
2. Loo tasuta Supabase projekt: https://supabase.com → New project.
3. Supabase → **SQL Editor** → New query → kopeeri kogu fail `supabase/setup.sql` → **Run**.
4. Supabase → **Authentication → URL Configuration**:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: lisa `http://localhost:3000/auth/callback`
5. Projekti kaustas: kopeeri `.env.example` → `.env.local` ja täida:
   - `NEXT_PUBLIC_SUPABASE_URL` ja `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Project Settings → API)
   - `OPENAI_API_KEY` (https://platform.openai.com/api-keys). Ilma selleta töötab kõik peale AI nuppude.
6. Terminalis projekti kaustas:
   ```
   npm install
   npm run dev
   ```
7. Ava brauseris http://localhost:3000 → Create account → kinnita e-post → loo workspace.

Kui midagi läheb katki, kopeeri Terminali veateade Claude'ile.

---

# Paigaldus Ubuntu VPS-i (avalik, HTTPS-iga)

Eeldused: Ubuntu 22.04 või 24.04, sudo-õigustega kasutaja, domeen (nt `app.talutech.ee`).

1. **DNS:** lisa domeeni haldurisse A-kirje `app.sinudomeen.ee → VPS-i IP`.
2. **Kopeeri projekt VPS-i** (Maci Terminalis, asenda `kasutaja` ja `IP`):
   ```
   rsync -av --exclude node_modules --exclude .next --exclude .env.local ~/Documents/relayos/ kasutaja@IP:~/relayos/
   ```
3. **Logi VPS-i ja käivita paigaldus:**
   ```
   ssh kasutaja@IP
   sudo bash ~/relayos/deploy/setup-vps.sh app.sinudomeen.ee sinu@email.ee
   ```
   Skript küsib Supabase URL-i, publishable key ja (soovi korral) OpenAI võtme. Need salvestatakse ainult serverisse.
4. **Supabase → Authentication → URL Configuration:** Site URL `https://app.sinudomeen.ee`, Redirect URLs lisa `https://app.sinudomeen.ee/auth/callback`.
5. Ava `https://app.sinudomeen.ee`.

**Uuendamine:** kopeeri uus kood sama `rsync` käsuga ja käivita sama `sudo bash ...setup-vps.sh` käsk uuesti. Võtmed jäävad alles.
**Logid:** `sudo journalctl -u relayos -f`
