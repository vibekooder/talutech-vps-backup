import json
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


def _req(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise SystemExit(f"Puudub keskkonnamuutuja {name} (vaata .env.example)")
    return value


@dataclass
class Product:
    key: str
    name: str
    description: str
    price_id: str
    mode: str  # "payment" või "subscription"
    role: str
    emoji: str = ""


DISCORD_TOKEN = _req("DISCORD_TOKEN")
GUILD_ID = int(_req("GUILD_ID"))
STRIPE_SECRET_KEY = os.getenv("STRIPE_SECRET_KEY", "").strip()
STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET", "").strip()
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
WEBHOOK_PORT = int(os.getenv("WEBHOOK_PORT", "8080"))
DATA_DIR = Path(os.getenv("DATA_DIR", "data"))
PRODUCTS_FILE = Path(os.getenv("PRODUCTS_FILE", "products.json"))

DATA_DIR.mkdir(parents=True, exist_ok=True)


def load_products() -> list[Product]:
    if not PRODUCTS_FILE.exists():
        return []
    raw = json.loads(PRODUCTS_FILE.read_text(encoding="utf-8"))
    products = []
    for item in raw:
        mode = item.get("mode", "payment")
        if mode not in ("payment", "subscription"):
            raise SystemExit(f"Toode {item.get('key')}: mode peab olema payment või subscription")
        products.append(
            Product(
                key=item["key"],
                name=item["name"],
                description=item.get("description", ""),
                price_id=item["price_id"],
                mode=mode,
                role=item["role"],
                emoji=item.get("emoji", ""),
            )
        )
    return products


PAYMENTS_ENABLED = bool(STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET and PUBLIC_BASE_URL)
