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
	await interaction.showModal(ui.approveModal(req.id, req.wanted));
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

// a player's form: what they want and why
async function submit(interaction, ctx) {
	const kind = interaction.customId.split(":")[2];
	const link = ctx.links.get(interaction.user.id);
	const me = link && ctx.characters.get(link.roblox_id);
	if (!me?.alive || !config.Requisitions[kind]) {
		await interaction.reply({ content: "You need a living character to file a requisition.", flags: EPHEMERAL });
		return;
	}
	const open = ctx.requisitions.openFor(link.roblox_id, me.squadron);
	if (open) {
		await interaction.reply({ content: `There's already a requisition open (#${open.id}).`, flags: EPHEMERAL });
		return;
	}
	await interaction.deferReply({ flags: EPHEMERAL });
	const req = ctx.requisitions.file({
		discordId: interaction.user.id,
		robloxId: link.roblox_id,
		name: me.name,
		squadron: me.squadron,
		kind,
		wanted: interaction.fields.getTextInputValue("wanted")?.trim() || null,
		note: interaction.fields.getTextInputValue("note")?.trim() || null,
	});
	const requests = await ctx.client.channels.fetch(config.Channels.Requisitions);
	const message = await requests.send(ui.requisitionCard(req));
	ctx.requisitions.setMessage(req.id, message.id);
	await log(ctx.client, `📦 <@${interaction.user.id}> filed requisition #${req.id} (${config.Requisitions[kind]})`);
	await interaction.editReply({ content: `Requisition #${req.id} filed. You'll get a DM when it's decided.` });
}

module.exports = {
	"req:submit": submit,
	"req:approve": approve,
	"req:approveitems": approveItems,
	"req:deny": deny,
	"req:denyreason": denyReason,
};
