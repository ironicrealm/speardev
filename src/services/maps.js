const { now } = require("../core/database");

// The front line: the last scan of each map, its roads and sectors
class Maps {
	constructor(db) {
		this.db = db;
	}

	get(placeId) {
		const row = this.db.prepare("SELECT * FROM maps WHERE place_id = ?").get(placeId);
		if (!row) {
			return null;
		}
		return {
			...row,
			scan: row.scan ? JSON.parse(row.scan) : null,
			roads: row.roads ? JSON.parse(row.roads) : [],
			sectors: row.sectors ? JSON.parse(row.sectors) : [],
		};
	}

	saveScan(placeId, name, scan, roads, sectors) {
		this.db
			.prepare(
				`INSERT INTO maps (place_id, name, scan, roads, sectors, updated_at) VALUES (?, ?, ?, ?, ?, ?)
				ON CONFLICT (place_id) DO UPDATE SET name = excluded.name, scan = excluded.scan, roads = excluded.roads,
				sectors = excluded.sectors, updated_at = excluded.updated_at`
			)
			.run(placeId, name, JSON.stringify(scan), JSON.stringify(roads ?? []), JSON.stringify(sectors ?? []), now());
		return this.get(placeId);
	}

	// sectors changed in game: kept even before there's a scan
	saveSectors(placeId, name, sectors) {
		this.db
			.prepare(
				`INSERT INTO maps (place_id, name, sectors, updated_at) VALUES (?, ?, ?, ?)
				ON CONFLICT (place_id) DO UPDATE SET name = excluded.name, sectors = excluded.sectors, updated_at = excluded.updated_at`
			)
			.run(placeId, name, JSON.stringify(sectors ?? []), now());
		return this.get(placeId);
	}

	setMessage(placeId, messageId) {
		this.db.prepare("UPDATE maps SET message_id = ? WHERE place_id = ?").run(messageId, placeId);
	}
}

const SQUADRONS = require("../config").Squadrons.Info;

// where the players in a server are: [{ name, x, z, squadron? }] (the game never sends staff)
function cleanPositions(list) {
	if (!Array.isArray(list)) {
		return [];
	}
	return list
		.filter((p) => p && typeof p.name === "string" && [p.x, p.z].every((v) => typeof v === "number" && Number.isFinite(v)))
		.slice(0, 120)
		.map((p) => {
			const clean = { name: p.name.slice(0, 40), x: Math.round(p.x), z: Math.round(p.z) };
			if (typeof p.squadron === "string" && SQUADRONS[p.squadron]) {
				clean.squadron = p.squadron;
			}
			return clean;
		});
}

module.exports = { Maps, cleanPositions };
