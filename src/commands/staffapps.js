const { SlashCommandBuilder } = require("discord.js");
const team = require("../discord/staffTeam");
const ui = require("../discord/staffUi");
const { EPHEMERAL, log } = require("../discord/helpers");

// the panels posted, so opening and closing updates their button
function panels(ctx) {
	const saved = ctx.db.prepare("SELECT value FROM settings WHERE key = 'staff_apps_panels'").get()?.value;
	return saved ? JSON.parse(saved) : [];
}

function savePanels(ctx, list) {
	ctx.db
		.prepare("INSERT INTO settings (key, value) VALUES ('staff_apps_panels', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
		.run(JSON.stringify(list.slice(-10)));
}

// /staffapps open | close | panel (Vice Head and up)
module.exports = {
	staff: true,
	data: new SlashCommandBuilder()
		.setName("staffapps")
		.setDescription("Staff applications")
		.addSubcommand((sub) => sub.setName("open").setDescription("Let people apply for staff"))
		.addSubcommand((sub) => sub.setName("close").setDescription("Stop new staff applications"))
		.addSubcommand((sub) => sub.setName("panel").setDescription("Post the Apply for Staff button in this channel")),

	async run(interaction, ctx) {
		if (!(await team.need(ctx, interaction, 4, "manage staff applications"))) {
			return;
		}
		const sub = interaction.options.getSubcommand();
		if (sub === "panel") {
			const message = await interaction.channel.send(ui.applyPanel(ctx.staffApps.isOpen()));
			savePanels(ctx, [...panels(ctx), { channel: message.channelId ?? interaction.channel.id, message: message.id }]);
			await interaction.reply({ content: "Panel posted.", flags: EPHEMERAL });
			return;
		}
		const open = sub === "open";
		ctx.staffApps.setOpen(open);
		await log(ctx.client, `👮 <@${interaction.user.id}> ${open ? "opened" : "closed"} staff applications`);
		await interaction.deferReply({ flags: EPHEMERAL });
		const still = [];
		for (const entry of panels(ctx)) {
			const channel = await ctx.client.channels.fetch(entry.channel).catch(() => null);
			const message = channel ? await channel.messages.fetch(entry.message).catch(() => null) : null;
			if (message) {
				await message.edit(ui.applyPanel(open)).catch(() => {});
				still.push(entry);
			}
		}
		savePanels(ctx, still);
		await interaction.editReply({ content: `Staff applications are **${open ? "open" : "closed"}**.` });
	},
};
