import sqlite3
import time

from .config import DATA_DIR

_conn = sqlite3.connect(DATA_DIR / "bot.db", isolation_level=None, check_same_thread=False)
_conn.row_factory = sqlite3.Row
_conn.executescript(
    """
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS tickets (
        channel_id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        number INTEGER NOT NULL,
        topic TEXT,
        claimed_by INTEGER,
        created_at INTEGER NOT NULL,
        closed_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS payments (
        session_id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        product_key TEXT NOT NULL,
        amount INTEGER,
        currency TEXT,
        subscription_id TEXT,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
        subscription_id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        product_key TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS processed_events (event_id TEXT PRIMARY KEY);
    """
)


def get_setting(key: str) -> str | None:
    row = _conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else None


def get_int(key: str) -> int | None:
    v = get_setting(key)
    return int(v) if v else None


def set_setting(key: str, value) -> None:
    _conn.execute(
        "INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, str(value)),
    )


# --- tickets ---
def next_ticket_number() -> int:
    n = (get_int("ticket_counter") or 0) + 1
    set_setting("ticket_counter", n)
    return n


def open_ticket_for(user_id: int):
    return _conn.execute(
        "SELECT * FROM tickets WHERE user_id=? AND closed_at IS NULL", (user_id,)
    ).fetchone()


def add_ticket(channel_id: int, user_id: int, number: int, topic: str) -> None:
    _conn.execute(
        "INSERT INTO tickets(channel_id, user_id, number, topic, created_at) VALUES(?,?,?,?,?)",
        (channel_id, user_id, number, topic, int(time.time())),
    )


def get_ticket(channel_id: int):
    return _conn.execute("SELECT * FROM tickets WHERE channel_id=?", (channel_id,)).fetchone()


def claim_ticket(channel_id: int, staff_id: int) -> None:
    _conn.execute("UPDATE tickets SET claimed_by=? WHERE channel_id=?", (staff_id, channel_id))


def close_ticket(channel_id: int) -> None:
    _conn.execute("UPDATE tickets SET closed_at=? WHERE channel_id=?", (int(time.time()), channel_id))


# --- payments ---
def mark_event(event_id: str) -> bool:
    """Tagastab True, kui sündmust pole varem töödeldud."""
    try:
        _conn.execute("INSERT INTO processed_events(event_id) VALUES(?)", (event_id,))
        return True
    except sqlite3.IntegrityError:
        return False


def unmark_event(event_id: str) -> None:
    _conn.execute("DELETE FROM processed_events WHERE event_id=?", (event_id,))


def add_payment(session_id, user_id, product_key, amount, currency, subscription_id) -> None:
    _conn.execute(
        "INSERT OR IGNORE INTO payments VALUES(?,?,?,?,?,?,?)",
        (session_id, user_id, product_key, amount, currency, subscription_id, int(time.time())),
    )
    if subscription_id:
        _conn.execute(
            "INSERT INTO subscriptions(subscription_id, user_id, product_key, active) VALUES(?,?,?,1) "
            "ON CONFLICT(subscription_id) DO UPDATE SET active=1",
            (subscription_id, user_id, product_key),
        )


def get_subscription(subscription_id: str):
    return _conn.execute(
        "SELECT * FROM subscriptions WHERE subscription_id=?", (subscription_id,)
    ).fetchone()


def deactivate_subscription(subscription_id: str) -> None:
    _conn.execute("UPDATE subscriptions SET active=0 WHERE subscription_id=?", (subscription_id,))


def payments_for(user_id: int):
    return _conn.execute(
        "SELECT * FROM payments WHERE user_id=? ORDER BY created_at DESC LIMIT 10", (user_id,)
    ).fetchall()
