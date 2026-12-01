const { now } = require("../core/database");

// Staff commands sent from Discord to the game (narrations, thoughts, kicks...).
// target: a server's jobId, "all" (every live server runs it once) or "any" (the first server to ask).
// Game servers pick them up when they poll and report back with command-done.

// how long a command waits for servers to pick it up
const LIFETIME = 120;

class GameCommands {
	constructor(db) {
		this.db = db;
	}

	queue({ kind, args = {}, target = "all", discordId, by, byId = null }) {
		const result = this.db
			.prepare("INSERT INTO game_commands (kind, args, target, discord_id, staff_name, staff_roblox, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
			.run(kind, JSON.stringify(args), target, discordId, by, byId, now());
		return this.get(result.lastInsertRowid);
	}

	get(id) {
		const row = this.db.prepare("SELECT * FROM game_commands WHERE id = ?").get(id);
		return row ? { ...row, args: JSON.parse(row.args || "{}") } : null;
	}

	// what this server should run now
	pendingFor(jobId) {
		if (typeof jobId !== "string" || jobId === "") {
			return [];
		}
		const rows = this.db
			.prepare(
				`SELECT * FROM game_commands c
				WHERE c.done_at IS NULL AND c.created_at >= ?
				AND (c.target = ? OR c.target = 'all' OR (c.target = 'any' AND (c.claimed_job IS NULL OR c.claimed_job = ?)))
				AND NOT EXISTS (SELECT 1 FROM game_command_runs r WHERE r.command_id = c.id AND r.job_id = ?)
				ORDER BY c.id`
			)
			.all(now() - LIFETIME, jobId, jobId, jobId);
		// "any": only the first server to ask gets it
		const claim = this.db.prepare("UPDATE game_commands SET claimed_job = ? WHERE id = ? AND claimed_job IS NULL");
		return rows
			.filter((row) => row.target !== "any" || row.claimed_job === jobId || claim.run(jobId, row.id).changes > 0)
			.map((row) => ({ ...row, args: JSON.parse(row.args || "{}") }));
	}

	// a server ran it; returns the command if this is the first report from that server
	finish(id, jobId, ok, result) {
		const command = this.get(id);
		if (!command) {
			return null;
		}
		const added = this.db
			.prepare("INSERT OR IGNORE INTO game_command_runs (command_id, job_id, ok, result, at) VALUES (?, ?, ?, ?, ?)")
			.run(id, jobId, ok ? 1 : 0, result ?? "", now());
		if (added.changes === 0) {
			return null;
		}
		// one server is all a targeted or "any" command needs
		if (command.target !== "all") {
			this.db.prepare("UPDATE game_commands SET done_at = ? WHERE id = ? AND done_at IS NULL").run(now(), id);
		}
		return this.get(id);
	}

	runs(id) {
		return this.db.prepare("SELECT * FROM game_command_runs WHERE command_id = ? ORDER BY at").all(id);
	}
}

module.exports = { GameCommands, LIFETIME };
