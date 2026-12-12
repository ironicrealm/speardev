const test = require("node:test");
const assert = require("node:assert/strict");
const database = require("../src/core/database");
const config = require("../src/config");
const { LoreApps } = require("../src/services/loreApps");
const ui = require("../src/discord/loreUi");

function answers(page, text = "yes") {
	return Object.fromEntries(config.LoreQuestions[page - 1].map((q) => [q.Id, text]));
}

test("lore apps: three pages of five, labels short enough for Discord", () => {
	assert.equal(config.LoreQuestions.length, 3);
	for (const page of config.LoreQuestions) {
		assert.equal(page.length, 5);
		for (const question of page) {
			assert.ok(question.Label.length <= 45, `${question.Label} is ${question.Label.length} long`);
		}
	}
	const ids = config.LoreQuestions.flat().map((q) => q.Id);
	assert.equal(new Set(ids).size, ids.length, "question ids are unique");
});

test("lore apps: draft, pages, pending, interview, approved", () => {
	const db = database.open(":memory:");
	const apps = new LoreApps(db, { cooldownDays: 14, pages: 3 });
	let app = apps.start({ discordId: "a", robloxId: 1, robloxName: "Shin", answers: answers(1) });
	assert.equal(app.status, "draft");
	assert.equal(apps.addPage(app.id, "b", 2, answers(2)), null, "someone else's draft");
	assert.equal(apps.addPage(app.id, "a", 3, answers(3)), null, "pages in order");
	app = apps.addPage(app.id, "a", 2, answers(2));
	assert.equal(app.status, "draft");
	app = apps.addPage(app.id, "a", 3, answers(3));
	assert.equal(app.status, "pending");
	assert.equal(Object.keys(app.answers).length, 15);
	assert.match(apps.blocked("a"), /still going/);
	assert.equal(apps.decide(app.id, "approved", "head"), null, "accepting needs the interview first");
	app = apps.toInterview(app.id, "head");
	assert.equal(app.status, "interview");
	assert.equal(apps.toInterview(app.id, "head"), null);
	assert.deepEqual(apps.candidates().map((c) => c.id), [app.id]);
	app = apps.called(app.id, "vice");
	assert.ok(app.called_at);
	app = apps.decide(app.id, "approved", "vice");
	assert.equal(app.status, "approved");
	assert.equal(app.interviewer_id, "vice");
	assert.equal(apps.candidates().length, 0);
	assert.equal(apps.decide(app.id, "denied", "head"), null, "decided once");
});

test("lore apps: denied waits out the cooldown", () => {
	const db = database.open(":memory:");
	const apps = new LoreApps(db, { cooldownDays: 14, pages: 3 });
	let app = apps.start({ discordId: "a", answers: answers(1) });
	apps.addPage(app.id, "a", 2, answers(2));
	app = apps.addPage(app.id, "a", 3, answers(3));
	app = apps.decide(app.id, "denied", "head", "not yet");
	assert.equal(app.reason, "not yet");
	assert.match(apps.blocked("a"), /apply again/);
	assert.equal(apps.blocked("someone else"), null);
	apps.setOpen(true);
	assert.equal(apps.isOpen(), true);
});

test("lore apps: the review card fits in one embed, the interview card has the four buttons", () => {
	const long = "x".repeat(1500);
	const app = {
		id: 7, discord_id: "a", roblox_id: 1, roblox_name: "Shin", status: "pending", created_at: 1, submitted_at: 2,
		answers: Object.fromEntries(config.LoreQuestions.flat().map((q) => [q.Id, long])),
	};
	const embed = ui.review(app, { character: "Shin (Spearhead)" }).embeds[0].toJSON();
	assert.ok(embed.fields.length <= 25);
	const size = embed.title.length + embed.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
	assert.ok(size < 6000, `embed is ${size} characters`);
	const card = ui.interview({ ...app, status: "interview", interview_at: 3, reviewer_id: "head" });
	const ids = card.components[0].components.map((b) => b.data.custom_id ?? b.data.customid);
	assert.deepEqual(ids, ["lapp:call:7", "lapp:approve:7", "lapp:deny:7", "lapp:message"]);
	assert.match(ui.Dm.call("https://discord.com/channels/1/2"), /now.*channels\/1\/2/);
});
