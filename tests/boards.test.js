const test = require("node:test");
const assert = require("node:assert");
const { nicknameFor } = require("../src/discord/nicknames");
const { rolesFor } = require("../src/discord/autoRoles");
const { rosterRows, rosterEmbed, storageEmbeds, logLine } = require("../src/discord/boards");
const config = require("../src/config");

test("nicknames start with the squadron letter", () => {
	assert.equal(nicknameFor({ alive: true, name: "Shin Nouzen", username: "thatguyironic", squadron: "Scale" }), "S | Shin Nouzen [thatguyironic]");
	assert.equal(nicknameFor({ alive: true, name: "Shin Nouzen", username: "thatguyironic", squadron: null }), "Shin Nouzen [thatguyironic]");
	const long = nicknameFor({ alive: true, name: "Vladilena Milizé Von Something", username: "averylongusername20", squadron: "Bayonet" });
	assert.ok(long.length <= 32, long);
	assert.ok(long.startsWith("B | "));
});

test("roles follow class, squadron and squad rank", () => {
	const roles = rolesFor({ alive: true, squadron: "Bayonet", data: { class: "Scout", squadRank: "Captain" } });
	const r = config.AutoRoles;
	assert.ok(roles.has(r.Everyone) && roles.has(r.Classes.Scout) && roles.has(r.Squadrons.Bayonet) && roles.has(r.SquadRanks.Captain));
	assert.equal(rolesFor({ alive: false, data: {} }).size, 0);
});

test("roster: captains first, the fallen marked and dropped after a while", () => {
	const now = 1_000_000;
	const list = [
		{ alive: true, name: "Raiden", username: "r", squadron: "Bayonet", data: { level: 5 } },
		{ alive: true, name: "Shin", username: "s", squadron: "Bayonet", data: { level: 3, squadRank: "Captain", callsign: "Undertaker" } },
		{ alive: false, name: null, username: "k", squadron: "Bayonet", data: { lastName: "Kaie", diedAt: now - 3600 } },
		{ alive: false, name: null, username: "o", squadron: "Bayonet", data: { lastName: "Old", diedAt: now - 999999 } },
		{ alive: true, name: "Anju", username: "a", squadron: "Scale", data: {} },
	];
	const rows = rosterRows(list, "Bayonet", now, 48);
	assert.deepEqual(rows.map((r) => r.name), ["Shin", "Raiden", "Kaie"]);
	assert.ok(rows[2].kia);
	const embed = rosterEmbed("Bayonet", rows);
	assert.equal(embed.fields[0].name, "1. Shin");
	assert.ok(embed.fields[0].value.startsWith("`UNDERTAKER`"));
	assert.ok(embed.fields[2].value.includes("KIA"));
	assert.ok(embed.fields.every((f) => f.inline));
});

test("storage sheets skip empty storage and log lines read naturally", () => {
	const embeds = storageEmbeds([
		{ key: "a", name: "Fido (Bayonet)", group: "Fido", items: { Ration: 4 } },
		{ key: "b", name: "Fridge 1", group: "Fridge", items: {} },
	]);
	assert.equal(embeds.length, 1);
	assert.equal(embeds[0].fields[0].name, "Fido (Bayonet)");
	assert.equal(logLine({ name: "Shin", added: false, count: 2, item: "Ration", where: "Fido (Bayonet)" }), "📤 **Shin** took 2 Ration from Fido (Bayonet)");
});

test("rank roles are left alone when the game didn't send a squad rank", () => {
	const { managedRoles } = require("../src/discord/autoRoles");
	const r = config.AutoRoles;
	assert.ok(!managedRoles({ alive: true, data: { class: "Scout" } }).has(r.SquadRanks.Captain));
	assert.ok(managedRoles({ alive: true, data: { squadRank: "" } }).has(r.SquadRanks.Captain));
});

test("rank command Captain / Vice Captain gives the roles too", () => {
	const r = config.AutoRoles;
	assert.ok(rolesFor({ alive: true, data: { rank: "Captain", squadRank: "" } }).has(r.SquadRanks.Captain));
	assert.ok(rolesFor({ alive: true, data: { rank: "vice captain" } }).has(r.SquadRanks["Vice-Captain"]));
});

test("patreon tier: the highest tier role counts, group from Spearhead + up", () => {
	const { tierOfRoles, tierInfo } = require("../src/discord/supporters");
	const tiers = config.Patreon.Tiers;
	assert.equal(tierOfRoles(new Set()), 0);
	assert.equal(tierOfRoles(new Set([tiers[0].Role])), 1);
	assert.equal(tierOfRoles(new Set([tiers[0].Role, tiers[3].Role])), 4);
	assert.equal(tierInfo(1).group, false);
	assert.equal(tierInfo(2).group, true);
	assert.equal(tierInfo(5).talents, 30);
});
