#!/usr/bin/env node
/**
 * SIWU 相册后端
 *
 * 上传原图 → 落盘 + 生成三档 webp；列表 / 按尺寸取图 / 删除。
 * 零框架、零新依赖（复用项目里的 sharp），一个 JSON 索引 + 两个目录。
 *
 * 环境变量：
 *   ADMIN_PASSWORD  必填，登录口令（没有它就拒绝启动，避免裸奔）
 *   PORT            默认 8787
 *   DATA_DIR        默认 ./server/data（index / orig / img 都在里面）
 *   SESSION_SECRET  默认取 ADMIN_PASSWORD，重启后登录态是否保留看它
 *   MAX_UPLOAD_MB   默认 25
 *   DEV_PROXY       本地开发指向 Astro，凑出同源
 *
 * shortcut: 索引是单文件 JSON + 进程内串行写，几万张以内够用；再多换 SQLite。
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import path from "node:path";
import sharp from "sharp";

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./server/data");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SESSION_SECRET = process.env.SESSION_SECRET || ADMIN_PASSWORD;
const MAX_UPLOAD = Number(process.env.MAX_UPLOAD_MB || 25) * 1024 * 1024;
const MAX_JSON = 8 * 1024;
// 挂在 /api/album 下：/api 下还有 Firefly 自己的 allPostMeta.json、dynamic.json
const PREFIX = "/api/album";
// 本地开发用：把非相册接口的请求转给 Astro，这样开发也是同源（线上是 Caddy 干这件事）
// 只转普通请求，HMR 的 WebSocket 不转，改样式还是走 4331
const DEV_PROXY = process.env.DEV_PROXY || "";

if (!ADMIN_PASSWORD) {
	console.error("[siwu-api] 缺少 ADMIN_PASSWORD，拒绝启动");
	process.exit(1);
}

const ORIG_DIR = path.join(DATA_DIR, "orig");
const IMG_DIR = path.join(DATA_DIR, "img");
const DB_FILE = path.join(DATA_DIR, "index.json");

// 派生尺寸：列表用小图，点开中图，看大图
const SIZES = { thumb: 640, small: 1280, large: 2048 };
const FORMATS = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif", gif: "gif", tiff: "tiff", heif: "heif" };
const COOKIE = "siwu_admin";
const SESSION_TTL = 7 * 24 * 3600 * 1000;

let index = { version: 1, images: [] };
let writeChain = Promise.resolve();

/* ---------- 索引 ---------- */

async function loadIndex() {
	try {
		const raw = JSON.parse(await readFile(DB_FILE, "utf8"));
		if (Array.isArray(raw.images)) index = raw;
	} catch (e) {
		if (e.code !== "ENOENT") console.warn("[siwu-api] 索引读不了，从空开始:", e.message);
	}
}

function saveIndex() {
	const snapshot = JSON.stringify(index);
	writeChain = writeChain
		.then(async () => {
			const tmp = `${DB_FILE}.tmp`;
			await writeFile(tmp, snapshot);
			await rename(tmp, DB_FILE);
		})
		.catch((e) => console.error("[siwu-api] 索引写入失败:", e.message));
	return writeChain;
}

/* ---------- 会话 ---------- */

const sign = (exp) => createHmac("sha256", SESSION_SECRET).update(String(exp)).digest("base64url");

function issueToken() {
	const exp = Date.now() + SESSION_TTL;
	return { value: `${exp}.${sign(exp)}`, maxAge: Math.floor(SESSION_TTL / 1000) };
}

function tokenValid(token) {
	if (!token) return false;
	const dot = token.indexOf(".");
	if (dot < 1) return false;
	const exp = Number(token.slice(0, dot));
	if (!Number.isFinite(exp) || exp < Date.now()) return false;
	const given = Buffer.from(token.slice(dot + 1));
	const want = Buffer.from(sign(exp));
	return given.length === want.length && timingSafeEqual(given, want);
}

function passwordOk(input) {
	// 先各自 sha256 成定长再比，长度差不泄露
	const a = createHash("sha256").update(String(input)).digest();
	const b = createHash("sha256").update(ADMIN_PASSWORD).digest();
	return timingSafeEqual(a, b);
}

function cookies(req) {
	const out = {};
	for (const part of (req.headers.cookie || "").split(";")) {
		const i = part.indexOf("=");
		if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
	}
	return out;
}

const isAuthed = (req) => tokenValid(cookies(req)[COOKIE]);

/* ---------- 限流（只挡登录爆破） ---------- */

const hits = new Map();
function rateLimited(ip) {
	const now = Date.now();
	const rec = hits.get(ip);
	if (!rec || now > rec.resetAt) {
		hits.set(ip, { n: 1, resetAt: now + 10 * 60 * 1000 });
		return false;
	}
	rec.n += 1;
	return rec.n > 8;
}

/* ---------- HTTP 小工具 ---------- */

function sendJson(res, status, body, headers = {}) {
	const buf = Buffer.from(JSON.stringify(body));
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Content-Length": buf.length,
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
		...headers,
	});
	res.end(buf);
}

function readBody(req, cap) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (c) => {
			size += c.length;
			if (size > cap) {
				reject(Object.assign(new Error("太大"), { status: 413 }));
				req.destroy();
				return;
			}
			chunks.push(c);
		});
		req.on("end", () => resolve(Buffer.concat(chunks)));
		req.on("error", reject);
	});
}

const isHttps = (req) => (req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";

function sessionCookie(req, value, maxAge) {
	const secure = isHttps(req) ? " Secure;" : "";
	return `${COOKIE}=${value}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}`;
}

const cleanName = (v) =>
	String(v || "")
		.replace(/[\u0000-\u001f\\/:*?"<>|]/g, "")
		.trim()
		.slice(0, 80) || "未命名";

const cleanAlbum = (v) => {
	const s = String(v || "").trim();
	return /^[\p{L}\p{N}_-]{1,40}$/u.test(s) ? s : "未分组";
};

async function exists(file) {
	try {
		await stat(file);
		return true;
	} catch {
		return false;
	}
}

/* ---------- 路由 ---------- */

async function handle(req, res) {
	const url = new URL(req.url, "http://localhost");
	const p = url.pathname.replace(/\/+$/, "") || "/";
	const method = req.method;

	// 开发期同源：非相册接口的请求回给 Astro
	if (DEV_PROXY && !p.startsWith(PREFIX)) {
		const target = new URL(DEV_PROXY);
		const upstream = httpRequest(
			{
				host: target.hostname,
				port: target.port,
				path: req.url,
				method,
				headers: { ...req.headers, host: target.host },
			},
			(up) => {
				res.writeHead(up.statusCode || 502, up.headers);
				up.pipe(res);
			},
		);
		upstream.on("error", () => {
			res.statusCode = 502;
			res.end("dev proxy: astro dev 没起？");
		});
		req.pipe(upstream);
		return;
	}

	if (!p.startsWith(PREFIX)) return sendJson(res, 404, { error: "没有这个接口" });
	const route = p.slice(PREFIX.length) || "/";

	// 健康检查，给 Caddy / systemd 探活
	if (route === "/health") return sendJson(res, 200, { ok: true });

	// 登录态
	if (route === "/session" && method === "GET") {
		return sendJson(res, 200, { authed: isAuthed(req) });
	}

	if (route === "/login" && method === "POST") {
		const ip = req.socket.remoteAddress || "?";
		if (rateLimited(ip)) return sendJson(res, 429, { error: "尝试太多，十分钟后再来" });
		let body;
		try {
			body = JSON.parse((await readBody(req, MAX_JSON)).toString("utf8") || "{}");
		} catch {
			return sendJson(res, 400, { error: "请求格式不对" });
		}
		if (!passwordOk(body.password)) return sendJson(res, 401, { error: "口令不对" });
		const token = issueToken();
		return sendJson(res, 200, { authed: true }, { "Set-Cookie": sessionCookie(req, token.value, token.maxAge) });
	}

	if (route === "/logout" && method === "POST") {
		return sendJson(res, 200, { authed: false }, { "Set-Cookie": sessionCookie(req, "", 0) });
	}

	// 相册列表（公开）
	if (route === "/albums" && method === "GET") {
		const counts = new Map();
		for (const img of index.images) counts.set(img.album, (counts.get(img.album) || 0) + 1);
		const albums = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
		return sendJson(res, 200, { total: index.images.length, albums });
	}

	// 图片列表（公开）
	if (route === "/images" && method === "GET") {
		const album = url.searchParams.get("album");
		const limit = Math.min(Number(url.searchParams.get("limit")) || 120, 300);
		const all = album ? index.images.filter((i) => i.album === album) : index.images;
		const images = all
			.slice()
			.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
			.slice(0, limit)
			.map(({ id, name, album: a, width, height, createdAt }) => ({ id, name, album: a, width, height, createdAt }));
		return sendJson(res, 200, { total: all.length, images });
	}

	// 上传
	if (route === "/images" && method === "POST") {
		if (!isAuthed(req)) return sendJson(res, 401, { error: "没登录" });
		const ct = String(req.headers["content-type"] || "").toLowerCase();
		if (!ct.startsWith("image/")) return sendJson(res, 415, { error: "只收图片" });

		let buf;
		try {
			buf = await readBody(req, MAX_UPLOAD);
		} catch (e) {
			return sendJson(res, e.status || 400, { error: e.status === 413 ? "文件太大" : "读取失败" });
		}
		if (!buf.length) return sendJson(res, 400, { error: "空文件" });

		let meta;
		try {
			meta = await sharp(buf, { limitInputPixels: 50e6 }).metadata();
		} catch {
			return sendJson(res, 415, { error: "解不出这张图" });
		}
		const ext = FORMATS[meta.format];
		if (!ext || !meta.width || !meta.height) return sendJson(res, 415, { error: "不支持这种图" });

		const id = randomUUID();
		await writeFile(path.join(ORIG_DIR, `${id}.${ext}`), buf);
		const base = sharp(buf, { limitInputPixels: 50e6 }).rotate();
		for (const [size, width] of Object.entries(SIZES)) {
			await base
				.clone()
				.resize({ width: Math.min(width, meta.width), withoutEnlargement: true })
				.webp({ quality: 82 })
				.toFile(path.join(IMG_DIR, `${id}-${size}.webp`));
		}

		const record = {
			id,
			name: cleanName(url.searchParams.get("name")),
			album: cleanAlbum(url.searchParams.get("album")),
			width: meta.width,
			height: meta.height,
			bytes: buf.length,
			ext,
			createdAt: new Date().toISOString(),
		};
		index.images.push(record);
		await saveIndex();
		return sendJson(res, 201, record);
	}

	// 单张：取图 / 删除
	const one = route.match(/^\/images\/([0-9a-f-]{36})$/);
	if (one) {
		const id = one[1];
		const img = index.images.find((i) => i.id === id);
		if (!img) return sendJson(res, 404, { error: "没有这张图" });

		if (method === "GET") {
			const size = url.searchParams.get("size") || "thumb";
			const derived = size in SIZES ? path.join(IMG_DIR, `${id}-${size}.webp`) : null;
			// 派生图缺失（比如旧数据）就回原图，别让页面破图
			let file = derived;
			let type = "image/webp";
			if (!file || !(await exists(file))) {
				file = path.join(ORIG_DIR, `${id}.${img.ext}`);
				type = `image/${img.ext === "jpg" ? "jpeg" : img.ext}`;
			}
			let info;
			try {
				info = await stat(file);
			} catch {
				return sendJson(res, 404, { error: "文件不见了" });
			}
			res.writeHead(200, {
				"Content-Type": type,
				"Content-Length": info.size,
				// id 是随机的、内容不变，可以长缓存
				"Cache-Control": "public, max-age=31536000, immutable",
				"X-Content-Type-Options": "nosniff",
			});
			return createReadStream(file).pipe(res);
		}

		if (method === "DELETE") {
			if (!isAuthed(req)) return sendJson(res, 401, { error: "没登录" });
			await Promise.all([
				unlink(path.join(ORIG_DIR, `${id}.${img.ext}`)).catch(() => {}),
				...Object.keys(SIZES).map((s) => unlink(path.join(IMG_DIR, `${id}-${s}.webp`)).catch(() => {})),
			]);
			index.images = index.images.filter((i) => i.id !== id);
			await saveIndex();
			return sendJson(res, 200, { ok: true });
		}
	}

	return sendJson(res, 404, { error: "没有这个接口" });
}

await mkdir(ORIG_DIR, { recursive: true });
await mkdir(IMG_DIR, { recursive: true });
await loadIndex();

createServer((req, res) => {
	handle(req, res).catch((e) => {
		console.error("[siwu-api]", req.method, req.url, e);
		if (!res.headersSent) sendJson(res, 500, { error: "服务端出错" });
		else res.end();
	});
}).listen(PORT, "127.0.0.1", () => {
	console.log(`[siwu-api] http://127.0.0.1:${PORT}  数据目录 ${DATA_DIR}  已有 ${index.images.length} 张`);
});
