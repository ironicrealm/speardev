const test = require("node:test");
const assert = require("node:assert/strict");
const squads = require("../src/discord/squads");
const { rolesFor } = require("../src/discord/autoRoles");
const config = require("../src/config");

const sample = [
	{ name: "Vanguard", members: 12, max: 20, points: 40, lastWeek: 90, week: 3, fallen: 2, captain: { name: "Shin", username: "shin1" }, vices: [] },
	{ name: "Bayonet", members: 3, max: 20, points: 55, lastWeek: 10, week: 3, fallen: 0, captain: null, vices: [{ name: "Raiden", username: "raiden" }] },
	{ name: "Spearhead", members: 0, max: 20, elite: true, points: 0, lastWeek: 0, week: 3, fallen: 0 },
	{ name: "Nowhere", members: 5 },
];

test("squads: summary is cleaned, board and weekly post read right", () => {
	const clean = squads.tidy(sample);
	assert.equal(clean.length, 3);
	const board = squads.standingBoard(clean).embeds[0].data.description;
	assert.ok(board.indexOf("Bayonet") < board.indexOf("Vanguard"), "this week's points first");
	assert.match(board, /Captain shin1/);
	assert.match(board, /invite only/);
	const weekly = squads.weeklyPost(clean).embeds[0].data;
	assert.match(weekly.title, /VANGUARD TOPS THE WEEK/);
	assert.match(weekly.footer.text, /two talent hands/);
});

test("squads: every squadron has a Discord role and a colour, ranks give Captain / Vice roles", () => {
	for (const name of config.Squadrons.Order) {
		assert.ok(config.AutoRoles.Squadrons[name], name);
		assert.ok(config.Squadrons.Info[name], name);
	}
	const roles = rolesFor({ alive: true, squadron: "Halberd", data: { class: "Medic", squadRank: "Vice-Captain", rank: "Vice-Captain" } });
	assert.ok(roles.has(config.AutoRoles.Squadrons.Halberd));
	assert.ok(roles.has(config.AutoRoles.SquadRanks["Vice-Captain"]));
	const sergeant = rolesFor({ alive: true, squadron: "Halberd", data: { squadRank: "Sergeant", rank: "Sergeant" } });
	assert.ok(!sergeant.has(config.AutoRoles.SquadRanks.Captain));
});
