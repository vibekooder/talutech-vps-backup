"""Kontaktide otsija: Järvamaa firmad äriregistri avaandmetest (vt rik_import.py) + müügistaatus."""

from __future__ import annotations

import os
import re
import sqlite3
from datetime import datetime
from pathlib import Path

RIK_DB = Path(os.environ.get("RIK_DB", "/var/lib/talutech-rik/companies.db"))
STATUSES = ("Uus", "Pakkumine saadetud", "Ei sobi", "Veebileht olemas")


def init_tables(conn: sqlite3.Connection) -> None:
    conn.execute(
        """CREATE TABLE IF NOT EXISTS contact_status (
            code INTEGER PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'Uus',
            notes TEXT NOT NULL DEFAULT '',
            offer_ref TEXT NOT NULL DEFAULT '',
            offer_email TEXT NOT NULL DEFAULT '',
            updated_by TEXT NOT NULL DEFAULT '',
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )"""
    )


def _rik() -> sqlite3.Connection | None:
    if not RIK_DB.exists():
        return None
    c = sqlite3.connect(f"file:{RIK_DB}?mode=ro", uri=True, timeout=10)
    c.row_factory = sqlite3.Row
    return c


def next_ref(conn: sqlite3.Connection, marker: str = "TT-VEEB-") -> str:
    year = datetime.now().year
    rx = re.compile(re.escape(marker.upper()) + rf"{year}-(\d+)$")
    nums = []
    for sql in ("SELECT DISTINCT thread_key FROM mail_messages", "SELECT offer_ref FROM contact_status WHERE offer_ref != ''"):
        try:
            for (k,) in conn.execute(sql).fetchall():
                m = rx.match(str(k or "").upper())
                if m:
                    nums.append(int(m.group(1)))
        except sqlite3.Error:
            pass
    return f"{marker.upper()}{year}-{(max(nums) + 1 if nums else 1):03d}"


def list_contacts(conn: sqlite3.Connection) -> dict:
    init_tables(conn)
    rik = _rik()
    if rik is None:
        return {"companies": [], "imported_at": "", "ready": False}
    with rik:
        rows = rik.execute(
            """SELECT code, name, form, address, municipality, settlement, registered, link, emails, phones, www,
                      found_site, maybe_site, emtak, activity, employees FROM companies ORDER BY name COLLATE NOCASE"""
        ).fetchall()
        imported = (rik.execute("SELECT value FROM meta WHERE key='imported_at'").fetchone() or [""])[0]
    st = {r["code"]: dict(r) for r in conn.execute("SELECT * FROM contact_status").fetchall()}
    threads = {}
    try:
        for r in conn.execute(
            """SELECT m.thread_key, SUM(m.direction='in') AS replies, COALESCE(t.status, 'Automaatne') AS status
               FROM mail_messages m LEFT JOIN mail_threads t ON t.thread_key = m.thread_key GROUP BY m.thread_key"""
        ).fetchall():
            threads[r[0]] = {"replies": r[1], "status": r[2]}
    except sqlite3.Error:
        pass
    out = []
    for r in rows:
        d = dict(r)
        s = st.get(d["code"]) or {}
        d["status"] = s.get("status") or ("Veebileht olemas" if (d["www"] or d["found_site"]) else "Uus")
        d["notes"] = s.get("notes", "")
        d["offer_ref"] = s.get("offer_ref", "")
        d["offer_email"] = s.get("offer_email", "")
        d["mail"] = threads.get(d["offer_ref"]) if d["offer_ref"] else None
        out.append(d)
    return {"companies": out, "imported_at": imported, "ready": True, "statuses": list(STATUSES), "next_ref": next_ref(conn)}


def set_status(conn: sqlite3.Connection, code: int, status: str | None, notes: str | None, user: str) -> bool:
    init_tables(conn)
    cur = conn.execute("SELECT status, notes FROM contact_status WHERE code = ?", (code,)).fetchone()
    st = status if status in STATUSES else (cur[0] if cur else "Uus")
    nt = notes if notes is not None else (cur[1] if cur else "")
    conn.execute(
        """INSERT INTO contact_status (code, status, notes, updated_by, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(code) DO UPDATE SET status=excluded.status, notes=excluded.notes, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP""",
        (code, st, nt[:2000], user),
    )
    conn.commit()
    return True


def reserve_offer(conn: sqlite3.Connection, code: int, email: str, user: str) -> str:
    """Give the company the next free offer reference (or keep the one it already has)."""
    init_tables(conn)
    cur = conn.execute("SELECT offer_ref FROM contact_status WHERE code = ?", (code,)).fetchone()
    if cur and cur[0]:
        ref = cur[0]
    else:
        ref = next_ref(conn)
    conn.execute(
        """INSERT INTO contact_status (code, status, offer_ref, offer_email, updated_by, updated_at)
           VALUES (?, 'Pakkumine saadetud', ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(code) DO UPDATE SET status='Pakkumine saadetud', offer_ref=excluded.offer_ref,
             offer_email=excluded.offer_email, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP""",
        (code, ref, email, user),
    )
    conn.commit()
    return ref


def release_offer(conn: sqlite3.Connection, code: int) -> None:
    """Undo a reservation that was never sent (only if no mail uses the reference)."""
    init_tables(conn)
    row = conn.execute("SELECT offer_ref FROM contact_status WHERE code = ?", (code,)).fetchone()
    if not row or not row[0]:
        return
    used = conn.execute("SELECT 1 FROM mail_messages WHERE thread_key = ? LIMIT 1", (row[0],)).fetchone()
    if not used:
        conn.execute("UPDATE contact_status SET status='Uus', offer_ref='', offer_email='' WHERE code = ?", (code,))
        conn.commit()
