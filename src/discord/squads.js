const { EmbedBuilder } = require("discord.js");
const config = require("../config");
const { clip } = require("./ui");

// Squadrons on Discord: the squad logs in the staff server, the standing board and the weekly
// results in the roster channel, and a warning when a squadron has nobody leading it.
// The game sends "squadlog" lines and a "squads" summary every few minutes from each server.

const SQ = config.Squadrons;
const now = () => Math.floor(Date.now() / 1000);

function info(name) {
	return SQ.Info[name] ?? { Color: config.Colors.Main, Code: "?" };
}

function setting(ctx, key) {
	return ctx.db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
}

function save(ctx, key, value) {
	ctx.db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(value));
}

async function send(ctx, channelId, payload) {
	const channel = channelId ? await ctx.client.channels.fetch(channelId).catch(() => null) : null;
	return channel?.send({ allowedMentions: { parse: [] }, ...payload }).catch((error) => {
		console.warn(`[Squads] ${error.message}`);
		return null;
	});
}

// one line from the game: who joined, left, got promoted, fell...
async function log(ctx, squadron, text) {
	if (!SQ.Info[squadron] || typeof text !== "string" || text.trim() === "") {
		return;
	}
	const embed = new EmbedBuilder().setColor(info(squadron).Color).setAuthor({ name: squadron.toUpperCase() }).setDescription(clip(text, 500)).setTimestamp(new Date());
	await send(ctx, config.Staff.Channels.SquadLogs, { embeds: [embed] });
}

// what the game sent, cleaned up
function tidy(list) {
	if (!Array.isArray(list)) {
		return [];
	}
	const person = (p) => (p && typeof p === "object" ? { name: clip(String(p.name ?? "?"), 40), username: clip(String(p.username ?? ""), 30) } : null);
	return list
		.filter((s) => s && SQ.Info[s.name])
		.map((s) => ({
			name: s.name,
			members: Math.max(0, Math.floor(Number(s.members) || 0)),
			max: Math.max(1, Math.floor(Number(s.max) || 20)),
			locked: s.locked === true,
			elite: s.elite === true,
			points: Math.floor(Number(s.points) || 0),
			lastWeek: Math.floor(Number(s.lastWeek) || 0),
			week: Math.floor(Number(s.week) || 0),
			fallen: Math.max(0, Math.floor(Number(s.fallen) || 0)),
			captain: person(s.captain),
			vices: Array.isArray(s.vices) ? s.vices.map(person).filter(Boolean).slice(0, 4) : [],
			applications: Math.max(0, Math.floor(Number(s.applications) || 0)),
		}));
}

function leaders(s) {
	const names = [];
	if (s.captain) {
		names.push(`Captain ${s.captain.username || s.captain.name}`);
	}
	for (const vice of s.vices) {
		names.push(`Vice ${vice.username || vice.name}`);
	}
	return names.join(" / ") || "No leader";
}

// the live board: this week's points, members and leaders, best first
function standingBoard(squads) {
	const sorted = [...squads].sort((a, b) => b.points - a.points || b.members - a.members || a.name.localeCompare(b.name));
	const lines = sorted.map((s, i) => {
		const state = s.elite ? "invite only" : s.locked ? "locked" : s.members >= s.max ? "full" : "open";
		return `**${i + 1}. ${s.name}** / ${s.points} pts / ${s.members}/${s.max} / ${state}\n-# ${leaders(s)} / ${s.fallen} fallen`;
	});
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Main)
		.setTitle("SQUADRON STANDING / THIS WEEK")
		.setDescription(clip(lines.join("\n"), 4000))
		.setFooter({ text: "Points for Legion kills, events and helping squadmates up; lost for the fallen. Every living member of the best squadron each week gets two talent hands and XP." })
		.setTimestamp(new Date());
	return { content: "", embeds: [embed] };
}

// last week's results, posted once
function weeklyPost(squads) {
	const sorted = [...squads].sort((a, b) => b.lastWeek - a.lastWeek || a.name.localeCompare(b.name));
	const top = sorted[0];
	const lines = sorted.map((s, i) => `${i + 1}. **${s.name}** / ${s.lastWeek} pts`);
	const fallen = [...squads].filter((s) => s.fallen > 0).sort((a, b) => b.fallen - a.fallen);
	const embed = new EmbedBuilder()
		.setColor(top && top.lastWeek > 0 ? info(top.name).Color : config.Colors.Main)
		.setTitle(top && top.lastWeek > 0 ? `${top.name.toUpperCase()} TOPS THE WEEK` : "THE WEEK IS OVER")
		.setDescription(clip(lines.join("\n"), 3500))
		.setTimestamp(new Date());
	if (top && top.lastWeek > 0) {
		embed.setFooter({ text: `Every living member of ${top.name} gets two talent hands and XP.` });
	}
	if (fallen.length) {
		embed.addFields({ name: "THE FALLEN, ALL TIME", value: clip(fallen.map((s) => `${s.name}: ${s.fallen}`).join("\n"), 1024) });
	}
	return { embeds: [embed] };
}

async function editOrSend(ctx, channelId, key, payload) {
	const channel = channelId ? await ctx.client.channels.fetch(channelId).catch(() => null) : null;
	if (!channel) {
		return;
	}
	const saved = setting(ctx, key);
	const message = saved ? await channel.messages.fetch(saved).catch(() => null) : null;
	if (message) {
		await message.edit(payload).catch((error) => console.warn(`[Squads] ${error.message}`));
		return;
	}
	const sent = await channel.send(payload).catch((error) => console.warn(`[Squads] ${error.message}`));
	if (sent) {
		save(ctx, key, sent.id);
	}
}

let lastBoard = "";

// a summary from a game server
async function summary(ctx, list) {
	const squads = tidy(list);
	if (squads.length === 0) {
		return 0;
	}
	save(ctx, "squads_summary", JSON.stringify({ at: now(), squads }));

	// a new week: last week's results, once
	const week = Math.max(...squads.map((s) => s.week));
	const posted = Number(setting(ctx, "squads_week")) || 0;
	if (week > posted) {
		save(ctx, "squads_week", week);
		if (posted > 0) {
			await send(ctx, config.Channels.Roster, weeklyPost(squads));
		}
	}

	// the live board (only when it changed)
	const board = standingBoard(squads);
	const text = JSON.stringify(board.embeds[0].data.description);
	if (text !== lastBoard) {
		lastBoard = text;
		await editOrSend(ctx, config.Channels.Roster, "squad_standing", board);
	}

	// members but nobody leading: staff hear about it once a day
	for (const s of squads) {
		if (s.members > 0 && !s.captain && s.vices.length === 0) {
			const key = `squad_leaderless_${s.name}`;
			const last = Number(setting(ctx, key)) || 0;
			if (now() - last >= SQ.LeaderlessHours * 3600) {
				save(ctx, key, now());
				await log(ctx, s.name, `**${s.name}** has ${s.members} member(s) and no Captain or Vice-Captain. Set one with \`;squadrank <player> captain\`.`);
			}
		}
	}
	return squads.length;
}

// The fresh start with 14 squadrons: nobody is in one any more (the game does the same), so
// squadron and Captain / Vice-Captain roles come off everyone. Runs once.
async function resetOnce(ctx) {
	if (setting(ctx, "squads_v2_reset")) {
		return;
	}
	save(ctx, "squads_v2_reset", now());
	for (const character of ctx.characters.all()) {
		const data = { ...character.data, squadron: null, squadRank: "", rank: "" };
		ctx.db.prepare("UPDATE characters SET squadron = NULL, data = ? WHERE roblox_id = ?").run(JSON.stringify(data), character.roblox_id);
	}
	const roles = [...Object.values(config.AutoRoles.Squadrons), ...Object.values(config.AutoRoles.SquadRanks)];
	let removed = 0;
	for (const guild of ctx.client.guilds.cache.values()) {
		const members = await guild.members.fetch().catch(() => null);
		for (const member of members?.values() ?? []) {
			const has = roles.filter((id) => member.roles.cache.has(id));
			if (has.length) {
				await member.roles.remove(has, "Squadrons start fresh").catch(() => {});
				removed += 1;
			}
		}
	}
	console.log(`[Squads] Fresh start: squadron roles taken off ${removed} member(s)`);
	ctx.boards?.refreshRoster();
}

module.exports = { log, summary, tidy, standingBoard, weeklyPost, resetOnce, info };
