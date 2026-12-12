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
		AdminLogs: process.env.ADMIN_LOG_CHANNEL_ID || "1579992829692870808",
		// players walking into sectors that aren't ours (falls back to AdminLogs, then Log)
		Zones: process.env.ZONE_CHANNEL_ID || null,
		// callsign requests from level 3 players (falls back to the review channel)
		Callsigns: process.env.CALLSIGN_CHANNEL_ID || "1579992914799628318",
		// custom eye requests from supporters (falls back to the callsign channel, then review)
		Eyes: process.env.EYES_CHANNEL_ID || null,
		Alerts: "1572121736072269824",
		PdLogs: "1572121860190109787",
		Tickets: "1572131367553077258",
		Memorial: "1572133332899074109",
		// squads file requisitions here, staff approve them
		Requisitions: "1576591229997686786",
		// the Capital's requisition board and met / missed posts
		Quota: process.env.QUOTA_CHANNEL_ID || "1581217447661273219",
		// the front line map and live servers
		Frontline: "1576591310113214474",
		// shared storage spreadsheets and the take / add log
		Storage: "1577664812949962953",
		// one list per squadron
		Roster: "1577665558541901824",
		// staff applications are reviewed here (and trial reviews)
		StaffApps: "1579992866665668758",
		// lore team applications
		LoreApps: "1580268320437964800",
	},

	// The staff team. Ranks go 1 (Trial Mod) to 5 (Head). The bot keeps who is what and hands out
	// the roles in every server and the permissions in game.
	Staff: {
		Ranks: ["Trial Mod", "Mod", "Admin", "Vice Head", "Head"],
		// the staff server
		Server: "867045513764012072",
		Invite: "https://discord.gg/regnxZdTrP",
		// one-time invites for new staff are made in this channel
		InviteChannel: "867048039608483890",
		Channels: {
			Commands: "867048039608483890",
			Warnings: "867047980649807952",
			Time: "1580283053417300148",
			Events: "1580283069015916564",
			Voids: "1580284892900753458",
			Shop: "1580751976713420970",
			// event requests (panel + requests), accepted events, and live hosting posts
			EventRequests: "1580735450459672586",
			// who waved (and unwaved) who
			WaveLogs: "1580982494029947091",
			// squadron joins, kicks, promotions, the fallen, squadrons without a leader
			SquadLogs: "1581184977356460062",
			ApprovedEvents: "1580974870810988634",
			Hosting: "1580974963685462086",
			// purchases and Request items for an Admin to do
			ShopLog: "1579992829692870808",
		},
		// roles per rank (index 1 Trial Mod .. 5 Head) in each server, plus what every staff member gets
		Roles: {
			StaffServer: { 1: "867045510787760209", 2: "867045509667749889", 3: "867045507581739019", 4: "867045498770030592", 5: "867045365605597186", All: "867046407444365373" },
			Main: { 1: "1580279812319354953", 2: "1580279877733716122", 3: "1580279919332565042", 4: "1580279970578563202", 5: "1580279970578563202", All: "1572778694773051453" },
			Squadron: { All: "1577135408725106769" },
		},
		// warnings: how many anyone can have at once, and how long one lasts (days)
		MaxWarnings: 2,
		WarningDays: 30,
		// a staff application can be sent again this many days after the last one
		ApplyCooldownDays: 14,
		// trial mods get reviewed this many days after joining
		TrialDays: 7,
		// the week: at least this many hours on the Staff slot, counted until the report
		WeeklyHours: 2,
		Report: { Day: 0, Hour: 20, Minute: 0, Timezone: "Europe/Berlin" }, // Sunday 20:00
		// the time list in the time logs channel is redrawn this often (minutes)
		BoardMinutes: 5,
		// most a single duty report from a game server can count (seconds)
		MaxTick: 120,

		// event requests: most open (waiting) requests one person can have
		MaxEventRequests: 3,

		// staff points, spent in the shop
		Points: {
			Ticket: 5, // a ticket closed or decided
			Hour: 10, // each hour on the Staff slot, paid at the weekly report
			WeekDone: 20, // reaching the weekly hours
			Host: 25, // hosting an event
			Present: 10, // on the Staff slot when an event ends
		},
		// the shop. Game items reach their character in game (Default slot); Request items are done by an Admin.
		// PerWeek: most one person can buy in a week (progression stays slow)
		Shop: [
			{ Id: "haircolour", Name: "Hair colour change", Emoji: "💇", Price: 40, Game: true, Description: "Skip the wait at the wardrobe and change your hair colour now." },
			{ Id: "appearance", Name: "Appearance change", Emoji: "🪞", Price: 150, Request: true, PerWeek: 1, Description: "Change your character's face or hair style. An Admin sorts it with you." },
			{ Id: "eyes", Name: "Custom eyes", Emoji: "👁️", Price: 5000, Game: true, Once: true, Description: "Unlocks custom eyes for good, normally a SPEARHEAD +++ perk." },
			{ Id: "hand", Name: "Talent hand", Emoji: "🃏", Price: 75, Game: true, PerWeek: 7, Progress: true, Description: "One free hand of talent cards, like the Patreon hands." },
			{ Id: "respec", Name: "Attribute reset", Emoji: "🔄", Price: 300, Game: true, PerWeek: 1, Progress: true, Description: "Refunds all your attribute and skill points to spend again." },
		],
	},

	// Staff application form, two pages of up to five questions
	StaffQuestions: [
		[
			{ Id: "timezone", Label: "Timezone, and when you're usually online", Style: "Short", Max: 150 },
			{ Id: "history", Label: "How long in Spearhead? Callsign / character?", Style: "Short", Max: 200 },
			{ Id: "experience", Label: "Staff experience elsewhere? Where, what?", Style: "Paragraph", Max: 1000 },
			{ Id: "why", Label: "Why do you want to be staff here?", Style: "Paragraph", Max: 1000 },
			{ Id: "hours", Label: "Hours a week you can staff in game (2+)", Style: "Short", Max: 50 },
		],
		[
			{ Id: "bugdeath", Label: "A player dies to a bug mid-event and rages", Style: "Paragraph", Max: 1000, Placeholder: "They're raging in chat. What do you do?" },
			{ Id: "abuse", Label: "Staff giving their friend progression", Style: "Paragraph", Max: 1000, Placeholder: "You notice another staff member doing this. What do you do?" },
			{ Id: "event", Label: "Pitch a short event you'd host", Style: "Paragraph", Max: 1200, Placeholder: "Setting, the Legion, the objective, how it ends" },
			{ Id: "lore", Label: "86 lore: a detail most players don't know", Style: "Paragraph", Max: 800 },
			{ Id: "extra", Label: "Anything else we should know?", Style: "Paragraph", Max: 800, Optional: true },
		],
	],

	// The lore team: they apply here, get interviewed in voice, and join the staff team as Admins
	// with lore commands. Candidate: the role while they wait for their interview.
	Lore: {
		Rank: 3,
		Candidate: "1581398700083904582",
		// Lore Team role in each server
		Roles: { StaffServer: "1581106044057157853", Main: "1572780612069097483", Squadron: "1581398180812165270" },
		ApplyCooldownDays: 14,
	},

	// Lore team application form, three pages of five (labels at most 45 characters)
	LoreQuestions: [
		[
			{ Id: "about", Label: "Tell us about yourself, outside of Roblox", Style: "Paragraph", Max: 1200 },
			{ Id: "day", Label: "Your day to day: school, work, hobbies?", Style: "Paragraph", Max: 800 },
			{ Id: "cares", Label: "What's something you care a lot about?", Style: "Paragraph", Max: 800 },
			{ Id: "wrong", Label: "What do people get wrong about you at first?", Style: "Paragraph", Max: 800 },
			{ Id: "timezone", Label: "Timezone, and when you're usually around", Style: "Short", Max: 150 },
		],
		[
			{ Id: "story", Label: "A story, show or game that stuck with you", Style: "Paragraph", Max: 1000, Placeholder: "What it was, and why it stuck" },
			{ Id: "disagree", Label: "Someone disagrees with your idea. What then?", Style: "Paragraph", Max: 800 },
			{ Id: "proud", Label: "Something you made that you're proud of", Style: "Paragraph", Max: 800 },
			{ Id: "want", Label: "What do you want from being on the lore team?", Style: "Paragraph", Max: 800 },
			{ Id: "extra", Label: "Anything else we should know about you?", Style: "Paragraph", Max: 800, Optional: true },
		],
		[
			{ Id: "found", Label: "How did you find 86? How far have you got?", Style: "Paragraph", Max: 600, Placeholder: "Light novel, anime, manga: how far in each" },
			{ Id: "favourite", Label: "A favourite character or moment, and why", Style: "Paragraph", Max: 1000 },
			{ Id: "detail", Label: "An 86 detail most players don't know", Style: "Paragraph", Max: 800 },
			{ Id: "pitch", Label: "Pitch a short event for Spearhead's story", Style: "Paragraph", Max: 1200, Placeholder: "A few lines: what happens, who's in it, how it ends" },
			{ Id: "writing", Label: "Any writing, roleplay or worldbuilding?", Style: "Paragraph", Max: 800, Optional: true },
		],
	],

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
			Spearhead: "1581184591434223666",
			Vanguard: "1581182675861901362",
			Sabre: "1581182689606766702",
			Longbow: "1581182693696208906",
			Bastion: "1581182697760628776",
			Blackthorn: "1581182702239879178",
			Crosswind: "1581182705792720916",
			Halberd: "1581182709529714689",
			Hound: "1581182714122604695",
			Rampart: "1581182718501326928",
			Shrike: "1581182721856905236",
			Scale: "1577131616839663729",
			Bayonet: "1577131619708436501",
			Viper: "1581182726160126015",
		},
		SquadRanks: {
			Captain: "1577195713681559552",
			"Vice-Captain": "1577195730018377890",
		},
	},

	// The website (spearhead.community): news comes from the announcements channel
	Site: {
		NewsChannel: "1572353353520910346",
		NewsCount: 30,
		NewsMinutes: 5,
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
	},

	// The squadrons, in the game's order: colour, short code (nicknames), elite (invite only)
	Squadrons: {
		Order: ["Spearhead", "Vanguard", "Sabre", "Longbow", "Bastion", "Blackthorn", "Crosswind", "Halberd", "Hound", "Rampart", "Shrike", "Scale", "Bayonet", "Viper"],
		Info: {
			Spearhead: { Color: 0xe8eef2, Code: "SP", Elite: true },
			Vanguard: { Color: 0xff8a4c, Code: "VG" },
			Sabre: { Color: 0xe05555, Code: "SB" },
			Longbow: { Color: 0x46be78, Code: "LB" },
			Bastion: { Color: 0xb8a07a, Code: "BS" },
			Blackthorn: { Color: 0x9a6cd6, Code: "BT" },
			Crosswind: { Color: 0x5ed6d0, Code: "CW" },
			Halberd: { Color: 0xd6c24a, Code: "HB" },
			Hound: { Color: 0xc47a4a, Code: "HD" },
			Rampart: { Color: 0x7a8fa6, Code: "RP" },
			Shrike: { Color: 0xff6fb0, Code: "SK" },
			Scale: { Color: 0xffd250, Code: "SC" },
			Bayonet: { Color: 0x5aa0ff, Code: "BY" },
			Viper: { Color: 0xb5e550, Code: "VP" },
		},
		// the rank ladder, lowest first
		Ranks: ["Recruit", "Private", "Private Second Class", "Private First Class", "Corporal", "Sergeant", "Master Sergeant", "Ensign", "Second Lieutenant", "First Lieutenant", "Vice-Captain", "Captain"],
		// a squadron with members but no Captain or Vice-Captain: staff hear about it this often (hours)
		LeaderlessHours: 24,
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
		Quota: 0xb8a374,
		Ban: 0x8a2b2b,
		Loa: 0x5b7fa6,
		RollCall: 0x8cd7ff,
		Frontline: 0x8cd7ff,
		Letter: 0xc9b48a,
		Callsign: 0x8cd7ff,
		Staff: 0x8cd7ff,
		Warning: 0xc9a227,
		Removed: 0xb4413c,
	},
};
