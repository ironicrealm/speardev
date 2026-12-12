const { now } = require("../core/database");

// Lore team applications. draft (pages coming in) -> pending -> interview -> approved / denied.
// The Head, Vice Heads and the lore team move them along.
class LoreApps {
	constructor(db, { cooldownDays = 14, pages = 3 } = {}) {
		this.db = db;
		this.cooldownDays = cooldownDays;
		this.pages = pages;
	}

	get(id) {
		const row = this.db.prepare("SELECT * FROM lore_apps WHERE id = ?").get(id);
		return row ? parse(row) : null;
	}

	isOpen() {
		return this.db.prepare("SELECT value FROM settings WHERE key = 'lore_apps_open'").get()?.value === "1";
	}

	setOpen(on) {
		this.db
			.prepare("INSERT INTO settings (key, value) VALUES ('lore_apps_open', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
			.run(on ? "1" : "0");
	}

	// why they can't apply right now (null if they can)
	blocked(discordId) {
		const open = this.db.prepare("SELECT id FROM lore_apps WHERE discord_id = ? AND status IN ('pending', 'interview') LIMIT 1").get(discordId);
		if (open) {
			return "Your lore team application is still going.";
		}
		const last = this.db
			.prepare("SELECT decided_at FROM lore_apps WHERE discord_id = ? AND status = 'denied' ORDER BY id DESC LIMIT 1")
			.get(discordId);
		const until = last?.decided_at ? last.decided_at + this.cooldownDays * 86400 : 0;
		if (until > now()) {
			return `You can apply again <t:${until}:R>.`;
		}
		return null;
	}

	// the first page starts a fresh draft
	start({ discordId, robloxId, robloxName, answers }) {
		this.db.prepare("DELETE FROM lore_apps WHERE discord_id = ? AND status = 'draft'").run(discordId);
		const result = this.db
			.prepare("INSERT INTO lore_apps (discord_id, roblox_id, roblox_name, answers, page, created_at) VALUES (?, ?, ?, ?, 1, ?)")
			.run(discordId, robloxId ?? null, robloxName ?? null, JSON.stringify(answers), now());
		return this.get(result.lastInsertRowid);
	}

	// the next page. The last one sends it. null if the draft is gone, isn't theirs or the page is wrong
	addPage(id, discordId, page, answers) {
		const app = this.get(id);
		if (!app || app.status !== "draft" || app.discord_id !== discordId || page !== app.page + 1) {
			return null;
		}
		const all = { ...app.answers, ...answers };
		if (page >= this.pages) {
			this.db.prepare("UPDATE lore_apps SET answers = ?, page = ?, status = 'pending', submitted_at = ? WHERE id = ?").run(JSON.stringify(all), page, now(), id);
		} else {
			this.db.prepare("UPDATE lore_apps SET answers = ?, page = ? WHERE id = ?").run(JSON.stringify(all), page, id);
		}
		return this.get(id);
	}

	setMessage(id, column, value) {
		const allowed = { review: "review_message_id", interview: "interview_message_id" };
		this.db.prepare(`UPDATE lore_apps SET ${allowed[column]} = ? WHERE id = ?`).run(value, id);
	}

	// through to the interview. null if it's not waiting for that
	toInterview(id, reviewerId) {
		const changed = this.db
			.prepare("UPDATE lore_apps SET status = 'interview', reviewer_id = ?, interview_at = ? WHERE id = ? AND status = 'pending'")
			.run(reviewerId, now(), id);
		return changed.changes > 0 ? this.get(id) : null;
	}

	called(id, byId) {
		this.db.prepare("UPDATE lore_apps SET called_at = ?, interviewer_id = ? WHERE id = ?").run(now(), byId, id);
		return this.get(id);
	}

	// approved (after the interview) or denied (any time before). null if someone already decided it
	decide(id, status, byId, reason = null) {
		const from = status === "approved" ? ["interview"] : ["pending", "interview"];
		const changed = this.db
			.prepare(
				`UPDATE lore_apps SET status = ?, interviewer_id = COALESCE(interviewer_id, ?), reviewer_id = COALESCE(reviewer_id, ?), reason = ?, decided_at = ?
				WHERE id = ? AND status IN (${from.map(() => "?").join(", ")})`
			)
			.run(status, byId, byId, reason, now(), id, ...from);
		return changed.changes > 0 ? this.get(id) : null;
	}

	// everyone waiting for their interview
	candidates() {
		return this.db.prepare("SELECT * FROM lore_apps WHERE status = 'interview' ORDER BY interview_at").all().map(parse);
	}
}

function parse(row) {
	return { ...row, answers: JSON.parse(row.answers || "{}") };
}

module.exports = { LoreApps };
