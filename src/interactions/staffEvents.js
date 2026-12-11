const config = require("../config");
const ui = require("../discord/staffEvents");
const team = require("../discord/staffTeam");
const { EPHEMERAL, dm } = require("../discord/helpers");

// Event requests (sevent:*) and help with hosting (shost:*).

const S = config.Staff;

function part(interaction, index) {
	return interaction.customId.split(":")[index];
}

async function channel(ctx, id) {
	return ctx.client.channels.fetch(id).catch(() => null);
}

async function say(interaction, content) {
	const reply = { content, flags: EPHEMERAL, allowedMentions: { parse: [] } };
	if (interaction.deferred || interaction.replied) {
		await interaction.followUp(reply).catch(() => {});
	} else {
		await interaction.reply(reply).catch(() => {});
	}
}

// ---- requests

async function start(interaction, ctx) {
	if (team.rankOf(ctx, interaction.member) < 1) {
		await say(interaction, "Event requests are for the staff team.");
		return;
	}
	if (ctx.staffEvents.pendingCount(interaction.user.id) >= S.MaxEventRequests) {
		await say(interaction, `You already have ${S.MaxEventRequests} requests waiting. Wait for an answer on those first.`);
		return;
	}
	await interaction.showModal(ui.requestModal());
}

async function submit(interaction, ctx) {
	if (team.rankOf(ctx, interaction.member) < 1) {
		await say(interaction, "Event requests are for the staff team.");
		return;
	}
	const field = (id) => interaction.fields.getTextInputValue(id)?.trim() ?? "";
	const request = ctx.staffEvents.request(interaction.user.id, { title: field("title"), about: field("about"), needs: field("needs") });
	const where = await channel(ctx, S.Channels.EventRequests);
	const sent = await where?.send(ui.requestMessage(request)).catch((error) => console.warn(`[Events] Request post: ${error.message}`));
	if (sent) {
		ctx.staffEvents.setMessage(request.id, sent.id);
	}
	await say(interaction, `Sent. You'll get a DM when an Admin decides on **${request.title}**.`);
}

// the checks before deciding: Admin and up, someone else's, still waiting
async function decidable(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 3, "decide on event requests"))) {
		return null;
	}
	const request = ctx.staffEvents.get(Number(part(interaction, 2)));
	if (!request) {
		await say(interaction, "That request is gone.");
		return null;
	}
	if (request.discord_id === interaction.user.id) {
		await say(interaction, "Someone else has to decide on your own request.");
		return null;
	}
	if (request.status !== "pending") {
		await say(interaction, "Already decided.");
		return null;
	}
	return request;
}

const DM_TEXT = {
	accepted: (r) => `✅ Your event **${r.title}** was accepted. It's in the events channel now; use \`/hosting\` when you start.`,
	changes: (r) => `✅ Your event **${r.title}** was accepted with changes:\n${r.note}\n\nUse \`/hosting\` when you start.`,
	denied: (r) => `Your event **${r.title}** was denied.${r.note ? `\n${r.note}` : ""}`,
};

async function decide(interaction, ctx, status, note = null) {
	const decided = ctx.staffEvents.decide(Number(part(interaction, 2)), status, interaction.user.id, note);
	if (!decided) {
		await say(interaction, "Already decided.");
		return;
	}
	// accepted: it moves to the accepted events channel and leaves the requests
	let moved = false;
	if (status !== "denied") {
		const board = await channel(ctx, S.Channels.ApprovedEvents);
		const posted = await board?.send(ui.boardMessage(decided)).catch((error) => console.warn(`[Events] Board post: ${error.message}`));
		if (posted) {
			ctx.staffEvents.setBoardMessage(decided.id, posted.id);
			moved = true;
		}
	}
	if (moved) {
		await interaction.deferUpdate();
		const requests = await channel(ctx, S.Channels.EventRequests);
		const message = interaction.message ?? (decided.message_id ? await requests?.messages.fetch(decided.message_id).catch(() => null) : null);
		await message?.delete().catch((error) => console.warn(`[Events] Remove request: ${error.message}`));
	} else {
		await interaction.update(ui.requestMessage(decided));
	}
	await dm(ctx.client, decided.discord_id, DM_TEXT[status](decided));
}

async function accept(interaction, ctx) {
	if (await decidable(interaction, ctx)) {
		await decide(interaction, ctx, "accepted");
	}
}

async function withChanges(interaction, ctx) {
	const request = await decidable(interaction, ctx);
	if (request) {
		await interaction.showModal(ui.changesModal(request.id));
	}
}

async function refuse(interaction, ctx) {
	const request = await decidable(interaction, ctx);
	if (request) {
		await interaction.showModal(ui.denyModal(request.id));
	}
}

async function changes(interaction, ctx) {
	if (await decidable(interaction, ctx)) {
		await decide(interaction, ctx, "changes", interaction.fields.getTextInputValue("note")?.trim());
	}
}

async function deny(interaction, ctx) {
	if (await decidable(interaction, ctx)) {
		await decide(interaction, ctx, "denied", interaction.fields.getTextInputValue("note")?.trim());
	}
}

// ---- hosting

// redraws a hosting post (after a helper is allowed)
async function redraw(ctx, hosting) {
	const where = await channel(ctx, S.Channels.Hosting);
	const message = hosting.message_id ? await where?.messages.fetch(hosting.message_id).catch(() => null) : null;
	const request = hosting.request_id ? ctx.staffEvents.get(hosting.request_id) : null;
	await message?.edit(ui.hostingMessage(hosting, ctx.staffEvents.helpers(hosting.id), request)).catch(() => {});
}

async function join(interaction, ctx) {
	if (team.rankOf(ctx, interaction.member) < 1) {
		await say(interaction, "Only the staff team can help host.");
		return;
	}
	const hosting = ctx.staffEvents.hosting(Number(part(interaction, 2)));
	if (!hosting || hosting.status !== "open") {
		await say(interaction, "That event is over.");
		return;
	}
	if (hosting.discord_id === interaction.user.id) {
		await say(interaction, "That's your own event.");
		return;
	}
	const helper = ctx.staffEvents.ask(hosting.id, interaction.user.id);
	if (!helper) {
		const existing = ctx.staffEvents.helper(hosting.id, interaction.user.id);
		await say(interaction, existing?.status === "allowed" ? "You're already helping with this one." : "You already asked. The host will get back to you.");
		return;
	}
	const where = await channel(ctx, S.Channels.Hosting);
	const sent = await where
		?.send({ ...ui.helperMessage(hosting, helper), reply: hosting.message_id ? { messageReference: hosting.message_id, failIfNotExists: false } : undefined })
		.catch((error) => console.warn(`[Events] Helper post: ${error.message}`));
	if (sent) {
		ctx.staffEvents.setHelperMessage(hosting.id, interaction.user.id, sent.id);
	}
	await say(interaction, "Asked. You'll get a DM when the host answers.");
}

// the host, or Admin and up
async function canRun(interaction, ctx, hosting) {
	if (hosting.discord_id === interaction.user.id || team.rankOf(ctx, interaction.member) >= 3) {
		return true;
	}
	await say(interaction, "Only the host or an Admin can do that.");
	return false;
}

async function answer(interaction, ctx, status) {
	const hosting = ctx.staffEvents.hosting(Number(part(interaction, 2)));
	const helperId = part(interaction, 3);
	if (!hosting || !(await canRun(interaction, ctx, hosting))) {
		return;
	}
	const helper = ctx.staffEvents.answer(hosting.id, helperId, status, interaction.user.id);
	if (!helper) {
		await say(interaction, "Already answered.");
		return;
	}
	await interaction.update(ui.helperMessage(hosting, helper));
	if (status === "allowed") {
		await redraw(ctx, hosting);
	}
	await dm(
		ctx.client,
		helperId,
		status === "allowed"
			? `✅ You're helping host **${hosting.title}** with <@${hosting.discord_id}>.`
			: `<@${hosting.discord_id}> doesn't need more hosts for **${hosting.title}** right now. Thanks for offering.`
	);
}

async function end(interaction, ctx) {
	const hosting = ctx.staffEvents.hosting(Number(part(interaction, 2)));
	if (!hosting || !(await canRun(interaction, ctx, hosting))) {
		return;
	}
	const ended = ctx.staffEvents.end(hosting.id);
	if (!ended) {
		await say(interaction, "Already finished.");
		return;
	}
	const request = ended.request_id ? ctx.staffEvents.get(ended.request_id) : null;
	await interaction.update(ui.hostingMessage(ended, ctx.staffEvents.helpers(ended.id), request));
}

module.exports = {
	"sevent:new": start,
	"sevent:submit": submit,
	"sevent:accept": accept,
	"sevent:withchanges": withChanges,
	"sevent:refuse": refuse,
	"sevent:changes": changes,
	"sevent:deny": deny,
	"shost:join": join,
	"shost:allow": (interaction, ctx) => answer(interaction, ctx, "allowed"),
	"shost:deny": (interaction, ctx) => answer(interaction, ctx, "denied"),
	"shost:end": end,
};
