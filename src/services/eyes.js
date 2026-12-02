const { now } = require("../core/database");

// Custom eye requests from Spearhead +++ supporters: pending -> approved / denied. The game hears
// the answer through an action (kind "eyes" or "eyes-deny") the next time they're on.
class Eyes {
	constructor(db) {
		this.db = db;
	}

	get(id) {
		return this.db.prepare("SELECT * FROM eye_requests WHERE id = ?").get(id) ?? null;
	}

	pendingFor(robloxId) {
		return this.db.prepare("SELECT * FROM eye_requests WHERE roblox_id = ? AND status = 'pending' LIMIT 1").get(robloxId) ?? null;
	}

	file({ robloxId, username, character, image }) {
		const result = this.db
			.prepare("INSERT INTO eye_requests (roblox_id, username, character, image, created_at) VALUES (?, ?, ?, ?, ?)")
			.run(robloxId, username, character ?? null, image, now());
		return this.get(result.lastInsertRowid);
	}

	setMessage(id, messageId) {
		this.db.prepare("UPDATE eye_requests SET message_id = ? WHERE id = ?").run(messageId, id);
	}

	// null if someone already decided it
	decide(id, status, reviewerId, note = null) {
		const result = this.db
			.prepare("UPDATE eye_requests SET status = ?, reviewer_id = ?, note = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
			.run(status, reviewerId, note, now(), id);
		return result.changes > 0 ? this.get(id) : null;
	}
}

// a picture of the image for the embed (Roblox's thumbnail service)
async function imageUrl(image, fetch = globalThis.fetch) {
	try {
		const response = await fetch(`https://thumbnails.roblox.com/v1/assets?assetIds=${image}&returnPolicy=PlaceHolder&size=420x420&format=Png&isCircular=false`);
		const data = await response.json();
		return data?.data?.[0]?.imageUrl ?? null;
	} catch {
		return null;
	}
}

module.exports = { Eyes, imageUrl };
