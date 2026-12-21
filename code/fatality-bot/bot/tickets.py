import asyncio
import io
from datetime import datetime, timezone

import discord
from discord import app_commands
from discord.ext import commands

from . import db

TOPICS = [
    ("🛠️ Tugi", "support", "Tehniline abi või küsimus"),
    ("💳 Maksed", "billing", "Ost, makse või tellimus"),
    ("🚨 Raport", "report", "Kasutaja või probleemi raporteerimine"),
    ("❓ Muu", "other", "Kõik muu"),
]


def is_staff(member: discord.Member) -> bool:
    if member.guild_permissions.administrator or member.guild_permissions.manage_channels:
        return True
    role_id = db.get_int("support_role")
    return role_id is not None and any(r.id == role_id for r in member.roles)


async def build_transcript(channel: discord.TextChannel, ticket) -> discord.File:
    lines = [
        f"Ticket #{ticket['number']:04d} | kanal: {channel.name}",
        f"Avaja: {ticket['user_id']} | teema: {ticket['topic']}",
        f"Avatud: {datetime.fromtimestamp(ticket['created_at'], timezone.utc):%Y-%m-%d %H:%M UTC}",
        f"Suletud: {datetime.now(timezone.utc):%Y-%m-%d %H:%M UTC}",
        "-" * 60,
    ]
    async for msg in channel.history(limit=None, oldest_first=True):
        ts = msg.created_at.strftime("%Y-%m-%d %H:%M")
        content = msg.clean_content
        for embed in msg.embeds:
            content += f" [embed: {embed.title or ''} {embed.description or ''}]"
        for att in msg.attachments:
            content += f" [fail: {att.url}]"
        lines.append(f"[{ts}] {msg.author} ({msg.author.id}): {content}")
    data = "\n".join(lines).encode("utf-8")
    return discord.File(io.BytesIO(data), filename=f"ticket-{ticket['number']:04d}.txt")


class TopicSelect(discord.ui.Select):
    def __init__(self):
        super().__init__(
            placeholder="Vali ticketi teema…",
            custom_id="ticket:topic",
            options=[
                discord.SelectOption(label=label, value=value, description=desc)
                for label, value, desc in TOPICS
            ],
        )

    async def callback(self, interaction: discord.Interaction):
        cog: "TicketCog" = interaction.client.get_cog("TicketCog")
        await cog.open_ticket(interaction, self.values[0])


class PanelView(discord.ui.View):
    def __init__(self):
        super().__init__(timeout=None)
        self.add_item(TopicSelect())


class TicketControls(discord.ui.View):
    def __init__(self):
        super().__init__(timeout=None)

    @discord.ui.button(label="Võta üle", emoji="🙋", style=discord.ButtonStyle.secondary, custom_id="ticket:claim")
    async def claim(self, interaction: discord.Interaction, _button: discord.ui.Button):
        ticket = db.get_ticket(interaction.channel_id)
        if not ticket or not is_staff(interaction.user):
            return await interaction.response.send_message("Ainult tugi saab ticketi üle võtta.", ephemeral=True)
        if ticket["claimed_by"]:
            return await interaction.response.send_message(
                f"Ticketi on juba üle võtnud <@{ticket['claimed_by']}>.", ephemeral=True
            )
        db.claim_ticket(interaction.channel_id, interaction.user.id)
        await interaction.response.send_message(f"🙋 {interaction.user.mention} võttis ticketi üle.")

    @discord.ui.button(label="Sulge", emoji="🔒", style=discord.ButtonStyle.danger, custom_id="ticket:close")
    async def close(self, interaction: discord.Interaction, _button: discord.ui.Button):
        ticket = db.get_ticket(interaction.channel_id)
        if not ticket or ticket["closed_at"]:
            return await interaction.response.send_message("See pole avatud ticket.", ephemeral=True)
        if interaction.user.id != ticket["user_id"] and not is_staff(interaction.user):
            return await interaction.response.send_message("Sul pole õigust seda sulgeda.", ephemeral=True)
        await interaction.response.send_message(
            "Kas oled kindel, et soovid ticketi sulgeda?", view=ConfirmClose(), ephemeral=True
        )


class ConfirmClose(discord.ui.View):
    def __init__(self):
        super().__init__(timeout=60)

    @discord.ui.button(label="Jah, sulge", style=discord.ButtonStyle.danger)
    async def yes(self, interaction: discord.Interaction, _button: discord.ui.Button):
        cog: "TicketCog" = interaction.client.get_cog("TicketCog")
        await interaction.response.edit_message(content="Sulgen…", view=None)
        await cog.close_ticket(interaction.channel, interaction.user)

    @discord.ui.button(label="Tühista", style=discord.ButtonStyle.secondary)
    async def no(self, interaction: discord.Interaction, _button: discord.ui.Button):
        await interaction.response.edit_message(content="Tühistatud.", view=None)


class TicketCog(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot
        self._lock = asyncio.Lock()

    async def cog_load(self):
        self.bot.add_view(PanelView())
        self.bot.add_view(TicketControls())

    async def post_panel(self, channel: discord.TextChannel):
        embed = discord.Embed(
            title="🎫 Support",
            description=(
                "Vajad abi? Vali allolevast menüüst teema ja bot avab sulle privaatse ticketi, "
                "mida näed ainult sina ja meie tugi.\n\n"
                "Need help? Pick a topic below to open a private ticket."
            ),
            colour=discord.Colour.red(),
        )
        return await channel.send(embed=embed, view=PanelView())

    async def open_ticket(self, interaction: discord.Interaction, topic: str):
        guild = interaction.guild
        user = interaction.user
        async with self._lock:
            existing = db.open_ticket_for(user.id)
            if existing and guild.get_channel(existing["channel_id"]):
                return await interaction.response.send_message(
                    f"Sul on juba avatud ticket: <#{existing['channel_id']}>", ephemeral=True
                )
            if existing:  # kanal kustutati käsitsi
                db.close_ticket(existing["channel_id"])

            category = guild.get_channel(db.get_int("ticket_category") or 0)
            if category is None:
                return await interaction.response.send_message(
                    "Ticketid pole seadistatud. Admin peab käivitama /setup.", ephemeral=True
                )
            await interaction.response.defer(ephemeral=True, thinking=True)

            support = guild.get_role(db.get_int("support_role") or 0)
            overwrites = {
                guild.default_role: discord.PermissionOverwrite(view_channel=False),
                user: discord.PermissionOverwrite(
                    view_channel=True, send_messages=True, attach_files=True, read_message_history=True
                ),
                guild.me: discord.PermissionOverwrite(
                    view_channel=True, send_messages=True, manage_channels=True, read_message_history=True
                ),
            }
            if support:
                overwrites[support] = discord.PermissionOverwrite(
                    view_channel=True, send_messages=True, attach_files=True, read_message_history=True
                )
            number = db.next_ticket_number()
            channel = await guild.create_text_channel(
                f"{topic}-{number:04d}",
                category=category,
                overwrites=overwrites,
                topic=f"Ticket #{number:04d} | {user} ({user.id})",
            )
            db.add_ticket(channel.id, user.id, number, topic)

        label = next((l for l, v, _ in TOPICS if v == topic), topic)
        embed = discord.Embed(
            title=f"Ticket #{number:04d} | {label}",
            description="Kirjelda oma muret võimalikult täpselt. Tugi vastab peagi.",
            colour=discord.Colour.red(),
        )
        mention = f"{user.mention} {support.mention if support else ''}"
        await channel.send(
            content=mention, embed=embed, view=TicketControls(),
            allowed_mentions=discord.AllowedMentions(users=True, roles=True),
        )
        await interaction.followup.send(f"Ticket avatud: {channel.mention}", ephemeral=True)

    async def close_ticket(self, channel: discord.TextChannel, closer: discord.abc.User):
        ticket = db.get_ticket(channel.id)
        if not ticket or ticket["closed_at"]:
            return
        db.close_ticket(channel.id)
        await channel.send(f"🔒 Ticketi sulges {closer.mention}. Kanal kustutatakse 5 sekundi pärast.")

        log_channel = channel.guild.get_channel(db.get_int("ticket_log_channel") or 0)
        embed = discord.Embed(
            title=f"Ticket #{ticket['number']:04d} suletud",
            colour=discord.Colour.dark_grey(),
            timestamp=datetime.now(timezone.utc),
        )
        embed.add_field(name="Avaja", value=f"<@{ticket['user_id']}>")
        embed.add_field(name="Sulges", value=closer.mention)
        embed.add_field(name="Teema", value=ticket["topic"] or "-")
        if ticket["claimed_by"]:
            embed.add_field(name="Üle võtnud", value=f"<@{ticket['claimed_by']}>")

        if log_channel:
            await log_channel.send(embed=embed, file=await build_transcript(channel, ticket))
        opener = channel.guild.get_member(ticket["user_id"])
        if opener:
            try:
                await opener.send(
                    f"Sinu ticket #{ticket['number']:04d} serveris **{channel.guild.name}** suleti. Ärakiri:",
                    file=await build_transcript(channel, ticket),
                )
            except discord.Forbidden:
                pass
        await asyncio.sleep(5)
        await channel.delete(reason=f"Ticket suletud ({closer})")

    @app_commands.command(name="close", description="Sulge praegune ticket")
    @app_commands.guild_only()
    async def close_cmd(self, interaction: discord.Interaction):
        ticket = db.get_ticket(interaction.channel_id)
        if not ticket or ticket["closed_at"]:
            return await interaction.response.send_message("See pole avatud ticket.", ephemeral=True)
        if interaction.user.id != ticket["user_id"] and not is_staff(interaction.user):
            return await interaction.response.send_message("Sul pole õigust seda sulgeda.", ephemeral=True)
        await interaction.response.send_message("Sulgen…", ephemeral=True)
        await self.close_ticket(interaction.channel, interaction.user)

    @app_commands.command(name="add", description="Lisa kasutaja ticketisse")
    @app_commands.guild_only()
    async def add_cmd(self, interaction: discord.Interaction, member: discord.Member):
        if not db.get_ticket(interaction.channel_id) or not is_staff(interaction.user):
            return await interaction.response.send_message("Ainult tugi, ainult ticketis.", ephemeral=True)
        await interaction.channel.set_permissions(
            member, view_channel=True, send_messages=True, read_message_history=True
        )
        await interaction.response.send_message(f"➕ {member.mention} lisati ticketisse.")

    @app_commands.command(name="remove", description="Eemalda kasutaja ticketist")
    @app_commands.guild_only()
    async def remove_cmd(self, interaction: discord.Interaction, member: discord.Member):
        if not db.get_ticket(interaction.channel_id) or not is_staff(interaction.user):
            return await interaction.response.send_message("Ainult tugi, ainult ticketis.", ephemeral=True)
        await interaction.channel.set_permissions(member, overwrite=None)
        await interaction.response.send_message(f"➖ {member.mention} eemaldati ticketist.")

    @app_commands.command(name="ticketpanel", description="Postita ticketi paneel siia kanalisse")
    @app_commands.default_permissions(administrator=True)
    @app_commands.guild_only()
    async def panel_cmd(self, interaction: discord.Interaction):
        await self.post_panel(interaction.channel)
        await interaction.response.send_message("Paneel postitatud.", ephemeral=True)


async def setup(bot: commands.Bot):
    await bot.add_cog(TicketCog(bot))
