const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const database = require("../src/core/database");
const { Maps } = require("../src/services/maps");
const { Waves } = require("../src/services/waves");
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
