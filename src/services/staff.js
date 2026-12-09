const { now } = require("../core/database");

// The staff team: who is staff and at what rank, their warnings, time on duty, events and voids.
// rank: 1 Trial Mod, 2 Mod, 3 Admin, 4 Vice Head, 5 Head. status: active / removed
class Staff {
	constructor(db, { warningDays = 30, maxWarnings = 2, trialDays = 7 } = {}) {
		this.db = db;
		this.warningDays = warningDays;
		this.maxWarnings = maxWarnings;
		this.trialDays = trialDays;
	}

	get(discordId) {
		return this.db.prepare("SELECT * FROM staff WHERE discord_id = ?").get(discordId) ?? null;
	}

	// only if they're on the team right now
	active(discordId) {
		const row = this.get(discordId);
		return row && row.status === "active" ? row : null;
	}

	all() {
		return this.db.prepare("SELECT * FROM staff WHERE status = 'active' ORDER BY rank DESC, joined_at").all();
	}

	// Adds them, or changes their rank. Trial mods get a review date a week out.
	setRank(discordId, rank, byId) {
		const existing = this.get(discordId);
		const time = now();
		const review = rank === 1 ? time + this.trialDays * 86400 : null;
		if (!existing || existing.status !== "active") {
			this.db
				.prepare(
					`INSERT INTO staff (discord_id, rank, lore, status, joined_at, review_at, added_by) VALUES (?, ?, 0, 'active', ?, ?, ?)
					ON CONFLICT(discord_id) DO UPDATE SET rank = excluded.rank, lore = 0, status = 'active', joined_at = excluded.joined_at,
					review_at = excluded.review_at, review_message_id = NULL, added_by = excluded.added_by, removed_at = NULL, removed_by = NULL, removed_reason = NULL`
				)
				.run(discordId, rank, time, review, byId ?? null);
		} else {
			// a trial mod moved up no longer waits for a review
			this.db
				.prepare("UPDATE staff SET rank = ?, review_at = CASE WHEN ? = 1 THEN COALESCE(review_at, ?) ELSE NULL END WHERE discord_id = ?")
				.run(rank, rank, review, discordId);
		}
		return this.get(discordId);
	}

	setLore(discordId, on) {
		this.db.prepare("UPDATE staff SET lore = ? WHERE discord_id = ? AND status = 'active'").run(on ? 1 : 0, discordId);
		return this.get(discordId);
	}

	remove(discordId, byId, reason) {
		const changed = this.db
			.prepare("UPDATE staff SET status = 'removed', removed_at = ?, removed_by = ?, removed_reason = ? WHERE discord_id = ? AND status = 'active'")
			.run(now(), byId ?? null, reason ?? null, discordId);
		return changed.changes > 0 ? this.get(discordId) : null;
	}

	// ---- trial reviews

	trialsDue() {
		return this.db
			.prepare("SELECT * FROM staff WHERE status = 'active' AND rank = 1 AND review_at IS NOT NULL AND review_at <= ? AND review_message_id IS NULL")
			.all(now());
	}

	setReviewMessage(discordId, messageId) {
		this.db.prepare("UPDATE staff SET review_message_id = ? WHERE discord_id = ?").run(messageId, discordId);
	}

	// another week as a trial
	extendTrial(discordId, days) {
		this.db
			.prepare("UPDATE staff SET review_at = ?, review_message_id = NULL WHERE discord_id = ? AND status = 'active' AND rank = 1")
			.run(now() + days * 86400, discordId);
		return this.get(discordId);
	}

	// ---- warnings (they run out after warningDays)

	warn(discordId, reason, byId) {
		const time = now();
		const result = this.db
			.prepare("INSERT INTO staff_warnings (discord_id, reason, by_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
			.run(discordId, reason, byId ?? null, time, time + this.warningDays * 86400);
		return this.db.prepare("SELECT * FROM staff_warnings WHERE id = ?").get(result.lastInsertRowid);
	}

	activeWarnings(discordId) {
		return this.db
			.prepare("SELECT * FROM staff_warnings WHERE discord_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY id")
			.all(discordId, now());
	}

	// over the limit: time to decide if they stay
	overLimit(discordId) {
		return this.activeWarnings(discordId).length > this.maxWarnings;
	}

	// takes back their newest warning (or the one with this id)
	revokeWarning(discordId, byId, id = null) {
		const warning = id
			? this.db.prepare("SELECT * FROM staff_warnings WHERE id = ? AND discord_id = ? AND revoked_at IS NULL").get(id, discordId)
			: this.activeWarnings(discordId).at(-1);
		if (!warning) {
			return null;
		}
		this.db.prepare("UPDATE staff_warnings SET revoked_at = ?, revoked_by = ? WHERE id = ?").run(now(), byId ?? null, warning.id);
		return warning;
	}

	// ---- removal flags (too many warnings)

	openFlag(discordId) {
		return this.db.prepare("SELECT * FROM staff_flags WHERE discord_id = ? AND status = 'open' LIMIT 1").get(discordId) ?? null;
	}

	flag(discordId) {
		const existing = this.openFlag(discordId);
		if (existing) {
			return { flag: existing, fresh: false };
		}
		const result = this.db.prepare("INSERT INTO staff_flags (discord_id, created_at) VALUES (?, ?)").run(discordId, now());
		return { flag: this.getFlag(result.lastInsertRowid), fresh: true };
	}

	getFlag(id) {
		return this.db.prepare("SELECT * FROM staff_flags WHERE id = ?").get(id) ?? null;
	}

	setFlagMessage(id, messageId) {
		this.db.prepare("UPDATE staff_flags SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	// status: removed / kept. null if someone already decided
	decideFlag(id, status, byId) {
		const changed = this.db
			.prepare("UPDATE staff_flags SET status = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'open'")
			.run(status, byId, now(), id);
		return changed.changes > 0 ? this.getFlag(id) : null;
	}

	// ---- time on duty. A "week" is the time since the last weekly report (its start time).

	week() {
		const row = this.db.prepare("SELECT value FROM settings WHERE key = 'staff_week'").get();
		if (row) {
			return Number(row.value);
		}
		const start = now();
		this.setWeek(start);
		return start;
	}

	setWeek(start) {
		this.db
			.prepare("INSERT INTO settings (key, value) VALUES ('staff_week', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
			.run(String(start));
	}

	// seconds on duty; a second report within the same span (two servers at once) doesn't count twice
	addTime(discordId, seconds) {
		const week = this.week();
		const time = now();
		const row = this.db.prepare("SELECT last_tick FROM staff_time WHERE discord_id = ? AND week = ?").get(discordId, week);
		const since = row?.last_tick ? time - row.last_tick : seconds;
		const counted = Math.max(0, Math.min(seconds, since));
		this.db
			.prepare(
				`INSERT INTO staff_time (discord_id, week, seconds, last_tick) VALUES (?, ?, ?, ?)
				ON CONFLICT(discord_id, week) DO UPDATE SET seconds = seconds + excluded.seconds, last_tick = excluded.last_tick`
			)
			.run(discordId, week, counted, time);
		return counted;
	}

	secondsThisWeek(discordId) {
		return this.db.prepare("SELECT seconds FROM staff_time WHERE discord_id = ? AND week = ?").get(discordId, this.week())?.seconds ?? 0;
	}

	totalSeconds(discordId) {
		return this.db.prepare("SELECT SUM(seconds) AS s FROM staff_time WHERE discord_id = ?").get(discordId).s ?? 0;
	}

	// everyone on the team with their time this week, most first
	weekBoard() {
		const week = this.week();
		return this.all()
			.map((member) => ({
				...member,
				seconds: this.db.prepare("SELECT seconds FROM staff_time WHERE discord_id = ? AND week = ?").get(member.discord_id, week)?.seconds ?? 0,
			}))
			.sort((a, b) => b.seconds - a.seconds || b.rank - a.rank);
	}

	// ---- events and voids

	noteEvent(operationId, discordId, role) {
		this.db
			.prepare(
				`INSERT INTO staff_events (operation_id, discord_id, role, at) VALUES (?, ?, ?, ?)
				ON CONFLICT(operation_id, discord_id) DO UPDATE SET role = CASE WHEN staff_events.role = 'host' THEN 'host' ELSE excluded.role END`
			)
			.run(operationId, discordId, role, now());
	}

	eventCounts(discordId, since = 0) {
		const row = this.db
			.prepare("SELECT SUM(role = 'host') AS hosted, SUM(role = 'present') AS present FROM staff_events WHERE discord_id = ? AND at >= ?")
			.get(discordId, since);
		return { hosted: row.hosted ?? 0, present: row.present ?? 0 };
	}

	noteVoid(discordId, ticketId, robloxId) {
		this.db.prepare("INSERT INTO staff_voids (discord_id, ticket_id, roblox_id, at) VALUES (?, ?, ?, ?)").run(discordId, ticketId ?? null, robloxId ?? null, now());
	}

	voidCount(discordId, since = 0) {
		return this.db.prepare("SELECT COUNT(*) AS n FROM staff_voids WHERE discord_id = ? AND at >= ?").get(discordId, since).n;
	}
}

module.exports = { Staff };
