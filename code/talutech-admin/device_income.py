"""Üle antud seadme hind rahaasjadesse (ja sealt ülevaate saldosse).

Kui seade saab staatuse "Üle antud", tekib selle hinnaga makstud tulu kirje.
Kui staatus muudetakse tagasi, kustub automaatne kirje. Käsitsi lisatud kirjeid
ei muudeta ega kustutata: sobiv kirje seotakse seadmega, et tulu ei läheks topelt.
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from zoneinfo import ZoneInfo

HANDED_OVER = "Üle antud"


def init_tables(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(transactions)").fetchall()}
    if "device_auto" not in cols:
        conn.execute("ALTER TABLE transactions ADD COLUMN device_auto INTEGER NOT NULL DEFAULT 0")
    if "device_id" not in cols:
        conn.execute("ALTER TABLE transactions ADD COLUMN device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL")
        # Ühekordne: enne seda muudatust üle antud seadmed
        for row in conn.execute("SELECT id FROM devices WHERE status = ?", (HANDED_OVER,)).fetchall():
            sync(conn, row["id"], None)


def price(dev) -> float:
    """Sama hind, mida näitab seadmete tabel: lõpphind, selle puudumisel eelhinnang."""
    return round(float(dev["final_price"] or dev["estimated_price"] or 0), 2)


def _eur(amount: float) -> str:
    return f"{amount:.2f}".replace(".", ",") + " €"


def _find_manual(conn: sqlite3.Connection, dev, amount: float):
    client = str(dev["client_name"]).strip().casefold()
    rows = conn.execute(
        """SELECT * FROM transactions
           WHERE type = 'Tulu' AND device_id IS NULL AND project_id IS NULL AND is_sample = 0
           ORDER BY id DESC"""
    ).fetchall()
    for r in rows:
        if dev["device_code"] in f"{r['description']} {r['invoice_no']}":
            return r
    for r in rows:
        if (client and str(r["client_or_vendor"]).strip().casefold() == client
                and round(float(r["amount"]), 2) == amount and r["date"] >= dev["received_at"]):
            return r
    return None


def sync(conn: sqlite3.Connection, device_id: int, old) -> str:
    """Kutsu pärast seadme muutmist, samas transaktsioonis. old = rida enne muutmist (uuel None)."""
    dev = conn.execute("SELECT * FROM devices WHERE id = ?", (device_id,)).fetchone()
    if not dev:
        return ""
    was = bool(old) and old["status"] == HANDED_OVER
    now = dev["status"] == HANDED_OVER
    amount = price(dev)
    old_amount = price(old) if old else 0.0
    linked = conn.execute(
        "SELECT * FROM transactions WHERE device_id = ? ORDER BY device_auto DESC, id", (device_id,)
    ).fetchone()

    if not now:
        if was and linked and linked["device_auto"]:
            conn.execute("DELETE FROM transactions WHERE id = ?", (linked["id"],))
            return f"Tulu {_eur(linked['amount'])} eemaldati saldost"
        return ""

    if was and amount == old_amount:
        return ""  # tavaline muudatus; käsitsi kustutatud kirjet ei taastata

    if linked:
        # Käsitsi muudetud summat ei kirjutata üle
        if was and linked["device_auto"] and round(float(linked["amount"]), 2) == old_amount:
            if amount <= 0:
                conn.execute("DELETE FROM transactions WHERE id = ?", (linked["id"],))
                return f"Tulu {_eur(old_amount)} eemaldati saldost"
            conn.execute("UPDATE transactions SET amount = ? WHERE id = ?", (amount, linked["id"]))
            return f"Tulu muudeti: {_eur(amount)}"
        return "" if was else "Tulu on rahaasjades juba kirjas"

    if amount <= 0:
        return "" if was else "Hind puudub, saldo ei muutunud"
    if was and old_amount > 0:
        return ""  # automaatne kirje on käsitsi kustutatud

    manual = _find_manual(conn, dev, amount)
    if manual:
        conn.execute("UPDATE transactions SET device_id = ? WHERE id = ?", (device_id, manual["id"]))
        return "Tulu on rahaasjades juba kirjas"

    conn.execute(
        """INSERT INTO transactions (date, type, category, description, client_or_vendor, amount,
                                     payment_status, payment_method, device_id, device_auto)
           VALUES (?, 'Tulu', 'Remont', ?, ?, ?, 'Makstud', 'Ülekanne', ?, 1)""",
        (
            datetime.now(ZoneInfo("Europe/Tallinn")).strftime("%Y-%m-%d"),
            f"{dev['service_type']}: {dev['brand_model']} ({dev['device_code']})",
            dev["client_name"], amount, device_id,
        ),
    )
    return f"Tulu {_eur(amount)} lisati saldosse"
