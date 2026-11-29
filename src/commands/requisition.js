const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const ui = require("../discord/bridgeUi");
const { EPHEMERAL, log } = require("../discord/helpers");

// /requisition kind:<what> note:<why> asks staff for supplies, delivered as a crate in game
module.exports = {
	data: new SlashCommandBuilder()
		.setName("requisition")
		.setDescription("Request supplies for your squad")
		.addStringOption((option) =>
			option
				.setName("kind")
				.setDescription("What you need")
				.setRequired(true)
				.addChoices(...Object.entries(config.Requisitions).map(([value, name]) => ({ name, value })))
		)
		.addStringOption((option) => option.setName("note").setDescription("Why (optional)").setMaxLength(300)),

	async run(interaction, ctx) {
		const link = ctx.links.get(interaction.user.id);
		const me = link && ctx.characters.get(link.roblox_id);
		if (!me?.alive) {
			await interaction.reply({ content: "You need a living character to file a requisition.", flags: EPHEMERAL });
			return;
		}
		const open = ctx.requisitions.openFor(link.roblox_id, me.squadron);
		if (open) {
			const who = me.squadron ? "Your squadron already has" : "You already have";
			await interaction.reply({ content: `${who} a requisition open (#${open.id}). Wait until it's delivered or denied.`, flags: EPHEMERAL });
			return;
		}
		const kind = interaction.options.getString("kind");
		if (!config.Requisitions[kind]) {
			await interaction.reply({ content: "Unknown kind.", flags: EPHEMERAL });
			return;
		}
		await interaction.deferReply({ flags: EPHEMERAL });
		const req = ctx.requisitions.file({
			discordId: interaction.user.id,
			robloxId: link.roblox_id,
			name: me.name,
			squadron: me.squadron,
			kind,
			note: interaction.options.getString("note")?.trim() || null,
		});
		const requests = await ctx.client.channels.fetch(config.Channels.Requisitions);
		const message = await requests.send(ui.requisitionCard(req));
		ctx.requisitions.setMessage(req.id, message.id);
		await log(ctx.client, `📦 <@${interaction.user.id}> filed requisition #${req.id} (${config.Requisitions[kind]})`);
		await interaction.editReply({ content: `Requisition #${req.id} filed. You'll get a DM when it's decided.` });
	},
};
