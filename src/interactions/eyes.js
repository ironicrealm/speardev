const ui = require("../discord/bridgeUi");
const { EPHEMERAL, isStaff, dm, log } = require("../discord/helpers");

// Staff Approve / Deny on custom eye requests. The game hears about it through an action.

function idOf(interaction) {
	return Number(interaction.customId.split(":")[2]);
}

async function notStaff(interaction) {
	if (isStaff(interaction.member)) {
		return false;
	}
	await interaction.reply({ content: "Only staff can decide custom eyes.", flags: EPHEMERAL });
	return true;
}

async function tell(ctx, req, text) {
	const link = ctx.links.getByRoblox(req.roblox_id);
	if (link) {
		await dm(ctx.client, link.discord_id, text);
	}
}

async function approve(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	await interaction.deferUpdate();
	const req = ctx.eyes.decide(idOf(interaction), "approved", interaction.user.id);
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	ctx.actions.queue({ robloxId: req.roblox_id, kind: "eyes", data: { image: req.image } });
	await interaction.editReply(await ui.eyesCard(req));
	await tell(ctx, req, "👁️ Your custom eyes were approved. They're yours next time you're in game.");
	await log(ctx.client, `👁️ <@${interaction.user.id}> approved custom eyes for ${req.username}`);
}

async function deny(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	const req = ctx.eyes.get(idOf(interaction));
	if (!req || req.status !== "pending") {
		await interaction.reply({ content: "Someone already decided this one.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.eyesDenyModal(req.id));
}

async function denyReason(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	await interaction.deferUpdate();
	const reason = interaction.fields.getTextInputValue("reason")?.trim() || null;
	const req = ctx.eyes.decide(idOf(interaction), "denied", interaction.user.id, reason);
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	ctx.actions.queue({ robloxId: req.roblox_id, kind: "eyes-deny", data: { reason } });
	await interaction.editReply(await ui.eyesCard(req));
	await tell(ctx, req, ["Your custom eyes were denied.", reason ? `Reason: ${reason}` : null].filter(Boolean).join("\n"));
	await log(ctx.client, `👁️ <@${interaction.user.id}> denied custom eyes for ${req.username}`);
}

module.exports = {
	"eyes:approve": approve,
	"eyes:deny": deny,
	"eyes:denyreason": denyReason,
};
