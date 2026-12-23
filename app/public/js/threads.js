// #710. The cords and the string of the flag. The server says which threads hang (p[16][11]) and cuts along the
// straight line from the anchor to the hero. Here the same line is drawn in every frame of the thread's life:
// one end stays at the anchor, the other is where the hero is drawn now. A hit never changes the look.
import { P } from './game.js';

export const THREADS = 11;
const SLIDE = .12; // s: a replaced cord hooks onto the new point, a finished one is pulled in
const SLACK = .5; // the string while its owner stands too close to the flag and it cuts nobody
const ART = .5;

const clamp = v => Math.max(0, Math.min(1, v));
const mix = (a, b, k) => a + (b - a) * k;

export class Threads {
	constructor() { this.reset(); }

	reset() {
		this.heroes = new Map(); // pid -> { cords: [thread], string: thread | null, gone: [thread] }
		this.tm = -Infinity;
		this.shown = null;
		this.clock = 0; // time of the moves below: stands on pause and, unlike the drawn time, never steps back
		this.snap = null;
	}

	// Takes in one snapshot. The clock may step back on a bad connection: threads already gone do not return.
	read(game) {
		const { b } = game.view;
		if (b === this.snap) return;
		if (b.tm < this.tm - 1 || game.roundId !== this.round) this.reset();
		this.round = game.roundId;
		if (b.tm < this.tm) return;
		const jump = b.tm - this.tm > 1; // after a break the old picture says nothing about the new one
		this.tm = b.tm;
		this.snap = b;
		const now = this.clock;
		const alive = new Set();
		for (const row of b.p) {
			const pid = row[P.pid], gear = row[P.arsenal], list = gear?.[THREADS];
			if (row[P.st]) continue;
			const old = this.heroes.get(pid);
			if (!list && !old) continue;
			alive.add(pid);
			const was = jump || !old ? { cords: [], string: null, gone: [] } : old;
			const next = { cords: [], string: null, gone: was.gone };
			const fresh = [], left = new Set(was.cords);
			for (let i = 1; i + 1 < (list?.length ?? 0); i += 2) {
				const x = list[i], y = list[i + 1];
				if (next.cords.some(q => q.x === x && q.y === y)) continue;
				let line = was.cords.find(q => q.x === x && q.y === y);
				if (line) left.delete(line);
				else fresh.push(line = { x, y, from: null, at: now });
				next.cords.push(line);
			}
			for (const line of left) {
				const heir = fresh.shift();
				if (heir) heir.from = place(line, now);
				else next.gone.push({ ...place(line, now), at: now });
			}
			if (list?.[0]) {
				const [x, y] = [gear[3], gear[4]], s = was.string;
				next.string = s && s.x === x && s.y === y ? s : { x, y, from: s && place(s, now), at: now, tight: s?.tight ?? +(gear[2] === 2) };
				next.string.on = gear[2] === 2;
			} else if (was.string) next.gone.push({ ...place(was.string, now), at: now, string: true });
			this.heroes.set(pid, next);
		}
		for (const pid of this.heroes.keys()) if (!alive.has(pid)) this.heroes.delete(pid);
	}

	draw(ctx, renderer, game) {
		const { b, tm } = game.view;
		if (!b?.p) return;
		const step = Math.max(0, Math.min(.1, tm - (this.shown ?? tm)));
		this.shown = tm;
		this.clock += step;
		this.read(game);
		if (!this.heroes.size) return;
		const now = this.clock, ease = step / .2;
		// The own threads lie over those of the squad.
		for (const own of [false, true]) for (const [pid, { cords, string, gone }] of this.heroes) {
			if ((pid === game.me) !== own) continue;
			const hero = game.playerPos(pid, { x: 0, y: 0 });
			if (!hero) continue;
			const loud = renderer.squad?.loud(pid) ?? 1;
			for (let i = gone.length; i--;) if (now - gone[i].at >= SLIDE) gone.splice(i, 1);
			for (const q of gone) {
				const k = clamp((now - q.at) / SLIDE);
				rope(ctx, renderer, { x: mix(q.x, hero.x, k), y: mix(q.y, hero.y, k) }, hero, q.string, loud * (q.string ? q.alpha : 1));
			}
			for (const q of cords) rope(ctx, renderer, place(q, now), hero, false, loud, true);
			if (string) {
				// Eased, so that walking along the edge of the circle does not make it blink.
				string.tight = string.on ? Math.min(1, string.tight + ease) : Math.max(0, string.tight - ease);
				rope(ctx, renderer, place(string, now), hero, true, loud * mix(SLACK, 1, string.tight), true);
			}
		}
	}
}

// Where the far end is now.
function place(q, now) {
	const k = q.from ? clamp((now - q.at) / SLIDE) : 1;
	const at = k < 1 ? { x: mix(q.from.x, q.x, k), y: mix(q.from.y, q.y, k) } : { x: q.x, y: q.y };
	if (q.tight !== undefined) at.alpha = mix(SLACK, 1, q.tight);
	return at;
}

const patterns = new WeakMap();
// One cell as an endless strip: tiles drawn one by one leave hairlines between them when the rope turns.
function weave(ctx, sheet, frame) {
	if (!sheet || typeof ctx.createPattern !== 'function') return null;
	let list = patterns.get(sheet);
	if (!list) patterns.set(sheet, list = []);
	if (list[frame]) return list[frame];
	const { cw, ch, img } = sheet;
	let c = null;
	if (typeof OffscreenCanvas === 'function') c = new OffscreenCanvas(cw, ch);
	else if (globalThis.document?.createElement) {
		c = document.createElement('canvas');
		c.width = cw;
		c.height = ch;
	}
	const x = c?.getContext('2d');
	if (!x) return null;
	x.drawImage(img, frame * cw, 0, cw, ch, 0, 0, cw, ch);
	return list[frame] = ctx.createPattern(c, 'repeat-x');
}

function rope(ctx, renderer, from, to, string, alpha, peg = false) {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	const sheets = renderer.sprites?.ready ? renderer.sprites : null;
	const sheet = sheets?.get('thread'), frame = string ? 1 : 0;
	ctx.save();
	ctx.globalAlpha *= alpha;
	if (length > 1) {
		const twist = weave(ctx, sheet, frame);
		if (twist) {
			ctx.save();
			ctx.imageSmoothingEnabled = false;
			ctx.translate(from.x, from.y);
			ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x));
			ctx.scale(ART, ART);
			ctx.translate(0, -sheet.ch / 2);
			ctx.fillStyle = twist;
			ctx.fillRect(0, 0, length / ART, sheet.ch);
			ctx.restore();
		} else {
			// Only until the atlas is loaded.
			for (const [color, width] of [['#151320', 6], [string ? '#2f8548' : '#c99643', 4]]) {
				ctx.strokeStyle = color;
				ctx.lineWidth = width;
				ctx.beginPath();
				ctx.moveTo(from.x, from.y);
				ctx.lineTo(to.x, to.y);
				ctx.stroke();
			}
		}
	}
	const knot = peg && sheets?.get('thread_peg');
	// The rope leaves the knot, the knot is the centre of the cell's upper part.
	if (knot) ctx.drawImage(knot.img, frame * knot.cw, 0, knot.cw, knot.ch, from.x - 16 * ART, from.y - 16 * ART, knot.cw * ART, knot.ch * ART);
	ctx.restore();
}
