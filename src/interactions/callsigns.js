const ui = require("../discord/bridgeUi");
const { EPHEMERAL, isStaff, log } = require("../discord/helpers");
const callsignFlow = require("../discord/callsigns");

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

const tell = callsignFlow.tell;

async function approve(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	await interaction.deferUpdate();
	const req = await callsignFlow.approve(ctx, idOf(interaction), interaction.user.id, { updateCard: false });
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	await interaction.editReply(ui.callsignCard(req));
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
