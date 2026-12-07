const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const picker = require("../discord/channelPicker");
const pending = require("../discord/pending");
const ui = require("../discord/eventsUi");
const events = require("../discord/events");
const { parseWhen, validZone } = require("../core/when");
const { EPHEMERAL, log } = require("../discord/helpers");

// /event create | cancel: schedule an operation on Discord. People answer Attending / Maybe / Can't make it,
// get a ping before it starts and when it does.

const ZONES = [
	"Europe/Berlin", "Europe/London", "Europe/Paris", "Europe/Moscow", "America/New_York", "America/Chicago", "America/Denver",
	"America/Los_Angeles", "America/Sao_Paulo", "Asia/Manila", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "UTC",
];

module.exports = {
	staff: true,
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("event")
		.setDescription("Schedule an operation on Discord")
		.addSubcommand((sub) =>
			sub
				.setName("create")
				.setDescription("Schedule an operation (the briefing goes in the form after)")
				.addStringOption((option) => option.setName("title").setDescription("What it's called").setRequired(true).setMaxLength(256))
				.addStringOption((option) =>
					option.setName("time").setDescription('When: "2026-12-08 20:00", "tomorrow 8pm", "20:00", "in 2h"').setRequired(true).setMaxLength(60)
				)
				.addStringOption((option) => option.setName("channel").setDescription("Where it's posted (any server)").setAutocomplete(true))
				.addStringOption((option) => option.setName("timezone").setDescription(`The time is read in this zone (default ${config.Events.Timezone})`).setAutocomplete(true))
				.addRoleOption((option) => option.setName("ping").setDescription("Role to ping when it's posted"))
		)
		.addSubcommand((sub) =>
			sub
				.setName("cancel")
				.setDescription("Cancel a scheduled operation")
				.addIntegerOption((option) => option.setName("operation").setDescription("Which one").setRequired(true).setAutocomplete(true))
		),

	async autocomplete(interaction, ctx) {
		const focused = interaction.options.getFocused(true);
		let list = [];
		if (focused.name === "channel") {
			list = picker.choices(ctx.client, focused.value, config.GuildId);
		} else if (focused.name === "timezone") {
			const typed = String(focused.value).toLowerCase();
			list = ZONES.filter((zone) => zone.toLowerCase().includes(typed)).map((zone) => ({ name: zone, value: zone }));
			if (typed && validZone(focused.value) && !list.some((c) => c.value === focused.value)) {
				list.unshift({ name: focused.value, value: focused.value });
			}
		} else if (focused.name === "operation") {
			list = ctx.events
				.open()
				.map((event) => ({ name: `${String(event.id).padStart(2, "0")} · ${event.title}`.slice(0, 100), value: event.id }));
		}
		await interaction.respond(list.slice(0, 25)).catch(() => {});
	},

	async run(interaction, ctx) {
		const sub = interaction.options.getSubcommand();

		if (sub === "cancel") {
			const event = ctx.events.get(interaction.options.getInteger("operation"));
			if (!event || event.cancelled || event.closed) {
				await interaction.reply({ content: "That operation isn't open.", flags: EPHEMERAL });
				return;
			}
			await interaction.deferReply({ flags: EPHEMERAL });
			const rsvps = ctx.events.rsvps(event.id);
			const message = await events.refresh(ctx, ctx.events.cancel(event.id));
			await events.ping(message, [...rsvps.going, ...rsvps.maybe], `**${event.title}** has been cancelled.`);
			await log(ctx.client, `🗓️ <@${interaction.user.id}> cancelled operation ${event.id} (**${event.title}**)`);
			await interaction.editReply(`Cancelled **${event.title}**.`);
			return;
		}

		const zone = interaction.options.getString("timezone") || config.Events.Timezone;
		const when = parseWhen(interaction.options.getString("time"), zone);
		if (!when.ok) {
			await interaction.reply({ content: when.reason, flags: EPHEMERAL });
			return;
		}
		const channelValue = interaction.options.getString("channel") || config.Events.Channel || interaction.channelId;
		const target = await picker.resolve(ctx.client, channelValue);
		if (!target.ok) {
			await interaction.reply({ content: target.reason, flags: EPHEMERAL });
			return;
		}
		// a role picked here, or the role with the same name in the other server
		const role = interaction.options.getRole("ping");
		let pingRoleId = null;
		if (role) {
			pingRoleId = target.channel.guild.id === interaction.guildId ? role.id : target.channel.guild.roles.cache.find((r) => r.name === role.name)?.id ?? null;
		}
		const key = pending.put({
			userId: interaction.user.id,
			title: interaction.options.getString("title").trim(),
			startsAt: when.at,
			channelId: target.channel.id,
			guildId: target.channel.guild.id,
			pingRoleId,
		});
		await interaction.showModal(ui.eventModal(key));
	},
};
