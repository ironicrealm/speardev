const test = require("node:test");
const assert = require("node:assert/strict");

const database = require("../src/core/database");
const { Characters } = require("../src/services/characters");
const { Letters } = require("../src/services/letters");
const { Requisitions } = require("../src/services/requisitions");
const { Maps } = require("../src/services/maps");
const { Operations } = require("../src/services/operations");
const { Links } = require("../src/services/links");
const { Actions } = require("../src/services/actions");
const { nicknameFor } = require("../src/discord/nicknames");
const { render } = require("../src/render/map");
const { createGameFeed } = require("../src/discord/gameFeed");

function snapshot(userId, name, extra = {}) {
	return { userId, username: `user${userId}`, alive: name != null, name, squadron: "Bayonet", ...extra };
}

test("nicknames: Lore Name [username], username alone without a character, never over 32", () => {
	assert.equal(nicknameFor({ alive: true, name: "Shin Nouzen", username: "thatguyironic" }), "Shin Nouzen [thatguyironic]");
	assert.equal(nicknameFor({ alive: false, name: null, username: "thatguyironic" }), "thatguyironic");
	const long = nicknameFor({ alive: true, name: "Vladilena Milizé Von Something", username: "averylongusername20" });
	assert.ok(long.length <= 32, long);
	assert.ok(long.endsWith("[averylongusername20]"));
});

test("letters wait for the next deployment and come back if the character dies", () => {
	const db = database.open(":memory:");
	const letters = new Letters(db);
	const letter = letters.send({ fromRoblox: 1, fromName: "Theo", toRoblox: 2, toName: "Kurena", body: "hello" });
	// they deployed before it was written: it waits
	assert.equal(letters.ready({ 2: letter.created_at - 5 }).length, 0);
	// next deployment: it goes
	assert.equal(letters.ready({ 2: letter.created_at + 5 }).length, 1);
	assert.equal(letters.waitingFor(2), 1);
	assert.equal(letters.delivered(letter.id).status, "delivered");
	assert.equal(letters.delivered(letter.id), null, "only once");

	letters.send({ fromRoblox: 1, fromName: "Theo", toRoblox: 2, toName: "Kurena", body: "again" });
	assert.equal(letters.returnAll(2, "Kurena").length, 1);
	assert.equal(letters.waitingFor(2), 0);
	assert.equal(letters.sentToday(1), 2);
});

test("requisitions: one open per squadron, delivered where someone from the squad is", () => {
	const db = database.open(":memory:");
	const characters = new Characters(db);
	const reqs = new Requisitions(db);
	characters.save(snapshot(1, "Theo"));
	characters.save(snapshot(2, "Kurena"));
	const req = reqs.file({ discordId: "d1", robloxId: 1, name: "Theo", squadron: "Bayonet", kind: "Medical" });
	assert.equal(reqs.openFor(2, "Bayonet").id, req.id, "the squad already has one");
	assert.equal(reqs.ready([2], (s) => characters.membersOf(s)).length, 0, "not approved yet");
	assert.equal(reqs.decide(req.id, "approved", "staff").status, "approved");
	assert.equal(reqs.decide(req.id, "denied", "staff"), null);
	assert.deepEqual(reqs.ready([99], (s) => characters.membersOf(s)), [], "nobody from the squad here");
	const ready = reqs.ready([2, 99], (s) => characters.membersOf(s));
	assert.deepEqual(ready[0].present, [2]);
	assert.equal(reqs.delivered(req.id).status, "delivered");
	assert.equal(reqs.openFor(1, "Bayonet"), null);
});

test("the map renders to a PNG", () => {
	const cols = 20;
	const rows = 10;
	const grid = Buffer.alloc(cols * rows * 2);
	for (let i = 0; i < cols * rows; i++) {
		grid[i * 2] = i % 255;
		grid[i * 2 + 1] = i % 8;
	}
	const png = render({
		scan: { cols, rows, x: 0, z: 0, cell: 10, low: 0, high: 50, grid: grid.toString("base64") },
		roads: [[[0, 0], [200, 100]]],
		sectors: [{ Name: "GATE", State: "Ours", X1: 10, Z1: 10, X2: 90, Z2: 60 }],
	});
	assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]);
	assert.ok(png.length > 100);
});

function feed() {
	const db = database.open(":memory:");
	const sent = [];
	const nicknames = [];
	const member = (id) => ({ nickname: null, setNickname: async (n) => nicknames.push([id, n]) });
	const guild = { ownerId: "owner", members: { fetch: async (id) => member(id) } };
	const client = {
		guilds: { cache: new Map([["g", guild]]) },
		users: { send: async (id, content) => sent.push([id, content]) },
		channels: { fetch: async () => ({ send: async () => ({ id: "m" }), messages: { fetch: async () => ({ edit: async () => {} }) } }) },
	};
	const roblox = {};
	const ctx = {
		client,
		db,
		operations: new Operations(db),
		links: new Links(db, roblox, { codeMinutes: 30 }),
		actions: new Actions(db),
		characters: new Characters(db),
		letters: new Letters(db),
		requisitions: new Requisitions(db),
		maps: new Maps(db),
		frontline: { checkIn: async () => {}, close: async () => {}, drawMap: async () => true },
	};
	db.prepare("INSERT INTO links (discord_id, roblox_id, roblox_name, linked_at) VALUES ('d1', 1, 'user1', 0), ('d2', 2, 'user2', 0)").run();
	return { ctx, handlers: createGameFeed(ctx), sent, nicknames };
}

test("game feed: characters rename people, letters go out and come back", async () => {
	const { ctx, handlers, sent, nicknames } = feed();
	await handlers.character({ character: snapshot(1, "Theo Kurz") });
	await handlers.character({ character: snapshot(2, "Kurena Kukumila") });
	assert.deepEqual(nicknames.at(-1), ["d2", "Kurena Kukumila [user2]"]);

	const letter = ctx.letters.send({ fromRoblox: 1, fromName: "Theo Kurz", toRoblox: 2, toName: "Kurena Kukumila", body: "stay safe" });
	const server = { jobId: "j", placeId: 5, map: "A" };
	let reply = await handlers.poll({ ...server, userIds: [2], sessions: { 2: letter.created_at + 1 } });
	assert.equal(reply.letters.length, 1);
	assert.equal(reply.letters[0].from, "Theo Kurz");
	await handlers.delivered({ ...server, kind: "letter", id: letter.id });
	assert.match(sent.at(-1)[1], /reached/);

	// a letter to a character who then dies comes back
	ctx.letters.send({ fromRoblox: 1, fromName: "Theo Kurz", toRoblox: 2, toName: "Kurena Kukumila", body: "again" });
	await handlers.character({ character: snapshot(2, null) });
	assert.match(sent.at(-1)[1], /couldn't be delivered/);
	assert.deepEqual(nicknames.at(-1), ["d2", "user2"]);
	reply = await handlers.poll({ ...server, userIds: [2], sessions: { 2: Date.now() / 1000 + 10 } });
	assert.equal(reply.letters.length, 0);
});

test("game feed: an approved requisition is handed to a server with the squad in it", async () => {
	const { ctx, handlers, sent } = feed();
	await handlers.character({ character: snapshot(1, "Theo Kurz") });
	const req = ctx.requisitions.file({ discordId: "d1", robloxId: 1, name: "Theo Kurz", squadron: "Bayonet", kind: "Rations" });
	ctx.requisitions.decide(req.id, "approved", "staff");
	const reply = await handlers.poll({ jobId: "j", placeId: 5, map: "A", userIds: [1] });
	assert.deepEqual(reply.supplies, [{ id: req.id, kind: "Rations", userIds: [1] }]);
	await handlers.delivered({ jobId: "j", placeId: 5, map: "A", kind: "supply", id: req.id });
	assert.equal(ctx.requisitions.get(req.id).status, "delivered");
	assert.match(sent.at(-1)[1], /arrived/);
});

test("game feed: map scans and sectors are checked and stored", async () => {
	const { ctx, handlers } = feed();
	const where = { jobId: "j", placeId: 5, map: "Wilderness" };
	await assert.rejects(handlers.map({ ...where, scan: { cols: 1000, rows: 1000, grid: "" } }));
	await handlers.map({
		...where,
		scan: { cols: 4, rows: 4, x: 0, z: 0, cell: 10, low: 0, high: 1, grid: Buffer.alloc(32).toString("base64") },
		sectors: [{ Name: "GATE", State: "Ours", X1: 0, Z1: 0, X2: 10, Z2: 10 }, { Name: "BAD", State: "Nope", X1: 0, Z1: 0, X2: 1, Z2: 1 }],
	});
	assert.equal(ctx.maps.get(5).sectors.length, 1);
	await handlers.sectors({ ...where, sectors: [] });
	assert.equal(ctx.maps.get(5).sectors.length, 0);
	assert.ok(ctx.maps.get(5).scan, "the scan stays");
});
