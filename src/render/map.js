const { Canvas } = require("./png");
const font = require("./font");

// Draws a map scan from the game as a clean top-down sector map.
// Scan: { cols, rows, x, z, cell, low, high, grid } where grid is base64, two bytes a cell
// (height 0-255, kind). Kinds: 0 grass, 1 water, 2 road, 3 sand/dirt, 4 rock, 5 snow, 6 trees, 7 buildings.

const KIND_COLORS = [
	[44, 66, 58], // grass
	[20, 38, 58], // water
	[112, 120, 126], // road
	[78, 72, 56], // sand / dirt
	[72, 78, 84], // rock
	[168, 178, 186], // snow
	[28, 48, 40], // trees
	[108, 138, 158], // buildings
];

const STATE_COLORS = {
	Ours: [140, 216, 255],
	Contested: [230, 190, 90],
	Legion: [222, 64, 64],
	Unknown: [110, 122, 140],
};

const BACKGROUND = [12, 18, 24];
const GRID = [140, 216, 255];
const LABEL_BACK = [10, 14, 18];
const MARKER = [140, 246, 186];

function decode(scan) {
	const bytes = Buffer.from(scan.grid || "", "base64");
	const count = scan.cols * scan.rows;
	const heights = new Float32Array(count);
	const kinds = new Uint8Array(count);
	for (let i = 0; i < count; i++) {
		heights[i] = (bytes[i * 2] ?? 0) / 255;
		kinds[i] = Math.min(bytes[i * 2 + 1] ?? 0, KIND_COLORS.length - 1);
	}
	return { heights, kinds };
}

const CYAN = [140, 216, 255];
const DIM = [110, 130, 146];
const STATE_LABELS = { Ours: "HELD", Contested: "CONTESTED", Legion: "LEGION", Unknown: "UNKNOWN" };
const PAD = 28;
const TOP = 64;

function upper(text, max) {
	const clean = String(text ?? "").toUpperCase().replace(/[^A-Z0-9 \-/.'&:#\[\](),!]/g, "");
	return clean.length > max ? `${clean.slice(0, max - 1)}.` : clean;
}

function corner(canvas, x, y, w, h, color) {
	const len = 14;
	canvas.rect(x, y, len, 2, color);
	canvas.rect(x, y, 2, len, color);
	canvas.rect(x + w - len, y + h - 2, len, 2, color);
	canvas.rect(x + w - 2, y + h - len, 2, len, color);
}

// The whole board: a header with the map's name, the map, and a key of the sectors underneath
function render({ scan, roads = [], sectors = [], name = "", updatedAt = null, markers = [] }, maxWidth = 1100) {
	const { cols, rows } = scan;
	const scale = Math.max(2, Math.min(8, Math.floor(maxWidth / cols)));
	const mapW = cols * scale;
	const mapH = rows * scale;
	const states = ["Ours", "Contested", "Legion", "Unknown"].filter((state) => sectors.some((s) => s.State === state));
	const keyH = states.length ? states.length * 26 + 28 : 0;
	const width = Math.max(mapW + PAD * 2, 640);
	const height = TOP + mapH + keyH + PAD;
	const canvas = new Canvas(width, height, BACKGROUND);
	const ox = Math.floor((width - mapW) / 2);
	const oy = TOP;

	// the HUD's faint grid behind everything
	for (let x = 0; x < width; x += 24) {
		canvas.rect(x, 0, 1, height, GRID, 0.05);
	}
	for (let y = 0; y < height; y += 24) {
		canvas.rect(0, y, width, 1, GRID, 0.05);
	}

	// header
	font.draw(canvas, `FRONT LINE / ${upper(name, 40)}`, PAD, 24, CYAN, 2);
	if (updatedAt) {
		const when = new Date(updatedAt * 1000)
			.toLocaleString("en-GB", { timeZone: "Europe/Berlin", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })
			.replace(",", "");
		const label = upper(when, 20);
		font.draw(canvas, label, width - PAD - font.measure(label, 2), 24, DIM, 2);
	}
	canvas.rect(PAD, 50, width - PAD * 2, 1, CYAN, 0.5);
	for (let x = width - PAD - 60; x < width - PAD; x += 6) {
		canvas.rect(x, 54, 3, 1, CYAN, 0.6);
	}

	const { heights, kinds } = decode(scan);
	const relief = Math.min(4, (scan.high - scan.low) / 60 + 0.5);

	// ground, lit from the top left so hills read
	const h = (c, r) => heights[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))];
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			const kind = kinds[r * cols + c];
			const base = KIND_COLORS[kind];
			const slope = (h(c - 1, r - 1) - h(c + 1, r + 1)) * 6 * relief;
			const lift = kind === 1 ? 0 : (h(c, r) - 0.5) * 0.25;
			const shade = Math.max(0.55, Math.min(1.45, 1 + slope + lift));
			const color = base.map((v) => Math.max(0, Math.min(255, Math.round(v * shade))));
			canvas.rect(ox + c * scale, oy + r * scale, scale, scale, color);
		}
	}

	// a faint grid over the map, like the HUD
	const step = Math.max(40, Math.round(scale * 20));
	for (let x = step; x < mapW; x += step) {
		canvas.rect(ox + x, oy, 1, mapH, GRID, 0.08);
	}
	for (let y = step; y < mapH; y += step) {
		canvas.rect(ox, oy + y, mapW, 1, GRID, 0.08);
	}

	const toPixel = (wx, wz) => [ox + ((wx - scan.x) / scan.cell) * scale, oy + ((wz - scan.z) / scan.cell) * scale];

	for (const road of roads) {
		for (let i = 1; i < road.length; i++) {
			const [x0, y0] = toPixel(road[i - 1][0], road[i - 1][1]);
			const [x1, y1] = toPixel(road[i][0], road[i][1]);
			canvas.line(x0, y0, x1, y1, [196, 200, 204], Math.max(2, scale / 2), 0.85);
		}
	}

	for (const sector of sectors) {
		const color = STATE_COLORS[sector.State] ?? STATE_COLORS.Unknown;
		const [x0, y0] = toPixel(sector.X1, sector.Z1);
		const [x1, y1] = toPixel(sector.X2, sector.Z2);
		const w = x1 - x0;
		const hgt = y1 - y0;
		canvas.rect(x0, y0, w, hgt, color, sector.State === "Unknown" ? 0.35 : 0.2);
		canvas.outline(x0, y0, w, hgt, color, 2, 0.9);
		const label = upper(sector.Name, 24);
		const textScale = 2;
		const lw = font.measure(label, textScale);
		canvas.rect(x0 + 2, y0 + 2, lw + 8, font.HEIGHT * textScale + 6, LABEL_BACK, 0.75);
		font.draw(canvas, label, x0 + 6, y0 + 5, color, textScale);
	}

	// players (for /where): a dot and their name
	for (const marker of markers) {
		const [mx, my] = toPixel(marker.x, marker.z);
		if (mx < ox || my < oy || mx > ox + mapW || my > oy + mapH) {
			continue;
		}
		canvas.rect(mx - 4, my - 4, 8, 8, LABEL_BACK, 0.8);
		canvas.rect(mx - 3, my - 3, 6, 6, MARKER);
		const label = upper(marker.name, 20);
		canvas.rect(mx + 6, my - 6, font.measure(label, 1) + 6, font.HEIGHT + 4, LABEL_BACK, 0.7);
		font.draw(canvas, label, mx + 9, my - 4, MARKER, 1);
	}

	canvas.outline(ox, oy, mapW, mapH, GRID, 1, 0.4);
	corner(canvas, ox - 4, oy - 4, mapW + 8, mapH + 8, CYAN);

	// the key: each state, and the sectors in it
	let ky = oy + mapH + 24;
	for (const state of states) {
		const color = STATE_COLORS[state];
		canvas.rect(PAD, ky, 14, 14, color, 0.35);
		canvas.outline(PAD, ky, 14, 14, color, 2);
		font.draw(canvas, STATE_LABELS[state], PAD + 24, ky + 1, color, 2);
		const names = upper(sectors.filter((s) => s.State === state).map((s) => s.Name).join(", "), 200);
		const room = Math.floor((width - PAD * 2 - 200) / 12);
		font.draw(canvas, names.length > room ? `${names.slice(0, room - 1)}.` : names, PAD + 200, ky + 1, DIM, 2);
		ky += 26;
	}
	return canvas.toPng();
}

module.exports = { render, STATE_COLORS };
