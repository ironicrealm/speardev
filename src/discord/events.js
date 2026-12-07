const config = require("../config");
const ui = require("./eventsUi");

// Scheduled operations (/event): keeping the post up to date, and the reminders.

async function messageOf(ctx, event) {
	if (!event.message_id) {
		return null;
	}
	const channel = await ctx.client.channels.fetch(event.channel_id).catch(() => null);
	return channel ? channel.messages.fetch(event.message_id).catch(() => null) : null;
}

async function refresh(ctx, event) {
	const message = await messageOf(ctx, event);
	if (message) {
		await message.edit(ui.eventMessage(ctx.events.get(event.id), ctx.events.rsvps(event.id))).catch((error) => console.warn(`[Events] ${error.message}`));
	}
	return message;
}

// a reply under the post that pings these people (in chunks so long lists still fit)
async function ping(message, ids, text) {
	if (!message) {
		return;
	}
	const unique = [...new Set(ids)];
	if (unique.length === 0) {
		await message.reply({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
		return;
	}
	for (let i = 0; i < unique.length; i += 60) {
		const part = unique.slice(i, i + 60);
		const mentions = part.map((id) => `<@${id}>`).join(" ");
		await message
			.reply({ content: i === 0 ? `${text}\n${mentions}` : mentions, allowedMentions: { users: part, repliedUser: false } })
			.catch(() => {});
	}
}

async function tick(ctx) {
	const nowS = Math.floor(Date.now() / 1000);
	for (const event of ctx.events.open()) {
		const rsvps = ctx.events.rsvps(event.id);
		if (event.reminded < 1 && event.starts_at > nowS && event.starts_at - nowS <= config.Events.RemindBefore) {
			ctx.events.setReminded(event.id, 1);
			await ping(await messageOf(ctx, event), [...rsvps.going, ...rsvps.maybe], `**${event.title}** starts <t:${event.starts_at}:R>.`);
		}
		if (event.reminded < 2 && nowS >= event.starts_at) {
			ctx.events.setReminded(event.id, 2);
			const message = await refresh(ctx, event);
			await ping(message, rsvps.going, `**${event.title}** is starting now.`);
		}
		if (nowS >= event.starts_at + config.Events.CloseAfter) {
			ctx.events.close(event.id);
			await refresh(ctx, event);
		}
	}
}

function start(ctx) {
	const run = () => tick(ctx).catch((error) => console.warn(`[Events] ${error.message}`));
	run();
	setInterval(run, 30 * 1000);
}

module.exports = { start, refresh, ping };
