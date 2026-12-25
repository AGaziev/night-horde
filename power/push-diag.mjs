import { pathToFileURL } from 'node:url';
const A = process.env.APP, imp = p => import(pathToFileURL(A + p).href);
const { Room } = await imp('/server/game.js'), { ordinary } = await imp('/server/evo-common.js'), path = await imp('/server/evo-witch-path.js');
const own = Room.prototype.hurtPlayer, tick = Room.prototype.tick, out = { glides: 0, circles: {}, half: { before: 0, after: 0, late: 0 } }, seen = new WeakSet();
Room.prototype.tick = function (dt) { const r = tick.call(this, dt), m = this.heroes.get(1)?.arsenalState?.witchPath; if (m) for (const q of m.values()) if (!seen.has(q)) { seen.add(q); out.glides++; } return r; };
Room.prototype.hurtPlayer = function (h, dmg, from, ...a) {
	const was = h.taken, r = own.call(this, h, dmg, from, ...a), lost = h.taken - was;
	if (lost > 0 && !/:(shot|blast|aoe)$/.test(from) && !(h.mount?.until > this.time)) {
		const e = this.enemies.filter(e => !e.dead).sort((x, y) => Math.hypot(x.x - h.x, x.y - h.y) - Math.hypot(y.x - h.x, y.y - h.y))[0];
		const q = h.arsenalState?.witchCircle, on = q?.cleared > 0 ? (q.cleared > path.PATH.most ? 'запас кончился' : 'грибы толкают') : 'ещё не толкают';
		const kind = !e ? '?' : ordinary(e, this.time) ? 'рядовой' : 'не рядовой ' + (e.elite ? 'элита' : e.boss || e.bk ? 'босс' : e.champion ? 'чемпион' : e.def.special ? 'особый' : e.def.body ? 'тело' : e.ai ? 'стрелок' : 'прочее');
		const k = on + ' · ' + kind + ' · ' + from; out.circles[k] = (out.circles[k] ?? 0) + lost;
	}
	return r;
};
process.on('exit', () => process.stderr.write('DIAG ' + JSON.stringify(out) + '\n'));
