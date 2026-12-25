import fs from 'node:fs';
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
// «Застава»: let them come, freeze for a moment, then back through the shields into the pursuit.
// `n` walls: a short run away between the stops, the turn comes after the last one.
export const wall = (n = 1) => { let ph = 'lead', t = 0, dir = { x: 1, y: 0 }, up = 0; return v => {
	const c = crowd(v, 320), go = p => { ph = p; t = v.t; }, s = v.t - t, q = v.extra?.[0] || [], still = { x: 0, y: 0 };
	if (ph === 'lead') { if (s > 1.2 && c.n >= 4 && c.d0 > 60 && c.d0 < 190) { up = 0; go('stop'); return still; } return { ...v.walk(), dash: false }; }
	if (ph === 'stop') {
		if (s < .34) return still;
		if (!q.length) { go('lead'); return null; }
		up++;
		const a = q.at(-4) / 100; dir = cardinal(Math.cos(a), Math.sin(a));
		go(up >= n ? 'through' : 'away');
	}
	if (ph === 'away') { if (s < .9) return { x: -dir.x, y: -dir.y }; go('stop'); return still; }
	if (s > .95) go('lead');
	return dir;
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
export const both = () => { const list = [ram(true), answer(3), wall(3)]; let i = 0, t = 0; return v => { if (v.t - t > 5) { i = (i + 1) % list.length; t = v.t; } return list[i](v); }; };
const base = ['teeth', 'spring', 'width', 'edge'];
const film = (cards, mk, ms = 24000, more = {}) => ({ cards: [...base, ...cards], waves: true, hp: 500, at: 165, ...more, async play({ human }) { await human(ms, mk()); } });
// A dense evening ring for the scenes that ask whether anything can still be read.
const pack = (n = 46, hp = 2) => ({ spawn }) => { let q = 77; const r = () => ((q = q * 16807 % 2147483647) / 2147483647); for (let i = 0; i < n; i++) { const a = (r() - .5) * 2.6, d = 190 + 320 * r(); spawn(Math.cos(a) * d, Math.sin(a) * d, ['ghoul', 'skel', 'bat', 'ghoul', 'wisp'][i % 5], hp); } };
const boss = ({ spawn, room }) => { spawn(230, 0, 'ram', 60); for (let i = 0; i < 10; i++) spawn(200 + i % 3 * 40, -160 + i * 36, i % 2 ? 'ghoul' : 'skel', 2); };
// The dash comes back in four seconds instead of twelve, only for a short film.
const often = more => x => { more?.(x); const { room, h } = x, tick = room.tick; room.tick = function (dt) { if (h.dashReadyAt > this.time + 4) h.dashReadyAt = this.time + 4; return tick.call(this, dt); }; };
const A = ['knightAnswer'], R = ['knightRam'];
export const scenes = {
	wall: film(['outpost'], () => wall(1), 18000, { at: 200, hp: 900, setup: pack(40) }), wallRun: film(['outpost'], run),
	avalanche: film(['outpost', 'knightAvalanche'], () => wall(3), 18000, { at: 200, hp: 900, setup: pack(50) }),
	bare: film([], run, 14000),
	// #761, the trial.
	answer: film(A, answer, 18000, { at: 200, hp: 900, setup: pack(40) }), answerRun: film(A, run, 18000, { at: 200, hp: 900, setup: pack(40) }),
	repay: film([...A, 'knightRepay'], answer, 18000, { at: 200, hp: 900, setup: pack(40) }),
	ram: film(R, () => ram(false), 18000, { at: 200, hp: 900, setup: often(pack(50)) }), ramRun: film(R, run, 24000, { at: 200, hp: 900 }),
	onrush: film([...R, 'knightOnrush'], () => ram(true), 18000, { at: 200, hp: 900, setup: often(pack(50)) }),
	late: film(['outpost', 'knightAvalanche', ...A, ...R, 'knightOnrush'], both, 24000, { at: 300, hp: 2500, ally: 'witch', setup: often(pack(60, 3)) }),
	// Staged: one gesture at a time.
	ramStill: { cards: ['teeth', ...R], hp: 900, setup: pack(46, 3), async play({ wait, dash, press }) { await wait(900); await dash('D', 260); await wait(1800); } },
	onrushStill: { cards: ['teeth', ...R, 'knightOnrush'], hp: 900, setup: pack(60, 3), async play({ wait, dash, press }) { await wait(500); await dash('D', 1500); await press('W', 600); await wait(1200); } },
	ramEmpty: { cards: ['teeth', ...R], hp: 900, async play({ wait, dash }) { await wait(500); await dash('A', 260); await wait(1200); } },
	wallStill: { cards: ['teeth', 'outpost'], hp: 900, setup: pack(46, 4), async play({ wait, press }) { await wait(1300); await press('D', 700); await wait(1000); } },
	avalancheStill: { cards: ['teeth', 'outpost', 'knightAvalanche'], hp: 900, setup: pack(60, 4), async play({ wait, press }) { await wait(500); await press('A', 950); await wait(350); await press('A', 950); await wait(350); await press('D', 1300); await wait(900); } },
	repayStill: { cards: ['teeth', ...A, 'knightRepay'], hp: 900, setup: x => { pack(24, 4)(x); for (let i = 0; i < 5; i++) x.spawn(330, -80 + i * 40, 'spitter', 6); }, async play({ wait, press }) { await wait(300); await press('D', 2600); await press('W', 900); await wait(700); } },
	// The worst for the plate, a hail of shots and claws, and the poorest, a single body.
	hailStill: { title: 'Град ударов', cards: ['teeth', ...A, 'knightRepay'], hp: 9000, setup: x => { pack(50, 60)(x); for (let i = 0; i < 45; i++) x.spawn(300 + i % 5 * 34, -170 + Math.floor(i / 5) * 42, 'spitter', 60); }, async play({ wait, press }) { await wait(200); await press('D', 3600); await press('W', 700); await wait(300); } },
	aloneStill: { title: 'Один враг', cards: ['teeth', ...A], hp: 900, setup: ({ spawn }) => { spawn(170, 0, 'ghoul', 90); }, async play({ wait, press }) { await wait(300); await press('D', 2600); await press('W', 700); await wait(400); } },
	answerStill: { cards: ['teeth', ...A], hp: 900, setup: pack(46, 4), async play({ wait, press }) { await wait(300); await press('D', 2300); await press('W', 900); await wait(700); } },
	// For the owner: one move at a time, long smooth runs.
	showWall: { title: 'Застава и Обвал', cards: ['teeth', 'outpost', 'knightAvalanche'], hp: 900, setup: pack(60, 2), async play({ wait, press }) { await wait(400); await press('A', 900); await wait(330); await press('A', 900); await wait(330); await press('D', 1500); await wait(500); } },
	showAnswer: { title: 'Ответный удар и Сполна', cards: ['teeth', ...A, 'knightRepay'], hp: 900, setup: x => { pack(60, 4)(x); for (let i = 0; i < 6; i++) x.spawn(380 + i % 2 * 60, -120 + i * 48, 'spitter', 4); }, async play({ wait, press }) { await wait(200); await press('D', 2500); await press('W', 900); await press('A', 1300); await press('S', 900); await wait(300); } },
	showRam: { title: 'Щитом вперёд и Напролом', cards: ['teeth', ...R, 'knightOnrush'], hp: 900, setup: pack(60, 2), async play({ wait, dash, press }) { await wait(500); await dash('D', 1700); await press('W', 700); await wait(700); } },
	// The same crowd, partner and keys before #761 and after it.
	pair: { cards: ['teeth', ...(fs.existsSync(new URL('../../app/server/evo-knight-wall.js', import.meta.url)) ? ['outpost', 'knightAvalanche', ...A, 'knightRepay', ...R, 'knightOnrush'] : ['outpost', 'knightDoor', 'knightOle', 'knightHares', 'knightSpringboard', 'knightAcrobats'])],
		at: 300, hp: 900, ally: 'witch', setup: pack(70, 3), async play({ wait, press, dash }) { await wait(500); await press('A', 900); await wait(350); await press('D', 2300); await press('W', 900); await dash('A', 1500); await press('S', 800); await wait(400); } },
};
