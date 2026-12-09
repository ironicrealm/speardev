const team = require("../discord/staffTeam");
const ui = require("../discord/staffUi");
const { EPHEMERAL } = require("../discord/helpers");

// Head / Vice buttons: over the warning limit (Remove / Keep) and the trial review after a week.

function part(interaction, index) {
	return interaction.customId.split(":")[index];
}

async function flagDecision(interaction, ctx, status) {
	if (!(await team.need(ctx, interaction, 4, "decide this"))) {
		return;
	}
	const flag = ctx.staff.getFlag(Number(part(interaction, 2)));
	if (!flag || flag.status !== "open") {
		await interaction.reply({ content: "Already decided.", flags: EPHEMERAL });
		return;
	}
	if (flag.discord_id === interaction.user.id) {
		await interaction.reply({ content: "You can't decide your own.", flags: EPHEMERAL });
		return;
	}
	await interaction.deferUpdate();
	const decided = ctx.staff.decideFlag(flag.id, status, interaction.user.id);
	if (!decided) {
		await interaction.followUp({ content: "Already decided.", flags: EPHEMERAL });
		return;
	}
	if (status === "removed") {
		await team.removeMember(ctx, flag.discord_id, interaction.user.id, "Over the warning limit.");
	}
	await interaction.editReply(ui.flagPost(decided, ctx.staff.activeWarnings(flag.discord_id)));
}

async function trialDecision(interaction, ctx, what) {
	if (!(await team.need(ctx, interaction, 4, "decide trial reviews"))) {
		return;
	}
	const discordId = part(interaction, 2);
	const member = ctx.staff.active(discordId);
	if (!member || member.rank !== 1) {
		await interaction.update(ui.trialReview(member ?? { discord_id: discordId, joined_at: 0 }, emptyStats(), "No longer a Trial Mod.")).catch(() => {});
		return;
	}
	await interaction.deferUpdate();
	const stats = team.stats(ctx, member);
	let decided;
	if (what === "promote") {
		await team.setRank(ctx, discordId, 2, interaction.user.id);
		decided = `Promoted to Mod by <@${interaction.user.id}>`;
	} else if (what === "extend") {
		ctx.staff.extendTrial(discordId, 7);
		decided = `Trial extended a week by <@${interaction.user.id}>`;
	} else {
		await team.removeMember(ctx, discordId, interaction.user.id, "Didn't pass the trial.");
		decided = `Removed by <@${interaction.user.id}>`;
	}
	await interaction.editReply(ui.trialReview(member, stats, decided));
}

function emptyStats() {
	return { week: 0, total: 0, events: { hosted: 0, present: 0 }, voids: 0, warnings: [] };
}

module.exports = {
	"staffflag:remove": (interaction, ctx) => flagDecision(interaction, ctx, "removed"),
	"staffflag:keep": (interaction, ctx) => flagDecision(interaction, ctx, "kept"),
	"trial:promote": (interaction, ctx) => trialDecision(interaction, ctx, "promote"),
	"trial:extend": (interaction, ctx) => trialDecision(interaction, ctx, "extend"),
	"trial:remove": (interaction, ctx) => trialDecision(interaction, ctx, "remove"),
};
