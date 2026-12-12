// What the bot knows about someone applying (staff or lore team), for the review card.

const createdCache = new Map();

async function facts(ctx, app, guild) {
	const out = {};
	if (app.roblox_id) {
		if (!createdCache.has(app.roblox_id)) {
			const user = await ctx.roblox.getUser(app.roblox_id).catch(() => null);
			createdCache.set(app.roblox_id, user?.created ? Math.floor(Date.parse(user.created) / 1000) : null);
		}
		out.created = createdCache.get(app.roblox_id);
		const character = ctx.characters.get(app.roblox_id);
		if (character?.alive) {
			const level = character.data?.level ? `, level ${character.data.level}` : "";
			out.character = `${character.name}${character.squadron ? ` (${character.squadron})` : ""}${level}`;
		}
		out.lastSeen = ctx.operations.lastSeen(app.roblox_id);
		out.events = ctx.operations.eventsAttended(app.roblox_id);
		Object.assign(out, ctx.operations.deathStats(app.roblox_id));
	}
	out.bans = ctx.db.prepare("SELECT COUNT(*) AS n FROM bans WHERE discord_id = ?").get(app.discord_id).n;
	const member = guild ? await guild.members.fetch(app.discord_id).catch(() => null) : null;
	out.joined = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;
	return out;
}

module.exports = { facts };
