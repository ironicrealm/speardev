const { SlashCommandBuilder } = require("discord.js");
const team = require("../discord/staffTeam");
const panels = require("../discord/applyPanels");
const { EPHEMERAL, log } = require("../discord/helpers");

// /staffapps open | close | panel (Vice Head and up)
module.exports = {
	staff: true,
	data: new SlashCommandBuilder()
		.setName("staffapps")
		.setDescription("Staff applications")
		.addSubcommand((sub) => sub.setName("open").setDescription("Let people apply for staff"))
		.addSubcommand((sub) => sub.setName("close").setDescription("Stop new staff applications"))
		.addSubcommand((sub) => sub.setName("panel").setDescription("Post the applications panel (staff and lore team) in this channel")),

	async run(interaction, ctx) {
		if (!(await team.need(ctx, interaction, 4, "manage staff applications"))) {
			return;
		}
		const sub = interaction.options.getSubcommand();
		if (sub === "panel") {
			await panels.post(ctx, interaction.channel);
			await interaction.reply({ content: "Panel posted.", flags: EPHEMERAL });
			return;
		}
		const open = sub === "open";
		ctx.staffApps.setOpen(open);
		await log(ctx.client, `👮 <@${interaction.user.id}> ${open ? "opened" : "closed"} staff applications`);
		await interaction.deferReply({ flags: EPHEMERAL });
		await panels.refresh(ctx);
		await interaction.editReply({ content: `Staff applications are **${open ? "open" : "closed"}**.` });
	},
};
