// Turns what staff type for an event time into a Unix time (seconds).
// Understands: "2026-12-08 20:00", "08.12.2026 20:00", "tomorrow 20:00", "today 8pm", "20:00" / "8:30pm"
// (the next time it comes round), "in 2h30m" / "in 3 days", a Discord timestamp <t:1765220400:F>, or a raw Unix time.
// Wall-clock times are read in the given time zone (an IANA name like "Europe/Berlin").

function validZone(zone) {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

// how far ahead of UTC the zone is at this moment (ms)
function zoneOffset(ms, zone) {
	const parts = {};
	for (const part of new Intl.DateTimeFormat("en-US", {
		timeZone: zone,
		hourCycle: "h23",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	}).formatToParts(new Date(ms))) {
		parts[part.type] = Number(part.value);
	}
	const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second);
	return asUtc - Math.floor(ms / 1000) * 1000;
}

// a wall-clock time in a zone, as a real moment (ms)
function fromZone(year, month, day, hour, minute, zone) {
	const guess = Date.UTC(year, month - 1, day, hour, minute);
	let result = guess - zoneOffset(guess, zone);
	// once more in case the guess was on the other side of a clock change
	result = guess - zoneOffset(result, zone);
	return result;
}

// today's date in the zone
function todayIn(ms, zone) {
	const shifted = new Date(ms + zoneOffset(ms, zone));
	return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

// "20:00", "8pm", "8:30 pm" -> hour, minute
function clock(text) {
	const match = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
	if (!match) {
		return null;
	}
	let hour = Number(match[1]);
	const minute = Number(match[2] ?? 0);
	const meridiem = match[3]?.toLowerCase();
	if (!match[2] && !meridiem) {
		return null; // a bare number is too ambiguous
	}
	if (meridiem) {
		if (hour < 1 || hour > 12) {
			return null;
		}
		hour = (hour % 12) + (meridiem === "pm" ? 12 : 0);
	}
	if (hour > 23 || minute > 59) {
		return null;
	}
	return { hour, minute };
}

function addDays(date, days) {
	const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
	return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function parseWhen(input, zone, nowMs = Date.now()) {
	const text = String(input ?? "").trim().toLowerCase().replace(/\s+/g, " ");
	if (!text) {
		return { ok: false, reason: "Give it a time." };
	}
	if (!validZone(zone)) {
		return { ok: false, reason: `"${zone}" isn't a time zone I know. Try something like Europe/Berlin.` };
	}
	const done = (ms) => {
		const at = Math.floor(ms / 1000);
		if (ms < nowMs - 60000) {
			return { ok: false, reason: "That time has already passed." };
		}
		if (ms > nowMs + 366 * 86400000) {
			return { ok: false, reason: "That's more than a year away." };
		}
		return { ok: true, at };
	};

	// Discord timestamp or raw Unix time
	const stamp = text.match(/^<t:(\d+)(?::\w)?>$/) ?? text.match(/^(\d{9,11})$/);
	if (stamp) {
		return done(Number(stamp[1]) * 1000);
	}

	// in 2h30m / in 3 days / in 45 minutes
	if (text.startsWith("in ")) {
		const units = { d: 86400, day: 86400, days: 86400, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, m: 60, min: 60, mins: 60, minute: 60, minutes: 60 };
		let seconds = 0;
		let matched = false;
		const rest = text.slice(3).replace(/\band\b/g, " ");
		const leftover = rest.replace(/(\d+(?:\.\d+)?)\s*([a-z]+)/g, (_, amount, unit) => {
			if (units[unit] === undefined) {
				return "!";
			}
			seconds += Number(amount) * units[unit];
			matched = true;
			return "";
		});
		if (!matched || leftover.replace(/[\s,]/g, "") !== "") {
			return { ok: false, reason: 'Couldn\'t read that. Try "in 2h30m" or "in 3 days".' };
		}
		return done(nowMs + seconds * 1000);
	}

	// a date and a time
	let date = null;
	let timeText = text;
	let match;
	if ((match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ t](.+)$/))) {
		date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
		timeText = match[4];
	} else if ((match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}) (.+)$/))) {
		date = { year: Number(match[3]), month: Number(match[2]), day: Number(match[1]) };
		timeText = match[4];
	} else if ((match = text.match(/^(today|tonight|tomorrow) (?:at )?(.+)$/))) {
		date = addDays(todayIn(nowMs, zone), match[1] === "tomorrow" ? 1 : 0);
		timeText = match[2];
	}
	const time = clock(timeText.replace(/^at /, ""));
	if (!time) {
		return { ok: false, reason: 'Couldn\'t read that time. Try "2026-12-08 20:00", "tomorrow 8pm", "20:00" or "in 2h".' };
	}
	if (date) {
		if (date.month < 1 || date.month > 12 || date.day < 1 || date.day > 31) {
			return { ok: false, reason: "That date doesn't exist." };
		}
		return done(fromZone(date.year, date.month, date.day, time.hour, time.minute, zone));
	}
	// just a time: the next time it comes round
	const today = todayIn(nowMs, zone);
	let ms = fromZone(today.year, today.month, today.day, time.hour, time.minute, zone);
	if (ms < nowMs) {
		const next = addDays(today, 1);
		ms = fromZone(next.year, next.month, next.day, time.hour, time.minute, zone);
	}
	return done(ms);
}

// the next time it is this weekday (0 Sunday) and wall-clock time in the zone, after nowMs (ms)
function nextWeekly(day, hour, minute, zone, nowMs = Date.now()) {
	const today = todayIn(nowMs, zone);
	for (let i = 0; i <= 7; i++) {
		const date = addDays(today, i);
		if (new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay() !== day) {
			continue;
		}
		const at = fromZone(date.year, date.month, date.day, hour, minute, zone);
		if (at > nowMs) {
			return at;
		}
	}
	return nowMs + 7 * 86400000;
}

module.exports = { parseWhen, validZone, nextWeekly };
