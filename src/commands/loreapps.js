const { SlashCommandBuilder } = require("discord.js");
const team = require("../discord/staffTeam");
const panels = require("../discord/applyPanels");
const handlers = require("../interactions/loreApps");
const { EPHEMERAL, log } = require("../discord/helpers");

// /loreapps open | close | message (the Head, Vice Heads and the lore team)
module.exports = {
	// checked below (the lore team counts too), in every server
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("loreapps")
		.setDescription("Lore team applications")
		.addSubcommand((sub) => sub.setName("open").setDescription("Let people apply for the lore team"))
		.addSubcommand((sub) => sub.setName("close").setDescription("Stop new lore team applications"))
		.addSubcommand((sub) => sub.setName("message").setDescription("DM everyone waiting for a lore team interview")),

	async run(interaction, ctx) {
		const sub = interaction.options.getSubcommand();
		if (sub === "message") {
			await handlers["lapp:message"](interaction, ctx);
			return;
		}
		if (team.rankOf(ctx, interaction.member) < 4 && !team.isLore(ctx, interaction.member)) {
			await interaction.reply({ content: "Only the Head, Vice Heads and the lore team can open or close lore applications.", flags: EPHEMERAL });
			return;
		}
		const open = sub === "open";
		ctx.loreApps.setOpen(open);
		await log(ctx.client, `📜 <@${interaction.user.id}> ${open ? "opened" : "closed"} lore team applications`);
		await interaction.deferReply({ flags: EPHEMERAL });
		await panels.refresh(ctx);
		await interaction.editReply({ content: `Lore team applications are **${open ? "open" : "closed"}**.` });
	},
};
