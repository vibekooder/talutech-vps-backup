#!/usr/bin/env python3
"""Talutech kliendiportaal (klient.talutech.ee).

Read-only view of a client's projects, devices and invoices from the admin
SQLite DB. Login by e-mailed magic link. Never writes to the admin DB.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import importlib.util
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BASE_DIR = Path(__file__).resolve().parent
ADMIN_DIR = Path(os.environ.get("TALUTECH_ADMIN_DIR", "/opt/talutech-admin"))
DB_PATH = Path(os.environ.get("TALUTECH_DB", ADMIN_DIR / "talutech.db"))
SECRET_PATH = Path(os.environ.get("KLIENT_SECRET", BASE_DIR / ".secret"))
HOST = os.environ.get("KLIENT_HOST", "127.0.0.1")
PORT = int(os.environ.get("KLIENT_PORT", "8091"))
ORIGIN = os.environ.get("KLIENT_ORIGIN", "https://klient.talutech.ee")
DRY_RUN = os.environ.get("KLIENT_DRY_RUN") == "1"  # print links instead of mailing
COOKIE = "tt_klient"
SESSION_TTL = 30 * 24 * 3600
LINK_TTL = 15 * 60
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Reuse the admin's mail sending (same provider/config as admin notifications).
sys.path.insert(0, str(ADMIN_DIR))
_spec = importlib.util.spec_from_file_location("talutech_admin_server", ADMIN_DIR / "server.py")
admin = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(admin)  # type: ignore[union-attr]


def load_secret() -> bytes:
    if SECRET_PATH.exists() and SECRET_PATH.read_text().strip():
        return SECRET_PATH.read_text().strip().encode()
    s = secrets.token_hex(32)
    SECRET_PATH.write_text(s)
    os.chmod(SECRET_PATH, 0o600)
    return s.encode()


SECRET = load_secret()


def sign(data: dict) -> str:
    payload = base64.urlsafe_b64encode(json.dumps(data, separators=(",", ":")).encode()).decode().rstrip("=")
    sig = hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def unsign(token: str, kind: str) -> dict | None:
    try:
        payload, sig = token.split(".", 1)
        if not hmac.compare_digest(sig, hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest()):
            return None
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if data.get("k") != kind or int(data.get("exp", 0)) < time.time():
            return None
        return data
    except Exception:
        return None


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def norm(email: str) -> str:
    return (email or "").strip().lower()


def known_email(conn: sqlite3.Connection, email: str) -> bool:
    q = """SELECT 1 FROM projects WHERE is_sample=0 AND lower(trim(client_contact))=?
           UNION SELECT 1 FROM devices WHERE lower(trim(client_email))=? LIMIT 1"""
    return conn.execute(q, (email, email)).fetchone() is not None


def client_data(conn: sqlite3.Connection, email: str) -> dict:
    projects = conn.execute(
        """SELECT id, title, client_name, category, status, quoted_amount, paid_amount, due_date,
                  description, client_status, client_status_updated_at, created_at, updated_at
           FROM projects WHERE is_sample=0 AND lower(trim(client_contact))=?
           ORDER BY CASE WHEN status IN ('Valmis','Tühistatud') THEN 1 ELSE 0 END, updated_at DESC""",
        (email,),
    ).fetchall()
    devices = conn.execute(
        """SELECT device_code, device_type, brand_model, client_name, issue, service_type, status,
                  estimated_price, final_price, received_at, client_status, client_status_updated_at, updated_at
           FROM devices WHERE lower(trim(client_email))=?
           ORDER BY CASE WHEN status IN ('Üle antud','Ei saa parandada') THEN 1 ELSE 0 END, received_at DESC""",
        (email,),
    ).fetchall()
    pids = [p["id"] for p in projects]
    invoices = []
    if pids:
        ph = ",".join("?" * len(pids))
        invoices = conn.execute(
            f"""SELECT t.date, t.description, t.amount, t.payment_status, t.invoice_no, p.title AS project
                FROM transactions t JOIN projects p ON p.id=t.project_id
                WHERE t.is_sample=0 AND t.type='Tulu' AND t.project_id IN ({ph})
                ORDER BY t.date DESC""",
            pids,
        ).fetchall()
    names = [r["client_name"] for r in list(projects) + list(devices) if r["client_name"]]
    proj = []
    for p in projects:
        d = dict(p)
        d.pop("id")
        d.pop("client_name")
        proj.append(d)
    dev = []
    for r in devices:
        d = dict(r)
        d.pop("client_name")
        dev.append(d)
    return {"email": email, "name": names[0] if names else "", "projects": proj, "devices": dev,
            "invoices": [dict(i) for i in invoices]}


# Simple in-memory rate limiting and single-use link tracking.
_lock = threading.Lock()
_hits: dict[str, list[float]] = {}
_used: dict[str, float] = {}


def allow(key: str, limit: int, window: int) -> bool:
    now = time.time()
    with _lock:
        lst = [t for t in _hits.get(key, []) if now - t < window]
        if len(lst) >= limit:
            _hits[key] = lst
            return False
        lst.append(now)
        _hits[key] = lst
        return True


def consume(nonce: str) -> bool:
    now = time.time()
    with _lock:
        for n, t in list(_used.items()):
            if t < now:
                del _used[n]
        if nonce in _used:
            return False
        _used[nonce] = now + LINK_TTL + 60
        return True


def send_link(email: str, lang: str) -> None:
    tok = sign({"k": "link", "e": email, "n": secrets.token_urlsafe(9), "exp": int(time.time()) + LINK_TTL})
    url = f"{ORIGIN}/login?t={tok}"
    if DRY_RUN:
        print(f"[dry-run] link for {email}: {url}", flush=True)
        return
    if lang == "en":
        subject = "Your Talutech client portal link"
        intro = "Use the link below to sign in to the Talutech client portal. It is valid for 15 minutes and works once."
        btn = "Open client portal"
        foot = "If you did not request this, you can ignore this e-mail."
    else:
        subject = "Sinu Talutechi kliendiportaali link"
        intro = "Kliendiportaali sisenemiseks kasuta allolevat linki. See kehtib 15 minutit ja töötab ühe korra."
        btn = "Ava kliendiportaal"
        foot = "Kui sa linki ei küsinud, võid selle kirja lihtsalt kustutada."
    text = f"{intro}\n\n{url}\n\n{foot}\n\nTalutech"
    html_body = f"""<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111">
<p style="font-weight:700;letter-spacing:.2em;font-size:13px">TALUTECH</p>
<p style="font-size:15px;line-height:1.5">{intro}</p>
<p style="margin:28px 0"><a href="{url}" style="background:#111;color:#fff;text-decoration:none;padding:13px 22px;border-radius:999px;font-size:15px">{btn}</a></p>
<p style="font-size:13px;color:#666;line-height:1.5">{foot}</p></div>"""
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        cfg = admin.get_email_settings(conn)
    finally:
        conn.close()
    ok, info = admin.send_email_via_config(cfg, email, subject, text, html_body)
    print(f"login link to {email}: {'ok' if ok else 'FAIL'} {info if not ok else ''}", flush=True)


PAGE = (BASE_DIR / "index.html")


class Handler(BaseHTTPRequestHandler):
    server_version = "TalutechKlient/1.0"

    def log_message(self, fmt, *args):
        pass

    def ip(self) -> str:
        return self.headers.get("X-Real-IP") or self.client_address[0]

    def send(self, code: int, body: bytes, ctype: str, headers: dict | None = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def json(self, code: int, data: object, headers: dict | None = None) -> None:
        self.send(code, json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8", headers)

    def session_email(self) -> str | None:
        c = cookies.SimpleCookie(self.headers.get("Cookie", ""))
        if COOKIE not in c:
            return None
        d = unsign(c[COOKIE].value, "sess")
        return d["e"] if d else None

    def do_GET(self) -> None:
        u = urlparse(self.path)
        if u.path == "/":
            return self.send(200, PAGE.read_bytes(), "text/html; charset=utf-8")
        if u.path == "/login":
            tok = parse_qs(u.query).get("t", [""])[0]
            d = unsign(tok, "link")
            if not d or not consume(d["n"]):
                return self.send(302, b"", "text/plain", {"Location": "/?e=link"})
            sess = sign({"k": "sess", "e": d["e"], "exp": int(time.time()) + SESSION_TTL})
            ck = f"{COOKIE}={sess}; Path=/; Max-Age={SESSION_TTL}; HttpOnly; Secure; SameSite=Lax"
            return self.send(302, b"", "text/plain", {"Location": "/", "Set-Cookie": ck})
        if u.path == "/api/me":
            email = self.session_email()
            if not email:
                return self.json(401, {"error": "auth"})
            conn = db()
            try:
                return self.json(200, client_data(conn, email))
            finally:
                conn.close()
        if u.path == "/api/health":
            return self.json(200, {"ok": True})
        if u.path in ("/favicon.svg", "/favicon.ico", "/favicon-32.png", "/apple-touch-icon.png"):
            f = Path("/var/www/talutech") / u.path.lstrip("/")
            if f.exists():
                ct = {"svg": "image/svg+xml", "ico": "image/x-icon", "png": "image/png"}[f.suffix[1:]]
                return self.send(200, f.read_bytes(), ct)
        self.send(404, b"Not found", "text/plain")

    def do_POST(self) -> None:
        u = urlparse(self.path)
        if u.path == "/api/request-link":
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(n, 4096)) or b"{}")
            except Exception:
                return self.json(400, {"error": "bad"})
            email = norm(str(body.get("email", "")))
            lang = "en" if body.get("lang") == "en" else "et"
            if not EMAIL_RE.match(email) or len(email) > 200:
                return self.json(400, {"error": "email"})
            if not allow("ip:" + self.ip(), 8, 3600) or not allow("em:" + email, 3, 3600):
                return self.json(429, {"error": "rate"})
            conn = db()
            try:
                known = known_email(conn, email)
            finally:
                conn.close()
            if known:
                threading.Thread(target=send_link, args=(email, lang), daemon=True).start()
            # Same answer either way, so addresses cannot be probed.
            return self.json(200, {"ok": True})
        if u.path == "/api/logout":
            return self.json(200, {"ok": True}, {"Set-Cookie": f"{COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"})
        self.send(404, b"Not found", "text/plain")


def main() -> None:
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Talutech klient listening on http://{HOST}:{PORT}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
