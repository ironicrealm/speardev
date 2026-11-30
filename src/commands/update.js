const { SlashCommandBuilder } = require("discord.js");
const { EPHEMERAL, isStaff, log } = require("../discord/helpers");
const { applyRoles } = require("../discord/roleUpdate");

// /update                  checks your group rank and fixes your roles
// /update member:@someone  (staff) does it for someone else
// /update everyone:True    (staff) checks every linked member against the group
let sweeping = false;

// Roblox caps how many members a role with early/tester access can hold
function whyBlocked(error) {
	if (String(error?.message).includes("EarlyTesterRoleMemberLimitExceeded")) {
		return "⚠️ Roblox won't let them into the group: the Waved role is full (Roblox's limit for roles with early tester access).";
	}
	return `⚠️ Couldn't let them into the group: ${error?.message}`;
}

function describe(result) {
	const parts = [];
	if (result.added.length) parts.push(`added **${result.added.join(", ")}**`);
	if (result.removed.length) parts.push(`removed **${result.removed.join(", ")}**`);
	if (result.failed.length) parts.push(`couldn't change ${result.failed.join(", ")}`);
	return parts.length ? parts.join(", ") : "roles were already right";
}

async function updateOne(interaction, ctx, user) {
	const self = user.id === interaction.user.id;
	const member = await interaction.guild.members.fetch(user.id).catch(() => null);
	if (!member) {
		await interaction.editReply("They're not in this server.");
		return;
	}
	let blocked = null;
	await ctx.roleSync.catchUp(user.id).catch((error) => {
		blocked = whyBlocked(error);
	});
	let want;
	try {
		want = await ctx.roleSync.check(user.id);
	} catch (error) {
		await interaction.editReply(`Couldn't reach Roblox right now (${error.message}). Try again in a minute.`);
		return;
	}
	if (!want.linked) {
		await interaction.editReply(self ? "You're not verified yet. Use /verify first." : `<@${user.id}> isn't verified.`);
		return;
	}
	const result = await applyRoles(interaction.guild, member, want, { staff: isStaff(member) });
	const rank = want.rank ? `Group rank: **${want.rank}**` : "Not in the group";
	await interaction.editReply({
		content: `${self ? "" : `<@${user.id}> (${want.robloxName}): `}${rank}. ${describe(result)}.${blocked ? `\n${blocked}` : ""}`,
		allowedMentions: { parse: [] },
	});
}

async function updateEveryone(interaction, ctx) {
	if (sweeping) {
		await interaction.editReply("An update for everyone is already running.");
		return;
	}
	sweeping = true;
	try {
		// let in anyone accepted whose join request is waiting, then read the whole group once
		await ctx.groupSync.runOnce();
		// accepted players Roblox still wouldn't let in
		const stuck = ctx.applications.waitingForGroup();
		const members = await ctx.roblox.listMembers();
		const guildMembers = await interaction.guild.members.fetch();
		const tally = { added: [], removed: [], failed: [], checked: 0, notHere: 0 };
		for (const link of ctx.links.all()) {
			const member = guildMembers.get(link.discord_id);
			if (!member) {
				tally.notHere += 1;
				continue;
			}
			tally.checked += 1;
			const want = await ctx.roleSync.check(link.discord_id, members);
			const result = await applyRoles(interaction.guild, member, want, { staff: isStaff(member) });
			for (const name of result.added) tally.added.push(`${link.roblox_name} +${name}`);
			for (const name of result.removed) tally.removed.push(`${link.roblox_name} -${name}`);
			for (const why of result.failed) tally.failed.push(`${link.roblox_name}: ${why}`);
		}
		const list = (items) => (items.length > 15 ? `${items.slice(0, 15).join(", ")} and ${items.length - 15} more` : items.join(", "));
		const lines = [
			`Checked **${tally.checked}** linked members against the group (${members.size} in the group).`,
			tally.added.length ? `Given: ${list(tally.added)}` : "Nobody was missing a role.",
			tally.removed.length ? `Taken: ${list(tally.removed)}` : null,
			tally.failed.length ? `Couldn't change: ${list(tally.failed)}` : null,
			tally.notHere ? `${tally.notHere} linked accounts aren't in this server.` : null,
			stuck.length
				? `⚠️ ${stuck.length} accepted players still can't get into the group (${list(stuck.map((app) => app.roblox_name))}). If the bot's error log says EarlyTesterRoleMemberLimitExceeded, the Waved role is full on Roblox's side.`
				: null,
		].filter(Boolean);
		await interaction.editReply({ content: lines.join("\n").slice(0, 1990), allowedMentions: { parse: [] } });
		await log(interaction.client, `🔄 <@${interaction.user.id}> ran /update for everyone: ${tally.added.length} given, ${tally.removed.length} taken`);
	} catch (error) {
		await interaction.editReply(`The update stopped: ${error.message}`);
	} finally {
		sweeping = false;
	}
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName("update")
		.setDescription("Update your Discord roles from your Roblox group rank")
		.addUserOption((option) => option.setName("member").setDescription("Staff: update someone else"))
		.addBooleanOption((option) => option.setName("everyone").setDescription("Staff: update every linked member")),

	async run(interaction, ctx) {
		const target = interaction.options.getUser("member");
		const everyone = interaction.options.getBoolean("everyone");
		if ((target && target.id !== interaction.user.id) || everyone) {
			if (!isStaff(interaction.member)) {
				await interaction.reply({ content: "Only staff can update other members.", flags: EPHEMERAL });
				return;
			}
		}
		await interaction.deferReply({ flags: EPHEMERAL });
		if (everyone) {
			await updateEveryone(interaction, ctx);
		} else {
			await updateOne(interaction, ctx, target ?? interaction.user);
		}
	},
};
