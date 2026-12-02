const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const ui = require("../discord/bridgeUi");
const { EPHEMERAL } = require("../discord/helpers");

// /requisition kind:<what> opens a form: what you want (typed out) and why. Staff approve it and
// it's delivered as a crate in game.
module.exports = {
	data: new SlashCommandBuilder()
		.setName("requisition")
		.setDescription("Request supplies for your squad")
		.addStringOption((option) =>
			option
				.setName("kind")
				.setDescription("What sort of supplies")
				.setRequired(true)
				.addChoices(...Object.entries(config.Requisitions).map(([value, name]) => ({ name, value })))
		),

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
		await interaction.showModal(ui.requisitionModal(kind));
	},
};
