const test = require("node:test");
const assert = require("node:assert/strict");
const quota = require("../src/discord/quota");

const now = Math.floor(Date.now() / 1000);
const body = {
	small: { Needs: { Oak: 300, Legion: 250 }, Have: { Oak: 120, Legion: 300 }, Ends: now + 3600 },
	big: { Needs: { Stone: 500 }, Have: {}, Ends: now + 86400 },
	lockUntil: now + 7200,
	names: { Oak: "Oak", Legion: "Legion destroyed", Stone: "Stone" },
};

test("quota: the board shows both requisitions, progress and the refill lock", () => {
	const embed = quota.boardPayload(body).embeds[0];
	const fields = (embed.data.fields ?? embed.fields).map((f) => `${f.name}\n${f.value}`).join("\n");
	assert.match(fields, /REQUISITION \/ ends/);
	assert.match(fields, /Legion destroyed\*\* 250 \/ 250/, "over-delivery is capped");
	assert.match(fields, /Oak\*\* 120 \/ 300/);
	assert.match(fields, /WEEKLY REQUISITION/);
	assert.match(fields, /won't refill Juggernauts/);
});

test("quota: junk from the game is ignored", () => {
	assert.equal(quota.tidyQuota(null), null);
	assert.equal(quota.tidyQuota({ Needs: { "bad id!": 5 } }), null);
	const clean = quota.tidyQuota({ Needs: { Oak: "12" }, Have: { Oak: -4 } });
	assert.deepEqual(clean.have, { Oak: 0 });
});

test("quota: the ended post says met or missed", () => {
	const met = quota.endedPayload({ kind: "Big", met: true, needs: { Oak: 10 }, have: { Oak: 10 }, names: { Oak: "Oak" } }).embeds[0].data;
	assert.match(met.title, /WEEKLY REQUISITION MET/);
	const missed = quota.endedPayload({ kind: "Small", met: false, needs: { Oak: 10 }, have: { Oak: 3 } }).embeds[0].data;
	assert.match(missed.title, /REQUISITION MISSED/);
	assert.match(missed.description, /two days/);
});

test("memorial: a lost pilot's remains show on the card", () => {
	const ticketUi = require("../src/discord/ticketUi");
	const base = { roblox_name: "Shin", roblox_id: 1, at: 1700000000, map: "Eastern Front", cause: "AMEISE / BLADE" };
	const fieldsOf = (kia) => {
		const embed = ticketUi.memorial({ kia, operation: null, events: 2 }).embeds[0];
		return (embed.data.fields ?? embed.fields).map((f) => `${f.name}: ${f.value}`).join("\n");
	};
	assert.doesNotMatch(fieldsOf(base), /REMAINS/);
	assert.match(fieldsOf({ ...base, remains: "Wreck" }), /REMAINS: Wreck in the field/);
	assert.match(fieldsOf({ ...base, remains: "Recovered", remains_by: "raiden" }), /Tags recovered by raiden/);
	assert.match(fieldsOf({ ...base, remains: "MIA" }), /Missing in action/);
});
