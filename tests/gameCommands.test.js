const test = require("node:test");
const assert = require("node:assert/strict");

const database = require("../src/core/database");
const { GameCommands } = require("../src/services/gameCommands");
const { cleanPositions } = require("../src/services/maps");

test("an 'all' command runs once in every server", () => {
	const commands = new GameCommands(database.open(":memory:"));
	const command = commands.queue({ kind: "narrate", args: { text: "hi" }, discordId: "1", by: "Staff", byId: 5 });
	assert.equal(commands.pendingFor("a").length, 1);
	assert.deepEqual(commands.pendingFor("a")[0].args, { text: "hi" });
	assert.ok(commands.finish(command.id, "a", true, "narrated"));
	assert.equal(commands.finish(command.id, "a", true, "again"), null, "a second report from the same server is ignored");
	assert.equal(commands.pendingFor("a").length, 0);
	assert.equal(commands.pendingFor("b").length, 1, "other servers still get it");
});

test("a targeted command only goes to its server", () => {
	const commands = new GameCommands(database.open(":memory:"));
	const command = commands.queue({ kind: "message", args: { text: "x" }, target: "job1", discordId: "1", by: "Staff" });
	assert.equal(commands.pendingFor("job2").length, 0);
	assert.equal(commands.pendingFor("job1").length, 1);
	commands.finish(command.id, "job1", true, "sent");
	assert.equal(commands.pendingFor("job1").length, 0);
});

test("an 'any' command goes to the first server that asks", () => {
	const commands = new GameCommands(database.open(":memory:"));
	commands.queue({ kind: "deathunban", args: { player: "all" }, target: "any", discordId: "1", by: "Staff" });
	assert.equal(commands.pendingFor("first").length, 1);
	assert.equal(commands.pendingFor("second").length, 0, "already claimed");
	assert.equal(commands.pendingFor("first").length, 1, "the claimer still sees it until it reports back");
});

test("player positions are cleaned", () => {
	assert.deepEqual(cleanPositions([{ name: "Shin", x: 1, z: 2 }, { name: 5 }, null, { name: "Raiden", x: "1", z: 2 }]), [{ name: "Shin", x: 1, z: 2 }]);
	assert.deepEqual(cleanPositions("nope"), []);
});

test("a callsign request: one pending at a time, decided once, and the action carries the name", () => {
	const db = database.open(":memory:");
	const { Callsigns } = require("../src/services/callsigns");
	const { Actions } = require("../src/services/actions");
	const callsigns = new Callsigns(db);
	const actions = new Actions(db);
	const req = callsigns.file({ robloxId: 7, username: "shin", character: "Shinei Nouzen", callsign: "Undertaker", meaning: "m", reason: "r" });
	assert.equal(callsigns.pendingFor(7).id, req.id);
	assert.equal(callsigns.decide(req.id, "approved", "staff").status, "approved");
	assert.equal(callsigns.decide(req.id, "denied", "staff"), null, "already decided");
	assert.equal(callsigns.pendingFor(7), null);
	actions.queue({ robloxId: 7, kind: "callsign", data: { callsign: "Undertaker" } });
	assert.deepEqual(JSON.parse(actions.pendingFor([7])[0].data), { callsign: "Undertaker" });
});
