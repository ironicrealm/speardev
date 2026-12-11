const { SlashCommandBuilder } = require("discord.js");
const waves = require("../discord/waves");
const { EPHEMERAL } = require("../discord/helpers");

// /wave roblox: waves someone straight away (no application)
module.exports = {
	staff: true,
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("wave")
		.setDescription("Wave someone in straight away (their group join request is accepted)")
		.addStringOption((o) => o.setName("roblox").setDescription("Their Roblox username").setRequired(true).setMaxLength(20)),

	async run(interaction, ctx) {
		await interaction.deferReply({ flags: EPHEMERAL });
		const player = await waves.findPlayer(ctx, interaction.options.getString("roblox"));
		if (!player) {
			await interaction.editReply("No Roblox account with that username.");
			return;
		}
		const state = await waves.wave(ctx, interaction.user.id, player);
		await interaction.editReply(
			state === "joined"
				? `**${player.robloxName}** is waved and in the group.`
				: `**${player.robloxName}** is waved. They're let into the group as soon as they send a join request: ${require("../config").Group.Link}`
		);
	},
};
