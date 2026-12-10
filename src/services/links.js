const crypto = require("node:crypto");
const { now } = require("../core/database");

// Links Discord accounts to Roblox accounts.
// The player puts a code in their Roblox profile "About", the bot checks it, done.
// Roblox filters what others see of an About (numbers and unusual words come out as ####, and
// under-13 accounts only keep plain dictionary words), so the code is only plain everyday words.
const WORDS = [
	"apple", "river", "stone", "cloud", "green", "orange", "tiger", "rabbit", "summer", "winter",
	"forest", "ocean", "pencil", "garden", "yellow", "purple", "silver", "rocket", "planet", "candle",
	"window", "pillow", "butter", "castle", "mountain", "pizza", "happy", "blue", "flower", "turtle",
	"banana", "cookie", "bridge", "island", "rainbow", "puppy", "kitten", "sunny", "honey", "lemon",
];

// lower case, just letters, digits and # (what filtered words turn into), single spaces
function words(text) {
	return String(text ?? "")
		.toLowerCase()
		.replace(/[^a-z0-9#]+/g, " ")
		.trim()
		.split(" ")
		.filter(Boolean);
}

// Is the code in the About? A word Roblox hid behind #### still counts, as long as most of
// the code came through as written.
function hasCode(about, code) {
	const have = words(about);
	const want = words(code);
	for (let start = 0; start + want.length <= have.length; start++) {
		let exact = 0;
		let ok = true;
		for (let i = 0; i < want.length; i++) {
			const word = have[start + i];
			if (word === want[i]) {
				exact += 1;
			} else if (!/^#+$/.test(word)) {
				ok = false;
				break;
			}
		}
		if (ok && exact >= Math.min(2, want.length)) {
			return true;
		}
	}
	return false;
}

class Links {
	constructor(db, roblox, { codeMinutes = 30 } = {}) {
		this.db = db;
		this.roblox = roblox;
		this.codeMinutes = codeMinutes;
	}

	get(discordId) {
		return this.db.prepare("SELECT * FROM links WHERE discord_id = ?").get(discordId) ?? null;
	}

	getByRoblox(robloxId) {
		return this.db.prepare("SELECT * FROM links WHERE roblox_id = ?").get(robloxId) ?? null;
	}

	all() {
		return this.db.prepare("SELECT * FROM links ORDER BY linked_at").all();
	}

	makeCode() {
		const pick = () => WORDS[crypto.randomInt(WORDS.length)];
		return `${pick()} ${pick()} ${pick()} ${pick()}`;
	}

	// Step 1: player gives their Roblox username, gets a code
	async start(discordId, username) {
		const user = await this.roblox.findUserByName(username.trim());
		if (!user) {
			return { ok: false, reason: `Couldn't find a Roblox account called **${username}**.` };
		}
		const owner = this.getByRoblox(user.id);
		if (owner && owner.discord_id !== discordId) {
			return { ok: false, reason: `**${user.name}** is already linked to another Discord account. Ask staff for help.` };
		}
		const code = this.makeCode();
		this.db
			.prepare(
				`INSERT INTO verifications (discord_id, roblox_id, roblox_name, code, created_at) VALUES (?, ?, ?, ?, ?)
				ON CONFLICT(discord_id) DO UPDATE SET roblox_id = excluded.roblox_id, roblox_name = excluded.roblox_name,
				code = excluded.code, created_at = excluded.created_at`
			)
			.run(discordId, user.id, user.name, code, now());
		return { ok: true, code, user };
	}

	// Step 2: check the code is in their profile and save the link
	async check(discordId) {
		const pending = this.db.prepare("SELECT * FROM verifications WHERE discord_id = ?").get(discordId);
		if (!pending) {
			return { ok: false, reason: "Start verification first." };
		}
		if (now() - pending.created_at > this.codeMinutes * 60) {
			this.db.prepare("DELETE FROM verifications WHERE discord_id = ?").run(discordId);
			return { ok: false, reason: "That code expired. Start again for a new one." };
		}
		const user = await this.roblox.getUser(pending.roblox_id);
		if (!user) {
			return { ok: false, reason: "That Roblox account doesn't exist anymore." };
		}
		if (!hasCode(user.description, pending.code)) {
			// what Roblox shows everyone else, so they can see if it was saved or filtered
			const seen = user.description.trim().replace(/`/g, "'").slice(0, 200);
			const filtered = seen.includes("#");
			return {
				ok: false,
				reason: [
					`The code isn't in **${user.name}**'s About yet.`,
					seen ? `Roblox shows it as: \`${seen}\`` : "Roblox didn't give the bot any About text for this account.",
					filtered
						? "Roblox hid part of it with ####. Press **Verify** again for a new code and type it exactly, nothing else around it."
						: "Make sure you pressed **Save** on Roblox. It can take a minute to show up, then press **Check** again.",
				].join("\n"),
			};
		}
		const owner = this.getByRoblox(user.id);
		if (owner && owner.discord_id !== discordId) {
			return { ok: false, reason: `**${user.name}** is already linked to another Discord account.` };
		}
		this.db.prepare("DELETE FROM links WHERE discord_id = ?").run(discordId);
		this.db
			.prepare("INSERT INTO links (discord_id, roblox_id, roblox_name, linked_at) VALUES (?, ?, ?, ?)")
			.run(discordId, user.id, user.name, now());
		this.db.prepare("DELETE FROM verifications WHERE discord_id = ?").run(discordId);
		return { ok: true, link: this.get(discordId) };
	}

	unlink(discordId) {
		return this.db.prepare("DELETE FROM links WHERE discord_id = ?").run(discordId).changes > 0;
	}
}

module.exports = { Links, hasCode };
