const fs = require("node:fs");
const path = require("node:path");
const { Client, Events, GatewayIntentBits } = require("discord.js");

const config = require("./config");
const database = require("./core/database");
const { RobloxApi } = require("./services/roblox");
const { Links } = require("./services/links");
const { Waves } = require("./services/waves");
const { Applications } = require("./services/applications");
const { GroupSync } = require("./services/groupSync");
const { RoleSync } = require("./services/roleSync");
const { Operations } = require("./services/operations");
const { Events: ScheduledEvents } = require("./services/events");
const { Tickets } = require("./services/tickets");
const { Actions } = require("./services/actions");
const { EPHEMERAL, isStaff, giveRole, dm, log } = require("./discord/helpers");
const { createGameFeed } = require("./discord/gameFeed");
const { createServer } = require("./web/server");
const { createPublic } = require("./web/public");
const { createNews } = require("./web/news");
const ticketManager = require("./discord/ticketManager");
const bans = require("./discord/bans");
const { Bans } = require("./services/bans");
const { Loas } = require("./services/loas");
const { Activity } = require("./services/activity");
const inactivity = require("./discord/inactivity");
const { Characters } = require("./services/characters");
const { Letters } = require("./services/letters");
const { Requisitions } = require("./services/requisitions");
const { Maps } = require("./services/maps");
const { GameCommands } = require("./services/gameCommands");
const { Callsigns } = require("./services/callsigns");
const { Eyes } = require("./services/eyes");
const { Staff } = require("./services/staff");
const { StaffApps } = require("./services/staffApps");
const { LoreApps } = require("./services/loreApps");
const { StaffPoints } = require("./services/staffPoints");
const { StaffEvents } = require("./services/staffEvents");
const staffEvents = require("./discord/staffEvents");
const staffShop = require("./discord/staffShop");
const commandGuide = require("./discord/commandGuide");
const staffTeam = require("./discord/staffTeam");
const { createFrontline } = require("./discord/frontline");
const { syncNickname } = require("./discord/nicknames");
const { syncRoles } = require("./discord/autoRoles");
const { createBoards } = require("./discord/boards");
const { createSupporters } = require("./discord/supporters");
const scheduledEvents = require("./discord/events");

// Starts the bot.

function checkConfig() {
	const missing = [];
	if (!config.Token) missing.push("DISCORD_TOKEN");
	if (!config.GuildId) missing.push("GUILD_ID");
	if (!config.RobloxApiKey) missing.push("ROBLOX_API_KEY");
	if (!config.Channels.Review) missing.push("REVIEW_CHANNEL_ID");
	if (missing.length > 0) {
		console.error(`Missing in .env: ${missing.join(", ")}`);
		process.exit(1);
	}
}

function loadFolder(folder) {
	const dir = path.join(__dirname, folder);
	return fs
		.readdirSync(dir)
		.filter((file) => file.endsWith(".js"))
		.map((file) => require(path.join(dir, file)));
}

checkConfig();

// GuildMembers lets the bot notice banned people rejoining ("Server Members Intent" in the Developer Portal)
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const db = database.open(config.Database);
const roblox = new RobloxApi({ apiKey: config.RobloxApiKey, groupId: config.Group.Id });
const applications = new Applications(db);

const ctx = {
	client,
	db,
	roblox,
	applications,
	links: new Links(db, roblox, { codeMinutes: config.VerifyCodeMinutes }),
	waves: new Waves(db),
	operations: new Operations(db),
	events: new ScheduledEvents(db),
	tickets: new Tickets(db),
	actions: new Actions(db),
	bans: new Bans(db),
	loas: new Loas(db),
	activity: new Activity(db, { warnDays: config.Activity.WarnDays, removeDays: config.Activity.RemoveDays }),
	characters: new Characters(db),
	letters: new Letters(db),
	requisitions: new Requisitions(db),
	maps: new Maps(db),
	gameCommands: new GameCommands(db),
	callsigns: new Callsigns(db),
	eyes: new Eyes(db),
	staff: new Staff(db, { warningDays: config.Staff.WarningDays, maxWarnings: config.Staff.MaxWarnings, trialDays: config.Staff.TrialDays }),
	staffApps: new StaffApps(db, { cooldownDays: config.Staff.ApplyCooldownDays }),
	loreApps: new LoreApps(db, { cooldownDays: config.Lore.ApplyCooldownDays, pages: config.LoreQuestions.length }),
	points: new StaffPoints(db),
	staffEvents: new StaffEvents(db),
};
ctx.frontline = createFrontline(ctx);
ctx.news = createNews(ctx);
ctx.boards = createBoards(ctx);

// When an accepted player gets into the Roblox group
ctx.groupSync = new GroupSync(applications, roblox, {
	wavedRank: config.Group.WavedRank,
	wavedName: config.Group.WavedName,
	inactiveRank: config.Group.InactiveRank,
	async onJoined(app) {
		// waved with /wave without a linked Discord account: nothing to do on Discord
		if (!app.discord_id) {
			await log(client, `👥 **${app.roblox_name}** is now in the group`);
			return;
		}
		const guild = await client.guilds.fetch(config.GuildId).catch(() => null);
		if (guild) {
			await giveRole(guild, app.discord_id, config.WavedRole);
		}
		await dm(client, app.discord_id, "✅ You're in the Spearhead group. Welcome aboard!");
		await log(client, `👥 **${app.roblox_name}** (<@${app.discord_id}>) is now in the group`);
	},
});

// Patreon tiers: read from Discord roles, let group tiers into the Roblox group
ctx.supporters = createSupporters(ctx);

// Matches Discord roles to group ranks (/update)
ctx.roleSync = new RoleSync({
	links: ctx.links,
	applications,
	roblox,
	groupSync: ctx.groupSync,
	wavedRank: config.Group.WavedRank,
	inactiveRank: config.Group.InactiveRank,
});

const commands = new Map();
for (const command of loadFolder("commands")) {
	commands.set(command.data.name, command);
}

const handlers = {};
for (const group of loadFolder("interactions")) {
	Object.assign(handlers, group);
}

// Buttons and forms use ids like "review:accept:12". The first two parts pick the handler.
function handlerFor(customId) {
	const [area, action] = customId.split(":");
	return handlers[`${area}:${action}`];
}

// commands marked everywhere: true, in a server that isn't the main one
async function registerEverywhere(guild) {
	if (guild.id === config.GuildId) {
		return;
	}
	const list = [...commands.values()].filter((command) => command.everywhere).map((command) => command.data.toJSON());
	await guild.commands
		.set(list)
		.then(() => console.log(`[Commands] ${list.length} in ${guild.name}`))
		.catch((error) => console.warn(`[Commands] Couldn't register in ${guild.name}: ${error.message}`));
}

client.once(Events.ClientReady, async () => {
	console.log(`Logged in as ${client.user.tag}`);
	await client.application.commands.set(
		[...commands.values()].map((command) => command.data.toJSON()),
		config.GuildId
	);
	console.log(`Registered ${commands.size} commands`);
	// /embed, /event etc. also show up in every other server the bot is in
	for (const guild of client.guilds.cache.values()) {
		await registerEverywhere(guild);
	}
	ctx.groupSync.start(config.GroupSyncInterval);

	// callsigns / eyes the game threw away before: queued again for the player's next visit
	const requeued = ctx.actions.requeueLost();
	if (requeued > 0) {
		console.log(`[Actions] ${requeued} lost callsign / eye answers queued again`);
	}

	// Roblox expires API keys that go unused for 60 days, so use it once a day
	const keepKeyAlive = () =>
		roblox
			.listRoles(true)
			.then(() => console.log("[Roblox] API key OK"))
			.catch((error) => console.warn(`[Roblox] API key check failed: ${error.message}`));
	keepKeyAlive();
	setInterval(keepKeyAlive, 24 * 60 * 60 * 1000);

	// tickets nobody picked up get closed after a few days
	ticketManager.startAutoClose(ctx);

	// roll calls closing on time, and the 7-day rule (only when switched on)
	inactivity.start(ctx);

	// scheduled operations: reminders and closing answers
	scheduledEvents.start(ctx);

	// make sure the Banned role can only see tickets
	const guild = await client.guilds.fetch(config.GuildId).catch(() => null);
	if (guild) {
		await guild.channels.fetch().catch(() => {});
		bans
			.syncAll(guild)
			.then((changed) => console.log(`[Bans] Channel rules checked (${changed} updated)`))
			.catch((error) => console.warn(`[Bans] ${error.message}`));
	}

	// the roster board, straight away
	ctx.boards.refreshRoster();

	// Patreon supporters into the group
	ctx.supporters.start();

	// the staff team: time list, weekly report, trial reviews, and everyone's roles checked
	staffTeam.start(ctx);
	staffShop.postPanel(ctx).catch((error) => console.warn(`[Shop] ${error.message}`));
	// event requests and hosting: the explainers in their channels
	staffEvents.postPanels(ctx).catch((error) => console.warn(`[Events] ${error.message}`));
	// 14 squadrons: everyone starts without one (once)
	require("./discord/squads")
		.resetOnce(ctx)
		.catch((error) => console.warn(`[Squads] ${error.message}`));
	// the command guide (the game part comes from game servers)
	ctx.slashCommands = [...commands.values()].map((command) => command.data.toJSON());
	commandGuide.refresh(ctx, ctx.slashCommands);
	(async () => {
		for (const member of ctx.staff.all()) {
			await staffTeam.syncRoles(ctx, member.discord_id).catch(() => {});
		}
	})();

	// the live servers list in the front line channel
	if (config.Channels.Frontline) {
		ctx.frontline.start();
	}

	// news and devlogs for the website
	ctx.news.start();

	// Game connection (deaths, alerts, events, last seen)
	if (!config.Game.Secret) {
		console.warn("[Game] GAME_SECRET is not set in .env, so the game can't talk to the bot yet");
		return;
	}
	const server = createServer({
		secret: config.Game.Secret,
		handlers: createGameFeed(ctx),
		api: createPublic(ctx),
		siteDir: path.join(__dirname, "..", "site"),
	});
	server.listen(config.Game.Port, "127.0.0.1", () => console.log(`[Game] Listening on port ${config.Game.Port}`));
});

client.on(Events.InteractionCreate, async (interaction) => {
	try {
		if (interaction.isChatInputCommand()) {
			const command = commands.get(interaction.commandName);
			if (!command) {
				return;
			}
			if (command.staff && !isStaff(interaction.member)) {
				await interaction.reply({ content: "Staff only.", flags: EPHEMERAL });
				return;
			}
			await command.run(interaction, ctx);
			return;
		}
		if (interaction.isAutocomplete()) {
			const command = commands.get(interaction.commandName);
			if (command?.autocomplete) {
				await command.autocomplete(interaction, ctx);
			}
			return;
		}
		if (interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu?.()) {
			const handler = handlerFor(interaction.customId);
			if (handler) {
				await handler(interaction, ctx);
			}
		}
	} catch (error) {
		console.error(error);
		// staff see what broke, everyone else gets the short version
		const detail = isStaff(interaction.member) ? `\n\`${String(error?.message ?? error).slice(0, 1500)}\`` : "";
		const reply = { content: `Something went wrong. Staff have been told in the logs.${detail}`, flags: EPHEMERAL };
		if (interaction.deferred || interaction.replied) {
			await interaction.followUp(reply).catch(() => {});
		} else if (interaction.isRepliable()) {
			await interaction.reply(reply).catch(() => {});
		}
	}
});

client.on(Events.ChannelCreate, (channel) => bans.onChannelCreate(channel));
client.on(Events.GuildCreate, (guild) => registerEverywhere(guild));
client.on(Events.GuildMemberAdd, (member) => {
	bans.onMemberJoin(ctx, member);
	// staff get their roles in whichever server they join (new staff arriving in the staff server)
	staffTeam.onJoin(ctx, member).catch((error) => console.warn(`[Staff] ${error.message}`));
	// their nickname follows their character here too
	const link = ctx.links.get(member.id);
	const character = link && ctx.characters.get(link.roblox_id);
	if (character) {
		syncNickname(client, member.id, character).catch(() => {});
		syncRoles(client, member.id, character).catch(() => {});
	}
});

process.on("unhandledRejection", (error) => console.error("[Unhandled]", error));

client.login(config.Token).catch((error) => {
	if (String(error.message).toLowerCase().includes("disallowed intents")) {
		console.error("Turn on \"Server Members Intent\" in the Discord Developer Portal (your app > Bot), then restart.");
	} else {
		console.error(error);
	}
	process.exit(1);
});
