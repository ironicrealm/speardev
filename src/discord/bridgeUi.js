const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("../config");

// What the game-linked features show on Discord: letters, requisitions, /me, the front line.

function clip(text, max) {
	text = String(text ?? "").trim() || "-";
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function title(text) {
	return String(text ?? "").replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

// letters

function letterModal(toRoblox, toName) {
	return new ModalBuilder()
		.setCustomId(`letter:send:${toRoblox}`)
		.setTitle(clip(`Letter to ${toName}`, 45))
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder()
					.setCustomId("body")
					.setLabel("Your letter")
					.setStyle(TextInputStyle.Paragraph)
					.setMinLength(5)
					.setMaxLength(config.Letters.MaxLength)
					.setRequired(true)
			)
		);
}

// requisitions

const STATUS = {
	pending: { label: "Waiting for approval", color: config.Colors.Pending },
	approved: { label: "Approved, arrives with the next deployment", color: config.Colors.Accepted },
	delivered: { label: "Delivered", color: config.Colors.Concluded },
	denied: { label: "Denied", color: config.Colors.Denied },
};

function requisitionCard(req) {
	const status = STATUS[req.status] ?? STATUS.pending;
	const embed = new EmbedBuilder()
		.setColor(status.color)
		.setTitle(`Requisition #${req.id} / ${config.Requisitions[req.kind] ?? req.kind}`)
		.addFields(
			{ name: "Requested by", value: `${clip(req.name, 60)} (<@${req.discord_id}>)`, inline: true },
			{ name: "Squadron", value: clip(req.squadron ?? "None", 40), inline: true },
			{ name: "Status", value: status.label }
		)
		.setTimestamp(new Date(req.created_at * 1000));
	if (req.note) {
		embed.setDescription(clip(req.note, 1000));
	}
	if (req.status === "denied" && req.reason) {
		embed.addFields({ name: "Reason", value: clip(req.reason, 500) });
	}
	if (req.reviewer_id && req.status !== "pending") {
		embed.addFields({ name: "Reviewed by", value: `<@${req.reviewer_id}>`, inline: true });
	}
	const components =
		req.status === "pending"
			? [
					new ActionRowBuilder().addComponents(
						new ButtonBuilder().setCustomId(`req:approve:${req.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
						new ButtonBuilder().setCustomId(`req:deny:${req.id}`).setLabel("Deny").setStyle(ButtonStyle.Danger)
					),
				]
			: [];
	return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

function denyModal(id) {
	return new ModalBuilder()
		.setCustomId(`req:denyreason:${id}`)
		.setTitle("Deny requisition")
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder().setCustomId("reason").setLabel("Reason (they'll see it)").setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(false)
			)
		);
}

// /me

const TIERS = ["", "light", "moderate", "serious", "severe", "critical"];

function meCard(character, extra) {
	const data = character.data;
	const embed = new EmbedBuilder().setColor(config.Colors.Main);
	if (!character.alive) {
		embed.setTitle(character.username).setDescription("You don't have a character right now.");
		return { embeds: [embed] };
	}
	embed.setTitle(clip(data.name, 100)).setDescription(
		[data.callsign ? `Callsign **${clip(data.callsign, 40)}**` : null, `${clip(data.rank, 30)} / ${clip(data.class, 30)} / Level ${data.level ?? 1}`, data.squadron ? `Squadron **${clip(data.squadron, 40)}**` : null]
			.filter(Boolean)
			.join("\n")
	);
	const injuries = (data.injuries ?? []).map((i) => `${title(TIERS[i.tier] ?? "")} ${String(i.type).toLowerCase()}, ${String(i.limb).toLowerCase()}${i.dressed ? " (dressed)" : ""}`);
	embed.addFields({
		name: "Wounds",
		value: injuries.length ? clip(injuries.join("\n"), 1000) : "None healing",
	});
	if ((data.scars ?? 0) > 0) {
		embed.addFields({ name: "Scars", value: String(data.scars), inline: true });
	}
	const unspent = [];
	if (data.talentPoints > 0) {
		unspent.push(`${data.talentPoints} talent point${data.talentPoints === 1 ? "" : "s"}`);
	}
	if (data.attributePoints > 0) {
		unspent.push(`${data.attributePoints} attribute point${data.attributePoints === 1 ? "" : "s"}`);
	}
	if (unspent.length) {
		embed.addFields({ name: "Unspent", value: unspent.join("\n"), inline: true });
	}
	const mail = [];
	if (data.letters > 0) {
		mail.push(`${data.letters} unread in your locker`);
	}
	if (extra.waiting > 0) {
		mail.push(`${extra.waiting} coming with your next deployment`);
	}
	embed.addFields({ name: "Letters", value: mail.length ? mail.join("\n") : "Nothing new", inline: true });
	if (extra.requisition) {
		const req = extra.requisition;
		embed.addFields({ name: "Last requisition", value: `${config.Requisitions[req.kind] ?? req.kind}: ${STATUS[req.status]?.label ?? req.status}` });
	}
	embed.setFooter({ text: data.online ? "In game now" : "Last time you played" }).setTimestamp(new Date(character.updated_at * 1000));
	return { embeds: [embed] };
}

// the front line

function hourText(hour) {
	if (typeof hour !== "number") {
		return null;
	}
	const h = Math.floor(hour);
	const m = Math.floor((hour - h) * 60);
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function serversCard(servers, operationFor) {
	const embed = new EmbedBuilder().setColor(config.Colors.Frontline).setTitle("Live servers").setTimestamp(new Date());
	if (servers.length === 0) {
		embed.setDescription("No servers are running.");
		return { embeds: [embed] };
	}
	for (const s of servers.slice(0, 25)) {
		const lines = [`**${s.players ?? 0}${s.maxPlayers ? ` / ${s.maxPlayers}` : ""}** deployed`];
		const sky = [s.weather ? title(String(s.weather)) : null, hourText(s.hour)].filter(Boolean).join(" / ");
		if (sky) {
			lines.push(sky);
		}
		const operation = operationFor(s.jobId);
		if (operation?.header) {
			lines.push(`Operation: ${clip(operation.header, 80)}`);
		}
		embed.addFields({ name: clip(s.map, 100), value: lines.join("\n"), inline: true });
	}
	return { embeds: [embed] };
}

const STATE_ORDER = ["Ours", "Contested", "Legion", "Unknown"];
const STATE_LABELS = { Ours: "Held", Contested: "Contested", Legion: "Legion", Unknown: "Unknown" };

function mapCard(map, png) {
	const file = `frontline-${map.place_id}.png`;
	const embed = new EmbedBuilder().setColor(config.Colors.Frontline).setTitle(clip(map.name, 200)).setImage(`attachment://${file}`).setTimestamp(new Date(map.updated_at * 1000));
	const lines = [];
	for (const state of STATE_ORDER) {
		const names = map.sectors.filter((s) => s.State === state).map((s) => title(String(s.Name).toLowerCase()));
		if (names.length) {
			lines.push(`**${STATE_LABELS[state]}** / ${clip(names.join(", "), 300)}`);
		}
	}
	if (lines.length) {
		embed.setDescription(lines.join("\n"));
	}
	return { embeds: [embed], files: [new AttachmentBuilder(png, { name: file })], attachments: [] };
}

module.exports = { letterModal, requisitionCard, denyModal, meCard, serversCard, mapCard };
