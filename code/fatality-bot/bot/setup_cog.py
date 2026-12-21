import discord
from discord import app_commands
from discord.ext import commands

from . import db
from .config import load_products

# Kanalite struktuur, mille /setup loob (kui neid juba pole).
# "public": kõik näevad; "readonly": kõik näevad, aga ei saa kirjutada; "staff": ainult Support.
LAYOUT = [
    ("📌 INFO", [
        ("👋・welcome", "readonly", None),
        ("📜・rules", "readonly", None),
        ("📢・announcements", "readonly", None),
    ]),
    ("💬 COMMUNITY", [
        ("💬・general", "public", None),
        ("📷・media", "public", None),
    ]),
    ("🛒 SHOP", [
        ("🛒・shop", "readonly", "shop_channel"),
    ]),
    ("🎫 SUPPORT", [
        ("🎫・create-ticket", "readonly", "panel_channel"),
    ]),
    ("🔒 STAFF", [
        ("🔒・staff-chat", "staff", None),
        ("📁・ticket-logs", "staff", "ticket_log_channel"),
        ("💰・payment-logs", "staff", "payment_log_channel"),
    ]),
]
TICKET_CATEGORY = "📨 TICKETS"


async def ensure_role(guild: discord.Guild, name: str, **kwargs) -> discord.Role:
    role = discord.utils.get(guild.roles, name=name)
    if role is None:
        role = await guild.create_role(name=name, reason="fatality bot /setup", **kwargs)
    return role


class SetupCog(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot

    @app_commands.command(name="setup", description="Loo serveri kanalid, rollid, ticketi- ja poepaneel")
    @app_commands.default_permissions(administrator=True)
    @app_commands.guild_only()
    async def setup(self, interaction: discord.Interaction):
        await interaction.response.defer(ephemeral=True, thinking=True)
        guild = interaction.guild
        me = guild.me
        everyone = guild.default_role

        support = await ensure_role(
            guild, "Support", colour=discord.Colour.blue(), hoist=True, mentionable=True
        )
        await ensure_role(guild, "Member", colour=discord.Colour.light_grey())
        for product in load_products():
            await ensure_role(guild, product.role, colour=discord.Colour.gold(), hoist=True)
        db.set_setting("support_role", support.id)

        bot_ow = discord.PermissionOverwrite(
            view_channel=True, send_messages=True, manage_channels=True,
            manage_permissions=True, read_message_history=True, embed_links=True, attach_files=True,
        )
        overwrites_by_kind = {
            "public": {},
            "readonly": {
                everyone: discord.PermissionOverwrite(send_messages=False, add_reactions=True),
                me: bot_ow,
            },
            "staff": {
                everyone: discord.PermissionOverwrite(view_channel=False),
                support: discord.PermissionOverwrite(view_channel=True, send_messages=True),
                me: bot_ow,
            },
        }

        created = []
        for cat_name, channels in LAYOUT:
            category = discord.utils.get(guild.categories, name=cat_name)
            if category is None:
                category = await guild.create_category(cat_name)
                created.append(cat_name)
            for ch_name, kind, setting_key in channels:
                channel = discord.utils.get(category.text_channels, name=ch_name)
                if channel is None:
                    channel = await guild.create_text_channel(
                        ch_name, category=category, overwrites=overwrites_by_kind[kind]
                    )
                    created.append(ch_name)
                if setting_key:
                    db.set_setting(setting_key, channel.id)

        ticket_cat = discord.utils.get(guild.categories, name=TICKET_CATEGORY)
        if ticket_cat is None:
            ticket_cat = await guild.create_category(
                TICKET_CATEGORY,
                overwrites={
                    everyone: discord.PermissionOverwrite(view_channel=False),
                    support: discord.PermissionOverwrite(view_channel=True, send_messages=True),
                    me: bot_ow,
                },
            )
            created.append(TICKET_CATEGORY)
        db.set_setting("ticket_category", ticket_cat.id)

        # Paneelid
        tickets = self.bot.get_cog("TicketCog")
        shop = self.bot.get_cog("ShopCog")
        await tickets.post_panel(guild.get_channel(db.get_int("panel_channel")))
        shop_msg = await shop.post_panel(guild.get_channel(db.get_int("shop_channel")))

        lines = ["✅ Seadistus valmis."]
        lines.append("Loodud: " + (", ".join(created) if created else "kõik oli juba olemas"))
        if shop_msg is None:
            lines.append("⚠️ Poe paneeli ei postitatud: makseid pole seadistatud (vaata .env ja products.json).")
        lines.append(
            "Tõsta boti roll rolliloendis kõigist toote-rollidest kõrgemale, muidu ei saa bot neid anda."
        )
        await interaction.followup.send("\n".join(lines), ephemeral=True)


async def setup(bot: commands.Bot):
    await bot.add_cog(SetupCog(bot))
