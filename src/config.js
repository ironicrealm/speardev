// All bot settings. Secrets and IDs come from .env, everything else lives here.
module.exports = {
	Token: process.env.DISCORD_TOKEN,
	GuildId: process.env.GUILD_ID,
	RobloxApiKey: process.env.ROBLOX_API_KEY,

	Channels: {
		Apply: process.env.APPLY_CHANNEL_ID,
		Review: process.env.REVIEW_CHANNEL_ID,
		Log: process.env.LOG_CHANNEL_ID || null,
		// staff commands from the game and from /game (falls back to Log)
		AdminLogs: process.env.ADMIN_LOG_CHANNEL_ID || null,
		// players walking into sectors that aren't ours (falls back to AdminLogs, then Log)
		Zones: process.env.ZONE_CHANNEL_ID || null,
		// callsign requests from level 3 players (falls back to the review channel)
		Callsigns: process.env.CALLSIGN_CHANNEL_ID || null,
		// custom eye requests from supporters (falls back to the callsign channel, then review)
		Eyes: process.env.EYES_CHANNEL_ID || null,
		Alerts: "1572121736072269824",
		PdLogs: "1572121860190109787",
		Tickets: "1572131367553077258",
		Memorial: "1572133332899074109",
		// squads file requisitions here, staff approve them
		Requisitions: "1576591229997686786",
		// the front line map and live servers
		Frontline: "1576591310113214474",
		// shared storage spreadsheets and the take / add log
		Storage: "1577664812949962953",
		// one list per squadron
		Roster: "1577665558541901824",
	},

	// Roles that follow each character in game (by id, in whichever server has them)
	AutoRoles: {
		Everyone: "1577131663748763789", // Company Personnel
		Classes: {
			Rifleman: "1577138417299624079",
			Medic: "1577138415650996341",
			Scout: "1577138413579010079",
			Engineer: "1577138407241683026",
			Signaller: "1577138404456538255",
		},
		Squadrons: {
			Scale: "1577131616839663729",
			Bayonet: "1577131619708436501",
		},
		SquadRanks: {
			Captain: "1577195713681559552",
			"Vice-Captain": "1577195730018377890",
		},
	},

	// Patreon tiers, lowest first. Patreon's Discord integration gives the roles; the game reads them.
	// Talents: free talent hands given once per life. Group: accepted into the Roblox group automatically.
	// TestPlace: may join the test place.
	Patreon: {
		Tiers: [
			{ Name: "Processor", Role: "1577763069386428447", Talents: 6, Group: false, TestPlace: false },
			{ Name: "Spearhead +", Role: "1577763077032513556", Talents: 10, Group: true, TestPlace: false },
			{ Name: "Spearhead ++", Role: "1577763077938741320", Talents: 17, Group: true, TestPlace: false },
			{ Name: "Spearhead +++", Role: "1577763081298382928", Talents: 23, Group: true, TestPlace: true },
			{ Name: "Spearhead ++++", Role: "1577763083395268748", Talents: 30, Group: true, TestPlace: true },
		],
		// how often to check for supporters waiting to get into the group (minutes)
		SweepMinutes: 3,
		// custom eyes from this tier up (Spearhead +++)
		EyesTier: 4,
	},

	// The roster board and storage sheets
	Boards: {
		// the fallen stay on the roster this long (hours)
		KiaHours: 48,
		// take / add log messages are deleted after this many seconds
		LogSeconds: 30,
		Squadrons: ["Bayonet", "Scale"],
	},

	// Ticket channels are made in this category
	TicketCategory: "1572132076508028958",
	// Tickets nobody claimed or decided are closed after this many days
	TicketAutoCloseDays: 3,

	TicketTypes: {
		appeal: {
			Label: "Death Appeal",
			Prefix: "appeal",
			Questions: [
				{ Id: "unfair", Label: "Why was your death unfair?", Style: "Paragraph", Max: 1500 },
				{ Id: "proof", Label: "Proof (links to clips or screenshots)", Style: "Paragraph", Max: 1000, Optional: true },
			],
		},
		support: {
			Label: "General Support",
			Prefix: "support",
			Questions: [{ Id: "topic", Label: "What do you need help with?", Style: "Paragraph", Max: 1500 }],
		},
		event: {
			Label: "Event Request",
			Prefix: "event",
			Questions: [
				{ Id: "type", Label: "Event type", Style: "Short", Max: 100 },
				{ Id: "info", Label: "Information", Style: "Paragraph", Max: 1500 },
				{ Id: "reason", Label: "Reasoning", Style: "Paragraph", Max: 1000 },
			],
		},
		ban: {
			Label: "Ban Appeal",
			Prefix: "ban",
			Questions: [
				{ Id: "what", Label: "What were you banned for?", Style: "Paragraph", Max: 1000 },
				{ Id: "why", Label: "Why should the ban be lifted?", Style: "Paragraph", Max: 1500 },
			],
		},
	},

	// Activity
	Activity: {
		// DM a warning after this many days without playing
		WarnDays: 5,
		// Move to Inactive after this many days without playing
		RemoveDays: 7,
		// Longest leave of absence someone can ask for
		LoaMaxDays: 60,
	},

	// Soft ban: this role can only see the tickets channel
	BannedRoleId: "1572138420770308116",

	// The game talks to the bot through this. GAME_SECRET must match the secret saved in Roblox.
	Game: {
		Port: Number(process.env.GAME_PORT) || 3005,
		Secret: process.env.GAME_SECRET,
		// the main menu: it only revives (void), callsigns and eyes wait for a game server
		MenuPlaceIds: (process.env.MENU_PLACE_IDS || "75737723063827").split(",").map(Number).filter(Boolean),
	},

	// Deployment alerts ping this Discord role (by name). null = no ping.
	AlertPingRole: "Waved",

	// /event: operations scheduled on Discord
	Events: {
		Channel: process.env.EVENTS_CHANNEL_ID || null, // where they go when no channel is picked (else the channel you're in)
		Timezone: process.env.EVENTS_TIMEZONE || "Europe/Berlin", // times are read in this zone unless one is picked
		RemindBefore: 15 * 60, // seconds before the start that Attending and Maybe get a ping
		CloseAfter: 3 * 60 * 60, // seconds after the start that answers close
	},

	// Letters between characters
	Letters: {
		MaxLength: 1000,
		PerDay: 5,
	},

	// What squads can ask for. The game decides what's in each crate (BotConfig.Requisitions).
	Requisitions: {
		Ammunition: "Ammunition",
		Medical: "Medical supplies",
		Rations: "Rations",
		Materials: "Building materials",
		Repair: "Juggernaut repair",
	},

	// Live servers drop off the list when they stop checking in (seconds)
	ServerTimeout: 90,

	// Permadeath timeout in every Discord server the bot is in (seconds)
	DeathTimeout: 120,

	// Discord roles (by name) that can review applications and run staff commands
	StaffRoles: ["Moderator", "Admin", "Developer"],

	// Discord roles (by name) given out by the bot. Leave null to skip.
	VerifiedRole: "Verified",
	WavedRole: "Waved",

	Group: {
		Id: 99718853,
		// Rank accepted players should end up on ("Waved")
		WavedRank: 1,
		// The group role accepted players go on, found by name (another role can share its rank)
		WavedName: "Waved",
		// Rank for players removed for inactivity. It sits above Waved, so it's checked by number.
		InactiveRank: 2,
		Link: "https://www.roblox.com/communities/99718853",
	},

	Database: "data/speardev.db",

	// How often to check for join requests from accepted players (seconds)
	GroupSyncInterval: 60,

	// How long a verification code stays valid (minutes)
	VerifyCodeMinutes: 30,

	// Application form. Roblox username and profile link are filled in from the linked account.
	Questions: [
		{ Id: "experience", Label: "Experience in past CC games", Style: "Paragraph", Max: 1000 },
		{ Id: "found", Label: "How'd you find out about Spearhead?", Style: "Short", Max: 200 },
		{ Id: "why", Label: "Why do you want to join Spearhead?", Style: "Paragraph", Max: 1000 },
	],

	Colors: {
		Main: 0x3a608c,
		Accepted: 0x3fa45b,
		Denied: 0xb4413c,
		Pending: 0xc9a227,
		Kia: 0xde4040,
		Alert: 0x8cd7ff,
		Concluded: 0x6e7a8c,
		Appeal: 0xde4040,
		Support: 0x3a608c,
		Event: 0xc9a227,
		Memorial: 0x2b2f36,
		Ban: 0x8a2b2b,
		Loa: 0x5b7fa6,
		RollCall: 0x8cd7ff,
		Frontline: 0x8cd7ff,
		Letter: 0xc9b48a,
		Callsign: 0x8cd7ff,
	},
};
