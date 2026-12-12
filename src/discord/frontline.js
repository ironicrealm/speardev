const config = require("../config");
const ui = require("./bridgeUi");
const { render } = require("../render/map");
const board = require("../render/servers");
const { cleanPositions } = require("../services/maps");

// The front line channel: a live servers message and one map per sector.
// Servers check in every 30 seconds; ones that stop are dropped.

function createFrontline(ctx) {
	const { client, db, maps, operations } = ctx;
	const servers = new Map();
	let refreshing = Promise.resolve();
	let queued = false;
	let lastBoard = null;

	function setting(key) {
		return db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
	}

	function setSetting(key, value) {
		db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(key, value);
	}

	async function channel() {
		return client.channels.fetch(config.Channels.Frontline);
	}

	// edits the one live servers message (or posts it the first time)
	async function writeServers() {
		const list = [...servers.values()].sort((a, b) => a.map.localeCompare(b.map));
		const rows = list.map((s) => board.rowOf(s, operations.active(s.jobId)));
		// nothing you'd see changed: leave the message alone
		const signature = JSON.stringify(rows);
		if (signature === lastBoard) {
			return;
		}
		const payload = ui.serversCard(board.render(rows));
		const frontline = await channel();
		const id = setting("frontline_servers");
		if (id) {
			try {
				const message = await frontline.messages.fetch(id);
				await message.edit(payload);
				lastBoard = signature;
				return;
			} catch {
				// deleted: post a new one
			}
		}
		const message = await frontline.send(payload);
		setSetting("frontline_servers", message.id);
		lastBoard = signature;
	}

	// many servers checking in at once only edit the message once
	function refresh() {
		if (queued) {
			return refreshing;
		}
		queued = true;
		refreshing = refreshing
			.then(() => new Promise((resolve) => setTimeout(resolve, 2000)))
			.then(() => {
				queued = false;
				return writeServers();
			})
			.catch((error) => console.warn(`[Frontline] ${error.message}`));
		return refreshing;
	}

	function prune() {
		const cutoff = Date.now() - config.ServerTimeout * 1000;
		let removed = false;
		for (const [jobId, s] of servers) {
			if (s.seen < cutoff) {
				servers.delete(jobId);
				removed = true;
			}
		}
		if (removed) {
			refresh();
		}
	}

	async function drawMap(placeId) {
		const map = maps.get(placeId);
		if (!map?.scan) {
			return false;
		}
		const payload = ui.mapCard(render({ ...map, name: map.name, updatedAt: map.updated_at }));
		const frontline = await channel();
		if (map.message_id) {
			try {
				const message = await frontline.messages.fetch(map.message_id);
				await message.edit(payload);
				return true;
			} catch {
				// deleted: post a new one
			}
		}
		const message = await frontline.send(payload);
		maps.setMessage(placeId, message.id);
		return true;
	}

	// the map of one server, with a dot for each player in it
	function whereImage(jobId) {
		const live = servers.get(jobId);
		const map = live && maps.get(live.placeId);
		if (!map?.scan) {
			return null;
		}
		return render({ ...map, name: map.name, updatedAt: Math.floor(live.seen / 1000), markers: live.positions });
	}

	return {
		servers,
		whereImage,

		start() {
			setInterval(prune, 15 * 1000);
			// a fresh start: empty until servers check in
			refresh();
		},

		checkIn(where, body) {
			servers.set(where.jobId, {
				jobId: where.jobId,
				placeId: where.placeId,
				map: where.map,
				players: where.players,
				maxPlayers: where.maxPlayers,
				weather: typeof body.weather === "string" ? body.weather.slice(0, 30) : null,
				hour: typeof body.hour === "number" ? body.hour : null,
				positions: cleanPositions(body.positions),
				seen: Date.now(),
			});
			return refresh();
		},

		// just the players moving (every few seconds, for the website's live map)
		move(where, positions) {
			const live = servers.get(where.jobId);
			if (!live) {
				return false;
			}
			live.positions = cleanPositions(positions);
			live.moved = Date.now();
			live.seen = Date.now();
			return true;
		},

		close(jobId) {
			if (servers.delete(jobId)) {
				return refresh();
			}
			return null;
		},

		drawMap,
		refresh,
	};
}

module.exports = { createFrontline };
