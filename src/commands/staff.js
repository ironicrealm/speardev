const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const team = require("../discord/staffTeam");
const ui = require("../discord/staffUi");
const shop = require("../discord/staffShop");
const { EPHEMERAL, dm, logTo } = require("../discord/helpers");

// /staff: the staff team. Profiles and the list for any staff member, the rest by rank.

const RANK_CHOICES = config.Staff.Ranks.map((name, i) => ({ name, value: i + 1 }));

function userOption(option, description = "Who") {
	return option.setName("user").setDescription(description).setRequired(true);
}

module.exports = {
	staff: true,
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("staff")
		.setDescription("The staff team")
		.addSubcommand((sub) =>
			sub
				.setName("profile")
				.setDescription("A staff member's rank, time, events, voids and warnings")
				.addUserOption((o) => o.setName("user").setDescription("Who (you if left out)"))
		)
		.addSubcommand((sub) => sub.setName("list").setDescription("Everyone on the team"))
		.addSubcommand((sub) =>
			sub
				.setName("set")
				.setDescription("Add someone to the team or change their rank (Vice Head and up)")
				.addUserOption((o) => userOption(o))
				.addIntegerOption((o) => o.setName("rank").setDescription("Rank").setRequired(true).addChoices(...RANK_CHOICES))
		)
		.addSubcommand((sub) =>
			sub
				.setName("lore")
				.setDescription("Give or take lore commands (Vice Head and up)")
				.addUserOption((o) => userOption(o))
				.addStringOption((o) =>
					o.setName("access").setDescription("On or off").setRequired(true).addChoices({ name: "On", value: "on" }, { name: "Off", value: "off" })
				)
		)
		.addSubcommand((sub) =>
			sub
				.setName("warn")
				.setDescription(`Warn a staff member (Admin and up). ${config.Staff.MaxWarnings} at most, they run out`)
				.addUserOption((o) => userOption(o))
				.addStringOption((o) => o.setName("reason").setDescription("What for").setRequired(true).setMaxLength(500))
		)
		.addSubcommand((sub) =>
			sub
				.setName("unwarn")
				.setDescription("Take back a warning (Vice Head and up)")
				.addUserOption((o) => userOption(o))
				.addIntegerOption((o) => o.setName("warning").setDescription("Warning number (their newest if left out)"))
		)
		.addSubcommand((sub) =>
			sub
				.setName("remove")
				.setDescription("Remove someone from the staff team (Vice Head and up)")
				.addUserOption((o) => userOption(o))
				.addStringOption((o) => o.setName("reason").setDescription("Why (sent to them)").setMaxLength(500))
		)
		.addSubcommand((sub) => sub.setName("report").setDescription("Post this week's time report now and start a new week (Head)"))
		.addSubcommandGroup((group) =>
			group
				.setName("points")
				.setDescription("Staff shop points")
				.addSubcommand((sub) =>
					sub
						.setName("view")
						.setDescription("Someone's points and what they earned lately")
						.addUserOption((o) => o.setName("user").setDescription("Who (you if left out)"))
				)
				.addSubcommand((sub) =>
					sub
						.setName("give")
						.setDescription("Give points for good work (Vice Head and up)")
						.addUserOption((o) => userOption(o))
						.addIntegerOption((o) => o.setName("amount").setDescription("How many").setRequired(true).setMinValue(1).setMaxValue(1000))
						.addStringOption((o) => o.setName("reason").setDescription("What for (they see it)").setRequired(true).setMaxLength(200))
				)
				.addSubcommand((sub) =>
					sub
						.setName("take")
						.setDescription("Take points away (Vice Head and up)")
						.addUserOption((o) => userOption(o))
						.addIntegerOption((o) => o.setName("amount").setDescription("How many").setRequired(true).setMinValue(1).setMaxValue(10000))
						.addStringOption((o) => o.setName("reason").setDescription("Why (they see it)").setRequired(true).setMaxLength(200))
				)
		),

	async run(interaction, ctx) {
		const sub = interaction.options.getSubcommand();
		const me = interaction.user.id;
		const target = interaction.options.getUser("user");

		if (interaction.options.getSubcommandGroup?.(false) === "points") {
			await points(interaction, ctx, sub, me, target);
			return;
		}

		if (sub === "profile") {
			const id = target?.id ?? me;
			const record = ctx.staff.active(id);
			if (!record) {
				await interaction.reply({ content: `<@${id}> isn't on the staff team.`, flags: EPHEMERAL, allowedMentions: { parse: [] } });
				return;
			}
			await interaction.reply({ ...ui.profile(record, team.stats(ctx, record)), flags: EPHEMERAL });
			return;
		}

		if (sub === "list") {
			await interaction.reply({ ...ui.teamList(ctx.staff.all()), flags: EPHEMERAL, allowedMentions: { parse: [] } });
			return;
		}

		if (sub === "set") {
			if (!(await team.need(ctx, interaction, 4, "change ranks"))) {
				return;
			}
			const rank = interaction.options.getInteger("rank");
			const mine = team.rankOf(ctx, interaction.member);
			if (target.id === me) {
				await interaction.reply({ content: "You can't change your own rank.", flags: EPHEMERAL });
				return;
			}
			if (target.bot) {
				await interaction.reply({ content: "Bots can't be staff.", flags: EPHEMERAL });
				return;
			}
			// the Vice Head can hand out up to Admin, and only change people below them
			if (mine < 5 && (rank >= mine || !team.above(ctx, interaction.member, target.id))) {
				await interaction.reply({ content: `Only the Head can make someone ${ui.rankName(rank)} or change a ${ui.rankName(mine)}'s rank.`, flags: EPHEMERAL });
				return;
			}
			await interaction.deferReply({ flags: EPHEMERAL });
			const { linked } = await team.setRank(ctx, target.id, rank, me);
			await interaction.editReply({
				content: [
					`<@${target.id}> is now **${ui.rankName(rank)}**. Roles are given in every server.`,
					linked ? "In-game permissions follow the next time they're in a server." : "⚠️ They haven't linked Roblox, so nothing changes in game until they `/verify`.",
				].join("\n"),
				allowedMentions: { parse: [] },
			});
			return;
		}

		if (sub === "lore") {
			if (!(await team.need(ctx, interaction, 4, "give lore commands"))) {
				return;
			}
			if (!ctx.staff.active(target.id)) {
				await interaction.reply({ content: "They need to be on the staff team first.", flags: EPHEMERAL });
				return;
			}
			const on = interaction.options.getString("access") === "on";
			await team.setLore(ctx, target.id, on, me);
			await interaction.reply({ content: `<@${target.id}> ${on ? "can now use" : "can no longer use"} lore commands.`, flags: EPHEMERAL, allowedMentions: { parse: [] } });
			return;
		}

		if (sub === "warn") {
			if (!(await team.need(ctx, interaction, 3, "warn staff"))) {
				return;
			}
			if (!ctx.staff.active(target.id)) {
				await interaction.reply({ content: "They aren't on the staff team.", flags: EPHEMERAL });
				return;
			}
			if (target.id === me || !team.above(ctx, interaction.member, target.id)) {
				await interaction.reply({ content: "You can only warn staff below your rank.", flags: EPHEMERAL });
				return;
			}
			await interaction.deferReply({ flags: EPHEMERAL });
			const { count } = await team.warn(ctx, target.id, interaction.options.getString("reason"), me);
			const over = count > config.Staff.MaxWarnings;
			await interaction.editReply({
				content: `Warned <@${target.id}> (${count}/${config.Staff.MaxWarnings}).${over ? " That's over the limit: Head / Vice have been asked to decide." : ""}`,
				allowedMentions: { parse: [] },
			});
			return;
		}

		if (sub === "unwarn") {
			if (!(await team.need(ctx, interaction, 4, "take back warnings"))) {
				return;
			}
			const warning = ctx.staff.revokeWarning(target.id, me, interaction.options.getInteger("warning"));
			if (!warning) {
				await interaction.reply({ content: "No warning like that to take back.", flags: EPHEMERAL });
				return;
			}
			await team.send(ctx, config.Staff.Channels.Warnings, {
				content: `↩️ Warning #${warning.id} for <@${target.id}> taken back by <@${me}>.`,
				allowedMentions: { parse: [] },
			});
			await interaction.reply({ content: `Took back warning #${warning.id}.`, flags: EPHEMERAL });
			return;
		}

		if (sub === "remove") {
			if (!(await team.need(ctx, interaction, 4, "remove staff"))) {
				return;
			}
			if (!ctx.staff.active(target.id)) {
				await interaction.reply({ content: "They aren't on the staff team.", flags: EPHEMERAL });
				return;
			}
			if (target.id === me || !team.above(ctx, interaction.member, target.id)) {
				await interaction.reply({ content: "You can only remove staff below your rank.", flags: EPHEMERAL });
				return;
			}
			await interaction.deferReply({ flags: EPHEMERAL });
			await team.removeMember(ctx, target.id, me, interaction.options.getString("reason"));
			await interaction.editReply({ content: `<@${target.id}> is off the staff team. Roles and in-game permissions are gone.`, allowedMentions: { parse: [] } });
			return;
		}

		if (sub === "report") {
			if (!(await team.need(ctx, interaction, 5, "post the report early"))) {
				return;
			}
			await interaction.deferReply({ flags: EPHEMERAL });
			await team.weeklyReport(ctx);
			await interaction.editReply({ content: "Report posted, new week started." });
		}
	},
};

// /staff points view / give / take
async function points(interaction, ctx, sub, me, target) {
	if (sub === "view") {
		const id = target?.id ?? me;
		if (!ctx.staff.active(id)) {
			await interaction.reply({ content: `<@${id}> isn't on the staff team.`, flags: EPHEMERAL, allowedMentions: { parse: [] } });
			return;
		}
		await interaction.reply({ ...shop.wallet(ctx, id), content: id === me ? undefined : `<@${id}>`, flags: EPHEMERAL, allowedMentions: { parse: [] } });
		return;
	}
	if (!(await team.need(ctx, interaction, 4, `${sub} points`))) {
		return;
	}
	if (!ctx.staff.active(target.id)) {
		await interaction.reply({ content: "They aren't on the staff team.", flags: EPHEMERAL });
		return;
	}
	if (target.id === me) {
		await interaction.reply({ content: "You can't change your own points.", flags: EPHEMERAL });
		return;
	}
	const amount = interaction.options.getInteger("amount");
	const reason = interaction.options.getString("reason");
	let changed = amount;
	if (sub === "give") {
		ctx.points.add(target.id, amount, reason, me);
	} else {
		changed = ctx.points.take(target.id, amount, reason, me);
	}
	const balance = ctx.points.balance(target.id);
	const sign = sub === "give" ? "+" : "-";
	await logTo(ctx.client, [config.Staff.Channels.ShopLog], `🪙 <@${me}> ${sub === "give" ? "gave" : "took"} ${changed} points ${sub === "give" ? "to" : "from"} <@${target.id}>: ${reason}`);
	await dm(ctx.client, target.id, `🪙 ${sign}${changed} staff points: ${reason}\nYou have ${balance}.`);
	await interaction.reply({ content: `${sign}${changed} points for <@${target.id}>. They have ${balance}.`, flags: EPHEMERAL, allowedMentions: { parse: [] } });
}
