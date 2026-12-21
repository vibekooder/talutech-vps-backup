"""Meilid: sync website offers sent from the company mailbox (Zoho Mail IMAP) and the replies to them.

Only sent messages whose subject or body contains the marker (default "TT-VEEB-") are kept.
Incoming messages are kept when they belong to such a thread: In-Reply-To / References point to a
kept message, or the subject carries a known offer reference.
"""

from __future__ import annotations

import email
import html
import imaplib
import json
import re
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from email.header import decode_header, make_header
from email.message import Message
from email.utils import getaddresses, parseaddr, parsedate_to_datetime
from typing import Callable

DEFAULT_SETTINGS: dict[str, object] = {
    "enabled": False,
    "provider": "zoho_api",
    "region": "eu",
    "client_id": "",
    "client_secret": "",
    "refresh_token": "",
    "account_id": "",
    "host": "imap.zoho.eu",
    "port": 993,
    "user": "",
    "password": "",
    "marker": "TT-VEEB-",
    "days": 365,
    "interval_min": 5,
}

SKIP_FOLDER_RE = re.compile(r"(draft|trash|spam|junk|outbox|templates|mustand|prügi|rämps)", re.I)
THREAD_STATUSES = ("Automaatne", "Positiivne", "Negatiivne", "Huvitatud", "Ei soovi", "Klient", "Suletud")

_sync_lock = threading.Lock()


# ---------------------------------------------------------------- settings / schema

def init_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS mail_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            message_id TEXT UNIQUE NOT NULL,
            thread_key TEXT NOT NULL,
            direction TEXT NOT NULL,
            folder TEXT NOT NULL DEFAULT '',
            in_reply_to TEXT NOT NULL DEFAULT '',
            refs TEXT NOT NULL DEFAULT '',
            subject TEXT NOT NULL DEFAULT '',
            from_addr TEXT NOT NULL DEFAULT '',
            from_name TEXT NOT NULL DEFAULT '',
            to_addrs TEXT NOT NULL DEFAULT '',
            date_iso TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_mail_messages_thread ON mail_messages(thread_key);
        CREATE TABLE IF NOT EXISTS mail_zoho_threads (
            zoho_thread TEXT PRIMARY KEY,
            thread_key TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS mail_threads (
            thread_key TEXT PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'Automaatne',
            notes TEXT NOT NULL DEFAULT '',
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        """
    )


def _meta_get(conn: sqlite3.Connection, key: str) -> dict:
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    if not row:
        return {}
    try:
        val = json.loads(row[0])
        return val if isinstance(val, dict) else {}
    except Exception:
        return {}


def _meta_set(conn: sqlite3.Connection, key: str, value: dict) -> None:
    conn.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, json.dumps(value, ensure_ascii=False)),
    )


def get_settings(conn: sqlite3.Connection) -> dict:
    cfg = dict(DEFAULT_SETTINGS)
    cfg.update(_meta_get(conn, "mailbox_settings"))
    return cfg


def public_settings(conn: sqlite3.Connection) -> dict:
    cfg = get_settings(conn)
    cfg["password_set"] = bool(cfg.get("password"))
    cfg["password"] = "••••••••" if cfg["password_set"] else ""
    cfg["accounts"] = [{"account_id": str(a.get("account_id")), "user": a.get("user", "")} for a in zoho_accounts(cfg)]
    cfg["zoho_connected"] = bool(cfg["accounts"])
    for k in ("client_secret", "refresh_token"):
        cfg[k] = ""
    cfg["status"] = get_status(conn)
    return cfg


def save_settings(conn: sqlite3.Connection, body: dict) -> None:
    cur = get_settings(conn)
    new = dict(cur)
    new["enabled"] = bool(body.get("enabled", cur["enabled"]))
    if body.get("provider") in ("zoho_api", "imap"):
        new["provider"] = body["provider"]
    new["host"] = str(body.get("host") or cur["host"] or "imap.zoho.eu").strip()
    try:
        new["port"] = int(body.get("port") or cur["port"] or 993)
    except (TypeError, ValueError):
        new["port"] = 993
    new["user"] = str(body.get("user", cur["user"]) or "").strip()
    new["marker"] = str(body.get("marker") or cur["marker"] or "TT-VEEB-").strip()
    try:
        new["days"] = max(7, min(3650, int(body.get("days") or cur["days"] or 365)))
    except (TypeError, ValueError):
        new["days"] = 365
    pw = str(body.get("password", "") or "").strip()
    if pw and pw != "••••••••":
        new["password"] = pw
    elif body.get("clear_password"):
        new["password"] = ""
    # A different mailbox or marker means previously scanned UIDs must be rescanned.
    if (new["host"], new["user"], new["marker"], new["days"]) != (cur["host"], cur["user"], cur["marker"], cur["days"]):
        _meta_set(conn, "mailbox_uids", {})
    _meta_set(conn, "mailbox_settings", new)
    conn.commit()


def get_status(conn: sqlite3.Connection) -> dict:
    st = _meta_get(conn, "mailbox_status")
    return {"last_sync": st.get("last_sync", ""), "last_error": st.get("last_error", ""), "last_added": st.get("last_added", 0)}


# ---------------------------------------------------------------- parsing helpers

def _dec(val: object) -> str:
    if not val:
        return ""
    try:
        return str(make_header(decode_header(str(val)))).strip()
    except Exception:
        return str(val).strip()


def _msgids(val: str) -> list[str]:
    return re.findall(r"<[^<>\s]+>", val or "")


def _html_to_text(s: str) -> str:
    s = re.sub(r"(?is)<(script|style|head)[^>]*>.*?</\1>", " ", s)
    s = re.sub(r"(?i)<br\s*/?>", "\n", s)
    s = re.sub(r"(?i)</(p|div|tr|li|h\d|blockquote)>", "\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = re.sub(r"[ \t\r\f\v]+", " ", s)
    s = re.sub(r"\n\s*\n\s*\n+", "\n\n", s)
    return s.strip()


def _body_text(msg: Message) -> str:
    plain, rich = "", ""
    parts = msg.walk() if msg.is_multipart() else [msg]
    for part in parts:
        if part.get_content_maintype() == "multipart":
            continue
        if (part.get("Content-Disposition") or "").lower().startswith("attachment"):
            continue
        ctype = part.get_content_type()
        if ctype not in ("text/plain", "text/html"):
            continue
        try:
            payload = part.get_payload(decode=True) or b""
            text = payload.decode(part.get_content_charset() or "utf-8", errors="replace")
        except Exception:
            continue
        if ctype == "text/plain" and not plain:
            plain = text
        elif ctype == "text/html" and not rich:
            rich = text
    text = plain.strip() or _html_to_text(rich)
    return text.replace("\r\n", "\n")[:30000]


def _date_iso(msg: Message) -> str:
    try:
        dt = parsedate_to_datetime(msg.get("Date"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _ref_re(marker: str) -> re.Pattern:
    return re.compile(re.escape(marker) + r"[A-Za-z0-9][A-Za-z0-9_-]*")


def _find_ref(marker: str, *texts: str) -> str:
    rx = _ref_re(marker)
    for t in texts:
        m = rx.search(t or "")
        if m:
            return m.group(0).rstrip("-_").upper()
    return ""


# ---------------------------------------------------------------- IMAP

def _list_folders(imap: imaplib.IMAP4_SSL) -> list[tuple[str, str]]:
    """Return (name, flags) for every selectable folder."""
    typ, data = imap.list()
    out = []
    for raw in data or []:
        if not raw:
            continue
        line = raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else str(raw)
        m = re.match(r'\((?P<flags>[^)]*)\)\s+(?P<delim>"[^"]*"|NIL)\s+(?P<name>.+)$', line)
        if not m:
            continue
        flags = m.group("flags")
        if "\\Noselect" in flags:
            continue
        name = m.group("name").strip()
        if name.startswith('"') and name.endswith('"'):
            name = name[1:-1].replace('\\"', '"')
        out.append((name, flags))
    return out


def _quote(name: str) -> str:
    return '"' + name.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _uid_fetch(imap: imaplib.IMAP4_SSL, uids: list[bytes], what: str) -> list[tuple[int, bytes]]:
    out: list[tuple[int, bytes]] = []
    for i in range(0, len(uids), 100):
        chunk = b",".join(uids[i:i + 100]).decode()
        typ, data = imap.uid("FETCH", chunk, what)
        if typ != "OK":
            continue
        for item in data or []:
            if isinstance(item, tuple) and len(item) >= 2:
                m = re.search(rb"UID (\d+)", item[0])
                if m:
                    out.append((int(m.group(1)), item[1]))
    return out


def _uid_search(imap: imaplib.IMAP4_SSL, *criteria: str) -> list[bytes]:
    typ, data = imap.uid("SEARCH", *criteria)
    if typ != "OK" or not data or not data[0]:
        return []
    return data[0].split()


class _Ctx:
    def __init__(self, conn: sqlite3.Connection, marker: str):
        self.conn = conn
        self.marker = marker
        self.added_out = 0
        self.added_in = 0
        rows = conn.execute("SELECT message_id, thread_key FROM mail_messages").fetchall()
        self.msgid_thread = {r[0]: r[1] for r in rows}
        self.known_refs = {r[0] for r in conn.execute("SELECT DISTINCT thread_key FROM mail_messages").fetchall()}

    def thread_for(self, in_reply_to: str, refs: str) -> str:
        for mid in reversed(_msgids(refs) + _msgids(in_reply_to)):
            if mid in self.msgid_thread:
                return self.msgid_thread[mid]
        return ""

    def store(self, msg: Message, raw_mid: str, thread_key: str, direction: str, folder: str) -> bool:
        mid = raw_mid or f"<no-id-{folder}-{hash(msg.as_bytes()[:2000])}@local>"
        if mid in self.msgid_thread:
            return False
        name, addr = parseaddr(_dec(msg.get("From")))
        to_list = getaddresses([_dec(msg.get("To")), _dec(msg.get("Cc"))])
        to_addrs = ", ".join(f"{n} <{a}>" if n else a for n, a in to_list if a)
        self.conn.execute(
            """INSERT OR IGNORE INTO mail_messages
               (message_id, thread_key, direction, folder, in_reply_to, refs, subject, from_addr, from_name, to_addrs, date_iso, body)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                mid, thread_key, direction, folder,
                " ".join(_msgids(msg.get("In-Reply-To", ""))), " ".join(_msgids(msg.get("References", ""))),
                _dec(msg.get("Subject")), addr, name, to_addrs, _date_iso(msg), _body_text(msg),
            ),
        )
        self.msgid_thread[mid] = thread_key
        self.known_refs.add(thread_key)
        if direction == "out":
            self.added_out += 1
        else:
            self.added_in += 1
        return True


def _scan_sent(imap, ctx: _Ctx, folder: str, uids: list[bytes]) -> None:
    for _uid, raw in _uid_fetch(imap, uids, "(UID BODY.PEEK[])"):
        msg = email.message_from_bytes(raw)
        subject = _dec(msg.get("Subject"))
        body = _body_text(msg)
        ref = _find_ref(ctx.marker, subject, body)
        thread = ref or ctx.thread_for(msg.get("In-Reply-To", ""), msg.get("References", ""))
        if not thread:
            continue  # not a tracked offer
        ctx.store(msg, (msg.get("Message-ID") or "").strip(), thread, "out", folder)


def _scan_incoming(imap, ctx: _Ctx, folder: str, uids: list[bytes]) -> list[str]:
    hdrs = _uid_fetch(imap, uids, "(UID BODY.PEEK[HEADER.FIELDS (MESSAGE-ID IN-REPLY-TO REFERENCES SUBJECT)])")
    wanted: dict[int, str] = {}
    for uid, raw in hdrs:
        h = email.message_from_bytes(raw)
        thread = ctx.thread_for(h.get("In-Reply-To", ""), h.get("References", ""))
        if not thread:
            ref = _find_ref(ctx.marker, _dec(h.get("Subject")))
            if ref and ref in ctx.known_refs:
                thread = ref
        mid = (h.get("Message-ID") or "").strip()
        if thread and mid not in ctx.msgid_thread:
            wanted[uid] = thread
    new_threads = []
    if wanted:
        for uid, raw in _uid_fetch(imap, [str(u).encode() for u in wanted], "(UID BODY.PEEK[])"):
            msg = email.message_from_bytes(raw)
            if ctx.store(msg, (msg.get("Message-ID") or "").strip(), wanted[uid], "in", folder):
                new_threads.append(wanted[uid])
    return new_threads


def sync(get_db: Callable[[], sqlite3.Connection], on_new_reply: Callable[[sqlite3.Connection, int], None] | None = None) -> dict:
    """Run one sync. Returns {"ok", "added_out", "added_in", "error"}."""
    if not _sync_lock.acquire(blocking=False):
        return {"ok": False, "error": "Sünkroonimine juba käib"}
    try:
        with get_db() as conn:
            init_tables(conn)
            cfg = get_settings(conn)
            uid_state = _meta_get(conn, "mailbox_uids")
        if cfg.get("provider") == "zoho_api":
            if not zoho_accounts(cfg):
                return {"ok": False, "error": "Zoho Mail on ühendamata (Seaded → Firmameili ühendus)"}
            try:
                return _zoho_sync(get_db, cfg, uid_state, on_new_reply)
            except Exception as exc:
                err = f"Zoho sünkroonimise viga: {exc}"
                with get_db() as conn:
                    _meta_set(conn, "mailbox_status", {"last_sync": _now(), "last_error": err, "last_added": 0})
                    conn.commit()
                return {"ok": False, "error": err}
        if not cfg.get("user") or not cfg.get("password"):
            return {"ok": False, "error": "Meilikonto (kasutaja ja rakenduse parool) on seadistamata"}
        marker = str(cfg.get("marker") or "TT-VEEB-")
        since = (datetime.now() - timedelta(days=int(cfg.get("days") or 365))).strftime("%d-%b-%Y")
        result = {"ok": True, "added_out": 0, "added_in": 0, "error": ""}
        try:
            imap = imaplib.IMAP4_SSL(str(cfg["host"]), int(cfg["port"]), timeout=25)
            imap.login(str(cfg["user"]), str(cfg["password"]))
        except Exception as exc:
            err = f"IMAP sisselogimine ebaõnnestus: {exc}"
            with get_db() as conn:
                _meta_set(conn, "mailbox_status", {"last_sync": _now(), "last_error": err, "last_added": 0})
                conn.commit()
            return {"ok": False, "error": err}
        try:
            folders = _list_folders(imap)
            sent = [n for n, f in folders if "\\Sent" in f] or [n for n, _ in folders if n.lower() in ("sent", "sent items", "saadetud")]
            incoming = [n for n, f in folders if n not in sent and not SKIP_FOLDER_RE.search(n) and not re.search(r"\\(Drafts|Trash|Junk|Spam)", f)]
            with get_db() as conn:
                ctx = _Ctx(conn, marker)
                new_threads: list[str] = []
                # Sent first, so replies in the same run find their thread.
                for folder, is_sent in [(n, True) for n in sent] + [(n, False) for n in incoming]:
                    typ, _ = imap.select(_quote(folder), readonly=True)
                    if typ != "OK":
                        continue
                    validity = (imap.untagged_responses.get("UIDVALIDITY") or [b"0"])[0]
                    validity = validity.decode() if isinstance(validity, bytes) else str(validity)
                    st = uid_state.get(folder) or {}
                    last_uid = int(st.get("last_uid", 0)) if st.get("validity") == validity else 0
                    crit = ["SINCE", since] if last_uid == 0 else ["UID", f"{last_uid + 1}:*"]
                    if is_sent and marker.isascii():
                        try:
                            uids = _uid_search(imap, *crit, "OR", "SUBJECT", _quote(marker), "BODY", _quote(marker))
                        except imaplib.IMAP4.error:
                            uids = _uid_search(imap, *crit)
                    else:
                        uids = _uid_search(imap, *crit)
                    uids = [u for u in uids if int(u) > last_uid]
                    if uids:
                        if is_sent:
                            _scan_sent(imap, ctx, folder, uids)
                        else:
                            new_threads += _scan_incoming(imap, ctx, folder, uids)
                    all_new = _uid_search(imap, *(["UID", f"{last_uid + 1}:*"] if last_uid else ["SINCE", since]))
                    top = max([last_uid] + [int(u) for u in all_new]) if all_new else last_uid
                    uid_state[folder] = {"validity": validity, "last_uid": top}
                    conn.commit()
                if on_new_reply and ctx.added_in:
                    on_new_reply(conn, ctx.added_in)
                result["added_out"], result["added_in"] = ctx.added_out, ctx.added_in
                _meta_set(conn, "mailbox_uids", uid_state)
                _meta_set(conn, "mailbox_status", {"last_sync": _now(), "last_error": "", "last_added": ctx.added_out + ctx.added_in})
                conn.commit()
        except Exception as exc:
            result = {"ok": False, "error": f"Sünkroonimise viga: {exc}"}
            with get_db() as conn:
                _meta_set(conn, "mailbox_status", {"last_sync": _now(), "last_error": result["error"], "last_added": 0})
                conn.commit()
        finally:
            try:
                imap.logout()
            except Exception:
                pass
        return result
    finally:
        _sync_lock.release()


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def start_background(get_db: Callable[[], sqlite3.Connection], on_new_reply=None) -> None:
    def loop() -> None:
        time.sleep(20)
        while True:
            interval = 5
            try:
                with get_db() as conn:
                    cfg = get_settings(conn)
                interval = max(2, int(cfg.get("interval_min") or 5))
                if cfg.get("enabled") and (zoho_accounts(cfg) or (cfg.get("user") and cfg.get("password"))):
                    sync(get_db, on_new_reply)
            except Exception:
                pass
            time.sleep(interval * 60)

    threading.Thread(target=loop, name="offer-mail-sync", daemon=True).start()


# ---------------------------------------------------------------- read API

def list_threads(conn: sqlite3.Connection) -> dict:
    init_tables(conn)
    cfg = get_settings(conn)
    msgs = conn.execute(
        "SELECT id, message_id, thread_key, direction, folder, subject, from_addr, from_name, to_addrs, date_iso, body FROM mail_messages ORDER BY date_iso ASC, id ASC"
    ).fetchall()
    meta = {r[0]: {"status": r[1], "notes": r[2]} for r in conn.execute("SELECT thread_key, status, notes FROM mail_threads").fetchall()}
    threads: dict[str, dict] = {}
    for m in msgs:
        t = threads.setdefault(m["thread_key"], {"key": m["thread_key"], "messages": []})
        t["messages"].append(dict(m))
    out = []
    for key, t in threads.items():
        ms = t["messages"]
        first_out = next((m for m in ms if m["direction"] == "out"), ms[0])
        replies = [m for m in ms if m["direction"] == "in"]
        info = meta.get(key, {"status": "Automaatne", "notes": ""})
        out.append({
            "key": key,
            "subject": first_out["subject"],
            "to": first_out["to_addrs"] if first_out["direction"] == "out" else (first_out["from_name"] or first_out["from_addr"]),
            "sent_at": first_out["date_iso"],
            "last_at": ms[-1]["date_iso"],
            "reply_count": len(replies),
            "last_direction": ms[-1]["direction"],
            "status": info["status"],
            "notes": info["notes"],
            "messages": ms,
        })
    out.sort(key=lambda t: t["last_at"], reverse=True)
    year = datetime.now().year
    marker = str(cfg.get("marker") or "TT-VEEB-")
    nums = [int(m.group(1)) for k in threads for m in [re.match(re.escape(marker.upper()) + rf"{year}-(\d+)$", k)] if m]
    next_ref = f"{marker.upper()}{year}-{(max(nums) + 1 if nums else 1):03d}"
    try:
        from contacts import next_ref as contacts_next_ref
        next_ref = contacts_next_ref(conn, marker)
    except Exception:
        pass
    return {
        "threads": out,
        "next_ref": next_ref,
        "configured": bool((cfg.get("provider") == "zoho_api" and zoho_accounts(cfg)) or (cfg.get("provider") == "imap" and cfg.get("user") and cfg.get("password"))),
        "enabled": bool(cfg.get("enabled")),
        "marker": marker,
        "status": get_status(conn),
        "thread_statuses": list(THREAD_STATUSES),
    }


def update_thread(conn: sqlite3.Connection, key: str, status: str | None, notes: str | None) -> bool:
    init_tables(conn)
    if not conn.execute("SELECT 1 FROM mail_messages WHERE thread_key = ? LIMIT 1", (key,)).fetchone():
        return False
    cur = conn.execute("SELECT status, notes FROM mail_threads WHERE thread_key = ?", (key,)).fetchone()
    st = status if status in THREAD_STATUSES else (cur[0] if cur else "Automaatne")
    nt = notes if notes is not None else (cur[1] if cur else "")
    conn.execute(
        """INSERT INTO mail_threads (thread_key, status, notes, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(thread_key) DO UPDATE SET status=excluded.status, notes=excluded.notes, updated_at=CURRENT_TIMESTAMP""",
        (key, st, nt[:4000]),
    )
    conn.commit()
    return True


# ================================================================ Zoho Mail REST API (free plan has no IMAP)

import urllib.error
import urllib.parse
import urllib.request

ZOHO_HOSTS = {
    "eu": ("https://accounts.zoho.eu", "https://mail.zoho.eu"),
    "com": ("https://accounts.zoho.com", "https://mail.zoho.com"),
}
ZOHO_SCOPES = "ZohoMail.messages.READ,ZohoMail.accounts.READ,ZohoMail.folders.READ"
_token_cache: dict[str, tuple[str, float]] = {}
SKIP_FOLDER_TYPES = {"Sent", "Drafts", "Templates", "Spam", "Trash", "Outbox", "Snoozed"}


class ZohoError(Exception):
    pass


def _http(method: str, url: str, params: dict | None = None, token: str = "") -> dict:
    if params:
        url = url + ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, method=method, data=b"" if method == "POST" else None)
    req.add_header("Accept", "application/json")
    if token:
        req.add_header("Authorization", f"Zoho-oauthtoken {token}")
    try:
        with urllib.request.urlopen(req, timeout=25) as res:
            return json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300]
        raise ZohoError(f"Zoho {exc.code}: {body}") from None
    except urllib.error.URLError as exc:
        raise ZohoError(f"Zoho ühendus ebaõnnestus: {exc.reason}") from None


def _hosts(cfg: dict) -> tuple[str, str]:
    return ZOHO_HOSTS.get(str(cfg.get("region") or "eu"), ZOHO_HOSTS["eu"])


def zoho_accounts(cfg: dict) -> list[dict]:
    """Connected Zoho mailboxes. Migrates the old single-account fields."""
    accs = [a for a in (cfg.get("accounts") or []) if isinstance(a, dict)]
    if not accs and cfg.get("refresh_token") and cfg.get("account_id"):
        accs = [{k: cfg.get(k) for k in ("client_id", "client_secret", "refresh_token", "account_id", "user", "region")}]
    return accs


def connect_zoho(conn: sqlite3.Connection, client_id: str, client_secret: str, code: str, region: str = "eu") -> dict:
    """Exchange a Self Client grant code for a refresh token and add every mailbox it can read."""
    cfg = get_settings(conn)
    region = region if region in ZOHO_HOSTS else "eu"
    acc_host, mail_host = ZOHO_HOSTS[region]
    res = _http("POST", f"{acc_host}/oauth/v2/token", {
        "client_id": client_id, "client_secret": client_secret, "grant_type": "authorization_code", "code": code,
    })
    if not res.get("refresh_token"):
        err = res.get("error") or "refresh_token puudub"
        hint = " (kood aegub paari minutiga, loo uus)" if "invalid_code" in str(err) else ""
        raise ZohoError(f"Zoho ei andnud ligipääsu: {err}{hint}")
    found = _http("GET", f"{mail_host}/api/accounts", token=str(res["access_token"])).get("data") or []
    if not found:
        raise ZohoError("Zoho Mail kontot ei leitud")
    accs = zoho_accounts(cfg)
    added = []
    for acc in found:
        aid = str(acc.get("accountId"))
        entry = {
            "client_id": client_id, "client_secret": client_secret, "refresh_token": res["refresh_token"],
            "account_id": aid, "region": region,
            "user": str(acc.get("primaryEmailAddress") or acc.get("mailboxAddress") or acc.get("accountName") or aid),
        }
        accs = [a for a in accs if str(a.get("account_id")) != aid] + [entry]
        added.append(entry["user"])
    _token_cache[res["refresh_token"]] = (res["access_token"], time.time() + int(res.get("expires_in") or 3600) - 120)
    cfg.update({"provider": "zoho_api", "accounts": accs, "enabled": True})
    for k in ("client_id", "client_secret", "refresh_token", "account_id"):
        cfg[k] = ""
    _meta_set(conn, "mailbox_settings", cfg)
    conn.commit()
    return {"ok": True, "user": ", ".join(added)}


def disconnect_zoho(conn: sqlite3.Connection, account_id: str) -> None:
    cfg = get_settings(conn)
    cfg["accounts"] = [a for a in zoho_accounts(cfg) if str(a.get("account_id")) != str(account_id)]
    for k in ("client_id", "client_secret", "refresh_token", "account_id"):
        cfg[k] = ""
    _meta_set(conn, "mailbox_settings", cfg)
    conn.commit()


def _access_token(acc: dict) -> str:
    rt = str(acc.get("refresh_token") or "")
    cached = _token_cache.get(rt)
    if cached and time.time() < cached[1]:
        return cached[0]
    acc_host, _ = ZOHO_HOSTS.get(str(acc.get("region") or "eu"), ZOHO_HOSTS["eu"])
    res = _http("POST", f"{acc_host}/oauth/v2/token", {
        "client_id": acc.get("client_id"), "client_secret": acc.get("client_secret"),
        "grant_type": "refresh_token", "refresh_token": rt,
    })
    if not res.get("access_token"):
        raise ZohoError(f"{acc.get('user')}: Zoho tokeni uuendamine ebaõnnestus: {res.get('error') or res}")
    _token_cache[rt] = (str(res["access_token"]), time.time() + int(res.get("expires_in") or 3600) - 120)
    return str(res["access_token"])


class _ZohoBox:
    def __init__(self, acc: dict, marker: str):
        _, mail_host = ZOHO_HOSTS.get(str(acc.get("region") or "eu"), ZOHO_HOSTS["eu"])
        self.acc = acc
        self.user = str(acc.get("user") or "")
        self.token = _access_token(acc)
        self.base = f"{mail_host}/api/accounts/{acc['account_id']}"
        folders = self.get("/folders").get("data") or []
        self.sent = [f for f in folders if f.get("folderType") == "Sent"]
        self.incoming = [f for f in folders if f.get("folderType") not in SKIP_FOLDER_TYPES and not SKIP_FOLDER_RE.search(str(f.get("folderName") or ""))]
        self.body_hits: set[str] = set()
        if marker.isascii():
            try:
                for m in self.get("/messages/search", {"searchKey": f'entire:"{marker}"', "limit": 200}).get("data") or []:
                    self.body_hits.add(str(m.get("messageId")))
            except ZohoError:
                pass

    def get(self, path: str, params: dict | None = None) -> dict:
        return _http("GET", self.base + path, params, token=self.token)

    def list_new(self, folder: dict, since_ms: int) -> list[dict]:
        out, start = [], 1
        while True:
            page = self.get("/messages/view", {
                "folderId": folder["folderId"], "start": start, "limit": 200, "sortBy": "date", "includeto": "true",
            }).get("data") or []
            for m in page:
                if int(m.get("receivedTime") or m.get("receivedtime") or 0) <= since_ms:
                    return out
                out.append(m)
            if len(page) < 200 or start > 5000:
                return out
            start += 200

    def raw(self, mid: str) -> Message:
        data = self.get(f"/messages/{mid}/originalmessage").get("data") or {}
        time.sleep(0.4)  # stay well under Zoho's per-minute limits
        return email.message_from_string(str(data.get("content") or ""))


def _zoho_sync(get_db, cfg: dict, uid_state: dict, on_new_reply) -> dict:
    marker = str(cfg.get("marker") or "TT-VEEB-")
    cutoff_ms = int((time.time() - int(cfg.get("days") or 365) * 86400) * 1000)
    boxes, errors = [], []
    for acc in zoho_accounts(cfg):
        try:
            boxes.append(_ZohoBox(acc, marker))
        except ZohoError as exc:
            errors.append(f"{acc.get('user')}: {exc}")

    with get_db() as conn:
        ctx = _Ctx(conn, marker)
        seen_threads = {r[0] for r in conn.execute("SELECT zoho_thread FROM mail_zoho_threads").fetchall()}
        # Sent folders of every mailbox first, so replies in the same run find their thread.
        work = [(b, True, f) for b in boxes for f in b.sent] + [(b, False, f) for b in boxes for f in b.incoming]
        for box, is_sent, folder in work:
            key = f"zoho:{box.acc['account_id']}:{folder['folderId']}"
            try:
                since = int((uid_state.get(key) or {}).get("last_ms") or cutoff_ms)
                msgs = box.list_new(folder, since)
                newest = since
                for m in sorted(msgs, key=lambda x: int(x.get("receivedTime") or 0)):
                    newest = max(newest, int(m.get("receivedTime") or 0))
                    zid, subj = str(m.get("messageId")), str(m.get("subject") or "")
                    ztid = str(m.get("threadId") or "")
                    ref = _find_ref(marker, subj)
                    if is_sent:
                        if not (ref or zid in box.body_hits or (ztid and ztid in seen_threads)):
                            continue
                    elif not ((ref and ref in ctx.known_refs) or (ztid and ztid in seen_threads)):
                        continue
                    msg = box.raw(zid)
                    mid = (msg.get("Message-ID") or "").strip()
                    if mid and mid in ctx.msgid_thread:
                        continue
                    thread = _find_ref(marker, _dec(msg.get("Subject")), _body_text(msg)) if is_sent else ""
                    thread = thread or ctx.thread_for(msg.get("In-Reply-To", ""), msg.get("References", ""))
                    if not is_sent and not thread and ref in ctx.known_refs:
                        thread = ref
                    if not thread:
                        continue
                    if ctx.store(msg, mid, thread, "out" if is_sent else "in", box.user):
                        if ztid:
                            conn.execute("INSERT OR IGNORE INTO mail_zoho_threads (zoho_thread, thread_key) VALUES (?, ?)", (ztid, thread))
                            seen_threads.add(ztid)
                uid_state[key] = {"last_ms": newest}
            except ZohoError as exc:
                errors.append(f"{box.user}: {exc}")
            conn.commit()
        if on_new_reply and ctx.added_in:
            on_new_reply(conn, ctx.added_in)
        err = "; ".join(errors)[:600]
        _meta_set(conn, "mailbox_uids", uid_state)
        _meta_set(conn, "mailbox_status", {"last_sync": _now(), "last_error": err, "last_added": ctx.added_out + ctx.added_in})
        conn.commit()
        return {"ok": not (errors and not boxes), "added_out": ctx.added_out, "added_in": ctx.added_in, "error": err}
