const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const ui = require("../discord/staffEvents");
const team = require("../discord/staffTeam");
const { EPHEMERAL } = require("../discord/helpers");

// /hosting: tells the staff team you're hosting (pings every rank) so they can help
module.exports = {
	staff: true,
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("hosting")
		.setDescription("Tell the staff team you're hosting an event, so they can help")
		.addStringOption((o) =>
			o.setName("event").setDescription("One of your accepted events, or type a name").setRequired(true).setMaxLength(100).setAutocomplete(true)
		)
		.addStringOption((o) => o.setName("details").setDescription("Where, what you need help with").setMaxLength(1000)),

	async autocomplete(interaction, ctx) {
		const typed = String(interaction.options.getFocused() ?? "").toLowerCase();
		const choices = ctx.staffEvents
			.accepted(interaction.user.id)
			.filter((request) => request.title.toLowerCase().includes(typed))
			.slice(0, 25)
			.map((request) => ({ name: `#${request.id} ${request.title}`.slice(0, 100), value: `req:${request.id}` }));
		await interaction.respond(choices).catch(() => {});
	},

	async run(interaction, ctx) {
		if (team.rankOf(ctx, interaction.member) < 1) {
			await interaction.reply({ content: "Only the staff team can use this.", flags: EPHEMERAL });
			return;
		}
		const picked = interaction.options.getString("event").trim();
		const details = interaction.options.getString("details")?.trim();
		// one of their accepted events, or just a name
		let request = null;
		const match = /^req:(\d+)$/.exec(picked);
		if (match) {
			request = ctx.staffEvents.get(Number(match[1]));
			if (!request || request.discord_id !== interaction.user.id || !["accepted", "changes"].includes(request.status)) {
				request = null;
			}
		}
		const title = request?.title ?? picked.replace(/^req:\d+$/, "event");
		await interaction.deferReply({ flags: EPHEMERAL });

		// a new post finishes their old ones
		const where = await ctx.client.channels.fetch(config.Staff.Channels.Hosting).catch(() => null);
		if (!where) {
			await interaction.editReply("Can't reach the hosting channel.");
			return;
		}
		for (const old of ctx.staffEvents.openHosting(interaction.user.id)) {
			const ended = ctx.staffEvents.end(old.id);
			const message = ended?.message_id ? await where.messages.fetch(ended.message_id).catch(() => null) : null;
			const oldRequest = ended?.request_id ? ctx.staffEvents.get(ended.request_id) : null;
			await message?.edit(ui.hostingMessage(ended, ctx.staffEvents.helpers(ended.id), oldRequest)).catch(() => {});
		}

		const hosting = ctx.staffEvents.host(interaction.user.id, { title, details, requestId: request?.id });
		const sent = await where.send(ui.hostingMessage(hosting, [], request, { ping: true })).catch((error) => {
			console.warn(`[Events] Hosting post: ${error.message}`);
			return null;
		});
		if (!sent) {
			await interaction.editReply("Couldn't post in the hosting channel.");
			return;
		}
		ctx.staffEvents.setHostingMessage(hosting.id, sent.id);
		await interaction.editReply(`Posted in <#${config.Staff.Channels.Hosting}>. Press **Finished** on it when the event is over.`);
	},
};
