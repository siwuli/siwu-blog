#!/usr/bin/env node
/**
 * SIWU API —— 账号 / 书签导航 / 相册
 *
 * 使用 Node.js HTTP 和 sharp，数据保存在本地。
 * 账号：一个管理员（首次启动用 ADMIN_PASSWORD 建）+ 任何人可注册的普通用户；
 *       scrypt 存密码，登录态是 HMAC 签名 cookie，权限按 role 分。
 * 书签：/booknav 的运行时数据源，只有管理员能整份读写。
 * 相册：上传原图 → 落盘 + 三档 webp；列表 / 按尺寸取图 / 删除。
 *
 * 环境变量：
 *   ADMIN_USER     首次启动时创建的管理员账号，默认 admin
 *   ADMIN_PASSWORD 首次启动时用它建管理员；建完之后改它不会改密码（去后台改）
 *   PORT           默认 8787
 *   DATA_DIR       默认 ./server/data（users / bookmarks / index / orig / img）
 *   MAX_UPLOAD_MB  默认 25
 *   DEV_PROXY      本地开发时指向静态站点
 *
 * shortcut: 索引是单文件 JSON + 进程内串行写，几万条以内够用；再多换 SQLite。
 */
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import path from "node:path";
import sharp from "sharp";

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./server/data");
const ADMIN_USER = String(process.env.ADMIN_USER || "admin").trim() || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const MAX_UPLOAD = Number(process.env.MAX_UPLOAD_MB || 25) * 1024 * 1024;
const MAX_JSON = 8 * 1024;
const MAX_AVATAR = 4 * 1024 * 1024;
const MAX_LINKS = 256 * 1024;
// 挂在 /api/siwu 下：/api 下还有 Firefly 自己的 allPostMeta.json、dynamic.json
const PREFIX = "/api/siwu";
// 本地开发用：把非本服务的请求转给 Astro，这样开发也是同源
const DEV_PROXY = process.env.DEV_PROXY || "";

const ORIG_DIR = path.join(DATA_DIR, "orig");
const IMG_DIR = path.join(DATA_DIR, "img");
const DB_FILE = path.join(DATA_DIR, "index.json");
const LINKS_FILE = path.join(DATA_DIR, "bookmarks.json");
const THEME_FILE = path.join(DATA_DIR, "theme.json");
const WALL_FILE = path.join(DATA_DIR, "wall.json");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const AVATAR_DIR = path.join(DATA_DIR, "avatar");
const LEGACY_AUTH = path.join(DATA_DIR, "auth.json");
// 访客 / 访问量：页面打开时 POST 一次，UV 用 IP+UA 的哈希去重（不种 cookie、不存 IP 原文）
const VISITS_FILE = path.join(DATA_DIR, "visits.json");
const VISIT_MAX = 200000;
let visits = { pv: 0, uv: [] };
let uvSet = new Set();
let visitTimer = 0;

// 派生尺寸：列表用小图，点开中图，看大图
const SIZES = { thumb: 640, small: 1280, large: 2048 };
const FORMATS = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif", gif: "gif", tiff: "tiff", heif: "heif" };
const COOKIE = "siwu_admin";
const SESSION_TTL = 7 * 24 * 3600 * 1000;
const USER_RE = /^[a-zA-Z0-9_-]{3,24}$/;

let index = { version: 1, images: [] };
let links = { rev: 0, groups: [] };
// 主页日夜背景：两批相册图 id，前台按当前主题随机抽一张
let theme = { day: [], night: [] };
// 主页照片墙：便签文字 + 一排相纸（图 id + 相纸上的说明），顺序即张贴顺序
let wall = { note: "随手贴的，别嫌乱。", sign: "十五", items: [] };
let store = { secret: "", users: [] };
let writeChain = Promise.resolve();

/* ---------- 落盘 ---------- */

function atomicWrite(file, text) {
	const pending = writeChain
		.then(async () => {
			const tmp = `${file}.tmp`;
			await writeFile(tmp, text, file === USERS_FILE ? { mode: 0o600 } : undefined);
			await rename(tmp, file);
		});
 writeChain = pending.catch((e) => console.error("[siwu-api] 写 %s 失败:", file, e.message));
 return pending;
}

async function readJson(file, fallback, valid = () => true) {
	let text;
	try {
		text = await readFile(file, "utf8");
	} catch (error) {
		if (error.code === "ENOENT") return fallback;
		throw error;
	}
	let value;
	try {
		value = JSON.parse(text);
	} catch {
		// 不打印原文，账号文件可能包含敏感内容。
		throw new Error(`无法解析 ${file}，请从备份恢复`);
	}
	if (!value || typeof value !== "object" || Array.isArray(value) || !valid(value)) {
		throw new Error(`${file} 格式不正确，请检查数据或从备份恢复`);
	}
	return value;
}

// 书签、首页和相册的修改在读取当前版本后排他执行，读取请求只看已提交的内容。
const queueContent = serialQueue();
function updateContent(file, prepare, publish) {
	return queueContent(async () => {
		const next = prepare();
		await atomicWrite(file, JSON.stringify(next));
		publish(next);
		return next;
	});
}
const saveUsers = (next = store) => atomicWrite(USERS_FILE, JSON.stringify(next));

// 让校验、写入和发布新快照顺序执行，失败的操作不会被下次写入带入磁盘。
function serialQueue() {
	let tail = Promise.resolve();
	return (operation) => {
		const pending = tail.then(operation);
		tail = pending.catch(() => {});
		return pending;
	};
}

const queueUsers = serialQueue();
function updateUsers(actor, change) {
	return queueUsers(async () => {
		const users = store.users.slice();
		let current;
		if (actor) {
			const i = users.findIndex((u) => u.id === actor.id && u.epoch === actor.epoch);
			if (i < 0) throw bad("请重新登录", 401);
			current = users[i] = { ...users[i] };
		}
		const result = change(users, current);
		const next = { ...store, users };
		await saveUsers(next);
		store = next;
		return result;
	});
}

// 访问量翻得比照片墙勤，攒两秒再写一次盘
function flushVisits() {
	if (visitTimer) return;
	visitTimer = setTimeout(() => {
		visitTimer = 0;
		void atomicWrite(VISITS_FILE, JSON.stringify(visits)).catch(() => {});
	}, 2000);
	visitTimer.unref?.();
}

/* ---------- 账号 ---------- */

const hashPassword = (pw, salt) => scryptSync(String(pw), salt, 64).toString("hex");

const cleanUser = (v) => {
	const s = String(v ?? "").trim();
	return USER_RE.test(s) ? s : "";
};

function cleanEmail(value) {
 if (typeof value !== "string") return "";
 const email = value.trim().toLowerCase();
 if (email.length > 254) return "";
 const parts = email.split("@");
 if (parts.length !== 2) return "";
 const [local, domain] = parts;
 if (!local || local.length > 64 || local.split(".").some(part => !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/.test(part))) return "";
 const labels = domain.split(".");
 if (labels.length < 2 || !/^[a-z]{2,63}$|^xn--[a-z0-9-]+$/.test(labels.at(-1))) return "";
 if (labels.some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return "";
 return email;
}

function newUser(user, password, role) {
	const salt = randomBytes(16).toString("hex");
	return {
		id: randomUUID(),
		user,
		nick: user,
		avatar: "",
		role,
		salt,
		hash: hashPassword(password, salt),
		epoch: 1,
		createdAt: new Date().toISOString(),
	};
}

// 老账号没有昵称/头像这两个字段：昵称先跟着账号走，头像空着用站点的默认图
const withProfile = (u) => {
	if (!u.nick) u.nick = u.user;
	if (!u.avatar) u.avatar = "";
	return u;
};

async function loadUsers() {
	const raw = await readJson(USERS_FILE, null, (data) =>
		typeof data.secret === "string" && data.secret.length > 0 &&
		Array.isArray(data.users) && data.users.some((user) => user?.role === "admin") &&
		data.users.every((user) => user?.id && user.user && user.salt && user.hash)
	);
	if (raw) {
		store = raw;
		store.users = store.users.map(withProfile);
		return;
	}
	// 老版本只有一个 auth.json：把那个账号迁成管理员，别把口令丢了
	const legacy = await readJson(LEGACY_AUTH, null, (data) => data.hash && data.salt && data.secret);
	if (legacy?.hash && legacy?.salt && legacy?.secret) {
		store = {
			secret: legacy.secret,
			users: [
				{
					id: randomUUID(),
					user: cleanUser(legacy.user) || ADMIN_USER,
					nick: cleanUser(legacy.user) || ADMIN_USER,
					avatar: "",
					role: "admin",
					salt: legacy.salt,
					hash: legacy.hash,
					epoch: 1,
					createdAt: new Date().toISOString(),
				},
			],
		};
		await saveUsers();
		await rename(LEGACY_AUTH, `${LEGACY_AUTH}.migrated`).catch(() => {});
		console.log("[siwu-api] 已把 auth.json 迁成 users.json（管理员 %s）", store.users[0].user);
		return;
	}
	if (!ADMIN_PASSWORD) {
		console.error("[siwu-api] 没有账号文件，也没有 ADMIN_PASSWORD，拒绝启动");
		process.exit(1);
	}
	store = { secret: randomBytes(32).toString("hex"), users: [newUser(cleanUser(ADMIN_USER) || "admin", ADMIN_PASSWORD, "admin")] };
	await saveUsers();
	console.log("[siwu-api] 已创建管理员账号 %s", store.users[0].user);
}

const signToken = (user, exp) =>
	createHmac("sha256", store.secret).update(`${user.id}.${user.epoch}.${exp}`).digest("base64url");

function issueToken(user) {
	const exp = Date.now() + SESSION_TTL;
	return { value: `${user.id}.${user.epoch}.${exp}.${signToken(user, exp)}`, maxAge: Math.floor(SESSION_TTL / 1000) };
}

// uid.epoch.exp.sig —— epoch 一变（改密码/踢下线）旧 cookie 就作废，但不影响别人
function currentUser(req) {
	const token = cookies(req)[COOKIE];
	if (!token) return null;
	const parts = token.split(".");
	if (parts.length !== 4) return null;
	const [uid, epoch, exp, sig] = parts;
	const when = Number(exp);
	if (!Number.isFinite(when) || when < Date.now()) return null;
	const user = store.users.find((u) => u.id === uid);
	if (!user || String(user.epoch) !== epoch) return null;
	const want = Buffer.from(signToken(user, exp));
	const given = Buffer.from(sig);
	return given.length === want.length && timingSafeEqual(given, want) ? user : null;
}

function passwordOk(user, input) {
	if (!user) return false;
	// 各自算成定长再比，长度差不泄露
	const a = Buffer.from(hashPassword(input, user.salt), "hex");
	const b = Buffer.from(user.hash, "hex");
	return a.length === b.length && timingSafeEqual(a, b);
}

function cookies(req) {
	const out = {};
	for (const part of (req.headers.cookie || "").split(";")) {
		const i = part.indexOf("=");
		if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
	}
	return out;
}

/* ---------- 限流 ---------- */

const hits = new Map();
function limited(bucket, key, max, windowMs) {
	const id = `${bucket}:${key}`;
	const now = Date.now();
	const rec = hits.get(id);
	if (!rec || now > rec.resetAt) {
		hits.set(id, { n: 1, resetAt: now + windowMs });
		return false;
	}
	rec.n += 1;
	return rec.n > max;
}
const clientIp = (req) =>
	String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?";
setInterval(() => {
	const now = Date.now();
	for (const [id, rec] of hits) if (now > rec.resetAt) hits.delete(id);
}, 60_000).unref();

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

const bad = (message, status = 400) => Object.assign(new Error(message), { status });

function readBody(req, cap) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (c) => {
			size += c.length;
			if (size > cap) {
				// 保持连接可写，让客户端收到 413；后续数据只排空，不再缓存。
				if (size - c.length <= cap) {
					chunks.length = 0;
					reject(bad("太大", 413));
				}
				return;
			}
			chunks.push(c);
		});
		req.on("end", () => { if (size <= cap) resolve(Buffer.concat(chunks)); });
		req.on("error", reject);
	});
}

async function readJsonBody(req, cap) {
	try {
		const body = JSON.parse((await readBody(req, cap)).toString("utf8"));
		if (!body || typeof body !== "object" || Array.isArray(body)) throw bad("请求格式不对");
		return body;
	} catch (e) {
		if (e.status) throw e;
		throw bad("请求格式不对");
	}
}

const isHttps = (req) => (req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";

function sessionCookie(req, value, maxAge) {
	const secure = isHttps(req) ? " Secure;" : "";
	return `${COOKIE}=${value}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}`;
}

const clean = (v, max) =>
	String(v ?? "")
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.trim()
		.slice(0, max);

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

/* ---------- 书签校验 ---------- */

const URL_OK = /^(https?:\/\/[^\s]+|\/[^\s]*)$/i;

function normalizeLinks(input) {
	if (!Array.isArray(input)) throw bad("分组格式不对");
	const groups = [];
	for (const g of input.slice(0, 40)) {
		const name = clean(g?.name, 40);
		if (!name) continue;
		const items = [];
		for (const it of (Array.isArray(g?.items) ? g.items : []).slice(0, 120)) {
			const title = clean(it?.title, 60);
			const url = clean(it?.url, 300);
			if (!title && !url) continue;
			if (!title) throw bad(`「${name}」里有一条链接没写名称`);
			if (!URL_OK.test(url)) throw bad(`「${name}」·「${title}」的网址要以 http(s):// 或 / 开头`);
			items.push({ title, url, desc: clean(it?.desc, 120) });
		}
		groups.push({ name, desc: clean(g?.desc, 120), items });
	}
	if (input.length && !groups.length) throw bad("请填写分组名称");
	return groups;
}

/* ---------- 路由 ---------- */

const HOME_FILE = path.join(DATA_DIR, "homepage.json");
const homeDefaults = {
  eyebrow:"SIWU'S JOURNAL", quote:"哪里有人喜欢孤独，\n不过是不喜欢失望。",
  bio:"想说话的时候写两句，拍了照片就贴上去。\n看见好用的网站，就收进书签里。",
  journalTitle:"最近写的", albumTitle:"浮光掠影", linksTitle:"站点收藏",
  contactTitle:"写给十五", contact:"想说的话，\n可以寄到这里。",
  email:"hello@example.com", github:"https://github.com/", bilibili:"https://www.bilibili.com/",
  portrait:""
};
const homeLimits={eyebrow:28,quote:54,bio:100,journalTitle:10,albumTitle:10,linksTitle:10,contactTitle:10,contact:48,email:100,github:220,bilibili:220};
let homepage={rev:0};
function publicHome(){
  const ids=new Set(index.images.map(a=>a.id));
  const model={...homeDefaults,...homepage};
  if(!ids.has(model.portrait))model.portrait="";
  const chosen=model.gallery??wall.items.map(item=>item.image);
  model.gallery=[...new Set(chosen.filter(id=>ids.has(id)))].slice(0,5);
  if(homepage.gallery==null&&!model.gallery.length)model.gallery=index.images.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5).map(a=>a.id);
  return model;
}
function checkHome(body){
  const output={rev:homepage.rev+1};
  for(const [k,max] of Object.entries(homeLimits)){
    const value=String(body[k]??"").trim().replace(/\r\n/g,"\n");
    const lines=['quote','bio','contact'].includes(k)?3:1;
    if(!value||value.length>max||value.split('\n').length>lines||/[\x00-\x09\x0b-\x1f\x7f]/.test(value))throw bad("检查首页文字的长度和换行");
    output[k]=value;
  }
  if(!cleanEmail(output.email))throw bad("邮箱格式不正确");
  for(const k of ["github","bilibili"]){
    let url;
    try{url=new URL(output[k])}catch{throw bad("请填写完整的个人主页链接")}
    if(url.protocol!=="https:"||url.username||url.password)throw bad("主页链接应使用 HTTPS");
    output[k]=url.href;
  }
  const known=new Set(index.images.map(a=>a.id));
  if(body.portrait&&!known.has(body.portrait))throw bad("所选照片已失效");
  output.portrait=body.portrait||"";
  if(!Array.isArray(body.gallery)||body.gallery.length>5||new Set(body.gallery).size!==body.gallery.length||body.gallery.some(id=>!known.has(id)))throw bad("请重新选择相册中的照片");
  output.gallery=body.gallery;
  return output;
}



// Music library, independent of the public photo album.
const MUSIC_DIR=path.join(DATA_DIR,'music'), TRACK_FILE=path.join(MUSIC_DIR,'playlist.json');
await mkdir(MUSIC_DIR,{recursive:true});
let library={rev:0,tracks:[]},writingTrack=false;
library=await readJson(TRACK_FILE,library,data=>Array.isArray(data.tracks));
const publicPlaylist=()=>({tracks:library.tracks.filter(t=>t.live).map(({id,title,artist,art})=>({id,title,artist,art}))});
function audioType(b){
 const head=b.toString('latin1',0,12)
 if(b.length<64)throw bad('音频文件不完整',415)
 if(head.startsWith('ID3')||(b[0]===255&&(b[1]&0xe6)===0xe2))return 'audio/mpeg'
 if(head.startsWith('fLaC'))return 'audio/flac'
 if(head.startsWith('RIFF')&&head.endsWith('WAVE'))return 'audio/wav'
 if(head.startsWith('OggS'))return 'audio/ogg'
 if(head.slice(4,8)==='ftyp'&&/^(M4A |isom|mp4[12])$/.test(head.slice(8)))return 'audio/mp4'
 throw bad('支持 MP3、M4A、FLAC、OGG 和 WAV 音频',415)
}
async function serveTrack(req,res,item,cover){
 const disk=path.join(MUSIC_DIR,cover?item.art+'.webp':item.id+'.audio')
 const {size}=await stat(disk)
 let start=0,end=size-1
 const range=req.headers.range
 const headers={'Content-Type':cover?'image/webp':item.mime,'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Cache-Control':'private, no-store'}
 if(range){
  const parts=/^bytes=(\d*)-(\d*)$/.exec(range)
  if(parts&&parts[1]){
   start=Number(parts[1]);if(parts[2])end=Math.min(end,Number(parts[2]))
  }else if(parts&&parts[2])start=Math.max(0,size-Number(parts[2]))
  else start=size
  if(start>end||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)){
   res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()
  }
  headers['Content-Range']='bytes '+start+'-'+end+'/'+size
 }
 headers['Content-Length']=end-start+1
 res.writeHead(range?206:200,headers)
 if(req.method==='HEAD')return res.end()
 const stream=createReadStream(disk,{start,end})
 res.on('close',()=>stream.destroy())
 stream.on('error',()=>res.destroy()).pipe(res)
}
async function tracksRoute(req,res,route,me){
 const admin=me?.role==='admin',method=req.method
 if(route==='/music'&&method==='GET')return sendJson(res,200,publicPlaylist())
 const asset=/^\/music\/([a-f0-9-]{36})\/(cover|audio)$/.exec(route)
 if(asset&&(method==='GET'||method==='HEAD')){
  const t=library.tracks.find(t=>t.id===asset[1]),cover=asset[2]==='cover'
  if(!t||(!t.live&&!admin)||(cover&&!t.art))throw bad('没有这首曲目',404)
  return serveTrack(req,res,t,cover)
 }
 if(!admin)throw bad('需要管理员登录',401)
 if(route!=='/music/library')throw bad('没有这个接口',404)
 if(method==='GET')return sendJson(res,200,library)
 if(method!=='POST')throw bad('操作不支持',405)
 if(req.headers['x-siwu-music']!=='1')throw bad('无效的请求',400)
 if(writingTrack)throw bad('正在保存其他修改，请稍后再试',409)
 writingTrack=true
 const pending=[],retired=[]
 try{
  const max=46*1024*1024
  if(Number(req.headers['content-length'])>max)throw bad('文件太大',413)
  const type=req.headers['content-type']||''
  if(!type.startsWith('multipart/form-data;'))throw bad('请求格式不对')
  const bytes=await readBody(req,max)
  const form=await new Response(bytes,{headers:{'content-type':type}}).formData().catch(()=>{throw bad('上传内容不完整')})
  const get=k=>form.get(k)
  if(get('rev')!==String(library.rev))throw bad('歌单已更新，请刷新页面',409)
  const tracks=structuredClone(library.tracks),action=get('action')
  const i=tracks.findIndex(t=>t.id===get('id'))
  if(action!=='add'&&i<0)throw bad('找不到曲目',404)
  const item=i<0?{id:randomUUID(),art:''}:tracks[i]
  if(action==='add'||action==='edit'){
   item.title=clean(get('title'),88);item.artist=clean(get('artist'),80);item.live=get('live')==='1'
   if(!item.title)throw bad('请填写曲名')
   if(action==='add'){
    if(tracks.length>=200)throw bad('曲目数量已达上限')
    const file=get('audio')
    if(!(file instanceof File)||!file.size||file.size>40*1024*1024)throw bad('请选择 40 MB 以内的音频')
    const buf=Buffer.from(await file.arrayBuffer())
    item.mime=audioType(buf)
    pending.push([item.id+'.audio',buf]);tracks.push(item)
   }
   const image=get('image')
   if(image instanceof File&&image.size){
    if(image.size>5*1024*1024)throw bad('请上传 5 MB 以内的封面')
    const buf=await sharp(Buffer.from(await image.arrayBuffer()),{limitInputPixels:30000000}).rotate().resize(720,720,{fit:'cover'}).webp({quality:88}).toBuffer().catch(()=>{throw bad('无法读取封面')})
    if(item.art)retired.push(item.art+'.webp')
    item.art=randomUUID();pending.push([item.art+'.webp',buf])
   }else if(item.art&&get('clear')==='1'){
    retired.push(item.art+'.webp');item.art=''
   }
  }else if(action==='toggle')item.live=!item.live
  else if(action==='remove'){
   tracks.splice(i,1);retired.push(item.id+'.audio')
   if(item.art)retired.push(item.art+'.webp')
  }else if(action==='up'||action==='down'){
   const to=i+(action==='up'?-1:1)
   if(!tracks[to])throw bad('无法继续移动')
   ;[tracks[i],tracks[to]]=[tracks[to],tracks[i]]
  }else throw bad('未知操作')
  const next={rev:library.rev+1,tracks},created=[]
  try{
   for(const [name,buf] of pending){
    const file=path.join(MUSIC_DIR,name)
    await writeFile(file,buf,{flag:'wx',mode:0o600});created.push(file)
   }
   await writeFile(TRACK_FILE+'.tmp',JSON.stringify(next),{mode:0o600})
   await rename(TRACK_FILE+'.tmp',TRACK_FILE)
   library=next
  }catch(e){for(const file of created)await unlink(file).catch(()=>{});throw e}
  for(const name of retired)await unlink(path.join(MUSIC_DIR,name)).catch(()=>{})
  return sendJson(res,200,library)
 }finally{writingTrack=false}
}

function streamImage(file, res) {
	const stream = createReadStream(file);
	res.once("close", () => stream.destroy());
	stream.on("error", () => res.destroy()).pipe(res);
}

function avatarPath(user) {
	// 老版把时间戳用作缓存参数；新版的 UUID 对应单独的文件。
	const version = /[?&]v=([a-f0-9-]{36})$/.exec(user.avatar)?.[1];
	return path.join(AVATAR_DIR, version ? `${user.id}-${version}.webp` : `${user.id}.webp`);
}

async function removePhotos(id, ext) {
	const files = [
		path.join(ORIG_DIR, `${id}.${ext}`),
		...Object.keys(SIZES).map(size => path.join(IMG_DIR, `${id}-${size}.webp`)),
	];
	await Promise.all(files.map(file => unlink(file).catch(error => {
		if (error.code !== "ENOENT") console.warn("[siwu-api] 无法清理图片", error.message);
	})));
}

async function handle(req, res) {
	const url = new URL(req.url, "http://localhost");
	const p = url.pathname.replace(/\/+$/, "") || "/";
	const method = req.method;
	const me = currentUser(req);

	// 开发期同源：非本服务的请求回给 Astro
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

	if(route==='/music'||route.startsWith('/music/'))return tracksRoute(req,res,route,me);
 if (route === "/health") return sendJson(res, 200, { ok: true });

	/* ---- 访客 / 访问量 ---- */

	if (route === "/visit" && method === "POST") {
		// sendBeacon 发的 body 不用读，倒掉就算
		req.resume();
		const key = createHash("sha256")
			.update(`${clientIp(req)}|${String(req.headers["user-agent"] || "")}`)
			.digest("hex")
			.slice(0, 16);
		visits.pv += 1;
		// shortcut: UV 只留哈希不设过期，超过 20 万条就不再记新的；再多换 SQLite
		if (!uvSet.has(key) && uvSet.size < VISIT_MAX) {
			uvSet.add(key);
			visits.uv.push(key);
		}
		flushVisits();
		res.writeHead(204, { "Cache-Control": "no-store" });
		return res.end();
	}

	if (route === "/visits" && method === "GET") {
		return sendJson(res, 200, { uv: uvSet.size, pv: visits.pv });
	}

	/* ---- 账号 ---- */

	if (route === "/session" && method === "GET") {
		return sendJson(
			res,
			200,
			me
				? { authed: true, username: me.user, nick: me.nick, avatar: me.avatar, role: me.role }
				: { authed: false, username: null, nick: null, avatar: null, role: null },
		);
	}

	if (route === "/register" && method === "POST") {
		const ip = clientIp(req);
		if (limited("reg", ip, 10, 60 * 60 * 1000)) return sendJson(res, 429, { error: "注册太频繁，一小时后再试" });
		const body = await readJsonBody(req, MAX_JSON);
		const name = cleanUser(body.username);
  const email = cleanEmail(body.email);
  if (!email) return sendJson(res, 400, { error: "请填写有效的邮箱地址" });
  if (typeof body.password !== "string") return sendJson(res, 400, { error: "请输入密码" });
		if (!name) return sendJson(res, 400, { error: "账号 3–24 位，只能字母数字、下划线、短横线" });
		if (String(body.password || "").length < 8) return sendJson(res, 400, { error: "密码至少 8 位" });
		const user = await updateUsers(null, (users) => {
			if (users.some((u) => u.user.toLowerCase() === name.toLowerCase() || u.email === email)) {
				throw bad("用户名或邮箱已被使用", 409);
			}
			const entry = newUser(name, body.password, "user");
			entry.email = email;
			users.push(entry);
			return entry;
		});
		const token = issueToken(user);
		return sendJson(
			res,
			201,
			{ authed: true, username: user.user, role: user.role },
			{ "Set-Cookie": sessionCookie(req, token.value, token.maxAge) },
		);
	}

	if (route === "/login" && method === "POST") {
		const ip = clientIp(req);
		if (limited("login", ip, 8, 10 * 60 * 1000)) return sendJson(res, 429, { error: "尝试太多，十分钟后再来" });
		const body = await readJsonBody(req, MAX_JSON);
		const name = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const user = name && name.length <= 254 ? store.users.find(u => u.user.toLowerCase() === name || u.email === name) : null;
  const valid = typeof body.password === "string" && passwordOk(user || store.users[0], body.password);
  if (!user || !valid || (body.portal === "admin" && user.role !== "admin")) {
   return sendJson(res, 401, { error: "账号或密码不正确，或无此入口的访问权限" });
  }
  const token = issueToken(user);
		return sendJson(
			res,
			200,
			{ authed: true, username: user.user, role: user.role },
			{ "Set-Cookie": sessionCookie(req, token.value, token.maxAge) },
		);
	}

	if (route === "/logout" && method === "POST") {
		return sendJson(res, 200, { authed: false }, { "Set-Cookie": sessionCookie(req, "", 0) });
	}

	if (route === "/account" && method === "POST") {
		if (!me) return sendJson(res, 401, { error: "没登录" });
		const body = await readJsonBody(req, MAX_JSON);
		const account = await updateUsers(me, (users, current) => {
			if (typeof body.currentPassword !== "string" || !passwordOk(current, body.currentPassword)) {
				throw bad("当前密码不对", 401);
			}
			const want = clean(body.username, 40);
			if (want && want.toLowerCase() !== current.user.toLowerCase()) {
				const name = cleanUser(want);
				if (!name) throw bad("账号 3–24 位，只能字母数字、下划线、短横线");
				if (users.some((u) => u.id !== current.id && u.user.toLowerCase() === name.toLowerCase())) {
					throw bad("这个账号名已经有人用了", 409);
				}
				current.user = name;
			}
			if (body.newPassword != null && body.newPassword !== "") {
				if (typeof body.newPassword !== "string" || body.newPassword.length < 8) {
					throw bad("新密码至少 8 位");
				}
				current.salt = randomBytes(16).toString("hex");
				current.hash = hashPassword(body.newPassword, current.salt);
				current.epoch += 1;
			}
			return current;
		});
		const token = issueToken(account);
		return sendJson(
			res,
			200,
			{ authed: true, username: account.user, role: account.role },
			{ "Set-Cookie": sessionCookie(req, token.value, token.maxAge) },
		);
	}

	// 自己的资料：昵称 + 头像。改这两样不要密码，改账号/密码才要
	if (route === "/profile" && method === "POST") {
		if (!me) return sendJson(res, 401, { error: "没登录" });
		const body = await readJsonBody(req, MAX_JSON);
		const nick = clean(body.nick, 24);
		if (!nick) return sendJson(res, 400, { error: "昵称不能空" });
		const profile = await updateUsers(me, (_, current) => {
			current.nick = nick;
			return { nick, avatar: current.avatar };
		});
		return sendJson(res, 200, profile);
	}

	if (route === "/avatar" && method === "PUT") {
		if (!me) return sendJson(res, 401, { error: "没登录" });
		const ct = String(req.headers["content-type"] || "").toLowerCase();
		if (!ct.startsWith("image/")) return sendJson(res, 415, { error: "只收图片" });
		let buf;
		try {
			buf = await readBody(req, MAX_AVATAR);
		} catch (e) {
			return sendJson(res, e.status || 400, { error: e.status === 413 ? "头像别超过 4MB" : "读取失败" });
		}
		let bytes;
		try {
			bytes = await sharp(buf, { limitInputPixels: 50e6 })
				.rotate()
				.resize(320, 320, { fit: "cover" })
				.webp({ quality: 86 })
				.toBuffer();
		} catch {
			return sendJson(res, 415, { error: "解不出这张图" });
		}
		const avatar = `${PREFIX}/avatar/${me.id}?v=${randomUUID()}`;
		const file = avatarPath({ id: me.id, avatar });
		let previous;
		try {
			await writeFile(file, bytes, { flag: "wx" });
			previous = await updateUsers(me, (_, current) => {
				const old = avatarPath(current);
				current.avatar = avatar;
				return old;
			});
		} catch (error) {
			await unlink(file).catch(() => {});
			throw error;
		}
		await unlink(previous).catch(() => {});
		return sendJson(res, 200, { avatar });
	}

	const oneAvatar = route.match(/^\/avatar\/([0-9a-f-]{36})$/);
	if (oneAvatar && method === "GET") {
		const owner = store.users.find(user => user.id === oneAvatar[1]);
		if (!owner?.avatar) return sendJson(res, 404, { error: "没有这张图" });
		const file = avatarPath(owner);
		if (!(await exists(file))) return sendJson(res, 404, { error: "没有这张图" });
		res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400" });
		streamImage(file, res);
		return;
	}

	// 管理员：看人、删人
	if (route === "/users" && method === "GET") {
		if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
		return sendJson(res, 200, {
			users: store.users.map(({ id, user, nick, avatar, role, createdAt }) => ({ id, user, nick, avatar, role, createdAt })),
		});
	}

	const oneUser = route.match(/^\/users\/([0-9a-f-]{36})$/);
	if (oneUser && method === "DELETE") {
		if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
		const target = await updateUsers(me, (users, current) => {
			const i = users.findIndex((u) => u.id === oneUser[1]);
			if (i < 0) throw bad("没有这个人", 404);
			if (users[i].id === current.id) throw bad("不能删自己");
			if (users[i].role === "admin" && users.filter((u) => u.role === "admin").length < 2) {
				throw bad("至少要留一个管理员");
			}
			return users.splice(i, 1)[0];
		});
		await unlink(avatarPath(target)).catch(() => {});
		return sendJson(res, 200, { ok: true });
	}

	/* ---- 书签导航 ---- */

	 if(route==="/homepage" && method==="GET")return sendJson(res,200,publicHome());
 if(route==="/homepage" && method==="PUT"){
   if(!me || me.role!=="admin")return sendJson(res,401,{error:"请先登录管理员账号"});
   const body=await readJsonBody(req,MAX_JSON);
   await updateContent(HOME_FILE, () => {
     if (body.rev !== homepage.rev) throw bad("首页已在其他地方更新，请重新载入后再编辑", 409);
     return checkHome(body);
   }, next => { homepage = next; });
   return sendJson(res,200,publicHome());
 }


 if (route === "/links" && method === "GET") {
		return sendJson(res, 200, { rev: links.rev || 0, groups: links.groups || [] });
	}

	if (route === "/links" && method === "PUT") {
		if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
		const body = await readJsonBody(req, MAX_LINKS);
		const saved = await updateContent(LINKS_FILE, () => {
			if (Number(body.rev || 0) !== (links.rev || 0)) throw bad("别处已经改过了，刷新页面再改", 409);
			return { rev: (links.rev || 0) + 1, groups: normalizeLinks(body.groups), updatedAt: new Date().toISOString() };
		}, next => { links = next; });
		return sendJson(res, 200, { rev: saved.rev, groups: saved.groups });
	}

	/* ---- 主页日夜背景 ---- */

	// 只认相册里还存在的图，顺手去重；两批各留 30 张，随机够用了
	function normalizeTheme(input) {
		const known = new Set(index.images.map((i) => i.id));
		const out = { day: [], night: [] };
		for (const key of ["day", "night"]) {
			const list = Array.isArray(input?.[key]) ? input[key] : [];
			for (const id of list) {
				if (typeof id === "string" && known.has(id) && !out[key].includes(id)) out[key].push(id);
			}
			out[key] = out[key].slice(0, 30);
		}
		return out;
	}

	if (route === "/theme" && method === "GET") {
		return sendJson(res, 200, normalizeTheme(theme));
	}

	if (route === "/theme" && method === "PUT") {
		if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
		const body = await readJsonBody(req, MAX_JSON);
		const saved = await updateContent(THEME_FILE, () => normalizeTheme(body), next => { theme = next; });
		return sendJson(res, 200, saved);
	}


	/* ---- 主页照片墙 ---- */

	// 两项一类：相纸（图必须还在相册里 + 40 字说明）、便签（纯文字）。
	// 混在一起排，最多 36 项 —— 一屏放不下就翻页
	function normalizeWall(input) {
		const known = new Set(index.images.map((i) => i.id));
		const items = [];
		for (const item of Array.isArray(input?.items) ? input.items : []) {
			const text = clean(item?.text, 60);
			const id = typeof item?.image === "string" ? item.image : "";
			if (text) {
				items.push({ text });
				continue;
			}
			if (!known.has(id)) continue;
			items.push({ image: id, caption: clean(item?.caption, 40) });
		}
		return {
			note: clean(input?.note, 60),
			sign: clean(input?.sign, 16),
			items: items.slice(0, 36),
		};
	}

	if (route === "/wall" && method === "GET") {
		return sendJson(res, 200, normalizeWall(wall));
	}

	if (route === "/wall" && method === "PUT") {
		if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
		const body = await readJsonBody(req, MAX_JSON);
		const saved = await updateContent(WALL_FILE, () => normalizeWall(body), next => { wall = next; });
		return sendJson(res, 200, saved);
	}

	/* ---- 相册 ---- */

	if (route === "/albums" && method === "GET") {
		const counts = new Map();
		for (const img of index.images) counts.set(img.album, (counts.get(img.album) || 0) + 1);
		const albums = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
		return sendJson(res, 200, { total: index.images.length, albums });
	}

	if (route === "/images" && method === "GET") {
		const album = url.searchParams.get("album");
		const requested = Number(url.searchParams.get("limit"));
		const limit = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, 300) : 120;
		const all = album ? index.images.filter((i) => i.album === album) : index.images;
		const offset=Math.max(0,parseInt(url.searchParams.get("offset"),10)||0);
  const images = all
			.slice()
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
			.slice(offset,offset+limit)
			.map(({ id, name, album: a, width, height, createdAt }) => ({ id, name, album: a, width, height, createdAt }));
		return sendJson(res, 200, { total: all.length, images });
	}

	if (route === "/images" && method === "POST") {
		if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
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
		let record;
		try {
			await writeFile(path.join(ORIG_DIR, `${id}.${ext}`), buf);
			const base = sharp(buf, { limitInputPixels: 50e6 }).rotate();
			for (const [size, width] of Object.entries(SIZES)) {
				await base
					.clone()
					.resize({ width: Math.min(width, meta.width), withoutEnlargement: true })
					.webp({ quality: 82 })
					.toFile(path.join(IMG_DIR, `${id}-${size}.webp`));
			}

			record = {
				id,
				name: clean(url.searchParams.get("name"), 80) || "未命名",
				album: cleanAlbum(url.searchParams.get("album")),
				width: meta.width,
				height: meta.height,
				bytes: buf.length,
				ext,
				createdAt: new Date().toISOString(),
			};
			await updateContent(DB_FILE, () => ({ ...index, images: [...index.images, record] }), next => { index = next; });
		} catch (error) {
			await removePhotos(id, ext);
			throw error;
		}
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
			return streamImage(file, res);
		}

		if (method === "DELETE") {
			if (!me || me.role !== "admin") return sendJson(res, 401, { error: "没登录" });
			await updateContent(DB_FILE, () => {
				if (!index.images.includes(img)) throw bad("没有这张图", 404);
				const used = publicHome();
				if (used.portrait === id || used.gallery.includes(id) || theme.day.includes(id) || theme.night.includes(id)) {
					throw bad("请先在首页或壁纸设置里替换这张照片", 409);
				}
				return { ...index, images: index.images.filter(i => i.id !== id) };
			}, next => { index = next; });
			// 索引提交后才清理文件。照片墙读取时已忽略失效 ID，清理失败不影响删除结果。
			await removePhotos(id, img.ext);
			if (wall.items.some(item => item.image === id)) {
				await updateContent(WALL_FILE, () => ({
					...wall, items: wall.items.filter(item => item.image !== id),
				}), next => { wall = next; }).catch(() => {});
			}
			return sendJson(res, 200, { ok: true });
		}
	}

	return sendJson(res, 404, { error: "没有这个接口" });
}

await mkdir(ORIG_DIR, { recursive: true });
await mkdir(AVATAR_DIR, { recursive: true });
await mkdir(IMG_DIR, { recursive: true });
index = await readJson(DB_FILE, index, (data) => Array.isArray(data.images));
links = await readJson(LINKS_FILE, links, (data) => Array.isArray(data.groups));
theme = await readJson(THEME_FILE, theme, (data) => Array.isArray(data.day) && Array.isArray(data.night));
wall = await readJson(WALL_FILE, wall, (data) => Array.isArray(data.items));
homepage = await readJson(HOME_FILE, homepage, (data) => data.gallery == null || Array.isArray(data.gallery));
await loadUsers();
visits = await readJson(VISITS_FILE, visits, (data) => Array.isArray(data.uv));
visits.pv = Number(visits.pv) || 0;
uvSet = new Set(visits.uv.slice(-VISIT_MAX));

const server = createServer((req, res) => {
	handle(req, res).catch((e) => {
		console.error("[siwu-api]", req.method, req.url, e.message);
		if (!res.headersSent) sendJson(res, e.status || 500, { error: e.status ? e.message : "服务端出错" });
		else res.end();
	});
});
server.listen(PORT, "127.0.0.1", () => {
	console.log(
		`[siwu-api] http://127.0.0.1:${server.address().port}  数据目录 ${DATA_DIR}  用户 ${store.users.length} / 书签 ${links.groups.length} 组 / 图 ${index.images.length} 张`,
	);
});
