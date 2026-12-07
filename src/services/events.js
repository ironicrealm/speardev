const { now } = require("../core/database");

// Events staff schedule on Discord (/event), and who's coming.
// RSVP status: "going", "maybe" or "no". reminded: 0 nothing sent, 1 the "soon" ping, 2 the "starting" ping.
const STATUSES = ["going", "maybe", "no"];

class Events {
	constructor(db) {
		this.db = db;
	}

	get(id) {
		return this.db.prepare("SELECT * FROM scheduled_events WHERE id = ?").get(id) ?? null;
	}

	create({ guildId, channelId, title, description, sector, image, startsAt, hostId, pingRoleId }) {
		const result = this.db
			.prepare(
				`INSERT INTO scheduled_events (guild_id, channel_id, title, description, sector, image, starts_at, host_id, ping_role_id, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.run(guildId, channelId, title, description ?? null, sector ?? null, image ?? null, startsAt, hostId, pingRoleId ?? null, now());
		return this.get(result.lastInsertRowid);
	}

	setMessage(id, messageId) {
		this.db.prepare("UPDATE scheduled_events SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	// pressing the same answer again takes it back. Returns the status they now have (or null)
	rsvp(eventId, discordId, status) {
		if (!STATUSES.includes(status)) {
			return null;
		}
		const current = this.db.prepare("SELECT status FROM event_rsvps WHERE event_id = ? AND discord_id = ?").get(eventId, discordId);
		if (current?.status === status) {
			this.db.prepare("DELETE FROM event_rsvps WHERE event_id = ? AND discord_id = ?").run(eventId, discordId);
			return null;
		}
		this.db
			.prepare(
				`INSERT INTO event_rsvps (event_id, discord_id, status, at) VALUES (?, ?, ?, ?)
				ON CONFLICT(event_id, discord_id) DO UPDATE SET status = excluded.status, at = excluded.at`
			)
			.run(eventId, discordId, status, now());
		return status;
	}

	// { going: [ids], maybe: [ids], no: [ids] } in the order people answered
	rsvps(eventId) {
		const out = { going: [], maybe: [], no: [] };
		for (const row of this.db.prepare("SELECT discord_id, status FROM event_rsvps WHERE event_id = ? ORDER BY at").all(eventId)) {
			out[row.status]?.push(row.discord_id);
		}
		return out;
	}

	cancel(id) {
		this.db.prepare("UPDATE scheduled_events SET cancelled = 1 WHERE id = ?").run(id);
		return this.get(id);
	}

	setReminded(id, stage) {
		this.db.prepare("UPDATE scheduled_events SET reminded = ? WHERE id = ?").run(stage, id);
	}

	close(id) {
		this.db.prepare("UPDATE scheduled_events SET closed = 1 WHERE id = ?").run(id);
	}

	// not cancelled, not closed yet (soonest first)
	open() {
		return this.db.prepare("SELECT * FROM scheduled_events WHERE cancelled = 0 AND closed = 0 ORDER BY starts_at").all();
	}
}

module.exports = { Events, STATUSES };
