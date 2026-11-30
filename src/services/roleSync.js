// Works out which Discord roles someone should have from their Roblox link and their group rank.
class RoleSync {
	constructor({ links, applications, roblox, groupSync, wavedRank, inactiveRank = null }) {
		this.links = links;
		this.applications = applications;
		this.roblox = roblox;
		this.groupSync = groupSync;
		this.wavedRank = wavedRank;
		this.inactiveRank = inactiveRank;
	}

	// Accepted players whose join request was never picked up get let in first
	async catchUp(discordId) {
		const app = this.applications.latestFor(discordId);
		if (app?.status === "accepted" && app.group_status === "waiting") {
			return this.groupSync.process(app);
		}
		return null;
	}

	// What they should have: { linked, robloxName, rank, verified, waved }
	// waved is null when there's nothing to go on (not linked), so their roles are left alone.
	// members is the whole group from roblox.listMembers(), when checking lots of people at once.
	async check(discordId, members = null) {
		const link = this.links.get(discordId);
		if (!link) {
			return { linked: false, robloxName: null, rank: null, verified: false, waved: null };
		}
		const membership = members
			? (members.get(Number(link.roblox_id)) ?? null)
			: await this.roblox.getMembership(link.roblox_id);
		const roles = await this.roblox.listRoles();
		const role = membership ? roles.find((r) => r.path === membership.role) : null;
		// Waved and every rank above it, except Inactive (which sits above Waved)
		const waved = Boolean(role) && role.rank >= this.wavedRank && role.rank !== this.inactiveRank;
		return { linked: true, robloxName: link.roblox_name, rank: role?.name ?? null, verified: true, waved };
	}
}

module.exports = { RoleSync };
