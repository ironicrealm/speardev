const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

// Opens the database file and makes sure the tables exist
function open(file) {
	if (file !== ":memory:") {
		fs.mkdirSync(path.dirname(file), { recursive: true });
	}
	const db = new DatabaseSync(file);
	db.exec(`
		PRAGMA journal_mode = WAL;

		CREATE TABLE IF NOT EXISTS links (
			discord_id TEXT PRIMARY KEY,
			roblox_id INTEGER NOT NULL UNIQUE,
			roblox_name TEXT NOT NULL,
			linked_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS verifications (
			discord_id TEXT PRIMARY KEY,
			roblox_id INTEGER NOT NULL,
			roblox_name TEXT NOT NULL,
			code TEXT NOT NULL,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS waves (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			open INTEGER NOT NULL DEFAULT 1,
			opened_at INTEGER NOT NULL,
			closed_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS applications (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			wave_id INTEGER NOT NULL,
			discord_id TEXT NOT NULL,
			roblox_id INTEGER NOT NULL,
			roblox_name TEXT NOT NULL,
			roblox_created INTEGER,
			answers TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			reviewer_id TEXT,
			reason TEXT,
			review_message_id TEXT,
			group_status TEXT NOT NULL DEFAULT 'none',
			created_at INTEGER NOT NULL,
			decided_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS applications_discord ON applications (discord_id);
		CREATE INDEX IF NOT EXISTS applications_group ON applications (group_status);

		CREATE TABLE IF NOT EXISTS operations (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			job_id TEXT NOT NULL,
			place_id INTEGER NOT NULL,
			map TEXT NOT NULL,
			header TEXT,
			message TEXT,
			handler TEXT,
			deployed INTEGER NOT NULL DEFAULT 0,
			max_players INTEGER,
			started_at INTEGER NOT NULL,
			ended_at INTEGER,
			log_message_id TEXT,
			alert_message_id TEXT
		);

		CREATE INDEX IF NOT EXISTS operations_job ON operations (job_id);

		CREATE TABLE IF NOT EXISTS kia (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			operation_id INTEGER,
			roblox_id INTEGER NOT NULL,
			roblox_name TEXT NOT NULL,
			slot TEXT,
			cause TEXT,
			map TEXT,
			at INTEGER NOT NULL,
			restored INTEGER NOT NULL DEFAULT 0,
			message_id TEXT
		);

		CREATE INDEX IF NOT EXISTS kia_roblox ON kia (roblox_id);

		CREATE TABLE IF NOT EXISTS activity (
			roblox_id INTEGER PRIMARY KEY,
			last_seen INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS settings (
			key TEXT PRIMARY KEY,
			value TEXT
		);

		CREATE TABLE IF NOT EXISTS tickets (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			type TEXT NOT NULL,
			discord_id TEXT NOT NULL,
			roblox_id INTEGER,
			channel_id TEXT,
			message_id TEXT,
			answers TEXT NOT NULL,
			kia_id INTEGER,
			status TEXT NOT NULL DEFAULT 'open',
			claimed_by TEXT,
			closed_by TEXT,
			reason TEXT,
			created_at INTEGER NOT NULL,
			closed_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS tickets_user ON tickets (discord_id, status);

		CREATE TABLE IF NOT EXISTS actions (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			roblox_id INTEGER NOT NULL,
			kind TEXT NOT NULL,
			slot TEXT,
			since INTEGER,
			ticket_id INTEGER,
			created_at INTEGER NOT NULL,
			done_at INTEGER,
			result TEXT
		);

		CREATE INDEX IF NOT EXISTS actions_pending ON actions (roblox_id, done_at);

		CREATE TABLE IF NOT EXISTS bans (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			reason TEXT,
			banned_by TEXT,
			created_at INTEGER NOT NULL,
			lifted_at INTEGER,
			lifted_by TEXT
		);

		CREATE INDEX IF NOT EXISTS bans_user ON bans (discord_id, lifted_at);

		CREATE TABLE IF NOT EXISTS loas (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			roblox_id INTEGER,
			days INTEGER NOT NULL,
			reason TEXT,
			status TEXT NOT NULL DEFAULT 'pending',
			reviewer_id TEXT,
			deny_reason TEXT,
			review_message_id TEXT,
			created_at INTEGER NOT NULL,
			starts_at INTEGER,
			ends_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS loas_user ON loas (discord_id, status);

		CREATE TABLE IF NOT EXISTS activity_checks (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			channel_id TEXT NOT NULL,
			message_id TEXT,
			created_by TEXT NOT NULL,
			note TEXT,
			created_at INTEGER NOT NULL,
			ends_at INTEGER NOT NULL,
			status TEXT NOT NULL DEFAULT 'open',
			missing TEXT,
			review_message_id TEXT
		);

		CREATE TABLE IF NOT EXISTS activity_responses (
			check_id INTEGER NOT NULL,
			discord_id TEXT NOT NULL,
			at INTEGER NOT NULL,
			PRIMARY KEY (check_id, discord_id)
		);

		CREATE TABLE IF NOT EXISTS inactivity_warnings (
			roblox_id INTEGER PRIMARY KEY,
			baseline INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS attendance (
			operation_id INTEGER NOT NULL,
			roblox_id INTEGER NOT NULL,
			PRIMARY KEY (operation_id, roblox_id)
		);

		CREATE TABLE IF NOT EXISTS characters (
			roblox_id INTEGER PRIMARY KEY,
			username TEXT NOT NULL,
			name TEXT,
			alive INTEGER NOT NULL DEFAULT 0,
			squadron TEXT,
			data TEXT NOT NULL,
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS letters (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			from_roblox INTEGER NOT NULL,
			from_name TEXT NOT NULL,
			to_roblox INTEGER NOT NULL,
			to_name TEXT NOT NULL,
			body TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'waiting',
			created_at INTEGER NOT NULL,
			done_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS letters_to ON letters (to_roblox, status);

		CREATE TABLE IF NOT EXISTS requisitions (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			roblox_id INTEGER NOT NULL,
			name TEXT NOT NULL,
			squadron TEXT,
			kind TEXT NOT NULL,
			note TEXT,
			status TEXT NOT NULL DEFAULT 'pending',
			reviewer_id TEXT,
			reason TEXT,
			message_id TEXT,
			created_at INTEGER NOT NULL,
			decided_at INTEGER,
			delivered_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS requisitions_status ON requisitions (status);

		CREATE TABLE IF NOT EXISTS eye_requests (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			roblox_id INTEGER NOT NULL,
			username TEXT NOT NULL,
			character TEXT,
			image INTEGER NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			reviewer_id TEXT,
			note TEXT,
			message_id TEXT,
			created_at INTEGER NOT NULL,
			decided_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS callsign_requests (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			roblox_id INTEGER NOT NULL,
			username TEXT NOT NULL,
			character TEXT,
			squadron TEXT,
			level INTEGER,
			current TEXT,
			callsign TEXT NOT NULL,
			meaning TEXT,
			reason TEXT,
			origin TEXT,
			status TEXT NOT NULL DEFAULT 'pending',
			reviewer_id TEXT,
			note TEXT,
			message_id TEXT,
			created_at INTEGER NOT NULL,
			decided_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS game_commands (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			kind TEXT NOT NULL,
			args TEXT NOT NULL,
			target TEXT NOT NULL,
			discord_id TEXT NOT NULL,
			staff_name TEXT NOT NULL,
			staff_roblox INTEGER,
			claimed_job TEXT,
			created_at INTEGER NOT NULL,
			done_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS game_command_runs (
			command_id INTEGER NOT NULL,
			job_id TEXT NOT NULL,
			ok INTEGER NOT NULL,
			result TEXT,
			at INTEGER NOT NULL,
			PRIMARY KEY (command_id, job_id)
		);

		CREATE TABLE IF NOT EXISTS scheduled_events (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			guild_id TEXT NOT NULL,
			channel_id TEXT NOT NULL,
			message_id TEXT,
			title TEXT NOT NULL,
			description TEXT,
			sector TEXT,
			image TEXT,
			starts_at INTEGER NOT NULL,
			host_id TEXT NOT NULL,
			ping_role_id TEXT,
			reminded INTEGER NOT NULL DEFAULT 0,
			closed INTEGER NOT NULL DEFAULT 0,
			cancelled INTEGER NOT NULL DEFAULT 0,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS event_rsvps (
			event_id INTEGER NOT NULL,
			discord_id TEXT NOT NULL,
			status TEXT NOT NULL,
			at INTEGER NOT NULL,
			PRIMARY KEY (event_id, discord_id)
		);

		CREATE TABLE IF NOT EXISTS staff (
			discord_id TEXT PRIMARY KEY,
			rank INTEGER NOT NULL,
			lore INTEGER NOT NULL DEFAULT 0,
			status TEXT NOT NULL DEFAULT 'active',
			joined_at INTEGER NOT NULL,
			review_at INTEGER,
			review_message_id TEXT,
			added_by TEXT,
			removed_at INTEGER,
			removed_by TEXT,
			removed_reason TEXT
		);

		CREATE TABLE IF NOT EXISTS staff_warnings (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			reason TEXT NOT NULL,
			by_id TEXT,
			created_at INTEGER NOT NULL,
			expires_at INTEGER NOT NULL,
			revoked_at INTEGER,
			revoked_by TEXT
		);

		CREATE INDEX IF NOT EXISTS staff_warnings_user ON staff_warnings (discord_id);

		CREATE TABLE IF NOT EXISTS staff_flags (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'open',
			message_id TEXT,
			decided_by TEXT,
			created_at INTEGER NOT NULL,
			decided_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS staff_time (
			discord_id TEXT NOT NULL,
			week INTEGER NOT NULL,
			seconds INTEGER NOT NULL DEFAULT 0,
			last_tick INTEGER,
			PRIMARY KEY (discord_id, week)
		);

		CREATE TABLE IF NOT EXISTS staff_events (
			operation_id INTEGER NOT NULL,
			discord_id TEXT NOT NULL,
			role TEXT NOT NULL,
			at INTEGER NOT NULL,
			PRIMARY KEY (operation_id, discord_id)
		);

		CREATE TABLE IF NOT EXISTS staff_voids (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			ticket_id INTEGER,
			roblox_id INTEGER,
			at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS staff_apps (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			roblox_id INTEGER,
			roblox_name TEXT,
			answers TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'draft',
			votes TEXT NOT NULL DEFAULT '[]',
			reviewer_id TEXT,
			reason TEXT,
			review_message_id TEXT,
			interview_channel_id TEXT,
			created_at INTEGER NOT NULL,
			submitted_at INTEGER,
			decided_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS staff_apps_user ON staff_apps (discord_id, status);

		-- lore team applications. status: draft -> pending -> interview -> approved / denied
		CREATE TABLE IF NOT EXISTS lore_apps (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			roblox_id INTEGER,
			roblox_name TEXT,
			answers TEXT NOT NULL DEFAULT '{}',
			page INTEGER NOT NULL DEFAULT 0,
			status TEXT NOT NULL DEFAULT 'draft',
			reviewer_id TEXT,
			interviewer_id TEXT,
			reason TEXT,
			review_message_id TEXT,
			interview_message_id TEXT,
			called_at INTEGER,
			created_at INTEGER NOT NULL,
			submitted_at INTEGER,
			interview_at INTEGER,
			decided_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS lore_apps_user ON lore_apps (discord_id, status);

		-- staff points: every gain and spend (amount is negative for spends)
		CREATE TABLE IF NOT EXISTS staff_points (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			amount INTEGER NOT NULL,
			reason TEXT NOT NULL,
			by_id TEXT,
			at INTEGER NOT NULL
		);

		CREATE INDEX IF NOT EXISTS staff_points_user ON staff_points (discord_id, at);

		-- events staff ask to host. status: pending, accepted, changes (accepted with changes), denied
		CREATE TABLE IF NOT EXISTS staff_event_requests (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			title TEXT NOT NULL,
			about TEXT NOT NULL,
			needs TEXT,
			status TEXT NOT NULL DEFAULT 'pending',
			decided_by TEXT,
			note TEXT,
			message_id TEXT,
			board_message_id TEXT,
			created_at INTEGER NOT NULL,
			decided_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS staff_event_requests_user ON staff_event_requests (discord_id, status);

		-- /hosting posts. status: open, ended
		CREATE TABLE IF NOT EXISTS staff_hosting (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			request_id INTEGER,
			title TEXT NOT NULL,
			details TEXT,
			message_id TEXT,
			status TEXT NOT NULL DEFAULT 'open',
			created_at INTEGER NOT NULL,
			ended_at INTEGER
		);

		-- staff asking to help host. status: pending, allowed, denied
		CREATE TABLE IF NOT EXISTS staff_hosting_helpers (
			hosting_id INTEGER NOT NULL,
			discord_id TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			message_id TEXT,
			decided_by TEXT,
			at INTEGER NOT NULL,
			PRIMARY KEY (hosting_id, discord_id)
		);

		-- what staff bought in the shop. status: queued (waiting for the game), done, failed, requested, refunded
		CREATE TABLE IF NOT EXISTS staff_purchases (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			discord_id TEXT NOT NULL,
			item TEXT NOT NULL,
			cost INTEGER NOT NULL,
			status TEXT NOT NULL,
			action_id INTEGER,
			note TEXT,
			handled_by TEXT,
			at INTEGER NOT NULL,
			done_at INTEGER
		);

		CREATE INDEX IF NOT EXISTS staff_purchases_user ON staff_purchases (discord_id, item, at);

		CREATE TABLE IF NOT EXISTS maps (
			place_id INTEGER PRIMARY KEY,
			name TEXT NOT NULL,
			scan TEXT,
			roads TEXT,
			sectors TEXT,
			message_id TEXT,
			updated_at INTEGER NOT NULL
		);
	`);
	// columns added after the first release
	addColumn(db, "kia", "memorial_message_id TEXT");
	addColumn(db, "actions", "data TEXT");
	addColumn(db, "requisitions", "items TEXT");
	addColumn(db, "requisitions", "wanted TEXT");
	addColumn(db, "operations", "host_roblox INTEGER");
	// what became of them: Wreck (still out there), Recovered (tags brought home), MIA
	addColumn(db, "kia", "remains TEXT");
	addColumn(db, "kia", "remains_by TEXT");
	// for the website's memorial: who they were in game, and their squadron
	addColumn(db, "kia", "character TEXT");
	addColumn(db, "kia", "squadron TEXT");
	return db;
}

function addColumn(db, table, definition) {
	try {
		db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
	} catch {
		// already there
	}
}

function now() {
	return Math.floor(Date.now() / 1000);
}

module.exports = { open, now };
