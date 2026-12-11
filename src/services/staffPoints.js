const { now } = require("../core/database");

// Staff points: earned for tickets, time on duty and events (or given by Head / Vice), spent in the shop.
class StaffPoints {
	constructor(db) {
		this.db = db;
	}

	// all of it or none of it
	atomic(fn) {
		this.db.exec("BEGIN");
		try {
			const result = fn();
			this.db.exec("COMMIT");
			return result;
		} catch (error) {
			this.db.exec("ROLLBACK");
			throw error;
		}
	}

	balance(discordId) {
		return this.db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM staff_points WHERE discord_id = ?").get(discordId).n;
	}

	add(discordId, amount, reason, byId = null) {
		const whole = Math.trunc(Number(amount) || 0);
		if (whole === 0) {
			return this.balance(discordId);
		}
		this.db.prepare("INSERT INTO staff_points (discord_id, amount, reason, by_id, at) VALUES (?, ?, ?, ?, ?)").run(discordId, whole, reason, byId, now());
		return this.balance(discordId);
	}

	// takes points away, never below zero. Returns how many were taken
	take(discordId, amount, reason, byId = null) {
		const taken = Math.min(Math.max(0, Math.trunc(amount)), this.balance(discordId));
		if (taken > 0) {
			this.add(discordId, -taken, reason, byId);
		}
		return taken;
	}

	history(discordId, limit = 10) {
		return this.db.prepare("SELECT * FROM staff_points WHERE discord_id = ? ORDER BY id DESC LIMIT ?").all(discordId, limit);
	}

	earnedSince(discordId, since) {
		return this.db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM staff_points WHERE discord_id = ? AND amount > 0 AND at >= ?").get(discordId, since).n;
	}

	// ---- purchases

	// how many of this item they bought since then (refunds don't count)
	bought(discordId, item, since = 0) {
		return this.db
			.prepare("SELECT COUNT(*) AS n FROM staff_purchases WHERE discord_id = ? AND item = ? AND at >= ? AND status != 'refunded'")
			.get(discordId, item, since).n;
	}

	// Pays for it and records the purchase in one go. null if they can't afford it
	buy(discordId, item) {
		return this.atomic(() => {
			if (this.balance(discordId) < item.Price) {
				return null;
			}
			const time = now();
			const status = item.Request ? "requested" : "queued";
			const result = this.db
				.prepare("INSERT INTO staff_purchases (discord_id, item, cost, status, at) VALUES (?, ?, ?, ?, ?)")
				.run(discordId, item.Id, item.Price, status, time);
			this.db
				.prepare("INSERT INTO staff_points (discord_id, amount, reason, by_id, at) VALUES (?, ?, ?, NULL, ?)")
				.run(discordId, -item.Price, `Bought: ${item.Name}`, time);
			return this.purchase(result.lastInsertRowid);
		});
	}

	purchase(id) {
		return this.db.prepare("SELECT * FROM staff_purchases WHERE id = ?").get(id) ?? null;
	}

	purchaseForAction(actionId) {
		return this.db.prepare("SELECT * FROM staff_purchases WHERE action_id = ?").get(actionId) ?? null;
	}

	setAction(id, actionId) {
		this.db.prepare("UPDATE staff_purchases SET action_id = ? WHERE id = ?").run(actionId, id);
	}

	// queued / requested -> done or failed. null if it was already settled
	settle(id, status, byId = null, note = null) {
		const changed = this.db
			.prepare("UPDATE staff_purchases SET status = ?, handled_by = ?, note = ?, done_at = ? WHERE id = ? AND status IN ('queued', 'requested')")
			.run(status, byId, note, now(), id);
		return changed.changes > 0 ? this.purchase(id) : null;
	}

	// gives the points back (a failed delivery, or a request turned down)
	refund(id, byId = null, note = null) {
		return this.atomic(() => {
			const purchase = this.settle(id, "refunded", byId, note);
			if (purchase) {
				this.db
					.prepare("INSERT INTO staff_points (discord_id, amount, reason, by_id, at) VALUES (?, ?, ?, ?, ?)")
					.run(purchase.discord_id, purchase.cost, `Refund #${purchase.id}`, byId, now());
			}
			return purchase;
		});
	}

	pending(discordId) {
		return this.db.prepare("SELECT * FROM staff_purchases WHERE discord_id = ? AND status IN ('queued', 'requested') ORDER BY id").all(discordId);
	}
}

module.exports = { StaffPoints };
