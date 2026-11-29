const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const ui = require("../discord/bridgeUi");
const { EPHEMERAL } = require("../discord/helpers");

// /letter to:<character> writes a letter that turns up in their locker at their next deployment
module.exports = {
	data: new SlashCommandBuilder()
		.setName("letter")
		.setDescription("Write a letter to another character")
		.addStringOption((option) => option.setName("to").setDescription("Their character's name").setRequired(true).setAutocomplete(true)),

	async autocomplete(interaction, ctx) {
		const typed = interaction.options.getFocused();
		const mine = ctx.links.get(interaction.user.id)?.roblox_id;
		const choices = ctx.characters
			.search(typed)
			.filter((c) => c.roblox_id !== mine)
			.map((c) => ({ name: c.name.slice(0, 100), value: String(c.roblox_id) }));
		await interaction.respond(choices.slice(0, 25));
	},

	async run(interaction, ctx) {
		const link = ctx.links.get(interaction.user.id);
		const me = link && ctx.characters.get(link.roblox_id);
		if (!me?.alive) {
			await interaction.reply({ content: "You need a living character to write letters.", flags: EPHEMERAL });
			return;
		}
		const picked = interaction.options.getString("to");
		const target = (/^\d+$/.test(picked) && ctx.characters.get(Number(picked))) || ctx.characters.findByName(picked);
		if (!target?.alive || !target.name) {
			await interaction.reply({ content: "There's no living character by that name.", flags: EPHEMERAL });
			return;
		}
		if (target.roblox_id === link.roblox_id) {
			await interaction.reply({ content: "You can't write to yourself.", flags: EPHEMERAL });
			return;
		}
		if (ctx.letters.sentToday(link.roblox_id) >= config.Letters.PerDay) {
			await interaction.reply({ content: "That's enough letters for today. Try again tomorrow.", flags: EPHEMERAL });
			return;
		}
		await interaction.showModal(ui.letterModal(target.roblox_id, target.name));
	},
};
