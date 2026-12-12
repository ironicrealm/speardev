const { PermissionFlagsBits } = require("discord.js");
const config = require("../config");
const ui = require("./staffUi");
const { dm, log, logTo } = require("./helpers");
const { nextWeekly } = require("../core/when");
const shop = require("./staffShop");

// The staff team on Discord: ranks and roles in every server, permissions in game, warnings and
// removals, the weekly time list, event and void logs, and the trial review after a week.

const S = config.Staff;
const ROLE_GROUPS = Object.values(S.Roles);
const now = () => Math.floor(Date.now() / 1000);

// ---- who can do what

// rank of someone on Discord: the team list first, then roles (for people not added yet), then server admins
function rankOf(ctx, member) {
	if (!member) {
		return 0;
	}
	const id = member.id ?? member.user?.id;
	const record = ctx.staff.active(id);
	if (record) {
		return record.rank;
	}
	if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) {
		return 5;
	}
	let best = 0;
	const roles = member.roles?.cache;
	if (roles) {
		for (const group of ROLE_GROUPS) {
			for (const [rank, roleId] of Object.entries(group)) {
				if (rank !== "All" && roles.has(roleId)) {
					best = Math.max(best, Number(rank));
				}
			}
		}
		// the roles from before the staff team existed
		const legacy = { Moderator: 2, Admin: 3, Developer: 3 };
		for (const role of roles.values()) {
			if (legacy[role.name] && config.StaffRoles.includes(role.name)) {
				best = Math.max(best, legacy[role.name]);
			}
		}
	}
	return best;
}

// replies and returns false if they're below the rank
async function need(ctx, interaction, rank, what = "do that") {
	if (rankOf(ctx, interaction.member) >= rank) {
		return true;
	}
	const reply = { content: `Only ${ui.rankName(rank)}${rank < 5 ? " and up" : ""} can ${what}.`, flags: 64 };
	if (interaction.deferred || interaction.replied) {
		await interaction.followUp(reply).catch(() => {});
	} else {
		await interaction.reply(reply).catch(() => {});
	}
	return false;
}

// someone acting on another staff member must be above them (the Head can act on anyone)
function above(ctx, actor, targetId) {
	const mine = rankOf(ctx, actor);
	const theirs = ctx.staff.active(targetId)?.rank ?? 0;
	return mine >= 5 || mine > theirs;
}

// ---- roles in every server

// the roles they should have in this server (and every staff role this server has)
function rolesFor(guild, record) {
	const want = new Set();
	const all = new Set();
	for (const group of ROLE_GROUPS) {
		const here = Object.entries(group).filter(([, id]) => guild.roles.cache.has(id));
		for (const [rank, id] of here) {
			all.add(id);
			if (record && (rank === "All" || Number(rank) === record.rank)) {
				want.add(id);
			}
		}
	}
	// the lore team role, added here; only taking lore away (setLore, removal) takes it off
	if (record?.lore === 1) {
		for (const id of loreRoleIds()) {
			if (guild.roles.cache.has(id)) {
				want.add(id);
			}
		}
	}
	return { want, all };
}

function loreRoleIds() {
	return Object.values(config.Lore.Roles).filter(Boolean);
}

// on the lore team: lore commands on the team list, or the Lore Team role in this server
function isLore(ctx, member) {
	if (!member) {
		return false;
	}
	const id = member.id ?? member.user?.id;
	if (ctx.staff.active(id)?.lore === 1) {
		return true;
	}
	const roles = member.roles?.cache;
	return Boolean(roles && loreRoleIds().some((roleId) => roles.has(roleId)));
}

// the Lore Team role in every server, on or off
async function setLoreRoles(ctx, discordId, on) {
	for (const guild of ctx.client.guilds.cache.values()) {
		const here = loreRoleIds().filter((id) => guild.roles.cache.has(id));
		if (here.length === 0) {
			continue;
		}
		const member = await guild.members.fetch(discordId).catch(() => null);
		if (!member) {
			continue;
		}
		const change = here.filter((id) => member.roles.cache.has(id) !== on);
		if (change.length === 0) {
			continue;
		}
		await (on ? member.roles.add(change, "Lore team") : member.roles.remove(change, "Lore team")).catch((error) =>
			console.warn(`[Staff] Lore roles for ${discordId} in ${guild.name}: ${error.message}`)
		);
	}
}

async function syncRoles(ctx, discordId) {
	const record = ctx.staff.active(discordId);
	let changed = 0;
	for (const guild of ctx.client.guilds.cache.values()) {
		const { want, all } = rolesFor(guild, record);
		if (all.size === 0) {
			continue;
		}
		const member = await guild.members.fetch(discordId).catch(() => null);
		if (!member) {
			continue;
		}
		const add = [...want].filter((id) => !member.roles.cache.has(id));
		const remove = [...all].filter((id) => !want.has(id) && member.roles.cache.has(id));
		try {
			if (add.length) {
				await member.roles.add(add, "Staff team");
			}
			if (remove.length) {
				await member.roles.remove(remove, "Staff team");
			}
			changed += add.length + remove.length;
		} catch (error) {
			console.warn(`[Staff] Roles for ${discordId} in ${guild.name}: ${error.message}`);
		}
	}
	await staffNickname(ctx, discordId);
	return changed;
}

// in the staff server: "Username [Rank]" (their Roblox username, or their Discord one if not linked)
function staffNicknameFor(username, rank) {
	const tag = ` [${ui.rankName(rank)}]`;
	return `${username.slice(0, 32 - tag.length).trimEnd()}${tag}`;
}

async function staffNickname(ctx, discordId) {
	const record = ctx.staff.active(discordId);
	const guild = ctx.client.guilds.cache.get(S.Server);
	if (!record || !guild || guild.ownerId === discordId) {
		return false;
	}
	const member = await guild.members.fetch(discordId).catch(() => null);
	if (!member) {
		return false;
	}
	const username = ctx.links.get(discordId)?.roblox_name || member.user?.username || "Staff";
	const nickname = staffNicknameFor(username, record.rank);
	if (member.nickname === nickname) {
		return false;
	}
	// fails for anyone ranked above the bot
	await member.setNickname(nickname, "Staff team").catch((error) => console.warn(`[Staff] Nickname for ${discordId}: ${error.message}`));
	return true;
}

// in game: their rank and lore access, for the next server they're in (and right away if they're in one)
function pushGame(ctx, discordId) {
	const link = ctx.links.get(discordId);
	if (!link) {
		return false;
	}
	const record = ctx.staff.active(discordId);
	ctx.actions.dropPending(link.roblox_id, "staff");
	ctx.actions.queue({ robloxId: link.roblox_id, kind: "staff", data: { rank: record?.rank ?? 0, lore: record?.lore === 1 } });
	return true;
}

// what the game asks when someone joins
function gameRank(ctx, robloxId) {
	const link = ctx.links.getByRoblox(robloxId);
	const record = link ? ctx.staff.active(link.discord_id) : null;
	return { rank: record?.rank ?? 0, lore: record?.lore === 1, name: record ? ui.rankName(record.rank) : null };
}

async function channel(ctx, id) {
	return id ? ctx.client.channels.fetch(id).catch(() => null) : null;
}

async function send(ctx, id, payload) {
	const where = await channel(ctx, id);
	if (!where) {
		console.warn(`[Staff] Can't reach channel ${id}`);
		return null;
	}
	return where.send(payload).catch((error) => {
		console.warn(`[Staff] Post in ${id} failed: ${error.message}`);
		return null;
	});
}

// ---- rank changes

async function setRank(ctx, discordId, rank, byId) {
	const before = ctx.staff.active(discordId);
	const record = ctx.staff.setRank(discordId, rank, byId);
	await syncRoles(ctx, discordId);
	const linked = pushGame(ctx, discordId);
	const word = !before ? "added to the staff team as" : rank > before.rank ? "promoted to" : rank < before.rank ? "moved down to" : "kept as";
	await logTo(ctx.client, [config.Channels.AdminLogs, config.Channels.Log], `👮 <@${discordId}> ${word} **${ui.rankName(rank)}** by <@${byId}>`);
	if (!before || rank !== before.rank) {
		await dm(ctx.client, discordId, `👮 You've been ${word} **${ui.rankName(rank)}** on the Spearhead staff team.`);
	}
	return { record, linked };
}

async function setLore(ctx, discordId, on, byId) {
	const record = ctx.staff.setLore(discordId, on);
	pushGame(ctx, discordId);
	await setLoreRoles(ctx, discordId, on && record?.status === "active");
	await logTo(ctx.client, [config.Channels.AdminLogs, config.Channels.Log], `📜 <@${discordId}> ${on ? "now has" : "no longer has"} lore commands (by <@${byId}>)`);
	return record;
}

async function removeMember(ctx, discordId, byId, reason) {
	const record = ctx.staff.remove(discordId, byId, reason);
	if (!record) {
		return null;
	}
	await syncRoles(ctx, discordId);
	await setLoreRoles(ctx, discordId, false);
	pushGame(ctx, discordId);
	// out of the staff server too
	const guild = ctx.client.guilds.cache.get(S.Server);
	const member = guild ? await guild.members.fetch(discordId).catch(() => null) : null;
	if (member && !member.permissions.has(PermissionFlagsBits.Administrator)) {
		await member.kick(reason ?? "Removed from the staff team").catch((error) => console.warn(`[Staff] Kick ${discordId}: ${error.message}`));
	}
	await send(ctx, S.Channels.Warnings, ui.removalPost(discordId, byId, reason));
	await dm(ctx.client, discordId, `You've been removed from the Spearhead staff team.${reason ? `\nReason: ${reason}` : ""}`);
	return record;
}

// ---- warnings

function headRoles() {
	return [S.Roles.StaffServer[5], S.Roles.StaffServer[4]].filter(Boolean);
}

async function warn(ctx, discordId, reason, byId = null) {
	const warning = ctx.staff.warn(discordId, reason, byId);
	const active = ctx.staff.activeWarnings(discordId);
	await send(ctx, S.Channels.Warnings, ui.warningPost(warning, active.length, !byId));
	await dm(
		ctx.client,
		discordId,
		`⚠️ You got a staff warning (${active.length}/${S.MaxWarnings}): ${reason}\nIt runs out <t:${warning.expires_at}:R>.`
	);
	if (ctx.staff.overLimit(discordId)) {
		const { flag, fresh } = ctx.staff.flag(discordId);
		if (fresh) {
			const message = await send(ctx, S.Channels.Warnings, ui.flagPost(flag, active, headRoles()));
			if (message) {
				ctx.staff.setFlagMessage(flag.id, message.id);
			}
		}
	}
	return { warning, count: active.length };
}

// ---- stats for profiles and reviews

function stats(ctx, record) {
	const link = ctx.links.get(record.discord_id);
	return {
		week: ctx.staff.secondsThisWeek(record.discord_id),
		total: ctx.staff.totalSeconds(record.discord_id),
		events: ctx.staff.eventCounts(record.discord_id),
		voids: ctx.staff.voidCount(record.discord_id),
		warnings: ctx.staff.activeWarnings(record.discord_id),
		lastSeen: link ? ctx.operations.lastSeen(link.roblox_id) : null,
		robloxId: link?.roblox_id ?? null,
		robloxName: link?.roblox_name ?? null,
		loa: ctx.loas.activeFor(record.discord_id),
		points: ctx.points ? ctx.points.balance(record.discord_id) : null,
	};
}

// ---- time on duty (from game servers)

function duty(ctx, robloxIds, seconds) {
	const tick = Math.max(0, Math.min(Number(seconds) || 0, S.MaxTick));
	let counted = 0;
	for (const robloxId of robloxIds) {
		const link = ctx.links.getByRoblox(robloxId);
		if (link && ctx.staff.active(link.discord_id)) {
			ctx.staff.addTime(link.discord_id, tick);
			counted += 1;
		}
	}
	return counted;
}

function loaIds(ctx) {
	return new Set(ctx.loas.allActive().map((loa) => loa.discord_id));
}

// the time list: one message, edited
async function refreshBoard(ctx) {
	const payload = ui.timeBoard(ctx.staff.weekBoard(), ctx.staff.week(), loaIds(ctx));
	const where = await channel(ctx, S.Channels.Time);
	if (!where) {
		return;
	}
	const saved = ctx.db.prepare("SELECT value FROM settings WHERE key = 'staff_board'").get()?.value;
	if (saved) {
		const message = await where.messages.fetch(saved).catch(() => null);
		if (message) {
			await message.edit(payload).catch(() => {});
			return;
		}
	}
	const message = await where.send(payload).catch(() => null);
	if (message) {
		ctx.db.prepare("INSERT INTO settings (key, value) VALUES ('staff_board', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(message.id);
	}
}

function nextReport() {
	return Math.floor(nextWeekly(S.Report.Day, S.Report.Hour, S.Report.Minute, S.Report.Timezone) / 1000);
}

// end of the week: the final list with a ping, warnings for anyone under the hours, a fresh week
async function weeklyReport(ctx) {
	const weekStart = ctx.staff.week();
	const board = ctx.staff.weekBoard();
	const need = S.WeeklyHours * 3600;
	const onLeave = loaIds(ctx);
	const excused = new Set();
	const warned = [];
	for (const member of board) {
		// leave, Head / Vice, and anyone who joined part way through the week aren't held to it
		if (onLeave.has(member.discord_id) || member.rank >= 4 || member.joined_at > weekStart) {
			excused.add(member.discord_id);
			continue;
		}
		if (member.seconds < need) {
			warned.push(member.discord_id);
		}
	}
	await send(ctx, S.Channels.Time, ui.weeklyReport(board, weekStart, warned, excused, S.Roles.StaffServer.All));
	shop.payWeek(ctx, board);
	for (const id of warned) {
		const had = ui.hours(board.find((m) => m.discord_id === id)?.seconds ?? 0);
		await warn(ctx, id, `Under ${S.WeeklyHours} hours of staffing this week (${had}).`, null);
	}
	// a new week, and a new list under the report
	ctx.staff.setWeek(now());
	ctx.db.prepare("DELETE FROM settings WHERE key = 'staff_board'").run();
	await refreshBoard(ctx);
}

// ---- events and voids

async function eventEnded(ctx, operation, staffRobloxIds) {
	const host = operation.host_roblox ? ctx.links.getByRoblox(operation.host_roblox) : null;
	if (host && ctx.staff.active(host.discord_id)) {
		ctx.staff.noteEvent(operation.id, host.discord_id, "host");
		shop.award(ctx, host.discord_id, S.Points.Host, `Hosted event #${operation.id}`);
	}
	const present = [];
	for (const robloxId of staffRobloxIds) {
		const link = ctx.links.getByRoblox(robloxId);
		if (link && ctx.staff.active(link.discord_id)) {
			ctx.staff.noteEvent(operation.id, link.discord_id, "present");
			if (link.discord_id !== host?.discord_id) {
				shop.award(ctx, link.discord_id, S.Points.Present, `At event #${operation.id}`);
			}
			present.push(`<@${link.discord_id}>`);
		}
	}
	const hostText = host ? `<@${host.discord_id}>` : operation.handler ? operation.handler : null;
	await send(ctx, S.Channels.Events, ui.eventLog(operation, { host: hostText, present, kia: ctx.operations.kiaFor(operation.id) }));
}

async function voided(ctx, byId, ticket, kia) {
	ctx.staff.noteVoid(byId, ticket.id, ticket.roblox_id);
	await send(ctx, S.Channels.Voids, ui.voidLog({ byId, ticket, link: ctx.links.get(ticket.discord_id), kia }));
}

// ---- trial reviews

async function postTrialReviews(ctx) {
	for (const member of ctx.staff.trialsDue()) {
		const message = await send(ctx, config.Channels.StaffApps, ui.trialReview(member, stats(ctx, member)));
		if (message) {
			ctx.staff.setReviewMessage(member.discord_id, message.id);
		}
	}
}

// ---- new staff arriving in the staff server

async function onJoin(ctx, member) {
	if (ctx.staff.active(member.id)) {
		await syncRoles(ctx, member.id);
	}
}

// a one-time invite to the staff server (falls back to the shared link)
async function invite(ctx) {
	const where = await channel(ctx, S.InviteChannel);
	if (where?.createInvite) {
		const made = await where.createInvite({ maxUses: 1, maxAge: 7 * 86400, unique: true, reason: "New staff member" }).catch(() => null);
		if (made) {
			return made.url;
		}
	}
	return S.Invite;
}

function start(ctx) {
	refreshBoard(ctx).catch((error) => console.warn(`[Staff] Board: ${error.message}`));
	setInterval(() => refreshBoard(ctx).catch(() => {}), S.BoardMinutes * 60 * 1000);

	// when the next report is due survives restarts
	const key = "staff_next_report";
	const saved = Number(ctx.db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value);
	let due = saved || nextReport();
	ctx.db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(due));
	let running = false;
	setInterval(async () => {
		if (running || now() < due) {
			return;
		}
		running = true;
		try {
			await weeklyReport(ctx);
		} catch (error) {
			console.warn(`[Staff] Weekly report: ${error.message}`);
		}
		due = nextReport();
		ctx.db.prepare("UPDATE settings SET value = ? WHERE key = ?").run(String(due), key);
		running = false;
	}, 60 * 1000);

	const trials = () => postTrialReviews(ctx).catch((error) => console.warn(`[Staff] Trial reviews: ${error.message}`));
	trials();
	setInterval(trials, 30 * 60 * 1000);
	console.log(`[Staff] Next weekly report ${new Date(due * 1000).toISOString()}`);
}

module.exports = {
	rankOf,
	isLore,
	setLoreRoles,
	staffNicknameFor,
	need,
	above,
	syncRoles,
	pushGame,
	gameRank,
	setRank,
	setLore,
	removeMember,
	warn,
	stats,
	duty,
	refreshBoard,
	weeklyReport,
	eventEnded,
	voided,
	postTrialReviews,
	onJoin,
	invite,
	start,
	send,
};
