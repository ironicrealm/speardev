const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("../config");
const { dm, logTo } = require("./helpers");
const { clip } = require("./ui");

// The staff shop: points for tickets, time on duty and events, spent on things for their character.
// Game items go to the game as a "shop" action; Request items are posted for an Admin to do.

const S = config.Staff;
const P = S.Points;
const WEEK = 7 * 86400;
const now = () => Math.floor(Date.now() / 1000);

function item(id) {
	return S.Shop.find((entry) => entry.Id === id) ?? null;
}

function row(...components) {
	return new ActionRowBuilder().addComponents(...components);
}

function button(id, label, style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
}

function limits(entry) {
	const parts = [];
	if (entry.Once) {
		parts.push("once");
	}
	if (entry.PerWeek) {
		parts.push(`${entry.PerWeek} a week`);
	}
	return parts.length ? ` (${parts.join(", ")})` : "";
}

// ---- the panel in the shop channel

function panel() {
	const earn = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle("Staff Shop")
		.setDescription(
			[
				"Staff earn points for the work they put in, and spend them here on their own character.",
				"",
				"**Earning**",
				`🎫 Closing or deciding a ticket: **${P.Ticket}**`,
				`⏱️ Each hour on the Staff slot: **${P.Hour}** (paid at the weekly report)`,
				`✅ Reaching the weekly ${S.WeeklyHours} hours: **${P.WeekDone}**`,
				`🎖️ Hosting an event: **${P.Host}**`,
				`👀 On the Staff slot when an event ends: **${P.Present}**`,
				"🤝 Head / Vice can give points for anything else that helps",
			].join("\n")
		);
	const shop = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle("Items")
		.setDescription(
			S.Shop.map((entry) => `${entry.Emoji} **${entry.Name}** — ${entry.Price} pts${limits(entry)}\n${entry.Description}`).join("\n\n")
		)
		.setFooter({ text: "Game items arrive the next time you're on your character in a game server." });
	const menu = new StringSelectMenuBuilder()
		.setCustomId("sshop:pick")
		.setPlaceholder("Buy something")
		.addOptions(
			S.Shop.map((entry) => ({ label: `${entry.Name} (${entry.Price} pts)`, value: entry.Id, description: clip(entry.Description, 100), emoji: { name: entry.Emoji } }))
		);
	return { embeds: [earn, shop], components: [row(menu), row(button("sshop:me", "My points", ButtonStyle.Primary))] };
}

// one message in the shop channel, edited when the shop changes
async function postPanel(ctx) {
	const where = await ctx.client.channels.fetch(S.Channels.Shop).catch(() => null);
	if (!where) {
		console.warn("[Shop] Can't reach the shop channel");
		return;
	}
	const key = "staff_shop_message";
	const saved = ctx.db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value;
	const message = saved ? await where.messages.fetch(saved).catch(() => null) : null;
	if (message) {
		await message.edit(panel()).catch((error) => console.warn(`[Shop] Edit: ${error.message}`));
		return;
	}
	const sent = await where.send(panel()).catch((error) => console.warn(`[Shop] Post: ${error.message}`));
	if (sent) {
		ctx.db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, sent.id);
	}
}

// ---- what someone sees

function wallet(ctx, discordId) {
	const balance = ctx.points.balance(discordId);
	const week = ctx.staff.week();
	const history = ctx.points.history(discordId, 8).map((entry) => `\`${entry.amount > 0 ? "+" : ""}${entry.amount}\` ${clip(entry.reason, 80)} <t:${entry.at}:R>`);
	const pending = ctx.points.pending(discordId).map((purchase) => `#${purchase.id} ${item(purchase.item)?.Name ?? purchase.item} (${purchase.status === "requested" ? "waiting for an Admin" : "waiting for you in game"})`);
	const unpaid = Math.floor((ctx.staff.secondsThisWeek(discordId) / 3600) * P.Hour);
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle(`${balance} points`)
		.addFields(
			{ name: "Earned this week", value: String(ctx.points.earnedSince(discordId, week)), inline: true },
			{ name: "Hours this week, paid Sunday", value: `about ${unpaid}`, inline: true }
		);
	if (pending.length) {
		embed.addFields({ name: "On the way", value: clip(pending.join("\n"), 1024) });
	}
	embed.addFields({ name: "Recent", value: clip(history.join("\n") || "nothing yet", 1024) });
	return { embeds: [embed] };
}

// can they buy it? the reason if not
function blocker(ctx, discordId, entry) {
	if (!ctx.staff.active(discordId)) {
		return "The shop is for the staff team.";
	}
	if (entry.Game && !ctx.links.get(discordId)) {
		return "Link your Roblox account first with `/verify`, so it reaches your character.";
	}
	if (entry.Once && ctx.points.bought(discordId, entry.Id) > 0) {
		return `You already have ${entry.Name}.`;
	}
	if (entry.PerWeek && ctx.points.bought(discordId, entry.Id, now() - WEEK) >= entry.PerWeek) {
		return `${entry.Name} can be bought ${entry.PerWeek === 1 ? "once" : `${entry.PerWeek} times`} a week. Try again later.`;
	}
	const balance = ctx.points.balance(discordId);
	if (balance < entry.Price) {
		return `${entry.Name} costs ${entry.Price} points. You have ${balance}.`;
	}
	return null;
}

function confirm(ctx, discordId, entry) {
	const balance = ctx.points.balance(discordId);
	const how = entry.Request ? "You'll say what you'd like next, and an Admin sorts it with you." : "It arrives the next time you're on your character in a game server.";
	return {
		content: `${entry.Emoji} **${entry.Name}** for **${entry.Price}** points? You have ${balance}, leaving ${balance - entry.Price}.\n${how}`,
		components: [row(button(`sshop:buy:${entry.Id}`, `Buy for ${entry.Price}`, ButtonStyle.Success))],
	};
}

function requestModal(entry) {
	return new ModalBuilder()
		.setCustomId(`sshop:request:${entry.Id}`)
		.setTitle(clip(entry.Name, 45))
		.addComponents(
			row(new TextInputBuilder().setCustomId("note").setLabel("What would you like?").setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(true))
		);
}

function requestPost(purchase, entry, note, state = null) {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle(`Shop request #${purchase.id}: ${entry.Name}`)
		.setDescription(`<@${purchase.discord_id}>\n${clip(note, 1500)}`);
	if (state) {
		embed.addFields({ name: "Status", value: state });
		return { embeds: [embed], components: [] };
	}
	return {
		embeds: [embed],
		components: [row(button(`sshop:done:${purchase.id}`, "Done", ButtonStyle.Success), button(`sshop:refund:${purchase.id}`, "Refund", ButtonStyle.Danger))],
	};
}

// ---- buying

// Pays and sends it on its way. { purchase } or { error }
async function buy(ctx, discordId, entry, note = null) {
	const why = blocker(ctx, discordId, entry);
	if (why) {
		return { error: why };
	}
	const purchase = ctx.points.buy(discordId, entry);
	if (!purchase) {
		return { error: "Not enough points." };
	}
	if (entry.Game) {
		const link = ctx.links.get(discordId);
		const action = ctx.actions.queue({ robloxId: link.roblox_id, kind: "shop", data: { item: entry.Id, purchase: purchase.id } });
		ctx.points.setAction(purchase.id, action.id);
	}
	if (entry.Request) {
		const where = await ctx.client.channels.fetch(S.Channels.ShopLog).catch(() => null);
		await where?.send({ ...requestPost(purchase, entry, note ?? ""), allowedMentions: { parse: [] } }).catch((error) => console.warn(`[Shop] Request post: ${error.message}`));
	} else {
		await logTo(ctx.client, [S.Channels.ShopLog], `🛒 <@${discordId}> bought **${entry.Name}** (${entry.Price} pts, #${purchase.id})`);
	}
	return { purchase };
}

// the game said how the delivery went
async function delivered(ctx, action, ok, result) {
	const purchase = ctx.points.purchaseForAction(action.id);
	if (!purchase) {
		return;
	}
	const entry = item(purchase.item);
	const name = entry?.Name ?? purchase.item;
	if (ok) {
		ctx.points.settle(purchase.id, "done", null, result);
		await dm(ctx.client, purchase.discord_id, `${entry?.Emoji ?? "🛒"} **${name}** reached your character.`);
		return;
	}
	ctx.points.refund(purchase.id, null, result);
	await dm(ctx.client, purchase.discord_id, `Your **${name}** couldn't be delivered, so the ${purchase.cost} points are back.`);
	await logTo(ctx.client, [S.Channels.ShopLog], `⚠️ Shop #${purchase.id} (${name}) for <@${purchase.discord_id}> failed in game and was refunded: ${clip(result ?? "no reason", 200)}`);
}

// ---- earning

function award(ctx, discordId, amount, reason) {
	if (!discordId || !amount || !ctx.staff.active(discordId)) {
		return 0;
	}
	ctx.points.add(discordId, amount, reason);
	return amount;
}

// a ticket closed or decided by staff (not their own)
function ticketDone(ctx, ticket) {
	if (ticket.closed_by && ticket.closed_by !== ticket.discord_id) {
		award(ctx, ticket.closed_by, P.Ticket, `Ticket #${ticket.id}`);
	}
}

// the weekly report: each hour, and the bonus for reaching the weekly hours
function payWeek(ctx, board) {
	const need = S.WeeklyHours * 3600;
	for (const member of board) {
		const hours = Math.floor((member.seconds / 3600) * P.Hour);
		award(ctx, member.discord_id, hours, `${Math.floor(member.seconds / 3600)}h staffing this week`);
		if (member.seconds >= need) {
			award(ctx, member.discord_id, P.WeekDone, "Weekly hours reached");
		}
	}
}

module.exports = { item, panel, postPanel, wallet, blocker, confirm, requestModal, requestPost, buy, delivered, award, ticketDone, payWeek };
