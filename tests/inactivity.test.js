const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../src/config");
const inactivity = require("../src/discord/inactivity");

class Coll extends Map {
	some(f) {
		return [...this.values()].some(f);
	}
}

function member(id, roles) {
	return { id, roles: { cache: new Coll(roles.map((r) => [r, { id: r, name: r }])) }, permissions: { has: () => false } };
}

test("inactivity: active Patreon supporters are never on a roll call's removal list", async () => {
	const waved = { id: "waved", name: config.WavedRole };
	const members = new Map([
		["a", member("a", ["waved"])],
		["b", member("b", ["waved", config.Patreon.Tiers[0].Role])],
		["c", member("c", ["waved", config.Patreon.Tiers[4].Role])],
	]);
	const guild = { roles: { cache: { find: (f) => [waved].find(f) } }, members: { fetch: async (id) => (id ? members.get(id) : members) } };
	let missing = null;
	const ctx = {
		client: { guilds: { fetch: async () => guild } },
		activity: { responses: () => [], closeCheck: (_, list) => ((missing = list), null) },
		loas: { activeFor: () => null },
		links: { get: () => null },
	};
	await inactivity.closeCheck(ctx, 1);
	assert.deepEqual(missing.map((m) => m.discordId), ["a"]);
});
