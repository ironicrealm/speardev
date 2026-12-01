const ui = require("../discord/bridgeUi");
const { EPHEMERAL, isStaff, dm, log } = require("../discord/helpers");

// Staff Approve / Deny on callsign requests. The game hears about it through an action.

function idOf(interaction) {
	return Number(interaction.customId.split(":")[2]);
}

async function notStaff(interaction) {
	if (isStaff(interaction.member)) {
		return false;
	}
	await interaction.reply({ content: "Only staff can decide callsigns.", flags: EPHEMERAL });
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
	const req = ctx.callsigns.decide(idOf(interaction), "approved", interaction.user.id);
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	ctx.actions.queue({ robloxId: req.roblox_id, kind: "callsign", data: { callsign: req.callsign } });
	await interaction.editReply(ui.callsignCard(req));
	await tell(ctx, req, `🎖️ Your callsign **${String(req.callsign).toUpperCase()}** was approved. It's yours next time you're in game.`);
	await log(ctx.client, `🎖️ <@${interaction.user.id}> approved callsign ${String(req.callsign).toUpperCase()} for ${req.username}`);
}

async function deny(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	const req = ctx.callsigns.get(idOf(interaction));
	if (!req || req.status !== "pending") {
		await interaction.reply({ content: "Someone already decided this one.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.callsignDenyModal(req.id));
}

async function denyReason(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	await interaction.deferUpdate();
	const reason = interaction.fields.getTextInputValue("reason")?.trim() || null;
	const req = ctx.callsigns.decide(idOf(interaction), "denied", interaction.user.id, reason);
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	ctx.actions.queue({ robloxId: req.roblox_id, kind: "callsign-deny", data: { callsign: req.callsign, reason } });
	await interaction.editReply(ui.callsignCard(req));
	await tell(ctx, req, [`Your callsign request (${String(req.callsign).toUpperCase()}) was denied.`, reason ? `Reason: ${reason}` : null].filter(Boolean).join("\n"));
	await log(ctx.client, `🎖️ <@${interaction.user.id}> denied callsign ${String(req.callsign).toUpperCase()} for ${req.username}`);
}

module.exports = {
	"callsign:approve": approve,
	"callsign:deny": deny,
	"callsign:denyreason": denyReason,
};
