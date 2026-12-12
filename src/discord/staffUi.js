const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("../config");
const { clip, profileLink } = require("./ui");

// What the staff team side of the bot shows: the application form and review, profiles,
// warnings, the time list, event and void logs, trial reviews.

function rankName(rank) {
	return config.Staff.Ranks[rank - 1] ?? "Not staff";
}

function hours(seconds) {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

function row(...buttons) {
	return new ActionRowBuilder().addComponents(...buttons);
}

function button(id, label, style = ButtonStyle.Secondary) {
	return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
}

// ---- applications

// staff and lore team applications share one panel
function applyPanel(open, loreOpen = false) {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle("Spearhead — Staff & Lore Team Applications")
		.setDescription(
			[
				"**Staff** host events, look after players and keep the game fair.",
				"**The lore team** writes Spearhead's story with us. That form is longer and more personal, and ends with an interview in voice.",
				"You need a linked Roblox account for either.",
			].join("\n")
		)
		.addFields(
			{ name: "Staff", value: open ? "🟢 Open" : "🔴 Closed", inline: true },
			{ name: "Lore team", value: loreOpen ? "🟢 Open" : "🔴 Closed", inline: true }
		);
	return {
		embeds: [embed],
		components: [
			row(
				button("sapp:start", "Apply for Staff", ButtonStyle.Primary).setDisabled(!open),
				button("lapp:start", "Apply for Lore Team", ButtonStyle.Primary).setDisabled(!loreOpen)
			),
		],
	};
}

function appModal(page, appId = null) {
	const id = page === 1 ? "sapp:page1" : `sapp:page2:${appId}`;
	const modal = new ModalBuilder().setCustomId(id).setTitle(`Staff application (${page}/2)`);
	for (const question of config.StaffQuestions[page - 1]) {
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

function nextPage(appId) {
	return {
		content: "Page 1 saved. One more page to go.",
		components: [row(button(`sapp:next:${appId}`, "Continue", ButtonStyle.Primary))],
	};
}

// facts: what the bot knows about them (filled in by the caller)
function appReview(app, facts = {}) {
	const embed = new EmbedBuilder()
		.setTitle(`Staff application #${app.id}`)
		.addFields(
			{ name: "Discord", value: `<@${app.discord_id}>`, inline: true },
			{ name: "Roblox", value: app.roblox_id ? `[${app.roblox_name ?? app.roblox_id}](${profileLink(app.roblox_id)})` : "not linked", inline: true },
			{ name: "Account created", value: facts.created ? `<t:${facts.created}:D>` : "unknown", inline: true },
			{ name: "In the server since", value: facts.joined ? `<t:${facts.joined}:D>` : "unknown", inline: true },
			{ name: "Character", value: clip(facts.character ?? "none", 200), inline: true },
			{ name: "Last in game", value: facts.lastSeen ? `<t:${facts.lastSeen}:R>` : "never", inline: true },
			{ name: "Events / deaths / voided", value: `${facts.events ?? 0} / ${facts.lost ?? 0} / ${facts.voided ?? 0}`, inline: true },
			{ name: "Bans", value: String(facts.bans ?? 0), inline: true }
		)
		.setTimestamp((app.submitted_at ?? app.created_at) * 1000);
	for (const page of config.StaffQuestions) {
		for (const question of page) {
			const answer = app.answers[question.Id];
			// short here (an embed holds 6000 characters in all), the full answers are in the file
			if (answer || !question.Optional) {
				embed.addFields({ name: question.Label, value: clip(answer, 350) });
			}
		}
	}
	const votes = app.votes.length > 0 ? app.votes.map((id) => `<@${id}>`).join(", ") : "none yet";
	embed.addFields({ name: `Yes votes (${app.votes.length})`, value: votes });
	if (app.interview_channel_id && app.status === "pending") {
		embed.addFields({ name: "Interview", value: `<#${app.interview_channel_id}>` });
	}

	if (app.status === "pending") {
		embed.setColor(config.Colors.Pending).setFooter({ text: "Admins vote, Head / Vice decide" });
		return {
			embeds: [embed],
			components: [
				row(
					button(`sapp:vote:${app.id}`, "Vote Yes", ButtonStyle.Primary),
					button(`sapp:approve:${app.id}`, "Approve", ButtonStyle.Success),
					button(`sapp:deny:${app.id}`, "Deny", ButtonStyle.Danger),
					button(`sapp:interview:${app.id}`, "Interview")
				),
			],
		};
	}
	const approved = app.status === "approved";
	embed.setColor(approved ? config.Colors.Accepted : config.Colors.Denied);
	embed.addFields({
		name: approved ? "✅ Approved" : "❌ Denied",
		value: `by <@${app.reviewer_id}>${app.reason ? `\nReason: ${clip(app.reason, 900)}` : ""}`,
	});
	if (facts.note) {
		embed.setFooter({ text: facts.note });
	}
	return { embeds: [embed], components: [] };
}

// every answer in full, as a text file under the review
function appFile(app) {
	const lines = [`Staff application #${app.id}`, `Roblox: ${app.roblox_name ?? "-"} (${app.roblox_id ?? "-"})`, ""];
	for (const page of config.StaffQuestions) {
		for (const question of page) {
			lines.push(question.Label, String(app.answers[question.Id] || "-"), "");
		}
	}
	return new AttachmentBuilder(Buffer.from(lines.join("\n"), "utf8"), { name: `staff-application-${app.id}.txt` });
}

function reasonModal(customId, title, label, required = false) {
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle(clip(title, 45))
		.addComponents(
			new ActionRowBuilder().addComponents(
				new TextInputBuilder().setCustomId("reason").setLabel(label).setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(required)
			)
		);
}

function interviewIntro(app) {
	return {
		content: `<@${app.discord_id}>, this is your staff interview for application #${app.id}. Someone from the staff team will talk to you here.`,
		components: [row(button(`sapp:closeinterview:${app.id}`, "Close interview", ButtonStyle.Danger))],
		allowedMentions: { users: [app.discord_id] },
	};
}

// ---- the team

function profile(member, stats) {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle(`${rankName(member.rank)}${member.lore ? " / Lore" : ""}`)
		.setDescription(`<@${member.discord_id}>`)
		.addFields(
			{ name: "On the team since", value: `<t:${member.joined_at}:D>`, inline: true },
			{ name: "This week", value: hours(stats.week), inline: true },
			{ name: "All time", value: hours(stats.total), inline: true },
			{ name: "Events hosted / present", value: `${stats.events.hosted} / ${stats.events.present}`, inline: true },
			{ name: "Voids", value: String(stats.voids), inline: true },
			{ name: "Last in game", value: stats.lastSeen ? `<t:${stats.lastSeen}:R>` : "never", inline: true },
			{ name: "Roblox", value: stats.robloxName ? `[${stats.robloxName}](${profileLink(stats.robloxId)})` : "not linked (no in-game permissions)", inline: true },
			{ name: "Leave", value: stats.loa ? `until <t:${stats.loa.ends_at}:D>` : "no", inline: true }
		);
	if (stats.points !== null && stats.points !== undefined) {
		embed.addFields({ name: "Points", value: String(stats.points), inline: true });
	}
	const warnings = stats.warnings.length
		? stats.warnings.map((w) => `**#${w.id}** ${clip(w.reason, 200)} — <t:${w.created_at}:D>, runs out <t:${w.expires_at}:R>`).join("\n")
		: "none";
	embed.addFields({ name: `Warnings (${stats.warnings.length}/${config.Staff.MaxWarnings})`, value: clip(warnings, 1024) });
	if (member.rank === 1 && member.review_at) {
		embed.addFields({ name: "Trial review", value: `<t:${member.review_at}:R>` });
	}
	return { embeds: [embed] };
}

function teamList(members) {
	const lines = [];
	for (let rank = 5; rank >= 1; rank--) {
		const here = members.filter((m) => m.rank === rank);
		if (here.length > 0) {
			lines.push(`**${rankName(rank)}**`, here.map((m) => `<@${m.discord_id}>${m.lore ? " (lore)" : ""}`).join(", "));
		}
	}
	return { embeds: [new EmbedBuilder().setColor(config.Colors.Staff).setTitle(`Staff team (${members.length})`).setDescription(lines.join("\n") || "Nobody yet.")] };
}

function warningPost(warning, count, auto = false) {
	return {
		embeds: [
			new EmbedBuilder()
				.setColor(config.Colors.Warning)
				.setTitle(`Warning ${count}/${config.Staff.MaxWarnings}${count > config.Staff.MaxWarnings ? " — over the limit" : ""}`)
				.setDescription(`<@${warning.discord_id}>\n${clip(warning.reason, 1500)}`)
				.addFields(
					{ name: "By", value: auto ? "the bot (weekly hours)" : `<@${warning.by_id}>`, inline: true },
					{ name: "Runs out", value: `<t:${warning.expires_at}:R>`, inline: true },
					{ name: "Warning", value: `#${warning.id}`, inline: true }
				)
				.setTimestamp(warning.created_at * 1000),
		],
	};
}

function flagPost(flag, warnings, pingIds = []) {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Removed)
		.setTitle("Over the warning limit")
		.setDescription(`<@${flag.discord_id}> has ${warnings.length} warnings. Remove them from the team, or keep them?`)
		.addFields({ name: "Warnings", value: clip(warnings.map((w) => `#${w.id} ${clip(w.reason, 150)}`).join("\n"), 1024) });
	if (flag.status !== "open") {
		embed.addFields({ name: flag.status === "removed" ? "Removed" : "Kept", value: `by <@${flag.decided_by}>` });
		return { content: "", embeds: [embed], components: [] };
	}
	return {
		content: pingIds.map((id) => `<@&${id}>`).join(" "),
		embeds: [embed],
		components: [row(button(`staffflag:remove:${flag.id}`, "Remove", ButtonStyle.Danger), button(`staffflag:keep:${flag.id}`, "Keep", ButtonStyle.Success))],
		allowedMentions: { roles: pingIds },
	};
}

function removalPost(discordId, byId, reason) {
	return {
		embeds: [
			new EmbedBuilder()
				.setColor(config.Colors.Removed)
				.setTitle("Removed from the staff team")
				.setDescription(`<@${discordId}>${reason ? `\n${clip(reason, 1500)}` : ""}`)
				.addFields({ name: "By", value: byId ? `<@${byId}>` : "the bot", inline: true })
				.setTimestamp(),
		],
	};
}

// the live time list
function timeBoard(board, weekStart, loaIds) {
	const need = config.Staff.WeeklyHours * 3600;
	const lines = board.map((m) => {
		const mark = loaIds.has(m.discord_id) ? "💤" : m.seconds >= need ? "✅" : "⏳";
		return `${mark} <@${m.discord_id}> — **${hours(m.seconds)}** / ${rankName(m.rank)}`;
	});
	return {
		embeds: [
			new EmbedBuilder()
				.setColor(config.Colors.Staff)
				.setTitle("Staff time this week")
				.setDescription(clip(lines.join("\n") || "Nobody on the team yet.", 4000))
				.addFields({ name: "Week", value: `since <t:${weekStart}:f>. At least ${config.Staff.WeeklyHours}h on the Staff slot.` })
				.setFooter({ text: "Updated" })
				.setTimestamp(),
		],
		allowedMentions: { parse: [] },
	};
}

function weeklyReport(board, weekStart, warned, excused, pingRoleId) {
	const need = config.Staff.WeeklyHours * 3600;
	const lines = board.map((m) => {
		const mark = excused.has(m.discord_id) ? "💤" : m.seconds >= need ? "✅" : "⚠️";
		return `${mark} <@${m.discord_id}> — **${hours(m.seconds)}**`;
	});
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Staff)
		.setTitle("Weekly staff time")
		.setDescription(clip(lines.join("\n") || "Nobody on the team.", 4000))
		.addFields(
			{ name: "Week", value: `<t:${weekStart}:f> to <t:${Math.floor(Date.now() / 1000)}:f>` },
			{ name: `Warned for under ${config.Staff.WeeklyHours}h`, value: warned.length ? warned.map((id) => `<@${id}>`).join(", ") : "nobody" }
		);
	return {
		content: pingRoleId ? `<@&${pingRoleId}>` : "",
		embeds: [embed],
		allowedMentions: pingRoleId ? { roles: [pingRoleId] } : { parse: [] },
	};
}

function eventLog(operation, { host, present, kia }) {
	const lost = kia.filter((k) => !k.restored).length;
	const voided = kia.filter((k) => k.restored).length;
	const length = operation.ended_at ? hours(operation.ended_at - operation.started_at) : "?";
	return {
		embeds: [
			new EmbedBuilder()
				.setColor(config.Colors.Staff)
				.setTitle(clip(`Event #${operation.id} — ${operation.header ?? "Operation"}`, 256))
				.addFields(
					{ name: "Hosted by", value: host ?? "unknown", inline: true },
					{ name: "Sector", value: clip(operation.map, 100), inline: true },
					{ name: "Length", value: length, inline: true },
					{ name: "Players (most at once)", value: String(operation.deployed ?? 0), inline: true },
					{ name: "Deaths / voided", value: `${lost} / ${voided}`, inline: true },
					{ name: "Started", value: `<t:${operation.started_at}:f>`, inline: true },
					{ name: "Staff on the Staff slot at the end", value: clip(present.length ? present.join(", ") : "nobody", 1024) }
				)
				.setTimestamp((operation.ended_at ?? operation.started_at) * 1000),
		],
		allowedMentions: { parse: [] },
	};
}

function voidLog({ byId, ticket, link, kia }) {
	const embed = new EmbedBuilder()
		.setColor(config.Colors.Accepted)
		.setTitle(`Death voided (appeal #${ticket.id})`)
		.addFields(
			{ name: "Voided by", value: `<@${byId}>`, inline: true },
			{ name: "Player", value: `<@${ticket.discord_id}>${link ? ` / [${link.roblox_name}](${profileLink(link.roblox_id)})` : ""}`, inline: true },
			{ name: "Death", value: kia ? `<t:${kia.at}:f>, ${clip(kia.cause ?? "unknown", 60)} in ${clip(kia.map ?? "?", 60)}` : "not found", inline: false },
			{ name: "Why it was unfair", value: clip(ticket.answers?.unfair, 1024) }
		)
		.setTimestamp();
	if (ticket.answers?.proof) {
		embed.addFields({ name: "Proof", value: clip(ticket.answers.proof, 1024) });
	}
	return { embeds: [embed], allowedMentions: { parse: [] } };
}

function trialReview(member, stats, decided = null) {
	const embed = new EmbedBuilder()
		.setColor(decided ? config.Colors.Concluded : config.Colors.Pending)
		.setTitle("Trial Mod review")
		.setDescription(`<@${member.discord_id}> joined <t:${member.joined_at}:R>.`)
		.addFields(
			{ name: "Time this week / all time", value: `${hours(stats.week)} / ${hours(stats.total)}`, inline: true },
			{ name: "Events hosted / present", value: `${stats.events.hosted} / ${stats.events.present}`, inline: true },
			{ name: "Voids", value: String(stats.voids), inline: true },
			{ name: "Warnings", value: String(stats.warnings.length), inline: true }
		);
	if (decided) {
		embed.addFields({ name: "Decided", value: decided });
		return { embeds: [embed], components: [] };
	}
	return {
		embeds: [embed],
		components: [
			row(
				button(`trial:promote:${member.discord_id}`, "Promote to Mod", ButtonStyle.Success),
				button(`trial:extend:${member.discord_id}`, "Extend a week"),
				button(`trial:remove:${member.discord_id}`, "Remove", ButtonStyle.Danger)
			),
		],
	};
}

module.exports = {
	rankName,
	hours,
	applyPanel,
	appModal,
	nextPage,
	appReview,
	appFile,
	reasonModal,
	interviewIntro,
	profile,
	teamList,
	warningPost,
	flagPost,
	removalPost,
	timeBoard,
	weeklyReport,
	eventLog,
	voidLog,
	trialReview,
};
