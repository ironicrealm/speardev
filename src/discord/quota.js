const { EmbedBuilder } = require("discord.js");
const config = require("../config");
const { clip } = require("./ui");

// The Capital's requisitions on Discord: one board message kept up to date from the game, and a
// post when one runs out (met, or missed and Fido's refills locked for two days).

const now = () => Math.floor(Date.now() / 1000);

function channelId() {
	return config.Channels.Quota || config.Channels.Requisitions;
}

function setting(ctx, key) {
	return ctx.db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
}

function save(ctx, key, value) {
	ctx.db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(value));
}

function count(value) {
	const n = Number(value);
	return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

// { id: need } and { id: have } from the game, cleaned up
function tidyQuota(quota) {
	if (!quota || typeof quota !== "object" || !quota.Needs || typeof quota.Needs !== "object") {
		return null;
	}
	const needs = {};
	const have = {};
	for (const [id, need] of Object.entries(quota.Needs).slice(0, 10)) {
		if (/^[A-Za-z0-9_]{1,30}$/.test(id) && count(need) > 0) {
			needs[id] = count(need);
			have[id] = Math.min(count(quota.Have?.[id]), needs[id]);
		}
	}
	if (Object.keys(needs).length === 0) {
		return null;
	}
	return { needs, have, ends: count(quota.Ends) };
}

function nameOf(names, id) {
	return clip(String(names?.[id] ?? id), 30);
}

function bar(have, need) {
	const filled = need > 0 ? Math.round((have / need) * 10) : 0;
	return "▰".repeat(filled) + "▱".repeat(10 - filled);
}

function section(title, quota, names) {
	const done = Object.keys(quota.needs).every((id) => quota.have[id] >= quota.needs[id]);
	const lines = Object.keys(quota.needs)
		.sort()
		.map((id) => `\`${bar(quota.have[id], quota.needs[id])}\` **${nameOf(names, id)}** ${quota.have[id]} / ${quota.needs[id]}`);
	return { name: done ? `${title} / MET` : `${title} / ends <t:${quota.ends}:R>`, value: lines.join("\n") };
}

// the board itself
function boardPayload(body) {
	const small = tidyQuota(body?.small);
	const big = tidyQuota(body?.big);
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Quota)
		.setAuthor({ name: "THE CAPITAL // REQUISITIONS" })
		.setDescription("Hand goods in at the board in the warehouse. Legion destroyed count by themselves.")
		.setTimestamp(new Date());
	if (small) {
		embed.addFields(section("REQUISITION", small, body.names));
	}
	if (big) {
		embed.addFields(section("WEEKLY REQUISITION", big, body.names));
	}
	const lock = count(body?.lockUntil);
	if (lock > now()) {
		embed.addFields({ name: "MISSED", value: `Fido won't refill Juggernauts until <t:${lock}:f>.` });
	}
	return { embeds: [embed], allowedMentions: { parse: [] } };
}

// keeps one board message: edits it, or sends a new one if it's gone
async function board(ctx, body) {
	const id = channelId();
	if (!id || (!tidyQuota(body?.small) && !tidyQuota(body?.big))) {
		return false;
	}
	const channel = await ctx.client.channels.fetch(id).catch(() => null);
	if (!channel) {
		return false;
	}
	const payload = boardPayload(body);
	const messageId = setting(ctx, "quota_board_message");
	if (messageId) {
		const message = await channel.messages.fetch(messageId).catch(() => null);
		if (message) {
			await message.edit(payload).catch((error) => console.warn(`[Quota] ${error.message}`));
			return true;
		}
	}
	const sent = await channel.send(payload).catch((error) => {
		console.warn(`[Quota] ${error.message}`);
		return null;
	});
	if (sent) {
		save(ctx, "quota_board_message", sent.id);
	}
	return Boolean(sent);
}

function endedPayload(body) {
	const met = body?.met === true;
	const weekly = body?.kind === "Big";
	const quota = tidyQuota({ Needs: body?.needs, Have: body?.have, Ends: 0 });
	const embed = new EmbedBuilder()
		.setColor(met ? 0x6fbf73 : config.Colors.Kia)
		.setAuthor({ name: "THE CAPITAL // REQUISITIONS" })
		.setTitle(`${weekly ? "WEEKLY REQUISITION" : "REQUISITION"} ${met ? "MET" : "MISSED"}`)
		.setDescription(met ? "Everything the Capital asked for was handed in." : "The Capital didn't get what it asked for. Fido won't refill Juggernauts for two days.")
		.setTimestamp(new Date());
	if (quota) {
		embed.addFields({
			name: "HANDED IN",
			value: Object.keys(quota.needs)
				.sort()
				.map((id) => `**${nameOf(body.names, id)}** ${quota.have[id]} / ${quota.needs[id]}`)
				.join("\n"),
		});
	}
	return { embeds: [embed], allowedMentions: { parse: [] } };
}

// one post when a requisition runs out (only one server sends it)
async function ended(ctx, body) {
	const id = channelId();
	const channel = id ? await ctx.client.channels.fetch(id).catch(() => null) : null;
	if (!channel) {
		return false;
	}
	const sent = await channel.send(endedPayload(body)).catch((error) => {
		console.warn(`[Quota] ${error.message}`);
		return null;
	});
	return Boolean(sent);
}

module.exports = { board, ended, boardPayload, endedPayload, tidyQuota };
