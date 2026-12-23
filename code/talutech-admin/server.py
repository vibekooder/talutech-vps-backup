#!/usr/bin/env python3
"""Talutech Admin backend: SQLite storage, session auth, and REST API."""

from __future__ import annotations

import base64
import csv
import hashlib
import hmac
import html
import io
import json
import mimetypes
import os
import re
import secrets
import smtplib
import sqlite3
import time
import urllib.error
import urllib.request
from email.message import EmailMessage
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import offer_mail
import contacts
import device_income
import demo_sites  # näidislehtede generaator

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DB_PATH = Path(os.environ.get("TALUTECH_DB", BASE_DIR / "talutech.db"))
SECRET_PATH = Path(os.environ.get("TALUTECH_SECRET", BASE_DIR / ".secret"))
HOST = os.environ.get("TALUTECH_HOST", "127.0.0.1")
PORT = int(os.environ.get("TALUTECH_PORT", "8090"))
COOKIE_NAME = "talutech_session"
SESSION_TTL = 7 * 24 * 3600


def load_or_create_secret() -> bytes:
    if SECRET_PATH.exists():
        raw = SECRET_PATH.read_text(encoding="utf-8").strip()
        if raw:
            return raw.encode("utf-8")
    secret = secrets.token_hex(32)
    SECRET_PATH.write_text(secret, encoding="utf-8")
    os.chmod(SECRET_PATH, 0o600)
    return secret.encode("utf-8")


APP_SECRET = load_or_create_secret()


def hash_password(password: str, salt: bytes | None = None) -> str:
    if salt is None:
        salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_b64, dk_b64 = stored.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_session_token(username: str) -> str:
    exp = int(time.time()) + SESSION_TTL
    payload = base64.urlsafe_b64encode(json.dumps({"u": username, "exp": exp}).encode()).decode()
    sig = hmac.new(APP_SECRET, payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_session_token(token: str) -> str | None:
    try:
        payload, sig = token.split(".", 1)
        expected = hmac.new(APP_SECRET, payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(base64.urlsafe_b64decode(payload.encode()).decode())
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return str(data.get("u"))
    except Exception:
        return None


EE_TOWNS: dict[str, tuple[float, float]] = {
    "paide": (58.8856, 25.5572),
    "türi": (58.8076, 25.4326),
    "turi": (58.8076, 25.4326),
    "mäo": (58.9114, 25.6131),
    "mao": (58.9114, 25.6131),
    "väätsa": (58.8919, 25.4533),
    "koeru": (58.9631, 26.0289),
    "järva-jaani": (59.0389, 25.8861),
    "tallinn": (59.4370, 24.7536),
    "tartu": (58.3780, 26.7290),
    "pärnu": (58.3859, 24.4971),
    "rakvere": (59.3464, 26.3558),
    "viljandi": (58.3639, 25.5900),
    "rapla": (59.0072, 24.7928),
    "jõgeva": (58.7467, 26.3939),
    "põltsamaa": (58.6525, 25.9708),
    "narva": (59.3797, 28.1791),
    "haapsalu": (58.9431, 23.5414),
    "kuressaare": (58.2481, 22.5039),
    "võru": (57.8339, 27.0194),
    "valga": (57.7778, 26.0473),
    "põlva": (58.0603, 27.0694),
    "jõhvi": (59.3592, 27.4211),
    "keila": (59.3036, 24.4131),
    "tapa": (59.2606, 25.9586),
    "kärdla": (58.9978, 22.7492),
}


def parse_coord(val: object) -> float | None:
    if val is None or val == "":
        return None
    try:
        return round(float(val), 6)
    except (TypeError, ValueError):
        return None


def _nominatim_search(query: str) -> tuple[float, float] | None:
    url = "https://nominatim.openstreetmap.org/search?" + urlencode(
        {"format": "json", "limit": 1, "countrycodes": "ee", "q": query}
    )
    req = urllib.request.Request(url, headers={"User-Agent": "TalutechAdmin/1.0 (https://admin.talutech.ee)"})
    try:
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if data:
            return round(float(data[0]["lat"]), 6), round(float(data[0]["lon"]), 6)
    except Exception:
        return None
    return None


def geocode_estonia(address: str) -> tuple[float | None, float | None]:
    raw = (address or "").strip()
    if not raw:
        return None, None
    candidates = [raw]
    no_apt = re.sub(r"(\d+)\s*-\s*\d+", r"\1", raw)
    if no_apt != raw:
        candidates.append(no_apt)
    no_unit_word = re.sub(r"\bküla\b", "", no_apt, flags=re.IGNORECASE).strip(" ,")
    if no_unit_word and no_unit_word not in candidates:
        candidates.append(no_unit_word)

    for q in candidates:
        hit = _nominatim_search(q)
        if hit:
            return hit

    low = raw.lower()
    for town, coords in EE_TOWNS.items():
        if town in low:
            return coords
    return 58.8856, 25.5572


def reverse_geocode_estonia(lat: float, lng: float) -> str:
    url = "https://nominatim.openstreetmap.org/reverse?" + urlencode(
        {"format": "json", "lat": f"{lat:.6f}", "lon": f"{lng:.6f}", "zoom": 18, "addressdetails": 1}
    )
    req = urllib.request.Request(url, headers={"User-Agent": "TalutechAdmin/1.0 (https://admin.talutech.ee)"})
    try:
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        addr = data.get("address", {})
        road = addr.get("road") or addr.get("pedestrian") or ""
        house = addr.get("house_number") or ""
        place = addr.get("city") or addr.get("town") or addr.get("village") or addr.get("municipality") or ""
        street = f"{road} {house}".strip()
        parts = [p for p in (street, place) if p]
        if parts:
            return ", ".join(parts)
        return str(data.get("display_name", "")).split(", Eesti")[0]
    except Exception:
        return ""


DEFAULT_EMAIL_SETTINGS: dict[str, object] = {
    "enabled": False,
    "provider": "resend",
    "api_key": "",
    "from_email": "info@talutech.ee",
    "from_name": "Talutech",
    "mailgun_domain": "",
    "webhook_url": "",
    "smtp_host": "",
    "smtp_port": 587,
    "smtp_user": "",
    "smtp_pass": "",
    "notify_on_project_create": True,
    "notify_on_project_assign": True,
}


def get_email_settings(conn: sqlite3.Connection) -> dict[str, object]:
    row = conn.execute("SELECT value FROM meta WHERE key = 'email_settings'").fetchone()
    cfg = dict(DEFAULT_EMAIL_SETTINGS)
    if row:
        try:
            stored = json.loads(row["value"])
            if isinstance(stored, dict):
                cfg.update(stored)
        except Exception:
            pass
    return cfg


def save_email_settings(conn: sqlite3.Connection, body: dict) -> dict[str, object]:
    current = get_email_settings(conn)
    updated = dict(current)
    updated["enabled"] = bool(body.get("enabled", current["enabled"]))
    provider = str(body.get("provider", current["provider"])).strip().lower()
    if provider in ("resend", "brevo", "zeptomail", "zoho_cpaas", "zoho_cpaas_com", "mailgun", "webhook", "smtp"):
        updated["provider"] = provider
    updated["from_email"] = str(body.get("from_email") or "info@talutech.ee").strip()
    updated["from_name"] = str(body.get("from_name") or "Talutech").strip()
    updated["mailgun_domain"] = str(body.get("mailgun_domain", current["mailgun_domain"])).strip()
    updated["webhook_url"] = str(body.get("webhook_url", current["webhook_url"])).strip()
    updated["smtp_host"] = str(body.get("smtp_host", current["smtp_host"])).strip()
    try:
        updated["smtp_port"] = int(body.get("smtp_port") or current["smtp_port"] or 587)
    except (TypeError, ValueError):
        updated["smtp_port"] = 587
    updated["smtp_user"] = str(body.get("smtp_user", current["smtp_user"])).strip()
    updated["notify_on_project_create"] = bool(body.get("notify_on_project_create", current["notify_on_project_create"]))
    updated["notify_on_project_assign"] = bool(body.get("notify_on_project_assign", current["notify_on_project_assign"]))

    api_key = str(body.get("api_key", "")).strip()
    if api_key and api_key != "••••••••":
        updated["api_key"] = api_key
    elif body.get("clear_api_key"):
        updated["api_key"] = ""

    smtp_pass = str(body.get("smtp_pass", "")).strip()
    if smtp_pass and smtp_pass != "••••••••":
        updated["smtp_pass"] = smtp_pass
    elif body.get("clear_smtp_pass"):
        updated["smtp_pass"] = ""

    conn.execute(
        "INSERT INTO meta (key, value) VALUES ('email_settings', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (json.dumps(updated, ensure_ascii=False),),
    )
    conn.commit()
    return updated


def send_email_via_config(cfg: dict[str, object], to_email: str, subject: str, text_body: str, html_body: str, reply_to: str = "") -> tuple[bool, str]:
    provider = str(cfg.get("provider", "resend")).lower()
    from_email = str(cfg.get("from_email") or "info@talutech.ee").strip()
    from_name = str(cfg.get("from_name") or "Talutech").strip()
    api_key = str(cfg.get("api_key") or "").strip()
    reply_addr = (reply_to or from_email).strip()

    try:
        if provider == "resend":
            if not api_key:
                return False, "Resend API võti on seadistamata"
            payload = json.dumps(
                {
                    "from": f"{from_name} <{from_email}>",
                    "to": [to_email],
                    "reply_to": from_email,
                    "subject": subject,
                    "text": text_body,
                    "html": html_body,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://api.resend.com/emails",
                data=payload,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                    "User-Agent": "TalutechAdmin/1.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                if 200 <= resp.status < 300:
                    return True, f"Saadetud ({to_email})"
            return False, "Resend tagastas vea"

        if provider == "brevo":
            if not api_key:
                return False, "Brevo API võti on seadistamata"
            payload = json.dumps(
                {
                    "sender": {"name": from_name, "email": from_email},
                    "to": [{"email": to_email}],
                    "replyTo": {"email": from_email, "name": from_name},
                    "subject": subject,
                    "textContent": text_body,
                    "htmlContent": html_body,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://api.brevo.com/v3/smtp/email",
                data=payload,
                headers={
                    "api-key": api_key,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                if 200 <= resp.status < 300:
                    return True, f"Saadetud ({to_email})"
            return False, "Brevo tagastas vea"

        if provider in ("zeptomail", "zoho_cpaas", "zoho_cpaas_com"):
            if not api_key:
                return False, "Zoho CPaaS Send Mail Token (API võti) on seadistamata"
            auth = api_key if api_key.startswith("Zoho-enczapikey") else f"Zoho-enczapikey {api_key}"
            endpoint = "https://cpaas.zoho.com/v1.1/email" if provider == "zoho_cpaas_com" else "https://cpaas.zoho.eu/v1.1/email"
            payload = json.dumps(
                {
                    "from": {"address": from_email, "name": from_name},
                    "to": [{"email_address": {"address": to_email}}],
                    "subject": subject,
                    "textbody": text_body,
                    "htmlbody": html_body,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                endpoint,
                data=payload,
                headers={"Authorization": auth, "Content-Type": "application/json", "Accept": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                if 200 <= resp.status < 300:
                    return True, f"Saadetud ({to_email})"
            return False, "Zoho CPaaS tagastas vea"

        if provider == "mailgun":
            domain = str(cfg.get("mailgun_domain") or "").strip()
            if not api_key or not domain:
                return False, "Mailgun API võti või domeen puudub"
            auth_b64 = base64.b64encode(f"api:{api_key}".encode()).decode()
            data = urlencode(
                {
                    "from": f"{from_name} <{from_email}>",
                    "to": to_email,
                    "subject": subject,
                    "text": text_body,
                    "html": html_body,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                f"https://api.mailgun.net/v3/{domain}/messages",
                data=data,
                headers={"Authorization": f"Basic {auth_b64}", "Content-Type": "application/x-www-form-urlencoded"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                if 200 <= resp.status < 300:
                    return True, f"Saadetud ({to_email})"
            return False, "Mailgun tagastas vea"

        if provider == "webhook":
            webhook_url = str(cfg.get("webhook_url") or "").strip()
            if not webhook_url:
                return False, "Webhooki URL puudub"
            payload = json.dumps(
                {"from": reply_addr, "from_name": from_name, "to": to_email, "subject": subject, "text": text_body, "html": html_body}
            ).encode("utf-8")
            req = urllib.request.Request(webhook_url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=12) as resp:
                if 200 <= resp.status < 300:
                    return True, f"Saadetud webhooki kaudu ({to_email})"
            return False, "Webhook tagastas vea"

        if provider == "smtp":
            host = str(cfg.get("smtp_host") or "").strip()
            port = int(cfg.get("smtp_port") or 587)
            user = str(cfg.get("smtp_user") or "").strip()
            pw = str(cfg.get("smtp_pass") or "")
            if not host:
                return False, "SMTP server puudub"
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = f"{from_name} <{from_email}>"
            msg["To"] = to_email
            msg.set_content(text_body)
            msg.add_alternative(html_body, subtype="html")
            if port == 465:
                with smtplib.SMTP_SSL(host, port, timeout=6) as s:
                    if user:
                        s.login(user, pw)
                    s.send_message(msg)
            else:
                with smtplib.SMTP(host, port, timeout=6) as s:
                    s.starttls()
                    if user:
                        s.login(user, pw)
                    s.send_message(msg)
            return True, f"Saadetud ({to_email})"

        return False, f"Tundmatu teenusepakkuja: {provider}"
    except urllib.error.HTTPError as e:
        err_txt = ""
        try:
            err_txt = e.read().decode("utf-8", errors="replace")[:240]
        except Exception:
            pass
        return False, f"HTTP {e.code}: {err_txt or e.reason}"
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"


def log_email(conn: sqlite3.Connection, recipient: str, subject: str, status: str, error: str = "", project_id: int | None = None, technician_id: int | None = None) -> None:
    conn.execute(
        "INSERT INTO email_logs (recipient, subject, status, error, project_id, technician_id) VALUES (?, ?, ?, ?, ?, ?)",
        (recipient, subject, status, error, project_id, technician_id),
    )
    conn.commit()


def describe_row_changes(old_row: sqlite3.Row, new_vals: dict[str, object], labels: dict[str, str]) -> str:
    changes: list[str] = []
    for field, label in labels.items():
        if field not in new_vals:
            continue
        old_v = old_row[field]
        new_v = new_vals[field]
        if field in ("quoted_amount", "paid_amount", "fee"):
            o_num = round(float(old_v or 0), 2)
            n_num = round(float(new_v or 0), 2)
            if o_num != n_num:
                changes.append(f"{label}: {o_num:.2f} € → {n_num:.2f} €")
        elif field == "paid":
            o_b = bool(old_v)
            n_b = bool(new_v)
            if o_b != n_b:
                changes.append(f"{label}: {'Tasutud' if o_b else 'Maksmata'} → {'Tasutud' if n_b else 'Maksmata'}")
        elif field == "technician_id":
            if (old_v or None) != (new_v or None):
                changes.append(f"{label} muudetud")
        else:
            o_s = str(old_v or "").strip()
            n_s = str(new_v or "").strip()
            if o_s != n_s:
                if len(o_s) > 45 or len(n_s) > 45:
                    changes.append(f"{label}: {n_s or '–'}")
                else:
                    changes.append(f"{label}: {o_s or '–'} → {n_s or '–'}")
    return "\n".join(changes)


def notify_technician_project(conn: sqlite3.Connection, project_id: int, reason: str = "Uus projekt", force: bool = False, change_summary: str = "") -> tuple[bool, str]:
    row = conn.execute(
        """
        SELECT p.*, t.name AS tech_name, t.email AS tech_email
        FROM projects p
        LEFT JOIN technicians t ON t.id = p.technician_id
        WHERE p.id = ?
        """,
        (project_id,),
    ).fetchone()
    if not row:
        return False, "Projekti ei leitud"
    if not row["technician_id"]:
        return False, "Tehnikut pole määratud"
    to_email = (row["tech_email"] or "").strip()
    if not to_email:
        return False, f"Tehnikul ({row['tech_name']}) puudub e-posti aadress"

    cfg = get_email_settings(conn)
    subject = f"[Talutech] {reason}: {row['title']}"
    quoted = f"{float(row['quoted_amount'] or 0):.2f} €"
    due = row["due_date"] or "Määramata"
    contact = row["client_contact"] or "–"
    desc = row["description"] or "–"
    notes = row["notes"] or "–"
    change_txt = f"Muudatus / lisainfo:\n{change_summary}\n\n" if change_summary else ""
    change_html = (
        f'<div style="margin:0 0 16px;padding:12px 14px;border-left:3px solid #6fd6ff;background:#111319;border-radius:8px;white-space:pre-line">'
        f'<strong style="color:#6fd6ff">Muudatus / lisainfo:</strong><br>{html.escape(change_summary)}</div>'
        if change_summary
        else ""
    )

    text_body = (
        f"Tere {row['tech_name']},\n\n"
        f"Sulle määratud projektis Talutech juhtpaneelis ({reason}):\n\n"
        f"{change_txt}"
        f"Projekt: {row['title']}\n"
        f"Klient: {row['client_name']} ({contact})\n"
        f"Kategooria: {row['category']}\n"
        f"Staatus: {row['status']} | Prioriteet: {row['priority']}\n"
        f"Tähtaeg: {due}\n"
        f"Kokkulepitud hind: {quoted}\n"
        f"Kirjeldus: {desc}\n"
        f"Märkused: {notes}\n\n"
        f"Ava juhtpaneel: https://admin.talutech.ee\n"
    )
    html_body = f"""
    <div style="font-family:sans-serif;background:#0a0a0a;color:#eef0f4;padding:24px;border-radius:12px">
      <h2 style="margin:0 0 8px;color:#6fd6ff">{html.escape(reason)}: {html.escape(row['title'])}</h2>
      <p style="margin:0 0 16px;color:#a4aab6">Tere {html.escape(row['tech_name'])}, siin on sulle määratud projekti ajakohane info.</p>
      {change_html}
      <table style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px">
        <tr><td style="padding:6px 0;color:#a4aab6">Klient</td><td style="padding:6px 0"><strong>{html.escape(row['client_name'])}</strong> ({html.escape(contact)})</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Kategooria</td><td style="padding:6px 0">{html.escape(row['category'])}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Staatus / Prioriteet</td><td style="padding:6px 0">{html.escape(row['status'])} • {html.escape(row['priority'])}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Tähtaeg</td><td style="padding:6px 0">{html.escape(due)}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Hind</td><td style="padding:6px 0">{html.escape(quoted)}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6;vertical-align:top">Kirjeldus</td><td style="padding:6px 0">{html.escape(desc)}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6;vertical-align:top">Märkused</td><td style="padding:6px 0">{html.escape(notes)}</td></tr>
      </table>
      <p style="margin:20px 0 0"><a href="https://admin.talutech.ee" style="display:inline-block;background:#6fd6ff;color:#04131a;padding:10px 18px;border-radius:24px;text-decoration:none;font-weight:600">Ava Talutech Admin</a></p>
    </div>
    """

    if not cfg.get("enabled") and not force:
        log_email(conn, to_email, subject, "Ootel", "E-posti teavitused on Seadetes välja lülitatud", project_id, row["technician_id"])
        return False, "Teavitused on Seadetes välja lülitatud"

    ok, msg = send_email_via_config(cfg, to_email, subject, text_body, html_body)
    log_email(conn, to_email, subject, "Saadetud" if ok else "Viga", "" if ok else msg, project_id, row["technician_id"])
    return ok, msg


def notify_technician_callout(conn: sqlite3.Connection, callout_id: int, reason: str = "Uus väljakutse", force: bool = False, change_summary: str = "") -> tuple[bool, str]:
    row = conn.execute(
        """
        SELECT c.*, t.name AS tech_name, t.email AS tech_email
        FROM callouts c
        LEFT JOIN technicians t ON t.id = c.technician_id
        WHERE c.id = ?
        """,
        (callout_id,),
    ).fetchone()
    if not row:
        return False, "Väljakutset ei leitud"
    if not row["technician_id"]:
        return False, "Tehnikut pole määratud"
    to_email = (row["tech_email"] or "").strip()
    if not to_email:
        return False, f"Tehnikul ({row['tech_name']}) puudub e-posti aadress"

    cfg = get_email_settings(conn)
    subject = f"[Talutech] {reason}: {row['client_name']} ({row['scheduled_at']})"
    fee = f"{float(row['fee'] or 0):.2f} € ({'Tasutud' if row['paid'] else 'Maksmata'})"
    phone = row["client_phone"] or "–"
    notes = row["notes"] or "–"
    maps_url = "https://www.google.com/maps/search/?api=1&query=" + urlencode({"q": row["address"]})[2:]
    change_txt = f"Muudatus / lisainfo:\n{change_summary}\n\n" if change_summary else ""
    change_html = (
        f'<div style="margin:0 0 16px;padding:12px 14px;border-left:3px solid #6fd6ff;background:#111319;border-radius:8px;white-space:pre-line">'
        f'<strong style="color:#6fd6ff">Muudatus / lisainfo:</strong><br>{html.escape(change_summary)}</div>'
        if change_summary
        else ""
    )

    text_body = (
        f"Tere {row['tech_name']},\n\n"
        f"Sulle määratud väljakutses Talutech juhtpaneelis ({reason}):\n\n"
        f"{change_txt}"
        f"Klient: {row['client_name']} ({phone})\n"
        f"Aadress: {row['address']}\n"
        f"Kaart: {maps_url}\n"
        f"Aeg: {row['scheduled_at']}\n"
        f"Staatus: {row['status']}\n"
        f"Tasu: {fee}\n"
        f"Mure / töö: {row['issue']}\n"
        f"Märkused: {notes}\n\n"
        f"Ava juhtpaneel: https://admin.talutech.ee\n"
    )
    html_body = f"""
    <div style="font-family:sans-serif;background:#0a0a0a;color:#eef0f4;padding:24px;border-radius:12px">
      <h2 style="margin:0 0 8px;color:#6fd6ff">{html.escape(reason)}: {html.escape(row['client_name'])}</h2>
      <p style="margin:0 0 16px;color:#a4aab6">Tere {html.escape(row['tech_name'])}, siin on sulle määratud väljakutse ajakohane info.</p>
      {change_html}
      <table style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px">
        <tr><td style="padding:6px 0;color:#a4aab6">Aeg</td><td style="padding:6px 0"><strong>{html.escape(row['scheduled_at'])}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Klient</td><td style="padding:6px 0"><strong>{html.escape(row['client_name'])}</strong> ({html.escape(phone)})</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Aadress</td><td style="padding:6px 0"><a href="{html.escape(maps_url)}" style="color:#6fd6ff">{html.escape(row['address'])}</a></td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6">Staatus / Tasu</td><td style="padding:6px 0">{html.escape(row['status'])} • {html.escape(fee)}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6;vertical-align:top">Mure / töö</td><td style="padding:6px 0">{html.escape(row['issue'])}</td></tr>
        <tr><td style="padding:6px 0;color:#a4aab6;vertical-align:top">Märkused</td><td style="padding:6px 0">{html.escape(notes)}</td></tr>
      </table>
      <p style="margin:20px 0 0"><a href="https://admin.talutech.ee" style="display:inline-block;background:#6fd6ff;color:#04131a;padding:10px 18px;border-radius:24px;text-decoration:none;font-weight:600">Ava Talutech Admin</a></p>
    </div>
    """

    if not cfg.get("enabled") and not force:
        log_email(conn, to_email, subject, "Ootel", "E-posti teavitused on Seadetes välja lülitatud", None, row["technician_id"])
        return False, "Teavitused on Seadetes välja lülitatud"

    ok, msg = send_email_via_config(cfg, to_email, subject, text_body, html_body)
    log_email(conn, to_email, subject, "Saadetud" if ok else "Viga", "" if ok else msg, None, row["technician_id"])
    return ok, msg


def notify_technician_device(conn: sqlite3.Connection, device_id: int, reason: str = "Uus seade", force: bool = False) -> tuple[bool, str]:
    row = conn.execute(
        """
        SELECT d.*, t.name AS tech_name, t.email AS tech_email
        FROM devices d
        LEFT JOIN technicians t ON t.id = d.technician_id
        WHERE d.id = ?
        """,
        (device_id,),
    ).fetchone()
    if not row:
        return False, "Seadet ei leitud"
    if not row["technician_id"]:
        return False, "Tehnikut pole määratud"
    to_email = (row["tech_email"] or "").strip()
    if not to_email:
        return False, f"Tehnikul ({row['tech_name']}) puudub e-posti aadress"

    cfg = get_email_settings(conn)
    subject = f"[Talutech] {reason}: {row['client_name']} ({row['device_code']})"
    contact = " / ".join(x for x in (row["client_phone"], row["client_email"]) if x) or "–"
    device = f"{row['device_type']} – {row['brand_model'] or 'täpsustamisel'}"
    notes = row["notes"] or "–"
    text_body = (
        f"Tere {row['tech_name']},\n\n"
        f"Sulle määrati Talutech juhtpaneelis seade ({reason}):\n\n"
        f"Seadme kood: {row['device_code']}\n"
        f"Seade: {device}\n"
        f"Teenus: {row['service_type']}\n"
        f"Staatus: {row['status']}\n"
        f"Klient: {row['client_name']} ({contact})\n"
        f"Mure: {row['issue']}\n"
        f"Märkused: {notes}\n\n"
        f"Ava juhtpaneel: https://admin.talutech.ee\n"
    )
    rows_html = "".join(
        f'<tr><td style="padding:6px 0;color:#a4aab6;vertical-align:top">{html.escape(k)}</td><td style="padding:6px 0">{html.escape(str(v))}</td></tr>'
        for k, v in (("Seadme kood", row["device_code"]), ("Seade", device), ("Teenus", row["service_type"]), ("Staatus", row["status"]),
                     ("Klient", f"{row['client_name']} ({contact})"), ("Mure", row["issue"]), ("Märkused", notes))
    )
    html_body = f"""
    <div style="font-family:sans-serif;background:#0a0a0a;color:#eef0f4;padding:24px;border-radius:12px">
      <h2 style="margin:0 0 8px;color:#6fd6ff">{html.escape(reason)}: {html.escape(row['client_name'])}</h2>
      <p style="margin:0 0 16px;color:#a4aab6">Tere {html.escape(row['tech_name'])}, sulle määrati seade.</p>
      <table style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px">{rows_html}</table>
      <p style="margin:20px 0 0"><a href="https://admin.talutech.ee" style="display:inline-block;background:#6fd6ff;color:#04131a;padding:10px 18px;border-radius:24px;text-decoration:none;font-weight:600">Ava Talutech Admin</a></p>
    </div>
    """
    if not cfg.get("enabled") and not force:
        log_email(conn, to_email, subject, "Ootel", "E-posti teavitused on Seadetes välja lülitatud", None, row["technician_id"])
        return False, "Teavitused on Seadetes välja lülitatud"
    ok, msg = send_email_via_config(cfg, to_email, subject, text_body, html_body)
    log_email(conn, to_email, subject, "Saadetud" if ok else "Viga", "" if ok else msg, None, row["technician_id"])
    return ok, msg


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db() -> str | None:
    initial_password: str | None = None
    with get_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL DEFAULT '',
                role TEXT NOT NULL DEFAULT 'kasutaja',
                is_active INTEGER NOT NULL DEFAULT 1,
                password_hash TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS technicians (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'Arvutitehnik',
                phone TEXT DEFAULT '',
                email TEXT DEFAULT '',
                hourly_rate REAL NOT NULL DEFAULT 35,
                status TEXT NOT NULL DEFAULT 'Saadaval',
                skills TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                lat REAL,
                lng REAL,
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                client_name TEXT NOT NULL,
                client_contact TEXT DEFAULT '',
                category TEXT NOT NULL DEFAULT 'Arvutiremont',
                status TEXT NOT NULL DEFAULT 'Ootel',
                priority TEXT NOT NULL DEFAULT 'Tavaline',
                technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL,
                quoted_amount REAL NOT NULL DEFAULT 0,
                paid_amount REAL NOT NULL DEFAULT 0,
                due_date TEXT DEFAULT '',
                description TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS callouts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                client_name TEXT NOT NULL,
                client_phone TEXT DEFAULT '',
                address TEXT NOT NULL,
                scheduled_at TEXT NOT NULL,
                issue TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Planeeritud',
                technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL,
                fee REAL NOT NULL DEFAULT 35,
                paid INTEGER NOT NULL DEFAULT 0,
                notes TEXT DEFAULT '',
                lat REAL,
                lng REAL,
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                type TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Remont',
                description TEXT NOT NULL,
                client_or_vendor TEXT DEFAULT '',
                amount REAL NOT NULL,
                payment_status TEXT NOT NULL DEFAULT 'Makstud',
                payment_method TEXT NOT NULL DEFAULT 'Ülekanne',
                invoice_no TEXT DEFAULT '',
                project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS email_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recipient TEXT NOT NULL,
                subject TEXT NOT NULL,
                status TEXT NOT NULL,
                error TEXT DEFAULT '',
                project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
                technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sales_offers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recipient_name TEXT NOT NULL,
                recipient_contact TEXT DEFAULT '',
                offer_title TEXT NOT NULL,
                amount REAL NOT NULL DEFAULT 0,
                sent_at TEXT NOT NULL,
                response TEXT NOT NULL DEFAULT 'Ootel',
                notes TEXT DEFAULT '',
                created_by TEXT DEFAULT '',
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS project_comments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                author TEXT NOT NULL,
                body TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS inquiries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                contact TEXT NOT NULL,
                service TEXT NOT NULL DEFAULT 'Arvutiremont',
                estimate TEXT DEFAULT '',
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Uus',
                notes TEXT DEFAULT '',
                converted_project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
                converted_callout_id INTEGER REFERENCES callouts(id) ON DELETE SET NULL,
                assigned_technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS devices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_code TEXT UNIQUE NOT NULL,
                device_type TEXT NOT NULL DEFAULT 'Sülearvuti',
                brand_model TEXT NOT NULL,
                serial_number TEXT DEFAULT '',
                accessories TEXT DEFAULT '',
                client_name TEXT NOT NULL,
                client_phone TEXT DEFAULT '',
                client_email TEXT DEFAULT '',
                issue TEXT NOT NULL,
                service_type TEXT NOT NULL DEFAULT 'Remont',
                status TEXT NOT NULL DEFAULT 'Vastuvõetud',
                technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL,
                estimated_price REAL NOT NULL DEFAULT 0,
                final_price REAL NOT NULL DEFAULT 0,
                received_at TEXT NOT NULL,
                notes TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS section_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                section TEXT NOT NULL,
                actor TEXT NOT NULL DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS user_section_seen (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                section TEXT NOT NULL,
                last_seen_event_id INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, section)
            );
            """
        )

        # Safe migrations for existing databases
        user_cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "full_name" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT ''")
        if "role" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'kasutaja'")
        if "is_active" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1")

        callout_cols = {r[1] for r in conn.execute("PRAGMA table_info(callouts)").fetchall()}
        if "lat" not in callout_cols:
            conn.execute("ALTER TABLE callouts ADD COLUMN lat REAL")
        if "lng" not in callout_cols:
            conn.execute("ALTER TABLE callouts ADD COLUMN lng REAL")

        inq_cols = {r[1] for r in conn.execute("PRAGMA table_info(inquiries)").fetchall()}
        if "converted_callout_id" not in inq_cols:
            conn.execute("ALTER TABLE inquiries ADD COLUMN converted_callout_id INTEGER REFERENCES callouts(id) ON DELETE SET NULL")
        if "assigned_technician_id" not in inq_cols:
            conn.execute("ALTER TABLE inquiries ADD COLUMN assigned_technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL")
        if "converted_device_id" not in {r[1] for r in conn.execute("PRAGMA table_info(inquiries)").fetchall()}:
            conn.execute("ALTER TABLE inquiries ADD COLUMN converted_device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL")

        # Client-facing status text (shown on klient.talutech.ee) + team comments on devices
        for _tbl in ("projects", "devices"):
            _cols = {r[1] for r in conn.execute(f"PRAGMA table_info({_tbl})").fetchall()}
            if "client_status" not in _cols:
                conn.execute(f"ALTER TABLE {_tbl} ADD COLUMN client_status TEXT NOT NULL DEFAULT ''")
            if "client_status_updated_at" not in _cols:
                conn.execute(f"ALTER TABLE {_tbl} ADD COLUMN client_status_updated_at TEXT DEFAULT ''")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS device_comments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
                author TEXT NOT NULL,
                body TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if user_count == 0:
            initial_password = os.environ.get("TALUTECH_INIT_PASS") or secrets.token_urlsafe(10)
            conn.execute(
                "INSERT INTO users (username, full_name, role, is_active, password_hash) VALUES (?, ?, 'admin', 1, ?)",
                ("admin", "Peakasutaja", hash_password(initial_password)),
            )
        else:
            conn.execute("UPDATE users SET role = 'admin', is_active = 1 WHERE username = 'admin'")

        offer_mail.init_tables(conn)
        contacts.init_tables(conn)
        device_income.init_tables(conn)

        seeded = conn.execute("SELECT value FROM meta WHERE key='seeded'").fetchone()
        if not seeded:
            seed_sample_data(conn)
            conn.execute("INSERT INTO meta (key, value) VALUES ('seeded', '1')")

        missing_coords = conn.execute("SELECT id, address FROM callouts WHERE lat IS NULL OR lng IS NULL").fetchall()
        for row in missing_coords:
            lat, lng = geocode_estonia(row["address"])
            if lat is not None and lng is not None:
                conn.execute("UPDATE callouts SET lat = ?, lng = ? WHERE id = ?", (lat, lng, row["id"]))

        conn.commit()
    return initial_password


def seed_sample_data(conn: sqlite3.Connection) -> None:
    techs = [
        ("Kaspar Tamm", "Juhtiv arvutitehnik", "+372 5444 0406", "kaspar@talutech.ee", 40, "Saadaval", "Sülearvutite remont, mikrojootmine, diagnostika", "Paide töökoda + väljakutsed", 1),
        ("Marten Kask", "Veebi- ja tarkvaraarendaja", "+372 5123 8890", "marten@talutech.ee", 45, "Hõivatud", "Veebilehed, React, Python, Linux serverid", "Kaug- ja kontoritöö", 1),
        ("Rasmus Lepik", "Väljakutsetehnik", "+372 5345 7712", "rasmus@talutech.ee", 35, "Väljakutsel", "Võrgud, Wi-Fi, printerid, Windows/macOS", "Järvamaa piirkond", 1),
    ]
    conn.executemany(
        """
        INSERT INTO technicians (name, role, phone, email, hourly_rate, status, skills, notes, is_sample)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        techs,
    )

    projects = [
        ("Koduleht ja broneerimissüsteem", "Järva Puidukoda OÜ", "info@jarvapuit.ee / 55601122", "Veebileht", "Töös", "Kõrge", 2, 680, 340, "2026-12-22", "Uus ettevõtte veebileht koos hinnapäringuvormiga.", "Ettemaks 50% laekunud.", 1),
        ("Lenovo ThinkPad emaplaadi taastamine", "Mari-Liis Saar", "53904411", "Arvutiremont", "Diagnostika", "Kiire", 1, 145, 0, "2026-12-16", "Vedelikukahjustus, ei lülitu sisse.", "Ultrahelipuhastus ja toiteahela mõõtmine.", 1),
        ("Laoarvestuse miniäpp", "Paide Autoabi OÜ", "andres@paideauto.ee", "Tarkvara", "Ootel", "Tavaline", 2, 950, 0, "2027-01-10", "Lihtne veebipõhine tööde ja varuosade jälgimine.", "Ootab kliendi kinnitust lähteülesandele.", 1),
        ("Mänguarvuti hooldus ja SSD vahetus", "Kevin Kuusk", "58112233", "Arvutiremont", "Testimisel", "Tavaline", 1, 110, 110, "2026-12-15", "2TB NVMe paigaldus, termopasta vahetus, Windows 11.", "Stressitest käib.", 1),
        ("Külalistemaja Wi-Fi võrgu uuendus", "Väätsa Mõisakohvik", "50223344", "Hooldus", "Ootel", "Kõrge", 3, 320, 0, "2026-12-19", "3x UniFi AP paigaldus ja kaabeldus.", "Seadmed tellitud.", 1),
        ("Hambaravi kabineti koduleht", "Kesk-Eesti Hambaravi", "info@kehambaravi.ee", "Veebileht", "Valmis", "Tavaline", 2, 540, 540, "2026-12-08", "Uus mobiilisõbralik veebileht ja Google Maps integreerimine.", "Üle antud ja arve tasutud.", 1),
    ]
    conn.executemany(
        """
        INSERT INTO projects (title, client_name, client_contact, category, status, priority, technician_id, quoted_amount, paid_amount, due_date, description, notes, is_sample)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        projects,
    )

    callouts = [
        ("Türi Perearstikeskus", "+372 385 7701", "Viljandi 4, Türi", "2026-12-15 18:30", "Võrguprinter ei võta töid vastu ja serveri varundus annab veateate", "Planeeritud", 3, 55, 0, "Võtta kaasa varuruuter ja võrgukaabel.", 1),
        ("OÜ Kuma Kaubandus", "+372 511 9080", "Pärnu tn 58, Paide", "2026-12-15 17:15", "Kassaarvuti ei käivitu pärast voolukatkestust", "Kohapeal", 1, 65, 0, "Kontrollida toiteplokki ja UPS-i.", 1),
        ("Reet Mets", "+372 522 4567", "Aiavilja 12-4, Paide", "2026-12-16 11:00", "Uue sülearvuti ja Wi-Fi ruuteri seadistamine", "Planeeritud", 3, 40, 0, "Andmete ülekandmine vanast arvutist.", 1),
        ("Mäo Põllumajandusühistu", "+372 509 3311", "Mäo küla, Paide linn", "2026-12-13 14:00", "Kontori internetiühenduse katkestus", "Tehtud", 3, 50, 1, "Vahetatud vigane switch, arve tasutud.", 1),
    ]
    conn.executemany(
        """
        INSERT INTO callouts (client_name, client_phone, address, scheduled_at, issue, status, technician_id, fee, paid, notes, is_sample)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        callouts,
    )

    txs = [
        ("2026-12-14", "Tulu", "Veebileht", "Ettemaks 50% – Järva Puidukoda koduleht", "Järva Puidukoda OÜ", 340.00, "Makstud", "Ülekanne", "ARV-2026-118", 1, 1),
        ("2026-12-13", "Tulu", "Väljakutse", "Väljakutse ja switchi vahetus Mäos", "Mäo Põllumajandusühistu", 50.00, "Makstud", "Ülekanne", "ARV-2026-117", None, 1),
        ("2026-12-12", "Kulu", "Varuosad", "2TB NVMe SSD + termopasta (ladu)", "Also Eesti OÜ", 94.50, "Makstud", "Ülekanne", "OST-8831", 4, 1),
        ("2026-12-10", "Tulu", "Veebileht", "Hambaravi kodulehe lõpparve", "Kesk-Eesti Hambaravi", 540.00, "Makstud", "Ülekanne", "ARV-2026-115", 6, 1),
        ("2026-12-09", "Kulu", "Server/domeen", "VPS majutus ja domeenide pikendus", "Zone / VPSNet", 28.90, "Makstud", "Kaart", "OST-8820", None, 1),
        ("2026-12-06", "Tulu", "Remont", "Mänguarvuti hooldus ja SSD paigaldus", "Kevin Kuusk", 110.00, "Makstud", "Sularaha", "ARV-2026-114", 4, 1),
        ("2026-12-03", "Tulu", "Remont", "MacBook ekraanivahetus", "Tõnis Vaher", 280.00, "Ootel", "Ülekanne", "ARV-2026-112", None, 1),
        ("2026-11-24", "Tulu", "Veebileht", "E-poe optimeerimine ja hooldus", "Roosna-Alliku Käsitöö", 420.00, "Makstud", "Ülekanne", "ARV-2026-106", None, 1),
        ("2026-11-18", "Kulu", "Transport", "Kütus väljakutsetele (november)", "Circle K", 76.00, "Makstud", "Kaart", "OST-8790", None, 1),
        ("2026-11-11", "Tulu", "Remont", "Kontoriarvutite puhastus (4 tk)", "Paide Kultuurikeskus", 160.00, "Tähtaja ületanud", "Ülekanne", "ARV-2026-101", None, 1),
        ("2026-10-22", "Tulu", "Tarkvara", "Raamatupidamise XML liides", "Kesk-Eesti Teenused OÜ", 590.00, "Makstud", "Ülekanne", "ARV-2026-092", None, 1),
        ("2026-10-15", "Kulu", "Tarkvara/litsents", "Adobe ja varundusteenuse kuutasu", "Adobe / Backblaze", 42.00, "Makstud", "Kaart", "OST-8744", None, 1),
    ]
    conn.executemany(
        """
        INSERT INTO transactions (date, type, category, description, client_or_vendor, amount, payment_status, payment_method, invoice_no, project_id, is_sample)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        txs,
    )


INQUIRY_RATE_LIMIT: dict[str, list[float]] = {}


EMAIL_RE = re.compile(r"[^\s/,;<>]+@[^\s/,;<>]+\.[^\s/,;<>]+")


def split_contact(contact) -> tuple[str, str]:
    """Split a stored inquiry contact ("email / phone", or legacy free text) into (email, phone)."""
    contact = str(contact or "")
    m = EMAIL_RE.search(contact)
    email = m.group(0) if m else ""
    rest = (contact[:m.start()] + " " + contact[m.end():]) if m else contact
    phone = re.sub(r"\s+", " ", re.sub(r"[/,;]", " ", rest)).strip()
    return email, phone


def check_inquiry_rate(ip: str) -> bool:
    now = time.time()
    recent = [t for t in INQUIRY_RATE_LIMIT.get(ip, []) if now - t < 600]
    if len(recent) >= 6:
        INQUIRY_RATE_LIMIT[ip] = recent
        return False
    recent.append(now)
    INQUIRY_RATE_LIMIT[ip] = recent
    return True


SECTIONS = ("inquiries", "finance", "projects", "devices", "callouts", "sales", "technicians", "users")

RESOURCE_TO_SECTION = {
    "inquiries": "inquiries",
    "transactions": "finance",
    "projects": "projects",
    "devices": "devices",
    "callouts": "callouts",
    "sales": "sales",
    "technicians": "technicians",
    "users": "users",
}


def record_section_event(conn: sqlite3.Connection, section: str, actor: str = "") -> None:
    if section in SECTIONS:
        conn.execute("INSERT INTO section_events (section, actor) VALUES (?, ?)", (section, actor))


def mark_section_seen(conn: sqlite3.Connection, user_id: int, section: str) -> None:
    if section not in SECTIONS:
        return
    max_id = conn.execute("SELECT COALESCE(MAX(id), 0) FROM section_events WHERE section = ?", (section,)).fetchone()[0]
    conn.execute(
        """
        INSERT INTO user_section_seen (user_id, section, last_seen_event_id)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id, section) DO UPDATE SET last_seen_event_id = excluded.last_seen_event_id
        """,
        (user_id, section, max_id),
    )


def init_user_seen_all(conn: sqlite3.Connection, user_id: int) -> None:
    for sec in SECTIONS:
        mark_section_seen(conn, user_id, sec)


def get_unread_counts(conn: sqlite3.Connection, user_id: int, username: str) -> dict[str, int]:
    seen_rows = conn.execute(
        "SELECT section, last_seen_event_id FROM user_section_seen WHERE user_id = ?",
        (user_id,),
    ).fetchall()
    seen_map = {r["section"]: int(r["last_seen_event_id"]) for r in seen_rows}
    counts: dict[str, int] = {}
    for sec in SECTIONS:
        last_id = seen_map.get(sec, 0)
        cnt = conn.execute(
            "SELECT COUNT(*) FROM section_events WHERE section = ? AND id > ? AND actor != ?",
            (sec, last_id, username),
        ).fetchone()[0]
        counts[sec] = int(cnt)
    return counts


def generate_device_code(conn: sqlite3.Connection) -> str:
    alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    for _ in range(20):
        code = "TLT-" + "".join(secrets.choice(alphabet) for _ in range(6))
        if not conn.execute("SELECT 1 FROM devices WHERE device_code = ?", (code,)).fetchone():
            return code
    return "TLT-" + secrets.token_hex(4).upper()


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict]:
    return [dict(r) for r in rows]


class AdminHandler(BaseHTTPRequestHandler):
    server_version = "TalutechAdmin/1.0"

    def log_message(self, format: str, *args) -> None:
        return

    def send_json(self, code: int, data: object, extra_headers: dict[str, str] | None = None) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > 2_000_000:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def current_user(self) -> str | None:
        row = self.current_user_row()
        return row["username"] if row else None

    def current_user_row(self) -> dict | None:
        cookie_hdr = self.headers.get("Cookie", "")
        if not cookie_hdr:
            return None
        jar = cookies.SimpleCookie()
        try:
            jar.load(cookie_hdr)
        except Exception:
            return None
        if COOKIE_NAME not in jar:
            return None
        uname = verify_session_token(jar[COOKIE_NAME].value)
        if not uname:
            return None
        with get_db() as conn:
            row = conn.execute(
                "SELECT id, username, full_name, role, is_active FROM users WHERE username = ?",
                (uname,),
            ).fetchone()
        if not row or not row["is_active"]:
            return None
        return dict(row)

    def require_auth(self) -> str | None:
        user = self.current_user_row()
        if not user:
            self.send_json(401, {"error": "Vajalik sisselogimine"})
            return None
        return user["username"]

    def require_admin(self) -> dict | None:
        user = self.current_user_row()
        if not user:
            self.send_json(401, {"error": "Vajalik sisselogimine"})
            return None
        if user["role"] != "admin":
            self.send_json(403, {"error": "Ainult kasutaja admin saab seda teha"})
            return None
        return user

    def require_sales_specialist(self) -> dict | None:
        user = self.current_user_row()
        if not user:
            self.send_json(401, {"error": "Vajalik sisselogimine"})
            return None
        if user["role"] != "müügispetsialist":
            self.send_json(403, {"error": "Müügipakkumisi saab lisada ja muuta ainult müügispetsialist"})
            return None
        return user

    def serve_static(self, rel_path: str) -> None:
        if rel_path in ("", "/"):
            rel_path = "/index.html"
        target = (STATIC_DIR / rel_path.lstrip("/")).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            target = STATIC_DIR / "index.html"
        data = target.read_bytes()
        ctype, _ = mimetypes.guess_type(str(target))
        self.send_response(200)
        self.send_header("Content-Type", f"{ctype or 'application/octet-stream'}; charset=utf-8" if (ctype or "").startswith("text/") or ctype == "application/javascript" else (ctype or "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            return self.send_json(200, {"ok": True})

        if path == "/api/me":
            user = self.current_user_row()
            return self.send_json(
                200,
                {
                    "authenticated": bool(user),
                    "username": user["username"] if user else None,
                    "role": user["role"] if user else None,
                    "full_name": user["full_name"] if user else None,
                },
            )

        if path.startswith("/api/"):
            if not self.require_auth():
                return
            if demo_sites.handle(self, get_db, "GET", path, None):
                return

            if path == "/api/users":
                if not self.require_admin():
                    return
                with get_db() as conn:
                    rows = conn.execute(
                        "SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY id ASC"
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/geocode":
                qs = parse_qs(parsed.query)
                q = (qs.get("q") or [""])[0].strip()
                lat, lng = geocode_estonia(q)
                return self.send_json(200, {"lat": lat, "lng": lng})

            if path == "/api/reverse-geocode":
                qs = parse_qs(parsed.query)
                lat = parse_coord((qs.get("lat") or [None])[0])
                lng = parse_coord((qs.get("lng") or [None])[0])
                if lat is None or lng is None:
                    return self.send_json(400, {"error": "Vigased koordinaadid"})
                return self.send_json(200, {"address": reverse_geocode_estonia(lat, lng)})

            if path == "/api/email-settings":
                if not self.require_admin():
                    return
                with get_db() as conn:
                    cfg = get_email_settings(conn)
                safe = dict(cfg)
                safe["api_key_set"] = bool(safe.get("api_key"))
                safe["smtp_pass_set"] = bool(safe.get("smtp_pass"))
                safe["api_key"] = "••••••••" if safe["api_key_set"] else ""
                safe["smtp_pass"] = "••••••••" if safe["smtp_pass_set"] else ""
                return self.send_json(200, safe)

            if path == "/api/contacts":
                with get_db() as conn:
                    return self.send_json(200, contacts.list_contacts(conn))

            if path == "/api/mails":
                with get_db() as conn:
                    data = offer_mail.list_threads(conn)
                return self.send_json(200, data)

            if path == "/api/mail-settings":
                if not self.require_admin():
                    return
                with get_db() as conn:
                    return self.send_json(200, offer_mail.public_settings(conn))

            if path == "/api/email-logs":
                with get_db() as conn:
                    rows = conn.execute(
                        "SELECT id, recipient, subject, status, error, project_id, technician_id, created_at FROM email_logs ORDER BY id DESC LIMIT 40"
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/unread":
                u = self.current_user_row()
                with get_db() as conn:
                    counts = get_unread_counts(conn, u["id"], u["username"])
                return self.send_json(200, counts)

            if path == "/api/dashboard":
                return self.handle_dashboard()
            if path == "/api/technicians":
                with get_db() as conn:
                    rows = conn.execute(
                        """
                        SELECT t.*,
                            (SELECT COUNT(*) FROM projects p WHERE p.technician_id = t.id AND p.status IN ('Ootel', 'Diagnostika', 'Töös', 'Testimisel')) AS active_projects,
                            (SELECT COUNT(*) FROM callouts c WHERE c.technician_id = t.id AND c.status IN ('Planeeritud', 'Teel', 'Kohapeal')) AS active_callouts
                        FROM technicians t
                        ORDER BY t.id ASC
                        """
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/projects":
                with get_db() as conn:
                    rows = conn.execute(
                        """
                        SELECT p.*, t.name AS technician_name, t.email AS technician_email,
                            (SELECT COUNT(*) FROM project_comments pc WHERE pc.project_id = p.id) AS comment_count
                        FROM projects p
                        LEFT JOIN technicians t ON t.id = p.technician_id
                        ORDER BY
                            CASE p.priority WHEN 'Kiire' THEN 1 WHEN 'Kõrge' THEN 2 WHEN 'Tavaline' THEN 3 ELSE 4 END,
                            p.id DESC
                        """
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if re.fullmatch(r"/api/projects/\d+/comments", path):
                proj_id = int(path.split("/")[3])
                with get_db() as conn:
                    rows = conn.execute(
                        "SELECT id, project_id, author, body, created_at FROM project_comments WHERE project_id = ? ORDER BY id ASC",
                        (proj_id,),
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if re.fullmatch(r"/api/devices/\d+/comments", path):
                dev_id = int(path.split("/")[3])
                with get_db() as conn:
                    rows = conn.execute(
                        "SELECT id, device_id, author, body, created_at FROM device_comments WHERE device_id = ? ORDER BY id ASC",
                        (dev_id,),
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/sales":
                with get_db() as conn:
                    rows = conn.execute(
                        "SELECT * FROM sales_offers ORDER BY sent_at DESC, id DESC"
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/inquiries":
                with get_db() as conn:
                    rows = conn.execute(
                        """
                        SELECT i.*, p.title AS converted_project_title, t.name AS assigned_technician_name
                        FROM inquiries i
                        LEFT JOIN projects p ON p.id = i.converted_project_id
                        LEFT JOIN technicians t ON t.id = i.assigned_technician_id
                        ORDER BY i.id DESC
                        """
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/devices":
                with get_db() as conn:
                    rows = conn.execute(
                        """
                        SELECT d.*, t.name AS technician_name,
                            (SELECT COUNT(*) FROM device_comments dc WHERE dc.device_id = d.id) AS comment_count
                        FROM devices d
                        LEFT JOIN technicians t ON t.id = d.technician_id
                        ORDER BY CASE WHEN d.status IN ('Üle antud', 'Ei saa parandada') THEN 1 ELSE 0 END ASC, d.id DESC
                        """
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/callouts":
                with get_db() as conn:
                    rows = conn.execute(
                        """
                        SELECT c.*, t.name AS technician_name
                        FROM callouts c
                        LEFT JOIN technicians t ON t.id = c.technician_id
                        ORDER BY c.scheduled_at DESC, c.id DESC
                        """
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/transactions":
                with get_db() as conn:
                    rows = conn.execute(
                        """
                        SELECT tr.*, p.title AS project_title, dv.device_code
                        FROM transactions tr
                        LEFT JOIN devices dv ON dv.id = tr.device_id
                        LEFT JOIN projects p ON p.id = tr.project_id
                        ORDER BY tr.date DESC, tr.id DESC
                        """
                    ).fetchall()
                return self.send_json(200, rows_to_dicts(rows))

            if path == "/api/transactions/export.csv":
                return self.handle_export_csv()

            if path == "/api/backup.json":
                return self.handle_backup_json()

            return self.send_json(404, {"error": "Tundmatu API tee"})

        self.serve_static(path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self.read_json()
        except Exception:
            return self.send_json(400, {"error": "Vigane JSON"})

        if path == "/api/public/inquiry":
            if str(body.get("website", "")).strip():
                return self.send_json(200, {"ok": True})
            client_ip = (self.headers.get("X-Real-IP") or self.client_address[0] or "unknown").split(",")[0].strip()
            if not check_inquiry_rate(client_ip):
                return self.send_json(429, {"error": "Liiga palju päringuid lühikese aja jooksul. Proovi mõne minuti pärast uuesti."})

            name = str(body.get("name", "")).strip()[:120]
            email = str(body.get("email", "")).strip()[:160]
            phone = str(body.get("phone", "")).strip()[:60]
            if not email and body.get("contact"):
                email, legacy_phone = split_contact(str(body.get("contact", ""))[:160])
                phone = phone or legacy_phone
            service = str(body.get("service", "Arvutiremont")).strip()[:60] or "Arvutiremont"
            message = str(body.get("message", "")).strip()[:2000]
            estimate = str(body.get("estimate", "")).strip()[:120]
            if len(name) < 2 or not email or len(message) < 3:
                return self.send_json(400, {"error": "Palun täida nimi, e-post ja mure kirjeldus."})
            if not EMAIL_RE.fullmatch(email):
                return self.send_json(400, {"error": "Palun sisesta korrektne e-posti aadress."})
            contact = email + (f" / {phone}" if phone else "")

            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO inquiries (name, contact, service, estimate, message, status)
                    VALUES (?, ?, ?, ?, ?, 'Uus')
                    """,
                    (name, contact, service, estimate, message),
                )
                inq_id = cur.lastrowid
                record_section_event(conn, "inquiries", "")
                conn.commit()

                cfg = get_email_settings(conn)
                subject = f"[Talutech] Uus päring lehelt: {service} – {name}"
                est_line = f"Kalkulaator: {estimate}\n" if estimate else ""
                text_body = (
                    f"Uus päring veebilehelt talutech.ee\n\n"
                    f"Nimi: {name}\n"
                    f"E-post: {email}\n"
                    f"Telefon: {phone or '–'}\n"
                    f"Teenus: {service}\n"
                    f"{est_line}"
                    f"Kirjeldus:\n{message}\n\n"
                    f"Päring on salvestatud adminpaneeli Päringud sektsiooni (#{inq_id}): https://admin.talutech.ee\n"
                )
                html_body = f"""
                <div style="font-family:sans-serif;background:#0a0a0a;color:#eef0f4;padding:24px;border-radius:12px">
                  <h2 style="margin:0 0 10px;color:#6fd6ff">Uus päring veebilehelt</h2>
                  <table style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px">
                    <tr><td style="padding:6px 0;color:#a4aab6">Nimi</td><td style="padding:6px 0"><strong>{html.escape(name)}</strong></td></tr>
                    <tr><td style="padding:6px 0;color:#a4aab6">E-post</td><td style="padding:6px 0"><strong>{html.escape(email)}</strong></td></tr>
                    <tr><td style="padding:6px 0;color:#a4aab6">Telefon</td><td style="padding:6px 0"><strong>{html.escape(phone or '–')}</strong></td></tr>
                    <tr><td style="padding:6px 0;color:#a4aab6">Teenus</td><td style="padding:6px 0">{html.escape(service)}</td></tr>
                    {f'<tr><td style="padding:6px 0;color:#a4aab6">Kalkulaator</td><td style="padding:6px 0">{html.escape(estimate)}</td></tr>' if estimate else ''}
                    <tr><td style="padding:6px 0;color:#a4aab6;vertical-align:top">Kirjeldus</td><td style="padding:6px 0;white-space:pre-line">{html.escape(message)}</td></tr>
                  </table>
                  <p style="margin:18px 0 0"><a href="https://admin.talutech.ee" style="display:inline-block;background:#6fd6ff;color:#04131a;padding:10px 18px;border-radius:24px;text-decoration:none;font-weight:600">Ava Talutech Admin (Päring #{inq_id})</a></p>
                </div>
                """
                reply_addr = email
                ok, msg = send_email_via_config(cfg, "info@talutech.ee", subject, text_body, html_body, reply_to=reply_addr)
                log_email(conn, "info@talutech.ee", subject, "Saadetud" if ok else "Viga", "" if ok else msg, None, None)

            if not ok:
                return self.send_json(502, {"error": f"Päring salvestati, kuid e-kirja saatmine ebaõnnestus: {msg}"})
            return self.send_json(201, {"ok": True, "id": inq_id})

        if path == "/api/login":
            username = str(body.get("username", "")).strip()
            password = str(body.get("password", ""))
            with get_db() as conn:
                row = conn.execute(
                    "SELECT username, full_name, role, is_active, password_hash FROM users WHERE username = ?",
                    (username,),
                ).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                return self.send_json(401, {"error": "Vale kasutajanimi või parool"})
            if not row["is_active"]:
                return self.send_json(401, {"error": "Kasutajakonto on peatatud"})
            token = create_session_token(row["username"])
            is_https = self.headers.get("X-Forwarded-Proto", "") == "https"
            c = cookies.SimpleCookie()
            c[COOKIE_NAME] = token
            c[COOKIE_NAME]["path"] = "/"
            c[COOKIE_NAME]["httponly"] = True
            c[COOKIE_NAME]["samesite"] = "Lax"
            c[COOKIE_NAME]["max-age"] = SESSION_TTL
            if is_https:
                c[COOKIE_NAME]["secure"] = True
            return self.send_json(
                200,
                {"ok": True, "username": row["username"], "role": row["role"], "full_name": row["full_name"]},
                {"Set-Cookie": c.output(header="").strip()},
            )

        if path == "/api/logout":
            c = cookies.SimpleCookie()
            c[COOKIE_NAME] = ""
            c[COOKIE_NAME]["path"] = "/"
            c[COOKIE_NAME]["max-age"] = 0
            return self.send_json(200, {"ok": True}, {"Set-Cookie": c.output(header="").strip()})

        if not self.require_auth():
            return

        if demo_sites.handle(self, get_db, "POST", path, body):
            return

        if path == "/api/mails/sync":
            res = offer_mail.sync(get_db, _on_new_mail_reply)
            return self.send_json(200 if res.get("ok") else 400, res)

        if path == "/api/mail-settings/connect":
            if not self.require_admin():
                return
            cid = str(body.get("client_id", "")).strip()
            csec = str(body.get("client_secret", "")).strip()
            code = str(body.get("code", "")).strip()
            if not (cid and csec and code):
                return self.send_json(400, {"error": "Client ID, Client Secret ja kood on kohustuslikud"})
            try:
                with get_db() as conn:
                    res = offer_mail.connect_zoho(conn, cid, csec, code, str(body.get("region") or "eu"))
            except offer_mail.ZohoError as exc:
                return self.send_json(400, {"error": str(exc)})
            sync_res = offer_mail.sync(get_db, _on_new_mail_reply)
            return self.send_json(200, {**res, "sync": sync_res})

        if path in ("/api/contacts/status", "/api/contacts/offer", "/api/contacts/release"):
            u = self.current_user_row()
            if not u or u["role"] not in ("admin", "müügispetsialist"):
                return self.send_json(403, {"error": "Kontakte saavad muuta admin ja müügispetsialist"})
            try:
                code = int(body.get("code"))
            except (TypeError, ValueError):
                return self.send_json(400, {"error": "Vigane registrikood"})
            with get_db() as conn:
                if path == "/api/contacts/status":
                    contacts.set_status(conn, code, body.get("status"), body.get("notes"), u["username"])
                    return self.send_json(200, {"ok": True})
                if path == "/api/contacts/offer":
                    ref = contacts.reserve_offer(conn, code, str(body.get("email") or "")[:200], u["username"])
                    return self.send_json(200, {"ok": True, "ref": ref})
                contacts.release_offer(conn, code)
                return self.send_json(200, {"ok": True})

        if path == "/api/mails/thread":
            u = self.current_user_row()
            if not u or u["role"] not in ("admin", "müügispetsialist"):
                return self.send_json(403, {"error": "Staatust saavad muuta admin ja müügispetsialist"})
            key = str(body.get("key", "")).strip()
            status = body.get("status")
            notes = body.get("notes")
            with get_db() as conn:
                ok = offer_mail.update_thread(conn, key, str(status) if status is not None else None, str(notes) if notes is not None else None)
            return self.send_json(200 if ok else 404, {"ok": ok} if ok else {"error": "Lõime ei leitud"})

        if path == "/api/sections/seen":
            u = self.current_user_row()
            sec = str(body.get("section", "")).strip()
            if sec not in SECTIONS:
                return self.send_json(400, {"error": "Tundmatu sektsioon"})
            with get_db() as conn:
                mark_section_seen(conn, u["id"], sec)
                conn.commit()
                counts = get_unread_counts(conn, u["id"], u["username"])
            return self.send_json(200, {"ok": True, "unread": counts})

        if path == "/api/users":
            if not self.require_admin():
                return
            username = str(body.get("username", "")).strip()
            full_name = str(body.get("full_name", "")).strip()
            password = str(body.get("password", ""))
            role = str(body.get("role", "kasutaja")).strip()
            if role not in ("admin", "kasutaja", "müügispetsialist"):
                role = "kasutaja"
            if not re.fullmatch(r"[a-zA-Z0-9._-]{3,32}", username):
                return self.send_json(400, {"error": "Kasutajanimi peab olema 3–32 tähemärki (tähed, numbrid, ., _, -)"})
            if len(password) < 6:
                return self.send_json(400, {"error": "Parool peab olema vähemalt 6 tähemärki"})
            with get_db() as conn:
                exists = conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone()
                if exists:
                    return self.send_json(409, {"error": "Selline kasutajanimi on juba olemas"})
                cur = conn.execute(
                    "INSERT INTO users (username, full_name, role, is_active, password_hash) VALUES (?, ?, ?, 1, ?)",
                    (username, full_name, role, hash_password(password)),
                )
                init_user_seen_all(conn, cur.lastrowid)
                record_section_event(conn, "users", self.current_user() or "")
                conn.commit()
                return self.send_json(201, {"id": cur.lastrowid})

        if path == "/api/email-test":
            if not self.require_admin():
                return
            to_email = str(body.get("to") or "info@talutech.ee").strip()
            with get_db() as conn:
                cfg = get_email_settings(conn)
                ok, msg = send_email_via_config(
                    cfg,
                    to_email,
                    "[Talutech] Testkiri juhtpaneelist",
                    "See on testkiri aadressilt https://admin.talutech.ee. E-posti teavitused töötavad!",
                    "<div style='font-family:sans-serif;padding:16px'><h3>Talutech Admin testkiri</h3><p>E-posti saatmine aadressilt <strong>https://admin.talutech.ee</strong> töötab.</p></div>",
                )
                log_email(conn, to_email, "[Talutech] Testkiri juhtpaneelist", "Saadetud" if ok else "Viga", "" if ok else msg)
            if not ok:
                return self.send_json(400, {"error": msg})
            return self.send_json(200, {"ok": True, "message": msg})

        if re.fullmatch(r"/api/projects/\d+/notify", path):
            proj_id = int(path.split("/")[3])
            with get_db() as conn:
                ok, msg = notify_technician_project(conn, proj_id, reason="Projekti info", force=True)
            if not ok:
                return self.send_json(400, {"error": msg})
            return self.send_json(200, {"ok": True, "message": msg})

        if re.fullmatch(r"/api/callouts/\d+/notify", path):
            callout_id = int(path.split("/")[3])
            with get_db() as conn:
                ok, msg = notify_technician_callout(conn, callout_id, reason="Väljakutse info", force=True)
            if not ok:
                return self.send_json(400, {"error": msg})
            return self.send_json(200, {"ok": True, "message": msg})

        if re.fullmatch(r"/api/projects/\d+/comments", path):
            user_row = self.current_user_row()
            if not user_row:
                return self.send_json(401, {"error": "Vajalik sisselogimine"})
            proj_id = int(path.split("/")[3])
            comment_body = str(body.get("body", "")).strip()
            if not comment_body:
                return self.send_json(400, {"error": "Kommentaar ei saa olla tühi"})
            author = user_row["full_name"] or user_row["username"]
            with get_db() as conn:
                proj = conn.execute("SELECT id, technician_id FROM projects WHERE id = ?", (proj_id,)).fetchone()
                if not proj:
                    return self.send_json(404, {"error": "Projekti ei leitud"})
                cur = conn.execute(
                    "INSERT INTO project_comments (project_id, author, body) VALUES (?, ?, ?)",
                    (proj_id, author, comment_body[:2000]),
                )
                record_section_event(conn, "projects", user_row["username"])
                conn.commit()
                row = conn.execute(
                    "SELECT id, project_id, author, body, created_at FROM project_comments WHERE id = ?",
                    (cur.lastrowid,),
                ).fetchone()
                email_sent = False
                email_msg = ""
                if proj["technician_id"]:
                    email_sent, email_msg = notify_technician_project(
                        conn,
                        proj_id,
                        reason="Uus kommentaar projektis",
                        change_summary=f"{author} lisas kommentaari:\n{comment_body[:2000]}",
                    )
            out = dict(row)
            out["email_sent"] = email_sent
            out["email_message"] = email_msg
            return self.send_json(201, out)

        if re.fullmatch(r"/api/devices/\d+/comments", path):
            user_row = self.current_user_row()
            if not user_row:
                return self.send_json(401, {"error": "Vajalik sisselogimine"})
            dev_id = int(path.split("/")[3])
            comment_body = str(body.get("body", "")).strip()
            if not comment_body:
                return self.send_json(400, {"error": "Kommentaar ei saa olla tühi"})
            author = user_row["full_name"] or user_row["username"]
            with get_db() as conn:
                if not conn.execute("SELECT id FROM devices WHERE id = ?", (dev_id,)).fetchone():
                    return self.send_json(404, {"error": "Seadet ei leitud"})
                cur = conn.execute(
                    "INSERT INTO device_comments (device_id, author, body) VALUES (?, ?, ?)",
                    (dev_id, author, comment_body[:2000]),
                )
                record_section_event(conn, "devices", user_row["username"])
                conn.commit()
                row = conn.execute(
                    "SELECT id, device_id, author, body, created_at FROM device_comments WHERE id = ?",
                    (cur.lastrowid,),
                ).fetchone()
            return self.send_json(201, dict(row))

        if re.fullmatch(r"/api/inquiries/\d+/assign", path):
            inq_id = int(path.split("/")[3])
            tech_id = body.get("technician_id") or None
            if not tech_id:
                return self.send_json(400, {"error": "Palun vali tehnik"})
            tech_id_int = int(tech_id)
            with get_db() as conn:
                inq = conn.execute("SELECT * FROM inquiries WHERE id = ?", (inq_id,)).fetchone()
                if not inq:
                    return self.send_json(404, {"error": "Päringut ei leitud"})
                tech = conn.execute("SELECT id, name, email FROM technicians WHERE id = ?", (tech_id_int,)).fetchone()
                if not tech:
                    return self.send_json(404, {"error": "Valitud tehnikut ei leitud"})

                kind = str(body.get("kind") or "").strip()
                if kind not in ("callout", "device", "project"):
                    kind = "callout" if inq["service"] == "Väljakutse" else "project"

                if kind == "device":
                    email, phone = split_contact(inq["contact"])
                    dev_code = generate_device_code(conn)
                    cur = conn.execute(
                        """
                        INSERT INTO devices (
                            device_code, device_type, brand_model, serial_number, accessories,
                            client_name, client_phone, client_email, issue, service_type,
                            status, technician_id, estimated_price, final_price, received_at, notes
                        )
                        VALUES (?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
                        """,
                        (
                            dev_code,
                            str(body.get("device_type") or "Sülearvuti").strip(),
                            str(body.get("brand_model") or "Täpsustamisel").strip(),
                            inq["name"], phone, email, inq["message"],
                            str(body.get("service_type") or "Remont").strip(),
                            str(body.get("device_status") or "Ootab toomist").strip(),
                            tech_id_int,
                            time.strftime("%Y-%m-%d"),
                            inq["notes"] or f"Päringust #{inq_id}",
                        ),
                    )
                    device_id = cur.lastrowid
                    device_income.sync(conn, device_id, None)
                    conn.execute(
                        "UPDATE inquiries SET status = 'Teisendatud seadmeks', converted_device_id = ?, assigned_technician_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (device_id, tech_id_int, inq_id),
                    )
                    actor = self.current_user() or ""
                    record_section_event(conn, "inquiries", actor)
                    record_section_event(conn, "devices", actor)
                    conn.commit()
                    email_sent, email_msg = notify_technician_device(conn, device_id, reason="Määratud päring (seade)", force=True)
                    return self.send_json(201, {"ok": True, "kind": "device", "device_id": device_id, "device_code": dev_code, "email_sent": email_sent, "email_message": email_msg})

                if kind == "callout":
                    address = str(body.get("address", "")).strip() or "Paide (täpsustamisel)"
                    scheduled_at = str(body.get("scheduled_at", "")).strip() or time.strftime("%Y-%m-%d %H:%M")
                    fee = float(body.get("fee") or 35)
                    lat, lng = geocode_estonia(address)
                    notes = inq["notes"] or f"Päringust #{inq_id}"
                    cur = conn.execute(
                        """
                        INSERT INTO callouts (client_name, client_phone, address, scheduled_at, issue, status, technician_id, fee, paid, notes, lat, lng, is_sample)
                        VALUES (?, ?, ?, ?, ?, 'Planeeritud', ?, ?, 0, ?, ?, ?, 0)
                        """,
                        (inq["name"], inq["contact"], address, scheduled_at, inq["message"], tech_id_int, fee, notes, lat, lng),
                    )
                    callout_id = cur.lastrowid
                    conn.execute(
                        "UPDATE inquiries SET status = 'Teisendatud väljakutseks', converted_callout_id = ?, assigned_technician_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (callout_id, tech_id_int, inq_id),
                    )
                    actor = self.current_user() or ""
                    record_section_event(conn, "inquiries", actor)
                    record_section_event(conn, "callouts", actor)
                    conn.commit()
                    email_sent, email_msg = notify_technician_callout(conn, callout_id, reason="Määratud päring (väljakutse)", force=True)
                    return self.send_json(201, {"ok": True, "kind": "callout", "callout_id": callout_id, "email_sent": email_sent, "email_message": email_msg})

                cat_map = {
                    "Arvutiremont": "Arvutiremont",
                    "Veebileht": "Veebileht",
                    "Tarkvara": "Tarkvara",
                    "Hooldus": "Hooldus",
                }
                proj_cat = cat_map.get(inq["service"], "Arvutiremont")
                notes = inq["notes"] or (f"Päringust #{inq_id} ({inq['estimate']})" if inq["estimate"] else f"Päringust #{inq_id}")
                cur = conn.execute(
                    """
                    INSERT INTO projects (title, client_name, client_contact, category, status, priority, technician_id, quoted_amount, paid_amount, due_date, description, notes, is_sample)
                    VALUES (?, ?, ?, ?, 'Ootel', 'Tavaline', ?, 0, 0, '', ?, ?, 0)
                    """,
                    (f"{inq['service']} – {inq['name']}", inq["name"], inq["contact"], proj_cat, tech_id_int, inq["message"], notes),
                )
                proj_id = cur.lastrowid
                conn.execute(
                    "UPDATE inquiries SET status = 'Teisendatud projektiks', converted_project_id = ?, assigned_technician_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (proj_id, tech_id_int, inq_id),
                )
                actor = self.current_user() or ""
                record_section_event(conn, "inquiries", actor)
                record_section_event(conn, "projects", actor)
                conn.commit()
                email_sent, email_msg = notify_technician_project(conn, proj_id, reason="Määratud päring (projekt)", force=True)
                return self.send_json(201, {"ok": True, "kind": "project", "project_id": proj_id, "email_sent": email_sent, "email_message": email_msg})

        if re.fullmatch(r"/api/inquiries/\d+/to-project", path):
            inq_id = int(path.split("/")[3])
            tech_id = body.get("technician_id") or None
            with get_db() as conn:
                inq = conn.execute("SELECT * FROM inquiries WHERE id = ?", (inq_id,)).fetchone()
                if not inq:
                    return self.send_json(404, {"error": "Päringut ei leitud"})
                cat_map = {
                    "Arvutiremont": "Arvutiremont",
                    "Veebileht": "Veebileht",
                    "Tarkvara": "Tarkvara",
                    "Väljakutse": "Hooldus",
                    "Hooldus": "Hooldus",
                }
                proj_cat = cat_map.get(inq["service"], "Arvutiremont")
                notes = inq["notes"] or (f"Päringust #{inq_id} ({inq['estimate']})" if inq["estimate"] else f"Päringust #{inq_id}")
                cur = conn.execute(
                    """
                    INSERT INTO projects (title, client_name, client_contact, category, status, priority, technician_id, quoted_amount, paid_amount, due_date, description, notes, is_sample)
                    VALUES (?, ?, ?, ?, 'Ootel', 'Tavaline', ?, 0, 0, '', ?, ?, 0)
                    """,
                    (f"{inq['service']} – {inq['name']}", inq["name"], inq["contact"], proj_cat, int(tech_id) if tech_id else None, inq["message"], notes),
                )
                proj_id = cur.lastrowid
                conn.execute(
                    "UPDATE inquiries SET status = 'Teisendatud projektiks', converted_project_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (proj_id, inq_id),
                )
                actor = self.current_user() or ""
                record_section_event(conn, "inquiries", actor)
                record_section_event(conn, "projects", actor)
                conn.commit()
                email_sent = False
                email_msg = ""
                cfg = get_email_settings(conn)
                if tech_id and cfg.get("notify_on_project_create", True):
                    email_sent, email_msg = notify_technician_project(conn, proj_id, reason="Uus projekt")
            return self.send_json(201, {"ok": True, "project_id": proj_id, "email_sent": email_sent, "email_message": email_msg})

        if path == "/api/inquiries":
            name = str(body.get("name", "")).strip()
            contact = str(body.get("contact", "")).strip()
            message = str(body.get("message", "")).strip()
            if not name or not contact or not message:
                return self.send_json(400, {"error": "Nimi, kontakt ja kirjeldus on kohustuslikud"})
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO inquiries (name, contact, service, estimate, message, status, notes)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        name,
                        contact,
                        str(body.get("service", "Arvutiremont")).strip(),
                        str(body.get("estimate", "")).strip(),
                        message,
                        str(body.get("status", "Uus")).strip(),
                        str(body.get("notes", "")).strip(),
                    ),
                )
                record_section_event(conn, "inquiries", self.current_user() or "")
                conn.commit()
                return self.send_json(201, {"id": cur.lastrowid})

        if path == "/api/devices":
            brand_model = str(body.get("brand_model", "")).strip()
            client_name = str(body.get("client_name", "")).strip()
            issue = str(body.get("issue", "")).strip()
            if not brand_model or not client_name or not issue:
                return self.send_json(400, {"error": "Seadme mudel, kliendi nimi ja vea kirjeldus on kohustuslikud"})
            tech_id = body.get("technician_id") or None
            received_at = str(body.get("received_at", "")).strip() or time.strftime("%Y-%m-%d")
            with get_db() as conn:
                code = generate_device_code(conn)
                cur = conn.execute(
                    """
                    INSERT INTO devices (
                        device_code, device_type, brand_model, serial_number, accessories,
                        client_name, client_phone, client_email, issue, service_type,
                        status, technician_id, estimated_price, final_price, received_at, notes
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        code,
                        str(body.get("device_type", "Sülearvuti")).strip(),
                        brand_model,
                        str(body.get("serial_number", "")).strip(),
                        str(body.get("accessories", "")).strip(),
                        client_name,
                        str(body.get("client_phone", "")).strip(),
                        str(body.get("client_email", "")).strip(),
                        issue,
                        str(body.get("service_type", "Remont")).strip(),
                        str(body.get("status", "Vastuvõetud")).strip(),
                        int(tech_id) if tech_id else None,
                        float(body.get("estimated_price") or 0),
                        float(body.get("final_price") or 0),
                        received_at,
                        str(body.get("notes", "")).strip(),
                    ),
                )
                new_id = cur.lastrowid
                record_section_event(conn, "devices", self.current_user() or "")
                income_msg = device_income.sync(conn, new_id, None)
                if income_msg:
                    record_section_event(conn, "finance", self.current_user() or "")
                conn.commit()
                return self.send_json(201, {"id": new_id, "device_code": code, "income_message": income_msg})

        if path == "/api/sales":
            user_row = self.require_sales_specialist()
            if not user_row:
                return
            recipient_name = str(body.get("recipient_name", "")).strip()
            offer_title = str(body.get("offer_title", "")).strip()
            sent_at = str(body.get("sent_at", "")).strip() or time.strftime("%Y-%m-%d")
            response = str(body.get("response", "Ootel")).strip()
            if response not in ("Ootel", "Jaatav", "Eitav"):
                response = "Ootel"
            if not recipient_name or not offer_title:
                return self.send_json(400, {"error": "Kliendi nimi ja pakkumise sisu on kohustuslikud"})
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO sales_offers (recipient_name, recipient_contact, offer_title, amount, sent_at, response, notes, created_by, is_sample)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        recipient_name,
                        str(body.get("recipient_contact", "")).strip(),
                        offer_title,
                        float(body.get("amount") or 0),
                        sent_at,
                        response,
                        str(body.get("notes", "")).strip(),
                        user_row["full_name"] or user_row["username"],
                    ),
                )
                record_section_event(conn, "sales", user_row["username"])
                conn.commit()
                return self.send_json(201, {"id": cur.lastrowid})

        if path == "/api/password":
            current_pw = str(body.get("current_password", ""))
            new_pw = str(body.get("new_password", ""))
            if len(new_pw) < 6:
                return self.send_json(400, {"error": "Uus parool peab olema vähemalt 6 tähemärki"})
            user = self.current_user()
            with get_db() as conn:
                row = conn.execute("SELECT password_hash FROM users WHERE username = ?", (user,)).fetchone()
                if not row or not verify_password(current_pw, row["password_hash"]):
                    return self.send_json(400, {"error": "Praegune parool on vale"})
                conn.execute("UPDATE users SET password_hash = ? WHERE username = ?", (hash_password(new_pw), user))
                conn.commit()
            return self.send_json(200, {"ok": True})

        if path == "/api/clear-sample":
            with get_db() as conn:
                conn.execute("DELETE FROM transactions WHERE is_sample = 1")
                conn.execute("DELETE FROM callouts WHERE is_sample = 1")
                conn.execute("DELETE FROM projects WHERE is_sample = 1")
                conn.execute("DELETE FROM technicians WHERE is_sample = 1")
                conn.execute("DELETE FROM sales_offers WHERE is_sample = 1")
                conn.commit()
            return self.send_json(200, {"ok": True})

        if path == "/api/technicians":
            name = str(body.get("name", "")).strip()
            if not name:
                return self.send_json(400, {"error": "Tehniku nimi on kohustuslik"})
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO technicians (name, role, phone, email, hourly_rate, status, skills, notes, is_sample)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        name,
                        str(body.get("role", "Arvutitehnik")).strip(),
                        str(body.get("phone", "")).strip(),
                        str(body.get("email", "")).strip(),
                        float(body.get("hourly_rate") or 35),
                        str(body.get("status", "Saadaval")).strip(),
                        str(body.get("skills", "")).strip(),
                        str(body.get("notes", "")).strip(),
                    ),
                )
                record_section_event(conn, "technicians", self.current_user() or "")
                conn.commit()
                return self.send_json(201, {"id": cur.lastrowid})

        if path == "/api/projects":
            title = str(body.get("title", "")).strip()
            client_name = str(body.get("client_name", "")).strip()
            if not title or not client_name:
                return self.send_json(400, {"error": "Projekti nimi ja klient on kohustuslikud"})
            tech_id = body.get("technician_id") or None
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO projects (title, client_name, client_contact, category, status, priority, technician_id, quoted_amount, paid_amount, due_date, description, notes, is_sample)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        title,
                        client_name,
                        str(body.get("client_contact", "")).strip(),
                        str(body.get("category", "Arvutiremont")).strip(),
                        str(body.get("status", "Ootel")).strip(),
                        str(body.get("priority", "Tavaline")).strip(),
                        int(tech_id) if tech_id else None,
                        float(body.get("quoted_amount") or 0),
                        float(body.get("paid_amount") or 0),
                        str(body.get("due_date", "")).strip(),
                        str(body.get("description", "")).strip(),
                        str(body.get("notes", "")).strip(),
                    ),
                )
                new_id = cur.lastrowid
                record_section_event(conn, "projects", self.current_user() or "")
                conn.commit()
                email_sent = False
                email_msg = ""
                cfg = get_email_settings(conn)
                if tech_id and cfg.get("notify_on_project_create", True):
                    email_sent, email_msg = notify_technician_project(conn, new_id, reason="Uus projekt")
                return self.send_json(201, {"id": new_id, "email_sent": email_sent, "email_message": email_msg})

        if path == "/api/callouts":
            client_name = str(body.get("client_name", "")).strip()
            address = str(body.get("address", "")).strip()
            scheduled_at = str(body.get("scheduled_at", "")).strip()
            issue = str(body.get("issue", "")).strip()
            if not client_name or not address or not scheduled_at or not issue:
                return self.send_json(400, {"error": "Klient, aadress, aeg ja mure kirjeldus on kohustuslikud"})
            tech_id = body.get("technician_id") or None
            lat = parse_coord(body.get("lat"))
            lng = parse_coord(body.get("lng"))
            if lat is None or lng is None:
                lat, lng = geocode_estonia(address)
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO callouts (client_name, client_phone, address, scheduled_at, issue, status, technician_id, fee, paid, notes, lat, lng, is_sample)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        client_name,
                        str(body.get("client_phone", "")).strip(),
                        address,
                        scheduled_at,
                        issue,
                        str(body.get("status", "Planeeritud")).strip(),
                        int(tech_id) if tech_id else None,
                        float(body.get("fee") or 0),
                        1 if body.get("paid") else 0,
                        str(body.get("notes", "")).strip(),
                        lat,
                        lng,
                    ),
                )
                new_id = cur.lastrowid
                record_section_event(conn, "callouts", self.current_user() or "")
                conn.commit()
                email_sent = False
                email_msg = ""
                cfg = get_email_settings(conn)
                if tech_id and cfg.get("notify_on_project_create", True):
                    email_sent, email_msg = notify_technician_callout(conn, new_id, reason="Uus väljakutse")
                return self.send_json(201, {"id": new_id, "lat": lat, "lng": lng, "email_sent": email_sent, "email_message": email_msg})

        if path == "/api/transactions":
            date = str(body.get("date", "")).strip()
            tx_type = str(body.get("type", "Tulu")).strip()
            description = str(body.get("description", "")).strip()
            amount = float(body.get("amount") or 0)
            if not date or not description or amount <= 0:
                return self.send_json(400, {"error": "Kuupäev, kirjeldus ja positiivne summa on kohustuslikud"})
            proj_id = body.get("project_id") or None
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO transactions (date, type, category, description, client_or_vendor, amount, payment_status, payment_method, invoice_no, project_id, is_sample)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        date,
                        tx_type,
                        str(body.get("category", "Remont")).strip(),
                        description,
                        str(body.get("client_or_vendor", "")).strip(),
                        amount,
                        str(body.get("payment_status", "Makstud")).strip(),
                        str(body.get("payment_method", "Ülekanne")).strip(),
                        str(body.get("invoice_no", "")).strip(),
                        int(proj_id) if proj_id else None,
                    ),
                )
                record_section_event(conn, "finance", self.current_user() or "")
                conn.commit()
                return self.send_json(201, {"id": cur.lastrowid})

        return self.send_json(404, {"error": "Tundmatu API tee"})

    def do_PUT(self) -> None:
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if parsed.path == "/api/email-settings":
            if not self.require_admin():
                return
            try:
                body = self.read_json()
            except Exception:
                return self.send_json(400, {"error": "Vigane JSON"})
            with get_db() as conn:
                save_email_settings(conn, body)
            return self.send_json(200, {"ok": True})
        if parsed.path == "/api/mail-settings":
            if not self.require_admin():
                return
            try:
                body = self.read_json()
            except Exception:
                return self.send_json(400, {"error": "Vigane JSON"})
            with get_db() as conn:
                if body.get("disconnect_account"):
                    offer_mail.disconnect_zoho(conn, str(body["disconnect_account"]))
                else:
                    offer_mail.save_settings(conn, body)
            return self.send_json(200, {"ok": True})
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) != 3 or parts[0] != "api":
            return self.send_json(404, {"error": "Tundmatu API tee"})
        resource, rec_id_str = parts[1], parts[2]
        if not rec_id_str.isdigit():
            return self.send_json(400, {"error": "Vigane ID"})
        rec_id = int(rec_id_str)
        try:
            body = self.read_json()
        except Exception:
            return self.send_json(400, {"error": "Vigane JSON"})

        email_sent = False
        email_msg = ""
        income_msg = ""
        with get_db() as conn:
            if resource == "technicians":
                conn.execute(
                    """
                    UPDATE technicians
                    SET name=?, role=?, phone=?, email=?, hourly_rate=?, status=?, skills=?, notes=?
                    WHERE id=?
                    """,
                    (
                        str(body.get("name", "")).strip(),
                        str(body.get("role", "Arvutitehnik")).strip(),
                        str(body.get("phone", "")).strip(),
                        str(body.get("email", "")).strip(),
                        float(body.get("hourly_rate") or 35),
                        str(body.get("status", "Saadaval")).strip(),
                        str(body.get("skills", "")).strip(),
                        str(body.get("notes", "")).strip(),
                        rec_id,
                    ),
                )
            elif resource == "projects":
                tech_id = body.get("technician_id") or None
                new_tech_id = int(tech_id) if tech_id else None
                old_row = conn.execute("SELECT * FROM projects WHERE id=?", (rec_id,)).fetchone()
                old_tech_id = old_row["technician_id"] if old_row else None
                new_vals = {
                    "title": str(body.get("title", "")).strip(),
                    "client_name": str(body.get("client_name", "")).strip(),
                    "client_contact": str(body.get("client_contact", "")).strip(),
                    "category": str(body.get("category", "Arvutiremont")).strip(),
                    "status": str(body.get("status", "Ootel")).strip(),
                    "priority": str(body.get("priority", "Tavaline")).strip(),
                    "technician_id": new_tech_id,
                    "quoted_amount": float(body.get("quoted_amount") or 0),
                    "paid_amount": float(body.get("paid_amount") or 0),
                    "due_date": str(body.get("due_date", "")).strip(),
                    "description": str(body.get("description", "")).strip(),
                    "notes": str(body.get("notes", "")).strip(),
                }
                conn.execute(
                    """
                    UPDATE projects
                    SET title=?, client_name=?, client_contact=?, category=?, status=?, priority=?, technician_id=?, quoted_amount=?, paid_amount=?, due_date=?, description=?, notes=?, updated_at=CURRENT_TIMESTAMP
                    WHERE id=?
                    """,
                    (
                        new_vals["title"],
                        new_vals["client_name"],
                        new_vals["client_contact"],
                        new_vals["category"],
                        new_vals["status"],
                        new_vals["priority"],
                        new_vals["technician_id"],
                        new_vals["quoted_amount"],
                        new_vals["paid_amount"],
                        new_vals["due_date"],
                        new_vals["description"],
                        new_vals["notes"],
                        rec_id,
                    ),
                )
                record_section_event(conn, "projects", self.current_user() or "")
                conn.commit()
                cfg = get_email_settings(conn)
                if new_tech_id:
                    if new_tech_id != old_tech_id:
                        if cfg.get("notify_on_project_assign", True):
                            email_sent, email_msg = notify_technician_project(conn, rec_id, reason="Projekt määratud")
                    elif old_row:
                        summary = describe_row_changes(old_row, new_vals, {
                            "title": "Nimi",
                            "client_name": "Klient",
                            "client_contact": "Kontakt",
                            "category": "Kategooria",
                            "status": "Staatus",
                            "priority": "Prioriteet",
                            "quoted_amount": "Hind",
                            "paid_amount": "Makstud",
                            "due_date": "Tähtaeg",
                            "description": "Kirjeldus",
                            "notes": "Märkused",
                        })
                        if summary:
                            email_sent, email_msg = notify_technician_project(conn, rec_id, reason="Projekti uuendati", change_summary=summary)
            elif resource == "callouts":
                tech_id = body.get("technician_id") or None
                new_tech_id = int(tech_id) if tech_id else None
                new_address = str(body.get("address", "")).strip()
                lat = parse_coord(body.get("lat"))
                lng = parse_coord(body.get("lng"))
                old_row = conn.execute("SELECT * FROM callouts WHERE id=?", (rec_id,)).fetchone()
                old_tech_id = old_row["technician_id"] if old_row else None
                if (lat is None or lng is None) or (old_row and new_address != old_row["address"] and lat == old_row["lat"] and lng == old_row["lng"]):
                    lat, lng = geocode_estonia(new_address)
                new_vals = {
                    "client_name": str(body.get("client_name", "")).strip(),
                    "client_phone": str(body.get("client_phone", "")).strip(),
                    "address": new_address,
                    "scheduled_at": str(body.get("scheduled_at", "")).strip(),
                    "issue": str(body.get("issue", "")).strip(),
                    "status": str(body.get("status", "Planeeritud")).strip(),
                    "technician_id": new_tech_id,
                    "fee": float(body.get("fee") or 0),
                    "paid": 1 if body.get("paid") else 0,
                    "notes": str(body.get("notes", "")).strip(),
                }
                conn.execute(
                    """
                    UPDATE callouts
                    SET client_name=?, client_phone=?, address=?, scheduled_at=?, issue=?, status=?, technician_id=?, fee=?, paid=?, notes=?, lat=?, lng=?
                    WHERE id=?
                    """,
                    (
                        new_vals["client_name"],
                        new_vals["client_phone"],
                        new_vals["address"],
                        new_vals["scheduled_at"],
                        new_vals["issue"],
                        new_vals["status"],
                        new_vals["technician_id"],
                        new_vals["fee"],
                        new_vals["paid"],
                        new_vals["notes"],
                        lat,
                        lng,
                        rec_id,
                    ),
                )
                record_section_event(conn, "callouts", self.current_user() or "")
                conn.commit()
                cfg = get_email_settings(conn)
                if new_tech_id:
                    if new_tech_id != old_tech_id:
                        if cfg.get("notify_on_project_assign", True):
                            email_sent, email_msg = notify_technician_callout(conn, rec_id, reason="Väljakutse määratud")
                    elif old_row:
                        summary = describe_row_changes(old_row, new_vals, {
                            "client_name": "Klient",
                            "client_phone": "Telefon",
                            "address": "Aadress",
                            "scheduled_at": "Aeg",
                            "issue": "Mure / töö",
                            "status": "Staatus",
                            "fee": "Tasu",
                            "paid": "Makse",
                            "notes": "Märkused",
                        })
                        if summary:
                            email_sent, email_msg = notify_technician_callout(conn, rec_id, reason="Väljakutset uuendati", change_summary=summary)
            elif resource == "transactions":
                proj_id = body.get("project_id") or None
                conn.execute(
                    """
                    UPDATE transactions
                    SET date=?, type=?, category=?, description=?, client_or_vendor=?, amount=?, payment_status=?, payment_method=?, invoice_no=?, project_id=?
                    WHERE id=?
                    """,
                    (
                        str(body.get("date", "")).strip(),
                        str(body.get("type", "Tulu")).strip(),
                        str(body.get("category", "Remont")).strip(),
                        str(body.get("description", "")).strip(),
                        str(body.get("client_or_vendor", "")).strip(),
                        float(body.get("amount") or 0),
                        str(body.get("payment_status", "Makstud")).strip(),
                        str(body.get("payment_method", "Ülekanne")).strip(),
                        str(body.get("invoice_no", "")).strip(),
                        int(proj_id) if proj_id else None,
                        rec_id,
                    ),
                )
            elif resource == "sales":
                if not self.require_sales_specialist():
                    return
                response = str(body.get("response", "Ootel")).strip()
                if response not in ("Ootel", "Jaatav", "Eitav"):
                    response = "Ootel"
                conn.execute(
                    """
                    UPDATE sales_offers
                    SET recipient_name=?, recipient_contact=?, offer_title=?, amount=?, sent_at=?, response=?, notes=?, updated_at=CURRENT_TIMESTAMP
                    WHERE id=?
                    """,
                    (
                        str(body.get("recipient_name", "")).strip(),
                        str(body.get("recipient_contact", "")).strip(),
                        str(body.get("offer_title", "")).strip(),
                        float(body.get("amount") or 0),
                        str(body.get("sent_at", "")).strip(),
                        response,
                        str(body.get("notes", "")).strip(),
                        rec_id,
                    ),
                )
            elif resource == "inquiries":
                conn.execute(
                    """
                    UPDATE inquiries
                    SET name=?, contact=?, service=?, estimate=?, message=?, status=?, notes=?, updated_at=CURRENT_TIMESTAMP
                    WHERE id=?
                    """,
                    (
                        str(body.get("name", "")).strip(),
                        str(body.get("contact", "")).strip(),
                        str(body.get("service", "Arvutiremont")).strip(),
                        str(body.get("estimate", "")).strip(),
                        str(body.get("message", "")).strip(),
                        str(body.get("status", "Uus")).strip(),
                        str(body.get("notes", "")).strip(),
                        rec_id,
                    ),
                )
            elif resource == "devices":
                tech_id = body.get("technician_id") or None
                old_device = conn.execute("SELECT * FROM devices WHERE id = ?", (rec_id,)).fetchone()
                conn.execute(
                    """
                    UPDATE devices
                    SET device_type=?, brand_model=?, serial_number=?, accessories=?,
                        client_name=?, client_phone=?, client_email=?, issue=?, service_type=?,
                        status=?, technician_id=?, estimated_price=?, final_price=?, received_at=?, notes=?,
                        updated_at=CURRENT_TIMESTAMP
                    WHERE id=?
                    """,
                    (
                        str(body.get("device_type", "Sülearvuti")).strip(),
                        str(body.get("brand_model", "")).strip(),
                        str(body.get("serial_number", "")).strip(),
                        str(body.get("accessories", "")).strip(),
                        str(body.get("client_name", "")).strip(),
                        str(body.get("client_phone", "")).strip(),
                        str(body.get("client_email", "")).strip(),
                        str(body.get("issue", "")).strip(),
                        str(body.get("service_type", "Remont")).strip(),
                        str(body.get("status", "Vastuvõetud")).strip(),
                        int(tech_id) if tech_id else None,
                        float(body.get("estimated_price") or 0),
                        float(body.get("final_price") or 0),
                        str(body.get("received_at", "")).strip(),
                        str(body.get("notes", "")).strip(),
                        rec_id,
                    ),
                )
                income_msg = device_income.sync(conn, rec_id, old_device)
                if income_msg:
                    record_section_event(conn, "finance", self.current_user() or "")
            else:
                return self.send_json(404, {"error": "Tundmatu ressurss"})
            sec = RESOURCE_TO_SECTION.get(resource)
            if sec:
                record_section_event(conn, sec, self.current_user() or "")
            conn.commit()
        return self.send_json(200, {"ok": True, "email_sent": email_sent, "email_message": email_msg, "income_message": income_msg})

    def do_PATCH(self) -> None:
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) != 3 or parts[0] != "api" or not parts[2].isdigit():
            return self.send_json(404, {"error": "Tundmatu API tee"})
        resource, rec_id = parts[1], int(parts[2])
        try:
            body = self.read_json()
        except Exception:
            return self.send_json(400, {"error": "Vigane JSON"})

        if resource == "users":
            if not self.require_admin():
                return
            with get_db() as conn:
                target = conn.execute("SELECT id, username FROM users WHERE id = ?", (rec_id,)).fetchone()
                if not target:
                    return self.send_json(404, {"error": "Kasutajat ei leitud"})
                if "new_password" in body:
                    pw = str(body.get("new_password", ""))
                    if len(pw) < 6:
                        return self.send_json(400, {"error": "Parool peab olema vähemalt 6 tähemärki"})
                    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(pw), rec_id))
                if "full_name" in body:
                    conn.execute("UPDATE users SET full_name = ? WHERE id = ?", (str(body.get("full_name", "")).strip(), rec_id))
                if "role" in body and target["username"] != "admin":
                    req_role = str(body.get("role", "kasutaja")).strip()
                    role = req_role if req_role in ("admin", "kasutaja", "müügispetsialist") else "kasutaja"
                    conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, rec_id))
                if "is_active" in body:
                    if target["username"] == "admin" and not body.get("is_active"):
                        return self.send_json(400, {"error": "Peakasutajat admin ei saa peatada"})
                    conn.execute("UPDATE users SET is_active = ? WHERE id = ?", (1 if body.get("is_active") else 0, rec_id))
                record_section_event(conn, "users", self.current_user() or "")
                conn.commit()
            return self.send_json(200, {"ok": True})

        if resource == "sales":
            if not self.require_sales_specialist():
                return
            resp_val = str(body.get("response", "")).strip()
            if resp_val not in ("Ootel", "Jaatav", "Eitav"):
                return self.send_json(400, {"error": "Vastus peab olema Ootel, Jaatav või Eitav"})
            with get_db() as conn:
                conn.execute(
                    "UPDATE sales_offers SET response = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (resp_val, rec_id),
                )
                record_section_event(conn, "sales", self.current_user() or "")
                conn.commit()
            return self.send_json(200, {"ok": True})

        allowed = {
            "technicians": {"status"},
            "projects": {"status", "priority", "technician_id", "paid_amount", "client_status"},
            "callouts": {"status", "paid", "technician_id"},
            "transactions": {"payment_status"},
            "inquiries": {"status", "notes"},
            "devices": {"status", "technician_id", "final_price", "client_status"},
        }
        if resource not in allowed:
            return self.send_json(404, {"error": "Tundmatu ressurss"})
        updates = {k: v for k, v in body.items() if k in allowed[resource]}
        if not updates:
            return self.send_json(400, {"error": "Muudetavaid välju pole"})
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        if resource in ("projects", "inquiries", "devices"):
            set_clause += ", updated_at = CURRENT_TIMESTAMP"
        if "client_status" in updates:
            updates["client_status"] = str(updates["client_status"] or "").strip()[:1000]
            set_clause += ", client_status_updated_at = CURRENT_TIMESTAMP"
        values = list(updates.values()) + [rec_id]
        email_sent = False
        email_msg = ""
        with get_db() as conn:
            old_row = conn.execute(f"SELECT * FROM {resource} WHERE id = ?", (rec_id,)).fetchone() if resource in ("projects", "callouts", "devices") else None
            conn.execute(f"UPDATE {resource} SET {set_clause} WHERE id = ?", values)
            income_msg = device_income.sync(conn, rec_id, old_row) if resource == "devices" else ""
            if income_msg:
                record_section_event(conn, "finance", self.current_user() or "")
            sec = RESOURCE_TO_SECTION.get(resource)
            if sec:
                record_section_event(conn, sec, self.current_user() or "")
            conn.commit()
            if old_row and resource == "projects":
                new_tech_id = updates["technician_id"] if "technician_id" in updates else old_row["technician_id"]
                if new_tech_id:
                    if new_tech_id != old_row["technician_id"]:
                        email_sent, email_msg = notify_technician_project(conn, rec_id, reason="Projekt määratud")
                    else:
                        summary = describe_row_changes(old_row, updates, {"status": "Staatus", "priority": "Prioriteet", "paid_amount": "Makstud"})
                        if summary:
                            email_sent, email_msg = notify_technician_project(conn, rec_id, reason="Projekti uuendati", change_summary=summary)
            elif old_row and resource == "callouts":
                new_tech_id = updates["technician_id"] if "technician_id" in updates else old_row["technician_id"]
                if new_tech_id:
                    if new_tech_id != old_row["technician_id"]:
                        email_sent, email_msg = notify_technician_callout(conn, rec_id, reason="Väljakutse määratud")
                    else:
                        summary = describe_row_changes(old_row, updates, {"status": "Staatus", "paid": "Makse"})
                        if summary:
                            email_sent, email_msg = notify_technician_callout(conn, rec_id, reason="Väljakutset uuendati", change_summary=summary)
        return self.send_json(200, {"ok": True, "email_sent": email_sent, "email_message": email_msg, "income_message": income_msg})

    def do_DELETE(self) -> None:
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if demo_sites.handle(self, get_db, "DELETE", parsed.path, None):
            return
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) != 3 or parts[0] != "api" or not parts[2].isdigit():
            return self.send_json(404, {"error": "Tundmatu API tee"})
        resource, rec_id = parts[1], int(parts[2])
        if resource == "users":
            me = self.require_admin()
            if not me:
                return
            with get_db() as conn:
                target = conn.execute("SELECT id, username FROM users WHERE id = ?", (rec_id,)).fetchone()
                if not target:
                    return self.send_json(404, {"error": "Kasutajat ei leitud"})
                if target["username"] == "admin" or target["id"] == me["id"]:
                    return self.send_json(400, {"error": "Kasutajat admin ega iseennast ei saa kustutada"})
                conn.execute("DELETE FROM users WHERE id = ?", (rec_id,))
                record_section_event(conn, "users", me["username"])
                conn.commit()
            return self.send_json(200, {"ok": True})
        if resource == "sales":
            if not self.require_sales_specialist():
                return
            with get_db() as conn:
                conn.execute("DELETE FROM sales_offers WHERE id = ?", (rec_id,))
                record_section_event(conn, "sales", self.current_user() or "")
                conn.commit()
            return self.send_json(200, {"ok": True})
        if resource == "project-comments":
            me = self.current_user_row()
            if not me:
                return self.send_json(401, {"error": "Vajalik sisselogimine"})
            with get_db() as conn:
                row = conn.execute("SELECT author FROM project_comments WHERE id = ?", (rec_id,)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "Kommentaari ei leitud"})
                if me["role"] != "admin" and row["author"] not in (me["username"], me["full_name"]):
                    return self.send_json(403, {"error": "Saad kustutada ainult enda kommentaare"})
                conn.execute("DELETE FROM project_comments WHERE id = ?", (rec_id,))
                record_section_event(conn, "projects", me["username"])
                conn.commit()
            return self.send_json(200, {"ok": True})
        if resource == "device-comments":
            me = self.current_user_row()
            if not me:
                return self.send_json(401, {"error": "Vajalik sisselogimine"})
            with get_db() as conn:
                row = conn.execute("SELECT author FROM device_comments WHERE id = ?", (rec_id,)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "Kommentaari ei leitud"})
                if me["role"] != "admin" and row["author"] not in (me["username"], me["full_name"]):
                    return self.send_json(403, {"error": "Saad kustutada ainult enda kommentaare"})
                conn.execute("DELETE FROM device_comments WHERE id = ?", (rec_id,))
                record_section_event(conn, "devices", me["username"])
                conn.commit()
            return self.send_json(200, {"ok": True})
        if resource not in ("technicians", "projects", "callouts", "transactions", "inquiries", "devices"):
            return self.send_json(404, {"error": "Tundmatu ressurss"})
        with get_db() as conn:
            conn.execute(f"DELETE FROM {resource} WHERE id = ?", (rec_id,))
            sec = RESOURCE_TO_SECTION.get(resource)
            if sec:
                record_section_event(conn, sec, self.current_user() or "")
            conn.commit()
        return self.send_json(200, {"ok": True})

    def handle_dashboard(self) -> None:
        with get_db() as conn:
            fin = conn.execute(
                """
                SELECT
                    COALESCE(SUM(CASE WHEN type='Tulu' AND payment_status='Makstud' THEN amount ELSE 0 END), 0) AS income_paid,
                    COALESCE(SUM(CASE WHEN type='Tulu' AND payment_status IN ('Ootel','Tähtaja ületanud') THEN amount ELSE 0 END), 0) AS income_pending,
                    COALESCE(SUM(CASE WHEN type='Tulu' AND payment_status='Tähtaja ületanud' THEN amount ELSE 0 END), 0) AS income_overdue,
                    COALESCE(SUM(CASE WHEN type='Kulu' THEN amount ELSE 0 END), 0) AS expenses_total,
                    COALESCE(SUM(CASE WHEN type='Tulu' AND strftime('%Y-%m', date) = strftime('%Y-%m', 'now') AND payment_status='Makstud' THEN amount ELSE 0 END), 0) AS month_income,
                    COALESCE(SUM(CASE WHEN type='Kulu' AND strftime('%Y-%m', date) = strftime('%Y-%m', 'now') THEN amount ELSE 0 END), 0) AS month_expenses
                FROM transactions
                """
            ).fetchone()

            monthly = conn.execute(
                """
                SELECT strftime('%Y-%m', date) AS ym,
                    COALESCE(SUM(CASE WHEN type='Tulu' THEN amount ELSE 0 END), 0) AS income,
                    COALESCE(SUM(CASE WHEN type='Kulu' THEN amount ELSE 0 END), 0) AS expense
                FROM transactions
                GROUP BY ym
                ORDER BY ym DESC
                LIMIT 6
                """
            ).fetchall()

            proj_counts = conn.execute(
                """
                SELECT status, COUNT(*) AS cnt, COALESCE(SUM(quoted_amount), 0) AS total_quoted, COALESCE(SUM(paid_amount), 0) AS total_paid
                FROM projects
                GROUP BY status
                """
            ).fetchall()

            callout_counts = conn.execute(
                """
                SELECT status, COUNT(*) AS cnt
                FROM callouts
                GROUP BY status
                """
            ).fetchall()

            tech_counts = conn.execute(
                """
                SELECT status, COUNT(*) AS cnt
                FROM technicians
                GROUP BY status
                """
            ).fetchall()

            sample_count = conn.execute(
                """
                SELECT (
                    (SELECT COUNT(*) FROM technicians WHERE is_sample=1) +
                    (SELECT COUNT(*) FROM projects WHERE is_sample=1) +
                    (SELECT COUNT(*) FROM callouts WHERE is_sample=1) +
                    (SELECT COUNT(*) FROM transactions WHERE is_sample=1)
                ) AS c
                """
            ).fetchone()["c"]

        self.send_json(
            200,
            {
                "finance": dict(fin),
                "monthly": list(reversed(rows_to_dicts(monthly))),
                "projects_by_status": rows_to_dicts(proj_counts),
                "callouts_by_status": rows_to_dicts(callout_counts),
                "technicians_by_status": rows_to_dicts(tech_counts),
                "has_sample_data": sample_count > 0,
            },
        )

    def handle_export_csv(self) -> None:
        with get_db() as conn:
            rows = conn.execute(
                "SELECT date, type, category, description, client_or_vendor, amount, payment_status, payment_method, invoice_no FROM transactions ORDER BY date DESC, id DESC"
            ).fetchall()
        buf = io.StringIO()
        writer = csv.writer(buf, delimiter=";")
        writer.writerow(["Kuupäev", "Tüüp", "Kategooria", "Kirjeldus", "Klient/Tarnija", "Summa (EUR)", "Staatus", "Makseviis", "Arve nr"])
        for r in rows:
            writer.writerow([r["date"], r["type"], r["category"], r["description"], r["client_or_vendor"], f"{r['amount']:.2f}", r["payment_status"], r["payment_method"], r["invoice_no"]])
        data = ("\ufeff" + buf.getvalue()).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Content-Disposition", 'attachment; filename="talutech-rahaasjad.csv"')
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def handle_backup_json(self) -> None:
        with get_db() as conn:
            payload = {
                "exported_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "technicians": rows_to_dicts(conn.execute("SELECT * FROM technicians ORDER BY id").fetchall()),
                "projects": rows_to_dicts(conn.execute("SELECT * FROM projects ORDER BY id").fetchall()),
                "project_comments": rows_to_dicts(conn.execute("SELECT * FROM project_comments ORDER BY id").fetchall()),
                "devices": rows_to_dicts(conn.execute("SELECT * FROM devices ORDER BY id").fetchall()),
                "inquiries": rows_to_dicts(conn.execute("SELECT * FROM inquiries ORDER BY id").fetchall()),
                "sales_offers": rows_to_dicts(conn.execute("SELECT * FROM sales_offers ORDER BY id").fetchall()),
                "callouts": rows_to_dicts(conn.execute("SELECT * FROM callouts ORDER BY id").fetchall()),
                "transactions": rows_to_dicts(conn.execute("SELECT * FROM transactions ORDER BY id").fetchall()),
            }
        data = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Disposition", 'attachment; filename="talutech-backup.json"')
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def _on_new_mail_reply(conn: sqlite3.Connection, count: int) -> None:
    for _ in range(min(count, 50)):
        record_section_event(conn, "sales", "")
    conn.commit()


def main() -> None:
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    init_pass = init_db()
    if init_pass:
        print(f"TALUTECH_INITIAL_ADMIN_PASSWORD={init_pass}", flush=True)
    offer_mail.start_background(get_db, _on_new_mail_reply)
    srv = ThreadingHTTPServer((HOST, PORT), AdminHandler)
    print(f"Talutech Admin listening on http://{HOST}:{PORT}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
