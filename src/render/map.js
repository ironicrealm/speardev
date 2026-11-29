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

function render({ scan, roads = [], sectors = [] }, maxWidth = 1100) {
	const { cols, rows } = scan;
	const scale = Math.max(2, Math.min(8, Math.floor(maxWidth / cols)));
	const width = cols * scale;
	const height = rows * scale;
	const canvas = new Canvas(width, height, BACKGROUND);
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
			canvas.rect(c * scale, r * scale, scale, scale, color);
		}
	}

	// a faint grid, like the HUD
	const step = Math.max(40, Math.round(scale * 20));
	for (let x = step; x < width; x += step) {
		canvas.rect(x, 0, 1, height, GRID, 0.08);
	}
	for (let y = step; y < height; y += step) {
		canvas.rect(0, y, width, 1, GRID, 0.08);
	}

	const toPixel = (wx, wz) => [((wx - scan.x) / scan.cell) * scale, ((wz - scan.z) / scan.cell) * scale];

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
		const label = String(sector.Name ?? "").toUpperCase();
		const textScale = 2;
		const lw = font.measure(label, textScale);
		canvas.rect(x0 + 2, y0 + 2, lw + 8, font.HEIGHT * textScale + 6, LABEL_BACK, 0.75);
		font.draw(canvas, label, x0 + 6, y0 + 5, color, textScale);
	}

	canvas.outline(0, 0, width, height, GRID, 1, 0.4);
	return canvas.toPng();
}

module.exports = { render, STATE_COLORS };
