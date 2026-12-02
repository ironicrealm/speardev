const config = require("../config");

// Gives everyone the Discord roles their character has in game: class, squadron, Captain /
// Vice Captain, and Company Personnel for anyone with a living character. Roles are found by id,
// so it works in whichever server has them (the main one or a squad server).

// which roles someone should have, as a set of role ids
function rolesFor(character) {
	const want = new Set();
	const roles = config.AutoRoles;
	if (!character?.alive) {
		return want;
	}
	const data = character.data ?? {};
	want.add(roles.Everyone);
	const classId = roles.Classes[data.class];
	if (classId) {
		want.add(classId);
	}
	const squadId = roles.Squadrons[character.squadron ?? data.squadron];
	if (squadId) {
		want.add(squadId);
	}
	const rankId = roles.SquadRanks[data.squadRank];
	if (rankId) {
		want.add(rankId);
	}
	return want;
}

// the role ids the bot looks after for this character. A group is left alone when the game
// didn't send that field (an older server), so nothing is taken away by mistake.
function managedRoles(character) {
	const roles = config.AutoRoles;
	const data = character?.data ?? {};
	const ids = [roles.Everyone, ...Object.values(roles.Squadrons)];
	if (character && "class" in data) {
		ids.push(...Object.values(roles.Classes));
	}
	if (character && "squadRank" in data) {
		ids.push(...Object.values(roles.SquadRanks));
	}
	return new Set(ids);
}

async function syncRoles(client, discordId, character) {
	const want = rolesFor(character);
	const managed = managedRoles(character);
	let changed = 0;
	for (const guild of client.guilds.cache.values()) {
		const here = [...managed].filter((id) => guild.roles.cache.has(id));
		if (here.length === 0) {
			continue;
		}
		try {
			const member = await guild.members.fetch(discordId);
			for (const id of here) {
				const has = member.roles.cache.has(id);
				if (want.has(id) && !has) {
					await member.roles.add(id, "Matches their character in game");
					changed += 1;
				} else if (!want.has(id) && has) {
					await member.roles.remove(id, "Matches their character in game");
					changed += 1;
				}
			}
		} catch {
			// not in that server, or ranked above the bot
		}
	}
	return changed;
}

module.exports = { rolesFor, managedRoles, syncRoles };
