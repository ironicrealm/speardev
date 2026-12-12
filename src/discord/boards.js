const config = require("../config");

// Two live boards kept up to date from the game:
// the roster (one list per squadron, the fallen marked KIA for a while) and the storage sheets
// (what's in Fido's carts, fridges, crates and the rest), with a take / add log that cleans itself up.

// Captain first, down to Recruit
const RANK_ORDER = Object.fromEntries([...config.Squadrons.Ranks].reverse().map((rank, i) => [rank, i]));
const SQUAD_COLORS = Object.fromEntries(Object.entries(config.Squadrons.Info).map(([name, info]) => [name, info.Color]));

// ---------------------------------------------------------------- roster

function rosterRows(characters, squadron, now, kiaHours) {
	const rows = [];
	for (const c of characters) {
		const data = c.data ?? {};
		if ((c.squadron ?? data.squadron) !== squadron) {
			continue;
		}
		const diedAt = Number(data.diedAt) || 0;
		const kia = !c.alive;
		if (kia && (!diedAt || now - diedAt > kiaHours * 3600 || !data.lastName)) {
			continue;
		}
		rows.push({
			name: c.alive ? c.name : data.lastName,
			username: c.username,
			rank: data.squadRank || data.rank || "",
			squadRank: data.squadRank || "",
			level: Number(data.level) || 0,
			callsign: typeof data.callsign === "string" && data.callsign !== "" ? data.callsign.toUpperCase() : null,
			kia,
		});
	}
	rows.sort(
		(a, b) =>
			Number(a.kia) - Number(b.kia) ||
			(RANK_ORDER[a.squadRank] ?? 99) - (RANK_ORDER[b.squadRank] ?? 99) ||
			b.level - a.level ||
			a.name.localeCompare(b.name)
	);
	return rows;
}

// one member as a small box: name on top, callsign and details under it
function rosterField(row, index) {
	if (row.kia) {
		return { name: `${index}. ${row.name}`.slice(0, 256), value: `\`KIA\`\n-# ${row.username}`, inline: true };
	}
	const details = [row.rank, `Lv ${row.level}`].filter(Boolean).join("  /  ");
	const callsign = row.callsign ? `\`${row.callsign}\`\n` : "";
	return { name: `${index}. ${row.name}`.slice(0, 256), value: `${callsign}-# ${details}\n-# ${row.username}`, inline: true };
}

// three boxes a row; a big squadron spills into more embeds
function rosterEmbeds(squadron, rows) {
	const alive = rows.filter((r) => !r.kia).length;
	const fallen = rows.length - alive;
	const color = SQUAD_COLORS[squadron] ?? config.Colors.Main;
	const fields = rows.map((row, i) => rosterField(row, i + 1));
	const embeds = [];
	for (let i = 0; i < fields.length || embeds.length === 0; i += 24) {
		embeds.push({ color, fields: fields.slice(i, i + 24) });
	}
	embeds[0].title = `${squadron.toUpperCase()} SQUADRON`;
	if (fields.length === 0) {
		embeds[0].description = "-# Nobody yet.";
	}
	const last = embeds[embeds.length - 1];
	last.footer = { text: fallen > 0 ? `${alive} active  /  ${fallen} fallen` : `${alive} active` };
	last.timestamp = new Date().toISOString();
	return embeds.slice(0, 4);
}

// (kept for anything that wants a single embed)
function rosterEmbed(squadron, rows) {
	return rosterEmbeds(squadron, rows)[0];
}

// ---------------------------------------------------------------- storage

// each storage is its own column: item on the left, amount in bold
function storageField(storage) {
	const lines = storage.items.map(([item, count]) => `${item}  **${count}**`);
	let value = "";
	for (const line of lines) {
		if (value.length + line.length + 1 > 1000) {
			value += "\n-# …";
			break;
		}
		value += (value ? "\n" : "") + line;
	}
	return { name: storage.name.slice(0, 256), value, inline: true };
}

function storageEmbeds(storages) {
	const groups = new Map();
	for (const storage of storages) {
		const items = Object.entries(storage.items ?? {}).filter(([, count]) => count > 0);
		if (items.length === 0) {
			continue;
		}
		const group = storage.group || "Storage";
		if (!groups.has(group)) {
			groups.set(group, []);
		}
		groups.get(group).push({ name: storage.name, items: items.sort((a, b) => a[0].localeCompare(b[0])) });
	}
	const embeds = [];
	for (const [group, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
		const total = list.reduce((sum, storage) => sum + storage.items.reduce((n, [, count]) => n + count, 0), 0);
		embeds.push({
			title: group.toUpperCase(),
			fields: list.slice(0, 24).map(storageField),
			color: config.Colors.Main,
			footer: { text: `${list.length} ${list.length === 1 ? "place" : "places"}  /  ${total} items` },
		});
	}
	if (embeds.length === 0) {
		embeds.push({ title: "STORAGE", description: "-# Everything's empty.", color: config.Colors.Main });
	}
	embeds[embeds.length - 1].timestamp = new Date().toISOString();
	return embeds.slice(0, 10);
}

function logLine(entry) {
	const who = entry.name || entry.username || "Someone";
	return entry.added
		? `📥 **${who}** added ${entry.count} ${entry.item} to ${entry.where}`
		: `📤 **${who}** took ${entry.count} ${entry.item} from ${entry.where}`;
}

// ---------------------------------------------------------------- the live messages

function createBoards(ctx) {
	const { client, db, characters } = ctx;
	const chains = new Map();
	const storages = new Map(); // key -> storage

	function setting(key) {
		return db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
	}

	function setSetting(key, value) {
		db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(key, value);
	}

	// storage survives restarts
	try {
		for (const storage of JSON.parse(setting("storage_snapshot") || "[]")) {
			storages.set(storage.key, storage);
		}
	} catch {
		// nothing saved yet
	}

	function serial(key, task) {
		const next = (chains.get(key) || Promise.resolve()).then(task, task);
		chains.set(
			key,
			next.catch((error) => console.warn(`[Boards] ${key}: ${error.message}`))
		);
		return next;
	}

	// edits the saved message, or posts a new one if it's gone
	async function write(channelId, settingKey, payload) {
		if (!channelId) {
			return;
		}
		const channel = await client.channels.fetch(channelId);
		const id = setting(settingKey);
		if (id) {
			try {
				const message = await channel.messages.fetch(id);
				await message.edit(payload);
				return;
			} catch {
				// deleted: post a new one
			}
		}
		const message = await channel.send(payload);
		setSetting(settingKey, message.id);
	}

	let rosterTimer = null;
	function refreshRoster() {
		if (rosterTimer) {
			return;
		}
		// lots of characters at once (a server filling up) only edit once
		rosterTimer = setTimeout(() => {
			rosterTimer = null;
			serial("roster", async () => {
				const all = characters.all();
				const now = Math.floor(Date.now() / 1000);
				for (const squadron of config.Squadrons.Order) {
					const rows = rosterRows(all, squadron, now, config.Boards.KiaHours);
					await write(config.Channels.Roster, `roster_${squadron}`, { content: "", embeds: rosterEmbeds(squadron, rows) });
				}
			});
		}, 3000);
	}

	let storageTimer = null;
	function refreshStorage() {
		if (storageTimer) {
			return;
		}
		storageTimer = setTimeout(() => {
			storageTimer = null;
			serial("storage", () => write(config.Channels.Storage, "storage_message", { content: "", embeds: storageEmbeds([...storages.values()]) }));
		}, 2000);
	}

	// a fresh list from a server: it replaces what we had for those storages
	function setStorage(list) {
		for (const storage of list) {
			storages.set(storage.key, storage);
		}
		setSetting("storage_snapshot", JSON.stringify([...storages.values()]));
		refreshStorage();
	}

	async function log(entries) {
		if (!config.Channels.Storage || entries.length === 0) {
			return;
		}
		const channel = await client.channels.fetch(config.Channels.Storage);
		const message = await channel.send({ content: entries.map(logLine).join("\n").slice(0, 1900), allowedMentions: { parse: [] } });
		setTimeout(() => message.delete().catch(() => {}), config.Boards.LogSeconds * 1000);
	}

	// the fallen drop off the roster on their own
	setInterval(refreshRoster, 30 * 60 * 1000).unref?.();

	return { refreshRoster, setStorage, log };
}

module.exports = { createBoards, rosterRows, rosterEmbed, rosterEmbeds, storageEmbeds, logLine };
