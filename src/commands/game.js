const { SlashCommandBuilder } = require("discord.js");
const { EPHEMERAL } = require("../discord/helpers");

// /game: staff commands that run in the game from Discord.
// Live servers pick them up within a few seconds (they ask every 10). Results go to the admin log.

function serverOption(option) {
	return option.setName("server").setDescription("Which live server (all of them if left out)").setAutocomplete(true);
}

module.exports = {
	staff: true,
	data: new SlashCommandBuilder()
		.setName("game")
		.setDescription("Run a staff command in the game")
		.addSubcommand((sub) =>
			sub
				.setName("narrate")
				.setDescription("A narration on everyone's screen")
				.addStringOption((o) => o.setName("text").setDescription("What it says").setRequired(true).setMaxLength(400))
				.addStringOption((o) =>
					o
						.setName("style")
						.setDescription("How it looks")
						.addChoices(
							{ name: "Narration", value: "Narration" },
							{ name: "Narrative", value: "Narrative" },
							{ name: "Animated", value: "Animated" },
							{ name: "Crazed", value: "Crazed" },
							{ name: "Plain", value: "Plain" },
							{ name: "Bold", value: "Bold" }
						)
				)
				.addStringOption(serverOption)
		)
		.addSubcommand((sub) =>
			sub
				.setName("thought")
				.setDescription("A thought only some players see")
				.addStringOption((o) => o.setName("players").setDescription("Names (comma separated) or all").setRequired(true).setMaxLength(200))
				.addStringOption((o) => o.setName("text").setDescription("The thought").setRequired(true).setMaxLength(400))
				.addStringOption(serverOption)
		)
		.addSubcommand((sub) =>
			sub
				.setName("message")
				.setDescription("A system message banner for everyone")
				.addStringOption((o) => o.setName("text").setDescription("What it says").setRequired(true).setMaxLength(400))
				.addStringOption(serverOption)
		)
		.addSubcommand((sub) =>
			sub
				.setName("kick")
				.setDescription("Kick someone from whatever server they're in")
				.addStringOption((o) => o.setName("player").setDescription("Roblox username").setRequired(true).setMaxLength(40))
				.addStringOption((o) => o.setName("reason").setDescription("Shown to them").setMaxLength(200))
		)
		.addSubcommand((sub) =>
			sub
				.setName("respawn")
				.setDescription("Respawn someone (back from black with their save intact)")
				.addStringOption((o) => o.setName("player").setDescription("Roblox username").setRequired(true).setMaxLength(40))
		)
		.addSubcommand((sub) =>
			sub
				.setName("deathunban")
				.setDescription("Let someone who died deploy again (or all)")
				.addStringOption((o) => o.setName("player").setDescription("Roblox username, or all").setRequired(true).setMaxLength(40))
		)
		.addSubcommand((sub) =>
			sub
				.setName("lock")
				.setDescription("Lock or open the game (only staff can deploy while locked)")
				.addStringOption((o) =>
					o.setName("state").setDescription("Locked or open").setRequired(true).addChoices({ name: "Locked", value: "on" }, { name: "Open", value: "off" })
				)
		),

	async autocomplete(interaction, ctx) {
		const typed = interaction.options.getFocused().toLowerCase();
		const servers = [...ctx.frontline.servers.values()]
			.map((s) => ({ name: `${s.map} (${s.players ?? 0} players) ${s.jobId.slice(0, 8)}`.slice(0, 100), value: s.jobId }))
			.filter((choice) => choice.name.toLowerCase().includes(typed))
			.slice(0, 25);
		await interaction.respond(servers);
	},

	async run(interaction, ctx) {
		const sub = interaction.options.getSubcommand();
		const link = ctx.links.get(interaction.user.id);
		// text is filtered in game against the staff member's own Roblox account
		if (!link && ["narrate", "thought", "message"].includes(sub)) {
			await interaction.reply({ content: "Link your Roblox account first (/verify): the game filters your text with it.", flags: EPHEMERAL });
			return;
		}
		const server = interaction.options.getString("server");
		const live = ctx.frontline.servers;
		if (server && !live.has(server)) {
			await interaction.reply({ content: "That server isn't live any more.", flags: EPHEMERAL });
			return;
		}

		let kind = sub;
		let args;
		let target = server || "all";
		if (sub === "narrate") {
			args = { text: interaction.options.getString("text"), style: interaction.options.getString("style") || "Narration" };
		} else if (sub === "thought") {
			args = { players: interaction.options.getString("players"), text: interaction.options.getString("text") };
		} else if (sub === "message") {
			args = { text: interaction.options.getString("text") };
		} else if (sub === "kick") {
			args = { player: interaction.options.getString("player"), reason: interaction.options.getString("reason") || "" };
		} else if (sub === "respawn") {
			args = { player: interaction.options.getString("player") };
		} else if (sub === "deathunban") {
			args = { player: interaction.options.getString("player") };
			target = "any";
		} else {
			kind = "lockgame";
			args = { on: interaction.options.getString("state") === "on" };
			target = "any";
		}

		ctx.gameCommands.queue({
			kind,
			args,
			target,
			discordId: interaction.user.id,
			by: link?.roblox_name ?? interaction.user.username,
			byId: link?.roblox_id ?? null,
		});
		const count = server ? 1 : live.size;
		const where = server ? "that server" : target === "any" ? "the next server that checks in" : `${count} live server${count === 1 ? "" : "s"}`;
		await interaction.reply({
			content: count === 0 ? "Queued, but no servers are live right now. It runs if one starts in the next 2 minutes." : `Sent to ${where}. The result shows up in the admin log.`,
			flags: EPHEMERAL,
		});
	},
};
