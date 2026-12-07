const { ChannelType, PermissionFlagsBits } = require("discord.js");

// Picking a channel in any server the bot is in (Discord's own channel option only shows this server).
// Used by /embed and /event: autocomplete lists "Server / #channel", the value is the channel id.

const TEXT = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);
const NEEDS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];

function canPost(channel, me) {
	const permissions = me && channel.permissionsFor(me);
	return Boolean(permissions && NEEDS.every((flag) => permissions.has(flag)));
}

// up to 25 choices matching what's typed (this server's channels first)
function choices(client, typed, homeGuildId) {
	const query = String(typed ?? "").toLowerCase().replace(/^#/, "");
	const list = [];
	const guilds = [...client.guilds.cache.values()].sort((a, b) => (a.id === homeGuildId ? -1 : b.id === homeGuildId ? 1 : a.name.localeCompare(b.name)));
	for (const guild of guilds) {
		const me = guild.members.me;
		const channels = [...guild.channels.cache.values()].filter((c) => TEXT.has(c.type) && canPost(c, me)).sort((a, b) => a.rawPosition - b.rawPosition);
		for (const channel of channels) {
			const label = `${guild.name} / #${channel.name}`;
			if (!query || label.toLowerCase().includes(query) || channel.id === query) {
				list.push({ name: label.slice(0, 100), value: channel.id });
				if (list.length >= 25) {
					return list;
				}
			}
		}
	}
	return list;
}

// the channel for an id (or a #mention / link pasted in), only if the bot can post there
async function resolve(client, value) {
	const id = String(value ?? "").match(/(\d{17,20})(?!.*\d{17,20})/)?.[1];
	if (!id) {
		return { ok: false, reason: "Pick a channel from the list." };
	}
	const channel = await client.channels.fetch(id).catch(() => null);
	if (!channel || !TEXT.has(channel.type)) {
		return { ok: false, reason: "I can't find that channel." };
	}
	if (!canPost(channel, channel.guild.members.me)) {
		return { ok: false, reason: `I can't post embeds in ${channel.guild.name} / #${channel.name}.` };
	}
	return { ok: true, channel };
}

module.exports = { choices, resolve };
