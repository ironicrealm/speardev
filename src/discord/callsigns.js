const config = require("../config");
const ui = require("./bridgeUi");
const { dm, log } = require("./helpers");

// Approving a callsign request, the same way from the button and from /callsigns approveall:
// the game gets it through an action, the card is updated and the player is told.

async function tell(ctx, req, text) {
	const link = ctx.links.getByRoblox(req.roblox_id);
	if (link) {
		await dm(ctx.client, link.discord_id, text);
	}
}

// the request's card in the callsign channel (null if it's gone)
async function cardOf(ctx, req) {
	if (!req.message_id) {
		return null;
	}
	const channel = await ctx.client.channels.fetch(config.Channels.Callsigns || config.Channels.Review).catch(() => null);
	return channel ? channel.messages.fetch(req.message_id).catch(() => null) : null;
}

// null if someone already decided it. updateCard: false when the caller edits the card itself
async function approve(ctx, id, reviewerId, { updateCard = true, quiet = false } = {}) {
	const req = ctx.callsigns.decide(id, "approved", reviewerId);
	if (!req) {
		return null;
	}
	ctx.actions.queue({ robloxId: req.roblox_id, kind: "callsign", data: { callsign: req.callsign } });
	if (updateCard) {
		const card = await cardOf(ctx, req);
		await card?.edit(ui.callsignCard(req)).catch(() => {});
	}
	await tell(ctx, req, `🎖️ Your callsign **${String(req.callsign).toUpperCase()}** was approved. It's yours next time you're in game.`).catch(() => {});
	if (!quiet) {
		await log(ctx.client, `🎖️ <@${reviewerId}> approved callsign ${String(req.callsign).toUpperCase()} for ${req.username}`);
	}
	return req;
}

module.exports = { approve, tell };
