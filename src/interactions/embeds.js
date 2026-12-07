const { EmbedBuilder } = require("discord.js");
const config = require("../config");
const pending = require("../discord/pending");
const { EPHEMERAL, log } = require("../discord/helpers");

// The /embed form: builds the embed and posts it (or changes the one being edited).

async function send(interaction, ctx) {
	const data = pending.take(interaction.customId.split(":")[2]);
	if (!data || data.userId !== interaction.user.id) {
		await interaction.reply({ content: "That form expired. Run `/embed` again.", flags: EPHEMERAL });
		return;
	}
	const field = (id) => interaction.fields.getTextInputValue(id).trim();
	const title = field("title");
	const description = field("description");
	const author = field("author");
	const footer = field("footer");
	const content = field("content");
	if (!title && !description && !author) {
		await interaction.reply({ content: "Give it a title or some text.", flags: EPHEMERAL });
		return;
	}

	// editing keeps whatever wasn't changed (colour, pictures)
	const embed = data.old ? EmbedBuilder.from(data.old) : new EmbedBuilder().setColor(config.Colors.Main);
	embed.setTitle(title || null).setDescription(description || null);
	embed.setAuthor(author ? { name: author } : null);
	embed.setFooter(footer ? { text: footer } : null);
	if (data.color !== null) {
		embed.setColor(data.color);
	}
	if (data.image) {
		embed.setImage(data.image);
	}
	if (data.thumbnail) {
		embed.setThumbnail(data.thumbnail);
	}
	if (data.timestamp !== null) {
		embed.setTimestamp(data.timestamp ? Date.now() : null);
	}

	await interaction.deferReply({ flags: EPHEMERAL });
	const channel = await ctx.client.channels.fetch(data.channelId).catch(() => null);
	if (!channel) {
		await interaction.editReply("I can't reach that channel any more.");
		return;
	}
	const payload = { content: content || "", embeds: [embed], allowedMentions: { parse: ["users", "roles", "everyone"] } };
	let message;
	try {
		if (data.messageId) {
			message = await channel.messages.fetch(data.messageId);
			// an edit never pings again
			message = await message.edit({ ...payload, allowedMentions: { parse: [] } });
		} else {
			message = await channel.send(payload);
		}
	} catch (error) {
		await interaction.editReply(`Couldn't post it: ${error.message}`);
		return;
	}
	await interaction.editReply(`${data.messageId ? "Changed" : "Posted"} in ${channel.guild.name} / <#${channel.id}>: ${message.url}`);
	await log(ctx.client, `📝 <@${interaction.user.id}> ${data.messageId ? "edited" : "posted"} an embed in **${channel.guild.name}** / <#${channel.id}>: ${message.url}`);
}

module.exports = { "embed:send": send };
