// Bot runs that produce the same run logs players get.
// node pm/run-sim.mjs <players> <runs> [pick=rand|smart|human|auto] [seconds=900] [heroes csv] > out.json
// #672: auto leaves every level decision unanswered. HORDE_FORGE_LEVELS=0 restores v94 and its auto recommendation.
// human: picks by rarity, loves artifacts, reacts 0.25 s late to a smaller circle and misses a quarter of the shots (the lower bound;
// smart is the upper one). v18: both bots react to Wave 4 events (see the loop).
// v20: both bots take overclocks and banish cards (chooseBan).
// #232: `pos` carries the hero's move epoch: after a dash the server ignores positions of an older epoch (before #232
// a bot that dashed — only «Огненный рывок» owners — stood frozen for the rest of the run).
// APP=<dir> selects a code variant (default ../app); MODE=lunch|night sets the run mode (seconds default to it); K0=<n> offsets the hero rotation (parallel chunks).
// MAP=field|mire selects the run map (Issue #34); bots move at the map speed exactly as the browser predicts. A code variant
// without maps ignores MAP and runs on its only (open) field.
// Prints {N, pick, logs:[...], completion:[...]}; every log must come from an actual terminal Room.finish.
import * as spearHand from './spear-hand.mjs';
import { steerStorm, stormHand, stormDash } from './storm-hand.mjs';
import { queueOffer, drainOffers, runToTerminal } from './sim-runner.mjs';
const livingDodge = process.env.RULESET === 'living' && process.env.LIVING_DASH !== '0'
	? await import('./living-dodge.mjs') : null;
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { TICK_HZ, MODES, ITEM_TYPES, EVOS, EVO_BY_WEAPON, FINALE, HERO_VERBS, smithyEnabled, forgeItemsEnabled, forgeLevelsEnabled } = await import(APP + '/public/shared/content.js');
const MODE = process.env.MODE ?? 'night';
const SMITHY = process.env.RULESET !== 'living' && (smithyEnabled?.(process.env.HORDE_SMITHY) ?? false); // #662: older APPs always use classic pickers.
const FORGE_ITEMS = SMITHY && !!forgeItemsEnabled?.(process.env.HORDE_FORGE_ITEMS);
const FORGE_LEVELS = FORGE_ITEMS && !!forgeLevelsEnabled?.(process.env.HORDE_FORGE_LEVELS);
const { itemNeed } = FORGE_ITEMS && !FORGE_LEVELS ? await import(APP + '/public/shared/forge-items.js') : {};
const { common } = FORGE_LEVELS ? await import(APP + '/public/shared/arsenal.js') : {};
const MAP = process.env.MAP ?? null;
const mapSpeedAt = await import(APP + '/public/shared/maps.js').then((m) => m.mapSpeedAt, () => () => 1);
const DASH_DISTANCE = await import(APP + '/public/shared/mobility.js').then((m) => m.DASH.distance, () => 180);
// v21 finale knobs for calibration (the shared FINALE object is patched in this process only):
// FIN_HP="1.4,0.6,0.6,0.6" (this MODE's hpMul), FIN_DMG="1,1,1,1", FIN_RATE=0.4 (adds.rate), FIN_REVIVE=0.
// FIN_DMG replaces the final damage in the smithy, including solo level builds. Classic rules and older APPs use dmgMul before dmgMode.
// FLEE=1: the «беглец» manner — in the fight with the Lord the bot only runs from him and from the nearest enemy.
if (FINALE) {
	if (process.env.FIN_HP) FINALE.hpMul[MODE] = process.env.FIN_HP.split(',').map(Number);
	if (process.env.FIN_DMG) {
		const dmg = process.env.FIN_DMG.split(',').map(Number);
		if (SMITHY && FINALE.smithyDmg) {
			FINALE.smithyDmg[MODE] = dmg;
			if (FORGE_LEVELS && FINALE.arsenalSoloDmg) FINALE.arsenalSoloDmg[MODE] = dmg[0];
		} else FINALE.dmgMul = dmg;
	}
	if (process.env.FIN_RATE) FINALE.adds.rate = +process.env.FIN_RATE;
	if (process.env.FIN_REVIVE === '0') FINALE.rageRevive = false;
}
const FLEE = !!process.env.FLEE;
// #208 DANCE=strong|human (MISS=k overrides its misread share): in the fight with the Lord the bot reads his telegraphs
// (pm/finale-dancer.mjs) instead of the general dodging below; use it on both code variants of a comparison.
const DANCE = process.env.DANCE ?? null;
const dancer = DANCE ? await import('./finale-dancer.mjs') : null;
const DANCE_SKILL = dancer ? { ...dancer.SKILLS[DANCE], ...(process.env.MISS ? { miss: +process.env.MISS } : {}) } : null;
// SIM_UID=1: bots play as portal users sim1…simN, so the runs of one process build a run history (#18 soft novelty).
// SIM_RECENT="a,b;c,d" (implies SIM_UID): a fixed input history — seat 1 had weapons a,b and seat 2 c,d in an earlier run.
const SIM_UID = !!process.env.SIM_UID || !!process.env.SIM_RECENT;
if (process.env.SIM_RECENT) {
	const { runStore } = await import(APP + '/server/runlog.js');
	const builds = {};
	process.env.SIM_RECENT.split(';').forEach((ids, i) => { if (ids) builds['sim' + (i + 1)] = ids.split(','); });
	runStore.add({ id: 'SIMHST', at: '2000-01-01T00:00:00.000Z', v: 'sim', mode: MODE, win: false, grade: 0, time: 0, team: [], summary: [] },
		Object.keys(builds), null, builds);
}
// v23 group knobs: MODE_DMG / MODE_HP="1,0.85,0.8,1" (this MODE's dmgMul / hpMul by players), LATE_DMG / LATE_HP="0,0,0.07,0.1"
// (GROUP_LATE per minute) — patched in this process only.
{
	const C = await import(APP + '/public/shared/content.js');
	const arr = (v) => v.split(',').map(Number);
	if (process.env.MODE_DMG) C.MODES[MODE].dmgMul = arr(process.env.MODE_DMG);
	if (process.env.MODE_HP) C.MODES[MODE].hpMul = arr(process.env.MODE_HP);
	if (process.env.LATE_DMG) C.GROUP_LATE.dmgPerMin = arr(process.env.LATE_DMG);
	if (process.env.LATE_HP) C.GROUP_LATE.hpPerMin = arr(process.env.LATE_HP);
}

const [nS = '2', runsS = '4', profile = 'smart', secS = String(MODES?.[MODE]?.seconds ?? 900), heroesCsv = 'knight,witch,ranger,herald,smith,stormcaller,alchemist,spearmaiden'] = process.argv.slice(2);
const N = +nS, RUNS = +runsS, SECS = +secS;
// Профили spear-human и spear-smart используют общие правила безопасного движения для #760.
const heroes = heroesCsv.split(',');
const spearAware = ['spear-human', 'spear-smart'].includes(profile);
const pick = spearAware ? profile.slice(6) : profile;
const dt = 1 / TICK_HZ;
const PICK_W = [0.5, 0.3, 0.2];

// Smart: evolution > duo > upgrade of a strong weapon > new weapon > passive > ember > heal (heal first when low).
// Human (as in the live logs): levels owned weapons, likes artifacts and shiny (rare) cards, often declines new weapons
// (a «recommended» one gets some respect), lots of noise.
function chooseHuman(h, choices) {
	const score = (c) => {
		if (c.kind === 'heal') return h.hp < h.maxHp * 0.35 ? 100 : 0;
		if (c.kind === 'evo' || c.kind === 'duo') return 45;
		if (c.kind === 'rare') return 40;
		// #40: the boss-chest relic competes with epic chest cards (owned artifact *2 ≈ 58): taken about half the time.
		// #151 wave 2: a swap card (full belt) is a sidegrade: the human rarely gives up an item they already use.
		if (c.kind === 'relic') return c.swap?.length ? 30 : +(process.env.H_RELIC ?? 60); // H_RELIC: experiment knob
		// v20: an overclock is a shiny one-off card — taken about as readily as a level of an owned weapon.
		if (c.kind === 'ovr') return +(process.env.H_OVR ?? 36); // H_OVR: experiment knob
		if (c.kind === 'ember') return 5;
		const rar = (c.rar ?? 0) * 12;
		const owned = (c.from ?? c.level - 1) > 0;
		// Live logs: owned weapons get levels, artifacts come next, new weapons are often declined.
		if (c.kind === 'passive') return (owned ? 34 : 31) + rar;
		if (c.kind === 'weapon') return (owned ? 37 : 20 + (c.rec ? 12 : 0)) + rar;
		return 10;
	};
	let bi = 0, bs = -1;
	choices.forEach((c, i) => { const v = score(c) + Math.random() * 16; if (v > bs) { bs = v; bi = i; } });
	return bi;
}

// SIM_WANT="sickle,traps,nighthunter" (#436): heroes in seats SIM_WANT_SEATS (csv of pids, default "1") take any offered
// card with one of these ids first — an addressed measurement of one build; the other seats pick as usual.
const WANT = new Set(process.env.SIM_WANT?.split(',').filter(Boolean) ?? []);
// SIM_ONLY=1: the smart pick takes no evolution outside SIM_WANT, to see one move alone or a run without any (SIM_WANT=-).
const ONLY = process.env.SIM_ONLY === '1';
const WANT_SEATS = new Set((process.env.SIM_WANT_SEATS ?? '1').split(',').map(Number));
// A seeded item decision must not consume the next enemy, critical or drop roll.
const forgeSeed = Number(process.execArgv.find(a => a.startsWith('--random-seed='))?.split('=')[1] ?? 0);

// #677: paired trials may force or decline resilience without changing movement or the combat RNG.
// 'random' retains the v95 seeded choice even at low HP. Default 'human' reacts to low HP.
const resilience = process.env.SIM_RESILIENCE ?? 'normal';
if (!['normal', 'always', 'never', 'random'].includes(resilience)) throw new Error('Invalid SIM_RESILIENCE');
const survivalCard = id => common[id]?.[1] === 5;

// Keep the same steering on both revisions. The Guard already stops for his stance,
// other heroes kite. Prefer a working combination, then improve its weaker parts.
function chooseLevel(h, hand) {
	const b = h.arsenal, stands = h.hero === 'knight';
	const dash = !stands && !NO_VERB_DASH;
	const priority = {
		flag: stands || b.buckle ? 9 : 2, cord: stands ? 4 : 9, spring: b.stop ? 8 : 3,
		blast: 9, ice: b.pin ? 4 : 8, pin: b.ice ? 4 : 7,
		spindle: 12, stop: 12, two: 12, teeth: 10, special: 10,
		shutter: b.blast ? 10 : 8, fly: b.blast || b.shutter ? 9 : 5,
		flint: b.spool || b.reach ? 9 : 6, reach: b.flint ? 8 : 5,
		boots: stands ? 4 : 7, dash: dash ? 5 : 0, spur: dash ? 7 : 0, buckle: dash ? 9 : 0,
		edge: 7, ratchet: 7, hold: 6,
		heart: h.hp < h.maxHp * .6 ? 11 : 7, sap: h.hp < h.maxHp * .5 ? 9 : 6,
		mail: stands ? 9 : 8, shoulder: 6, cup: h.hero === 'herald' ? 10 : 6,
		bandage: h.hp < h.maxHp * .35 ? 16 : 9,
	};
	const scores = hand.options.map(id => {
		if (resilience === 'never' && survivalCard(id)) return -Infinity;
		if (ONLY && common[id]?.[1] >= 6 && !WANT.has(id)) return -Infinity;
		// The server only offers a linked card after all its prerequisites are present.
		const value = priority[id] ?? (common[id][6] ? 9 : 6);
		return value / (1 + .2 * (b[id] ?? 0));
	});
	return scores.indexOf(Math.max(...scores));
}

function chooseItem(h, hand, k) {
	const items = h.smithy.items;
	const wanted = WANT_SEATS.has(h.pid) ? hand.options.findIndex(id => WANT.has(id)) : -1;
	if (wanted >= 0) return wanted;
	if (pick === 'auto') return hand.index;
	const life = FORGE_LEVELS ? hand.options.findIndex(survivalCard) : -1;
	if (life >= 0 && resilience === 'always') return life;
	if (pick !== 'smart') {
		let n = forgeSeed ^ Math.imul(k + 1, 0x9e3779b9) ^ Math.imul(h.pid, 0x85ebca6b) ^ Math.imul(h.smithy.stage + 1, 0xc2b2ae35);
		n ^= n << 13; n ^= n >>> 17; n ^= n << 5;
		const index = (n >>> 0) % hand.options.length;
		if (life < 0) return index;
		if (resilience === 'never') return index === life ? (index + 1 + (n >>> 31)) % hand.options.length : index;
		if (pick === 'human' && resilience === 'normal' && h.hp < h.maxHp / 2) {
			if ((hand.options[life] === 'bandage' && h.hp < h.maxHp * .35) || (n >>> 31)) return life;
		}
		return index;
	}
	if (FORGE_LEVELS) return chooseLevel(h, hand);
	const scores = hand.options.map(id => {
		if (itemNeed(id, items)) return -3;
		const next = [...items, id];
		const unlock = items.some(k => itemNeed(k, items) && !itemNeed(k, next));
		const pairs = [['tar', 'back'], ['tar', 'echo'], ['spark', 'echo'], ['field', 'frost'],
			['cord', 'venom'], ['wheel', 'spark'], ['venom', 'clock'], ['field', 'lock']];
		const synergy = pairs.some(pair => pair.includes(id) && pair.every(k => next.includes(k)));
		const still = h.hero === 'knight';
		const stance = id === (still ? 'stand' : 'boots') ? 3 : id === (still ? 'boots' : 'stand') ? -2 : 0;
		return (unlock ? 5 : 0) + (synergy ? 3 : 0) + stance + (id === hand.options[hand.index] ? 1 : 0);
	});
	return scores.indexOf(Math.max(...scores));
}

function choose(h, choices) {
	if (WANT.size && WANT_SEATS.has(h.pid)) {
		const i = choices.findIndex((c) => WANT.has(c.id) && c.kind !== 'heal');
		if (i >= 0) return i;
		// Other duos and evolutions would eat a wanted part: the seat picks among the rest of the offer.
		const keep = choices.map((c, k) => k).filter((k) => !['duo', 'evo'].includes(choices[k].kind));
		if (keep.length && keep.length < choices.length) return keep[chooseAny(h, keep.map((k) => choices[k]))];
	}
	return chooseAny(h, choices);
}
function chooseAny(h, choices) {
	if (h.build && (pick === 'human' || pick === 'smart')) {
		const scores = choices.map(c => {
			if (c.id === 'heal') return h.hp < h.maxHp * .32 ? 100 : 0;
			if (c.target) return 48;
			if (pick === 'human') return 9 * c.rar + 4 * !!h.build[c.id] + Math.random() * 32;
			const priority = ['fork','back','echo','shards','jump','leech','rate','power','pulse','static','crit'];
			const synergy = (c.id === 'back' && h.build.fork) || (c.id === 'fork' && h.build.back);
			return (synergy ? 40 : priority.includes(c.id) ? 18 : 0) + 10 * c.rar + Math.random() * 8;
		});
		return scores.indexOf(Math.max(...scores));
	}
	if (pick === 'human') return chooseHuman(h, choices);
	if (pick !== 'smart') {
		let r = Math.random() * PICK_W.slice(0, choices.length).reduce((a, b) => a + b, 0);
		for (let i = 0; i < choices.length; i++) if ((r -= PICK_W[i]) <= 0) return i;
		return choices.length - 1;
	}
	const score = (c) => {
		if (c.kind === 'heal') return h.hp < h.maxHp * 0.4 ? 100 : 1;
		if (c.kind === 'evo') return 90;
		if (c.kind === 'duo') return 80;
		if (c.kind === 'rare') return 70;
		if (c.kind === 'relic') return c.swap?.length ? 38 : 70; // #40: a one-time save, on a par with «Кузня удачи»; #151: a swap is a sidegrade
		if (c.kind === 'ovr') return 45; // v20: after upgrades of owned weapons, before new artifacts
		// Card rarity (v13): a player grabs rarer cards, 5 points per step.
		const rar = (c.rar ?? 0) * 5;
		const owned = (c.from ?? c.level - 1) > 0;
		if (c.kind === 'weapon') return (owned ? 50 + c.level + (c.duoHint ? 3 : 0) : 40 + (c.duoHint ? 8 : 0)) + rar;
		if (c.kind === 'passive') return (owned ? 35 + c.level : 30) + rar;
		return 10;
	};
	let bi = 0;
	choices.forEach((c, i) => { if (score(c) + Math.random() * 4 > score(choices[bi]) + Math.random() * 4) bi = i; });
	return bi;
}

// v20 «Изгнать»: which card of the offer to banish, or -1. Both bots throw out the new artifacts that live logs call
// «empty slots» (#4DHEHF, #7PXEF3): «Подкова», «Клевер». The human does it half of the time; the smart one always and
// also drops «Магнит» and «Песочные часы». (A first version let the human drop «Магнит» too: its solo night wins fell
// 32% → 22%, see pm/balance-v20.md.) #150: «Уголёк» scales with hits now and is no longer an empty slot; it left both sets.
// SIM_BAN_LUCK=0 (#207): bots keep «Подкова» and «Клевер» in the pool, to measure what the two luck artifacts do.
const LUCK_BANS = process.env.SIM_BAN_LUCK === '0' ? [] : ['luck', 'clover'];
const BAN_HUMAN = new Set(LUCK_BANS);
const BAN_SMART = new Set([...LUCK_BANS, 'magnet', 'hourglass']);
function chooseBan(h, choices) {
	if (h.build) return -1;
	if (!(h.bans > 0) || pick === 'rand' || process.env.NOBAN) return -1; // NOBAN=1: bots never banish (to isolate its effect)
	const set = pick === 'human' ? BAN_HUMAN : BAN_SMART;
	const i = choices.findIndex((c) => c.kind === 'passive' && (c.level ?? 1) === 1 && set.has(c.id) && !h.passives.has(c.id)
		// The card shows «⚡ эволюция: …»: nobody throws out the artifact their own weapon evolves with.
		&& ![...h.weapons.keys()].some((id) => EVOS[EVO_BY_WEAPON[id]]?.requires === c.id));
	if (i < 0 || (pick === 'human' && Math.random() < 0.5)) return -1;
	return i;
}

// #232 manners: when and where a hero with a verb dashes ([dx, dy] or null). SIM_VERB_DASH=0: bots never press it.
const NO_VERB_DASH = process.env.SIM_VERB_DASH === '0';
const crowdAt = (r, x, y, rad) => {
	let n = 0;
	for (const e of r.enemies) if (!e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 < rad * rad) n++;
	return n;
};
function calmDir(r, h) {
	let best = Infinity, dir = null;
	for (let k = 0; k < 16; k++) {
		const a = k * Math.PI / 8, n = crowdAt(r, h.x + Math.cos(a) * DASH_DISTANCE, h.y + Math.sin(a) * DASH_DISTANCE, 130);
		if (n < best) { best = n; dir = [Math.cos(a), Math.sin(a)]; }
	}
	return dir;
}
function lineDir(r, h, reach, width) {
	let best = 0, dir = null;
	for (let k = 0; k < 16; k++) {
		const a = k * Math.PI / 8, ux = Math.cos(a), uy = Math.sin(a);
		let n = 0;
		for (const e of r.enemies) {
			if (e.dead) continue;
			const along = (e.x - h.x) * ux + (e.y - h.y) * uy;
			if (along > 0 && along < reach && Math.abs((e.x - h.x) * uy - (e.y - h.y) * ux) < width + e.r) n++;
		}
		if (n > best) { best = n; dir = [ux, uy]; }
	}
	return [best, dir];
}
function verbDashDir(r, h, human) {
	const pressed = crowdAt(r, h.x, h.y, 200) >= (human ? 12 : 9) || h.hp < h.maxHp * 0.35;
	switch (h.hero) {
		case 'spearmaiden': {
			if (spearAware) return spearHand.dash(r, h, human, DASH_DISTANCE);
			// Into the line where enemies stand in single file; out to the calmest spot when pressed and no line.
			const [n, dir] = lineDir(r, h, 260, 26);
			if (n >= (human ? 5 : 4)) return dir;
			return pressed ? calmDir(r, h) : null;
		}
		case 'stormcaller': {
			const k = h.arsenalState?.stormcallerPet;
			if (MOVES.has('cloud') && k) return !k.mode && k.n >= 9 && crowdAt(r, h.x, h.y, 300) >= 4 || (pressed && h.hp < h.maxHp * .35) ? calmDir(r, h) : null;
			let charged = 0;
			for (const e of r.enemies) if (!e.dead && e.netUntil > r.time) charged++;
			return charged >= (human ? 6 : 5) || (pressed && charged >= 2) ? calmDir(r, h) : null;
		}
		case 'herald': {
			if (h.verb.bell < (HERO_VERBS?.herald.max ?? 40)) return pressed ? calmDir(r, h) : null; // the server tolls only on a full bell
			const hurt = [...r.heroes.values()].some((o) => o.st === 0 && o.hp < o.maxHp * 0.7 && (o.x - h.x) ** 2 + (o.y - h.y) ** 2 < 260 * 260);
			return hurt || pressed || crowdAt(r, h.x, h.y, 140) >= 6 ? calmDir(r, h) : null;
		}
		case 'knight':
			return null; // the Guard stands: no verb on his dash
		default:
			// Witch (the double stays in the crowd), ranger (a trap on the start), alchemist (a puddle line): when pressed.
			return pressed ? calmDir(r, h) : null;
	}
}
// #232 «Рубеж»: a Guard with a verb stops when nothing presses him, so his stance comes up (human: a bit more nervous).
function guardStands(r, h, human) {
	if (h.hero !== 'knight' || !h.verb || h.hp < h.maxHp * 0.5) return false;
	return crowdAt(r, h.x, h.y, human ? 110 : 90) < 3 && !r.hostile.some((s) => (s.x - h.x) ** 2 + (s.y - h.y) ** 2 < 140 * 140);
}

// #751 SIM_MOVES=1: a storm caller plays her own cards. She runs over a thunder stone she can see unless a crowd
// stands on the way, stands with the burning lightning until somebody comes close, and lets a strong cloud go with a dash. Default 0: the usual run, nothing on purpose.
// SIM_MOVES=stand,arrow,cloud plays only the named ones, to tell one move from another. SIM_NEAR=<px>: how close somebody
// may come before she leaves the stance (85; 45 is a greedy player).
const ATTENTIVE = process.env.SIM_MOVES === 'aware';
const MOVES = new Set(process.env.SIM_MOVES === '1' ? ['stand', 'arrow', 'cloud'] : (process.env.SIM_MOVES ?? '').split(',').filter((m) => m && m !== '0'));
const NEAR = +(process.env.SIM_NEAR ?? 85);
function stormMoves(r, h, vx, vy) {
	const s = h.arsenalState;
	if (!s || h.hp < h.maxHp * .4) return [vx, vy];
	const stone = MOVES.has('arrow') && s.stormcallerArrow?.list.find((g) => !g.lit && Math.hypot(g.x - h.x, g.y - h.y) < 320
		&& crowdAt(r, g.x, g.y, 90) < 3 && crowdAt(r, (g.x + h.x) / 2, (g.y + h.y) / 2, 90) < 3);
	if (stone) {
		const d = Math.hypot(stone.x - h.x, stone.y - h.y) || 1, x = (stone.x - h.x) / d + vx, y = (stone.y - h.y) / d + vy, l = Math.hypot(x, y);
		return l > .01 ? [x / l, y / l] : [vx, vy];
	}
	const free = !r.hostile.some((o) => (o.x - h.x) ** 2 + (o.y - h.y) ** 2 < (NEAR + 25) ** 2) && !crowdAt(r, h.x, h.y, NEAR);
	return MOVES.has('stand') && h.arsenal?.stormcallerHold && free && crowdAt(r, h.x, h.y, 300) >= 3 ? [0, 0] : [vx, vy];
}

// #751: what a storm caller pays for standing and what she gets for it. Seconds, hits, lost health, falls, dealt damage and
// kills while she stands still for .2 s or more (`hold`), in the second after it (`after`) and in the rest of the run before the finale
// (`rest`), `fin` is the arena; `move` is the damage of the lightning and of its snap, `chain` its seconds. It only reads the room.
function watchStance(r) {
	const books = new Map(), hurtPlayer = r.hurtPlayer, hurtEnemy = r.hurtEnemy;
	const add = (o, k, n) => { o[k] = (o[k] ?? 0) + n; };
	const book = (h) => {
		if (!books.has(h.pid)) books.set(h.pid, { pid: h.pid, phase: 'rest', till: -1, on: false, holds: 0, chain: { stood: 0, ran: 0, starts: 0, on: false }, time: {}, hits: {}, lost: {}, downs: {}, dealt: {}, kills: {}, move: {}, from: {} });
		return books.get(h.pid);
	};
	r.hurtPlayer = function (h, dmg, from, ...more) {
		const before = h.taken, stood = h.st === 0, out = hurtPlayer.call(this, h, dmg, from, ...more), lost = h.taken - before;
		if (h.hero === 'stormcaller' && lost > 0) {
			const b = book(h);
			add(b.hits, b.phase, 1);
			add(b.lost, b.phase, lost);
			add(b.from, b.phase + ':' + (from ?? 'other'), lost);
			if (stood && h.st !== 0) add(b.downs, b.phase, 1);
		}
		return out;
	};
	r.hurtEnemy = function (e, dmg, h, src, ...more) {
		if (h?.hero !== 'stormcaller' || e.dead) return hurtEnemy.call(this, e, dmg, h, src, ...more);
		const hp = e.hp, out = hurtEnemy.call(this, e, dmg, h, src, ...more), b = book(h), dealt = Math.max(0, hp - Math.max(0, e.hp));
		add(b.dealt, b.phase, dealt);
		if (e.dead) add(b.kills, b.phase, 1);
		if (src?.arsenalEffect === 'stormcallerHold' || src?.arsenalEffect === 'stormcallerSnap') add(b.move, b.phase, dealt);
		return out;
	};
	return {
		books,
		look() {
			for (const h of r.heroes.values()) {
				if (h.hero !== 'stormcaller' || h.st !== 0) continue;
				// The stance is what the player does, the chain may burn on the run as well.
				const s = h.arsenalState, b = book(h), holds = (s?.still ?? 0) >= .2 - 1e-8 && !h.dash && !h.dashPath, linked = !!s?.stormcallerHold?.chain.length;
				if (linked && !b.chain.on) b.chain.starts++;
				b.chain.on = linked;
				if (linked && !r.fin) b.chain[holds ? 'stood' : 'ran'] += dt;
				if (holds && !b.on) b.holds++;
				b.on = holds;
				if (holds) b.till = r.time + 1;
				b.phase = r.fin ? 'fin' : holds ? 'hold' : r.time < b.till ? 'after' : 'rest';
				add(b.time, b.phase, dt);
			}
		},
	};
}

// TICKS=1: wall time of Room.tick over the last 40% of the run (ms), printed as {tick: {avg, p99, max}}.
const TICKS = process.env.TICKS ? [] : null;

// Aim with the same eight arrow directions as a player. Aiming is
// independent of the route to XP. Reuse the most recent decision until
// the simulated player's next reaction, even when standing still.
function arrows(room,h) {
	let value=-Infinity, angle=0;
	for(const e of room.enemies) {
		const x=e.x-h.x, y=e.y-h.y, d=Math.hypot(x,y);
		if(e.dead || d>530) continue;
		const a=Math.round(Math.atan2(y,x)/(Math.PI/4))*Math.PI/4;
		const misses=Math.abs(x*Math.sin(a)-y*Math.cos(a)) > e.r+19;
		const score=(e.boss?150:0)-d-((misses && ['ranger','spearmaiden','herald'].includes(h.hero))?170:0);
		if(score>value) { angle=a; value=score; }
	}
	return {ax:Math.round(Math.cos(angle)),ay:Math.round(Math.sin(angle))};
}

// Свет и вместимость видны в предупреждении. Сначала занимаем ближние места.
function midnightShelters(room) {
	const islands = room.fin.tele.filter(t => t.ev[0] === 'light' && t.at + t.life > room.time);
	const routes = [];
	for (const h of room.heroes.values()) {
		if (h.st !== 0 || h.offline) continue;
		for (const island of islands) {
			const [, x, y] = island.ev;
			routes.push({ pid: h.pid, island, distance: Math.hypot(x - h.x, y - h.y) });
		}
	}
	const targets = new Map(), taken = new Map();
	for (const { pid, island } of routes.sort((a, b) => a.distance - b.distance)) {
		const count = taken.get(island) ?? 0;
		const [, x, y, radius, , cap] = island.ev;
		if (targets.has(pid) || count >= cap) continue;
		targets.set(pid, { x, y, radius });
		taken.set(island, count + 1);
	}
	return targets;
}

function runOnce(k) {
	const pending = [];
	const r = new Room('SIM', (pid, msg) => {
		queueOffer(pending, pid, msg);
	}, { smithy: SMITHY, forgeItems: FORGE_ITEMS, forgeLevels: FORGE_LEVELS });
	if (process.env.RULESET === 'living') {
		if (r.setRuleset('living') || MODE !== r.mode) throw new Error(`Living weapons require MODE=${r.mode}`);
	} else r.setMode?.(MODE);
	if (N > r.maxMembers) throw new Error(`Requested ${N} players, ${r.ruleset} supports up to ${r.maxMembers}`);
	if (MAP) r.setMap?.(MAP);
	for (let pid = 1; pid <= N; pid++) r.addPlayer(pid, 'B' + pid, heroes[(k * N + pid - 1) % heroes.length], null, SIM_UID ? 'sim' + pid : null);
	r.start();
	const hand = stormHand();
	const stance = watchStance(r), human = pick === 'human';
	// Human: reacts every REACT s to what it saw then, sees a smaller circle, half of the shots, gems pull harder.
	const REACT = human ? Math.round(+(process.env.H_REACT ?? 0.25) * TICK_HZ) : 1;
	const SEE = human ? +(process.env.H_SEE ?? 190) : 260, SHOT_SEE = human ? 90 : 120, GREED = human ? 1.2 : 0.6;
	// Optional event route for Living Weapons. Only changes the bot's steering.
	const route = r.isLiving && process.env.LIVING_ROUTE;
	const directions=new Map();
	const plan = new Map();
	const danceState = new Map(); // per run: the dancer's clock is the room's
	const midnightTrace = [];
	const dodges = { crowd:0, blast:0, shot:0, lord:0 };
	const result = runToTerminal(r, { k, seconds: SECS, tickHz: TICK_HZ }, (i) => {
		const midnight = FORGE_LEVELS && pick === 'smart' && !DANCE && !FLEE && r.fin?.hits?.find(p => p.kind === 'midnight');
		const shelters = midnight ? midnightShelters(r) : null;
		const tracing = midnight && midnight.t - r.time <= 1 + 1e-8;
		const decisions = tracing ? new Map() : null;
		// Smart видит тот же рисунок магнита на обеих версиях. Идёт ближайший из тех, кому он виден.
		let runner, call, nearest = Infinity;
		if (FORGE_LEVELS && pick === 'smart') for (const it of r.items ?? []) {
			if (ITEM_TYPES?.[it.type] !== 'magnet') continue;
			for (const h of r.heroes.values()) {
				const dx = it.x - h.x, dy = it.y - h.y, d2 = dx * dx + dy * dy;
				if (h.st !== 0 || h.offline || Math.abs(dx) > 620 || Math.abs(dy) > 340 || d2 >= nearest) continue;
				runner = h; call = it; nearest = d2;
			}
		}
		for (const h of r.heroes.values()) {
			if (h.st !== 0) continue;
			const reacting = !human || i % REACT === h.pid % REACT || !plan.has(h.pid);
			if (r.isLiving && reacting) directions.set(h.pid, arrows(r,h));
			const fire=directions.get(h.pid);
			if (!reacting) {
				const [vx, vy] = plan.get(h.pid);
				const sp = h.speed * h.mods.speedMul * mapSpeedAt(r.runMap, h.x, h.y) * dt;
				r.handle(h.pid, { t: 'pos', ...fire, epoch: h.moveEpoch ?? 0, x: h.x + vx * sp, y: h.y + vy * sp, fx: vx || 1, fy: vy });
				continue;
			}
			let vx = 0, vy = 0;
			if (dancer && r.fin?.lord && !r.fin.lord.dead) {
				const v = dancer.dance(r, h, DANCE_SKILL, danceState, FINALE, (x, y) => mapSpeedAt(r.runMap, x, y)) ?? [0, 0];
				plan.set(h.pid, v);
				const sp = h.speed * h.mods.speedMul * mapSpeedAt(r.runMap, h.x, h.y) * dt;
				r.handle(h.pid, { t: 'pos', ...fire, epoch: h.moveEpoch ?? 0, x: h.x + v[0] * sp, y: h.y + v[1] * sp, fx: v[0] || 1, fy: v[1] });
				continue;
			}
			if (FLEE && r.fin?.lord && !r.fin.lord.dead) {
				const f = r.fin, L = f.lord;
				const ld = Math.hypot(h.x - L.x, h.y - L.y) || 1;
				vx = (h.x - L.x) / ld * 3; vy = (h.y - L.y) / ld * 3;
				let ne = null, nd = 300 * 300;
				for (const e of r.enemies) { if (e === L || e.dead) continue; const d2 = (e.x - h.x) ** 2 + (e.y - h.y) ** 2; if (d2 < nd) { nd = d2; ne = e; } }
				if (ne) { const d = Math.sqrt(nd) || 1; vx += (h.x - ne.x) / d * 2; vy += (h.y - ne.y) / d * 2; }
				// At the wall a runner slides along it instead of pushing into it.
				const cx = h.x - f.cx, cy = h.y - f.cy, cd = Math.hypot(cx, cy) || 1;
				if (cd > f.r - 70) {
					const out = (vx * cx + vy * cy) / cd;
					if (out > 0) { vx -= cx / cd * out; vy -= cy / cd * out; }
					const side = (-cy * (h.x - L.x) + cx * (h.y - L.y)) >= 0 ? 1 : -1;
					vx += -cy / cd * 2.5 * side; vy += cx / cd * 2.5 * side;
				}
				const l = Math.hypot(vx, vy) || 1;
				vx /= l; vy /= l;
				plan.set(h.pid, [vx, vy]);
				const sp = h.speed * h.mods.speedMul * mapSpeedAt(r.runMap, h.x, h.y) * dt;
				r.handle(h.pid, { t: 'pos', ...fire, epoch: h.moveEpoch ?? 0, x: h.x + vx * sp, y: h.y + vy * sp, fx: vx || 1, fy: vy });
				continue;
			}
			if (runner !== h && !r.isLiving && !r.fin && guardStands(r, h, human)) { plan.set(h.pid, [0, 0]); continue; }
			for (const e of r.enemies) {
				const dx = h.x - e.x, dy = h.y - e.y; const d2 = dx * dx + dy * dy;
				if (d2 < SEE * SEE && d2 > 1) { const w = (e.r / 12) * 4000 / d2; vx += dx / Math.sqrt(d2) * w; vy += dy / Math.sqrt(d2) * w; }
			}
			for (const s of r.hostile) {
				if (human && (s.id ?? 0) % 4 === 0) continue;
				const dx = h.x - s.x, dy = h.y - s.y; const d2 = dx * dx + dy * dy;
				if (d2 < SHOT_SEE * SHOT_SEE && d2 > 1) { const w = 3000 / d2; vx += dx / Math.sqrt(d2) * w; vy += dy / Math.sqrt(d2) * w; }
			}
			let best = null, bd = 350 * 350;
			for (const g of r.gems) { const d2 = (g.x - h.x) ** 2 + (g.y - h.y) ** 2; if (d2 < bd) { bd = d2; best = g; } }
			for (const it of r.items ?? []) { const d2 = (it.x - h.x) ** 2 + (it.y - h.y) ** 2; if (d2 < bd) { bd = d2; best = it; } }
			if (runner === h) {
				const d = Math.hypot(call.x - h.x, call.y - h.y) || 1;
				vx += (call.x - h.x) / d * 5;
				vy += (call.y - h.y) / d * 5;
			}
			if (best) { const d = Math.sqrt(bd) || 1; vx += (best.x - h.x) / d * GREED; vy += (best.y - h.y) / d * GREED; }
			// v18 events: step out of the star circle, go for the cursed chest, the star shard, the golden shade and
			// (smart: with hp to spare; human: every other altar) the altar.
			const ev = r.events?.active;
			if (ev) {
				const dx = ev.x - h.x, dy = ev.y - h.y, d = Math.hypot(dx, dy) || 1;
				if (ev.id === 'star' && ev.phase === 0) {
					if (d < ev.r + 30) { vx -= dx / d * 4; vy -= dy / d * 4; }
				} else {
					const altar = ev.id === 'altar' && !ev.took.has(h.pid) && (human ? Math.floor(ev.at) % 2 === 0 : h.hp > h.maxHp * 0.6);
					const go = altar || (ev.id === 'cursed' && ev.phase === 0) || (ev.id === 'star' && ev.phase === 1) || ev.id === 'gold';
					if (go && d < 900) { vx += dx / d * GREED * 1.5; vy += dy / d * GREED * 1.5; }
				}
			}
			for (const o of r.heroes.values()) {
				if (o === h) continue;
				const dx = o.x - h.x, dy = o.y - h.y, d = Math.hypot(dx, dy) || 1;
				if (o.st === 1) { vx += dx / d * 2.5; vy += dy / d * 2.5; }
				else if (d > 250) { vx += dx / d * 0.5; vy += dy / d * 0.5; }
			}
			if (route && !r.fin) {
				const c = r.caravan;
				let objective;
				if (route !== 'outposts' && c && c.status !== 'claimed' && c.status !== 'expired') objective = c;
				else if (route !== 'caravan' && r.outposts?.status === 'active') {
					const dist = p => (h.x - p.x) ** 2 + (h.y - p.y) ** 2;
					objective = r.outposts.posts.filter(p => p.killed < p.total).sort((a,b) => dist(a) - dist(b))[0];
				}
				// Follow only the currently visible waypoint. On the two
				// seals the party splits, then converges on the last one.
				const task=r.routes?.active;
				const travel = !objective && task && route==='both' && process.env.LIVING_TASKS!=='0';
				if (travel) {
					const split = task.id==='seals' && task.path.length===2;
					objective=task.path[split ? (h.pid-1)%2 : 0];
				}
				if (objective) {
					const dx = objective.x - h.x, dy = objective.y - h.y, d = Math.hypot(dx, dy) || 1;
					const pull = travel || objective.status === 'open' || d > 240 ? 4 : d > 90 ? 1.65 : .35;
					vx += dx / d * pull;
					vy += dy / d * pull;
				}
			}
			// v21: the arena wall. A player sees it: next to it the bot does not push outwards, and if that leaves it
			// standing (pinned by what it runs from), it slides along the wall away from the nearest threat.
			if (r.fin) {
				const f = r.fin, cx = h.x - f.cx, cy = h.y - f.cy, cd = Math.hypot(cx, cy) || 1;
				if (cd > f.r - 60) {
					const l0 = Math.hypot(vx, vy);
					const out = (vx * cx + vy * cy) / cd;
					if (out > 0) { vx -= cx / cd * out; vy -= cy / cd * out; }
					if (l0 > 0.01 && Math.hypot(vx, vy) < l0 * 0.5) {
						let th = null, td = Infinity;
						for (const e of r.enemies) { if (e.dead) continue; const d2 = (e.x - h.x) ** 2 + (e.y - h.y) ** 2 - (e.boss ? 1e4 : 0); if (d2 < td) { td = d2; th = e; } }
						const side = th ? ((-cy * (h.x - th.x) + cx * (h.y - th.y)) >= 0 ? 1 : -1) : 1;
						vx += -cy / cd * l0 * side; vy += cx / cd * l0 * side;
					}
				}
			}
			const l = Math.hypot(vx, vy);
			if (l > 0.01) { vx /= l; vy /= l; }
			if (spearAware && h.hero === 'spearmaiden') [vx, vy] = spearHand.steer(r, h, vx, vy);
			if (ATTENTIVE && h.pid === 1 && h.hero === 'stormcaller') [vx, vy] = steerStorm(r, h, [vx, vy], hand, DASH_DISTANCE);
			else if (MOVES.size && h.hero === 'stormcaller') [vx, vy] = stormMoves(r, h, vx, vy);
			const shelter = shelters?.get(h.pid);
			if (shelter) {
				const dx = shelter.x - h.x, dy = shelter.y - h.y, d = Math.hypot(dx, dy);
				const inside = d <= shelter.radius * .7;
				vx = inside ? 0 : dx / d;
				vy = inside ? 0 : dy / d;
			}
			if (tracing) {
				const loot = runner === h ? call : best;
				decisions.set(h.pid, {
					goal: shelter ? 'island' : runner === h ? 'magnet' : !loot ? 'crowd/party' : loot.type === undefined ? 'gem' : ITEM_TYPES[loot.type],
					target: shelter ? [shelter.x, shelter.y] : loot ? [loot.id, loot.x, loot.y] : null, walk: [vx, vy],
				});
			}
			plan.set(h.pid, [vx, vy]);
			const sp = h.speed * h.mods.speedMul * mapSpeedAt(r.runMap, h.x, h.y) * dt;
			r.handle(h.pid, { t: 'pos', ...fire, epoch: h.moveEpoch ?? 0, x: h.x + vx * sp, y: h.y + vy * sp, fx: vx || 1, fy: vy });
		}
		// Read hazards with the same reaction delay as steering. Keep sending
		// the independent aim and let the next tick use the server's new epoch.
		if (livingDodge) for (const h of r.heroes.values()) {
			if (human && i % REACT !== h.pid % REACT) continue;
			const reason = livingDodge.tryLivingDash(r,h,plan.get(h.pid),human);
			if (reason) dodges[reason]++;
		}
		// #151: the active item. Smart uses it the moment the situation calls for it; human looks every 0.5 s, wants a
		// bigger crowd and skips every third chance. A code variant without items has no relicReady: nothing happens.
		for (const h of r.heroes.values()) {
			if (h.st !== 0 || !h.relicReady) continue;
			const id = [...h.relics].find((x) => x in h.relicReady);
			if (!id || r.time < h.relicReady[id]) continue;
			if (human && (i % 15 !== h.pid % 15 || Math.floor(i / 15) % 3 === 0)) continue;
			const near = (R, f = () => true) => { let n = 0; for (const e of r.enemies) if (!e.dead && f(e) && (e.x - h.x) ** 2 + (e.y - h.y) ** 2 < R * R) n++; return n; };
			const crowd = human ? 9 : 6;
			let go = false;
			if (id === 'anchor') go = near(380) >= crowd;
			else if (id === 'smoke') {
				let shots = 0;
				for (const s of r.hostile) if ((s.x - h.x) ** 2 + (s.y - h.y) ** 2 < 260 * 260) shots++;
				go = shots >= 2 || h.hp < h.maxHp * 0.4 && near(200) >= crowd;
			} else if (id === 'horn') go = near(500, (e) => e.boss) > 0 || near(300) >= crowd * 2;
			// #151 wave 2: the beam on a boss or an elite, else on a crowd; salt when ringed close; the camp for a down
			// ally, a low hero or a boss fight.
			else if (id === 'lantern' || id === 'beacon') go = near(320, (e) => e.boss || e.elite) > 0 || near(300) >= crowd;
			else if (id === 'salt') go = near(130) >= crowd || h.hp < h.maxHp * 0.35 && near(160) >= 3;
			else if (id === 'camp') {
				const down = [...r.heroes.values()].some((o) => o !== h && o.st === 1 && (o.x - h.x) ** 2 + (o.y - h.y) ** 2 < 120 * 120);
				go = down || h.hp < h.maxHp * 0.5 || near(500, (e) => e.boss) > 0;
			}
			if (go) r.handle(h.pid, { t: 'use' });
		}
		// #232 hero verbs: the dash is the hero's button. Only heroes with a verb (`h.verb`, code variants with #232) press
		// it, so a baseline without verbs plays exactly as before. Human looks every 0.5 s and wants a bigger reason.
		for (const h of r.heroes.values()) {
			if (shelters?.has(h.pid) || h.st !== 0 || !h.verb || NO_VERB_DASH || h.weapons.has('firestep') || h.dash || r.time < (h.dashReadyAt ?? 0)) continue;
			const aware = ATTENTIVE && h.hero === 'stormcaller' && h.pid === 1;
			const ordinary = !human || i % 15 === h.pid % 15 ? verbDashDir(r, h, human) : null;
			const dir = aware ? stormDash(r, h, hand, ordinary, DASH_DISTANCE) : ordinary;
			if (aware) hand.dash = null;
			if (!dir) continue;
			h.simDash = (h.simDash ?? 0) + 1;
			r.handle(h.pid, { t: 'dash', run: r.runLog?.id, request: h.simDash, expiresAt: Date.now() + 1000, x: dir[0], y: dir[1] });
		}
		// #231 «Огненный рывок»: only its owners dash (the other bots never did, so baselines stay comparable).
		// Ringed — out to the calmest landing spot (it must hold half the enemies or fewer than around the hero now);
		// an ally down nearby — to him, if the spot by him is no worse. Human looks every 0.5 s.
		for (const h of r.heroes.values()) {
			if (shelters?.has(h.pid) || h.st !== 0 || !h.weapons.has('firestep') || h.dash || r.time < (h.dashReadyAt ?? 0)) continue;
			if (human && i % 15 !== h.pid % 15) continue;
			const crowdAt = (x, y, rad) => {
				let n = 0;
				for (const e of r.enemies) if (!e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 < rad * rad) n++;
				return n;
			};
			const here = crowdAt(h.x, h.y, 130), D = DASH_DISTANCE;
			let dx = 0, dy = 0;
			const down = [...r.heroes.values()].find((o) => o !== h && o.st === 1 && (o.x - h.x) ** 2 + (o.y - h.y) ** 2 < 300 * 300);
			if (down) {
				dx = down.x - h.x; dy = down.y - h.y;
				const l = Math.hypot(dx, dy) || 1, k = Math.min(1, D / l);
				if (crowdAt(h.x + dx * k, h.y + dy * k, 130) > here) continue;
			} else {
				if (crowdAt(h.x, h.y, 200) < (human ? 12 : 9)) continue; // not pressed
				let best = Infinity;
				for (let k = 0; k < 16; k++) {
					const a = k * Math.PI / 8, n = crowdAt(h.x + Math.cos(a) * D, h.y + Math.sin(a) * D, 130);
					if (n < best) { best = n; dx = Math.cos(a); dy = Math.sin(a); }
				}
				if (best > here * 0.5) continue; // nowhere calmer: stay and fight
			}
			h.simDash = (h.simDash ?? 0) + 1;
			r.handle(h.pid, { t: 'dash', run: r.runLog?.id, request: h.simDash, expiresAt: Date.now() + 1000, x: dx, y: dy });
		}
		if (tracing) {
			midnightTrace.push({
				t: r.time, impact: midnight.t,
				islands: r.fin.tele.filter(t => t.ev[0] === 'light' && t.at+t.life >= r.time).map(t => t.ev.slice(1,4)),
				heroes: [...r.heroes.values()].map(h => ({ pid: h.pid, x: h.x, y: h.y, hp: h.hp, st: h.st,
					...decisions.get(h.pid), dash: !!h.dash })),
			});
		}
		if (TICKS) {
			const t0 = performance.now();
			r.tick(dt);
			if (r.time > SECS * 0.6) TICKS.push(performance.now() - t0);
		} else r.tick(dt);
		stance.look();
		drainOffers(r, pending, choose, chooseBan);
		if (FORGE_ITEMS) for (const h of r.heroes.values()) {
			const bossHand = h.bossItems?.hand;
			if (bossHand && !h.bossItems.suspended) {
				if (pick !== 'auto' && !h.st && !h.offline && !r.paused)
					r.handle(h.pid, { t: 'boss-pick', id: bossHand.id, i: bossHand.index });
				continue;
			}
			const hand = h.smithyChoice;
			if (!hand || h.offline) continue;
			// One explicit answer per live tick. Without input the same hand must stay open.
			if (FORGE_LEVELS && (pick === 'auto' || h.st !== 0 || r.paused)) continue;
			const i = chooseItem(h, hand, k);
			r.handle(h.pid, { t: 'smithy', id: hand.id, i });
			if (FORGE_LEVELS && h.smithyChoice?.id === hand.id) throw new Error(`SIMULATION_OFFER_REJECTED pid=${h.pid} stage=${h.smithy.stage}`);
		}
	});
	if (midnightTrace.length) result.completion.midnightTrace = midnightTrace;
	if (ATTENTIVE) result.completion.attention = { tries: hand.tries, refused: hand.refused, dash: hand.usedDash };
	if (r.isLiving) result.completion.dodges = dodges;
	// How often every move really worked, with the cards in the order they were taken.
	if (FORGE_LEVELS) result.completion.moves = [...r.heroes.values()].map((h) => ({ pid: h.pid, hero: h.hero, items: h.smithy?.items, stats: { ...h.arsenalStats } }));
	result.completion.stance = [...stance.books.values()].map(({ phase, till, on, ...b }) => b);
	return result;
}

const logs = [], completion = [];
const K0 = +(process.env.K0 ?? 0);
for (let k = K0; k < K0 + RUNS; k++) {
	const result = runOnce(k);
	logs.push(result.log); completion.push(result.completion);
}
const tick = TICKS?.length ? (() => {
	const v = TICKS.slice().sort((a, b) => a - b);
	return { avg: v.reduce((a, b) => a + b, 0) / v.length, p99: v[Math.floor(v.length * 0.99)], max: v.at(-1) };
})() : undefined;
console.log(JSON.stringify({ N, pick, logs, completion, tick }));
