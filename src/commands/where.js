const { SlashCommandBuilder, AttachmentBuilder } = require("discord.js");
const { EPHEMERAL } = require("../discord/helpers");

// /where: the front line map of a live server with a dot for every player in it (staff never shown)
module.exports = {
	staff: true,
	data: new SlashCommandBuilder()
		.setName("where")
		.setDescription("Where everyone is in a live server")
		.addStringOption((o) => o.setName("server").setDescription("Which live server").setRequired(true).setAutocomplete(true)),

	async autocomplete(interaction, ctx) {
		const typed = interaction.options.getFocused().toLowerCase();
		const servers = [...ctx.frontline.servers.values()]
			.map((s) => ({ name: `${s.map} (${s.players ?? 0} players) ${s.jobId.slice(0, 8)}`.slice(0, 100), value: s.jobId }))
			.filter((choice) => choice.name.toLowerCase().includes(typed))
			.slice(0, 25);
		await interaction.respond(servers);
	},

	async run(interaction, ctx) {
		const jobId = interaction.options.getString("server");
		if (!ctx.frontline.servers.has(jobId)) {
			await interaction.reply({ content: "That server isn't live any more.", flags: EPHEMERAL });
			return;
		}
		const png = ctx.frontline.whereImage(jobId);
		if (!png) {
			await interaction.reply({ content: "There's no map of that place yet. Send one from the MAP tab in game first.", flags: EPHEMERAL });
			return;
		}
		await interaction.reply({ files: [new AttachmentBuilder(png, { name: "where.png" })], flags: EPHEMERAL });
	},
};
