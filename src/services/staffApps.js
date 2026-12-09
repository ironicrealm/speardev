const { now } = require("../core/database");

// Staff applications. draft (first page filled in) -> pending -> approved / denied.
// Admins vote yes, Head / Vice decide.
class StaffApps {
	constructor(db, { cooldownDays = 14 } = {}) {
		this.db = db;
		this.cooldownDays = cooldownDays;
	}

	get(id) {
		const row = this.db.prepare("SELECT * FROM staff_apps WHERE id = ?").get(id);
		return row ? parse(row) : null;
	}

	isOpen() {
		return this.db.prepare("SELECT value FROM settings WHERE key = 'staff_apps_open'").get()?.value === "1";
	}

	setOpen(on) {
		this.db
			.prepare("INSERT INTO settings (key, value) VALUES ('staff_apps_open', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
			.run(on ? "1" : "0");
	}

	// why they can't apply right now (null if they can)
	blocked(discordId) {
		const pending = this.db.prepare("SELECT id FROM staff_apps WHERE discord_id = ? AND status = 'pending' LIMIT 1").get(discordId);
		if (pending) {
			return "Your staff application is still being looked at.";
		}
		const last = this.db
			.prepare("SELECT submitted_at FROM staff_apps WHERE discord_id = ? AND status IN ('denied', 'approved') ORDER BY id DESC LIMIT 1")
			.get(discordId);
		const until = last?.submitted_at ? last.submitted_at + this.cooldownDays * 86400 : 0;
		if (until > now()) {
			return `You can apply again <t:${until}:R>.`;
		}
		return null;
	}

	// the first page: kept as a draft until the second page comes in
	startDraft({ discordId, robloxId, robloxName, answers }) {
		this.db.prepare("DELETE FROM staff_apps WHERE discord_id = ? AND status = 'draft'").run(discordId);
		const result = this.db
			.prepare("INSERT INTO staff_apps (discord_id, roblox_id, roblox_name, answers, created_at) VALUES (?, ?, ?, ?, ?)")
			.run(discordId, robloxId ?? null, robloxName ?? null, JSON.stringify(answers), now());
		return this.get(result.lastInsertRowid);
	}

	// the second page: it's sent. null if the draft is gone or isn't theirs
	submit(id, discordId, answers) {
		const app = this.get(id);
		if (!app || app.status !== "draft" || app.discord_id !== discordId) {
			return null;
		}
		const all = { ...app.answers, ...answers };
		this.db.prepare("UPDATE staff_apps SET answers = ?, status = 'pending', submitted_at = ? WHERE id = ?").run(JSON.stringify(all), now(), id);
		return this.get(id);
	}

	setMessage(id, column, value) {
		const allowed = { review: "review_message_id", interview: "interview_channel_id" };
		this.db.prepare(`UPDATE staff_apps SET ${allowed[column]} = ? WHERE id = ?`).run(value, id);
	}

	// a yes vote (pressing again takes it back). null if it's already decided
	toggleVote(id, discordId) {
		const app = this.get(id);
		if (!app || app.status !== "pending") {
			return null;
		}
		const votes = app.votes.includes(discordId) ? app.votes.filter((v) => v !== discordId) : [...app.votes, discordId];
		this.db.prepare("UPDATE staff_apps SET votes = ? WHERE id = ?").run(JSON.stringify(votes), id);
		return this.get(id);
	}

	// status: approved / denied. null if someone already decided it
	decide(id, status, reviewerId, reason = null) {
		const changed = this.db
			.prepare("UPDATE staff_apps SET status = ?, reviewer_id = ?, reason = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
			.run(status, reviewerId, reason, now(), id);
		return changed.changes > 0 ? this.get(id) : null;
	}

	// approved but not in the staff server yet
	approvedFor(discordId) {
		const row = this.db.prepare("SELECT * FROM staff_apps WHERE discord_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 1").get(discordId);
		return row ? parse(row) : null;
	}
}

function parse(row) {
	return { ...row, answers: JSON.parse(row.answers), votes: JSON.parse(row.votes || "[]") };
}

module.exports = { StaffApps };
