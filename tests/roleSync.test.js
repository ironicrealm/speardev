const test = require("node:test");
const assert = require("node:assert/strict");

const database = require("../src/core/database");
const { Links } = require("../src/services/links");
const { Applications } = require("../src/services/applications");
const { Waves } = require("../src/services/waves");
const { GroupSync } = require("../src/services/groupSync");
const { RoleSync } = require("../src/services/roleSync");
const { applyRoles } = require("../src/discord/roleUpdate");
const { fakeRoblox } = require("./fakeRoblox");

function setup() {
	const db = database.open(":memory:");
	const roblox = fakeRoblox();
	roblox.state.roles.push({ path: "groups/1/roles/13", rank: 2, name: "Inactive" });
	const applications = new Applications(db);
	const links = new Links(db, roblox);
	const groupSync = new GroupSync(applications, roblox, { wavedRank: 1, inactiveRank: 2, log: { warn() {} } });
	const sync = new RoleSync({ links, applications, roblox, groupSync, wavedRank: 1, inactiveRank: 2 });
	const link = (discordId, robloxId, name) =>
		db.prepare("INSERT INTO links (discord_id, roblox_id, roblox_name, linked_at) VALUES (?, ?, ?, 0)").run(discordId, robloxId, name);
	const member = (robloxId, rolePath) => roblox.state.members.set(robloxId, { path: `groups/1/memberships/m${robloxId}`, role: rolePath });
	return { db, roblox, applications, links, sync, link, member };
}

test("waved members should have Waved, everyone else shouldn't", async () => {
	const { sync, link, member } = setup();
	link("d1", 1, "Shin");
	member(1, "groups/1/roles/11");
	link("d2", 2, "Raiden");
	member(2, "groups/1/roles/12");
	link("d3", 3, "Theo");
	member(3, "groups/1/roles/13");
	link("d4", 4, "Kurena");

	assert.deepEqual(await sync.check("d1"), { linked: true, robloxName: "Shin", rank: "Waved", verified: true, waved: true });
	assert.equal((await sync.check("d2")).waved, true, "ranks above Waved count");
	assert.equal((await sync.check("d3")).waved, false, "Inactive doesn't count");
	assert.equal((await sync.check("d4")).waved, false, "not in the group");
	assert.equal((await sync.check("nobody")).waved, null, "unlinked people are left alone");
});

test("checking everyone at once gives the same answers", async () => {
	const { sync, roblox, link, member } = setup();
	link("d1", 1, "Shin");
	member(1, "groups/1/roles/11");
	link("d2", 2, "Raiden");
	const everyone = await roblox.listMembers();
	assert.equal((await sync.check("d1", everyone)).waved, true);
	assert.equal((await sync.check("d2", everyone)).waved, false);
});

test("an accepted player still waiting on their join request gets let in", async () => {
	const { db, sync, roblox, applications, link } = setup();
	link("d1", 1, "Shin");
	const wave = new Waves(db).open("Wave 1").wave;
	const app = applications.create({ waveId: wave.id, discordId: "d1", robloxId: 1, robloxName: "Shin", answers: {} });
	applications.decide(app.id, "accepted", "staff");
	roblox.state.requests.set(1, "groups/1/join-requests/1");

	assert.equal(await sync.catchUp("d1"), "joined");
	assert.equal((await sync.check("d1")).waved, true);
});

function fakeGuild(roleNames) {
	const roles = roleNames.map((name, i) => ({ id: `r${i}`, name }));
	return { roles: { cache: { find: (fn) => roles.find(fn) } }, role: (name) => roles.find((r) => r.name === name) };
}

function fakeMember(guild, has = []) {
	const ids = new Set(has.map((name) => guild.role(name).id));
	return {
		ids,
		roles: {
			cache: { has: (id) => ids.has(id) },
			add: async (role) => ids.add(role.id),
			remove: async (role) => ids.delete(role.id),
		},
	};
}

test("roles get added and taken, but staff keep theirs", async () => {
	const guild = fakeGuild(["Verified", "Waved"]);

	const missing = fakeMember(guild, []);
	const added = await applyRoles(guild, missing, { verified: true, waved: true });
	assert.deepEqual(added.added, ["Verified", "Waved"]);

	const left = fakeMember(guild, ["Verified", "Waved"]);
	const taken = await applyRoles(guild, left, { verified: true, waved: false });
	assert.deepEqual(taken.removed, ["Waved"]);

	const staff = fakeMember(guild, ["Verified", "Waved"]);
	const kept = await applyRoles(guild, staff, { verified: true, waved: false }, { staff: true });
	assert.deepEqual(kept.removed, []);

	const unknown = fakeMember(guild, ["Waved"]);
	const untouched = await applyRoles(guild, unknown, { verified: false, waved: null });
	assert.deepEqual([untouched.added, untouched.removed], [[], []]);
});

test("a full Early Tester role on the same rank doesn't stop anyone getting in", async () => {
	const { db, roblox, applications } = setup();
	// Early Tester sits on rank 1 too, listed before Waved; Roblox refuses anyone onto it
	roblox.state.roles.unshift({ path: "groups/1/roles/9", rank: 1, name: "Early Tester" });
	const setRole = roblox.setRole;
	roblox.setRole = async (membershipPath, rolePath) => {
		if (rolePath === "groups/1/roles/9") throw new Error("Roblox API 400: EarlyTesterRoleMemberLimitExceeded");
		return setRole(membershipPath, rolePath);
	};
	const joined = [];
	const sync = new GroupSync(applications, roblox, {
		wavedRank: 1,
		wavedName: "Waved",
		inactiveRank: 2,
		onJoined: async (app) => joined.push(app.roblox_name),
		log: { warn() {} },
	});
	const wave = new Waves(db).open("Wave 1").wave;
	const app = applications.create({ waveId: wave.id, discordId: "d1", robloxId: 1, robloxName: "Shin", answers: {} });
	applications.decide(app.id, "accepted", "staff");
	roblox.state.requests.set(1, "groups/1/join-requests/1");

	assert.equal(await sync.process(applications.get(app.id)), "joined");
	assert.deepEqual(joined, ["Shin"], "they still get Waved on Discord");
	assert.equal(roblox.state.calls.some((c) => c[0] === "setRole" && c[2] === "groups/1/roles/9"), false, "never moved onto Early Tester");
});

test("anyone in the group gets Waved on Discord, even on a role the bot doesn't know", async () => {
	const { sync, link, member } = setup();
	link("d1", 1, "Shin");
	member(1, "groups/1/roles/999");
	const want = await sync.check("d1");
	assert.equal(want.waved, true);
	assert.equal(want.rank, "Member");
});
