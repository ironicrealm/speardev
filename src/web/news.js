const config = require("../config");

// News and devlogs for the website: the latest posts in the announcements channel,
// read every few minutes. Image links from Discord expire, so they're read again each time.
// (Posts by people need the Message Content intent turned on for the bot in the Developer Portal.)

function clean(text, max) {
	return String(text ?? "").slice(0, max);
}

function postOf(message) {
	const images = [...message.attachments.values()]
		.filter((a) => (a.contentType ?? "").startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(a.name ?? ""))
		.map((a) => a.url)
		.slice(0, 6);
	const embeds = message.embeds.slice(0, 3).map((e) => ({
		title: clean(e.title, 256) || null,
		text: clean(e.description, 4000) || null,
		image: e.image?.url ?? e.thumbnail?.url ?? null,
	}));
	return {
		id: message.id,
		at: message.createdTimestamp,
		author: clean(message.member?.displayName ?? message.author?.globalName ?? message.author?.username ?? "Spearhead", 40),
		text: clean(message.content, 4000),
		images,
		embeds: embeds.filter((e) => e.title || e.text || e.image),
	};
}

function createNews(ctx) {
	let posts = [];
	let channelId = config.Site?.NewsChannel;

	async function refresh() {
		if (!channelId) {
			return;
		}
		try {
			const channel = await ctx.client.channels.fetch(channelId);
			const messages = await channel.messages.fetch({ limit: config.Site.NewsCount ?? 30 });
			posts = [...messages.values()]
				.map(postOf)
				.filter((p) => p.text || p.images.length || p.embeds.length)
				.sort((a, b) => b.at - a.at);
		} catch (error) {
			console.warn(`[News] ${error.message}`);
		}
	}

	return {
		start() {
			refresh();
			setInterval(refresh, (config.Site?.NewsMinutes ?? 5) * 60 * 1000);
		},
		list: () => posts,
		refresh,
		postOf,
	};
}

module.exports = { createNews, postOf };
