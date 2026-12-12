const config = require("../config");
const team = require("../discord/staffTeam");
const ui = require("../discord/loreUi");
const staffUi = require("../discord/staffUi");
const { facts } = require("../discord/appFacts");
const { EPHEMERAL, dm, log } = require("../discord/helpers");

// Lore team applications: three pages, then Accept for interview / Deny. Through to the interview
// they get the candidate role and a card to call them, accept or deny. Accepted, they join the
// staff team as Admin with lore commands, roles everywhere and a one-time staff server invite.

function idOf(interaction) {
	return Number(interaction.customId.split(":")[2]);
}

// the Head, Vice Heads and anyone on the lore team
async function canReview(ctx, interaction, what) {
	if (team.rankOf(ctx, interaction.member) >= 4 || team.isLore(ctx, interaction.member)) {
		return true;
	}
	const reply = { content: `Only the Head, Vice Heads and the lore team can ${what}.`, flags: EPHEMERAL };
	await (interaction.deferred || interaction.replied ? interaction.followUp(reply) : interaction.reply(reply)).catch(() => {});
	return false;
}

async function appsChannel(ctx) {
	return ctx.client.channels.fetch(config.Channels.LoreApps).catch(() => null);
}

async function message(ctx, id) {
	const channel = id ? await appsChannel(ctx) : null;
	return channel ? channel.messages.fetch(id).catch(() => null) : null;
}

async function redraw(ctx, app, note = null) {
	const channel = await appsChannel(ctx);
	const reviewMessage = await message(ctx, app.review_message_id);
	if (reviewMessage) {
		await reviewMessage.edit(ui.review(app, await facts(ctx, app, channel?.guild ?? null))).catch(() => {});
	}
	const interviewMessage = await message(ctx, app.interview_message_id);
	if (interviewMessage) {
		await interviewMessage.edit(ui.interview(app, note)).catch(() => {});
	}
}

// the candidate role, wherever it lives
async function setCandidate(ctx, discordId, on) {
	for (const guild of ctx.client.guilds.cache.values()) {
		if (!guild.roles.cache.has(config.Lore.Candidate)) {
			continue;
		}
		const member = await guild.members.fetch(discordId).catch(() => null);
		if (member && member.roles.cache.has(config.Lore.Candidate) !== on) {
			await (on ? member.roles.add(config.Lore.Candidate, "Lore candidate") : member.roles.remove(config.Lore.Candidate, "Lore candidate")).catch((error) =>
				console.warn(`[Lore] Candidate role for ${discordId}: ${error.message}`)
			);
		}
	}
}

// ---- the form

function blocked(ctx, interaction) {
	const id = interaction.user.id;
	if (!ctx.loreApps.isOpen()) {
		return "Lore team applications are closed right now.";
	}
	if (!ctx.links.get(id)) {
		return "Link your Roblox account first (the **Verify** button on the applications panel).";
	}
	if (ctx.bans.active(id)) {
		return "You can't apply while banned.";
	}
	if (ctx.staff.active(id)?.lore === 1) {
		return "You're already on the lore team.";
	}
	return ctx.loreApps.blocked(id);
}

function answersFor(interaction, page) {
	const answers = {};
	for (const question of config.LoreQuestions[page - 1]) {
		answers[question.Id] = interaction.fields.getTextInputValue(question.Id)?.trim() || "";
	}
	return answers;
}

async function start(interaction, ctx) {
	const problem = blocked(ctx, interaction);
	if (problem) {
		await interaction.reply({ content: problem, flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.form(1));
}

async function page1(interaction, ctx) {
	const problem = blocked(ctx, interaction);
	if (problem) {
		await interaction.reply({ content: problem, flags: EPHEMERAL });
		return;
	}
	const link = ctx.links.get(interaction.user.id);
	const app = ctx.loreApps.start({ discordId: interaction.user.id, robloxId: link.roblox_id, robloxName: link.roblox_name, answers: answersFor(interaction, 1) });
	await interaction.reply({ ...ui.nextPage(app), flags: EPHEMERAL });
}

async function next(interaction, ctx) {
	const [, , id, page] = interaction.customId.split(":");
	const app = ctx.loreApps.get(Number(id));
	if (!app || app.status !== "draft" || app.discord_id !== interaction.user.id || Number(page) !== app.page + 1) {
		await interaction.reply({ content: "That form isn't open anymore. Press **Apply for Lore Team** again.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.form(Number(page), app.id));
}

async function page(interaction, ctx) {
	const [, , id, number] = interaction.customId.split(":");
	const pageNumber = Number(number);
	await interaction.deferUpdate().catch(() => interaction.deferReply({ flags: EPHEMERAL }));
	const app = ctx.loreApps.addPage(Number(id), interaction.user.id, pageNumber, answersFor(interaction, pageNumber));
	if (!app) {
		await interaction.editReply({ content: "That form isn't open anymore. Press **Apply for Lore Team** again.", components: [] });
		return;
	}
	if (app.status === "draft") {
		await interaction.editReply(ui.nextPage(app));
		return;
	}
	const channel = await appsChannel(ctx);
	if (channel) {
		const posted = await channel.send({ ...ui.review(app, await facts(ctx, app, channel.guild)), files: [ui.file(app)] });
		ctx.loreApps.setMessage(app.id, "review", posted.id);
	}
	await log(ctx.client, `📜 <@${app.discord_id}> sent lore team application #${app.id}`);
	await interaction.editReply({ content: "✅ Your lore team application is in. You'll get a DM when there's news.", components: [] });
}

// ---- reviewing

async function accept(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "move lore applications along"))) {
		return;
	}
	await interaction.deferUpdate();
	const app = ctx.loreApps.toInterview(idOf(interaction), interaction.user.id);
	if (!app) {
		await interaction.followUp({ content: "This one has already moved on.", flags: EPHEMERAL });
		return;
	}
	await setCandidate(ctx, app.discord_id, true);
	const channel = await appsChannel(ctx);
	if (channel) {
		const posted = await channel.send(ui.interview(app));
		ctx.loreApps.setMessage(app.id, "interview", posted.id);
	}
	const told = await dm(ctx.client, app.discord_id, ui.Dm.interview());
	await redraw(ctx, ctx.loreApps.get(app.id), told ? null : "⚠️ Their DMs are closed");
	await log(ctx.client, `📜 <@${interaction.user.id}> moved lore application #${app.id} from <@${app.discord_id}> to an interview`);
}

// the voice channel the interviewer is in, as a link
function voiceLink(interaction) {
	const voice = interaction.member?.voice?.channel;
	return voice ? `https://discord.com/channels/${voice.guild.id}/${voice.id}` : null;
}

async function call(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "call lore candidates"))) {
		return;
	}
	await interaction.deferUpdate();
	const app = ctx.loreApps.get(idOf(interaction));
	if (!app || app.status !== "interview") {
		await interaction.followUp({ content: "They aren't waiting for an interview anymore.", flags: EPHEMERAL });
		return;
	}
	const voice = voiceLink(interaction);
	const told = await dm(ctx.client, app.discord_id, ui.Dm.call(voice));
	const fresh = ctx.loreApps.called(app.id, interaction.user.id);
	await redraw(ctx, fresh, told ? null : "⚠️ Couldn't DM them");
	const notes = [told ? "Called." : "Their DMs are closed, so they didn't get it.", voice ? null : "You weren't in a voice channel, so they got no link to join."].filter(Boolean);
	await interaction.followUp({ content: notes.join(" "), flags: EPHEMERAL });
}

async function approve(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "accept lore applicants"))) {
		return;
	}
	await interaction.deferUpdate();
	const app = ctx.loreApps.decide(idOf(interaction), "approved", interaction.user.id);
	if (!app) {
		await interaction.followUp({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	// Admin on the staff team (or whatever higher rank they already have), with lore commands
	const rank = Math.max(ctx.staff.active(app.discord_id)?.rank ?? 0, config.Lore.Rank);
	const { linked } = await team.setRank(ctx, app.discord_id, rank, interaction.user.id);
	await team.setLore(ctx, app.discord_id, true, interaction.user.id);
	await setCandidate(ctx, app.discord_id, false);
	const invite = await team.invite(ctx);
	const told = await dm(ctx.client, app.discord_id, ui.Dm.approved(invite));
	await log(ctx.client, `✅ <@${interaction.user.id}> accepted <@${app.discord_id}> onto the lore team (application #${app.id})`);
	const notes = [told ? "Invite sent by DM" : "⚠️ Couldn't DM them the invite", linked ? null : "not linked to Roblox"].filter(Boolean);
	await redraw(ctx, app, notes.join(" / "));
	if (!told) {
		await interaction.followUp({ content: `Their DMs are closed. Send them this invite yourself: ${invite}`, flags: EPHEMERAL });
	}
}

async function deny(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "deny lore applicants"))) {
		return;
	}
	const app = ctx.loreApps.get(idOf(interaction));
	if (!app || (app.status !== "pending" && app.status !== "interview")) {
		await interaction.reply({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(staffUi.reasonModal(`lapp:denyreason:${app.id}`, `Deny lore application #${app.id}`, "Reason (sent to them, optional)"));
}

async function denyReason(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "deny lore applicants"))) {
		return;
	}
	await interaction.deferUpdate();
	const reason = interaction.fields.getTextInputValue("reason")?.trim() || null;
	const app = ctx.loreApps.decide(idOf(interaction), "denied", interaction.user.id, reason);
	if (!app) {
		await interaction.followUp({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	await setCandidate(ctx, app.discord_id, false);
	const told = await dm(ctx.client, app.discord_id, ui.Dm.denied(reason));
	await redraw(ctx, app, told ? null : "⚠️ Couldn't DM them");
	await log(ctx.client, `❌ <@${interaction.user.id}> denied lore application #${app.id} from <@${app.discord_id}>`);
}

// ---- everyone waiting at once

async function messageOpen(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "message lore candidates"))) {
		return;
	}
	if (ctx.loreApps.candidates().length === 0) {
		await interaction.reply({ content: "Nobody is waiting for an interview.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.messageModal());
}

async function messageSend(interaction, ctx) {
	if (!(await canReview(ctx, interaction, "message lore candidates"))) {
		return;
	}
	await interaction.deferReply({ flags: EPHEMERAL });
	const text = interaction.fields.getTextInputValue("text")?.trim();
	const candidates = ctx.loreApps.candidates();
	let reached = 0;
	const missed = [];
	for (const app of candidates) {
		if (await dm(ctx.client, app.discord_id, ui.Dm.candidates(text, interaction.member?.displayName ?? interaction.user.username ?? "the lore team"))) {
			reached += 1;
		} else {
			missed.push(`<@${app.discord_id}>`);
		}
	}
	await log(ctx.client, `📜 <@${interaction.user.id}> messaged ${reached} lore candidate${reached === 1 ? "" : "s"}`);
	await interaction.editReply({ content: `Sent to ${reached} of ${candidates.length}.${missed.length ? ` DMs closed: ${missed.join(", ")}` : ""}`, allowedMentions: { parse: [] } });
}

module.exports = {
	"lapp:start": start,
	"lapp:page1": page1,
	"lapp:next": next,
	"lapp:page": page,
	"lapp:accept": accept,
	"lapp:call": call,
	"lapp:approve": approve,
	"lapp:deny": deny,
	"lapp:denyreason": denyReason,
	"lapp:message": messageOpen,
	"lapp:messagesend": messageSend,
};
