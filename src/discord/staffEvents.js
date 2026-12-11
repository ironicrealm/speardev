const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("../config");
const { clip } = require("./ui");

// Event requests (staff ask, Admins decide, accepted ones go to the events channel) and /hosting posts
// (the host asks for help, other staff offer to help host, the host or an Admin says yes or no).

const S = config.Staff;
const COLORS = { pending: 0xf0b232, accepted: 0x3ba55d, changes: 0x5865f2, denied: 0xed4245, open: config.Colors.Staff, ended: 0x4f545c };

function row(...components) {
	return new ActionRowBuilder().addComponents(...components);
}

function button(id, label, style = ButtonStyle.Secondary, disabled = false) {
	return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
}

function input(id, label, style, { max, required = true, placeholder } = {}) {
	const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required);
	if (max) {
		field.setMaxLength(max);
	}
	if (placeholder) {
		field.setPlaceholder(placeholder);
	}
	return row(field);
}

// every staff rank in the staff server, Trial Mod to Head
function pingRoles() {
	return [1, 2, 3, 4, 5].map((rank) => S.Roles.StaffServer[rank]).filter((id, index, list) => id && list.indexOf(id) === index);
}

// ---- the explainers

function requestPanel() {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle("Event requests")
		.setDescription(
			[
				"Want to host your own event? Ask here first.",
				"",
				"**1.** Press **Request an event** and fill in the form: the name of the event, what happens in it, and anything you need for it (lore perms, actors, a map, more hosts).",
				"**2.** An Admin or above looks at it and either **accepts** it, **accepts it with changes** (you'll be told what to change), or **denies** it with a reason.",
				`**3.** You get a DM either way, and the decision is posted in <#${S.Channels.ApprovedEvents}>.`,
				`**4.** When you start hosting, use \`/hosting\` so the team knows and can help. See <#${S.Channels.Hosting}>.`,
				"",
				`You can have up to ${S.MaxEventRequests} requests waiting at once. You can't decide your own request.`,
			].join("\n")
		);
	return { embeds: [embed], components: [row(button("sevent:new", "Request an event", ButtonStyle.Primary))] };
}

function hostingPanel() {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle("Hosting")
		.setDescription(
			[
				"Use `/hosting` when you start hosting, so the whole team knows and can jump in if you need help.",
				"",
				"**Hosting**",
				`\`/hosting event\` posts your event here and pings the staff team. Pick one of your accepted events from <#${S.Channels.ApprovedEvents}> or type a name, and add what you need in \`details\`.`,
				"Press **Finished** on your post when the event is over.",
				"",
				"**Helping**",
				"Press **Partake in hosting** on someone's post to offer to help. The host (or an Admin) can **Allow** or **Deny** it, depending on whether they need more hosts. You get a DM with the answer, and allowed helpers are listed on the post.",
			].join("\n")
		);
	return { embeds: [embed], components: [] };
}

function setting(ctx, key) {
	return ctx.db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? null;
}

function save(ctx, key, value) {
	ctx.db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

// one panel per channel, edited in place when the bot restarts
async function postPanel(ctx, channelId, key, payload) {
	const where = await ctx.client.channels.fetch(channelId).catch(() => null);
	if (!where) {
		console.warn(`[Events] Can't reach channel ${channelId}`);
		return;
	}
	const saved = setting(ctx, key);
	const message = saved ? await where.messages.fetch(saved).catch(() => null) : null;
	if (message) {
		await message.edit(payload).catch((error) => console.warn(`[Events] Edit panel: ${error.message}`));
		return;
	}
	const sent = await where.send(payload).catch((error) => console.warn(`[Events] Post panel: ${error.message}`));
	if (sent) {
		save(ctx, key, sent.id);
	}
}

async function postPanels(ctx) {
	await postPanel(ctx, S.Channels.EventRequests, "event_request_panel", requestPanel());
	await postPanel(ctx, S.Channels.Hosting, "hosting_panel", hostingPanel());
}

// ---- requests

function requestModal() {
	return new ModalBuilder()
		.setCustomId("sevent:submit")
		.setTitle("Request an event")
		.addComponents(
			input("title", "Event name", TextInputStyle.Short, { max: 100 }),
			input("about", "What happens in it", TextInputStyle.Paragraph, { max: 1500 }),
			input("needs", "What you need (lore perms, actors, hosts...)", TextInputStyle.Paragraph, { max: 500, required: false })
		);
}

function changesModal(id) {
	return new ModalBuilder()
		.setCustomId(`sevent:changes:${id}`)
		.setTitle("Accept with changes")
		.addComponents(input("note", "What they need to change", TextInputStyle.Paragraph, { max: 1000 }));
}

function denyModal(id) {
	return new ModalBuilder()
		.setCustomId(`sevent:deny:${id}`)
		.setTitle("Deny the event")
		.addComponents(input("note", "Why (they see this)", TextInputStyle.Paragraph, { max: 1000, required: false }));
}

const STATUS_TEXT = { accepted: "Accepted", changes: "Accepted with changes", denied: "Denied" };

function requestEmbed(request) {
	const embed = new EmbedBuilder()
		.setColor(COLORS[request.status] ?? COLORS.pending)
		.setTitle(clip(request.title, 256))
		.setDescription(clip(request.about, 4000))
		.addFields({ name: "Host", value: `<@${request.discord_id}>`, inline: true });
	if (request.needs) {
		embed.addFields({ name: "Needs", value: clip(request.needs, 1024) });
	}
	if (request.status !== "pending") {
		embed.addFields({ name: STATUS_TEXT[request.status], value: `by <@${request.decided_by}>${request.note ? `\n${clip(request.note, 1000)}` : ""}` });
	}
	embed.setFooter({ text: `Request #${request.id}` }).setTimestamp(new Date(request.created_at * 1000));
	return embed;
}

// the request as Admins see it
function requestMessage(request) {
	const pending = request.status === "pending";
	return {
		embeds: [requestEmbed(request)],
		components: pending
			? [
					row(
						button(`sevent:accept:${request.id}`, "Accept", ButtonStyle.Success),
						button(`sevent:withchanges:${request.id}`, "Accept with changes", ButtonStyle.Primary),
						button(`sevent:refuse:${request.id}`, "Deny", ButtonStyle.Danger)
					),
				]
			: [],
		allowedMentions: { parse: [] },
	};
}

// the decided event (accepted or denied), in the accepted events channel
function boardMessage(request) {
	const embed = new EmbedBuilder()
		.setColor(COLORS[request.status])
		.setTitle(clip(request.title, 256))
		.setDescription(clip(request.about, 4000))
		.addFields({ name: "Host", value: `<@${request.discord_id}>`, inline: true }, { name: `${STATUS_TEXT[request.status]} by`, value: `<@${request.decided_by}>`, inline: true });
	if (request.needs) {
		embed.addFields({ name: "Needs", value: clip(request.needs, 1024) });
	}
	if (request.note) {
		embed.addFields({ name: request.status === "denied" ? "Reason" : "Changes", value: clip(request.note, 1024) });
	}
	embed.setFooter({ text: `Event #${request.id}` });
	return { embeds: [embed], allowedMentions: { parse: [] } };
}

// ---- hosting

function hostingMessage(hosting, helpers, request, { ping = false } = {}) {
	const open = hosting.status === "open";
	const embed = new EmbedBuilder()
		.setColor(COLORS[hosting.status] ?? COLORS.open)
		.setTitle(`${open ? "Hosting now" : "Hosted"}: ${clip(hosting.title, 230)}`)
		.addFields({ name: "Host", value: `<@${hosting.discord_id}>`, inline: true });
	if (hosting.details) {
		embed.setDescription(clip(hosting.details, 4000));
	}
	embed.addFields({ name: "Helping", value: helpers.length ? helpers.map((h) => `<@${h.discord_id}>`).join(", ") : "nobody yet", inline: true });
	if (request) {
		embed.addFields({ name: "Event", value: `Accepted request #${request.id}${request.needs ? `\nNeeds: ${clip(request.needs, 900)}` : ""}` });
	}
	embed.setFooter({ text: open ? `Hosting #${hosting.id}` : `Hosting #${hosting.id} / finished` }).setTimestamp(new Date(hosting.created_at * 1000));
	const roles = pingRoles();
	return {
		content: ping ? `${roles.map((id) => `<@&${id}>`).join(" ")} <@${hosting.discord_id}> is hosting.` : undefined,
		embeds: [embed],
		components: open
			? [row(button(`shost:join:${hosting.id}`, "Partake in hosting", ButtonStyle.Primary), button(`shost:end:${hosting.id}`, "Finished", ButtonStyle.Secondary))]
			: [],
		allowedMentions: ping ? { roles } : { parse: [] },
	};
}

// someone offering to help, for the host (or an Admin) to answer
function helperMessage(hosting, helper) {
	const decided = helper.status !== "pending";
	const text = decided
		? `<@${helper.discord_id}> wanted to help host **${clip(hosting.title, 100)}**: ${helper.status === "allowed" ? "allowed" : "denied"} by <@${helper.decided_by}>.`
		: `<@${hosting.discord_id}>, <@${helper.discord_id}> wants to help host **${clip(hosting.title, 100)}**.`;
	return {
		content: text,
		components: decided
			? []
			: [
					row(
						button(`shost:allow:${hosting.id}:${helper.discord_id}`, "Allow", ButtonStyle.Success),
						button(`shost:deny:${hosting.id}:${helper.discord_id}`, "Deny", ButtonStyle.Danger)
					),
				],
		allowedMentions: decided ? { parse: [] } : { users: [hosting.discord_id] },
	};
}

module.exports = {
	pingRoles,
	requestPanel,
	hostingPanel,
	postPanels,
	requestModal,
	changesModal,
	denyModal,
	requestMessage,
	boardMessage,
	hostingMessage,
	helperMessage,
};
