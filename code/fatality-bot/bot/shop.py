import asyncio
import logging
from datetime import datetime, timezone

import discord
import stripe
from aiohttp import web
from discord import app_commands
from discord.ext import commands

from . import db
from .config import (
    GUILD_ID, PAYMENTS_ENABLED, PUBLIC_BASE_URL, STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET, load_products,
)

log = logging.getLogger("shop")


class ProductSelect(discord.ui.Select):
    def __init__(self, products):
        options = [
            discord.SelectOption(
                label=p.name[:100], value=p.key, description=(p.description or None) and p.description[:100],
                emoji=p.emoji or None,
            )
            for p in products[:25]
        ] or [discord.SelectOption(label="Tooteid pole", value="__none__")]
        super().__init__(placeholder="Vali toode…", custom_id="shop:product", options=options)

    async def callback(self, interaction: discord.Interaction):
        cog: "ShopCog" = interaction.client.get_cog("ShopCog")
        await cog.start_checkout(interaction, self.values[0])


class ShopView(discord.ui.View):
    def __init__(self, products):
        super().__init__(timeout=None)
        self.add_item(ProductSelect(products))


class ShopCog(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot
        self.products = {p.key: p for p in load_products()}
        self.stripe = stripe.StripeClient(STRIPE_SECRET_KEY) if STRIPE_SECRET_KEY else None

    async def cog_load(self):
        self.bot.add_view(ShopView(list(self.products.values())))

    # ---------- Discord pool ----------
    async def post_panel(self, channel: discord.TextChannel):
        if not PAYMENTS_ENABLED or not self.products:
            return None
        embed = discord.Embed(
            title="🛒 Shop",
            description="Vali toode menüüst. Bot saadab sulle turvalise Stripe'i makselingi ja "
            "annab rolli automaatselt kohe pärast makset.",
            colour=discord.Colour.gold(),
        )
        for p in self.products.values():
            kind = "kuutellimus" if p.mode == "subscription" else "ühekordne"
            embed.add_field(name=f"{p.emoji} {p.name}", value=f"{p.description}\n*{kind}*", inline=False)
        return await channel.send(embed=embed, view=ShopView(list(self.products.values())))

    async def start_checkout(self, interaction: discord.Interaction, key: str):
        product = self.products.get(key)
        if not PAYMENTS_ENABLED or product is None:
            return await interaction.response.send_message("Maksed pole praegu saadaval.", ephemeral=True)
        role = discord.utils.get(interaction.guild.roles, name=product.role)
        if role and role in interaction.user.roles:
            return await interaction.response.send_message(f"Sul on **{product.role}** juba olemas.", ephemeral=True)
        await interaction.response.defer(ephemeral=True, thinking=True)
        meta = {"discord_user_id": str(interaction.user.id), "product_key": product.key}
        params = {
            "mode": product.mode,
            "line_items": [{"price": product.price_id, "quantity": 1}],
            "success_url": f"{PUBLIC_BASE_URL}/paid",
            "cancel_url": f"{PUBLIC_BASE_URL}/cancel",
            "client_reference_id": str(interaction.user.id),
            "metadata": meta,
        }
        if product.mode == "subscription":
            params["subscription_data"] = {"metadata": meta}
        else:
            params["payment_intent_data"] = {"metadata": meta}
        try:
            session = await asyncio.to_thread(self.stripe.v1.checkout.sessions.create, params=params)
        except stripe.StripeError as e:
            log.exception("Stripe checkout ebaõnnestus")
            return await interaction.followup.send(f"Makselingi loomine ebaõnnestus: {e.user_message or 'viga'}", ephemeral=True)
        view = discord.ui.View()
        view.add_item(discord.ui.Button(label=f"Maksa: {product.name}", url=session.url, emoji="💳"))
        await interaction.followup.send(
            "Sinu isiklik makselink (kehtib 24h). Pärast makset saad rolli automaatselt.",
            view=view, ephemeral=True,
        )

    @app_commands.command(name="shoppanel", description="Postita poe paneel siia kanalisse")
    @app_commands.default_permissions(administrator=True)
    @app_commands.guild_only()
    async def shoppanel(self, interaction: discord.Interaction):
        msg = await self.post_panel(interaction.channel)
        await interaction.response.send_message(
            "Paneel postitatud." if msg else "Maksed pole seadistatud (.env / products.json).", ephemeral=True
        )

    @app_commands.command(name="payments", description="Näita kasutaja makseid")
    @app_commands.default_permissions(administrator=True)
    @app_commands.guild_only()
    async def payments_cmd(self, interaction: discord.Interaction, member: discord.Member):
        rows = db.payments_for(member.id)
        if not rows:
            return await interaction.response.send_message("Makseid pole.", ephemeral=True)
        text = "\n".join(
            f"<t:{r['created_at']}:d> {r['product_key']} {(r['amount'] or 0) / 100:.2f} {(r['currency'] or '').upper()}"
            for r in rows
        )
        await interaction.response.send_message(text, ephemeral=True)

    # ---------- rollid ----------
    async def _log(self, guild: discord.Guild, embed: discord.Embed):
        ch = guild.get_channel(db.get_int("payment_log_channel") or 0)
        if ch:
            await ch.send(embed=embed)

    async def grant(self, user_id: int, product_key: str, amount, currency, session_id, subscription_id):
        guild = self.bot.get_guild(GUILD_ID)
        product = self.products.get(product_key)
        if guild is None or product is None:
            raise RuntimeError(f"Guild või toode puudub ({product_key})")
        db.add_payment(session_id, user_id, product_key, amount, currency, subscription_id)
        member = guild.get_member(user_id) or await guild.fetch_member(user_id)
        role = discord.utils.get(guild.roles, name=product.role)
        if role is None:
            role = await guild.create_role(name=product.role, reason="Toote roll")
        await member.add_roles(role, reason=f"Stripe makse {session_id}")
        embed = discord.Embed(title="💰 Uus makse", colour=discord.Colour.green(), timestamp=datetime.now(timezone.utc))
        embed.add_field(name="Kasutaja", value=member.mention)
        embed.add_field(name="Toode", value=product.name)
        embed.add_field(name="Summa", value=f"{(amount or 0) / 100:.2f} {(currency or '').upper()}")
        embed.set_footer(text=session_id)
        await self._log(guild, embed)
        try:
            await member.send(f"✅ Aitäh ostu eest! Said serveris **{guild.name}** rolli **{product.role}**.")
        except discord.Forbidden:
            pass

    async def revoke(self, subscription_id: str):
        sub = db.get_subscription(subscription_id)
        if not sub or not sub["active"]:
            return
        db.deactivate_subscription(subscription_id)
        guild = self.bot.get_guild(GUILD_ID)
        product = self.products.get(sub["product_key"])
        if guild is None or product is None:
            return
        member = guild.get_member(sub["user_id"])
        role = discord.utils.get(guild.roles, name=product.role)
        if member and role:
            await member.remove_roles(role, reason=f"Tellimus lõppes {subscription_id}")
        embed = discord.Embed(title="⛔ Tellimus lõppes", colour=discord.Colour.red(), timestamp=datetime.now(timezone.utc))
        embed.add_field(name="Kasutaja", value=f"<@{sub['user_id']}>")
        embed.add_field(name="Toode", value=product.name)
        embed.set_footer(text=subscription_id)
        await self._log(guild, embed)

    # ---------- webhook ----------
    async def handle_webhook(self, request: web.Request) -> web.Response:
        payload = await request.read()
        sig = request.headers.get("Stripe-Signature", "")
        try:
            event = stripe.Webhook.construct_event(payload, sig, STRIPE_WEBHOOK_SECRET)
        except (ValueError, stripe.SignatureVerificationError):
            return web.Response(status=400, text="invalid signature")

        if not db.mark_event(event.id):
            return web.Response(text="duplicate")
        try:
            obj = event.data.object
            if event.type in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
                if obj.payment_status in ("paid", "no_payment_required"):
                    meta = obj.metadata or {}
                    await self.grant(
                        int(meta["discord_user_id"]), meta["product_key"], obj.amount_total,
                        obj.currency, obj.id, obj.subscription,
                    )
            elif event.type == "customer.subscription.deleted":
                await self.revoke(obj.id)
            elif event.type == "customer.subscription.updated":
                if obj.status in ("canceled", "unpaid", "incomplete_expired"):
                    await self.revoke(obj.id)
        except Exception:
            log.exception("Webhooki töötlemine ebaõnnestus (%s)", event.id)
            db.unmark_event(event.id)  # Stripe proovib uuesti
            return web.Response(status=500, text="error")
        return web.Response(text="ok")


async def setup(bot: commands.Bot):
    await bot.add_cog(ShopCog(bot))
