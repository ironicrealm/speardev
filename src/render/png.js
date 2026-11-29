const zlib = require("node:zlib");

// A tiny drawing surface that saves as PNG (no image libraries needed).

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(buffers) {
	let c = 0xffffffff;
	for (const buf of buffers) {
		for (let i = 0; i < buf.length; i++) {
			c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
		}
	}
	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const name = Buffer.from(type, "ascii");
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32([name, data]));
	return Buffer.concat([length, name, data, crc]);
}

class Canvas {
	constructor(width, height, fill = [0, 0, 0]) {
		this.width = width;
		this.height = height;
		this.pixels = Buffer.alloc(width * height * 3);
		for (let i = 0; i < width * height; i++) {
			this.pixels[i * 3] = fill[0];
			this.pixels[i * 3 + 1] = fill[1];
			this.pixels[i * 3 + 2] = fill[2];
		}
	}

	// colour with alpha (0 to 1) over what's there
	blend(x, y, color, alpha = 1) {
		x = Math.round(x);
		y = Math.round(y);
		if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
			return;
		}
		const i = (y * this.width + x) * 3;
		for (let c = 0; c < 3; c++) {
			this.pixels[i + c] = Math.round(this.pixels[i + c] * (1 - alpha) + color[c] * alpha);
		}
	}

	rect(x, y, w, h, color, alpha = 1) {
		const x0 = Math.max(0, Math.floor(x));
		const y0 = Math.max(0, Math.floor(y));
		const x1 = Math.min(this.width, Math.ceil(x + w));
		const y1 = Math.min(this.height, Math.ceil(y + h));
		for (let py = y0; py < y1; py++) {
			for (let px = x0; px < x1; px++) {
				this.blend(px, py, color, alpha);
			}
		}
	}

	outline(x, y, w, h, color, thickness = 1, alpha = 1) {
		this.rect(x, y, w, thickness, color, alpha);
		this.rect(x, y + h - thickness, w, thickness, color, alpha);
		this.rect(x, y + thickness, thickness, h - thickness * 2, color, alpha);
		this.rect(x + w - thickness, y + thickness, thickness, h - thickness * 2, color, alpha);
	}

	line(x0, y0, x1, y1, color, thickness = 1, alpha = 1) {
		const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
		const r = thickness / 2;
		for (let s = 0; s <= steps; s++) {
			const x = x0 + ((x1 - x0) * s) / steps;
			const y = y0 + ((y1 - y0) * s) / steps;
			this.rect(x - r, y - r, thickness, thickness, color, alpha);
		}
	}

	toPng() {
		const header = Buffer.alloc(13);
		header.writeUInt32BE(this.width, 0);
		header.writeUInt32BE(this.height, 4);
		header[8] = 8; // bit depth
		header[9] = 2; // RGB
		const raw = Buffer.alloc((this.width * 3 + 1) * this.height);
		for (let y = 0; y < this.height; y++) {
			raw[y * (this.width * 3 + 1)] = 0;
			this.pixels.copy(raw, y * (this.width * 3 + 1) + 1, y * this.width * 3, (y + 1) * this.width * 3);
		}
		return Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", header),
			chunk("IDAT", zlib.deflateSync(raw)),
			chunk("IEND", Buffer.alloc(0)),
		]);
	}
}

module.exports = { Canvas, crc32 };
