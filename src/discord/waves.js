const config = require("../config");

// Waving people in and out by hand (/wave, /unwave), and the wave logs in the staff server:
// who waved (or unwaved) who, from applications, the commands and the inactivity rules.

async function waveLog(ctx, content) {
	const id = config.Staff?.Channels?.WaveLogs;
	if (!id) {
		return;
	}
	const channel = await ctx.client.channels.fetch(id).catch(() => null);
	await channel?.send({ content: content.slice(0, 1900), allowedMentions: { parse: [] } }).catch((error) => console.warn(`[Waves] Log: ${error.message}`));
}

function who(name, discordId) {
	return `**${name}**${discordId ? ` (<@${discordId}>)` : ""}`;
}

// a Roblox username -> { id, name } and their Discord account if linked
async function findPlayer(ctx, username) {
	const user = await ctx.roblox.findUserByName(username.trim()).catch(() => null);
	if (!user) {
		return null;
	}
	const link = ctx.links.getByRoblox(user.id);
	return { robloxId: user.id, robloxName: user.name, discordId: link?.discord_id ?? null };
}

// Waves them: an accepted application, then into the group (their join request is accepted now, or when it comes)
async function wave(ctx, staffId, player) {
	const wave = ctx.waves.current() ?? ctx.waves.latest();
	const app = ctx.applications.create({
		waveId: wave?.id ?? 0,
		discordId: player.discordId ?? "",
		robloxId: player.robloxId,
		robloxName: player.robloxName,
		answers: { waved: "by hand with /wave" },
	});
	const accepted = ctx.applications.decide(app.id, "accepted", staffId, "Waved with /wave");
	let state = "waiting";
	try {
		state = await ctx.groupSync.process(accepted);
	} catch (error) {
		console.warn(`[Waves] Group step for ${player.robloxName}: ${error.message}`);
	}
	await waveLog(ctx, `🌊 <@${staffId}> waved ${who(player.robloxName, player.discordId)} with /wave${state === "joined" ? "" : " (in once they send a group join request)"}`);
	return state;
}

// Unwaves them: Inactive rank, Waved role off, no longer let in if they were still waiting
async function unwave(ctx, staffId, player, reason) {
	const { removeMember } = require("./inactivity");
	const why = reason || "removed by staff";
	const group = await ctx.groupSync.demote(player.robloxId).catch((error) => `group error: ${error.message}`);
	// only Waved members are ever moved: staff and other ranks are left alone
	if (group.startsWith("skipped") || group.startsWith("group error")) {
		return { ok: false, text: `${player.robloxName} wasn't changed: ${group}` };
	}
	ctx.applications.markInactiveRoblox(player.robloxId);
	if (player.discordId) {
		await removeMember(ctx, player, why, { by: staffId, group });
	} else {
		await waveLog(ctx, `⬇️ <@${staffId}> unwaved ${who(player.robloxName)}: ${why} (${group})`);
	}
	return { ok: true, text: `${player.robloxName}: ${group}` };
}

module.exports = { waveLog, findPlayer, wave, unwave };
