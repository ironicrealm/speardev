const { Canvas } = require("./png");
const font = require("./font");

// The live servers board, drawn like the game's HUD: dark glass, a faint grid, cyan lines,
// mono capitals and a segmented bar for how full each server is.

const WIDTH = 920;
const ROW = 124;
const TOP = 64;
const PAD = 28;

const BACK = [11, 16, 22];
const PANEL = [16, 24, 32];
const CYAN = [140, 216, 255];
const GREEN = [140, 246, 186];
const TEXT = [226, 242, 248];
const DIM = [110, 130, 146];
const AMBER = [230, 190, 90];

function upper(text, max) {
	const clean = String(text ?? "").toUpperCase().replace(/[^A-Z0-9 \-/.'&:#]/g, "");
	return clean.length > max ? `${clean.slice(0, max - 1)}.` : clean;
}

function hourText(hour) {
	if (typeof hour !== "number") {
		return null;
	}
	// to the quarter hour, so the board doesn't change every check-in
	const minutes = Math.floor((hour * 60) / 15) * 15;
	return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

// what the board shows for a server (also used to tell if it needs redrawing)
function rowOf(server, operation) {
	return {
		map: upper(server.map, 34),
		players: server.players ?? 0,
		max: server.maxPlayers ?? 0,
		sky: [server.weather ? upper(server.weather, 14) : null, hourText(server.hour)].filter(Boolean).join(" / "),
		operation: operation?.header ? upper(operation.header, 30) : null,
	};
}

function corner(canvas, x, y, w, h, color) {
	const len = 12;
	canvas.rect(x, y, len, 2, color);
	canvas.rect(x, y, 2, len, color);
	canvas.rect(x + w - len, y + h - 2, len, 2, color);
	canvas.rect(x + w - 2, y + h - len, 2, len, color);
}

function render(rows) {
	const count = Math.max(rows.length, 1);
	const height = TOP + count * ROW + PAD;
	const canvas = new Canvas(WIDTH, height, BACK);

	// the HUD's faint grid
	for (let x = 0; x < WIDTH; x += 24) {
		canvas.rect(x, 0, 1, height, CYAN, 0.05);
	}
	for (let y = 0; y < height; y += 24) {
		canvas.rect(0, y, WIDTH, 1, CYAN, 0.05);
	}

	// header
	font.draw(canvas, "SPEARHEAD / LIVE SERVERS", PAD, 24, CYAN, 2);
	const total = rows.reduce((n, r) => n + r.players, 0);
	const summary = rows.length ? `${rows.length} ONLINE / ${total} DEPLOYED` : "STANDING BY";
	font.draw(canvas, summary, WIDTH - PAD - font.measure(summary, 2), 24, DIM, 2);
	canvas.rect(PAD, 50, WIDTH - PAD * 2, 1, CYAN, 0.5);
	for (let x = WIDTH - PAD - 60; x < WIDTH - PAD; x += 6) {
		canvas.rect(x, 54, 3, 1, CYAN, 0.6);
	}

	if (rows.length === 0) {
		const y = TOP + 14;
		canvas.rect(PAD, y, WIDTH - PAD * 2, ROW - 24, PANEL, 0.9);
		corner(canvas, PAD, y, WIDTH - PAD * 2, ROW - 24, DIM);
		font.draw(canvas, "NO SERVERS RUNNING", PAD + 24, y + 30, DIM, 3);
		return canvas.toPng();
	}

	rows.forEach((row, i) => {
		const x = PAD;
		const y = TOP + i * ROW + 8;
		const w = WIDTH - PAD * 2;
		const h = ROW - 16;
		canvas.rect(x, y, w, h, PANEL, 0.92);
		canvas.outline(x, y, w, h, CYAN, 1, 0.18);
		corner(canvas, x, y, w, h, CYAN);
		// accent down the left
		canvas.rect(x, y, 3, h, row.operation ? AMBER : CYAN);

		font.draw(canvas, row.map, x + 20, y + 14, TEXT, 3);

		// how full it is: one segment per tenth
		const fill = row.max > 0 ? row.players / row.max : 0;
		const segments = 10;
		for (let s = 0; s < segments; s++) {
			const on = s < Math.round(fill * segments) || (s === 0 && row.players > 0);
			canvas.rect(x + 20 + s * 22, y + 54, 18, 8, on ? GREEN : DIM, on ? 1 : 0.35);
		}
		const deployed = row.max ? `${row.players} / ${row.max} DEPLOYED` : `${row.players} DEPLOYED`;
		font.draw(canvas, deployed, x + 20 + segments * 22 + 14, y + 51, TEXT, 2);
		if (row.sky) {
			font.draw(canvas, row.sky, x + 20, y + 76, DIM, 2);
		}

		if (row.operation) {
			const label = `OPERATION / ${row.operation}`;
			const lw = font.measure(label, 2) + 24;
			const bx = x + w - lw - 18;
			canvas.rect(bx, y + 70, lw, 26, AMBER, 0.15);
			canvas.outline(bx, y + 70, lw, 26, AMBER, 1, 0.8);
			font.draw(canvas, label, bx + 12, y + 76, AMBER, 2);
		}
	});
	return canvas.toPng();
}

module.exports = { render, rowOf };
