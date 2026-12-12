const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const database = require("../src/core/database");
const { Maps } = require("../src/services/maps");
const { Waves } = require("../src/services/waves");
const { Operations } = require("../src/services/operations");
const { Characters } = require("../src/services/characters");
const { postOf } = require("../src/web/news");
const { createFrontline } = require("../src/discord/frontline");
const { createPublic, shortId } = require("../src/web/public");
const { createServer } = require("../src/web/server");

function setup() {
	const db = database.open(":memory:");
	const maps = new Maps(db);
	const waves = new Waves(db);
	const ctx = {
		db,
		maps,
		waves,
		ops: new Operations(db),
		characters: new Characters(db),
		news: { list: () => [{ id: "1", text: "Devlog 4" }] },
		operations: { active: () => null },
		client: { channels: { fetch: async () => ({ send: async () => ({ id: "1" }), messages: { fetch: async () => ({ edit: async () => {} }) } }) } },
		staffApps: { isOpen: () => true },
		loreApps: { isOpen: () => false },
	};
	ctx.frontline = createFrontline(ctx);
	return { ctx, api: createPublic(ctx) };
}

test("the live map counts players from their dots and hides job ids", async () => {
	const { ctx, api } = setup();
	await ctx.frontline.checkIn(
		{ jobId: "job-abc", placeId: 7, map: "Eastern Front", players: 5, maxPlayers: 50 },
		{ weather: "Snow", hour: 14, positions: [{ name: "Shin", x: 10.4, z: -3, squadron: "Vanguard" }, { name: "Raiden", x: 1, z: 2, squadron: "Nope" }] }
	);
	const live = api.live();
	assert.equal(live.players, 2, "five in the server, only two are players");
	assert.equal(live.servers[0].id, shortId("job-abc"));
	assert.ok(!JSON.stringify(live).includes("job-abc"));
	assert.deepEqual(live.servers[0].positions[0], { name: "Shin", x: 10, z: -3, squadron: "Vanguard" });
	assert.equal(live.servers[0].positions[1].squadron, undefined, "unknown squadrons dropped");

	assert.equal(ctx.frontline.move({ jobId: "job-abc" }, [{ name: "Shin", x: 50, z: 50 }]), true);
	assert.equal(api.live().servers[0].positions[0].x, 50);
	assert.equal(ctx.frontline.move({ jobId: "nobody" }, []), false, "unknown servers wait for a check-in");
});

test("status shows recruitment and squadrons without leaders", () => {
	const { ctx, api } = setup();
	ctx.db.prepare("INSERT INTO settings (key, value) VALUES ('squads_summary', ?)").run(
		JSON.stringify({ squads: [{ name: "Sabre", members: 20, max: 20, points: 9, captain: { name: "A", username: "secret" } }, { name: "Spearhead", members: 2, max: 20, elite: true, points: 0 }] })
	);
	ctx.waves.open?.("Wave 3");
	const status = api.status();
	assert.equal(status.squadrons[0].state, "full");
	assert.equal(status.squadrons[1].state, "invite");
	assert.ok(!JSON.stringify(status).includes("secret"));
	assert.equal(status.staffApps, true);
	assert.equal(status.loreApps, false);
});

test("the web server serves the site, the api and nothing outside the site folder", async () => {
	const { ctx, api } = setup();
	const site = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
	fs.writeFileSync(path.join(site, "index.html"), "<h1>hi</h1>");
	fs.writeFileSync(path.join(os.tmpdir(), "outside.txt"), "nope");
	ctx.maps.saveScan(7, "Eastern Front", { cols: 2, rows: 2, x: 0, z: 0, cell: 4, grid: "AAAAAAAAAAA=" }, [], [{ Name: "North", State: "Legion", X1: 0, Z1: 0, X2: 4, Z2: 4 }]);

	const server = createServer({ secret: "s3cret", handlers: {}, api, siteDir: site, log: { error() {} } });
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const base = `http://127.0.0.1:${server.address().port}`;
	try {
		const home = await fetch(base + "/");
		assert.equal(home.status, 200);
		assert.match(home.headers.get("content-type"), /text\/html/);
		assert.equal(await home.text(), "<h1>hi</h1>");

		fs.writeFileSync(path.join(site, "guide.html"), "<h1>guide</h1>");
		assert.equal(await (await fetch(base + "/guide")).text(), "<h1>guide</h1>");
		const moved = await fetch(base + "/guide.html?x=1", { redirect: "manual" });
		assert.equal(moved.status, 301);
		assert.equal(moved.headers.get("location"), "/guide?x=1");
		assert.equal((await fetch(base + "/index.html", { redirect: "manual" })).headers.get("location"), "/");
		assert.equal((await fetch(base + "/nothing")).status, 404);
		assert.equal((await fetch(base + "/..%2Foutside.txt")).status, 404);
		assert.equal((await fetch(base + "/missing.png")).status, 404);

		const live = await (await fetch(base + "/api/live")).json();
		assert.equal(live.players, 0);
		const map = await fetch(base + "/api/map/7");
		assert.equal(map.status, 200);
		assert.equal((await map.json()).sectors[0].state, "Legion");
		assert.equal((await fetch(base + "/api/map/8")).status, 404);
		assert.equal((await fetch(base + "/api/nothing")).status, 404);

		// the game door is unchanged
		assert.equal((await fetch(base + "/game/server", { method: "POST", body: "{}" })).status, 401);
	} finally {
		server.close();
	}
});

test("the memorial shows character names, never restored deaths or ids", () => {
	const { ctx, api } = setup();
	const op = ctx.ops.start({ jobId: "j", placeId: 7, map: "Eastern Front", header: "Hold the ridge", message: "m", handler: "x", players: 9 }).operation;
	ctx.ops.addKia({ operationId: op.id, robloxId: 11, robloxName: "user11", character: "Shin Nouzen", squadron: "Vanguard", cause: "Juggernaut lost", map: "Eastern Front" });
	ctx.ops.addKia({ operationId: op.id, robloxId: 12, robloxName: "user12", cause: "on foot" });
	ctx.ops.restore(12);
	const wall = api.memorial();
	assert.equal(wall.total, 1);
	assert.equal(wall.fallen[0].name, "Shin Nouzen");
	assert.equal(wall.fallen[0].squadron, "Vanguard");
	assert.ok(!JSON.stringify(wall).includes("user11"));
	assert.ok(!JSON.stringify(wall).includes(":11"));

	const report = api.operations().operations[0];
	assert.equal(report.header, "Hold the ridge");
	assert.deepEqual(report.fallen.map((f) => f.name), ["Shin Nouzen"]);
	assert.equal(report.live, true);
});

test("a squadron page has its roster by rank and its fallen", () => {
	const { ctx, api } = setup();
	const save = (id, name, squadRank) => ctx.characters.save({ userId: id, username: "u" + id, name, alive: true, squadron: "Sabre", squadRank, class: "Medic" });
	save(1, "Kurena Kukumila", "Private");
	save(2, "Theoto Rikka", "Captain");
	save(3, "Anju Emma", "Vice-Captain");
	ctx.ops.addKia({ robloxId: 9, robloxName: "u9", character: "Daiya Irma", squadron: "Sabre" });
	const sabre = api.squadron("sabre");
	assert.deepEqual(sabre.roster.map((r) => r.rank), ["Captain", "Vice-Captain", "Private"]);
	assert.equal(sabre.color, "#e05555");
	assert.equal(sabre.lost[0].name, "Daiya Irma");
	assert.equal(sabre.fallen, 1);
	assert.ok(!JSON.stringify(sabre).includes("u1"));
	assert.equal(api.squadron("Nope"), null);
	assert.equal(api.squadrons().squadrons.length, 14);
	assert.equal(api.news().posts[0].text, "Devlog 4");
});

test("news posts keep text, images and embeds from Discord", () => {
	const post = postOf({
		id: "5",
		createdTimestamp: 1000,
		member: { displayName: "Ironic" },
		content: "**Devlog** out now",
		attachments: new Map([["a", { url: "https://cdn/x.png", contentType: "image/png" }], ["b", { url: "https://cdn/y.zip", contentType: "application/zip" }]]),
		embeds: [{ title: "Patch", description: "Fixes" }],
	});
	assert.equal(post.author, "Ironic");
	assert.deepEqual(post.images, ["https://cdn/x.png"]);
	assert.equal(post.embeds[0].title, "Patch");
});
