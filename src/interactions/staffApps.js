const { ChannelType, PermissionFlagsBits } = require("discord.js");
const config = require("../config");
const team = require("../discord/staffTeam");
const ui = require("../discord/staffUi");
const { EPHEMERAL, dm, log } = require("../discord/helpers");

// Staff applications: the two-page form, then Vote Yes (Admins) and Approve / Deny / Interview (Head, Vice).
// Approving makes them a Trial Mod: roles everywhere, a one-time invite to the staff server, permissions in game.

function idOf(interaction) {
	return Number(interaction.customId.split(":")[2]);
}

const createdCache = new Map();

// what the bot knows about the applicant, for the review
async function facts(ctx, app, guild) {
	const out = {};
	if (app.roblox_id) {
		if (!createdCache.has(app.roblox_id)) {
			const user = await ctx.roblox.getUser(app.roblox_id).catch(() => null);
			createdCache.set(app.roblox_id, user?.created ? Math.floor(Date.parse(user.created) / 1000) : null);
		}
		out.created = createdCache.get(app.roblox_id);
		const character = ctx.characters.get(app.roblox_id);
		if (character?.alive) {
			const level = character.data?.level ? `, level ${character.data.level}` : "";
			out.character = `${character.name}${character.squadron ? ` (${character.squadron})` : ""}${level}`;
		}
		out.lastSeen = ctx.operations.lastSeen(app.roblox_id);
		out.events = ctx.operations.eventsAttended(app.roblox_id);
		Object.assign(out, ctx.operations.deathStats(app.roblox_id));
	}
	out.bans = ctx.db.prepare("SELECT COUNT(*) AS n FROM bans WHERE discord_id = ?").get(app.discord_id).n;
	const member = guild ? await guild.members.fetch(app.discord_id).catch(() => null) : null;
	out.joined = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;
	return out;
}

async function render(ctx, app, guild, note) {
	return ui.appReview(app, { ...(await facts(ctx, app, guild)), note });
}

async function reviewGuild(ctx) {
	const channel = await ctx.client.channels.fetch(config.Channels.StaffApps).catch(() => null);
	return { channel, guild: channel?.guild ?? null };
}

// ---- the form

function blocked(ctx, interaction) {
	const id = interaction.user.id;
	if (!ctx.staffApps.isOpen()) {
		return "Staff applications are closed right now.";
	}
	if (!ctx.links.get(id)) {
		return "Link your Roblox account first (the **Verify** button on the applications panel).";
	}
	if (ctx.bans.active(id)) {
		return "You can't apply while banned.";
	}
	if (ctx.staff.active(id)) {
		return "You're already on the staff team.";
	}
	return ctx.staffApps.blocked(id);
}

async function start(interaction, ctx) {
	const problem = blocked(ctx, interaction);
	if (problem) {
		await interaction.reply({ content: problem, flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.appModal(1));
}

function answersFor(interaction, page) {
	const answers = {};
	for (const question of config.StaffQuestions[page - 1]) {
		answers[question.Id] = interaction.fields.getTextInputValue(question.Id)?.trim() || "";
	}
	return answers;
}

async function page1(interaction, ctx) {
	const problem = blocked(ctx, interaction);
	if (problem) {
		await interaction.reply({ content: problem, flags: EPHEMERAL });
		return;
	}
	const link = ctx.links.get(interaction.user.id);
	const app = ctx.staffApps.startDraft({
		discordId: interaction.user.id,
		robloxId: link.roblox_id,
		robloxName: link.roblox_name,
		answers: answersFor(interaction, 1),
	});
	await interaction.reply({ ...ui.nextPage(app.id), flags: EPHEMERAL });
}

async function next(interaction, ctx) {
	const app = ctx.staffApps.get(idOf(interaction));
	if (!app || app.status !== "draft" || app.discord_id !== interaction.user.id) {
		await interaction.reply({ content: "That form isn't open anymore. Press **Apply for Staff** again.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.appModal(2, app.id));
}

async function page2(interaction, ctx) {
	await interaction.deferUpdate().catch(() => interaction.deferReply({ flags: EPHEMERAL }));
	const app = ctx.staffApps.submit(idOf(interaction), interaction.user.id, answersFor(interaction, 2));
	if (!app) {
		await interaction.editReply({ content: "That form isn't open anymore. Press **Apply for Staff** again.", components: [] });
		return;
	}
	const { channel, guild } = await reviewGuild(ctx);
	if (channel) {
		const message = await channel.send({ ...(await render(ctx, app, guild)), files: [ui.appFile(app)] });
		ctx.staffApps.setMessage(app.id, "review", message.id);
	}
	await log(ctx.client, `👮 <@${app.discord_id}> sent staff application #${app.id}`);
	await interaction.editReply({ content: "✅ Your staff application is in. You'll get a DM when it's decided.", components: [] });
}

// ---- reviewing

async function refresh(interaction, ctx, app, note) {
	await interaction.message?.edit(await render(ctx, app, interaction.guild, note)).catch(() => {});
}

async function vote(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 3, "vote on applications"))) {
		return;
	}
	await interaction.deferUpdate();
	const app = ctx.staffApps.toggleVote(idOf(interaction), interaction.user.id);
	if (!app) {
		await interaction.followUp({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	await refresh(interaction, ctx, app);
}

async function approve(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 4, "approve applications"))) {
		return;
	}
	await interaction.deferUpdate();
	const app = ctx.staffApps.decide(idOf(interaction), "approved", interaction.user.id);
	if (!app) {
		await interaction.followUp({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	await refresh(interaction, ctx, app, "Making them a Trial Mod…");
	const { linked } = await team.setRank(ctx, app.discord_id, 1, interaction.user.id);
	const invite = await team.invite(ctx);
	const told = await dm(
		ctx.client,
		app.discord_id,
		[
			"🎉 Your staff application was **approved**. Welcome to the Spearhead staff team, Trial Mod!",
			`Join the staff server here (this link works once): ${invite}`,
			"Your roles are given as soon as you join. Your staff permissions in game come with them.",
		].join("\n")
	);
	await log(ctx.client, `✅ <@${interaction.user.id}> approved staff application #${app.id} from <@${app.discord_id}>`);
	const notes = [told ? "Invite sent by DM" : "⚠️ Couldn't DM them the invite", linked ? null : "not linked to Roblox"].filter(Boolean);
	await refresh(interaction, ctx, app, notes.join(" / "));
	if (!told) {
		await interaction.followUp({ content: `Their DMs are closed. Send them this invite yourself: ${invite}`, flags: EPHEMERAL });
	}
}

async function deny(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 4, "deny applications"))) {
		return;
	}
	const app = ctx.staffApps.get(idOf(interaction));
	if (!app || app.status !== "pending") {
		await interaction.reply({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	await interaction.showModal(ui.reasonModal(`sapp:denyreason:${app.id}`, `Deny staff application #${app.id}`, "Reason (sent to them, optional)"));
}

async function denyReason(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 4, "deny applications"))) {
		return;
	}
	await interaction.deferUpdate();
	const reason = interaction.fields.getTextInputValue("reason")?.trim() || null;
	const app = ctx.staffApps.decide(idOf(interaction), "denied", interaction.user.id, reason);
	if (!app) {
		await interaction.followUp({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	await refresh(interaction, ctx, app);
	await dm(
		ctx.client,
		app.discord_id,
		[
			"Your Spearhead staff application wasn't accepted this time.",
			reason ? `Reason: ${reason}` : null,
			`You can apply again in ${config.Staff.ApplyCooldownDays} days.`,
		]
			.filter(Boolean)
			.join("\n")
	);
	await log(ctx.client, `❌ <@${interaction.user.id}> denied staff application #${app.id} from <@${app.discord_id}>`);
}

// a private channel with the applicant, Head / Vice and Admins
async function interview(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 4, "start interviews"))) {
		return;
	}
	const app = ctx.staffApps.get(idOf(interaction));
	if (!app || app.status !== "pending") {
		await interaction.reply({ content: "This one is already decided.", flags: EPHEMERAL });
		return;
	}
	if (app.interview_channel_id) {
		await interaction.reply({ content: `There's already an interview: <#${app.interview_channel_id}>`, flags: EPHEMERAL });
		return;
	}
	await interaction.deferReply({ flags: EPHEMERAL });
	const guild = interaction.guild;
	const applicant = await guild.members.fetch(app.discord_id).catch(() => null);
	if (!applicant) {
		await interaction.editReply({ content: "They aren't in this server anymore." });
		return;
	}
	const access = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles];
	const roles = [config.Staff.Roles.Main[4], config.Staff.Roles.Main[5], config.Staff.Roles.Main[3]].filter((id, i, all) => id && all.indexOf(id) === i && guild.roles.cache.has(id));
	const channel = await guild.channels.create({
		name: `staff-interview-${String(app.roblox_name ?? app.id).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.slice(0, 90),
		type: ChannelType.GuildText,
		parent: config.TicketCategory,
		topic: `Staff application #${app.id}`,
		permissionOverwrites: [
			{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
			{ id: app.discord_id, allow: access },
			{ id: interaction.user.id, allow: access },
			{ id: ctx.client.user.id, allow: [...access, PermissionFlagsBits.ManageChannels] },
			...roles.map((id) => ({ id, allow: access })),
		],
	});
	await channel.send(ui.interviewIntro(app));
	ctx.staffApps.setMessage(app.id, "interview", channel.id);
	const fresh = ctx.staffApps.get(app.id);
	if (fresh.review_message_id && interaction.message) {
		await refresh(interaction, ctx, fresh);
	}
	await interaction.editReply({ content: `Interview opened: <#${channel.id}>` });
}

async function closeInterview(interaction, ctx) {
	if (!(await team.need(ctx, interaction, 4, "close interviews"))) {
		return;
	}
	const app = ctx.staffApps.get(idOf(interaction));
	await interaction.reply({ content: "Closing in a few seconds." });
	if (app) {
		ctx.staffApps.setMessage(app.id, "interview", null);
	}
	setTimeout(() => interaction.channel?.delete().catch(() => {}), 5000);
	// the review card stops pointing at it
	const { channel } = await reviewGuild(ctx);
	const message = app?.review_message_id && channel ? await channel.messages.fetch(app.review_message_id).catch(() => null) : null;
	if (message) {
		await message.edit(await render(ctx, ctx.staffApps.get(app.id), channel.guild)).catch(() => {});
	}
}

module.exports = {
	"sapp:start": start,
	"sapp:page1": page1,
	"sapp:next": next,
	"sapp:page2": page2,
	"sapp:vote": vote,
	"sapp:approve": approve,
	"sapp:deny": deny,
	"sapp:denyreason": denyReason,
	"sapp:interview": interview,
	"sapp:closeinterview": closeInterview,
};
