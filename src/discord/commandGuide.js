const { createHash } = require("node:crypto");
const { EmbedBuilder } = require("discord.js");
const config = require("../config");

// The command guide in the staff server: every game command by topic and the rank it needs, then the
// bot's slash commands. Game servers send their command list when they start; the guide is redrawn
// when it changes (same messages, edited).

const S = config.Staff;
const RANK_NAMES = ["Everyone", ...S.Ranks];

// where a command was made -> the topic it's listed under
const TOPICS = {
	Interface: "Messages and narration",
	ThoughtService: "Messages and narration",
	Commands: "Juggernauts",
	Juggernauts: "Juggernauts",
	Host: "Hosting",
	OverwatchService: "Hosting",
	VehicleService: "Hosting",
	WorldEventService: "Hosting",
	Actors: "Actors",
	Environment: "World and atmosphere",
	MusicService: "World and atmosphere",
	SurvivalService: "World and atmosphere",
	FarmService: "World and atmosphere",
	NoteService: "World and atmosphere",
	CorpseService: "World and atmosphere",
	AnimalService: "Animals and Fido",
	Fido: "Animals and Fido",
	Character: "Players",
	BodyCommands: "Players",
	Appearance: "Players",
	TeleportCommands: "Players",
	InjuryService: "Medical",
	MedicalService: "Medical",
	DownedService: "Medical",
	SurgeryService: "Medical",
	InventoryService: "Items and building",
	SidearmService: "Items and building",
	BuildService: "Items and building",
	ProgressionService: "Characters and progression",
	TalentService: "Characters and progression",
	ClassService: "Characters and progression",
	SquadService: "Characters and progression",
	RecordCommands: "Characters and progression",
	ModerationCommands: "Moderation and server",
	Admin: "Moderation and server",
	AccessService: "Moderation and server",
	Handlers: "Moderation and server",
};
// commands in the mixed modules that belong somewhere clearer
const BY_NAME = [
	[/^camera/, "Camera"],
	[/^legion-/, "The Legion"],
	[/^(ammo|ammospecific|locktools|togglefistlethal|clearinventory|removeitem|spawncrate|refillcrates)$/, "Items and building"],
	[/^(point|tag|playertag|rejoin|battleambience|echo|glitch|smallnuke)$/, "Hosting"],
];
const ORDER = [
	"Everyone",
	"Messages and narration",
	"Hosting",
	"The Legion",
	"Camera",
	"World and atmosphere",
	"Players",
	"Medical",
	"Items and building",
	"Juggernauts",
	"Animals and Fido",
	"Actors",
	"Characters and progression",
	"Moderation and server",
	"Lore",
	"Other",
];

function topicOf(command) {
	if (command.level === 0) {
		return "Everyone";
	}
	if (command.lore) {
		return "Lore";
	}
	for (const [pattern, topic] of BY_NAME) {
		if (pattern.test(command.name)) {
			return topic;
		}
	}
	return TOPICS[command.source] ?? "Other";
}

function clean(value, max) {
	return String(value ?? "")
		.replace(/[`\r\n]+/g, " ")
		.trim()
		.slice(0, max);
}

// what the game sent, tidied (studio-only and test commands left out)
function tidy(list) {
	if (!Array.isArray(list)) {
		return [];
	}
	return list
		.filter((c) => c && typeof c.name === "string" && /^[\w-]+$/.test(c.name))
		.filter((c) => !/studio only/i.test(String(c.description)))
		.map((c) => ({
			name: c.name.toLowerCase().slice(0, 40),
			usage: clean(c.usage || c.name, 120),
			description: clean(c.description, 160),
			aliases: Array.isArray(c.aliases) ? c.aliases.filter((a) => typeof a === "string").map((a) => clean(a, 30)).slice(0, 5) : [],
			source: clean(c.source, 60),
			level: Number.isInteger(c.level) ? Math.max(0, Math.min(5, c.level)) : 3,
			lore: c.lore === true,
		}))
		.slice(0, 600);
}

function line(command) {
	const usage = command.usage.toLowerCase().startsWith(command.name) ? command.usage : `${command.name} ${command.usage}`;
	const aliases = command.aliases.length ? ` (also ${command.aliases.map((a) => `;${a}`).join(", ")})` : "";
	return `\`;${usage}\`${aliases}\n${command.description || "-"}`;
}

// a topic's lines, grouped by the rank they need, alphabetical inside each
function topicText(commands) {
	const parts = [];
	for (let level = 0; level <= 5; level++) {
		const here = commands.filter((c) => c.level === level).sort((a, b) => a.name.localeCompare(b.name));
		if (here.length === 0) {
			continue;
		}
		const label = level === 0 ? null : level >= 5 ? "**Head**" : `**${RANK_NAMES[level]} and up**`;
		parts.push([label, ...here.map(line)].filter(Boolean).join("\n"));
	}
	return parts.join("\n\n");
}

// splits text into pieces under the limit, between lines
function split(text, max = 3900) {
	const out = [];
	let current = "";
	for (const piece of text.split("\n")) {
		if (current.length + piece.length + 1 > max) {
			out.push(current);
			current = "";
		}
		current += (current ? "\n" : "") + piece;
	}
	if (current) {
		out.push(current);
	}
	return out;
}

// the bot's slash commands, with their subcommands
function botText(slash) {
	const lines = [];
	for (const command of [...slash].sort((a, b) => a.name.localeCompare(b.name))) {
		const subs = (command.options ?? []).filter((o) => o.type === 1 || o.type === 2);
		if (subs.length === 0) {
			lines.push(`\`/${command.name}\` ${clean(command.description, 120)}`);
			continue;
		}
		for (const sub of subs) {
			if (sub.type === 2) {
				for (const inner of sub.options ?? []) {
					lines.push(`\`/${command.name} ${sub.name} ${inner.name}\` ${clean(inner.description, 120)}`);
				}
			} else {
				lines.push(`\`/${command.name} ${sub.name}\` ${clean(sub.description, 120)}`);
			}
		}
	}
	return lines.join("\n");
}

// the messages: an intro, one embed per topic (split if long), the bot's commands last
function build(gameCommands, slash) {
	const embeds = [];
	const color = config.Colors.Staff;
	embeds.push(
		new EmbedBuilder()
			.setColor(color)
			.setTitle("Staff commands")
			.setDescription(
				[
					"Every command and the rank it needs. Ranks above can use everything below them.",
					"In game, open the command bar with **F2** (or type them in chat with `;`). Commands and F4 don't work on your Default slot (your own character); Vice Head and Head can use them anywhere.",
					"`<thing>` must be filled in, `[thing]` can be left out. Where it takes players: names, `me`, `all`, `others`, `actors`, `tagged` or `random`, several with commas.",
					"Lore commands need lore access (Vice Head and up always have it).",
				].join("\n\n")
			)
	);
	const byTopic = new Map();
	for (const command of gameCommands) {
		const topic = topicOf(command);
		(byTopic.get(topic) ?? byTopic.set(topic, []).get(topic)).push(command);
	}
	const topics = [...byTopic.keys()].sort((a, b) => (ORDER.indexOf(a) + 100 * (ORDER.indexOf(a) < 0)) - (ORDER.indexOf(b) + 100 * (ORDER.indexOf(b) < 0)));
	for (const topic of topics) {
		const pieces = split(topicText(byTopic.get(topic)));
		pieces.forEach((piece, index) => {
			embeds.push(new EmbedBuilder().setColor(color).setTitle(index === 0 ? `${topic} (${byTopic.get(topic).length})` : `${topic} (more)`).setDescription(piece));
		});
	}
	if (gameCommands.length === 0) {
		embeds.push(new EmbedBuilder().setColor(color).setTitle("Game commands").setDescription("Waiting for a game server to send the list."));
	}
	for (const [index, piece] of split(botText(slash)).entries()) {
		embeds.push(new EmbedBuilder().setColor(color).setTitle(index === 0 ? "Discord bot" : "Discord bot (more)").setDescription(piece));
	}
	// a message holds up to 10 embeds and 6000 characters
	const messages = [];
	let current = [];
	let size = 0;
	for (const embed of embeds) {
		const length = (embed.data.title?.length ?? 0) + (embed.data.description?.length ?? 0);
		if (current.length === 10 || size + length > 5800) {
			messages.push({ embeds: current });
			current = [];
			size = 0;
		}
		current.push(embed);
		size += length;
	}
	if (current.length) {
		messages.push({ embeds: current });
	}
	return messages;
}

function setting(ctx, key) {
	return ctx.db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
}

function save(ctx, key, value) {
	ctx.db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

let running = Promise.resolve();

// redraws the guide if anything changed. slash: the bot's commands as JSON
function refresh(ctx, slash) {
	running = running.then(() => draw(ctx, slash)).catch((error) => console.warn(`[Guide] ${error.message}`));
	return running;
}

async function draw(ctx, slash) {
	const game = JSON.parse(setting(ctx, "guide_game") ?? "[]");
	const messages = build(game, slash);
	const hash = createHash("sha1").update(JSON.stringify(messages.map((m) => m.embeds.map((e) => e.data)))).digest("hex");
	const saved = JSON.parse(setting(ctx, "guide_messages") ?? "{}");
	if (saved.hash === hash) {
		return false;
	}
	const where = await ctx.client.channels.fetch(S.Channels.Commands).catch(() => null);
	if (!where) {
		console.warn("[Guide] Can't reach the commands channel");
		return false;
	}
	// same number of messages: edit them; otherwise post fresh and remove the old ones
	const old = [];
	for (const id of saved.ids ?? []) {
		old.push(await where.messages.fetch(id).catch(() => null));
	}
	let ids = [];
	if (old.length === messages.length && old.every(Boolean)) {
		for (const [index, message] of old.entries()) {
			await message.edit(messages[index]);
		}
		ids = saved.ids;
	} else {
		for (const message of old) {
			await message?.delete().catch(() => {});
		}
		for (const payload of messages) {
			const sent = await where.send(payload);
			ids.push(sent.id);
		}
	}
	save(ctx, "guide_messages", JSON.stringify({ hash, ids }));
	return true;
}

// a game server sent its commands
function setGame(ctx, list, slash) {
	const commands = tidy(list);
	if (commands.length === 0) {
		return 0;
	}
	save(ctx, "guide_game", JSON.stringify(commands));
	refresh(ctx, slash);
	return commands.length;
}

module.exports = { build, tidy, topicOf, refresh, setGame };
