const crypto = require("node:crypto");

// What a staff member picked in a slash command, kept for the form that follows it (a few minutes).
const LIFETIME = 15 * 60 * 1000;
const store = new Map();

function put(data) {
	const key = crypto.randomBytes(6).toString("hex");
	store.set(key, { data, at: Date.now() });
	for (const [k, entry] of store) {
		if (Date.now() - entry.at > LIFETIME) {
			store.delete(k);
		}
	}
	return key;
}

// takes it out (one use)
function take(key) {
	const entry = store.get(key);
	store.delete(key);
	return entry && Date.now() - entry.at <= LIFETIME ? entry.data : null;
}

module.exports = { put, take };
