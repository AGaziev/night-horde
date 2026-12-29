// #701. Who is dangerous, who is out of the fight and whose move this is.
//   bodies   a harmless enemy keeps its figure in muted night colours and lies under the living ones,
//            cold is seen on the body itself, in a squad a living enemy next to the own hero has a red rim
//   own      the own hero, alone or in a squad, is painted over friendly effects and companions, in a light rim
//   effects  in a squad the moves of the others are quieter than the own ones
// Nothing is hidden. A solo run has the look of the bodies and of enemy shots and the layer of the own hero, not the rest.
import { ST } from '/shared/content.js';
import { flightAt } from './evo-sprites.js';
import { P } from './game.js';

export const RIM_RANGE = 150; // world px around the own hero: those about to bite, not everybody on the way (#705)
export const ALLY = .5; // a move known to be a companion's
export const UNKNOWN = .65; // the snapshot does not name the author
export const DANGER = '#ff4a3d';

// The red of enemy shots. An orange one was lost among the own hammers, rings and fire (#705). The dark edge parts it from them.
const RIM = [255, 58, 48], OWN = [255, 244, 214], EDGE = [24, 6, 10], RIM_WIDTH = 4;
// Shadow, middle and light of a recoloured body. The light and shade of the drawing stay.
const TONES = {
	// Frost climbs from the feet of a slowed enemy, its head and arms stay alive. A frozen one is ice from top to toe.
	muted: { from: [20, 22, 34], to: [104, 108, 132], keep: .3 },
	chill: { from: [8, 36, 104], to: [150, 216, 255], keep: .12, feet: true },
	frozen: { from: [38, 92, 140], to: [226, 250, 255], keep: 0 },
	danger: { from: [70, 8, 14], to: [255, 214, 190], keep: 0, mid: [255, 74, 61] },
};

const mix = (a, b, k) => a + (b - a) * k;

// Frost starts lower on a slowed enemy next to the hero: it still bites (#705).
// The feet are found in every cell of `cw` on its own: a bat flaps up and down its sheet.
export function recolour(p, tone, w = p.length / 4, boots = false, cw = w, flying = false) {
	const { from, to, mid, feet } = TONES[tone];
	// У летающих внизу остаются только лапки или кончик пламени.
	const frostLine = !boots ? .5 : flying ? .58 : .84;
	const tops = [], bottoms = [];
	if (feet) for (let i = 0; i < p.length / 4; i++) {
		if (p[i * 4 + 3] <= 100) continue;
		const y = Math.floor(i / w), cell = Math.floor(i % w / cw);
		tops[cell] ??= y;
		bottoms[cell] = y;
	}
	for (let i = 0; i < p.length; i += 4) {
		if (!p[i + 3]) continue;
		let keep = TONES[tone].keep;
		const x = i / 4 % w, cell = Math.floor(x / cw), top = tops[cell], bottom = bottoms[cell];
		if (bottom > top) {
			const level = (Math.floor(i / 4 / w) - top) / (bottom - top);
			// A ragged edge in blocks of the drawing instead of a smooth gradient.
			if (level < frostLine + ((x >> 2) * 7 % 5) * .035) keep = .85;
		}
		const l = (p[i] * .32 + p[i + 1] * .54 + p[i + 2] * .14) / 255;
		for (let c = 0; c < 3; c++) {
			const v = !mid ? mix(from[c], to[c], l) : l < .5 ? mix(from[c], mid[c], l * 2) : mix(mid[c], to[c], l * 2 - 1);
			p[i + c] = mix(v, p[i + c], keep);
		}
	}
}

// Four art pixels around the figure and a dark one: the field shows a sheet at about half its size, a single one would break up. Every cell on its own, so a neighbour frame gives no stray pixels.
export function outline(p, w, h, cw, ink = RIM) {
	const solid = new Uint8Array(w * h);
	for (let i = 0; i < solid.length; i++) solid[i] = p[i * 4 + 3] > 100 ? 1 : 0;
	for (let pass = 1; pass <= RIM_WIDTH + 1; pass++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = y * w + x, cell = x % cw, has = v => v && v <= pass;
		if (solid[i] || !(cell > 0 && has(solid[i - 1]) || cell < cw - 1 && has(solid[i + 1]) || y > 0 && has(solid[i - w]) || y < h - 1 && has(solid[i + w]))) continue;
		solid[i] = pass + 1;
		p.set(pass > RIM_WIDTH ? EDGE : ink, i * 4);
		p[i * 4 + 3] = 255;
	}
}

function paint(img, cw, tone, rim, pad) {
	const step = cw + 2 * pad, width = img.width / cw * step, height = img.height + 2 * pad;
	const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
	c.width = width;
	c.height = height;
	const x = c.getContext('2d', { willReadFrequently: true });
	if (pad) {
		// У мыши и огонька всего три пикселя поля. Оставляем место всей кромке каждого кадра.
		for (let f = 0; f < img.width / cw; f++)
			x.drawImage(img, f * cw, 0, cw, img.height, f * step + pad, pad, cw, img.height);
	} else x.drawImage(img, 0, 0);
	const data = x.getImageData(0, 0, width, height);
	if (tone) recolour(data.data, tone, width, rim, step, pad > 0);
	if (rim) outline(data.data, width, height, step, rim === 'own' ? OWN : RIM);
	x.putImageData(data, 0, 0);
	return c;
}

const dressed = new WeakMap();
// The same sheet in other colours, made once and kept with it. `rim`: true for whoever bites, 'own' for the own hero.
export function dress(sheet, tone, rim = false) {
	if (!sheet?.img || !tone && !rim) return sheet;
	if (typeof OffscreenCanvas !== 'function' && !globalThis.document?.createElement) return sheet;
	let looks = dressed.get(sheet);
	if (!looks) dressed.set(sheet, looks = {});
	const key = (tone || '') + (rim === 'own' ? '=' : rim ? '+' : '');
	if (looks[key]) return looks[key];
	const pad = rim && (sheet.id === 'bat' || sheet.id === 'wisp') ? RIM_WIDTH + 1 : 0;
	const s = looks[key] = { ...sheet, img: paint(sheet.img, sheet.cw, tone, rim, pad), flip: null };
	if (pad) {
		s.cw += 2 * pad;
		s.ch += 2 * pad;
		s.ax += pad;
		s.ay += pad;
	}
	s.flip = sheet.flip === sheet.img ? s.img : paint(sheet.flip, sheet.cw, tone, rim, pad);
	// A canvas read back by getImageData is uploaded again on every draw, a bitmap is not.
	if (typeof createImageBitmap === 'function') for (const side of ['img', 'flip']) createImageBitmap(s[side]).then(b => { s[side] = b; }, () => {});
	return s;
}

// The copies are painted ahead, a little at a time while the page is idle: a dozen new enemies must not cost a frame.
const LOOKS = [[null, true], ['chill', false], ['chill', true], ['frozen', false], ['muted', false]];
export function warm(sheets, led = [], idle = globalThis.requestIdleCallback ?? (cb => setTimeout(cb, 16))) {
	const queue = [...sheets.filter(Boolean).flatMap(s => LOOKS.map(look => [s, ...look])), ...led.filter(Boolean).map(s => [s, 'muted', false])];
	const step = () => {
		const next = queue.shift();
		if (!next) return;
		dress(...next);
		idle(step);
	};
	idle(step);
}

// Возвращаем состояние на часах показа, пока второй снимок ещё в будущем.
export function hornStateAt(view, id, st) {
	const changes = view.b.hornContacts?.get(id);
	if (!changes || view.t >= 1) return st;
	for (let i = changes.length - 1; i >= 0; i--) {
		const [at, carried] = changes[i];
		if (at <= view.tm) break;
		st = carried ? st & ~ST.hornCarried : st | ST.hornCarried;
	}
	return st;
}

// Only these cannot hurt by touch (evo-puppet.harmless and the frozen check of the room). A stunned or
// trapped enemy stands still and still bites, so it must not look safe.
export const harmless = (st, skin) => !!(skin?.calm || st & (ST.frozen | ST.statue | ST.gold | ST.glass | ST.hornCarried));

// A body carried on a spear is harmless too, but it is the whole point of the move: `vivid` keeps its colours (#760).
export const toneOf = (st, skin) => skin?.calm ? (skin.vivid ? null : 'muted') : st & (ST.gold | ST.glass) ? null : st & (ST.frozen | ST.statue) ? 'frozen' : st & ST.chill ? 'chill' : null;

const NEAR = 130 * 130;
const LANDED = 1.5;
const known = pid => pid !== null && pid !== undefined && pid >= 0;

export class Squad {
	constructor() {
		this.on = false;
		this.me = null;
		this.landed = [];
		this.zones = new Map();
	}

	// Once a frame, after the positions of the heroes are known.
	update(game) {
		const rows = game.view.b?.p ?? [];
		this.game = game;
		this.on = rows.length > 1 && !game.isDirector?.();
		const own = this.on && rows.find(r => r[P.pid] === game.me);
		const pos = own && !own[P.st] && game.playerPos(game.me, { x: 0, y: 0 });
		this.me = pos || null;
		this.airborne = !!(pos && flightAt(game.view, game.me));
		if (!this.on) {
			this.landed.length = 0;
			this.zones.clear();
			return;
		}
		this.heroes = rows.map(r => ({ pid: r[P.pid], at: game.playerPos(r[P.pid], { x: 0, y: 0 }) })).filter(h => h.at);
		const tm = game.view.tm;
		// The clock went back: another run, nothing of the last one counts.
		if (tm < this.tm - 1) {
			this.landed.length = 0;
			this.zones.clear();
		}
		this.tm = tm;
		// Decided once: an effect must not change its strength because a hero has walked by.
		for (const s of game.shots?.values() ?? []) if (s.by === undefined) s.by = known(s.authorPid) ? s.authorPid : known(s.owner) ? s.owner : this.author(s.x, s.y);
		for (const l of game.lobs?.values() ?? []) {
			if (l.by !== undefined) continue;
			l.by = this.author(l.x0, l.y0);
			this.landed.push({ x: l.x1, y: l.y1, by: l.by, end: l.st + l.fuse + LANDED });
		}
		this.landed = this.landed.filter(l => l.end > tm);
		for (const r of game.rings ?? []) if (r.by === undefined) r.by = r.pid ?? this.author(r.x, r.y);
		// A chain goes on from the enemy where the last bolt ended.
		const zaps = game.zaps ?? [];
		for (const z of zaps) {
			if (z.by !== undefined) continue;
			const [x, y] = z.pts, from = zaps.find(o => o !== z && o.by >= 0 && o.by !== null && Math.hypot(o.pts.at(-2) - x, o.pts.at(-1) - y) < 12);
			z.by = from ? from.by : this.author(x, y);
		}
		const z = game.view.b.z ?? [], seen = new Set();
		for (let i = 0; i + 4 <= z.length; i += 4) {
			seen.add(z[i]);
			if (this.zones.has(z[i])) continue;
			const land = this.landed.find(l => (l.x - z[i + 1]) ** 2 + (l.y - z[i + 2]) ** 2 < 60 * 60);
			this.zones.set(z[i], land ? land.by : null);
		}
		for (const id of this.zones.keys()) if (!seen.has(id)) this.zones.delete(id);
	}

	// The hero an effect starts from, null when nobody stands there.
	author(x, y) {
		let by = null, best = NEAR;
		for (const h of this.heroes ?? []) {
			const d = (h.at.x - x) ** 2 + (h.at.y - y) ** 2;
			if (d < best) { best = d; by = h.pid; }
		}
		return by;
	}

	// How loud an effect of this author is drawn.
	loud(by) {
		return !this.on || by === this.game.me ? 1 : by === null || by === undefined ? UNKNOWN : ALLY;
	}

	// Fills and pools of the others: a wide warm patch is taken for danger sooner than a line is.
	fill(by) {
		return this.loud(by) === 1 ? 1 : this.loud(by) * .8;
	}

	// In a pile of plain numbers the first one stays, the rest would only cover the bodies. Decided once for each number.
	thin(numbers) {
		if (!this.on) return;
		for (let i = 0; i < numbers.length; i++) {
			const n = numbers[i];
			if (n.quiet !== undefined) continue;
			n.quiet = !n.mine && numbers.some((o, k) => k < i && !o.quiet && o.t < .5 && Math.abs(o.x - n.x) < 24 && Math.abs(o.y - n.y - (o.t - n.t) * 32) < 13);
		}
	}

	rim(x, y) {
		return !!this.me && !this.airborne && (this.me.x - x) ** 2 + (this.me.y - y) ** 2 < RIM_RANGE * RIM_RANGE;
	}
}
