const { now } = require("../core/database");

// Supply requests. pending -> approved (waits for a server with a drop point) -> delivered, or denied.
class Requisitions {
	constructor(db) {
		this.db = db;
	}

	get(id) {
		return this.db.prepare("SELECT * FROM requisitions WHERE id = ?").get(id) ?? null;
	}

	// The one still open for this squadron (or this person, without a squadron)
	openFor(robloxId, squadron) {
		if (squadron) {
			return this.db.prepare("SELECT * FROM requisitions WHERE squadron = ? AND status = 'pending' LIMIT 1").get(squadron) ?? null;
		}
		return this.db.prepare("SELECT * FROM requisitions WHERE roblox_id = ? AND status = 'pending' LIMIT 1").get(robloxId) ?? null;
	}

	file({ discordId, robloxId, name, squadron, kind, note, wanted }) {
		const result = this.db
			.prepare("INSERT INTO requisitions (discord_id, roblox_id, name, squadron, kind, note, wanted, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
			.run(discordId, robloxId, name, squadron ?? null, kind, note ?? null, wanted ?? null, now());
		return this.get(result.lastInsertRowid);
	}

	setMessage(id, messageId) {
		this.db.prepare("UPDATE requisitions SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	// null if someone already decided it
	decide(id, status, reviewerId, reason = null, items = null) {
		const result = this.db
			.prepare("UPDATE requisitions SET status = ?, reviewer_id = ?, reason = ?, items = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
			.run(status, reviewerId, reason, items, now(), id);
		return result.changes > 0 ? this.get(id) : null;
	}

	// Approved ones whose requester (or someone from their squadron) is in this server
	ready(userIds, membersOf) {
		const here = new Set(userIds);
		const out = [];
		for (const req of this.db.prepare("SELECT * FROM requisitions WHERE status = 'approved' ORDER BY id").all()) {
			const people = new Set([req.roblox_id, ...membersOf(req.squadron)]);
			const present = [...people].filter((id) => here.has(id));
			if (present.length > 0) {
				out.push({ ...req, present });
			}
		}
		return out;
	}

	delivered(id) {
		const result = this.db.prepare("UPDATE requisitions SET status = 'delivered', delivered_at = ? WHERE id = ? AND status = 'approved'").run(now(), id);
		return result.changes > 0 ? this.get(id) : null;
	}

	latestFor(robloxId) {
		return this.db.prepare("SELECT * FROM requisitions WHERE roblox_id = ? ORDER BY id DESC LIMIT 1").get(robloxId) ?? null;
	}
}

module.exports = { Requisitions };
