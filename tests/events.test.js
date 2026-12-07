const test = require("node:test");
const assert = require("node:assert/strict");

const database = require("../src/core/database");
const { Events } = require("../src/services/events");
const { parseWhen } = require("../src/core/when");

// 7 Dec 2026, 14:00 in Berlin (13:00 UTC)
const NOW = Date.UTC(2026, 11, 7, 13, 0);
const at = (text, zone = "Europe/Berlin") => parseWhen(text, zone, NOW);
const iso = (result) => new Date(result.at * 1000).toISOString();

test("event times are read in the chosen time zone", () => {
	assert.equal(iso(at("2026-12-08 20:00")), "2026-12-08T19:00:00.000Z");
	assert.equal(iso(at("08.12.2026 20:00")), "2026-12-08T19:00:00.000Z");
	assert.equal(iso(at("tomorrow 8pm")), "2026-12-08T19:00:00.000Z");
	assert.equal(iso(at("2026-12-08 20:00", "America/New_York")), "2026-12-09T01:00:00.000Z");
	// summer time
	assert.equal(iso(at("2027-07-01 20:00")), "2027-07-01T18:00:00.000Z");
});

test("a bare time is the next time it comes round", () => {
	assert.equal(iso(at("20:00")), "2026-12-07T19:00:00.000Z");
	assert.equal(iso(at("9:30am")), "2026-12-08T08:30:00.000Z");
});

test("relative times and timestamps", () => {
	assert.equal(iso(at("in 2h30m")), "2026-12-07T15:30:00.000Z");
	assert.equal(iso(at("in 3 days")), "2026-12-10T13:00:00.000Z");
	assert.equal(at("<t:1796756400:F>").at, 1796756400);
});

test("nonsense and the past are refused", () => {
	assert.equal(at("2026-12-01 10:00").ok, false);
	assert.equal(at("whenever").ok, false);
	assert.equal(at("8").ok, false);
	assert.equal(at("20:00", "Mars/Olympus").ok, false);
	assert.equal(at("in 2 fortnights").ok, false);
});

test("answers: one per person, pressing again takes it back", () => {
	const events = new Events(database.open(":memory:"));
	const event = events.create({ guildId: "g", channelId: "c", title: "Op", startsAt: 100, hostId: "h" });
	assert.equal(events.rsvp(event.id, "a", "going"), "going");
	assert.equal(events.rsvp(event.id, "b", "maybe"), "maybe");
	assert.equal(events.rsvp(event.id, "b", "going"), "going");
	assert.deepEqual(events.rsvps(event.id), { going: ["a", "b"], maybe: [], no: [] });
	assert.equal(events.rsvp(event.id, "a", "going"), null);
	assert.deepEqual(events.rsvps(event.id).going, ["b"]);
	assert.equal(events.rsvp(event.id, "a", "sideways"), null);
});

test("cancelled and closed operations leave the open list", () => {
	const events = new Events(database.open(":memory:"));
	const one = events.create({ guildId: "g", channelId: "c", title: "One", startsAt: 200, hostId: "h" });
	const two = events.create({ guildId: "g", channelId: "c", title: "Two", startsAt: 100, hostId: "h" });
	assert.deepEqual(events.open().map((e) => e.title), ["Two", "One"]);
	events.cancel(one.id);
	events.close(two.id);
	assert.equal(events.open().length, 0);
});
