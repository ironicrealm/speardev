const { SlashCommandBuilder } = require("discord.js");
const callsignFlow = require("../discord/callsigns");
const { EPHEMERAL, log } = require("../discord/helpers");

// /callsigns pending | approveall (staff): for when the queue has piled up
module.exports = {
	staff: true,
	data: new SlashCommandBuilder()
		.setName("callsigns")
		.setDescription("Callsign requests waiting for staff")
		.addSubcommand((sub) => sub.setName("pending").setDescription("How many are waiting, and the first few"))
		.addSubcommand((sub) => sub.setName("approveall").setDescription("Approve every waiting callsign request")),

	async run(interaction, ctx) {
		const pending = ctx.callsigns.allPending();
		if (interaction.options.getSubcommand() === "pending") {
			const lines = pending.slice(0, 20).map((req) => `#${req.id} **${String(req.callsign).toUpperCase()}** for ${req.username}`);
			await interaction.reply({
				content: pending.length === 0 ? "No callsign requests waiting." : [`**${pending.length} waiting**`, ...lines, pending.length > 20 ? `...and ${pending.length - 20} more` : ""].join("\n"),
				flags: EPHEMERAL,
				allowedMentions: { parse: [] },
			});
			return;
		}
		if (pending.length === 0) {
			await interaction.reply({ content: "No callsign requests waiting.", flags: EPHEMERAL });
			return;
		}
		await interaction.deferReply({ flags: EPHEMERAL });
		let approved = 0;
		for (const req of pending) {
			// one at a time: card edits and DMs stay inside Discord's rate limits
			const done = await callsignFlow.approve(ctx, req.id, interaction.user.id, { quiet: true }).catch((error) => {
				console.warn(`[Callsigns] approving #${req.id} failed: ${error.message}`);
				return null;
			});
			if (done) {
				approved += 1;
			}
			if (approved % 10 === 0) {
				await interaction.editReply({ content: `Approving... ${approved} / ${pending.length}` }).catch(() => {});
			}
		}
		await log(ctx.client, `🎖️ <@${interaction.user.id}> approved all ${approved} waiting callsign requests`);
		await interaction.editReply({ content: `Approved **${approved}** callsign requests. Each player gets theirs next time they're in game.` });
	},
};
