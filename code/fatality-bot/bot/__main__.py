import logging
import os

import discord
from aiohttp import web
from discord.ext import commands

from .config import DISCORD_TOKEN, GUILD_ID, PAYMENTS_ENABLED, WEBHOOK_PORT

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("bot")

PAGE = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">
<title>{t}</title><body style="font-family:system-ui;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><h1>{t}</h1><p>{m}</p></div>"""


class Bot(commands.Bot):
    def __init__(self):
        intents = discord.Intents.default()
        intents.members = True
        super().__init__(command_prefix=commands.when_mentioned, intents=intents)
        self.web_runner: web.AppRunner | None = None

    async def setup_hook(self):
        for ext in ("bot.tickets", "bot.shop", "bot.setup_cog"):
            await self.load_extension(ext)
        guild = discord.Object(id=GUILD_ID)
        self.tree.copy_global_to(guild=guild)
        synced = await self.tree.sync(guild=guild)
        log.info("Sünkroniseeritud %d käsku", len(synced))
        await self.start_web()

    async def start_web(self):
        app = web.Application()
        shop = self.get_cog("ShopCog")
        app.router.add_get("/health", lambda r: web.Response(text="ok"))
        app.router.add_get("/paid", lambda r: web.Response(
            content_type="text/html",
            text=PAGE.format(t="✅ Makse õnnestus", m="Roll lisatakse sulle Discordis mõne sekundi jooksul. Võid selle akna sulgeda.")))
        app.router.add_get("/cancel", lambda r: web.Response(
            content_type="text/html", text=PAGE.format(t="Makse tühistati", m="Raha ei võetud. Võid selle akna sulgeda.")))
        if PAYMENTS_ENABLED:
            app.router.add_post("/stripe/webhook", shop.handle_webhook)
        else:
            log.warning("Stripe pole seadistatud: maksed on välja lülitatud")
        self.web_runner = web.AppRunner(app)
        await self.web_runner.setup()
        host = os.getenv("WEBHOOK_HOST", "0.0.0.0")
        await web.TCPSite(self.web_runner, host, WEBHOOK_PORT).start()
        log.info("Veebiserver kuulab %s:%d", host, WEBHOOK_PORT)

    async def on_ready(self):
        log.info("Sisse logitud kui %s (%s)", self.user, self.user.id)

    async def close(self):
        if self.web_runner:
            await self.web_runner.cleanup()
        await super().close()


def main():
    Bot().run(DISCORD_TOKEN, log_handler=None)


if __name__ == "__main__":
    main()
