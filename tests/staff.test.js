const test = require("node:test");
const assert = require("node:assert/strict");

const database = require("../src/core/database");
const { Staff } = require("../src/services/staff");
const { StaffApps } = require("../src/services/staffApps");
const { nextWeekly } = require("../src/core/when");

function setup() {
	const db = database.open(":memory:");
	return { db, staff: new Staff(db, { warningDays: 30, maxWarnings: 2, trialDays: 7 }), apps: new StaffApps(db, { cooldownDays: 14 }) };
}

test("ranks: added as a trial with a review a week out, promotion clears it, removal ends it", () => {
	const { staff } = setup();
	const trial = staff.setRank("d1", 1, "head");
	assert.equal(trial.rank, 1);
	assert.ok(trial.review_at > trial.joined_at + 6 * 86400);
	assert.equal(staff.trialsDue().length, 0);

	const mod = staff.setRank("d1", 2, "head");
	assert.equal(mod.rank, 2);
	assert.equal(mod.review_at, null);
	assert.equal(mod.joined_at, trial.joined_at);

	staff.setLore("d1", true);
	assert.equal(staff.get("d1").lore, 1);
	assert.ok(staff.remove("d1", "head", "bye"));
	assert.equal(staff.active("d1"), null);
	assert.equal(staff.remove("d1", "head", "again"), null);

	// coming back starts fresh (no lore, new join date)
	const back = staff.setRank("d1", 1, "head");
	assert.equal(back.status, "active");
	assert.equal(back.lore, 0);
});

test("trial reviews come due, and extending pushes them a week", () => {
	const { db, staff } = setup();
	staff.setRank("d1", 1, "head");
	db.prepare("UPDATE staff SET review_at = 1 WHERE discord_id = 'd1'").run();
	assert.equal(staff.trialsDue().length, 1);
	staff.setReviewMessage("d1", "m1");
	assert.equal(staff.trialsDue().length, 0);
	staff.extendTrial("d1", 7);
	assert.equal(staff.get("d1").review_message_id, null);
	assert.equal(staff.trialsDue().length, 0);
});

test("warnings: two allowed, the third is over the limit, they run out and can be taken back", () => {
	const { db, staff } = setup();
	staff.setRank("d1", 2, "head");
	staff.warn("d1", "late", "a");
	staff.warn("d1", "rude", "a");
	assert.equal(staff.overLimit("d1"), false);
	staff.warn("d1", "again", "a");
	assert.equal(staff.overLimit("d1"), true);

	const { flag, fresh } = staff.flag("d1");
	assert.equal(fresh, true);
	assert.equal(staff.flag("d1").fresh, false);
	assert.ok(staff.decideFlag(flag.id, "kept", "head"));
	assert.equal(staff.decideFlag(flag.id, "removed", "head"), null);

	const taken = staff.revokeWarning("d1", "head");
	assert.equal(taken.reason, "again");
	assert.equal(staff.activeWarnings("d1").length, 2);

	// a month later they're gone
	db.prepare("UPDATE staff_warnings SET expires_at = 1").run();
	assert.equal(staff.activeWarnings("d1").length, 0);
});

test("time: a second server reporting the same minute isn't counted twice, and a new week starts at zero", () => {
	const { db, staff } = setup();
	staff.setRank("d1", 1, "head");
	staff.addTime("d1", 60);
	staff.addTime("d1", 60); // the same moment from another server
	assert.equal(staff.secondsThisWeek("d1"), 60);

	// a minute later
	db.prepare("UPDATE staff_time SET last_tick = last_tick - 60").run();
	staff.addTime("d1", 60);
	assert.equal(staff.secondsThisWeek("d1"), 120);
	assert.equal(staff.weekBoard()[0].seconds, 120);

	staff.setWeek(staff.week() + 1);
	assert.equal(staff.secondsThisWeek("d1"), 0);
	assert.equal(staff.totalSeconds("d1"), 120);
});

test("events and voids are counted per staff member, a host stays a host", () => {
	const { staff } = setup();
	staff.noteEvent(1, "d1", "host");
	staff.noteEvent(1, "d1", "present");
	staff.noteEvent(1, "d2", "present");
	staff.noteEvent(2, "d1", "present");
	assert.deepEqual(staff.eventCounts("d1"), { hosted: 1, present: 1 });
	assert.deepEqual(staff.eventCounts("d2"), { hosted: 0, present: 1 });
	staff.noteVoid("d1", 5, 100);
	assert.equal(staff.voidCount("d1"), 1);
});

test("applications: two pages, votes toggle, one decision, then a cooldown", () => {
	const { db, apps } = setup();
	assert.equal(apps.isOpen(), false);
	apps.setOpen(true);
	assert.equal(apps.isOpen(), true);

	const draft = apps.startDraft({ discordId: "d1", robloxId: 100, robloxName: "Shin", answers: { why: "to help" } });
	assert.equal(apps.submit(draft.id, "someone else", {}), null);
	const app = apps.submit(draft.id, "d1", { event: "a raid" });
	assert.equal(app.status, "pending");
	assert.deepEqual(app.answers, { why: "to help", event: "a raid" });
	assert.match(apps.blocked("d1"), /still being looked at/);

	assert.deepEqual(apps.toggleVote(app.id, "admin1").votes, ["admin1"]);
	assert.deepEqual(apps.toggleVote(app.id, "admin2").votes, ["admin1", "admin2"]);
	assert.deepEqual(apps.toggleVote(app.id, "admin1").votes, ["admin2"]);

	assert.ok(apps.decide(app.id, "denied", "head", "not yet"));
	assert.equal(apps.decide(app.id, "approved", "vice"), null);
	assert.equal(apps.toggleVote(app.id, "admin3"), null);
	assert.match(apps.blocked("d1"), /apply again/);

	db.prepare("UPDATE staff_apps SET submitted_at = 1").run();
	assert.equal(apps.blocked("d1"), null);
});

test("the weekly report lands on Sunday 20:00 Berlin time", () => {
	const at = new Date(nextWeekly(0, 20, 0, "Europe/Berlin", Date.parse("2026-12-09T12:00:00Z")));
	assert.equal(at.toISOString(), "2026-12-13T19:00:00.000Z");
	// in summer the clocks are an hour ahead
	const summer = new Date(nextWeekly(0, 20, 0, "Europe/Berlin", Date.parse("2026-07-01T12:00:00Z")));
	assert.equal(summer.toISOString(), "2026-07-05T18:00:00.000Z");
});

test("staff points: earned, spent in one go, limits per week, refunds", () => {
	const db = database.open(":memory:");
	const { StaffPoints } = require("../src/services/staffPoints");
	const points = new StaffPoints(db);
	const item = { Id: "talentpoint", Name: "Talent point", Price: 100, Game: true };
	assert.equal(points.balance("d1"), 0);
	assert.equal(points.buy("d1", item), null);

	points.add("d1", 60, "Ticket #1");
	points.add("d1", 50, "Hosted");
	assert.equal(points.balance("d1"), 110);
	const bought = points.buy("d1", item);
	assert.equal(bought.status, "queued");
	assert.equal(points.balance("d1"), 10);
	assert.equal(points.bought("d1", "talentpoint"), 1);
	assert.equal(points.buy("d1", item), null);

	// delivered, then a second settle does nothing
	assert.equal(points.settle(bought.id, "done").status, "done");
	assert.equal(points.settle(bought.id, "done"), null);
	assert.equal(points.refund(bought.id), null);

	// a failed one comes back, and doesn't count toward limits
	points.add("d1", 100, "More");
	const second = points.buy("d1", item);
	assert.equal(points.refund(second.id).status, "refunded");
	assert.equal(points.balance("d1"), 110);
	assert.equal(points.bought("d1", "talentpoint"), 1);

	// taking never goes below zero
	assert.equal(points.take("d1", 500, "oops"), 110);
	assert.equal(points.balance("d1"), 0);
});

test("staff server names: Username [Rank], kept to 32 characters", () => {
	const { staffNicknameFor } = require("../src/discord/staffTeam");
	assert.equal(staffNicknameFor("thatguyironic", 5), "thatguyironic [Head]");
	assert.equal(staffNicknameFor("Raiden", 1), "Raiden [Trial Mod]");
	const long = staffNicknameFor("averyveryverylongrobloxusername", 4);
	assert.ok(long.length <= 32);
	assert.ok(long.endsWith(" [Vice Head]"));
});
