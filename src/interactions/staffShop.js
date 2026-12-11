const shop = require("../discord/staffShop");
const team = require("../discord/staffTeam");
const { EPHEMERAL, dm } = require("../discord/helpers");

// The shop panel: pick an item, confirm, buy. Admins finish or refund Request items.

function part(interaction, index) {
	return interaction.customId.split(":")[index];
}

async function pick(interaction, ctx) {
	const entry = shop.item(interaction.values?.[0]);
	if (!entry) {
		await interaction.reply({ content: "That item isn't in the shop any more.", flags: EPHEMERAL });
		return;
	}
	const why = shop.blocker(ctx, interaction.user.id, entry);
	if (why) {
		await interaction.reply({ content: why, flags: EPHEMERAL });
		return;
	}
	await interaction.reply({ ...shop.confirm(ctx, interaction.user.id, entry), flags: EPHEMERAL });
}

async function buy(interaction, ctx) {
	const entry = shop.item(part(interaction, 2));
	if (!entry) {
		await interaction.reply({ content: "That item isn't in the shop any more.", flags: EPHEMERAL });
		return;
	}
	// Request items ask what they'd like first
	if (entry.Request) {
		const why = shop.blocker(ctx, interaction.user.id, entry);
		if (why) {
			await interaction.update({ content: why, components: [] });
			return;
		}
		await interaction.showModal(shop.requestModal(entry));
		return;
	}
	await interaction.deferUpdate();
	const { error, purchase } = await shop.buy(ctx, interaction.user.id, entry);
	await interaction.editReply({
		content: error ?? `${entry.Emoji} Bought **${entry.Name}** (#${purchase.id}). It arrives the next time you're on your character in a game server. ${ctx.points.balance(interaction.user.id)} points left.`,
		components: [],
	});
}

async function request(interaction, ctx) {
	const entry = shop.item(part(interaction, 2));
	if (!entry) {
		return;
	}
	await interaction.deferUpdate();
	const { error, purchase } = await shop.buy(ctx, interaction.user.id, entry, interaction.fields.getTextInputValue("note"));
	await interaction.editReply({
		content: error ?? `${entry.Emoji} Bought **${entry.Name}** (#${purchase.id}). An Admin will get to you. ${ctx.points.balance(interaction.user.id)} points left.`,
		components: [],
	});
}

async function me(interaction, ctx) {
	if (!ctx.staff.active(interaction.user.id)) {
		await interaction.reply({ content: "The shop is for the staff team.", flags: EPHEMERAL });
		return;
	}
	await interaction.reply({ ...shop.wallet(ctx, interaction.user.id), flags: EPHEMERAL });
}

// an Admin finished (or turned down) a Request item
async function settle(interaction, ctx, refund) {
	if (!(await team.need(ctx, interaction, 3, "handle shop requests"))) {
		return;
	}
	const purchase = ctx.points.purchase(Number(part(interaction, 2)));
	if (!purchase) {
		return;
	}
	if (purchase.discord_id === interaction.user.id) {
		await interaction.reply({ content: "Someone else has to handle your own request.", flags: EPHEMERAL });
		return;
	}
	const entry = shop.item(purchase.item) ?? { Name: purchase.item, Emoji: "🛒" };
	const done = refund ? ctx.points.refund(purchase.id, interaction.user.id) : ctx.points.settle(purchase.id, "done", interaction.user.id);
	if (!done) {
		await interaction.reply({ content: "Already handled.", flags: EPHEMERAL });
		return;
	}
	const note = interaction.message?.embeds?.[0]?.description?.split("\n").slice(1).join("\n") ?? "";
	const state = refund ? `Refunded by <@${interaction.user.id}>` : `Done by <@${interaction.user.id}>`;
	await interaction.update(shop.requestPost(purchase, entry, note, state));
	await dm(
		ctx.client,
		purchase.discord_id,
		refund ? `Your **${entry.Name}** request was refunded (${purchase.cost} points back).` : `${entry.Emoji} Your **${entry.Name}** request is done.`
	);
}

module.exports = {
	"sshop:pick": pick,
	"sshop:buy": buy,
	"sshop:request": request,
	"sshop:me": me,
	"sshop:done": (interaction, ctx) => settle(interaction, ctx, false),
	"sshop:refund": (interaction, ctx) => settle(interaction, ctx, true),
};
