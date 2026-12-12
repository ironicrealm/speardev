const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// The door the game knocks on. Every request must carry the shared secret.
// POST /game/<event> with a JSON body. The web server (Caddy/nginx) adds HTTPS in front of this.
// It also serves the website (site/) and its read-only api (GET /api/...).
// (map scans are the biggest thing the game sends)
const MAX_BODY = 256 * 1024;

function sameSecret(given, expected) {
	if (typeof given !== "string" || !expected) {
		return false;
	}
	const a = crypto.createHash("sha256").update(given).digest();
	const b = crypto.createHash("sha256").update(expected).digest();
	return crypto.timingSafeEqual(a, b);
}

function readBody(request) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		request.on("data", (chunk) => {
			size += chunk.length;
			if (size > MAX_BODY) {
				reject(new Error("too large"));
				request.destroy();
				return;
			}
			chunks.push(chunk);
		});
		request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		request.on("error", reject);
	});
}

const TYPES = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".json": "application/json",
	".png": "image/png",
	".webp": "image/webp",
	".jpg": "image/jpeg",
	".svg": "image/svg+xml",
	".ico": "image/x-icon",
	".ttf": "font/ttf",
	".woff2": "font/woff2",
	".txt": "text/plain; charset=utf-8",
	".mp3": "audio/mpeg",
	".ogg": "audio/ogg",
};

// clean addresses: /index.html -> /, /guide.html -> /guide (the query stays)
function cleanAddress(url) {
	const [route, query] = url.split("?");
	const match = route.match(/^(.*\/)([\w-]+)\.html$/);
	if (!match) {
		return null;
	}
	const clean = match[2] === "index" ? match[1] : match[1] + match[2];
	return clean + (query !== undefined ? `?${query}` : "");
}

function statFile(file) {
	try {
		const stat = fs.statSync(file);
		return stat.isFile() ? stat : null;
	} catch {
		return null;
	}
}

// a file from the site folder (never anything outside it). /guide serves guide.html
function serveFile(siteDir, url, response) {
	let name;
	try {
		name = decodeURIComponent(url.split("?")[0]);
	} catch {
		return false;
	}
	if (name.endsWith("/")) {
		name += "index.html";
	}
	const root = path.resolve(siteDir);
	let file = path.resolve(root, `.${name}`);
	if (!file.startsWith(root + path.sep)) {
		return false;
	}
	let stat = statFile(file);
	if (!stat && !path.extname(file)) {
		file += ".html";
		stat = statFile(file);
	}
	if (!stat) {
		return false;
	}
	const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
	// pages always fresh; art and fonts cached for a day
	const cache = type.startsWith("text/") ? "no-cache" : "public, max-age=86400";
	response.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Cache-Control": cache });
	fs.createReadStream(file).pipe(response);
	return true;
}

function createServer({ secret, handlers, api = null, siteDir = null, log = console }) {
	return http.createServer(async (request, response) => {
		const reply = (status, body, headers = {}) => {
			response.writeHead(status, { "Content-Type": "application/json", ...headers });
			response.end(JSON.stringify(body));
		};

		if (request.method === "GET" && request.url === "/health") {
			reply(200, { ok: true });
			return;
		}

		// the website's live data
		if (request.method === "GET" && api && request.url.startsWith("/api/")) {
			const route = request.url.split("?")[0];
			const fresh = { "Cache-Control": "no-store" };
			try {
				// lists that change all the time; a little caching for the rest
				const lists = { "/api/live": "live", "/api/status": "status" };
				const cached = { "/api/memorial": "memorial", "/api/squadrons": "squadrons", "/api/operations": "operations", "/api/news": "news" };
				if (lists[route]) {
					reply(200, api[lists[route]](), fresh);
					return;
				}
				if (cached[route]) {
					reply(200, api[cached[route]](), { "Cache-Control": "public, max-age=30" });
					return;
				}
				const map = route.match(/^\/api\/map\/(\d+)$/);
				if (map) {
					const found = api.map(Number(map[1]));
					reply(found ? 200 : 404, found ?? { ok: false }, { "Cache-Control": "public, max-age=60" });
					return;
				}
				const squad = route.match(/^\/api\/squadron\/([A-Za-z]{2,20})$/);
				if (squad) {
					const found = api.squadron(squad[1]);
					reply(found ? 200 : 404, found ?? { ok: false }, { "Cache-Control": "public, max-age=30" });
					return;
				}
			} catch (error) {
				log.error(`[Site] ${route} failed:`, error);
				reply(500, { ok: false });
				return;
			}
			reply(404, { ok: false });
			return;
		}

		// the website itself
		if ((request.method === "GET" || request.method === "HEAD") && siteDir && !request.url.startsWith("/game/")) {
			const clean = cleanAddress(request.url);
			if (clean) {
				response.writeHead(301, { Location: clean });
				response.end();
				return;
			}
			if (!serveFile(siteDir, request.url, response)) {
				reply(404, { ok: false });
			}
			return;
		}
		const match = request.method === "POST" && request.url.match(/^\/game\/([a-z-]+)$/);
		if (!match) {
			reply(404, { ok: false });
			return;
		}
		if (!sameSecret(request.headers["x-spear-key"], secret)) {
			reply(401, { ok: false });
			return;
		}
		const handler = handlers[match[1]];
		if (!handler) {
			reply(404, { ok: false, error: "unknown event" });
			return;
		}

		let body;
		try {
			body = JSON.parse((await readBody(request)) || "{}");
		} catch {
			reply(400, { ok: false, error: "bad json" });
			return;
		}
		try {
			const result = await handler(body);
			reply(200, { ok: true, ...(result || {}) });
		} catch (error) {
			log.error(`[Game] ${match[1]} failed:`, error);
			// the game shows this in its output, so problems can be seen from Studio
			reply(500, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
		}
	});
}

module.exports = { createServer, sameSecret };
