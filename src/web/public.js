const crypto = require("node:crypto");
const config = require("../config");

// What the website can read. Everything here is public, so it never carries
// Discord ids, usernames, staff or anything from staff tools.

// servers get a short id instead of their real job id
function shortId(jobId) {
	return crypto.createHash("sha256").update(String(jobId)).digest("hex").slice(0, 8);
}

function setting(db, key) {
	return db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
}

function createPublic(ctx) {
	const { db, frontline, maps, waves, staffApps, loreApps } = ctx;

	// every server and the players in it (the game never sends staff)
	function live() {
		const list = [...frontline.servers.values()]
			.sort((a, b) => a.map.localeCompare(b.map) || a.jobId.localeCompare(b.jobId))
			.map((s) => ({
				id: shortId(s.jobId),
				placeId: s.placeId,
				map: s.map,
				// counted from the dots, so staff in a server never show up in the number
				players: s.positions.length,
				weather: s.weather,
				hour: s.hour,
				hasMap: Boolean(maps.get(s.placeId)?.scan),
				positions: s.positions,
				seen: s.moved ?? s.seen,
			}));
		return {
			at: Date.now(),
			players: list.reduce((sum, s) => sum + s.players, 0),
			servers: list,
		};
	}

	// one map: the last scan, roads and sectors
	function map(placeId) {
		const found = maps.get(placeId);
		if (!found?.scan) {
			return null;
		}
		const sectors = found.sectors.map((s) => ({ name: s.Name, state: s.State, x1: s.X1, z1: s.Z1, x2: s.X2, z2: s.Z2 }));
		return { placeId, name: found.name, updatedAt: found.updated_at, scan: found.scan, roads: found.roads, sectors };
	}

	// squadrons, recruitment and applications
	function status() {
		let squads = [];
		try {
			squads = JSON.parse(setting(db, "squads_summary") || "{}").squads ?? [];
		} catch {
			squads = [];
		}
		const wave = waves.current();
		return {
			at: Date.now(),
			recruiting: wave ? { open: true, name: wave.name } : { open: false },
			staffApps: staffApps.isOpen(),
			loreApps: loreApps.isOpen(),
			squadrons: squads
				.filter((s) => config.Squadrons.Info[s.name])
				.map((s) => ({
					name: s.name,
					members: s.members,
					max: s.max,
					points: s.points,
					state: s.elite ? "invite" : s.locked ? "locked" : s.members >= s.max ? "full" : "open",
				})),
		};
	}

	return { live, map, status };
}

module.exports = { createPublic, shortId };
