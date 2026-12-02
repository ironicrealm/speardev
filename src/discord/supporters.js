const config = require("../config");

// Patreon supporters. Patreon's own Discord integration gives and takes the tier roles; this reads
// those roles. Tier 0 is nobody, 1 is the lowest (Processor), and so on up.
// Used by the game (talents and looks) and to let Spearhead + and above into the Roblox group.

// the highest tier among a member's roles (0 = none)
function tierOfRoles(roleIds) {
	let best = 0;
	for (const [index, tier] of config.Patreon.Tiers.entries()) {
		if (roleIds.has(tier.Role)) {
			best = Math.max(best, index + 1);
		}
	}
	return best;
}

function tierInfo(tier) {
	const entry = config.Patreon.Tiers[tier - 1];
	return entry ? { tier, name: entry.Name, talents: entry.Talents, group: entry.Group === true } : { tier: 0, name: null, talents: 0, group: false };
}

function createSupporters(ctx) {
	const { client, links, roblox, groupSync } = ctx;
	const cache = new Map(); // discordId -> { tier, at }

	// their tier in the main server, looked up fresh every couple of minutes
	async function tierOf(discordId) {
		const cached = cache.get(discordId);
		if (cached && Date.now() - cached.at < 2 * 60 * 1000) {
			return cached.tier;
		}
		let tier = 0;
		try {
			const guild = await client.guilds.fetch(config.GuildId);
			const member = await guild.members.fetch(discordId);
			tier = tierOfRoles(new Set(member.roles.cache.keys()));
		} catch {
			// not in the server
		}
		cache.set(discordId, { tier, at: Date.now() });
		return tier;
	}

	async function tierOfRoblox(robloxId) {
		const link = links.getByRoblox(robloxId);
		return link ? tierOf(link.discord_id) : 0;
	}

	// Spearhead + and above: accepted into the group as soon as they've asked to join
	async function letIn(discordId) {
		const tier = await tierOf(discordId);
		if (!tierInfo(tier).group) {
			return "not a group tier";
		}
		const link = links.get(discordId);
		if (!link) {
			return "not linked";
		}
		let membership = await roblox.getMembership(link.roblox_id);
		if (!membership) {
			const request = await roblox.findJoinRequest(link.roblox_id);
			if (!request) {
				return "no join request yet";
			}
			await roblox.acceptJoinRequest(request);
			membership = await roblox.getMembership(link.roblox_id);
		}
		if (membership && groupSync) {
			await groupSync.ensureRank(membership).catch(() => {});
		}
		// and Waved on Discord, like anyone let in
		const guild = await client.guilds.fetch(config.GuildId).catch(() => null);
		if (guild && membership) {
			await require("./helpers").giveRole(guild, discordId, config.WavedRole);
		}
		return "in the group";
	}

	// every few minutes: anyone on a group tier who's asked to join gets let in
	let running = false;
	async function sweep() {
		if (running) {
			return;
		}
		running = true;
		try {
			const guild = await client.guilds.fetch(config.GuildId);
			const roles = config.Patreon.Tiers.filter((t) => t.Group).map((t) => t.Role);
			const members = await guild.members.fetch();
			for (const member of members.values()) {
				if (roles.some((id) => member.roles.cache.has(id)) && links.get(member.id)) {
					cache.delete(member.id);
					await letIn(member.id).catch((error) => console.warn(`[Patreon] ${member.user.tag}: ${error.message}`));
				}
			}
		} catch (error) {
			console.warn(`[Patreon] sweep failed: ${error.message}`);
		} finally {
			running = false;
		}
	}

	function start() {
		// a tier role added or removed: forget the cached tier, and let them in if they qualify
		client.on("guildMemberUpdate", (before, after) => {
			if (after.guild.id !== config.GuildId) {
				return;
			}
			const tierRoles = config.Patreon.Tiers.map((t) => t.Role);
			const changed = tierRoles.some((id) => before.roles.cache.has(id) !== after.roles.cache.has(id));
			if (changed) {
				cache.delete(after.id);
				letIn(after.id).catch(() => {});
			}
		});
		setInterval(sweep, config.Patreon.SweepMinutes * 60 * 1000).unref?.();
		sweep();
	}

	return { tierOf, tierOfRoblox, letIn, start, sweep };
}

module.exports = { createSupporters, tierOfRoles, tierInfo };
