/**
 * 主页的滚动叙事 + 第二屏/第三屏的交互。
 *
 * 滚动：首屏文字在既有的「随滚上移 + 淡出」之上再轻轻下沉、缩一点，叠出两层视差；
 * 照片墙比一屏宽时整段钉住，下滚让它连续往左移 —— 不是一页一页跳，中间没有空档。
 * 点击：四块 bento 卡点开一块，它浮到主位、其余三块缩到下面一行（GSAP Flip）。
 *
 * 只在首页加载：gsap 走动态 import，内页不为它付体积。
 * 换页时 Swup 换的是新节点，所以每次 page-load 都重建 context，
 * 离开首页立刻 revert，避免 ScrollTrigger 越积越多。
 */
let context: { revert: () => void } | null = null;
let generation = 0;
let coverTimer = 0;
let stackTimer = 0;
let shotIds: string[] = [];
let shotCursor = 0;

type WallItem = { image?: string; caption?: string; text?: string };
type WallConfig = { note: string; sign: string; items: WallItem[] };
/** 相册接口回来的每条记录，bento 的照片牌要用它的尺寸 / 文件名 / 日期 */
type AlbumImage = {
	id: string;
	name?: string;
	album?: string;
	width?: number;
	height?: number;
	createdAt?: string;
};

/** 当前墙上贴的东西，resize 时直接重排，不用重新取接口 */
let wallItems: WallItem[] = [];

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function kill(): void {
	context?.revert();
	context = null;
	clearInterval(coverTimer);
	coverTimer = 0;
	clearInterval(stackTimer);
	stackTimer = 0;
}

/** 每次换页后调用一次：首页重建，其它页清掉 */
export function syncHomeScroll(): void {
	if (
		!document.body.classList.contains("is-home") ||
		!document.querySelector(".siwu-wall") ||
		prefersReducedMotion()
	) {
		kill();
		return;
	}
	void build();
}

// 窗口宽度变了（转屏 / 拖窗口）要按新尺寸重排，不然照片还按旧列宽摆着
let resizeTimer = 0;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
	if (Math.abs(window.innerWidth - lastWidth) < 60) return;
	lastWidth = window.innerWidth;
	clearTimeout(resizeTimer);
	resizeTimer = window.setTimeout(() => syncHomeScroll(), 350);
});

async function getJson<T>(url: string): Promise<T | null> {
	try {
		const res = await fetch(url);
		return res.ok ? ((await res.json()) as T) : null;
	} catch {
		return null;
	}
}

function photoUrl(id: string, size = "small"): string {
	return `/api/siwu/images/${id}?size=${size}`;
}

/**
 * 贴哪儿：竖着排成两列（东西多就三列），横向按需要长出屏幕 —— 一条连续的墙，
 * 不分页。列宽由「一屏看几列」决定，照片只占列宽的六成，所以只有边角会碰到，
 * 不会叠在一起。
 */
const JITTER_SEED: Array<{ x: number; y: number; r: number; s: number }> = [
	{ x: -0.2, y: -0.24, r: -5, s: 1 },
	{ x: 0.22, y: 0.18, r: 3.5, s: 0.94 },
	{ x: -0.16, y: 0.26, r: -2.5, s: 1.04 },
	{ x: 0.26, y: -0.18, r: 4.5, s: 0.97 },
	{ x: -0.26, y: -0.06, r: -4, s: 1.02 },
	{ x: 0.1, y: 0.28, r: 2.5, s: 0.92 },
	{ x: -0.08, y: -0.3, r: -3, s: 1.06 },
	{ x: 0.28, y: 0.06, r: 5, s: 0.95 },
];

/** 一屏横向露出几列：3.4 让下一列露一角，暗示还能往下翻 */
const VISIBLE_COLS = 3.4;

/**
 * 照片墙：照片和手写卡片按后台的顺序混着贴。返回贴了几张，layoutWall 用它决定要不要横向翻。
 */
function renderWall(config: WallConfig | null, fallbackIds: string[]): void {
	const track = document.querySelector<HTMLElement>("[data-wall-track]");
	const stage = document.querySelector<HTMLElement>(".siwu-wall__stage");
	if (!track || !stage) return;

	const items: WallItem[] = [];
	if (config?.note) {
		// 手写便签排在最前，落款跟着它走
		items.push({ text: config.note, caption: config.sign });
	}
	for (const item of config?.items || []) {
		if (item?.text || item?.image) items.push(item);
	}
	if (!items.length) {
		for (const id of fallbackIds.slice(0, 5)) items.push({ image: id });
	}
	wallItems = items;
	track.innerHTML = "";
	if (!items.length) return;

	const width = stage.clientWidth;
	const height = stage.clientHeight;
	// 一屏大约看三张半；东西多就多排一行，宁可竖着挤也不要横着排成一条长龙
	const colW = width / VISIBLE_COLS;
	const padY = height * 0.07;
	const usable = height - padY * 2;
	const rows = 2;
	const bandH = usable / rows;
	// 高度压到行距的 86% 以内，行与行之间才留得出缝
	const photoW = Math.min(
		colW * 0.62,
		((bandH * 0.86 - 34) / 0.75) * 0.96,
		420,
	);
	const noteW = Math.min(photoW * 0.86, 400);
	const step = photoW * 1.12 + 12;
	const perRow = Math.ceil(items.length / rows);

	const canvas = document.createElement("div");
	canvas.className = "siwu-wall__canvas";
	canvas.style.setProperty(
		"--canvas-w",
		`${perRow * step + step * 0.5 + colW * 0.2}px`,
	);

	items.forEach((item, index) => {
		const row = index % rows;
		const col = Math.floor(index / rows);
		const jitter = JITTER_SEED[index % JITTER_SEED.length];
		// 每一行整体再挪 step/rows：三行之间横向也互相错开，
		// 不会出现「第 1 行和第 3 行同一竖排」这种对齐
		const x =
			col * step + (row * step) / rows + step * 0.35 + jitter.x * step * 0.03;
		// 一条正弦基线 + 一点点随机：整排不会落在同一条水平线上
		const wave = Math.sin(col * 1.9 + row * 1.3) * bandH * 0.09;
		const y = padY + row * bandH + bandH / 2 + wave + jitter.y * bandH * 0.06;
		const slot = { x, y, r: jitter.r, s: jitter.s };
		canvas.appendChild(
			item.text ? buildNote(item, slot, noteW) : buildPrint(item, slot, photoW),
		);
	});

	track.appendChild(canvas);
	track.dataset.count = String(items.length);
}

type Slot = { x: number; y: number; r: number; s: number };

function place(el: HTMLElement, slot: Slot, width: number): void {
	el.style.setProperty("--x", `${slot.x}px`);
	el.style.setProperty("--y", `${slot.y}px`);
	el.style.setProperty("--r", `${slot.r}deg`);
	el.style.setProperty("--w", `${width * slot.s}px`);
}

function buildPrint(item: WallItem, slot: Slot, width: number): HTMLElement {
	const figure = document.createElement("figure");
	figure.className = "siwu-wall__print";

	const paper = document.createElement("span");
	paper.className = "siwu-wall__paper";
	const photo = document.createElement("span");
	photo.className = "siwu-wall__photo";
	const img = document.createElement("img");
	img.loading = "lazy";
	img.decoding = "async";
	img.alt = "";
	img.src = photoUrl(item.image || "");
	photo.appendChild(img);
	paper.appendChild(photo);

	const cap = document.createElement("figcaption");
	cap.className = "siwu-wall__cap";
	cap.textContent = item.caption || "";

	figure.append(paper, cap);
	place(figure, slot, width);
	return figure;
}

function buildNote(item: WallItem, slot: Slot, width: number): HTMLElement {
	const note = document.createElement("div");
	note.className = "siwu-wall__note";
	const hand = document.createElement("p");
	hand.className = "siwu-wall__hand";
	hand.textContent = item.text || "";
	note.appendChild(hand);
	// 便签的 caption 位置用来放落款
	if (item.caption) {
		const sign = document.createElement("p");
		sign.className = "siwu-wall__sign";
		sign.textContent = item.caption;
		note.appendChild(sign);
	}
	place(note, slot, width);
	return note;
}

/** 墙比一屏宽：整段拉到「一屏 + 溢出的那截」，滚多少就横移多少，中间不分段 */
function layoutWall(gsap: typeof import("gsap").gsap): void {
	const section = document.querySelector<HTMLElement>("[data-wall]");
	const stage = section?.querySelector<HTMLElement>(".siwu-wall__stage");
	const canvas = section?.querySelector<HTMLElement>(".siwu-wall__canvas");
	if (!section || !stage || !canvas) return;
	// 手机上是一列，手指翻页，不用钉
	if (window.matchMedia("(max-width: 900px)").matches) return;

	const overflow = Math.max(0, canvas.offsetWidth - stage.clientWidth);
	if (overflow < 40) {
		section.style.height = "100vh";
		return;
	}
	section.style.height = `${window.innerHeight + overflow}px`;
	gsap.fromTo(
		canvas,
		{ x: 0 },
		{
			x: -overflow,
			ease: "none",
			scrollTrigger: {
				trigger: section,
				start: "top top",
				end: "bottom bottom",
				scrub: true,
				invalidateOnRefresh: true,
			},
		},
	);
}

/** 相册最新几张：bento 那把照片用（窄条，640 那张就够）。
    头五张进那把「照片堆」，剩下的铺到右栏的接触印相表里 */
function fillBento(images: AlbumImage[]): void {
	const ids = images.map((item) => item.id);
	shotIds = ids;
	shotCursor = Math.min(5, Math.max(ids.length - 1, 0));
	document
		.querySelectorAll<HTMLElement>(".siwu-shots__shot")
		.forEach((slot, index) => {
			if (!ids.length || slot.querySelector("img")) return;
			const img = document.createElement("img");
			img.loading = "lazy";
			img.decoding = "async";
			img.alt = "";
			img.src = photoUrl(ids[index % ids.length], "thumb");
			slot.appendChild(img);
		});

	const grid = document.querySelector<HTMLElement>("[data-sheet-grid]");
	if (!grid) return;
	const rest = ids.slice(5);
	// 铺两排就够，再多右栏放不下 —— 剩下的交给「看全部」
	grid.replaceChildren(
		...rest.slice(0, 8).map((id) => {
			const link = document.createElement("a");
			link.href = "/album/";
			const img = document.createElement("img");
			img.loading = "lazy";
			img.decoding = "async";
			img.alt = "";
			img.src = photoUrl(id, "thumb");
			link.appendChild(img);
			return link;
		}),
	);
	const count = document.querySelector<HTMLElement>("[data-sheet-n]");
	if (count) count.textContent = `${rest.length} 张`;
}

/** 换到后面的那张顺手换成下一张照片 —— 等于一直往后翻，而不是五张来回倒 */
function refreshShot(shot: HTMLElement): void {
	const img = shot.querySelector<HTMLImageElement>("img");
	if (!img || shotIds.length <= 5) return;
	shotCursor = (shotCursor + 1) % shotIds.length;
	img.src = photoUrl(shotIds[shotCursor], "thumb");
}

/** 数据卡的柱子：按最大值换算高度（相册那根要等接口回来才知道） */

async function build(): Promise<void> {
	const token = ++generation;
	const [gsapModule, stModule, flipModule, album, wall, visits] =
		await Promise.all([
			import("gsap"),
			import("gsap/ScrollTrigger"),
			import("gsap/Flip"),
			getJson<{ total: number; images: AlbumImage[] }>(
				"/api/siwu/images?limit=20",
			),
			getJson<WallConfig>("/api/siwu/wall"),
			getJson<{ uv: number; pv: number }>("/api/siwu/visits"),
		]);
	// 等模块的这几帧里又切页/重入了一次，这一次作废
	if (token !== generation) return;
	if (!document.body.classList.contains("is-home")) return;

	const gsap = gsapModule.gsap;
	const ScrollTrigger = stModule.default;
	const Flip = flipModule.Flip;
	gsap.registerPlugin(ScrollTrigger, Flip);
	// 手机地址栏收起会改视口高度，不处理的话 ScrollTrigger 会跳一下
	ScrollTrigger.config({ ignoreMobileResize: true });

	const ids = (album?.images || []).map((item) => item.id);
	// 相册张数在相册卡的提示里；数据卡的相册 / 访客 / 访问量都走 data-live
	const albumTotal = album?.total;
	if (albumTotal) {
		document
			.querySelectorAll<HTMLElement>("[data-album-count]")
			.forEach((el) => {
				el.textContent = String(albumTotal);
			});
	}
	// 上万了就写成 1.2k：读数窗只有一行宽，五位数字会顶出去
	const compact = (n: number): string =>
		n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);
	const live: Record<string, string> = {
		album: albumTotal ? String(albumTotal) : "",
		uv: visits ? compact(visits.uv) : "",
		pv: visits ? compact(visits.pv) : "",
	};
	document.querySelectorAll<HTMLElement>("[data-live]").forEach((el) => {
		const value = live[el.dataset.live ?? ""];
		if (value) el.textContent = value;
	});

	renderWall(wall, ids);
	fillBento(album?.images || []);

	kill();
	context = gsap.context(() => {
		gsap.to(".siwu-hero__main", {
			y: 56,
			scale: 0.98,
			ease: "none",
			scrollTrigger: { start: 0, end: () => window.innerHeight, scrub: 0.4 },
		});

		layoutWall(gsap);
		bootBento(gsap, Flip);
		// 放在墙的高度定下来之后再建：不然 ScrollTrigger 量的是旧位置
		bootBentoIntro();
		bootCoverDeck();
		bootShotStack();
		bootStatStack();
		bootContactOrbit();
	}, document.body);
	// 字体（尤其是手写体）落下来后行高会变，重新量一次
	void document.fonts.ready.then(() => ScrollTrigger.refresh());
}

/**
 * 第三屏进场：滚到这一屏时给整块加 .is-in，剩下的错开动画全在 CSS 里。
 * 好处是没加这个类之前卡就是正常样子 —— 不会因为触发器没跑而一直隐身。
 */
function bootBentoIntro(): void {
	const bento = document.querySelector<HTMLElement>("[data-bento]");
	if (!bento) return;
	// 已经在视口里（比如直接 #第三屏 进来）就立刻放
	const io = new IntersectionObserver(
		(entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return;
			bento.classList.add("is-in");
			io.disconnect();
		},
		{ rootMargin: "0px 0px -12% 0px" },
	);
	io.observe(bento);
}

/**
 * 文章封面轮流翻：每 4.6s 换一张到最上面；悬停右边某篇时直接把它的封面翻上来。
 * --i 决定位置和层级，卡片往上翻的那步全交给 CSS 的 transition。
 */
function bootCoverDeck(): void {
	const deck = document.querySelector<HTMLElement>(".siwu-cover");
	const sheets = Array.from(
		deck?.querySelectorAll<HTMLElement>(".siwu-cover__sheet") ?? [],
	);
	const n = sheets.length;
	if (!deck || n < 2) return;
	let turn = 0;

	const place = (top: number): void => {
		turn = top;
		sheets.forEach((sheet, index) => {
			const pos = (index - top + n) % n;
			sheet.style.setProperty("--i", String(pos));
			sheet.classList.toggle("is-top", pos === 0);
		});
	};
	const start = (): void => {
		if (coverTimer) return;
		coverTimer = window.setInterval(() => place((turn + 1) % n), 4600);
	};
	start();

	const card = deck.closest<HTMLElement>(".siwu-bento__card");
	// 触屏没有悬停：在那儿接住 pointerenter 会让轮播停死
	if (!card || !window.matchMedia("(hover: hover)").matches) return;
	for (const row of card.querySelectorAll<HTMLElement>(
		".siwu-fold__list a[data-post]",
	)) {
		row.addEventListener("pointerenter", () => {
			const index = sheets.findIndex(
				(sheet) => sheet.dataset.post === row.dataset.post,
			);
			if (index >= 0) place(index);
		});
	}
	// 手在卡上时先不轮播，免得刚翻上来就被换走
	card.addEventListener("pointerenter", () => {
		clearInterval(coverTimer);
		coverTimer = 0;
	});
	card.addEventListener("pointerleave", start);
}

/**
 * 相册那把照片：自己转圈（和文章封面一个节奏），展开之后最上面那张能抓 ——
 * 拖出去超过阈值或快甩一把就翻到后面，点一下也翻；换到后面的那张顺手换下一张照片，
 * 于是这把照片能一直往下翻。翻牌的动效还是 --i 那一套，只是这次用手推。
 */
function bootShotStack(): void {
	const stack = document.querySelector<HTMLElement>(".siwu-shots");
	const shots = Array.from(
		stack?.querySelectorAll<HTMLElement>(".siwu-shots__shot") ?? [],
	);
	const n = shots.length;
	const card = stack?.closest<HTMLElement>(".siwu-bento__card");
	if (!stack || !card || n < 2) return;

	let turn = 0;
	let dragHold = 0;
	let drag: {
		el: HTMLElement;
		id: number;
		x: number;
		y: number;
		moved: boolean;
		samples: Array<[number, number, number]>;
	} | null = null;

	const place = (top: number): void => {
		turn = top;
		shots.forEach((shot, index) => {
			const pos = (index - top + n) % n;
			shot.style.setProperty("--i", String(pos));
			shot.classList.toggle("is-top", pos === 0);
			// 刚沉到最底那张，等它看不见了再换照片
			if (pos === n - 1) window.setTimeout(() => refreshShot(shot), 420);
		});
	};
	const start = (): void => {
		if (stackTimer) return;
		stackTimer = window.setInterval(() => {
			if (drag) return;
			place((turn + 1) % n);
		}, 4600);
	};
	const pause = (): void => {
		clearInterval(stackTimer);
		stackTimer = 0;
	};
	start();
	stack.addEventListener("pointerenter", pause);
	stack.addEventListener("pointerleave", start);

	/** 甩出去：沿手的方向飞到看不见，落位时已经排到最后，再淡回来 */
	const fling = (shot: HTMLElement, dx: number, dy: number): void => {
		const len = Math.hypot(dx, dy) || 1;
		const reach = Math.max(stack.clientWidth, stack.clientHeight) * 1.15 + 40;
		const deg = Math.max(-18, Math.min(18, dx / 14));
		shot.style.transition =
			"transform 0.34s cubic-bezier(0.35, 0, 0.55, 1), opacity 0.3s ease";
		shot.style.transform = `translate(${(dx / len) * reach}px, ${
			(dy / len) * reach
		}px) rotate(${deg}deg)`;
		shot.style.opacity = "0";
		window.setTimeout(() => {
			shot.style.transition = "opacity 0.3s ease";
			shot.style.transform = "";
			shot.classList.remove("is-drag");
			place((turn + 1) % n);
			requestAnimationFrame(() => {
				shot.style.opacity = "";
				window.setTimeout(() => {
					shot.style.transition = "";
				}, 320);
			});
		}, 340);
	};

	/** 没甩出去：松手回到原位 */
	const settle = (shot: HTMLElement): void => {
		shot.style.transition = "transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)";
		shot.style.transform = "";
		shot.classList.remove("is-drag");
		window.setTimeout(() => {
			shot.style.transition = "";
		}, 520);
	};

	const onMove = (event: PointerEvent): void => {
		if (!drag || event.pointerId !== drag.id) return;
		const dx = event.clientX - drag.x;
		const dy = event.clientY - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 6) return;
		if (!drag.moved) {
			drag.moved = true;
			drag.el.classList.add("is-drag");
			pause();
		}
		drag.el.style.transition = "none";
		drag.el.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(
			-12,
			Math.min(12, dx / 26),
		)}deg) scale(1.02)`;
		drag.samples.push([event.clientX, event.clientY, event.timeStamp]);
		if (drag.samples.length > 8) drag.samples.shift();
	};

	/** 拖过之后那一下 click 当成「拖动的一部分」，别让卡收起来（手机上尤其容易误触） */
	const holdClick = (): void => {
		card.dataset.dragged = "1";
		window.clearTimeout(dragHold);
		dragHold = window.setTimeout(() => {
			delete card.dataset.dragged;
		}, 400);
	};

	/** 指针被系统收走（触屏滚动抢走、来电之类）：归位，不算翻页 */
	const onCancel = (event: PointerEvent): void => {
		if (!drag || event.pointerId !== drag.id) return;
		const current = drag;
		drag = null;
		window.removeEventListener("pointermove", onMove);
		window.removeEventListener("pointerup", onUp);
		window.removeEventListener("pointercancel", onCancel);
		settle(current.el);
		if (current.moved) holdClick();
		start();
	};

	const onUp = (event: PointerEvent): void => {
		if (!drag || event.pointerId !== drag.id) return;
		const current = drag;
		drag = null;
		window.removeEventListener("pointermove", onMove);
		window.removeEventListener("pointerup", onUp);
		window.removeEventListener("pointercancel", onCancel);
		try {
			current.el.releasePointerCapture(current.id);
		} catch {
			// 指针已经没了，忽略
		}
		const dx = event.clientX - current.x;
		const dy = event.clientY - current.y;
		if (!current.moved) {
			// 点一下：往右下甩走，算是「翻开下一张」
			fling(current.el, 220, 90);
			start();
			return;
		}
		const recent = current.samples.filter(
			(sample) => event.timeStamp - sample[2] <= 100,
		);
		const first = recent[0];
		const last = recent[recent.length - 1];
		const speed =
			first && last && last[2] > first[2]
				? (Math.hypot(last[0] - first[0], last[1] - first[1]) /
						(last[2] - first[2])) *
					1000
				: 0;
		const flick = speed > 650 && dx * dx + dy * dy > 256;
		if (Math.hypot(dx, dy) > 70 || flick) fling(current.el, dx, dy);
		else settle(current.el);
		holdClick();
		start();
	};

	stack.addEventListener("pointerdown", (event) => {
		// 收纳状态下整张卡就是一个开关，别跟展开抢：只有展开了才能抓照片
		if (event.button !== 0 || drag || !card.classList.contains("is-open"))
			return;
		const shot = (event.target as HTMLElement | null)?.closest<HTMLElement>(
			".siwu-shots__shot",
		);
		if (!shot || !shot.classList.contains("is-top")) return;
		// 触屏上 preventDefault 会把竖向滚动一起吞掉，只在鼠标下挡掉拖图
		if (event.pointerType === "mouse") event.preventDefault();
		drag = {
			el: shot,
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			moved: false,
			samples: [[event.clientX, event.clientY, event.timeStamp]],
		};
		try {
			shot.setPointerCapture(event.pointerId);
		} catch {
			// 某些指针类型不支持捕获，退回 window 监听
		}
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onCancel);
	});
	// 点照片不该顺带把整张卡收起来
	stack.addEventListener("click", (event) => event.stopPropagation());
	// 初始状态：最上面那张先标出来，右边的照片牌才有东西可显示
	place(0);
}

/**
 * 联系方式那张：左边卫星和右边那把飘着的按钮是同一批下标 ——
 * 指到哪颗，对应的按钮亮起来。按钮还会被鼠标吸过去一点（磁吸），
 * 没人在旁边的时候就自己慢慢上下浮（浮动在 CSS 里）。
 */
function bootContactOrbit(): void {
	const orbit = document.querySelector<HTMLElement>("[data-orbit]");
	const card = orbit?.closest<HTMLElement>(".siwu-bento__card");
	if (!orbit || !card) return;
	const faces = Array.from(
		orbit.querySelectorAll<HTMLElement>("[data-orbit-face]"),
	);
	const rows = Array.from(
		card.querySelectorAll<HTMLElement>("[data-orbit-row]"),
	);
	if (!faces.length || !rows.length) return;

	const mark = (index: number): void => {
		const key = String(index);
		for (const face of faces) {
			face.toggleAttribute("data-on", face.dataset.orbitFace === key);
		}
		for (const row of rows) {
			row.toggleAttribute("data-on", row.dataset.orbitRow === key);
		}
	};

	card.addEventListener("pointerover", (event) => {
		const hit = (event.target as Element | null)?.closest<HTMLElement>(
			"[data-orbit-face], [data-orbit-row]",
		);
		if (!hit) return;
		const index = Number(hit.dataset.orbitFace ?? hit.dataset.orbitRow);
		if (!Number.isNaN(index)) mark(index);
	});

	/* ---- 磁吸：鼠标在哪，那颗按钮就往那个方向让一点。
	    半径内按距离衰减，越近吸得越多；离开面板归位 ---- */
	const float = card.querySelector<HTMLElement>("[data-float]");
	const slots = Array.from(
		float?.querySelectorAll<HTMLElement>("[data-float-slot]") ?? [],
	);
	if (float && slots.length) {
		const REACH = 210;
		let frame = 0;
		let pointer: { x: number; y: number } | null = null;

		const pull = (): void => {
			frame = 0;
			if (!pointer) return;
			for (const slot of slots) {
				const box = slot.getBoundingClientRect();
				const dx = pointer.x - (box.x + box.width / 2);
				const dy = pointer.y - (box.y + box.height / 2);
				const gap = Math.hypot(dx, dy);
				const near = Math.max(0, 1 - gap / REACH) ** 2;
				slot.style.setProperty("--tx", `${(dx * near * 0.3).toFixed(1)}px`);
				slot.style.setProperty("--ty", `${(dy * near * 0.3).toFixed(1)}px`);
			}
		};

		// 监听挂在整张卡上：纸面不吃指针，但事件照样冒泡上来 ——
		// 鼠标在卡里任何地方动，这把这把按钮都会往那边让一点
		card.addEventListener("pointermove", (event) => {
			pointer = { x: event.clientX, y: event.clientY };
			if (!frame) frame = requestAnimationFrame(pull);
		});
		card.addEventListener("pointerleave", () => {
			pointer = null;
			for (const slot of slots) {
				slot.style.setProperty("--tx", "0px");
				slot.style.setProperty("--ty", "0px");
			}
		});
	}

	// 默认亮第一条，跟数据卡一样先有个选中的样子
	mark(0);
}

/**
 * 数据卡那把等距层叠：指到哪层，右边读数就滑到哪条、展开态对应的那一格亮起来。
 * 缩略态没人碰时自己往下走一圈 —— 不然六层里有五层永远见不到。
 */
function bootStatStack(): void {
	const stack = document.querySelector<HTMLElement>("[data-stat-stack]");
	const card = stack?.closest<HTMLElement>(".siwu-bento__card");
	const readout = stack?.querySelector<HTMLElement>("[data-stat-readout]");
	if (!stack || !card || !readout) return;
	const layers = Array.from(
		stack.querySelectorAll<SVGGElement>("[data-stat-index]"),
	);
	const cards = Array.from(
		document.querySelectorAll<HTMLElement>("[data-stat-card]"),
	);
	if (layers.length < 2) return;

	let active = 0;
	let held = false;
	let timer = 0;

	const mark = (index: number): void => {
		active = index;
		readout.style.setProperty("--active", String(index));
		const key = String(index);
		for (const layer of layers) {
			layer.toggleAttribute("data-on", layer.dataset.statIndex === key);
		}
		for (const item of cards) {
			item.toggleAttribute("data-on", item.dataset.statCard === key);
		}
	};

	const stop = (): void => {
		window.clearInterval(timer);
		timer = 0;
	};
	const start = (): void => {
		stop();
		if (prefersReducedMotion()) return;
		timer = window.setInterval(() => {
			// 摊开时六格全在，换层只会让人看不出在选哪层
			if (held || card.classList.contains("is-open")) return;
			mark((active + 1) % layers.length);
		}, 3400);
	};

	// 层是 SVG <g>，和展开态的六格共用一个委托入口
	card.addEventListener("pointerover", (event) => {
		const hit = (event.target as Element | null)?.closest<HTMLElement>(
			"[data-stat-index], [data-stat-card]",
		);
		if (!hit) return;
		const index = Number(hit.dataset.statIndex ?? hit.dataset.statCard);
		if (Number.isNaN(index)) return;
		held = true;
		mark(index);
	});
	// 抬层会让热区从指针下面移走：还留在卡里就不算移开
	card.addEventListener("pointerleave", () => {
		held = false;
		start();
	});
	start();
}

/** bento：整块点开 → 换栅格 → Flip 补中间那步 → 细节晚半拍淡入 */
function bootBento(
	_gsap: typeof import("gsap").gsap,
	Flip: typeof import("gsap/Flip").Flip,
): void {
	const root = document.querySelector<HTMLElement>("[data-bento]");
	if (!root) return;
	const cards = Array.from(
		root.querySelectorAll<HTMLElement>(".siwu-bento__card"),
	);
	let open = "";
	let flip: { kill: () => void } | null = null;

	const apply = (id: string): void => {
		open = id;
		if (id) root.dataset.open = id;
		else delete root.dataset.open;
		for (const card of cards) {
			const on = card.dataset.card === id;
			card.classList.toggle("is-open", on);
			card
				.querySelector(".siwu-bento__hit")
				?.setAttribute("aria-expanded", String(on));
		}
	};

	const toggle = (id: string): void => {
		const next = open === id ? "" : id;
		if (prefersReducedMotion()) {
			apply(next);
			return;
		}
		// 读旧位置 → 改栅格 → 从旧位置补回来，等价于共享元素转场
		const state = Flip.getState(cards);
		apply(next);
		flip?.kill();
		flip = Flip.from(state, {
			duration: 0.55,
			ease: "power2.inOut",
			absolute: true,
		});
	};

	root.addEventListener("click", (event) => {
		const target = event.target as HTMLElement | null;
		if (!target) return;
		// 展开态里的链接照常跳，不当作收起
		if (target.closest("a")) return;
		// 数据卡那六格、联系那五行本身不是开关：点它们是「看这一项」，别把卡收了
		if (target.closest(".siwu-tiles, .siwu-float")) return;
		// 气泡自己的开合只动气泡，整张卡不收
		const head = target.closest<HTMLElement>(".siwu-fold__head");
		if (head) {
			const fold = head.closest<HTMLElement>(".siwu-fold");
			if (!fold) return;
			const closed = fold.classList.toggle("is-closed");
			head.setAttribute("aria-expanded", String(!closed));
			return;
		}
		const card = target.closest<HTMLElement>(".siwu-bento__card");
		if (!card) return;
		// 刚拖过照片：那一下 click 是拖动带出来的，不当作开合
		if (card.dataset.dragged) return;
		toggle(card.dataset.card || "");
	});
}
