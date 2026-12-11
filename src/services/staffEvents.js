const { now } = require("../core/database");

// Events staff ask to host (Admins decide), and /hosting posts with the staff helping out.
class StaffEvents {
	constructor(db) {
		this.db = db;
	}

	// ---- requests

	request(discordId, { title, about, needs }) {
		const result = this.db
			.prepare("INSERT INTO staff_event_requests (discord_id, title, about, needs, created_at) VALUES (?, ?, ?, ?, ?)")
			.run(discordId, title, about, needs || null, now());
		return this.get(result.lastInsertRowid);
	}

	get(id) {
		return this.db.prepare("SELECT * FROM staff_event_requests WHERE id = ?").get(id) ?? null;
	}

	pendingCount(discordId) {
		return this.db.prepare("SELECT COUNT(*) AS n FROM staff_event_requests WHERE discord_id = ? AND status = 'pending'").get(discordId).n;
	}

	setMessage(id, messageId) {
		this.db.prepare("UPDATE staff_event_requests SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	setBoardMessage(id, messageId) {
		this.db.prepare("UPDATE staff_event_requests SET board_message_id = ? WHERE id = ?").run(messageId, id);
	}

	// pending -> accepted / changes / denied. null if someone already decided it
	decide(id, status, byId, note = null) {
		const changed = this.db
			.prepare("UPDATE staff_event_requests SET status = ?, decided_by = ?, note = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
			.run(status, byId, note || null, now(), id);
		return changed.changes > 0 ? this.get(id) : null;
	}

	// their accepted events, newest first (for /hosting)
	accepted(discordId, limit = 25) {
		return this.db
			.prepare("SELECT * FROM staff_event_requests WHERE discord_id = ? AND status IN ('accepted', 'changes') ORDER BY id DESC LIMIT ?")
			.all(discordId, limit);
	}

	// ---- hosting

	host(discordId, { title, details, requestId }) {
		const result = this.db
			.prepare("INSERT INTO staff_hosting (discord_id, request_id, title, details, created_at) VALUES (?, ?, ?, ?, ?)")
			.run(discordId, requestId ?? null, title, details || null, now());
		return this.hosting(result.lastInsertRowid);
	}

	hosting(id) {
		return this.db.prepare("SELECT * FROM staff_hosting WHERE id = ?").get(id) ?? null;
	}

	openHosting(discordId) {
		return this.db.prepare("SELECT * FROM staff_hosting WHERE discord_id = ? AND status = 'open' ORDER BY id").all(discordId);
	}

	setHostingMessage(id, messageId) {
		this.db.prepare("UPDATE staff_hosting SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	end(id) {
		const changed = this.db.prepare("UPDATE staff_hosting SET status = 'ended', ended_at = ? WHERE id = ? AND status = 'open'").run(now(), id);
		return changed.changes > 0 ? this.hosting(id) : null;
	}

	helper(hostingId, discordId) {
		return this.db.prepare("SELECT * FROM staff_hosting_helpers WHERE hosting_id = ? AND discord_id = ?").get(hostingId, discordId) ?? null;
	}

	helpers(hostingId, status = "allowed") {
		return this.db.prepare("SELECT * FROM staff_hosting_helpers WHERE hosting_id = ? AND status = ? ORDER BY at").all(hostingId, status);
	}

	// asks to help (again after a deny). null if they're already waiting or allowed
	ask(hostingId, discordId) {
		const existing = this.helper(hostingId, discordId);
		if (existing && existing.status !== "denied") {
			return null;
		}
		this.db
			.prepare(
				"INSERT INTO staff_hosting_helpers (hosting_id, discord_id, status, at) VALUES (?, ?, 'pending', ?) ON CONFLICT(hosting_id, discord_id) DO UPDATE SET status = 'pending', decided_by = NULL, at = excluded.at"
			)
			.run(hostingId, discordId, now());
		return this.helper(hostingId, discordId);
	}

	setHelperMessage(hostingId, discordId, messageId) {
		this.db.prepare("UPDATE staff_hosting_helpers SET message_id = ? WHERE hosting_id = ? AND discord_id = ?").run(messageId, hostingId, discordId);
	}

	// pending -> allowed / denied. null if already decided
	answer(hostingId, discordId, status, byId) {
		const changed = this.db
			.prepare("UPDATE staff_hosting_helpers SET status = ?, decided_by = ? WHERE hosting_id = ? AND discord_id = ? AND status = 'pending'")
			.run(status, byId, hostingId, discordId);
		return changed.changes > 0 ? this.helper(hostingId, discordId) : null;
	}
}

module.exports = { StaffEvents };
