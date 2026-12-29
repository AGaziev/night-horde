import { disableEvents } from './test-support/events.js';
// #231 wave 1: «Громовые вешки», «Ночной ловчий», «Ледяная крепость», «Огненный рывок». node server/duo-wave1-test.js
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { requestDash, mobilitySnapshot } from './mobility.js';
import { TICK_HZ, SNAPSHOT_HZ, ENEMIES, enemyHpScale, DUOS, DUO_IDS, DUO_BY_PAIR, duoKey, duoPulls, ST, poleArcs } from '../public/shared/content.js';
import { DASH } from '../public/shared/mobility.js';

const dt = 1 / TICK_HZ;
const sent = [];

function room(players = 1) {
	const r = new Room('W1', (pid, msg) => sent.push([pid, msg]));
	for (let p = 1; p <= players; p++) r.addPlayer(p, 'P' + p, 'knight');
	r.start();
	r.enemies.length = 0;
	r.time = 100;
	r.spawn = () => {};
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = [];
	r.bossAt = [];
	disableEvents(r);
	for (const h of r.heroes.values()) {
		h.hp = h.maxHp = 1e9;
		h.weapons = new Map();
		h.x = h.y = 0;
	}
	return { r, h: r.heroes.get(1) };
}
function foe(r, x, y, hp = 1e6, type = 'ghoul') {
	const h = r.heroes.get(1);
	const e = r.spawnEnemy(type, [h], 1);
	e.x = x; e.y = y;
	e.hp = e.maxHp = hp;
	e.speed = 0; e.dmg = 0;
	return e;
}
const give = (h, id, lvl = 1, partLvl = 4) => h.weapons.set(id, { lvl, t: 0, parts: DUOS[id].parts.map(p => ({ id: p, lvl: partLvl, t: 0 })) });
const ticks = (r, secs, each) => { for (let i = 0; i < secs * TICK_HZ; i++) { r.tick(dt); each?.(i); } };

// --- content: four duos with three levels, their pairs, the state bits ---
for (const [id, parts] of [['thundermarks', ['spear', 'lightning']], ['nighthunter', ['sickle', 'traps']],
	['icefortress', ['orbit', 'frost']], ['firestep', ['whip', 'trail']]]) {
	assert.deepEqual(DUOS[id].parts, parts, id);
	assert.equal(DUO_BY_PAIR[duoKey(...parts)], id, `${id} is found by its pair`);
	assert.equal(DUOS[id].levels.length, 3, id);
	assert.ok(DUOS[id].sprite?.startsWith('icon_duo_'), `${id} has a Codex icon`);
}
assert.equal(new Set([ST.stun, ST.statue, ST.hooked]).size, 3);
for (const b of [ST.stun, ST.statue, ST.hooked]) assert.ok(b > 65536, 'new bits are above the shield bits');

// --- offers: wave-1 pairs pull nothing (no ×2 from the starting weapon, not «fits the build»); older duos still do ---
{
	for (const [a, b] of [['spear', 'lightning'], ['sickle', 'traps'], ['orbit', 'frost'], ['whip', 'trail']]) assert.equal(duoPulls(a, b), false, `${a}+${b}`);
	const old = DUO_IDS.find((id) => DUOS[id].offerPull !== false && DUOS[id].parts.every((p) => !['spear', 'lightning', 'sickle', 'traps', 'orbit', 'frost', 'whip', 'trail'].includes(p)));
	assert.equal(duoPulls(...DUOS[old].parts), true, `${old} still pulls`);
	const { r, h } = room();
	h.weapons = new Map([['whip', { lvl: 2, t: 0 }]]);
	assert.equal(r.fitsBuild(h, { id: 'trail', kind: 'weapon' }), false, 'Пламенный след does not «fit» Клинок by the new duo');
	h.startWeapon = 'whip'; h.fused = new Set();
	let trail = 0, n = 0;
	for (let k = 0; k < 1000; k++) { h.offer = null; for (const c of r.makeChoices(h)) { n++; if (c.id === 'trail') trail++; } }
	assert.ok(trail / n < 0.022, `no ×2 pull for Пламенный след (${trail}/${n}; ~0.9 % without the pull, ~3.9 % with it)`);
}

// --- poleArcs: each node links to its two nearest in reach, no duplicates, at most `max` ---
{
	const nodes = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 900, y: 900 }];
	const arcs = poleArcs(nodes, 280, 280, 6);
	assert.equal(arcs.length, 3, 'a triangle, the far node is alone');
	assert.ok(arcs.every(([i, j]) => i !== 3 && j !== 3));
	assert.ok(poleArcs(nodes, 280, 280, 2).length <= 2);
}

// --- «Громовые вешки»: the spear plants a rod; an enemy on the rod–hero arc is hurt and stunned; the snapshot carries both ---
{
	const { r, h } = room();
	give(h, 'thundermarks');
	const target = foe(r, 200, 0, 1e9, 'brute');
	ticks(r, 1.2);
	assert.ok(r.poles?.length >= 1, 'a rod stands where the spear stopped');
	const rod = r.poles[0];
	assert.ok(Math.hypot(rod.x - target.x, rod.y - target.y) < 120, 'the rod is near the target');
	// An enemy between the rod and the hero touches the arc.
	const mid = foe(r, rod.x / 2, rod.y / 2, 1e6);
	const hp0 = mid.hp;
	ticks(r, 0.4);
	assert.ok(mid.hp < hp0, 'the arc hurts');
	assert.ok(mid.stunT > r.time - 0.4, 'the arc stuns');
	assert.ok(r.poleArcs.some(a => a[0] === 1 && (a[1] === -1 || a[2] === -1)), 'an arc to the hero');
	// Bosses ignore the stun.
	const boss = foe(r, rod.x / 2, rod.y / 2 + 4, 1e9);
	boss.boss = true;
	ticks(r, 0.4);
	assert.ok(!(boss.stunT > r.time), 'bosses are not stunned');
	// The rod lives poleLife seconds and the limit holds.
	ticks(r, 8);
	assert.ok(r.poles.filter(p => p.owner === h).length <= DUOS.thundermarks.levels[0].poles);
}

// --- «Громовые вешки»: an ally in reach becomes a node of the owner's net ---
{
	const { r, h } = room(2);
	const ally = r.heroes.get(2);
	ally.x = 200; ally.y = 0;
	give(h, 'thundermarks');
	foe(r, 0, 220, 1e9, 'brute');
	ticks(r, 1.2);
	assert.ok(r.poleArcs.some(a => a[1] === -2 || a[2] === -2), 'an arc reaches the ally');
}

// --- «Ночной ловчий»: the hook takes the Sniper over a closer and sturdier ghoul, drags it, marks it and sets a trap ---
{
	const { r, h } = room();
	give(h, 'nighthunter');
	const near = foe(r, 80, 0, 5000, 'ghoul');
	const sniper = foe(r, 300, 0, 1e6, 'sniper');
	const x0 = sniper.x;
	ticks(r, 0.9);
	assert.ok(sniper.x < x0 - 100, `the sniper is dragged toward the hero (${x0} → ${Math.round(sniper.x)})`);
	assert.ok(sniper.markT > r.time && sniper.markMul >= 0.25, 'on the hook: marked');
	assert.ok(r.enemyState(sniper, r.time) & ST.hooked, 'the hooked bit is in the snapshot state');
	assert.ok(r.traps.some(t => t.owner === h) || sniper.rootT > r.time, 'the trap at the landing point waits or has caught the sniper');
	assert.ok(near.hookedT === undefined || !(near.hookedT > r.time), 'the closer ghoul is not the target');
	// Between throws an ordinary trap goes down too.
	const traps0 = r.traps.filter(t => t.owner === h).length;
	ticks(r, 1.2);
	assert.ok(r.traps.filter(t => t.owner === h).length > traps0 || r.traps.some(t => t.owner === h), 'ordinary traps between throws');
	// An elite only takes a root, a boss is never dragged.
	const { r: r2, h: h2 } = room();
	give(h2, 'nighthunter');
	const boss = foe(r2, 300, 0, 1e9, 'brute');
	boss.boss = true;
	ticks(r2, 0.9);
	assert.ok(Math.abs(boss.x - 300) < 1, 'a boss stays where it is');
}

// #462: по обе стороны от крюка враги попадают только под всплеск капкана.
{
	const { r, h } = room();
	const L = DUOS.nighthunter.levels[0];
	give(h, 'nighthunter');
	h.mods.critChance = 0;
	const target = foe(r, 200, 0, 2000, 'brute');
	const ghoul = foe(r, 200, -40, 1000);
	const boss = foe(r, 200, 60, 3000, 'brood');
	r.rebuildGrid();
	r.castWeapon(h, 'nighthunter', h.weapons.get('nighthunter'), dt);
	r.time += target.x / L.speed;
	r.updateTimers();

	assert.ok(target.rootT > r.time, 'капкан захлопнулся на громиле');
	const dmg = L.trapDmg * h.mods.dmgMul;
	assert.equal(ghoul.maxHp - ghoul.hp, dmg * 0.5, 'всплеск по обычному соседу');
	assert.equal(boss.maxHp - boss.hp, dmg * 0.75, 'всплеск по соседнему боссу');
}

// --- #436: the hook never brings a melee enemy to its owner. Громила is pinned where it stands, a shooter lands no closer
// than `stop`, the trap closes on the hooked enemy at once; an elite is pinned under its own position (#319); a Трубач whose
// fan is shown is not dragged (#318). ---
{
	const L = DUOS.nighthunter.levels[2];
	assert.ok(L.stop >= 100, 'a dragged shooter stops well short of the hero');
	const hooked = (r, h, e) => { give(h, 'nighthunter', 3); for (let i = 0; i < 2 * TICK_HZ && !(e.hookedT > r.time); i++) r.tick(dt); return e.hookedT > r.time; };
	// Громила (melee, the sturdiest on screen) walks toward the hero: hooked, pinned, takes the trap, does not come closer.
	{
		const { r, h } = room();
		const brute = foe(r, 200, 0, 1e6, 'brute');
		brute.speed = 50;
		assert.ok(hooked(r, h, brute), 'the brute is the target');
		const x0 = brute.x;
		ticks(r, 0.3);
		const hp = brute.maxHp - brute.hp;
		assert.ok(Math.abs(brute.x - x0) < 1, `the brute stays where it was hooked (${Math.round(x0)} → ${Math.round(brute.x)})`);
		assert.ok(brute.rootT > r.time + L.trapRoot - 0.5, 'the trap holds it at once');
		assert.ok(hp >= L.dmg + L.trapDmg * 0.9, `hook and trap both bite (${Math.round(hp)})`);
		ticks(r, L.trapRoot - 0.5);
		assert.ok(Math.abs(brute.x - x0) < 1, `still pinned far from the hero (${Math.round(brute.x)})`);
	}
	// A shooter is dragged out of its line, lands at `stop`, and the trap holds it there.
	{
		const { r, h } = room();
		const spit = foe(r, 330, 0, 1e6, 'spitter');
		assert.ok(hooked(r, h, spit), 'the spitter is the target');
		ticks(r, L.pullTime + 0.15);
		assert.ok(spit.x < 330 - 100, `dragged (${Math.round(spit.x)})`);
		assert.ok(spit.x >= L.stop - 1, `not closer than stop (${Math.round(spit.x)})`);
		assert.ok(spit.rootT > r.time + L.trapRoot - 0.5, 'rooted at the landing point');
	}
	// An elite is not dragged: pinned for eliteRoot under its own position, the trap bites it (#319).
	{
		const { r, h } = room();
		const elite = foe(r, 300, 0, 1e6, 'brute');
		elite.elite = true;
		assert.ok(hooked(r, h, elite), 'the elite is the target');
		ticks(r, 0.1);
		assert.ok(Math.abs(elite.x - 300) < 1, 'the elite stays');
		assert.ok(elite.rootT > r.time && elite.rootT <= r.time + L.eliteRoot, 'elite root stays short');
		assert.ok(elite.maxHp - elite.hp >= L.dmg + L.trapDmg * 0.9, 'the trap closes under the elite');
	}
	// Трубач with the fan already shown keeps it where it was shown (#318): pinned, not dragged.
	{
		const { r, h } = room();
		const sn = foe(r, 300, 0, 1e6, 'sniper');
		sn.windT = 5;
		assert.ok(hooked(r, h, sn), 'the sniper is the target');
		ticks(r, 0.4);
		assert.ok(Math.abs(sn.x - 300) < 1, 'a winding sniper is not dragged');
		assert.ok(sn.rootT > r.time, 'but pinned');
	}
	// Owner with real hit points in a ring of walking brutes: the hook does not bring them in.
	{
		const { r, h } = room();
		h.hp = h.maxHp = 110;
		give(h, 'nighthunter', 3);
		const ring = [];
		for (let i = 0; i < 6; i++) {
			const e = r.spawnEnemy('brute', [h], 1);
			e.x = Math.cos(i * 1.047) * 260; e.y = Math.sin(i * 1.047) * 260; e.hp = e.maxHp = 1e6;
			ring.push(e);
		}
		let touched = 0;
		ticks(r, 3, () => { touched = Math.max(touched, ring.filter((e) => Math.hypot(e.x - h.x, e.y - h.y) < e.r + 30).length); });
		assert.equal(touched, 0, 'no brute is brought to the hero within 3 s');
		assert.equal(h.hp, 110);
	}
}

// #318: time the shot with an uninterrupted Room, then change only the control around that tick.
{
	const { windup } = ENEMIES.sniper, castTick = 6;
	function volley({ cast, rootUntil, cancelAt } = {}) {
		const { r, h } = room();
		r.time = 600;
		h.verb.off = true;
		const e = r.spawnEnemy('sniper', [h], enemyHpScale(r.nt, 1), [300, 0]);
		e.shotT = 0;
		const fans = [];
		let hit;
		for (let t = 0; t < 4 * TICK_HZ; t++) {
			if (t === cast) give(h, 'nighthunter');
			if (cancelAt !== undefined && t === cancelAt + 1) h.y = 130; // distinguish a fresh aim from a delayed first volley
			const buf = r.fx, start = buf.length; // a snapshot can replace r.fx
			r.tick(dt);
			const fx = buf.slice(start);
			assert.ok(!e.dead && e.hp > 0 && !e.elite && r.enemies.length === 1);
			const lanes = fx.filter(ev => ev[0] === 'bline');
			if (lanes.length) {
				assert.equal(lanes.length, 5);
				assert.equal(new Set(lanes.map(l => l.slice(3, 5).join())).size, 5, 'five distinct directions');
				assert.ok(e.rootT <= r.time, 'free to aim again');
				fans.push({ t, lanes });
			}
			if (t === 0) assert.equal(fans.length, 1);
			if (t === castTick && rootUntil !== undefined) {
				r.root(e, rootUntil - r.time, h);
				assert.equal(e.rootT, rootUntil);
			}
			if (t === cast) {
				assert.ok(e.windT > 0 && fx.some(ev => ev[0] === 'hook' && ev[2] === e.id));
				h.weapons.get('nighthunter').t = Infinity; // isolate one throw
			}
			if (hit === undefined && e.hookedT > r.time) {
				hit = t;
				if (cancelAt !== undefined) {
					assert.ok(e.windT > 0);
					assert.ok(fx.some(ev => ev[0] === 'snap') && e.rootT > r.time);
					assert.ok(!e.chain);
					assert.deepEqual([e.x, e.y], [300, 0]);
				} else {
					// moveEnemies released the volley before updateTimers resolved the hook this tick.
					assert.ok(e.windT === 0 && e.chain, 'the sniper can be dragged after firing');
				}
			}
			if (t === cancelAt) {
				assert.ok(e.rootT > r.time && !e.chain && e.x === 300 && e.y === 0);
				assert.equal(e.windT, 0, 'the first windup ends under roots');
			}
			const shots = r.hostile.filter(s => s.from === 'sniper:shot');
			const orbs = fx.filter(ev => ev[0] === 'eorb');
			assert.deepEqual(shots.map(s => s.id), orbs.map(o => o[1]));
			if (!shots.length) continue;
			// This is the first tick with any shots. A shot on release or before the new fan fails here.
			assert.equal(fans.length, cancelAt === undefined ? 1 : 2);
			const fan = fans.at(-1);
			assert.ok(Math.abs((t - fan.t) * dt - windup) <= dt + 1e-8, 'full windup');
			assert.equal(shots.length, 5);
			for (const [i, s] of shots.entries()) {
				const [, x, y, x2, y2] = fan.lanes[i];
				assert.deepEqual([Math.round(s.x), Math.round(s.y)], [x, y]);
				assert.deepEqual(orbs[i].slice(2, 6), [x, y, Math.round(s.vx), Math.round(s.vy)]);
				assert.ok(Math.abs(s.x + s.vx * s.life - x2) <= 1 && Math.abs(s.y + s.vy * s.life - y2) <= 1);
			}
			const ids = new Set(shots.map(s => s.id));
			assert.equal(ids.size, 5);
			const time = r.time;
			if (hit === t) {
				const origin = new Map(shots.map(s => [s.id, s.x]));
				r.tick(dt);
				const flying = r.hostile.filter(s => s.from === 'sniper:shot');
				assert.deepEqual(new Set(flying.map(s => s.id)), ids);
				assert.ok(flying.every(s => s.x < origin.get(s.id)), 'all five continue towards the hero');
			}
			return { t, time, fans, hit, release: e.rootT };
		}
		assert.fail('no volley after release');
	}

	const { t: T, time } = volley();
	const early = volley({ cast: castTick, cancelAt: T });
	assert.ok(early.hit > castTick && early.hit < T);
	const flight = early.hit - castTick;
	const last = volley({ cast: T - 1 - flight, cancelAt: T });
	assert.equal(last.hit, T - 1);
	for (const scene of [early, last, volley({ rootUntil: time + dt, cancelAt: T })]) {
		const [first, next] = scene.fans;
		assert.ok(scene.release > time);
		assert.ok((next.t - T) * dt >= 1 / SNAPSHOT_HZ, 'leave at least one snapshot between fans');
		assert.notDeepEqual(next.lanes, first.lanes);
	}
	const expired = volley({ rootUntil: time });
	assert.equal(expired.release, time);
	assert.equal(expired.t, T);
	const late = volley({ cast: T - flight });
	assert.equal(late.hit, T);
	assert.equal(late.t, T);
}

// --- «Ледяная крепость»: blades turn ghouls into statues; own blades skip them; statues block; elites only slow; thaw ---
{
	const { r, h } = room();
	give(h, 'icefortress');
	const L = DUOS.icefortress.levels[0];
	const ring = [];
	for (let i = 0; i < 12; i++) ring.push(foe(r, Math.cos(i / 12 * 6.283) * L.radius, Math.sin(i / 12 * 6.283) * L.radius));
	const elite = foe(r, 0, L.radius);
	elite.elite = true;
	ticks(r, 1.5);
	const statues = ring.filter(e => e.statueUntil > r.time);
	assert.ok(statues.length >= 3, `statues stand (${statues.length})`);
	assert.ok(statues.length <= L.maxStatues);
	assert.ok(!(elite.statueUntil > r.time), 'an elite does not become a statue');
	const s = statues[0];
	assert.ok(r.enemyState(s, r.time) & ST.statue);
	assert.ok(s.maxHp - s.hp < L.dmg * 0.5 * DUOS.icefortress.signaturePower, 'the freezing touch is light, the enemy stays as a statue');
	const hp = s.hp;
	ticks(r, 0.5);
	assert.equal(s.hp, hp, 'own blades pass a statue');
	// Anyone's physical hit shatters it.
	r.hurtEnemy(s, 10, h, r.srcOf('whip'));
	assert.ok(!(s.statueUntil > r.time), 'a physical hit shatters the statue');
	const lasting = statues.find(e => e !== s && e.statueUntil > r.time);
	const before = lasting.hp;
	ticks(r, 3);
	assert.ok(ring.every(e => !(e.statueUntil > 0) || e.statueUntil > r.time), 'expired statues thawed');
	assert.ok(lasting.hp <= before - L.crumble, 'a crumbling statue takes the ice burst');
}

// #321: двое впереди задают направление замаха, одиночная цель стоит за спиной.
for (const [lvl, partLvl] of [[1, 4], [2, 5], [3, 5]]) {
	const { r, h } = room();
	give(h, 'firestep', lvl, partLvl);
	const front = foe(r, 90, 0);
	foe(r, 115, 0);
	const rear = foe(r, -90, 0);
	r.rebuildGrid();
	r.updateWeapon(h, 'firestep', h.weapons.get('firestep'), dt);
	assert.ok(front.hp < front.maxHp, `Основная дуга на уровне ${lvl}`);
	assert.equal(rear.hp < rear.maxHp, lvl === 3, `Обратная дуга на уровне ${lvl}`);
}

// #321: передняя группа задаёт направление. Боковая цель касается обеих дуг, задняя — только обратной.
{
	const actual = {};
	const expected = {};
	for (const [type, x, y, hp] of [['ram', -10, 60, 2600], ['brute', -7, 40, 120], ['ghoul', -6, 30, 200]]) {
		const { r, h } = room();
		give(h, 'firestep', 3, 5);
		foe(r, 100, 0);
		foe(r, 130, 0);
		const side = foe(r, x, y, hp, type);
		const rear = foe(r, -110, 0, 200);
		r.rebuildGrid();
		r.updateWeapon(h, 'firestep', h.weapons.get('firestep'), dt);
		assert.deepEqual(r.fx.filter(ev => ev[0] === 'arc').map(ev => ev[2]), [0, Math.round(Math.PI * 100)]);
		const damage = DUOS.firestep.levels[2].dmg * DUOS.firestep.signaturePower;
		const hits = e => r.fx.filter(ev => ev[0] === 'hit' && ev[1] === e.x && ev[2] === e.y).length;
		actual[type] = { side: [hits(side), side.hp], rear: [hits(rear), rear.hp] };
		expected[type] = { side: [1, hp - damage], rear: [1, rear.maxHp - damage] };
	}
	assert.deepEqual(actual, expected, 'Один прямой удар по каждой цели за замах');
}

// #320: два владельца «Ледяной крепости» встречают сначала свою стену, затем стену союзника.
{
	const { r, h } = room(2);
	const ally = r.heroes.get(2);
	ally.x = 600;
	const id = 'icefortress';
	const L = DUOS[id].levels[0];
	const owners = [h, ally];
	const statues = owners.map(owner => {
		give(owner, id);
		return foe(r, owner.x + L.radius * owner.mods.areaMul, owner.y);
	});
	r.rebuildGrid();
	const cast = owner => r.castWeapon(owner, id, owner.weapons.get(id), dt);
	owners.forEach(cast);
	statues.forEach((s, i) => assert.equal(s.statueOwner?.pid, owners[i].pid));
	const frozenHp = statues.map(s => s.hp);

	// Через оборот клинок снова в той же точке, перезарядка попадания прошла, а лёд ещё держится.
	r.time += 1 / L.rps;
	owners.forEach(cast);
	statues.forEach((s, i) => {
		assert.ok(s.statueUntil > r.time);
		assert.equal(s.hp, frozenHp[i], 'свой клинок проходит сквозь статую');
	});
	assert.equal(r.reactN.shatter, 0);

	[h.x, ally.x] = [ally.x, h.x];
	for (const [i, owner] of owners.entries()) {
		const other = 1 - i;
		cast(owner);
		assert.equal(r.reactN.shatter, i + 1, 'клинок союзника вызывает один Раскол');
		assert.equal(statues[other].statueOwner, null);
		assert.ok(!(r.enemyState(statues[other], r.time) & ST.statue));
		assert.ok(statues[other].hp < frozenHp[other]);
	}
}

// --- «Огненный рывок»: shorter dash cooldown, the corridor hurts and burns, a furrow stays, the landing swings ---
{
	const { r, h } = room();
	give(h, 'firestep');
	const inPath = foe(r, 90, 0, 1e6);
	const aside = foe(r, 90, 300, 1e6); // out of the corridor, the blade arc and the landing ring
	const landing = foe(r, 220, 30, 1e6);
	const hp0 = [inPath.hp, aside.hp, landing.hp];
	requestDash(r, 1, { run: r.runLog?.id, request: 1, expiresAt: Date.now() + 1000, x: 1, y: 0 });
	const ack = sent.findLast(s => s[1].t === 'dash')[1];
	assert.ok(ack.ok, 'the dash starts');
	assert.equal(ack.cooldown, DUOS.firestep.levels[0].dashCd, 'the duo cooldown replaces DASH.cooldown');
	assert.ok(ack.cooldown < DASH.cooldown);
	ticks(r, 0.3);
	assert.ok(inPath.hp < hp0[0] - 50, 'the corridor cuts');
	assert.ok(inPath.burnT > r.time, 'and burns');
	assert.ok(landing.hp < hp0[2], 'the landing swing hits');
	assert.ok(r.puddles.some(z => z.owner === h && z.tag === 'furrow'), 'a burning furrow along the path');
	assert.equal(aside.hp, hp0[1], 'an enemy off the corridor is not cut');
	// The mobility row carries the cooldown, so the client times the dash end right.
	assert.equal(mobilitySnapshot(r).find(row => row[0] === 1)[4], DUOS.firestep.levels[0].dashCd);
}

// --- no firestep: the dash keeps its own cooldown ---
{
	const { r } = room();
	requestDash(r, 1, { run: r.runLog?.id, request: 1, expiresAt: Date.now() + 1000, x: 1, y: 0 });
	assert.equal(sent.findLast(s => s[1].t === 'dash')[1].cooldown, DASH.cooldown);
}

console.log('duo-wave1-test: ok');
