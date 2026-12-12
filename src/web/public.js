const crypto = require("node:crypto");
const config = require("../config");

// What the website can read. Everything here is public, so it never carries
// Discord ids, Roblox ids, staff or anything from staff tools.

const SQ = config.Squadrons;

// servers get a short id instead of their real job id
function shortId(jobId) {
	return crypto.createHash("sha256").update(String(jobId)).digest("hex").slice(0, 8);
}

function setting(db, key) {
	return db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
}

function color(name) {
	const info = SQ.Info[name];
	return info ? `#${info.Color.toString(16).padStart(6, "0")}` : null;
}

// a fallen character as the memorial shows them
function fallen(kia) {
	return {
		id: kia.id,
		name: kia.character || kia.roblox_name,
		squadron: SQ.Info[kia.squadron] ? kia.squadron : null,
		cause: kia.cause || null,
		map: kia.map || null,
		at: kia.at,
		remains: kia.remains || null,
		operation: kia.operation_id ?? null,
	};
}

function createPublic(ctx) {
	const { db, frontline, maps, waves, staffApps, loreApps, characters, news } = ctx;

	function squadSummary() {
		try {
			return JSON.parse(setting(db, "squads_summary") || "{}").squads ?? [];
		} catch {
			return [];
		}
	}

	function stateOf(s) {
		return s.elite ? "invite" : s.locked ? "locked" : s.members >= s.max ? "full" : "open";
	}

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
		const wave = waves.current();
		return {
			at: Date.now(),
			recruiting: wave ? { open: true, name: wave.name } : { open: false },
			staffApps: staffApps.isOpen(),
			loreApps: loreApps.isOpen(),
			squadrons: squadSummary()
				.filter((s) => SQ.Info[s.name])
				.map((s) => ({ name: s.name, members: s.members, max: s.max, points: s.points, state: stateOf(s) })),
		};
	}

	// the fallen, newest first (restored deaths never show)
	function memorial() {
		const rows = db.prepare("SELECT * FROM kia WHERE restored = 0 ORDER BY at DESC, id DESC LIMIT 500").all();
		const total = db.prepare("SELECT COUNT(*) AS n FROM kia WHERE restored = 0").get().n;
		return { at: Date.now(), total, fallen: rows.map(fallen) };
	}

	// every squadron: colour, standing and leaders (character names only)
	function squadrons() {
		const summary = new Map(squadSummary().map((s) => [s.name, s]));
		const fallenCount = new Map(
			db.prepare("SELECT squadron, COUNT(*) AS n FROM kia WHERE restored = 0 AND squadron IS NOT NULL GROUP BY squadron").all().map((r) => [r.squadron, r.n])
		);
		return {
			at: Date.now(),
			squadrons: SQ.Order.map((name) => {
				const s = summary.get(name);
				return {
					name,
					color: color(name),
					elite: SQ.Info[name].Elite === true,
					members: s?.members ?? characters.membersOf(name).length,
					max: s?.max ?? 20,
					points: s?.points ?? 0,
					lastWeek: s?.lastWeek ?? 0,
					fallen: Math.max(s?.fallen ?? 0, fallenCount.get(name) ?? 0),
					state: s ? stateOf(s) : SQ.Info[name].Elite ? "invite" : "open",
					captain: s?.captain?.name ?? null,
					vices: (s?.vices ?? []).map((v) => v.name),
				};
			}),
		};
	}

	// one squadron: everything above, its living roster by rank, and its fallen
	function squadron(name) {
		const found = squadrons().squadrons.find((s) => s.name.toLowerCase() === String(name).toLowerCase());
		if (!found) {
			return null;
		}
		const ranks = SQ.Ranks;
		const roster = characters
			.all()
			.filter((c) => c.alive && c.squadron === found.name && c.name)
			.map((c) => ({
				name: c.name,
				rank: ranks.includes(c.data.squadRank) ? c.data.squadRank : "Recruit",
				class: typeof c.data.class === "string" ? c.data.class.slice(0, 20) : null,
				callsign: typeof c.data.callsign === "string" && c.data.callsign !== "" ? c.data.callsign.slice(0, 30) : null,
			}))
			.sort((a, b) => ranks.indexOf(b.rank) - ranks.indexOf(a.rank) || a.name.localeCompare(b.name));
		const lost = db
			.prepare("SELECT * FROM kia WHERE restored = 0 AND squadron = ? ORDER BY at DESC LIMIT 30")
			.all(found.name)
			.map(fallen);
		return { ...found, roster, lost };
	}

	// after-action reports: the latest operations, who deployed and who fell
	function operations() {
		const rows = db.prepare("SELECT * FROM operations ORDER BY id DESC LIMIT 40").all();
		const kiaOf = db.prepare("SELECT * FROM kia WHERE operation_id = ? AND restored = 0 ORDER BY at");
		const recent = Date.now() / 1000 - 12 * 3600;
		return {
			at: Date.now(),
			operations: rows.map((op) => ({
				id: op.id,
				map: op.map,
				header: op.header || null,
				message: op.message || null,
				deployed: op.deployed,
				started: op.started_at,
				ended: op.ended_at,
				live: !op.ended_at && op.started_at > recent,
				fallen: kiaOf.all(op.id).map(fallen),
			})),
		};
	}

	return { live, map, status, memorial, squadrons, squadron, operations, news: () => ({ at: Date.now(), posts: news?.list() ?? [] }) };
}

module.exports = { createPublic, shortId };
