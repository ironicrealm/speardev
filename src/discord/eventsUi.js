const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("../config");

// /event and /embed: the scheduled operation post (same Para-RAID look as the deployment alerts) and the forms.

function pad2(n) {
	return String(n).padStart(2, "0");
}

function clip(text, max) {
	text = String(text ?? "").trim();
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// mentions until the field is full, then "+N more"
function people(ids) {
	if (ids.length === 0) {
		return "-";
	}
	const shown = [];
	let length = 0;
	for (let i = 0; i < ids.length; i++) {
		const mention = `<@${ids[i]}>`;
		if (length + mention.length + 20 > 1024) {
			shown.push(`+${ids.length - i} more`);
			break;
		}
		shown.push(mention);
		length += mention.length + 1;
	}
	return shown.join(" ");
}

function status(event) {
	if (event.cancelled) {
		return "■ OPERATION CANCELLED";
	}
	if (event.closed) {
		return "■ CONCLUDED";
	}
	const nowS = Math.floor(Date.now() / 1000);
	return event.starts_at <= nowS ? "● UNDER WAY" : "○ SCHEDULED";
}

function eventMessage(event, rsvps) {
	const over = Boolean(event.cancelled || event.closed);
	const embed = new EmbedBuilder()
		.setColor(event.cancelled ? config.Colors.Concluded : config.Colors.Alert)
		.setAuthor({ name: event.cancelled ? "◤ PARA-RAID // TRANSMISSION CANCELLED ◢" : "◤ PARA-RAID // SCHEDULED OPERATION ◢" })
		.setTitle(clip(event.title, 256))
		.setFooter({ text: `SPEARHEAD SQUADRON · EIGHTY-SIX · OPERATION ${pad2(event.id)}` })
		.setTimestamp(event.starts_at * 1000);
	if (event.description) {
		embed.setDescription(clip(event.description, 4000));
	}
	const fields = [];
	if (event.sector) {
		fields.push({ name: "SECTOR", value: clip(event.sector, 100), inline: true });
	}
	fields.push(
		{ name: "TIME", value: `<t:${event.starts_at}:F>\n<t:${event.starts_at}:R>`, inline: true },
		{ name: "HANDLER", value: `<@${event.host_id}>`, inline: true },
		{ name: `ATTENDING ▸ ${rsvps.going.length}`, value: people(rsvps.going) },
		{ name: `MAYBE ▸ ${rsvps.maybe.length}`, value: people(rsvps.maybe), inline: true },
		{ name: `CAN'T ▸ ${rsvps.no.length}`, value: people(rsvps.no), inline: true },
		{ name: "STATUS", value: status(event) }
	);
	embed.addFields(fields);
	if (event.image) {
		embed.setImage(event.image);
	}
	const row = new ActionRowBuilder().addComponents(
		new ButtonBuilder().setCustomId(`event:going:${event.id}`).setLabel("Attending").setStyle(ButtonStyle.Success).setDisabled(over),
		new ButtonBuilder().setCustomId(`event:maybe:${event.id}`).setLabel("Maybe").setStyle(ButtonStyle.Secondary).setDisabled(over),
		new ButtonBuilder().setCustomId(`event:no:${event.id}`).setLabel("Can't make it").setStyle(ButtonStyle.Danger).setDisabled(over)
	);
	return { embeds: [embed], components: event.cancelled ? [] : [row], allowedMentions: { parse: [] } };
}

function input(id, label, style, { max, required = false, value, placeholder } = {}) {
	const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required);
	if (max) {
		field.setMaxLength(max);
	}
	if (value) {
		field.setValue(String(value).slice(0, max ?? 4000));
	}
	if (placeholder) {
		field.setPlaceholder(placeholder);
	}
	return new ActionRowBuilder().addComponents(field);
}

function eventModal(key) {
	return new ModalBuilder()
		.setCustomId(`event:create:${key}`)
		.setTitle("Schedule an operation")
		.addComponents(
			input("description", "Briefing", TextInputStyle.Paragraph, { max: 4000, placeholder: "What's happening, what to bring, where to meet" }),
			input("sector", "Sector / map", TextInputStyle.Short, { max: 100 }),
			input("image", "Image link", TextInputStyle.Short, { max: 500, placeholder: "https://..." })
		);
}

function embedModal(key, prefill = {}) {
	return new ModalBuilder()
		.setCustomId(`embed:send:${key}`)
		.setTitle(prefill.editing ? "Edit the embed" : "Write the embed")
		.addComponents(
			input("title", "Title", TextInputStyle.Short, { max: 256, value: prefill.title }),
			input("description", "Text", TextInputStyle.Paragraph, { max: 4000, value: prefill.description }),
			input("author", "Small line above the title", TextInputStyle.Short, { max: 256, value: prefill.author }),
			input("footer", "Footer", TextInputStyle.Short, { max: 2048, value: prefill.footer }),
			input("content", "Message above the embed (pings go here)", TextInputStyle.Paragraph, { max: 2000, value: prefill.content })
		);
}

module.exports = { eventMessage, eventModal, embedModal };
