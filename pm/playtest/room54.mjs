// v54 counters on the real Room (APP = v54 by default, or an archive of v53 for comparison). No browser.
// APP=<app dir> N=2000 node pm/playtest/room54.mjs → JSON
//  native: share of level-up offers with a new own weapon card (★ родное), first own card rarity, the badge (#356)
//  watch:  the first boss chest with items offers Оберег or Фонарь (#357)
//  trophy: 3 heroes at night, five boss chests — how many chests carry the trophy (#357)
//  ward / cloak / salt / camp / lantern / swap / awaken: item mechanics in numbers (#357)
//  lord:   the Lord's hp and hit multipliers solo / pair, v53 vs v54 (#357 «Что ещё»)
//  knight: Страж hp and speed
const APP = (process.env.APP || new URL('../../app/', import.meta.url).pathname).replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const C = await import(APP + 'public/shared/content.js');
const N = +(process.env.N || 2000);
const BOSS = 'ram';
const out = { app: APP, version: C.GAME_VERSION };
const sec = (name, fn) => { try { out[name] = fn(); } catch (e) { out[name] = { error: String(e.stack).split('\n').slice(0, 3).join(' | ') }; } };
function mk(heroes = ['knight'], mode = 'night', frac = 0.15) {
	const r = new Room('PT54', () => {});
	r.setMode?.(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'Т' + i, hero));
	r.start();
	r.time = frac * r.runLength;
	return r;
}
const clearHorde = (r) => { for (const e of r.enemies) if (!e.boss) e.dead = true; };
function stepFor(r, s, each = null) { const dt = 1 / C.TICK_HZ; for (let t = 0; t < s; t += dt) { r.step(dt); each?.(r); } }

sec('knight', () => ({ hp: C.HEROES.knight.hp, speed: C.HEROES.knight.speed, smithTaken: C.HEROES.smith.trait?.dmgTaken }));
sec('lord', () => ({ hpMul: C.FINALE.hpMul, dmgMul: C.FINALE.dmgMul, dmgMode: C.FINALE.dmgMode, slot: C.BOSS_HP.slot, press: C.FINALE.press }));
sec('native', () => {
	const res = {};
	for (const hero of Object.keys(C.HEROES)) {
		const r = mk([hero]); const h = r.heroes.get(1);
		const fam = C.HERO_VERBS?.[hero]?.family ?? [];
		let withNative = 0, nativeCards = 0, badge = 0, cards = 0, newWeapon = 0;
		for (let i = 0; i < N; i++) {
			h.swapPending = false; h.duoDefer = {}; h.recent?.clear?.(); h.offerNo = (h.offerNo ?? 0) + 1;
			const o = r.makeChoices(h);
			cards += o.length;
			const nat = o.filter((c) => c.kind === 'weapon' && (fam.includes(c.id) || c.native) && !h.weapons.has(c.id));
			newWeapon += o.filter((c) => c.kind === 'weapon' && !h.weapons.has(c.id)).length;
			if (nat.length) withNative++;
			nativeCards += nat.length; badge += nat.filter((c) => c.native === hero).length;
		}
		// first own card of a fresh hero: rarity index (0 Обычная, 1 Редкая…)
		const rars = [];
		for (let i = 0; i < 300; i++) {
			const r2 = mk([hero]); const h2 = r2.heroes.get(1);
			const o = r2.makeChoices(h2);
			for (const c of o) if (c.kind === 'weapon' && (fam.includes(c.id) || c.native) && !h2.weapons.has(c.id)) rars.push(c.rar ?? 0);
		}
		res[hero] = { lobbyIcons: fam.filter((w) => C.WEAPONS[w]).length, start: C.HEROES[hero].weapon, family: fam, offersWithNewNative: +(withNative / N).toFixed(3), nativeShareOfNewWeapons: +(nativeCards / Math.max(1, newWeapon)).toFixed(3), badge: nativeCards ? +(badge / nativeCards).toFixed(3) : null, firstNativeRar: { n: rars.length, min: Math.min(...rars), common: rars.filter((x) => x === 0).length } };
	}
	return res;
});
sec('watch', () => {
	let first = 0, second = 0, firstCards = {};
	const M = 400;
	for (let i = 0; i < M; i++) {
		const r = mk(['witch']); const h = r.heroes.get(1);
		const a = r.rollRelics(h, C.RELIC_BOSS_CARDS, true) ?? [];
		if (a.some((id) => id === 'ward' || id === 'lantern')) first++;
		for (const id of a) firstCards[id] = (firstCards[id] ?? 0) + 1;
		const b = r.rollRelics(h, C.RELIC_BOSS_CARDS, true) ?? [];
		if (b.some((id) => id === 'ward' || id === 'lantern')) second++;
	}
	return { rooms: M, firstHasWatch: +(first / M).toFixed(3), secondHasWatch: +(second / M).toFixed(3), firstCards, pool: C.RELIC_POOL ?? C.RELIC_IDS };
});
sec('trophy', () => {
	const res = {};
	for (const [mode, n] of [['night', 3], ['night', 4], ['lunch', 3], ['night', 2]]) {
		const r = mk(Array.from({ length: n }, (_, i) => ['knight', 'witch', 'ranger', 'smith'][i]), mode, 0.1);
		const per = [];
		for (let k = 0; k < 5; k++) {
			for (const h of r.heroes.values()) { h.trophyQueue = []; h.relics = new Set(); }
			const b = r.spawnBoss(BOSS, [...r.heroes.values()], Math.min(k, 3));
			r.hurtEnemy(b, b.hp + 1, r.heroes.get(1));
			stepFor(r, 0.1, clearHorde);
			per.push([...r.heroes.values()].filter((h) => h.trophyQueue.includes(true)).length);
		}
		res[`${mode}:${n}`] = { heroesWithItemCardsPerChest: per, every: C.RELIC_PARTY.every };
	}
	return res;
});
if (C.RELICS.ward) {
	sec('ward', () => {
		const r = mk(['witch', 'knight']); const h = r.heroes.get(1);
		r.takeRelic(h, 'ward'); stepFor(r, 0.5, clearHorde);
		const before = { hp: h.hp, ward: h.ward, wardMax: h.wardMax };
		h.iframes = 0; r.hurtPlayer(h, 20, 'sniper:shot');
		const afterShot = { hp: h.hp, ward: h.ward };
		let back = null; const t0 = r.time;
		stepFor(r, 20, (rr) => { clearHorde(rr); if (back === null && h.ward >= 1) back = +(rr.time - t0).toFixed(1); });
		// cloak control: a shot is not held by the cloak
		const r2 = mk(['witch']); const h2 = r2.heroes.get(1); r2.takeRelic(h2, 'cloak'); stepFor(r2, 0.2, clearHorde);
		h2.iframes = 0; const hp2 = h2.hp; r2.hurtPlayer(h2, 20, 'sniper:shot');
		return { before, afterShot, chargeBackS: back, cdDesign: C.RELIC_WARD.cd, cloakOnShot: { before: hp2, after: h2.hp } };
	});
	sec('cloak', () => {
		const r = mk(['witch']); const h = r.heroes.get(1); r.takeRelic(h, 'cloak'); stepFor(r, 0.2, clearHorde);
		const e = r.spawnEnemy('skel', [h], 1, [h.x + 8, h.y]); h.iframes = 0;
		const hp = h.hp; let hitAt = null;
		stepFor(r, 3, (rr) => { for (const o of rr.enemies) if (o !== e && !o.boss) o.dead = true; if (hitAt === null && h.cloakAt > rr.time) hitAt = rr.time; });
		return { hpBefore: hp, hpAfter: h.hp, cloakUsed: hitAt !== null, enemyStunnedUntil: e.stunT ? +(e.stunT - hitAt).toFixed(2) : null, design: C.RELIC_CLOAK.stun };
	});
	sec('salt', () => {
		const r = mk(['witch']); const h = r.heroes.get(1); r.takeRelic(h, 'salt'); stepFor(r, 0.2, clearHorde);
		h.relicReady.salt = 0; r.onUse(1);
		const c = r.salts?.[0];
		const mobs = []; for (let i = 0; i < 16; i++) mobs.push(r.spawnEnemy(i % 2 ? 'ghoul' : 'skel', [h], 50, [h.x + Math.cos(i) * 300, h.y + Math.sin(i) * 300]));
		const boss = r.spawnBoss(BOSS, [h], 0); boss.x = h.x + 200; boss.y = h.y;
		let minD = 1e9, bossIn = 0, bossSlow = 0, inside = 0, samples = 0;
		stepFor(r, 3.5, (rr) => {
			h.x = c.x; h.y = c.y;
			for (const e of mobs) if (!e.dead) { const d = Math.hypot(e.x - c.x, e.y - c.y) - (e.r ?? 0); minD = Math.min(minD, d); samples++; if (d < c.r - 2) inside++; }
			const bd = Math.hypot(boss.x - c.x, boss.y - c.y); if (bd < c.r) { bossIn++; if (boss.slowT > rr.time) bossSlow++; }
		});
		return { radius: c?.r, design: C.RELIC_SALT, minEdgeDist: Math.round(minD), mobSamplesInside: inside, samples, bossTicksInside: bossIn, bossSlowedTicks: bossSlow };
	});
	sec('camp', () => {
		const r = mk(['witch', 'knight', 'ranger']); const [a, b, c] = [1, 2, 3].map((i) => r.heroes.get(i));
		r.takeRelic(a, 'camp'); stepFor(r, 0.2, clearHorde);
		for (const o of [b, c]) { o.x = a.x + 30; o.y = a.y; }
		a.hp = a.maxHp * 0.5; const hp0 = a.hp;
		a.relicReady.camp = 0; r.onUse(1);
		stepFor(r, 2, clearHorde);
		const heal2s = +(a.hp - hp0).toFixed(1);
		// revive inside the fire vs outside
		const reviveTime = (inside) => {
			const rr = mk(['witch', 'knight', 'ranger']); const [A, B] = [1, 2].map((i) => rr.heroes.get(i));
			rr.takeRelic(A, 'camp'); stepFor(rr, 0.2, clearHorde);
			if (inside) { A.relicReady.camp = 0; rr.onUse(1); }
			B.x = A.x + 10; B.y = A.y; rr.downHero(B, 'test');
			const t0 = rr.time; let up = null;
			stepFor(rr, 12, (x) => { clearHorde(x); A.x = B.x + 10; A.y = B.y; if (up === null && B.st === 0) up = +(x.time - t0).toFixed(2); });
			return up;
		};
		const e = r.spawnEnemy('ghoul', [a], 50, [a.x + 20, a.y]);
		stepFor(r, 1.2);
		return { heal2s, design: C.RELIC_CAMP, reviveOutside: reviveTime(false), reviveAtFire: reviveTime(true), enemyBurning: !!(e.burnT > r.time || e.burn || e.burnDps) };
	});
	sec('lantern', () => {
		const r = mk(['witch', 'knight']); const [a, b] = [1, 2].map((i) => r.heroes.get(i)); r.takeRelic(a, 'lantern'); stepFor(r, 0.2, clearHorde);
		const boss = r.spawnBoss(BOSS, [a], 0); boss.x = a.x + 120; boss.y = a.y; boss.hp = boss.maxHp = 1e6;
		const dmgOnce = () => { const hp = boss.hp; r.hurtEnemy(boss, 100, b, { weapon: 'test', tags: ['phys'] }); return +(hp - boss.hp).toFixed(1); };
		const plain = dmgOnce();
		a.relicReady.lantern = 0; r.onUse(1);
		stepFor(r, 1, (x) => { clearHorde(x); boss.x = a.x + 120; boss.y = a.y; });
		const marked = dmgOnce();
		const markMul = boss.markMul;
		stepFor(r, 8, (x) => { clearHorde(x); boss.x = a.x + 120; boss.y = a.y; });
		return { allyHitPlain: plain, allyHitInBeam: marked, ratio: +(marked / plain).toFixed(3), markMul, afterBeam: dmgOnce(), design: C.RELIC_LANTERN };
	});
	sec('swap', () => {
		const r = mk(['witch', 'knight']); const [a, b] = [1, 2].map((i) => r.heroes.get(i));
		r.takeRelic(a, 'horn'); r.takeRelic(a, 'cloak'); a.watchDone = true;
		const cards = {}; let withSwap = 0;
		for (let i = 0; i < 200; i++) { const ids = r.rollRelics(a, 2, true) ?? []; for (const id of ids) { const c = r.relicCard(a, id); cards[id] = c.swap?.map((x) => x.id).join('/') ?? 'fits'; if (c.swap) withSwap++; } }
		const took = r.takeRelic(a, 'salt', 'horn');
		const drop = r.relicDrops?.[0];
		b.x = drop.x + 300; b.y = drop.y;
		a.x = drop.x; a.y = drop.y; stepFor(r, 1, clearHorde); const ownerTookBack = a.relics.has('horn');
		a.x = drop.x + 500; b.x = drop.x; b.y = drop.y; stepFor(r, 0.5, clearHorde);
		// lifetime: a fresh drop nobody takes
		const r2 = mk(['witch']); const h2 = r2.heroes.get(1); r2.takeRelic(h2, 'horn'); r2.takeRelic(h2, 'cloak');
		r2.takeRelic(h2, 'smoke', 'horn'); const g = r2.relicDrops?.[0]; h2.x = g.x + 600;
		let goneAt = null; const t0 = r2.time; stepFor(r2, 95, (x) => { clearHorde(x); for (const b of x.bosses) b.dead = true; h2.hp = h2.maxHp; h2.x = g.x + 600; if (goneAt === null && !x.relicDrops.length) goneAt = +(x.time - t0).toFixed(1); });
		return { offeredCards: cards, cardsWithSwap: withSwap, took, aRelics: [...a.relics], drop: drop && { relic: drop.relic, life: +(drop.until - r.time + 1.5).toFixed(1) }, ownerTookBackInFirst1s: ownerTookBack, allyTook: b.relics.has('horn'), dropsLeft: r.relicDrops.length, lifeS: goneAt, gifts: a.relicGifts };
	});
	sec('awaken', () => {
		const res = {};
		for (const [item, art] of [['ward', 'vigor'], ['lantern', 'luck']]) {
			const r = mk(['witch', 'knight']); const [a, b] = [1, 2].map((i) => r.heroes.get(i));
			r.takeRelic(a, item); a.passives.set(art, 5); r.recalcMods(a);
			let card = null;
			for (let i = 0; i < 20 && !card; i++) { a.swapPending = false; a.duoDefer = {}; a.offerNo = (a.offerNo ?? 0) + 1; card = r.makeChoices(a).find((c) => c.item || c.kind === 'evo' && C.RELICS[c.id]); }
			res[item] = { card: card && { id: card.id, kind: card.kind, name: card.name, item: card.item, fromName: card.fromName, reqName: card.reqName } };
			if (card) {
				a.offer = [card]; r.onPick?.(1, { i: 0 }) ?? r.handle?.(1, { t: 'pick', i: 0 });
				if (!a.relics.has(C.RELIC_AWAKEN[item][1])) { try { r.pick(a, 0); } catch {} }
				res[item].relicsAfter = [...a.relics];
			}
			if (a.relics.has('bastion')) {
				b.x = a.x + 30; b.y = a.y; stepFor(r, 0.5, clearHorde);
				res[item].bastion = { ward: a.ward, wardMax: a.wardMax, allyWard: b.ward ?? 0, allySharedWard: !!b.sharedWard };
				a.iframes = 0; r.hurtPlayer(a, 20, 'sniper:shot');
				stepFor(r, 0.5, (x) => { clearHorde(x); b.x = a.x + 30; b.y = a.y; });
				res[item].bastionAfterBlock = { ward: a.ward, allyWard: b.ward ?? 0, allySharedWard: !!b.sharedWard, allyGiftKeys: b.sharedWard ? Object.keys(b.sharedWard) : null };
			}
		}
		return res;
	});
}
console.log(JSON.stringify(out, null, 1));
