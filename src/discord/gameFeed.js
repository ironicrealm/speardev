const config = require("../config");
const ui = require("./ui");
const ticketUi = require("./ticketUi");
const bridgeUi = require("./bridgeUi");
const { dm, log, logTo } = require("./helpers");
const { syncNickname } = require("./nicknames");
const { syncRoles } = require("./autoRoles");
const team = require("./staffTeam");
const shop = require("./staffShop");
const guide = require("./commandGuide");
const squads = require("./squads");
const quota = require("./quota");

// Turns what happens in the game into Discord posts:
// deaths -> PD log + timeout, revives -> "link restored", alerts -> deployment post, last seen -> activity,
// reports -> the after action report under the PD log,
// characters -> /me and nicknames, servers -> the live list, map/sectors -> the front line,
// and back to the game through poll: voided deaths, letters and requisition crates.

function text(value, max) {
	return typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, max) : null;
}

function number(value) {
	return typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : null;
}

function idList(value) {
	return Array.isArray(value) ? value.filter((id) => Number.isInteger(id)).slice(0, 200) : [];
}

// { "userId": joinedAt } from the game, only for players in the server
function sessionsOf(value, userIds) {
	const out = {};
	if (!value || typeof value !== "object") {
		return out;
	}
	for (const id of userIds) {
		const joined = number(value[String(id)]);
		if (joined) {
			out[id] = joined;
		}
	}
	return out;
}

const STATES = new Set(["Ours", "Contested", "Legion", "Unknown"]);

function cleanSectors(list) {
	if (!Array.isArray(list)) {
		return [];
	}
	return list
		.filter((s) => s && typeof s.Name === "string" && STATES.has(s.State) && [s.X1, s.Z1, s.X2, s.Z2].every((v) => typeof v === "number" && Number.isFinite(v)))
		.slice(0, 40)
		.map((s) => ({ Name: s.Name.slice(0, 24), State: s.State, X1: s.X1, Z1: s.Z1, X2: s.X2, Z2: s.Z2 }));
}

function cleanRoads(list) {
	if (!Array.isArray(list)) {
		return [];
	}
	return list
		.slice(0, 100)
		.map((road) => (Array.isArray(road) ? road.filter((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v))).slice(0, 500) : []))
		.filter((road) => road.length > 1);
}

function server(body) {
	const jobId = text(body.jobId, 100);
	const placeId = number(body.placeId);
	if (!jobId || !placeId) {
		throw new Error("missing jobId / placeId");
	}
	return {
		jobId,
		placeId,
		map: text(body.map, 80) || "Unknown sector",
		players: number(body.players),
		maxPlayers: number(body.maxPlayers),
	};
}

function createGameFeed(ctx) {
	const { client, operations, links, actions, db, characters, letters, requisitions, maps, frontline, gameCommands, callsigns, boards } = ctx;
	const chains = new Map();

	// Runs updates to the same Discord message one after another, so edits never clash
	function serial(key, task) {
		const next = (chains.get(key) || Promise.resolve()).then(task, task);
		chains.set(
			key,
			next.catch(() => {})
		);
		return next;
	}

	async function channel(id) {
		return client.channels.fetch(id);
	}

	function refreshLog(operationId) {
		return serial(`op:${operationId}`, async () => {
			const operation = operations.get(operationId);
			const payload = ui.pdLog(operation, operations.kiaFor(operationId));
			const logs = await channel(config.Channels.PdLogs);
			if (operation.log_message_id) {
				const message = await logs.messages.fetch(operation.log_message_id);
				await message.edit(payload);
			} else {
				const message = await logs.send(payload);
				operations.setMessage(operationId, "log", message.id);
			}
		});
	}

	// Times them out (or lifts it with null) in every Discord server the bot is in
	async function timeoutEverywhere(robloxId, milliseconds, reason) {
		const link = links.getByRoblox(robloxId);
		if (!link) {
			return 0;
		}
		let count = 0;
		for (const guild of client.guilds.cache.values()) {
			try {
				const member = await guild.members.fetch(link.discord_id);
				await member.timeout(milliseconds, reason);
				count += 1;
			} catch {
				// not in that server, or ranked above the bot
			}
		}
		return count;
	}

	// Event over: grey out the alert (no Deploy button) and reply to it so nobody joins by mistake
	function closeAlert(operationId) {
		return serial(`alert:${operationId}`, async () => {
			const operation = operations.get(operationId);
			if (!operation?.alert_message_id) {
				return;
			}
			const alerts = await channel(config.Channels.Alerts);
			const alert = await alerts.messages.fetch(operation.alert_message_id);
			await alert.edit(ui.alertMessage(operation, null));
			const guildId = alerts.guildId ?? alerts.guild?.id;
			const logUrl =
				operation.log_message_id && guildId
					? `https://discord.com/channels/${guildId}/${config.Channels.PdLogs}/${operation.log_message_id}`
					: null;
			await alerts.send({
				...ui.linkEnded(operation, operations.kiaFor(operationId), logUrl),
				reply: { messageReference: operation.alert_message_id, failIfNotExists: false },
			});
		});
	}

	// When their service started: accepted into Spearhead, or else when they linked
	function servedSince(robloxId) {
		const accepted = db
			.prepare("SELECT decided_at FROM applications WHERE roblox_id = ? AND status = 'accepted' ORDER BY id DESC LIMIT 1")
			.get(robloxId);
		return accepted?.decided_at ?? links.getByRoblox(robloxId)?.linked_at ?? null;
	}

	async function memorialPayload(kia, operation, squadron = null) {
		return ticketUi.memorial({
			kia,
			operation,
			squadron: squadron ?? characters.squadronOf(kia.roblox_id),
			avatar: await ctx.roblox.getHeadshot(kia.roblox_id),
			servedSince: servedSince(kia.roblox_id),
			events: operations.eventsAttended(kia.roblox_id),
		});
	}

	async function postMemorial(kia, operation, squadron = null) {
		if (!config.Channels.Memorial) {
			return;
		}
		try {
			const wall = await channel(config.Channels.Memorial);
			const message = await wall.send(await memorialPayload(kia, operation, squadron));
			operations.setMemorial(kia.id, message.id);
		} catch (error) {
			console.warn(`[Memorial] ${error.message}`);
		}
	}

	// the memorial card again, after something changed (the wreck, the tags)
	async function refreshMemorial(kia) {
		if (!kia.memorial_message_id) {
			return false;
		}
		try {
			const wall = await channel(config.Channels.Memorial);
			const message = await wall.messages.fetch(kia.memorial_message_id);
			await message.edit(await memorialPayload(kia, kia.operation_id ? operations.get(kia.operation_id) : null));
			return true;
		} catch (error) {
			console.warn(`[Memorial] ${error.message}`);
			return false;
		}
	}

	async function removeMemorial(kia) {
		if (!kia.memorial_message_id) {
			return;
		}
		try {
			const wall = await channel(config.Channels.Memorial);
			const message = await wall.messages.fetch(kia.memorial_message_id);
			await message.delete();
		} catch (error) {
			console.warn(`[Memorial] ${error.message}`);
		}
	}

	async function refreshRequisition(req) {
		if (!req.message_id) {
			return;
		}
		try {
			const requests = await channel(config.Channels.Requisitions);
			const message = await requests.messages.fetch(req.message_id);
			await message.edit(bridgeUi.requisitionCard(req));
		} catch (error) {
			console.warn(`[Requisition] ${error.message}`);
		}
	}

	async function pingRoleId() {
		if (!config.AlertPingRole) {
			return null;
		}
		const alerts = await channel(config.Channels.Alerts);
		const role = alerts.guild?.roles.cache.find((r) => r.name === config.AlertPingRole);
		return role?.id ?? null;
	}

	return {
		async death(body) {
			const where = server(body);
			const robloxId = number(body.userId);
			if (!robloxId) {
				throw new Error("missing userId");
			}
			const operation = operations.active(where.jobId);
			if (operation) {
				operations.notePlayers(operation.id, where.players);
				operations.attend(operation.id, [robloxId]);
			}
			const kia = operations.addKia({
				operationId: operation?.id,
				robloxId,
				robloxName: text(body.name, 40) || links.getByRoblox(robloxId)?.roblox_name || String(robloxId),
				slot: text(body.slot, 30),
				cause: text(body.cause, 40),
				map: where.map,
				// the character's name (older games only sent the username), from the last snapshot if missing
				character: text(body.character, 60) || characters.get(robloxId)?.data?.lastName || null,
				squadron: text(body.squadron, 40) || characters.squadronOf(robloxId),
			});
			if (operation) {
				await refreshLog(operation.id);
			} else {
				const logs = await channel(config.Channels.PdLogs);
				const message = await logs.send(ui.kiaSolo(kia));
				operations.setKiaMessage(kia.id, message.id);
			}
			const timedOut = await timeoutEverywhere(robloxId, config.DeathTimeout * 1000, "KIA");
			await postMemorial(kia, operation, text(body.squadron, 40) || null);
			return { event: operation?.id ?? null, timedOut };
		},

		async revive(body) {
			const robloxId = number(body.userId);
			if (!robloxId) {
				throw new Error("missing userId");
			}
			const kia = operations.restore(robloxId);
			await timeoutEverywhere(robloxId, null, "Link restored");
			if (!kia) {
				return { found: false };
			}
			await removeMemorial(kia);
			if (kia.operation_id) {
				await refreshLog(kia.operation_id);
			} else if (kia.message_id) {
				await serial(`kia:${kia.id}`, async () => {
					const logs = await channel(config.Channels.PdLogs);
					const message = await logs.messages.fetch(kia.message_id);
					await message.edit(ui.kiaSolo(kia));
				});
			}
			return { found: true };
		},

		async alert(body) {
			const where = server(body);
			const header = text(body.header, 200);
			if (!header) {
				throw new Error("missing header");
			}
			const { operation, previous } = operations.start({
				...where,
				header,
				message: text(body.message, 1500) || "",
				handler: text(body.handler, 40),
				hostRoblox: number(body.hostId),
			});
			operations.attend(operation.id, idList(body.userIds));
			if (previous) {
				await refreshLog(previous.id);
				await closeAlert(previous.id);
			}
			const alerts = await channel(config.Channels.Alerts);
			const message = await alerts.send(ui.alertMessage(operation, await pingRoleId()));
			operations.setMessage(operation.id, "alert", message.id);
			await refreshLog(operation.id);
			return { event: operation.id };
		},

		async "event-end"(body) {
			const where = server(body);
			const running = operations.active(where.jobId);
			if (running) {
				operations.attend(running.id, idList(body.userIds));
			}
			const operation = operations.end(where.jobId);
			if (!operation) {
				return { ended: false };
			}
			await refreshLog(operation.id);
			await closeAlert(operation.id);
			// the staff event log: who hosted, which staff were there at the end
			await team.eventEnded(ctx, operation, idList(body.staffIds)).catch((error) => console.warn(`[Staff] Event log: ${error.message}`));
			return { ended: true, event: operation.id };
		},

		// Someone joined: are they staff, and what rank (the game gives them their permissions)
		async staff(body) {
			const robloxId = number(body.userId);
			if (!robloxId) {
				throw new Error("missing userId");
			}
			return team.gameRank(ctx, robloxId);
		},

		// A pilot's Juggernaut wreck: still out there, tags recovered, or missing in action
		async wreck(body) {
			const robloxId = number(body.userId);
			const status = ["Wreck", "Recovered", "MIA"].includes(body.status) ? body.status : null;
			if (!robloxId || !status) {
				throw new Error("missing userId or status");
			}
			// the wreck lasts three days, so the death is at most a few days old
			const kia = operations.latestKia(robloxId, 5 * 86400);
			if (!kia) {
				return { found: false };
			}
			// recovered or missing is final; a later "Wreck" doesn't undo it
			if (status === "Wreck" && kia.remains && kia.remains !== "Wreck") {
				return { found: true, updated: false };
			}
			const updated = operations.setRemains(kia.id, status, status === "Recovered" ? text(body.by, 30) : null);
			return { found: true, updated: await refreshMemorial(updated) };
		},

		// The Capital's requisitions: the live board (each server sends it every few minutes)
		async quota(body) {
			return { board: await quota.board(ctx, body) };
		},

		// A requisition ran out: met, or missed (and Fido's refills are locked)
		async quotaended(body) {
			return { posted: await quota.ended(ctx, body) };
		},

		// A squadron log line (joins, kicks, promotions, the fallen)
		async squadlog(body) {
			await squads.log(ctx, text(body.squadron, 40), text(body.text, 500));
			return {};
		},

		// Every squadron's numbers (each server sends it every few minutes)
		async squads(body) {
			return { squads: await squads.summary(ctx, body.squads) };
		},

		// A server's admin commands, for the command guide in the staff server
		async commands(body) {
			return { commands: guide.setGame(ctx, body.commands, ctx.slashCommands ?? []) };
		},

		// Staff on the Staff slot (and not idle) in this server for the last stretch
		async duty(body) {
			server(body);
			return { counted: team.duty(ctx, idList(body.staffIds), number(body.seconds) ?? 0) };
		},

		// The host's after action report, sent just before the event ends
		async report(body) {
			const where = server(body);
			const operation = operations.active(where.jobId);
			const logs = await channel(config.Channels.PdLogs);
			const payload = ui.afterAction(operation, body);
			const message = await logs.send(
				operation?.log_message_id
					? { ...payload, reply: { messageReference: operation.log_message_id, failIfNotExists: false } }
					: payload
			);
			return { event: operation?.id ?? null, message: message.id };
		},

		async seen(body) {
			const robloxId = number(body.userId);
			if (!robloxId) {
				throw new Error("missing userId");
			}
			operations.seen(robloxId);
			const jobId = text(body.jobId, 100);
			const operation = jobId ? operations.active(jobId) : null;
			if (operation) {
				operations.notePlayers(operation.id, number(body.players));
				operations.attend(operation.id, [robloxId]);
			}
			return {};
		},

		// Game servers ask every few seconds: anything to do for my players?
		async poll(body) {
			const userIds = idList(body.userIds);
			// the main menu can only revive: anything else waits for a game server
			const menu = config.Game.MenuPlaceIds.includes(number(body.placeId));
			const pending = actions.pendingFor(userIds, menu ? ["void", "staff"] : null);
			// letters only to the character they were written to
			const mail = [];
			for (const letter of letters.ready(sessionsOf(body.sessions, userIds))) {
				const current = characters.get(letter.to_roblox);
				if (current?.alive && current.name === letter.to_name) {
					mail.push({ id: letter.id, userId: letter.to_roblox, fromUserId: letter.from_roblox, from: letter.from_name, text: letter.body, at: letter.created_at });
				}
			}
			const supplies = requisitions.ready(userIds, (squadron) => characters.membersOf(squadron));
			// staff commands sent from Discord with /game
			const commands = gameCommands ? gameCommands.pendingFor(text(body.jobId, 100)) : [];
			return {
				actions: pending.map((a) => ({ id: a.id, userId: a.roblox_id, kind: a.kind, slot: a.slot, since: a.since, data: a.data ? JSON.parse(a.data) : null })),
				letters: mail,
				supplies: supplies.map((r) => ({ id: r.id, kind: r.kind, items: r.items ?? null, userIds: r.present })),
				commands: commands.map((c) => ({ id: c.id, kind: c.kind, args: c.args, by: c.staff_name, byId: c.staff_roblox })),
			};
		},

		// A letter got to its locker, or a crate to its drop point
		async delivered(body) {
			const id = number(body.id);
			if (!id) {
				throw new Error("missing id");
			}
			if (body.kind === "letter") {
				const letter = letters.delivered(id);
				const sender = letter && links.getByRoblox(letter.from_roblox);
				if (sender) {
					await dm(client, sender.discord_id, `✉️ Your letter reached **${letter.to_name}**.`);
				}
				return { done: Boolean(letter) };
			}
			if (body.kind === "supply") {
				const req = requisitions.delivered(id);
				if (req) {
					await refreshRequisition(req);
					await dm(client, req.discord_id, `📦 Requisition #${req.id} has arrived. Find the crate at the drop point.`);
				}
				return { done: Boolean(req) };
			}
			throw new Error("unknown kind");
		},

		// Someone's main character, for /me and their nickname
		async character(body) {
			const snapshot = body.character;
			const robloxId = number(snapshot?.userId);
			if (!robloxId || typeof snapshot.username !== "string") {
				throw new Error("missing character");
			}
			const clean = {
				...snapshot,
				userId: robloxId,
				username: snapshot.username.slice(0, 20),
				name: text(snapshot.name, 60),
				squadron: text(snapshot.squadron, 40),
				alive: snapshot.alive === true && Boolean(text(snapshot.name, 60)),
			};
			// the roster keeps the fallen (by their last name) for a while
			const previous = characters.get(robloxId);
			if (clean.alive) {
				clean.lastName = clean.name;
			} else {
				clean.lastName = previous?.data?.lastName ?? previous?.name ?? null;
				clean.diedAt = previous?.alive ? Math.floor(Date.now() / 1000) : (previous?.data?.diedAt ?? null);
				clean.squadron = clean.squadron ?? previous?.squadron ?? null;
			}
			const { before, after } = characters.save(clean);
			// the character they were written to is gone: letters come back
			if (before?.alive && before.name && (!after.alive || after.name !== before.name)) {
				for (const letter of letters.returnAll(robloxId, before.name)) {
					const sender = links.getByRoblox(letter.from_roblox);
					if (sender) {
						await dm(client, sender.discord_id, `✉️ Your letter to **${letter.to_name}** couldn't be delivered.`);
					}
				}
			}
			const link = links.getByRoblox(robloxId);
			const renamed = link ? await syncNickname(client, link.discord_id, after) : 0;
			if (link) {
				await syncRoles(client, link.discord_id, after);
			}
			boards?.refreshRoster();
			return { renamed };
		},

		// A player's Patreon tier, for their talents and looks (and the test place)
		async supporter(body) {
			const robloxId = number(body.userId);
			if (!robloxId || !ctx.supporters) {
				return { tier: 0 };
			}
			const { tierInfo } = require("./supporters");
			const info = tierInfo(await ctx.supporters.tierOfRoblox(robloxId));
			const entry = require("../config").Patreon.Tiers[info.tier - 1];
			return { tier: info.tier, name: info.name, talents: info.talents, testPlace: entry?.TestPlace === true };
		},

		// What's in the shared storage right now (the storage sheets)
		async storage(body) {
			const list = Array.isArray(body.storages) ? body.storages : [];
			const clean = [];
			for (const entry of list.slice(0, 200)) {
				const key = text(entry?.key, 80);
				if (!key) {
					continue;
				}
				const items = {};
				for (const [name, count] of Object.entries(entry.items && typeof entry.items === "object" ? entry.items : {}).slice(0, 100)) {
					const amount = number(count);
					if (amount > 0) {
						items[String(name).slice(0, 40)] = amount;
					}
				}
				clean.push({ key, name: text(entry.name, 60) || key, group: text(entry.group, 40) || "Storage", items });
			}
			boards?.setStorage(clean);
			return { count: clean.length };
		},

		// Someone took or added something (deleted from the channel after a bit)
		async "storage-log"(body) {
			const entries = (Array.isArray(body.entries) ? body.entries : [])
				.slice(0, 30)
				.map((e) => ({
					name: text(e?.name, 60),
					username: text(e?.username, 20),
					added: e?.added === true,
					item: text(e?.item, 40) || "something",
					count: number(e?.count) || 1,
					where: text(e?.where, 60) || "storage",
				}));
			await boards?.log(entries);
			return { count: entries.length };
		},

		// This server is up (the live servers list)
		async server(body) {
			const where = server(body);
			await frontline.checkIn(where, body);
			return {};
		},

		// Where everyone is right now (often, for the website's live map)
		async positions(body) {
			const where = server(body);
			return { known: frontline.move(where, body.positions) };
		},

		async "server-end"(body) {
			const where = server(body);
			await frontline.close(where.jobId);
			return {};
		},

		// A staff member sent the map from the MAP tab
		async map(body) {
			const where = server(body);
			const scan = body.scan;
			if (!scan || !Number.isInteger(scan.cols) || !Number.isInteger(scan.rows) || typeof scan.grid !== "string") {
				throw new Error("bad scan");
			}
			if (scan.cols * scan.rows > 40000 || scan.cols < 2 || scan.rows < 2) {
				throw new Error("scan too big");
			}
			maps.saveScan(where.placeId, where.map, scan, cleanRoads(body.roads), cleanSectors(body.sectors));
			return { drawn: await frontline.drawMap(where.placeId) };
		},

		// Sectors changed in game: redraw over the last scan
		async sectors(body) {
			const where = server(body);
			maps.saveSectors(where.placeId, where.map, cleanSectors(body.sectors));
			return { drawn: await frontline.drawMap(where.placeId) };
		},

		// A Spearhead +++ supporter asked for custom eyes (the game checked their tier)
		async eyes(body) {
			const robloxId = number(body.userId);
			const image = number(body.image);
			if (!robloxId || !image) {
				throw new Error("missing eyes");
			}
			const tier = ctx.supporters ? await ctx.supporters.tierOfRoblox(robloxId) : 0;
			if (tier < config.Patreon.EyesTier) {
				return { refused: true };
			}
			if (ctx.eyes.pendingFor(robloxId)) {
				return { duplicate: true };
			}
			const req = ctx.eyes.file({
				robloxId,
				username: text(body.name, 40) || String(robloxId),
				character: text(body.character, 60),
				image,
			});
			const where = await channel(config.Channels.Eyes || config.Channels.Callsigns || config.Channels.Review);
			const message = await where.send(await bridgeUi.eyesCard(req));
			ctx.eyes.setMessage(req.id, message.id);
			return { id: req.id };
		},

		// A level 3 player asked for a callsign
		async callsign(body) {
			const robloxId = number(body.userId);
			const callsign = text(body.callsign, 24);
			if (!robloxId || !callsign) {
				throw new Error("missing callsign");
			}
			if (callsigns.pendingFor(robloxId)) {
				return { duplicate: true };
			}
			const req = callsigns.file({
				robloxId,
				username: text(body.name, 40) || String(robloxId),
				character: text(body.character, 60),
				squadron: text(body.squadron, 40),
				level: number(body.level),
				current: text(body.current, 24),
				callsign,
				meaning: text(body.meaning, 500),
				reason: text(body.reason, 800),
				origin: text(body.origin, 500),
			});
			const where = await channel(config.Channels.Callsigns || config.Channels.Review);
			const message = await where.send(bridgeUi.callsignCard(req));
			callsigns.setMessage(req.id, message.id);
			return { id: req.id };
		},

		// A server ran a /game command
		async "command-done"(body) {
			const where = server(body);
			const id = number(body.id);
			if (!id) {
				throw new Error("missing id");
			}
			const command = gameCommands.finish(id, where.jobId, body.ok === true, text(body.result, 200));
			// servers where the player wasn't don't count as a failure
			if (!command || (body.ok !== true && body.missing === true)) {
				return {};
			}
			const result = text(body.result, 200) ?? (body.ok === true ? "done" : "failed");
			await logTo(
				client,
				[config.Channels.AdminLogs, config.Channels.Log],
				`${body.ok === true ? "🛰️" : "⚠️"} **${command.staff_name}** (Discord) \`${command.kind}\` in ${where.map}: ${result}`
			);
			return {};
		},

		// A staff command someone ran in game
		async adminlog(body) {
			const where = server(body);
			const by = text(body.by, 40) || "?";
			const line = text(body.text, 300);
			if (!line) {
				throw new Error("missing text");
			}
			await logTo(client, [config.Channels.AdminLogs, config.Channels.Log], `🛠️ **${by}** in ${where.map}: \`;${line.replace(/`/g, "'")}\``);
			return {};
		},

		// Someone walked into a sector that isn't ours
		async zone(body) {
			const where = server(body);
			const sector = text(body.sector, 40);
			const state = STATES.has(body.state) ? body.state : null;
			if (!sector || !state) {
				throw new Error("missing sector");
			}
			const who = text(body.character, 60) || text(body.name, 40) || "Someone";
			const label = { Contested: "contested", Legion: "Legion", Unknown: "unknown" }[state] ?? state;
			await logTo(
				client,
				[config.Channels.Zones, config.Channels.AdminLogs, config.Channels.Log],
				`🧭 **${who}** (${text(body.name, 40) ?? "?"}) went into **${sector}** (${label} ground) in ${where.map}`
			);
			return {};
		},

		// Game reports an action as done
		async ack(body) {
			const id = number(body.id);
			if (!id) {
				throw new Error("missing id");
			}
			const action = actions.finish(id, text(body.result, 200));
			if (!action) {
				return { duplicate: true };
			}
			// staff ranks reaching the game need no post
			if (action.kind === "staff") {
				return {};
			}
			// staff shop items: the buyer hears how it went (a failure refunds)
			if (action.kind === "shop") {
				await shop.delivered(ctx, action, body.ok === true, text(body.result, 200));
				return {};
			}
			const link = links.getByRoblox(action.roblox_id);
			const ok = body.ok === true;
			if (action.kind === "void" && link) {
				await dm(
					client,
					link.discord_id,
					ok ? "✅ Your death was voided in game. Your character is back." : "Staff voided your death, but the game couldn't restore your character. Staff have been told."
				);
			}
			await log(
				client,
				`${ok ? "🛡️" : "⚠️"} ${action.kind} for **${link?.roblox_name ?? action.roblox_id}**${action.ticket_id ? ` (appeal #${action.ticket_id})` : ""}: ${text(body.result, 200) ?? (ok ? "done" : "failed")}`
			);
			return {};
		},
	};
}

module.exports = { createGameFeed };
