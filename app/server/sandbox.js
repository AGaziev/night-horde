// #708. The sandbox: one player of a lobby tries the evolutions of his hero on a meadow of his own.
// It is the ordinary room with the ordinary rules. Only the guests, the harm and the prizes differ.
// Kept inside the lobby room, so a start, a leave or a change of the rules ends it on the spot.
import { DEFAULT_MODE, HEROES, RUN_SECONDS, TICK_HZ } from '../public/shared/content.js';
import { DEFAULT_MAP } from '../public/shared/maps.js';
import { evolutionPairs } from '../public/shared/evolutions.js';
import { gearOf } from '../public/shared/arsenal.js';
import { sandboxCards } from '../public/shared/sandbox.js';

// Open grass of the default map, the same places the reels of the lobby are filmed on.
const MEADOWS = {
	witch: [3510, 8400], ranger: [3840, -8430], alchemist: [4140, -5250], spearmaiden: [-4470, -6030],
	knight: [-2280, -8400], smith: [8100, -2970], herald: [8910, -6660], stormcaller: [4920, -1770],
};
// The side a group comes from, by the movement that casts the move. Half turns from the way the hero goes.
const BEHIND = [1], TWICE = [1, 1], AHEAD = [0, 0], AROUND = [0, 1];
const SIDES = {
	sabbath: BEHIND, rangerHeads: BEHIND, spearmaidenFence: BEHIND, knightSpringboard: BEHIND, smithAccordion: BEHIND,
	fuel: BEHIND, stormcallerLeap: BEHIND, stormcallerTroika: TWICE, heraldTail: TWICE, stormcallerCloud: TWICE,
	focus: AROUND, outpost: AROUND, smithNails: AROUND, spearmaidenMaypole: AROUND, knightOle: AROUND, whirl: AROUND,
	witchBroom: AHEAD, witchHat: AHEAD, rangerSheaf: AHEAD, alchemistTiny: AHEAD, quicksilver: AHEAD, ranks: AHEAD,
	heraldHat: AHEAD, heraldRide: AHEAD,
};
// The move worked when one of these counters of the fight grew: what the player did, not what the weapon did by itself.
const PROOF = {
	rangerHeads: ['rangerBare'], rangerTow: ['rangerLash', 'rangerRam', 'rangerMow'], quicksilver: ['caught'],
	alchemistTiny: ['crush'], smithTurnip: ['smithPull'], heraldHat: ['heraldButt'], heraldTail: ['heraldCollapse'],
};
const GROUP = 7, FOE = 'ghoul', TOUGH = 14;
const FIRST = .8, REST = 1.5, PATIENCE = 14, SECOND = 2.5;
const AWAY = 45; // nobody at the keyboard: no new guests
const FLOOR = 1 / 3; // of the health
const VIEW = { x: 700, y: 430 }; // just outside a 1280×720 frame
const LOST = 1300, CALL = 380, NEAR = 230;
const PRAISE = 1.2;
// Positions and dashes still on the way when the run starts belong to another age of the hero.
const EPOCH = 1_000_000;

export const sandboxAllowed = (room, m) => room.state === 'lobby' && room.forgeLevels && m?.role === 'hero' && !!HEROES[m.hero];

export const sandboxOf = Room => class Sandbox extends Room {
	constructor(room, m, evo, grow) {
		super(room.code, (pid, msg, json) => room.send(pid, msg, json), { smithy: true, forgeItems: true, forgeLevels: true });
		this.pid = m.pid;
		this.hero = m.hero;
		this.done = new Set();
		this.epoch = EPOCH;
		// No totals of the player inside: nothing here may open a hat or a hero.
		this.members.set(m.pid, { ...m, uid: null, hatBase: null, unlocked: null });
		this.host = m.pid;
		this.play(evo, grow);
	}

	get nt() { return 0; }

	play(evo, grow) {
		const h = this.heroes.get(this.pid);
		this.spot = h ? [h.x, h.y] : MEADOWS[this.hero];
		this.evo = evo;
		this.grow = grow;
		this.epoch += 1000;
		this.state = 'lobby';
		this.mode = DEFAULT_MODE;
		this.map = DEFAULT_MAP;
		this.start();
	}

	resetSim() {
		super.resetSim();
		this.runLength = Infinity;
		this.modeHp = this.modeDmg = this.crowdHp = this.crowdDmg = 1;
		this.peaks = [];
		this.bossAt = [];
		this.finPlan = null;
		this.routes = null;
		this.events.next = this.nextEliteT = this.nextInvasionT = Infinity;
		this.pending = [];
		this.groupAt = FIRST;
		this.seen = {};
		this.praised = {};
	}

	equip(h) {
		[h.x, h.y] = this.spot;
		h.moveEpoch = this.epoch;
		const cards = sandboxCards(this.evo, this.grow);
		h.smithy.items = cards;
		h.smithy.picks = cards.slice();
		h.smithy.stage = cards.length;
		h.arsenal = gearOf(cards);
	}

	startMsg() {
		return { ...super.startMsg(), len: RUN_SECONDS, sandbox: { evo: this.evo, grow: this.grow, done: [...this.done] } };
	}

	step(dt) {
		super.step(dt);
		if (!this.frozen) this.praise();
	}

	praise() {
		const h = this.heroes.get(this.pid), stats = h?.arsenalStats;
		if (!stats) return;
		for (const id of sandboxCards(this.evo, this.grow).slice(-1 - this.grow)) {
			const n = (PROOF[id] ?? [id]).reduce((sum, key) => sum + (stats[key] ?? 0), 0);
			if (n <= (this.seen[id] ?? 0)) continue;
			this.seen[id] = n;
			if (this.time < (this.praised[id] ?? 0)) continue;
			this.praised[id] = this.time + PRAISE;
			this.done.add(id);
			this.send(this.pid, { t: 'sandbox', done: id });
		}
	}

	spawn(dt, [h]) {
		let near = 0;
		for (const e of this.enemies) {
			if (e.dead) continue;
			const d = Math.hypot(e.x - h.x, e.y - h.y);
			if (d > LOST && !e.hold) { e.dead = true; continue; }
			near++;
			// They run up to the hero and fight at their own pace, so nobody waits for a walk across the dark.
			e.pace ??= e.speed;
			if (d > CALL) e.speed = Math.max(e.pace, h.speed * 1.5);
			else if (d < NEAR) e.speed = e.pace;
		}
		if (near <= 1 && !this.pending.length) this.groupAt = Math.min(this.groupAt, this.time + REST);
		const here = this.time - Math.max(0, h.movedT) < AWAY;
		const sides = SIDES[this.evo];
		// Never more than two groups on the meadow.
		if (here && !this.pending.length && this.time >= this.groupAt && near <= (2 - sides.length) * GROUP + 1) {
			h.hp = h.maxHp;
			this.pending = sides.map((side, i) => ({ side, at: this.time + i * SECOND }));
			this.groupAt = this.time + SECOND + PATIENCE;
		}
		while (this.pending[0]?.at <= this.time) this.group(h, this.pending.shift().side);
	}

	group(h, side) {
		const a = Math.atan2(h.mvy, h.mvx) + side * Math.PI + (Math.random() - .5) * .5;
		const x = Math.cos(a), y = Math.sin(a), far = Math.min(VIEW.x / Math.abs(x), VIEW.y / Math.abs(y));
		for (let i = 0; i < GROUP; i++) {
			// One in the middle, the rest around him: a tight pack reads as one crowd.
			const b = i / (GROUP - 1) * Math.PI * 2, r = i ? 34 + Math.random() * 14 : 0;
			this.spawnEnemy(FOE, [h], TOUGH, [h.x + x * far + Math.cos(b) * r, h.y + y * far + Math.sin(b) * r]);
		}
	}

	// A blow is seen and heard, but nobody falls here.
	hurtPlayer(h, dmg, ...rest) {
		const floor = h.maxHp * FLOOR;
		super.hurtPlayer(h, Math.min(dmg, h.hp / 2), ...rest);
		h.hp = Math.max(h.hp, floor);
	}

	checkAllDown() { return false; }
	finish() {}
	dropGem() {}
	dropItem() { return null; }
	addXp() {}
	sendChat() {}
	sendLobby() {}
};

// A message of a lobby member. `op` open | set | leave, `evo` the first card of a pair, `grow` with its development.
export function sandboxAction(room, pid, msg, Sandbox) {
	const box = room.sandboxes.get(pid);
	if (msg.op === 'leave') {
		if (box) {
			box.over = true;
			room.sendLobby();
		}
		return;
	}
	const m = room.members.get(pid);
	if (msg.op !== 'open' && msg.op !== 'set' || !sandboxAllowed(room, m)) return;
	if (!evolutionPairs(m.hero).some(([first]) => first === msg.evo)) return;
	const grow = msg.grow === true, now = Date.now();
	if (box) {
		if (now - box.changedAt < 150) return;
		box.changedAt = now;
		box.play(msg.evo, grow);
		return;
	}
	if (msg.op !== 'open') return;
	try {
		const made = new Sandbox(room, m, msg.evo, grow);
		made.changedAt = now;
		room.sandboxes.set(pid, made);
	} catch (e) {
		console.error('sandbox', e);
	}
	room.sendLobby();
}

const PLAY = new Set(['pos', 'dash', 'use', 'kf']);
export function sandboxPlay(room, pid, msg) {
	if (!PLAY.has(msg.t)) return false;
	room.sandboxes.get(pid)?.handle(pid, msg);
	return true;
}

// The member left, took another hero, or the host chose rules without evolutions. Returns those back in the lobby.
export function sandboxSweep(room) {
	const back = [];
	for (const [pid, box] of room.sandboxes) {
		const m = room.members.get(pid);
		if (!box.over && sandboxAllowed(room, m) && m.hero === box.hero) continue;
		room.sandboxes.delete(pid);
		if (m) back.push(pid);
	}
	return back;
}

// Someone else's game must not suffer from a fault on a meadow.
export function sandboxTick(room, dt = 1 / TICK_HZ) {
	for (const [pid, box] of room.sandboxes) {
		try {
			box.tick(dt);
		} catch (e) {
			console.error('sandbox', e);
			box.over = true;
			room.sendLobby();
		}
	}
}
