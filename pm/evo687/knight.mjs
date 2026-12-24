// Fights of the knight for #687. A plausible deck, real waves, eight keys and eyes that open every 180 ms.
const D = Math.hypot;
const crowd = (v, r = 280) => {
	let x = 0, y = 0, d0 = 999, close = 0, n = 0;
	for (const f of v.foes) { const d = D(f.x, f.y) || 1; d0 = Math.min(d0, d); close += d < 65; if (d > r) continue; const w = 1 / (d + 40); x += f.x / d * w; y += f.y / d * w; n++; }
	const l = D(x, y) || 1; return { x: x / l, y: y / l, d0, close, n };
};
const cardinal = (x, y) => (Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) });
// Never read a card: just runs, dashes when touched, now and then stops to look round.
export const run = () => { let i = 0; return v => (++i % 31 < 2 ? { x: 0, y: 0 } : null); };
// «Застава»: let them come, freeze for a moment, run on. With the kick: shoulder into the leaves first.
export const gate = kick => { let ph = 'lead', t = 0, dir; return v => {
	const c = crowd(v), go = p => { ph = p; t = v.t; s = 0; }, g = v.extra?.[0];
	let s = v.t - t;
	if (ph === 'lead') { if (s > 1.5 && c.n >= 3 && c.d0 > 70 && c.d0 < 170) { go('stop'); return { x: 0, y: 0 }; } return null; }
	if (ph === 'stop') { if (g && g[6] === 0 && s > (kick ? .75 : .3) || s > 1) { dir = g ? { x: Math.cos(g[3] / 100), y: Math.sin(g[3] / 100) } : c; go(kick && g ? 'kick' : 'away'); } else return { x: 0, y: 0 }; }
	if (ph === 'kick') { if (s < .42) return dir; go('away'); }
	if (s > (kick ? 1 : 1.6)) { go('lead'); return null; }
	return { x: -dir.x, y: -dir.y };
}; };
// The best of the eight keyboard directions: how many stand in a corridor before him.
const lane = (v, long, half) => { let b = { n: -1 }; for (let i = 0; i < 8; i++) { const x = Math.cos(i * Math.PI / 4), y = Math.sin(i * Math.PI / 4); let n = 0; for (const f of v.foes) { const s = f.x * x + f.y * y; n += s > 20 && s < long && Math.abs(f.y * x - f.x * y) < half; } if (n > b.n) b = { x, y, n }; } return b; };
// «Ответный удар»: straight into the pack, bears a few blows (`want` of them), turns aside to where more of them are.
export const answer = (want = 3) => { let ph = 'lead', t = 0, dir = { x: 1, y: 0 }; return v => {
	const c = crowd(v, 300), s = v.t - t, go = p => { ph = p; t = v.t; }, heat = v.extra?.[1]?.[0] ?? 0;
	if (ph === 'lead') { if (c.n >= 4 && s > .5) { dir = lane(v, 260, 60); go('in'); return dir; } return { ...v.walk(), dash: false }; }
	if (ph === 'in') {
		if (heat < want && s < 3) { if (s > .9) { const l = lane(v, 160, 60); if (l.n > 1 && l.x * dir.x + l.y * dir.y > .6) dir = l; } return dir; }
		let a = 0; for (const f of v.foes) if (D(f.x, f.y) < 220) a += Math.sign(f.y * dir.x - f.x * dir.y);
		const k = a < 0 ? 1 : -1; dir = { x: dir.y * k, y: -dir.x * k }; go('out'); return dir;
	}
	if (s > 1.1) go('lead');
	return dir;
}; };
// «Щитом вперёд»: waits for a full lane and dashes into it. `on`: keeps running straight behind the shield.
export const ram = on => { let ph = 'lead', t = 0, dir; return v => {
	const s = v.t - t, go = p => { ph = p; t = v.t; };
	if (ph === 'lead') { const l = lane(v, 260, 65); if (s > 2.6 && l.n >= 5) { dir = l; go('off'); return { ...dir, dash: true }; } return { ...v.walk(), dash: false }; }
	if (ph === 'off') { if (s < (on ? 1.9 : .35)) return dir; dir = { x: -dir.y, y: dir.x }; go('look'); }
	if (s > (on ? .5 : .9)) go('lead');
	return on ? dir : { x: 0, y: 0 };
}; };
export const both = () => { const list = [ram(true), answer(3)]; let i = 0, t = 0; return v => { if (v.t - t > 5) { i = 1 - i; t = v.t; } return list[i](v); }; };
const base = ['teeth', 'spring', 'width', 'edge'];
const film = (cards, mk, ms = 24000, more = {}) => ({ cards: [...base, ...cards], waves: true, hp: 500, at: 165, ...more, async play({ human }) { await human(ms, mk()); } });
// A dense evening ring for the scenes that ask whether anything can still be read.
const pack = (n = 46, hp = 2) => ({ spawn }) => { let q = 77; const r = () => ((q = q * 16807 % 2147483647) / 2147483647); for (let i = 0; i < n; i++) { const a = (r() - .5) * 2.6, d = 190 + 320 * r(); spawn(Math.cos(a) * d, Math.sin(a) * d, ['ghoul', 'skel', 'bat', 'ghoul', 'wisp'][i % 5], hp); } };
const boss = ({ spawn, room }) => { spawn(230, 0, 'ram', 60); for (let i = 0; i < 10; i++) spawn(200 + i % 3 * 40, -160 + i * 36, i % 2 ? 'ghoul' : 'skel', 2); };
// The dash comes back in four seconds instead of twelve, only for a short film.
const often = more => x => { more?.(x); const { room, h } = x, tick = room.tick; room.tick = function (dt) { if (h.dashReadyAt > this.time + 4) h.dashReadyAt = this.time + 4; return tick.call(this, dt); }; };
const A = ['knightAnswer'], R = ['knightRam'];
export const scenes = {
	gate: film(['outpost'], () => gate(false)), gateRun: film(['outpost'], run),
	bare: film([], run, 14000),
	// #761, the trial.
	answer: film(A, answer, 18000, { at: 200, hp: 900, setup: pack(40) }), answerRun: film(A, run, 18000, { at: 200, hp: 900, setup: pack(40) }),
	repay: film([...A, 'knightRepay'], answer, 18000, { at: 200, hp: 900, setup: pack(40) }),
	ram: film(R, () => ram(false), 18000, { at: 200, hp: 900, setup: often(pack(50)) }), ramRun: film(R, run, 24000, { at: 200, hp: 900 }),
	onrush: film([...R, 'knightOnrush'], () => ram(true), 18000, { at: 200, hp: 900, setup: often(pack(50)) }),
	late: film([...A, ...R, 'knightOnrush'], both, 24000, { at: 300, hp: 2500, ally: 'witch', setup: often(pack(60, 3)) }),
	// Staged: one gesture at a time.
	ramStill: { cards: ['teeth', ...R], hp: 900, setup: pack(46, 3), async play({ wait, dash, press }) { await wait(900); await dash('D', 260); await wait(1800); } },
	onrushStill: { cards: ['teeth', ...R, 'knightOnrush'], hp: 900, setup: pack(60, 3), async play({ wait, dash, press }) { await wait(500); await dash('D', 1500); await press('W', 600); await wait(1200); } },
	ramEmpty: { cards: ['teeth', ...R], hp: 900, async play({ wait, dash }) { await wait(500); await dash('A', 260); await wait(1200); } },
	answerStill: { cards: ['teeth', ...A], hp: 900, setup: pack(46, 4), async play({ wait, press }) { await wait(300); await press('D', 2300); await press('W', 900); await wait(700); } },
};
