const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("../config");
const { clip, profileLink } = require("./ui");

// What lore team applications show: the three-page form, the review card, the interview card
// and the messages sent to candidates.

const PAGES = config.LoreQuestions.length;
const LORE = 0xb07cd8;

function row(...buttons) {
	return new ActionRowBuilder().addComponents(...buttons);
}

function button(id, label, style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
}

function form(page, appId = null) {
	const id = page === 1 ? "lapp:page1" : `lapp:page:${appId}:${page}`;
	const modal = new ModalBuilder().setCustomId(id).setTitle(`Lore team application (${page}/${PAGES})`);
	for (const question of config.LoreQuestions[page - 1]) {
		const input = new TextInputBuilder()
			.setCustomId(question.Id)
			.setLabel(question.Label)
			.setStyle(question.Style === "Short" ? TextInputStyle.Short : TextInputStyle.Paragraph)
			.setMaxLength(question.Max)
			.setRequired(!question.Optional);
		if (question.Placeholder) {
			input.setPlaceholder(question.Placeholder);
		}
		modal.addComponents(new ActionRowBuilder().addComponents(input));
	}
	return modal;
}

function nextPage(app) {
	const next = app.page + 1;
	return {
		content: `Page ${app.page} of ${PAGES} saved.`,
		components: [row(button(`lapp:next:${app.id}:${next}`, `Continue to page ${next}`, ButtonStyle.Primary))],
	};
}

function who(app, facts) {
	return [
		{ name: "Discord", value: `<@${app.discord_id}>`, inline: true },
		{ name: "Roblox", value: app.roblox_id ? `[${app.roblox_name ?? app.roblox_id}](${profileLink(app.roblox_id)})` : "not linked", inline: true },
		{ name: "Character", value: clip(facts.character ?? "none", 200), inline: true },
		{ name: "Account created", value: facts.created ? `<t:${facts.created}:D>` : "unknown", inline: true },
		{ name: "Last in game", value: facts.lastSeen ? `<t:${facts.lastSeen}:R>` : "never", inline: true },
		{ name: "Events / bans", value: `${facts.events ?? 0} / ${facts.bans ?? 0}`, inline: true },
	];
}

// the answers in short (an embed holds 6000 characters), the full ones are in the file
function review(app, facts = {}) {
	const embed = new EmbedBuilder()
		.setTitle(`Lore team application #${app.id}`)
		.addFields(...who(app, facts))
		.setTimestamp((app.submitted_at ?? app.created_at) * 1000);
	for (const page of config.LoreQuestions) {
		for (const question of page) {
			const answer = app.answers[question.Id];
			if (answer || !question.Optional) {
				embed.addFields({ name: question.Label, value: clip(answer || "-", 240) });
			}
		}
	}
	if (app.status === "pending") {
		embed.setColor(config.Colors.Pending).setFooter({ text: "Head, Vice Heads and the lore team decide" });
		return {
			embeds: [embed],
			components: [row(button(`lapp:accept:${app.id}`, "Accept for interview", ButtonStyle.Success), button(`lapp:deny:${app.id}`, "Deny", ButtonStyle.Danger))],
		};
	}
	if (app.status === "interview") {
		embed.setColor(LORE).addFields({ name: "🎙️ Through to interview", value: `by <@${app.reviewer_id}>` });
		return { embeds: [embed], components: [] };
	}
	const approved = app.status === "approved";
	embed.setColor(approved ? config.Colors.Accepted : config.Colors.Denied).addFields({
		name: approved ? "✅ On the lore team" : "❌ Denied",
		value: `by <@${app.interviewer_id ?? app.reviewer_id}>${app.reason ? `\nReason: ${clip(app.reason, 900)}` : ""}`,
	});
	return { embeds: [embed], components: [] };
}

function file(app) {
	const lines = [`Lore team application #${app.id}`, `Roblox: ${app.roblox_name ?? "-"} (${app.roblox_id ?? "-"})`, ""];
	for (const page of config.LoreQuestions) {
		for (const question of page) {
			lines.push(question.Label, String(app.answers[question.Id] || "-"), "");
		}
	}
	return new AttachmentBuilder(Buffer.from(lines.join("\n"), "utf8"), { name: `lore-application-${app.id}.txt` });
}

// waiting for their interview: call them, then accept or deny
function interview(app, note = null) {
	const embed = new EmbedBuilder()
		.setTitle(`Awaiting interview: ${app.roblox_name ?? "lore applicant"}`)
		.setDescription(`<@${app.discord_id}>, lore team application #${app.id}`)
		.addFields(
			{ name: "Through to interview", value: `<t:${app.interview_at}:R> by <@${app.reviewer_id}>`, inline: true },
			{ name: "Called", value: app.called_at ? `<t:${app.called_at}:R> by <@${app.interviewer_id}>` : "not yet", inline: true }
		);
	if (note) {
		embed.setFooter({ text: note });
	}
	if (app.status === "interview") {
		embed.setColor(LORE);
		return {
			embeds: [embed],
			components: [
				row(
					button(`lapp:call:${app.id}`, "Call to interview", ButtonStyle.Primary),
					button(`lapp:approve:${app.id}`, "Accept", ButtonStyle.Success),
					button(`lapp:deny:${app.id}`, "Deny", ButtonStyle.Danger),
					button("lapp:message", "Message all candidates")
				),
			],
		};
	}
	const approved = app.status === "approved";
	embed
		.setTitle(`${approved ? "Lore team" : "Not accepted"}: ${app.roblox_name ?? "lore applicant"}`)
		.setColor(approved ? config.Colors.Accepted : config.Colors.Denied)
		.addFields({ name: approved ? "✅ Accepted" : "❌ Denied", value: `by <@${app.interviewer_id ?? app.reviewer_id}>${app.reason ? `\nReason: ${clip(app.reason, 900)}` : ""}` });
	return { embeds: [embed], components: [] };
}

function messageModal() {
	return new ModalBuilder()
		.setCustomId("lapp:messagesend")
		.setTitle("Message all lore candidates")
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder().setCustomId("text").setLabel("Sent to everyone awaiting an interview").setStyle(TextInputStyle.Paragraph).setMaxLength(1500).setRequired(true)
			)
		);
}

const Dm = {
	interview: () =>
		[
			"📜 Your Spearhead lore team application made it through to an **interview**.",
			"It happens in voice chat. You'll get a message from me when it's time, so keep your DMs open.",
		].join("\n"),
	call: (voice) =>
		voice
			? `🎙️ Your lore team interview is happening **now**. Join here: ${voice}`
			: "🎙️ Your lore team interview is happening **now**. Head to the staff voice channels, someone's waiting for you.",
	candidates: (text, by) => `📜 **To lore team candidates** (from ${by}):\n${text}`,
	approved: (invite) =>
		[
			"🎉 You're on the Spearhead **lore team**. Welcome!",
			`Join the staff server here (this link works once): ${invite}`,
			"Your Lore Team roles come with it in every server, and your Admin and lore permissions in game.",
		].join("\n"),
	denied: (reason) =>
		[
			"Your Spearhead lore team application wasn't accepted this time.",
			reason ? `Reason: ${reason}` : null,
			`You can apply again in ${config.Lore.ApplyCooldownDays} days.`,
		]
			.filter(Boolean)
			.join("\n"),
};

module.exports = { PAGES, form, nextPage, review, file, interview, messageModal, Dm };
