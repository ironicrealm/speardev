const { SlashCommandBuilder } = require("discord.js");
const config = require("../config");
const picker = require("../discord/channelPicker");
const pending = require("../discord/pending");
const ui = require("../discord/eventsUi");
const { EPHEMERAL } = require("../discord/helpers");

// /embed: write an embed and post it in any channel of any server the bot is in (narrations, notices).
// The text goes in a form; colour, pictures and where it goes are options. edit: change one the bot posted.

function link(value) {
	const text = String(value ?? "").trim();
	return /^https?:\/\/\S+$/i.test(text) ? text : null;
}

// a message link -> { guildId, channelId, messageId }
function messageLink(value) {
	const match = String(value ?? "").match(/channels\/(\d+|@me)\/(\d+)\/(\d+)/);
	return match ? { channelId: match[2], messageId: match[3] } : null;
}

module.exports = {
	staff: true,
	everywhere: true,
	data: new SlashCommandBuilder()
		.setName("embed")
		.setDescription("Write an embed and post it in any channel the bot is in")
		.addStringOption((option) => option.setName("channel").setDescription("Where it goes (any server)").setAutocomplete(true))
		.addStringOption((option) => option.setName("color").setDescription("Hex colour, e.g. #8cd7ff").setMaxLength(7))
		.addStringOption((option) => option.setName("image").setDescription("Big picture under the text (link)").setMaxLength(500))
		.addStringOption((option) => option.setName("thumbnail").setDescription("Small picture in the corner (link)").setMaxLength(500))
		.addBooleanOption((option) => option.setName("timestamp").setDescription("Show the time it was posted"))
		.addStringOption((option) => option.setName("edit").setDescription("Link to an embed the bot posted, to change it instead")),

	async autocomplete(interaction, ctx) {
		await interaction.respond(picker.choices(ctx.client, interaction.options.getFocused(), config.GuildId)).catch(() => {});
	},

	async run(interaction, ctx) {
		const options = interaction.options;
		const color = options.getString("color");
		if (color && !/^#?[0-9a-f]{6}$/i.test(color)) {
			await interaction.reply({ content: "Colours look like `#8cd7ff`.", flags: EPHEMERAL });
			return;
		}
		for (const name of ["image", "thumbnail"]) {
			if (options.getString(name) && !link(options.getString(name))) {
				await interaction.reply({ content: `The ${name} has to be a link starting with https://`, flags: EPHEMERAL });
				return;
			}
		}
		const data = {
			userId: interaction.user.id,
			color: color ? parseInt(color.replace("#", ""), 16) : null,
			image: link(options.getString("image")),
			thumbnail: link(options.getString("thumbnail")),
			timestamp: options.getBoolean("timestamp"),
		};
		let prefill = {};

		const editing = options.getString("edit");
		if (editing) {
			const where = messageLink(editing);
			const channel = where && (await ctx.client.channels.fetch(where.channelId).catch(() => null));
			const message = channel && (await channel.messages.fetch(where.messageId).catch(() => null));
			if (!message || message.author.id !== ctx.client.user.id) {
				await interaction.reply({ content: "That has to be a link to a message the bot posted.", flags: EPHEMERAL });
				return;
			}
			const old = message.embeds[0];
			data.channelId = channel.id;
			data.messageId = message.id;
			data.old = old ? old.toJSON() : null;
			prefill = {
				editing: true,
				title: old?.title,
				description: old?.description,
				author: old?.author?.name,
				footer: old?.footer?.text,
				content: message.content,
			};
		} else {
			const target = await picker.resolve(ctx.client, options.getString("channel"));
			if (!target.ok) {
				await interaction.reply({ content: target.reason, flags: EPHEMERAL });
				return;
			}
			data.channelId = target.channel.id;
		}
		await interaction.showModal(ui.embedModal(pending.put(data), prefill));
	},
};
