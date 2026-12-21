# fatality.win Discord bot

Ticketisüsteem + Stripe maksed + serveri seadistus ühe käsuga.

## Mida bot teeb

| Käsk | Kes | Mida teeb |
|---|---|---|
| `/setup` | admin | Loob rollid (Support, Member, toote-rollid), kategooriad ja kanalid, postitab ticketi- ja poepaneeli. Olemasolevaid ei dubleeri. |
| `/ticketpanel` | admin | Postitab ticketi paneeli praegusesse kanalisse |
| `/shoppanel` | admin | Postitab poe paneeli praegusesse kanalisse |
| `/close` | avaja / tugi | Sulgeb ticketi |
| `/add @kasutaja`, `/remove @kasutaja` | tugi | Lisab/eemaldab kasutaja ticketis |
| `/payments @kasutaja` | admin | Näitab kasutaja viimaseid makseid |

**Ticketid:** kasutaja valib paneelist teema → bot loob privaatse kanali (näeb ainult tema + Support roll). Nupud: *Võta üle* ja *Sulge*. Sulgemisel läheb ärakiri (.txt) kanalisse `📁・ticket-logs` ja kasutajale DM-i, kanal kustutatakse. Üks avatud ticket korraga kasutaja kohta.

**Maksed:** kasutaja valib poe paneelist toote → bot annab isikliku Stripe Checkout lingi → pärast makset saadab Stripe webhooki → bot annab rolli, logib `💰・payment-logs` kanalisse ja saadab DM-i. Kuutellimuse lõppemisel võetakse roll automaatselt ära.

## 1. Discordi bot

1. Ava https://discord.com/developers/applications → **New Application** → nimi.
2. **Bot** vahekaart → **Reset Token** → kopeeri token (see on `DISCORD_TOKEN`). Ära jaga seda kellegagi.
3. Samas lülita sisse **Server Members Intent**.
4. **OAuth2 → URL Generator**: scopes `bot` ja `applications.commands`, permission **Administrator** → ava link ja lisa bot oma serverisse.
5. Discordis: Seaded → Advanced → **Developer Mode** sisse. Paremklõps serveri nimel → **Copy Server ID** (see on `GUILD_ID`).

## 2. Stripe

1. https://dashboard.stripe.com → **Product catalog** → loo iga toote jaoks toode ja hind (ühekordne või kuine). Kopeeri hinna ID (`price_...`).
2. **Developers → API keys** → Secret key (`sk_live_...` või testimiseks `sk_test_...`) = `STRIPE_SECRET_KEY`.
3. **Developers → Webhooks → Add endpoint**:
   - URL: `https://SINU-DOMEEN/stripe/webhook`
   - Sündmused: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated`, `customer.subscription.deleted`
   - Kopeeri **Signing secret** (`whsec_...`) = `STRIPE_WEBHOOK_SECRET`.

## 3. Tooted: `products.json`

```json
[
  { "key": "vip", "name": "VIP", "description": "VIP roll", "price_id": "price_...",
    "mode": "payment", "role": "VIP", "emoji": "💎" }
]
```
`mode`: `payment` (ühekordne) või `subscription` (kuutellimus, roll võetakse lõppemisel ära). `role` on Discordi rolli nimi; `/setup` loob selle.

## 4. Serveris (VPS)

Bot on paigaldatud kausta `/opt/fatality-bot` ja töötab systemd teenusena `fatality-bot` (taaskäivitub ise, ka pärast serveri restarti).

Saladuste sisestamine (tee seda ise, ära saada neid chatti):
```bash
ssh root@SINU_VPS
nano /opt/fatality-bot/.env          # täida DISCORD_TOKEN, GUILD_ID, STRIPE_*, PUBLIC_BASE_URL
nano /opt/fatality-bot/products.json # sinu tooted
systemctl restart fatality-bot
```

Kasulikud käsud:
```bash
systemctl status fatality-bot        # kas töötab
journalctl -u fatality-bot -f        # logid reaalajas
systemctl restart fatality-bot       # taaskäivita (nt pärast .env muutmist)
```

Webhook läheb läbi olemasoleva nginx-i: `deploy/nginx-location.conf` read lisatakse HTTPS server-plokki, bot ise kuulab ainult `127.0.0.1:8090`.

Uuendamine: kopeeri uus kood serverisse ja käivita `bash deploy/install.sh` uuesti (`.env`, `products.json` ja andmebaas jäävad alles), siis `systemctl restart fatality-bot`.

## 5. Discordis pärast käivitamist

1. Käivita `/setup`.
2. **Serveri seaded → Rollid**: lohista boti roll toote-rollidest **kõrgemale**, muidu ei saa bot rolle anda.
3. Anna oma tugimeeskonnale roll **Support**.
4. Testi: ava ticket, sulge see, tee testmakse (`sk_test_` võtmega ja kaardiga `4242 4242 4242 4242`).

Andmed (ticketid, maksed) on SQLite failis `/opt/fatality-bot/data/bot.db`.
