const config = require("../config");
const ui = require("../discord/bridgeUi");
const { EPHEMERAL, isStaff, dm, log } = require("../discord/helpers");

// Staff Approve / Deny on requisitions

function idOf(interaction) {
	return Number(interaction.customId.split(":")[2]);
}

async function notStaff(interaction) {
	if (isStaff(interaction.member)) {
		return false;
	}
	await interaction.reply({ content: "Only staff can decide requisitions.", flags: EPHEMERAL });
	return true;
}

async function approve(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	const req = ctx.requisitions.get(idOf(interaction));
	if (!req || req.status !== "pending") {
		await interaction.reply({ content: "Someone already decided this one.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.approveModal(req.id));
}

async function approveItems(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	await interaction.deferUpdate();
	const items = interaction.fields.getTextInputValue("items")?.trim() || null;
	const req = ctx.requisitions.decide(idOf(interaction), "approved", interaction.user.id, null, items);
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	await interaction.editReply(ui.requisitionCard(req));
	await dm(ctx.client, req.discord_id, `📦 Requisition #${req.id} (${config.Requisitions[req.kind]}) was approved. The crate drops as soon as you or your squad are in game.`);
	await log(ctx.client, `📦 <@${interaction.user.id}> approved requisition #${req.id}`);
}

async function deny(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	const req = ctx.requisitions.get(idOf(interaction));
	if (!req || req.status !== "pending") {
		await interaction.reply({ content: "Someone already decided this one.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.denyModal(req.id));
}

async function denyReason(interaction, ctx) {
	if (await notStaff(interaction)) {
		return;
	}
	await interaction.deferUpdate();
	const reason = interaction.fields.getTextInputValue("reason")?.trim() || null;
	const req = ctx.requisitions.decide(idOf(interaction), "denied", interaction.user.id, reason);
	if (!req) {
		await interaction.followUp({ content: "Someone already decided this one.", flags: EPHEMERAL }).catch(() => {});
		return;
	}
	await interaction.editReply(ui.requisitionCard(req));
	await dm(
		ctx.client,
		req.discord_id,
		[`Requisition #${req.id} (${config.Requisitions[req.kind]}) was denied.`, reason ? `Reason: ${reason}` : null].filter(Boolean).join("\n")
	);
	await log(ctx.client, `📦 <@${interaction.user.id}> denied requisition #${req.id}`);
}

module.exports = {
	"req:approve": approve,
	"req:approveitems": approveItems,
	"req:deny": deny,
	"req:denyreason": denyReason,
};
