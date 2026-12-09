const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const config = require("../config");

// Small shared helpers for the Discord side.

const EPHEMERAL = MessageFlags.Ephemeral;

// every staff role in every server (the bot gives these out, see staffTeam)
const STAFF_ROLE_IDS = new Set(Object.values(config.Staff?.Roles ?? {}).flatMap((group) => Object.values(group)));

function isStaff(member) {
	if (!member) {
		return false;
	}
	if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) {
		return true;
	}
	const roles = member.roles?.cache;
	if (!roles) {
		return false;
	}
	return roles.some((role) => STAFF_ROLE_IDS.has(role.id) || config.StaffRoles.includes(role.name));
}

async function giveRole(guild, discordId, roleName) {
	if (!roleName) {
		return;
	}
	try {
		const role = guild.roles.cache.find((r) => r.name === roleName);
		const member = await guild.members.fetch(discordId);
		if (role && member && !member.roles.cache.has(role.id)) {
			await member.roles.add(role);
		}
	} catch (error) {
		console.warn(`[Roles] Couldn't give ${roleName} to ${discordId}: ${error.message}`);
	}
}

// DMs can fail if the person has them closed, so never let that break anything
async function dm(client, discordId, content) {
	try {
		await client.users.send(discordId, content);
		return true;
	} catch {
		return false;
	}
}

async function log(client, content) {
	if (!config.Channels.Log) {
		return;
	}
	try {
		const channel = await client.channels.fetch(config.Channels.Log);
		await channel.send({ content, allowedMentions: { parse: [] } });
	} catch (error) {
		console.warn(`[Log] ${error.message}`);
	}
}

// a line in one of the log channels (the first one that's set)
async function logTo(client, channelIds, content) {
	const id = channelIds.find(Boolean);
	if (!id) {
		return;
	}
	try {
		const channel = await client.channels.fetch(id);
		await channel.send({ content, allowedMentions: { parse: [] } });
	} catch (error) {
		console.warn(`[Log] ${error.message}`);
	}
}

module.exports = { EPHEMERAL, isStaff, giveRole, dm, log, logTo };
