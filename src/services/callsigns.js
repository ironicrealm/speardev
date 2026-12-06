const { now } = require("../core/database");

// Callsign requests from the game: pending -> approved / denied. The game gets the answer
// through an action (kind "callsign" or "callsign-deny") the next time the player is on.
class Callsigns {
	constructor(db) {
		this.db = db;
	}

	get(id) {
		return this.db.prepare("SELECT * FROM callsign_requests WHERE id = ?").get(id) ?? null;
	}

	pendingFor(robloxId) {
		return this.db.prepare("SELECT * FROM callsign_requests WHERE roblox_id = ? AND status = 'pending' LIMIT 1").get(robloxId) ?? null;
	}

	file({ robloxId, username, character, squadron, level, current, callsign, meaning, reason, origin }) {
		const result = this.db
			.prepare(
				`INSERT INTO callsign_requests (roblox_id, username, character, squadron, level, current, callsign, meaning, reason, origin, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.run(robloxId, username, character, squadron ?? null, level ?? null, current ?? null, callsign, meaning ?? null, reason ?? null, origin ?? null, now());
		return this.get(result.lastInsertRowid);
	}

	allPending() {
		return this.db.prepare("SELECT * FROM callsign_requests WHERE status = 'pending' ORDER BY id").all();
	}

	setMessage(id, messageId) {
		this.db.prepare("UPDATE callsign_requests SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	// null if someone already decided it
	decide(id, status, reviewerId, note = null) {
		const result = this.db
			.prepare("UPDATE callsign_requests SET status = ?, reviewer_id = ?, note = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
			.run(status, reviewerId, note, now(), id);
		return result.changes > 0 ? this.get(id) : null;
	}
}

module.exports = { Callsigns };
