const { SlashCommandBuilder } = require("discord.js");
const ui = require("../discord/bridgeUi");
const { EPHEMERAL } = require("../discord/helpers");

// /me shows your character as it is right now (only to you)
module.exports = {
	data: new SlashCommandBuilder().setName("me").setDescription("Your character, right now"),

	async run(interaction, ctx) {
		const link = ctx.links.get(interaction.user.id);
		if (!link) {
			await interaction.reply({ content: "You haven't linked a Roblox account yet.", flags: EPHEMERAL });
			return;
		}
		const character = ctx.characters.get(link.roblox_id);
		if (!character) {
			await interaction.reply({ content: "The game hasn't seen your character yet. Join once and try again.", flags: EPHEMERAL });
			return;
		}
		await interaction.reply({
			...ui.meCard(character, {
				waiting: ctx.letters.waitingFor(link.roblox_id),
				requisition: ctx.requisitions.latestFor(link.roblox_id),
			}),
			flags: EPHEMERAL,
		});
	},
};
