const config = require("../config");
const pending = require("../discord/pending");
const ui = require("../discord/eventsUi");
const { EPHEMERAL, log } = require("../discord/helpers");

// /event: the briefing form, and people answering Attending / Maybe / Can't make it.

async function create(interaction, ctx) {
	const data = pending.take(interaction.customId.split(":")[2]);
	if (!data || data.userId !== interaction.user.id) {
		await interaction.reply({ content: "That form expired. Run `/event create` again.", flags: EPHEMERAL });
		return;
	}
	const field = (id) => interaction.fields.getTextInputValue(id).trim();
	const image = field("image");
	if (image && !/^https?:\/\/\S+$/i.test(image)) {
		await interaction.reply({ content: "The image has to be a link starting with https://", flags: EPHEMERAL });
		return;
	}
	await interaction.deferReply({ flags: EPHEMERAL });
	const channel = await ctx.client.channels.fetch(data.channelId).catch(() => null);
	if (!channel) {
		await interaction.editReply("I can't reach that channel any more.");
		return;
	}
	const event = ctx.events.create({
		guildId: data.guildId,
		channelId: data.channelId,
		title: data.title,
		description: field("description") || null,
		sector: field("sector") || null,
		image: image || null,
		startsAt: data.startsAt,
		hostId: interaction.user.id,
		pingRoleId: data.pingRoleId,
	});
	const post = ui.eventMessage(event, ctx.events.rsvps(event.id));
	if (data.pingRoleId) {
		post.content = `<@&${data.pingRoleId}>`;
		post.allowedMentions = { roles: [data.pingRoleId] };
	}
	let message;
	try {
		message = await channel.send(post);
	} catch (error) {
		await interaction.editReply(`Couldn't post it: ${error.message}`);
		return;
	}
	ctx.events.setMessage(event.id, message.id);
	await log(ctx.client, `🗓️ <@${interaction.user.id}> scheduled operation ${event.id} (**${event.title}**) for <t:${event.starts_at}:F>: ${message.url}`);
	await interaction.editReply(`Scheduled for <t:${event.starts_at}:F> (<t:${event.starts_at}:R>): ${message.url}`);
}

function answer(status) {
	return async (interaction, ctx) => {
		const event = ctx.events.get(Number(interaction.customId.split(":")[2]));
		if (!event || event.cancelled || event.closed) {
			await interaction.reply({ content: "This operation is over.", flags: EPHEMERAL });
			return;
		}
		ctx.events.rsvp(event.id, interaction.user.id, status);
		await interaction.update(ui.eventMessage(event, ctx.events.rsvps(event.id)));
	};
}

module.exports = {
	"event:create": create,
	"event:going": answer("going"),
	"event:maybe": answer("maybe"),
	"event:no": answer("no"),
};
