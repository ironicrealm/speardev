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
	approved: { label: "Approved, drops when they're in game", color: config.Colors.Accepted },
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
	if (req.wanted) {
		embed.addFields({ name: "Asked for", value: clip(req.wanted, 1000) });
	}
	if (req.note) {
		embed.setDescription(clip(req.note, 1000));
	}
	if (req.status === "denied" && req.reason) {
		embed.addFields({ name: "Reason", value: clip(req.reason, 500) });
	}
	if (req.items && req.status !== "denied") {
		embed.addFields({ name: "In the crate", value: clip(req.items, 800) });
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

// the player's form: what they want, typed out, and why
function requisitionModal(kind) {
	return new ModalBuilder()
		.setCustomId(`req:submit:${kind}`)
		.setTitle(`Requisition / ${clip(config.Requisitions[kind] ?? kind, 30)}`)
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder()
					.setCustomId("wanted")
					.setLabel("What do you need?")
					.setPlaceholder("10 rations\n6 bandages\n120 rounds of 5.56")
					.setStyle(TextInputStyle.Paragraph)
					.setMaxLength(800)
					.setRequired(true)
			),
			new ActionRowBuilder().addComponents(
				new TextInputBuilder()
					.setCustomId("note")
					.setLabel("Why? (optional)")
					.setStyle(TextInputStyle.Paragraph)
					.setMaxLength(300)
					.setRequired(false)
			)
		);
}

// what goes in the crate: one item per line with an amount, empty for the usual for that kind
function approveModal(id, wanted = null) {
	const input = new TextInputBuilder()
		.setCustomId("items")
		.setLabel("Items, one per line (empty = the usual)")
		.setPlaceholder("Ration 10\nBandage 6\nRounds 556 120")
		.setStyle(TextInputStyle.Paragraph)
		.setMaxLength(800)
		.setRequired(false);
	// starts with what they asked for, staff trim it down
	if (wanted) {
		input.setValue(String(wanted).slice(0, 800));
	}
	return new ModalBuilder()
		.setCustomId(`req:approveitems:${id}`)
		.setTitle("Approve requisition")
		.addComponents(new ActionRowBuilder().addComponents(input));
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

// the live servers board: just the image, no embed around it
function serversCard(png) {
	return { embeds: [], files: [new AttachmentBuilder(png, { name: "live-servers.png" })], attachments: [] };
}

// a map: just the image (its name and key are drawn into it)
function mapCard(png) {
	return { embeds: [], files: [new AttachmentBuilder(png, { name: "front-line.png" })], attachments: [] };
}

// callsign requests

const CALLSIGN_STATUS = {
	pending: { label: "Waiting for approval", color: config.Colors.Callsign },
	approved: { label: "Approved", color: config.Colors.Accepted },
	denied: { label: "Denied", color: config.Colors.Denied },
};

function callsignCard(req) {
	const status = CALLSIGN_STATUS[req.status] ?? CALLSIGN_STATUS.pending;
	const embed = new EmbedBuilder()
		.setColor(status.color)
		.setTitle(`Callsign request #${req.id} / ${clip(String(req.callsign).toUpperCase(), 40)}`)
		.addFields(
			{ name: "Character", value: `${clip(req.character, 60)} (${clip(req.username, 30)})`, inline: true },
			{ name: "Squadron", value: clip(req.squadron ?? "None", 40), inline: true },
			{ name: "Level", value: String(req.level ?? "?"), inline: true },
			{ name: "Current callsign", value: clip(req.current || "None", 40), inline: true },
			{ name: "What it means", value: clip(req.meaning, 500) },
			{ name: "Why this one", value: clip(req.reason, 800) },
			{ name: "Where it came from", value: clip(req.origin, 500) },
			{ name: "Status", value: status.label }
		)
		.setTimestamp(new Date(req.created_at * 1000));
	if (req.status === "denied" && req.note) {
		embed.addFields({ name: "Reason", value: clip(req.note, 500) });
	}
	if (req.reviewer_id && req.status !== "pending") {
		embed.addFields({ name: "Reviewed by", value: `<@${req.reviewer_id}>`, inline: true });
	}
	const components =
		req.status === "pending"
			? [
					new ActionRowBuilder().addComponents(
						new ButtonBuilder().setCustomId(`callsign:approve:${req.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
						new ButtonBuilder().setCustomId(`callsign:deny:${req.id}`).setLabel("Deny").setStyle(ButtonStyle.Danger)
					),
				]
			: [];
	return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

// custom eyes: the picture big, so staff can see it
const EYE_STATUS = {
	pending: { label: "Waiting for approval", color: config.Colors.Pending },
	approved: { label: "Approved", color: config.Colors.Accepted },
	denied: { label: "Denied", color: config.Colors.Denied },
};

async function eyesCard(req) {
	const status = EYE_STATUS[req.status] ?? EYE_STATUS.pending;
	const embed = new EmbedBuilder()
		.setColor(status.color)
		.setTitle(`Custom eyes #${req.id}`)
		.addFields(
			{ name: "Character", value: `${clip(req.character || "?", 60)} (${clip(req.username, 30)})`, inline: true },
			{ name: "Image", value: `[${req.image}](https://create.roblox.com/store/asset/${req.image})`, inline: true },
			{ name: "Status", value: status.label }
		)
		.setTimestamp(new Date(req.created_at * 1000));
	const url = await require("../services/eyes").imageUrl(req.image);
	if (url) {
		embed.setImage(url);
	}
	if (req.status === "denied" && req.note) {
		embed.addFields({ name: "Reason", value: clip(req.note, 500) });
	}
	if (req.reviewer_id && req.status !== "pending") {
		embed.addFields({ name: "Reviewed by", value: `<@${req.reviewer_id}>`, inline: true });
	}
	const components =
		req.status === "pending"
			? [
					new ActionRowBuilder().addComponents(
						new ButtonBuilder().setCustomId(`eyes:approve:${req.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
						new ButtonBuilder().setCustomId(`eyes:deny:${req.id}`).setLabel("Deny").setStyle(ButtonStyle.Danger)
					),
				]
			: [];
	return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

function eyesDenyModal(id) {
	return new ModalBuilder()
		.setCustomId(`eyes:denyreason:${id}`)
		.setTitle("Deny custom eyes")
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder().setCustomId("reason").setLabel("Reason (they'll see it)").setStyle(TextInputStyle.Paragraph).setMaxLength(300).setRequired(false)
			)
		);
}

function callsignDenyModal(id) {
	return new ModalBuilder()
		.setCustomId(`callsign:denyreason:${id}`)
		.setTitle("Deny callsign")
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder().setCustomId("reason").setLabel("Reason (they'll see it in game)").setStyle(TextInputStyle.Paragraph).setMaxLength(300).setRequired(false)
			)
		);
}

module.exports = { eyesCard, eyesDenyModal, letterModal, requisitionModal, requisitionCard, denyModal, approveModal, meCard, serversCard, mapCard, callsignCard, callsignDenyModal };
