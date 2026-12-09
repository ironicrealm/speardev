const { now } = require("../core/database");

// Things the bot wants the game to do (like voiding a death).
// Game servers ask for pending actions for their players, do them, then report back.
class Actions {
	constructor(db) {
		this.db = db;
	}

	// since: when the death happened, so the game never restores an older backup
	queue({ robloxId, kind, slot = null, since = null, ticketId = null, data = null }) {
		const result = this.db
			.prepare("INSERT INTO actions (roblox_id, kind, slot, since, ticket_id, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
			.run(robloxId, kind, slot, since, ticketId, data ? JSON.stringify(data) : null, now());
		return this.get(result.lastInsertRowid);
	}

	get(id) {
		return this.db.prepare("SELECT * FROM actions WHERE id = ?").get(id) ?? null;
	}

	// kinds: only these (the menu only takes revives)
	pendingFor(robloxIds, kinds = null) {
		const ids = robloxIds.filter((id) => Number.isInteger(id)).slice(0, 200);
		if (ids.length === 0) {
			return [];
		}
		const marks = ids.map(() => "?").join(",");
		const rows = this.db.prepare(`SELECT * FROM actions WHERE done_at IS NULL AND roblox_id IN (${marks}) ORDER BY id`).all(...ids);
		return kinds ? rows.filter((row) => kinds.includes(row.kind)) : rows;
	}

	// Callsigns and eyes the game never really applied (the menu threw them away, or the player
	// wasn't loaded yet): queued again so they land next time the player is in game.
	requeueLost() {
		const lost = this.db
			.prepare(
				`SELECT * FROM actions WHERE done_at IS NOT NULL AND kind IN ('callsign', 'callsign-deny', 'eyes', 'eyes-deny')
				AND (result LIKE 'unknown action%' OR result = 'not loaded') ORDER BY id`
			)
			.all();
		const mark = this.db.prepare("UPDATE actions SET result = ? WHERE id = ?");
		for (const action of lost) {
			this.queue({ robloxId: action.roblox_id, kind: action.kind, slot: action.slot, since: action.since, ticketId: action.ticket_id, data: action.data ? JSON.parse(action.data) : null });
			mark.run(`requeued (was: ${action.result})`, action.id);
		}
		return lost.length;
	}

	// a newer one of this kind replaces any still waiting (staff ranks: only the latest counts)
	dropPending(robloxId, kind) {
		this.db.prepare("UPDATE actions SET done_at = ?, result = 'replaced' WHERE roblox_id = ? AND kind = ? AND done_at IS NULL").run(now(), robloxId, kind);
	}

	// Returns the action if this was the first report for it
	finish(id, result) {
		const changed = this.db.prepare("UPDATE actions SET done_at = ?, result = ? WHERE id = ? AND done_at IS NULL").run(now(), result ?? "", id);
		return changed.changes > 0 ? this.get(id) : null;
	}
}

module.exports = { Actions };
