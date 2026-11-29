const config = require("../config");
const { EPHEMERAL, log } = require("../discord/helpers");

// The letter form being sent

async function send(interaction, ctx) {
	const toRoblox = Number(interaction.customId.split(":")[2]);
	const link = ctx.links.get(interaction.user.id);
	const me = link && ctx.characters.get(link.roblox_id);
	const target = ctx.characters.get(toRoblox);
	if (!me?.alive || !target?.alive || !target.name) {
		await interaction.reply({ content: "That letter can't be sent anymore.", flags: EPHEMERAL });
		return;
	}
	if (ctx.letters.sentToday(link.roblox_id) >= config.Letters.PerDay) {
		await interaction.reply({ content: "That's enough letters for today. Try again tomorrow.", flags: EPHEMERAL });
		return;
	}
	const body = interaction.fields.getTextInputValue("body").trim().slice(0, config.Letters.MaxLength);
	const letter = ctx.letters.send({ fromRoblox: link.roblox_id, fromName: me.name, toRoblox: target.roblox_id, toName: target.name, body });
	await log(ctx.client, `✉️ ${me.name} wrote to ${target.name} (letter #${letter.id})`);
	await interaction.reply({ content: `Your letter to **${target.name}** will be in their locker at their next deployment.`, flags: EPHEMERAL });
}

module.exports = {
	"letter:send": send,
};
