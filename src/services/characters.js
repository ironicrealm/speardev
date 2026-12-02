const { now } = require("../core/database");

// Each player's main character as the game last told us (for /me, letters and nicknames)
class Characters {
	constructor(db) {
		this.db = db;
	}

	get(robloxId) {
		const row = this.db.prepare("SELECT * FROM characters WHERE roblox_id = ?").get(robloxId);
		return row ? { ...row, alive: row.alive === 1, data: JSON.parse(row.data) } : null;
	}

	// Saves a snapshot. Returns { before, after } so callers can see what changed.
	save(snapshot) {
		const robloxId = snapshot.userId;
		const before = this.get(robloxId);
		this.db
			.prepare(
				`INSERT INTO characters (roblox_id, username, name, alive, squadron, data, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT (roblox_id) DO UPDATE SET username = excluded.username, name = excluded.name, alive = excluded.alive,
				squadron = excluded.squadron, data = excluded.data, updated_at = excluded.updated_at`
			)
			.run(robloxId, snapshot.username, snapshot.alive ? snapshot.name : null, snapshot.alive ? 1 : 0, snapshot.squadron ?? null, JSON.stringify(snapshot), now());
		return { before, after: this.get(robloxId) };
	}

	// Everyone, for the roster
	all() {
		return this.db
			.prepare("SELECT * FROM characters")
			.all()
			.map((row) => ({ ...row, alive: row.alive === 1, data: JSON.parse(row.data) }));
	}

	// Living characters whose name starts with (or contains) the text, for autocomplete
	search(text, limit = 25) {
		const like = `%${String(text ?? "").replace(/[%_]/g, "")}%`;
		return this.db
			.prepare("SELECT roblox_id, name, username FROM characters WHERE alive = 1 AND name LIKE ? ORDER BY name LIMIT ?")
			.all(like, limit);
	}

	findByName(name) {
		return this.db.prepare("SELECT * FROM characters WHERE alive = 1 AND name = ? COLLATE NOCASE").get(name) ?? null;
	}

	squadronOf(robloxId) {
		return this.get(robloxId)?.squadron ?? null;
	}

	membersOf(squadron) {
		if (!squadron) {
			return [];
		}
		return this.db.prepare("SELECT roblox_id FROM characters WHERE squadron = ? AND alive = 1").all(squadron).map((r) => r.roblox_id);
	}
}

module.exports = { Characters };
