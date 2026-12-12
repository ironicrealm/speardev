const ui = require("./staffUi");

// The applications panels posted around (staff and lore team share one). Opening or closing
// either kind redraws every one of them.

function panels(ctx) {
	const saved = ctx.db.prepare("SELECT value FROM settings WHERE key = 'staff_apps_panels'").get()?.value;
	return saved ? JSON.parse(saved) : [];
}

function savePanels(ctx, list) {
	ctx.db
		.prepare("INSERT INTO settings (key, value) VALUES ('staff_apps_panels', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
		.run(JSON.stringify(list.slice(-10)));
}

function view(ctx) {
	return ui.applyPanel(ctx.staffApps.isOpen(), ctx.loreApps.isOpen());
}

async function post(ctx, channel) {
	const message = await channel.send(view(ctx));
	savePanels(ctx, [...panels(ctx), { channel: message.channelId ?? channel.id, message: message.id }]);
	return message;
}

async function refresh(ctx) {
	const still = [];
	for (const entry of panels(ctx)) {
		const channel = await ctx.client.channels.fetch(entry.channel).catch(() => null);
		const message = channel ? await channel.messages.fetch(entry.message).catch(() => null) : null;
		if (message) {
			await message.edit(view(ctx)).catch(() => {});
			still.push(entry);
		}
	}
	savePanels(ctx, still);
}

module.exports = { post, refresh, view };
