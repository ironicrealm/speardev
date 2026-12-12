// Discord nicknames follow the game: "BY | Lore Name [username]" while their character lives
// (the code is their squadron), just their Roblox username when they have none.
// In every server the bot is in, including the squad servers.

const config = require("../config");

const MAX = 32;

// the squadron's short code (VG, BY...); its first letter for anything unknown
function squadLetter(squadron) {
	if (typeof squadron !== "string" || squadron.trim() === "") {
		return null;
	}
	return config.Squadrons?.Info?.[squadron.trim()]?.Code ?? squadron.trim()[0].toUpperCase();
}

function nicknameFor(character) {
	const username = character.username;
	if (!character.alive || !character.name) {
		return username.slice(0, MAX);
	}
	const letter = squadLetter(character.squadron ?? character.data?.squadron);
	const prefix = letter ? `${letter} | ` : "";
	const tag = ` [${username}]`;
	const room = MAX - tag.length - prefix.length;
	if (room < 3) {
		return username.slice(0, MAX);
	}
	const name = character.name.length > room ? character.name.slice(0, room).trimEnd() : character.name;
	return `${prefix}${name}${tag}`;
}

async function syncNickname(client, discordId, character) {
	const nickname = nicknameFor(character);
	let changed = 0;
	for (const guild of client.guilds.cache.values()) {
		try {
			// Discord never lets bots rename the server owner; the staff server has its own names (staffTeam)
			if (guild.ownerId === discordId || guild.id === config.Staff?.Server) {
				continue;
			}
			const member = await guild.members.fetch(discordId);
			if (member.nickname !== nickname) {
				await member.setNickname(nickname, "Matches their character in game");
				changed += 1;
			}
		} catch {
			// not in that server, or ranked above the bot
		}
	}
	return changed;
}

module.exports = { nicknameFor, squadLetter, syncNickname };
