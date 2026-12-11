const { SlashCommandBuilder } = require("discord.js");
const waves = require("../discord/waves");
const { EPHEMERAL } = require("../discord/helpers");

// /unwave roblox [reason]: moves a Waved member to Inactive
module.exports = {
	staff: true,
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("unwave")
		.setDescription("Move a Waved member to Inactive")
		.addStringOption((o) => o.setName("roblox").setDescription("Their Roblox username").setRequired(true).setMaxLength(20))
		.addStringOption((o) => o.setName("reason").setDescription("Why (they see it)").setMaxLength(200)),

	async run(interaction, ctx) {
		await interaction.deferReply({ flags: EPHEMERAL });
		const player = await waves.findPlayer(ctx, interaction.options.getString("roblox"));
		if (!player) {
			await interaction.editReply("No Roblox account with that username.");
			return;
		}
		const result = await waves.unwave(ctx, interaction.user.id, player, interaction.options.getString("reason")?.trim());
		await interaction.editReply(result.ok ? `Unwaved. ${result.text}` : result.text);
	},
};
