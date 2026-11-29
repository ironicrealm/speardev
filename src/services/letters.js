const { now } = require("../core/database");

// Letters between characters. waiting -> delivered (in their locker), or returned (they died first)
class Letters {
	constructor(db) {
		this.db = db;
	}

	get(id) {
		return this.db.prepare("SELECT * FROM letters WHERE id = ?").get(id) ?? null;
	}

	send({ fromRoblox, fromName, toRoblox, toName, body }) {
		const result = this.db
			.prepare("INSERT INTO letters (from_roblox, from_name, to_roblox, to_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)")
			.run(fromRoblox, fromName, toRoblox, toName, body, now());
		return this.get(result.lastInsertRowid);
	}

	// how many someone sent today, to keep it to letters and not chat
	sentToday(fromRoblox) {
		return this.db.prepare("SELECT COUNT(*) AS n FROM letters WHERE from_roblox = ? AND created_at > ?").get(fromRoblox, now() - 86400).n;
	}

	waitingFor(toRoblox) {
		return this.db.prepare("SELECT COUNT(*) AS n FROM letters WHERE to_roblox = ? AND status = 'waiting'").get(toRoblox).n;
	}

	// Letters that can go out now: the recipient is in a server, and the letter was written
	// before they deployed (so it arrives with the next deployment, not mid-fight)
	ready(sessions) {
		const out = [];
		for (const [userId, joinedAt] of Object.entries(sessions || {})) {
			const id = Number(userId);
			if (!Number.isInteger(id) || typeof joinedAt !== "number") {
				continue;
			}
			out.push(
				...this.db
					.prepare("SELECT * FROM letters WHERE to_roblox = ? AND status = 'waiting' AND created_at < ? ORDER BY id LIMIT 10")
					.all(id, joinedAt)
			);
		}
		return out;
	}

	delivered(id) {
		const result = this.db.prepare("UPDATE letters SET status = 'delivered', done_at = ? WHERE id = ? AND status = 'waiting'").run(now(), id);
		return result.changes > 0 ? this.get(id) : null;
	}

	// The character they were written to is gone: every waiting letter comes back
	returnAll(toRoblox, toName = null) {
		const rows = this.db
			.prepare(`SELECT * FROM letters WHERE to_roblox = ? AND status = 'waiting'${toName ? " AND to_name = ?" : ""}`)
			.all(...(toName ? [toRoblox, toName] : [toRoblox]));
		this.db.prepare(`UPDATE letters SET status = 'returned', done_at = ? WHERE to_roblox = ? AND status = 'waiting'${toName ? " AND to_name = ?" : ""}`)
			.run(...(toName ? [now(), toRoblox, toName] : [now(), toRoblox]));
		return rows;
	}
}

module.exports = { Letters };
