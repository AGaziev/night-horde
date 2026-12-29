import { stepRicochet } from './ranger-path.js';
import { BossItemSnapshot, compactItems, plainItemClients } from './boss-item-snapshot.js';
import { MapFinds } from './map-finds.js';
import { fieldBarrier } from './field-barrier.js';
import { pathContacts } from './path-snapshot.js';
import { randomUUID } from 'node:crypto';
import { LIVING, CARDS } from '../public/shared/living.js';
import { LIVING_STATS, livingDashCooldown } from '../public/shared/living-stats.js';
import * as draft from './living-draft.js';
import { livingTick, livingDash } from './living-combat.js';
import { livingHeal } from './living-effects.js';
import { poseLife } from '../public/shared/lord-motion.js';
import { TIDES } from '../public/shared/lord-tide.js';
import { launchTide, waveContact } from './lord-tide.js';
import { livingCombo, livingStrike, livingStrikeTime } from './living-lord.js';
import { prepareGuards, trackGuards, guardRow } from './waltz-guards.js';
import { initSwarm, tagSwarmEnemy, killedSwarmEnemy, resolveSwarm, swarmSnapshot, swarmResultSnapshot } from './daily-swarm.js';
import { dailyFor, dailyInMode } from '../public/shared/daily.js';
import {
	TICK_HZ, SNAPSHOT_HZ, MAX_PLAYERS, BLADE_MEND, RUN_SECONDS, MAX_ENEMIES, MAX_GEMS, PLAYER_RADIUS,
	REVIVE_RADIUS, REVIVE_SECONDS, REVIVE_HP_FRACTION, reviveSpeedMul, PLAYER_IFRAMES, MAX_LEVEL,
	MAX_WEAPONS, MAX_PASSIVES, BOSS_TIMES, xpForNext, forgeXpForNext, PLAYER_COLORS, HEROES, START_HEROES, HERO_VERBS, WEAPONS, PASSIVES,
	BASE_MAGNET, GROUND_CALL_EVERY, GEM_PULL_SPEED, GEM_COOL, ENEMIES, PURSUIT_SPEED, PVE_SHIELD_CHARGE, ENEMY_TYPES, PROJECTILE_KINDS, WEAPON_IDS, PASSIVE_IDS,
	WAVES, enemyHpScale, spawnRateScale, SPAWN_DISTANCE, orbitAngle, NO_TRAIT, heroTrait, enemyDmgScale, INVASION, invasionCount, ELITE_EVERY_LATE,
	passiveValue, baseMods, REROLLS_START, SKIP_XP, RARE_CHANCE, CHEST_RARE_CHANCE, CLOVER_FLOOR_LEVEL, HEAL_OFFER_HP, ST,
	ELITE_START, ELITE_EVERY, ELITE_HP_MUL, ELITE_R_MUL, ELITE_CHEST_CHANCE, ELITE_AFFIXES,
	GOLD_GEM_CHANCE, GOLD_GEM_MUL, GEM_SWEEP_EVERY, GEM_SWEEP_PLACE, gemTier, ITEMS, ITEM_TYPES, ITEM_LIFE,
	MAGNET_ITEM_EVERY, BREAK_TILE, BREAK_R, BREAK_DROPS, breakableAt, HOSTILE_R,
	DUOS, DUO_IDS, DUO_BY_PAIR, duoKey, duoPulls, isRuleDuo, MAX_DUOS, MAX_RULE_DUOS, RULE_DUO_PULL_FRAC, RULE_DUO_PULL_WEIGHT, DUO_MIN_LEVEL, DUO_DEFER_OFFERS, duoStartLevel, weaponDef, weaponMaxLevel,
	SYNERGY_PER, SYNERGY_MAX, ROMAN, EVOS, EVO_IDS, EVO_BY_WEAPON, EMBERS,
	BOSS_SCHEDULE, BOSS_POOL, FINAL_BOSS, bossHpScale, BOSS_POWER, bossPowerHp, REACT, REACTION_IDS, REACTIONS, reactionHint, SYNERGIES,
	beaconAngle, PEAK_WARN, peakSchedule, EMBER, DEW_DROP, RARITIES, CHEST_FLOOR, rollRarity, passiveStep, passiveDesc,
	FINALE, finaleFight, finaleRingR, finaleHpMul, finaleDmgMul, clampToRing,
	MODES, DEFAULT_MODE, LIVING_MODE, LIVING_SEATS, timeScale, bossTimes, modeHpMul, modeDmgMul, crowdMul, SPECIALS, specialCap, SHIELD_DIRS, SHIELD_SHIFT, ALTAR_DEALS,
	OVERCLOCKS, weaponLevel, attackLevel, overclockId, BANS_START, FORGE_MIN_LEVEL, forgeRecipe,
	AFFINITY, AFFINITY_IDS, AFFINITY_WINDOW, AFFINITY_EVERY, affinityOf,
	DUO_SIGNATURE_POWER, duoPartLevel, duoLineagePower,
	RELICS, RELIC_IDS, MAX_RELICS, RELIC_TOTEM, MAX_ACTIVE_RELICS, RELIC_BOSS_CARDS, RELIC_ELITE_CHANCE,
	RELIC_ANCHOR, RELIC_SMOKE, RELIC_HORN, RELIC_CLOAK, ITEM_ATTACKS, ITEM_LEVEL, partDef, RELIC_PARTY,
	RELIC_WARD, RELIC_LANTERN, RELIC_SALT, RELIC_CAMP, RELIC_BASTION, RELIC_BEACON, RELIC_DROP, RELIC_WATCH, RELIC_POOL, RELIC_AWAKEN, RELIC_AWAKEN_LEVEL,
} from '../public/shared/content.js';
import { OUTPOST, updateOutposts, guardKilled, openOutpostChest, closeOutposts, confineGuard as confineOutpostGuard, outpostSnapshot, boundGuardShot } from './outposts.js';
import { CARAVAN, updateCaravan, caravanGuardKilled, confineCaravanGuard, caravanSnapshot, boundCaravanShot } from './caravans.js';
import { Events, STREAK_MUL, FOG_DEF } from './events.js';
import { EventSlots } from './event-slots.js';
import { newRoutes, tickRoute, routeSnapshot, touches } from './living-routes.js';
import { LivingEncounters, wandererCast } from './living-encounters.js';
import { WANDERERS, WANDERER } from '../public/shared/living-encounters.js';
import { castConfluence } from './confluences.js';
import {
	blockHeroHit, heroShieldReady, onVerbHit, heroVerbTick, verbDash, onHeroHurt, coverMul, castCdMul, stanceBack, trailSpot,
	echoes, doublePos, netCharged, isNativeCard, reforgeCard, newVerb, verbRow,
} from './hero-verbs.js';
import { RunLog, runStore, enemyKey } from './runlog.js';
import { itemLimits, attractsCrowd, releaseGloves, catchShot, dollDeath, threadRows, hideKind, nativeItemContact, skinOnDeath, itemWound, ropeAim, interceptBat, ignoresBat, lightCandle, steerSpirit, collectSoul, bossLoot, discardAbsentHands, sendBossHand, takeBossItem, tickBossHands, activateAegis, wardHit, tickRise, stopTime, sandRows, tickBossFields, repayKill, discardHornThrows, confirmRope } from './boss-items.js';
import { castSmithy } from './smithy-combat.js';
import { blow } from './evo-alchemist-glass.js';
import { specs } from '../public/shared/arsenal.js';
import { nativeItemStrike, arsenalIncoming, arsenalPackHp, arsenalRow, arsenalRadius, arsenalReady, castArsenal, tickArsenal, arsenalDash, afterVerbDash, arsenalGem, blockWithLine, sweepGems, shotImpacts } from './arsenal-combat.js';
import { AIRBORNE, land } from './evolution-moment.js';
import { overhead } from './evo-common.js';
import { deferred, drive, harmless, mountSpeed, owe } from './evo-puppet.js';
import { readyLures, steer as steerToDouble } from './evo-witch.js';
import { arsenalContact, inheritOrigin, leaveEmbers, strikeDamage } from './arsenal-effects.js';
import { castForgeWeapon, forgeHaste, forgeArea } from './forge-weapons.js';
import { allowFieldTick, onForgeHit, onForgeDeath, tickForgeEffects } from './forge-effects.js';
import { smithyClock, initSmithy, sendSmithy, grantOwnCard, smithyAction, smithyTick, smithyReward, smithyMods, spendBandage } from './smithy.js';
import { mailMul, strikeHp, liftSpeed, liftHp, shareCup } from './forge-vitals.js';
import { projectControlPoint, projectControlSeparation, controlPointDiffers, controlScale as observedControlScale, lockDelivered } from './control-observation.js';
import { newSupport, supportStats, activeWardGift, expireWardGift, canReceiveWardGift, deferWardGift, healSupport, controlTick, timedControl, resolveControl } from './support.js';
import { SnapshotEncoder, packGroundSteps, PROTO, EVENT_RESUME_PROTO, GROUND_XP_PROTO, clientProto, isLegacy, needsLegacyRows, isCompatible } from './snapshot-codec.js';
import { HordeMode } from './horde-mode.js';
import { HORDE_ARENA, HORDE_LIMITS, HORDE_MAX_HEROES, HORDE_RULESET, HORDE_SECONDS, HORDE_BOSS_AT, HORDE_BOSS_TYPE, HORDE_COMBAT, clampHordePosition } from '../public/shared/horde-content.js';
import { sanitizeCosmetic } from '../public/shared/cosmetics.js';
import { sanitizeWear, shopItem } from '../public/shared/shop.js';
import { Circle } from './circle.js';
import { runOgarki, hordeOgarki } from './wallet.js';
import { sanitizeHat, hatOwned } from '../public/shared/hats.js';
import { lordSoloHp, hatRunStats, hatTick, hatsOfRun, hatChatLine } from './hats-run.js';
import { movingCircleImpact, circleOverlapsArc } from '../public/shared/combat-geometry.js';
import { DASH, spurCooldown } from '../public/shared/mobility.js';
import { sandboxOf, sandboxAction, sandboxPlay, sandboxSweep, sandboxTick } from './sandbox.js';
import { endDash, loseDashControl, requestDash, stepMobility, mobilitySnapshot, dashContactTime, hasActualDash } from './mobility.js';
import { thundermarksCast, updatePoles, polesSnapshot, nighthunterCast, icefortressTick, breakStatue, firestepCast, firestepCooldown, startFireDash, updateFireDashes } from './duo-wave1.js';
import { contactFrame, applyContact, finishContactFrame } from '../public/shared/contact-time.js';
import { DEFAULT_MAP, sanitizeMap, mapSpeedAt } from '../public/shared/maps.js';
import { MARKS, MARK_INDEX } from '../public/shared/marks.js';
import { Chat } from './chat.js';

const SNAPSHOT_EVERY = Math.max(1, Math.round(TICK_HZ / SNAPSHOT_HZ));
const HORDE_POS_JITTER_SECONDS = 0.2;
// Row widths of the flat snapshot arrays; must match the pushes in Room.snapshot() (the codec relies on them).
const SNAP_STRIDE = { e: 6, g: 4, z: 4, tr: 6, it: 4 };
const CAMP_SEATS = Object.freeze(Array.from({ length: MAX_PLAYERS }, (_, i) => i));

// Living volleys overlap in co-op. Scale by party size only, never by
// rolled cards, recent damage, boss phases or the success of a run.
const LIVING_POWER = [1, 1, 1, 1, .96, .93, .90, .87];
const LIVING_PRESSURE = [.69, .76, .80, .89, .94, .97, 1.01, 1.04];
// Scale newly spawned enemies only. Build strength and previous kills
// cannot inflate the requirement or change an existing health bar.
function livingHealth(room, boss) {
	const half = room.runLength / 2;
	const lord = room.finPlan?.lord ?? room.runLength;
	const late = clamp((room.time - half) / (lord - half), 0, 1);
	return 1 + (boss ? 1.5 : .85) * late;
}
const CELL = 64;
const MAX_ENEMY_R = Math.max(...Object.values(ENEMIES).map((e) => e.r));
const VIEW_DIST2 = 1000 * 1000;
const FAR_DIST2 = 1400 * 1400;
const WORLD_LIMIT = 100000;
const MAX_HIT_FX = 32;
const KNIFE_AIM_RANGE = 550;
const round3 = (v) => Math.round(v * 1000) / 1000;
// Угли рождаются до updatePuddles того же такта. Последовательное вычитание
// dt даёт другой край, чем округление life * TICK_HZ. Один расчёт на срок ранга.
const emberDurations = new Map();
function emberDuration(life) {
	if (!emberDurations.has(life)) {
		const dt = 1 / TICK_HZ;
		let ticks = 0;
		for (let left = life - dt; left > 0; left -= dt) ticks++;
		emberDurations.set(life, ticks * dt);
	}
	return emberDurations.get(life);
}
const MAX_DIE_FX = 40;
const SEPARATION_NEIGHBORS = 10;
const PROJ_R = 6;
const ORBIT_BLADE_R = 12;
const LIGHTNING_RANGE = 600;
const CHAIN_RANGE = 170;
const BOLT_RANGE = 700;
const HEAL_AMOUNT = 40;
const REVIVE_IFRAMES = 1.5;
const HEART_TICKS = Math.round(FINALE.open.t * TICK_HZ);
const HOLD_TICKS = Math.round(FINALE.open.rescue * TICK_HZ);
const RELIC_PICK_R = 40; // #151 wave 2: a hero picks up a dropped item within this distance
// #9: a latecomer may join a running co-op run during the first two thirds (10:00 of the night) and
// before the finale; the catch-up hero is two levels below the group average and drafts those levels first.
const LATE_JOIN_WINDOW = 2 / 3;
const LATE_JOIN_LEVEL_GAP = 2, LATE_JOIN_FORGE_GAP = 1; // #693: a level of the forge is worth two
const ENTRY_SECONDS = 20;
const WAVE_CHANGE = 420, WAVE_BLEND = 15; // night seconds on either side of the change
const nextWaveIndex = WAVES.findIndex(w => w.at === WAVE_CHANGE);
const LATE_JOIN_SPAWN_R = 60;
const STREAK_WINDOW = 10; // v23: seconds of the kill streak on the results card
const SLOW_HOLD = 0.1; // seconds a puddle slow lingers after the last check
const MAX_CRIT_FX = 12;
const WET_HOLD = 0.5;
const FREEZE_IMMUNE = 1.5;
const TRAIL_MAX = 24;
const SPEAR_RANGE = 500;
const KNOCK_EVERY = 1.0;
const BURN_TICK = 0.5;
// #151: the tuning + whip and anchor + flask hints left with those weapons (they are items now, see RELICS desc).
const WEAPON_PAIR_HINTS = [];
const BUILD_FAMILIES = [
	new Set(['lightning', 'tempest', 'flask', 'quagmire', 'anchor', 'coil']),
	new Set(['bomb', 'trail', 'firepath', 'molotov', 'ember', 'ashseal', 'coil']),
	new Set(['ward', 'phalanx', 'bastion', 'mail', 'counterweight', 'anchor']),
	new Set(['prism', 'sickle', 'knives', 'spear', 'lens', 'crit']),
	new Set(['tuning', 'whip', 'orbit', 'frost', 'frostcore', 'hourglass']),
];
function baseWeaponPull(h, id) {
	return (duoPulls(id, h.startWeapon) && !h.fused.has(h.startWeapon)) || isNativeCard(h.hero, id);
}
// #18 soft novelty: a new-weapon card that repeats the player's last `runs` ordinary runs gives way to an unseen new
// weapon with `swap` probability. The favourite is never removed from the pool, it only shows up as a new pick less often.
export const NOVELTY = Object.freeze({ runs: 2, swap: 0.5 });
const SICKLE_CATCH = PLAYER_RADIUS + 10;
const TRAP_ARM = 0.25;
// Snapshot trap kinds beyond the trap's own kind (#120): a mine that is not armed yet and a snare that went off.
const TRAP_MINE_RECHARGING = 2, TRAP_SPRUNG = 5;
const TRAP_FAR2 = 1200 * 1200;
const TRAP_BEHIND = 30;
const MOVE_RECENT = 0.3;
const SPLASH_FRAC = 0.5;
const DENSE_R = 80;
const BLADE_AIM_SLACK = 20; // a blade aims at groups a little past its reach: they walk in during the swing
// Растяжка (#148): each cast strings a pair of traps across the densest pack within reach — one thread right
// through the crowd's path to the hero, whatever the hero does. Up to WIRE_CUT_FX cut flashes per thread tick.
const TRIPWIRE_CAST_R = 300;
const TRIPWIRE_SPAN = 150;
const WIRE_CUT_FX = 3;
const ORB_AIM_EVERY = 0.4;
const ORB_AIM_RANGE = 320;
const ORB_AIM_MIN = 24;
const BOMB_RANGE = 320;
const LEECH_EVERY = 0.5;
const LEECH_R = 120;
const LEECH_FRAC = 0.02;
const BLINK_EVERY = 3;
const BLINK_DIST = 120;
const VOLATILE_R = 90;
const ITEM_PICK_R = PLAYER_RADIUS + 16;
function groundCallReachable(fin, x, y) {
	// В прологе путь должен остаться доступным после открытия кольца, в бою действует текущая стена.
	const radius = fin.lord ? fin.r : fin.r1;
	return dist2(x, y, fin.cx, fin.cy) < (radius - PLAYER_RADIUS + ITEM_PICK_R) ** 2;
}
function groundCallInWarning(x, y, [kind, ax, ay, a, b, width]) {
	if (kind === 'warn') return dist2(x, y, ax, ay) <= (a + PLAYER_RADIUS) ** 2;
	return movingCircleImpact(ax, ay, a, b, x, y, x, y, width / 2 + PLAYER_RADIUS) !== null;
}
const MAX_ITEMS = 80;
const ELITE_PICK_DIST2 = 800 * 800;
const ELITE_AFFIX_INDEX = Object.fromEntries(ELITE_AFFIXES.map((a, i) => [a.id, i]));
const ITEM_INDEX = Object.fromEntries(ITEM_TYPES.map((t, i) => [t, i]));
const BREAK_DROP_TOTAL = BREAK_DROPS.reduce((s, [, w]) => s + w, 0);
// Damage sources: weapon id (for per-weapon stats) and tags (for armor and reactions).
const SRC = Object.fromEntries([...WEAPON_IDS, ...DUO_IDS, ...EVO_IDS, ...Object.keys(ITEM_ATTACKS)].map((id) => [id, { weapon: id, tags: weaponDef(id).tags ?? [] }]));
const SRC_NONE = { weapon: 'other', tags: [] };
// #208: is a hero (circle of PLAYER_RADIUS) inside the sector at (x, y), facing a, half-angle half, radius r?
function inCone(h, x, y, a, half, r) {
	const q = Math.hypot(h.x - x, h.y - y);
	if (q >= r + PLAYER_RADIUS) return false;
	if (q <= PLAYER_RADIUS) return true;
	const ha = Math.atan2(h.y - y, h.x - x), da = Math.abs(Math.atan2(Math.sin(ha - a), Math.cos(ha - a)));
	return da < half + Math.asin(Math.min(1, PLAYER_RADIUS / q));
}
// #208: where each waltz telegraph carries its life (seconds), to resend what is left on a reconnect.
const FIN_TELE_LIFE = { warn: 4, lring: 5, lcone: 6, lspk: 6, lwhirl: 8, ldark: 4, bline: 6, mid: 1, light: 4, ltrap: 4, lchain: 3, lmark: 3 };
const MAX_LORD_SHOTS = 160; // #208: needles of the Lord on the field at once (fan + whirl stay far below)
const SRC_BLAST = { weapon: 'blast', tags: ['fire', 'aoe'] };
const SRC_ITEM_BLAST = { ...SRC_BLAST, bossItem: true, react: true };
const SRC_BURN = { weapon: 'burn', tags: ['fire'], react: true, dot:'burn' }; // damage over time never triggers reactions
// «Уголёк» heat ticks (Issue #150): their own line in the damage table, never store more heat.
const SRC_EMBER = { weapon: 'ember', tags: ['fire'], react: true, dot:'ember' };
// v27 review: ticks of the «Петарда + Пепельная печать» zone count for the bomb but wake no hero perks.
const SRC_ASH_ZONE = { weapon: 'bomb', tags: ['fire', 'aoe'], perk: true };
// The bolt of a charged puddle (Кузня «Живая вода»): counts for the flask, wakes no perks.
const SRC_CHARGED = { weapon: 'flask', tags: ['shock'], perk: true };
const RING_FX_EVERY = 0.35; // seconds between trail rings of a sickle with the frost imprint
// Reaction side damage: its own entry in damage stats, never chains into another reaction.
const SRC_R = Object.fromEntries(REACTION_IDS.map((id) => [id, { weapon: 'r_' + id, tags: [], react: true }]));
const REACT_INDEX = Object.fromEntries(REACTION_IDS.map((id, i) => [id, i]));
const MAX_REACT_FX = 10;
const MAX_STEAMS = 16;
const BOND_R = 250;
const BOND_ALLY = 0.02;
const SPEAR_BOND_R = 60;
const SPEAR_BOND_MUL = 1.3;
const AURA_CHILL = 0.15;
const BOMB_BURN = { frac: 0.08, dur: 3 };
const MINE_BURN = { frac: 0.06, dur: 3 };
const MOLOTOV_BURN = 0.6; // burn dps = pool tick damage × this
const CROSS_STEP = 50;
const SRC_CRACKER = { weapon: 'cracker', tags: ['aoe'], raw: true }; // raw: fixed damage, no multipliers
const SRC_STAR = { weapon: 'star', tags: ['aoe'], raw: true };
const SPECIAL_IDS = Object.keys(SPECIALS);
const SHIELD_COS = Math.cos((ENEMIES.shield.arc * Math.PI) / 180);
const WEAPON_SHORT = { count: 3, frac: 0.4 }; // v29: see makeChoices
const OVR_REGULAR_MAX = 2; // the overclock pair comes once fewer regular cards than this are left
const OVR_SPIKE = { frac: 0.25, root: 0.5, life: 4, max: 14 }; // spikes of the «Осколки» and «Шипы» overclocks
// #142: the card promises the legendary row of RARITIES, the same one legendaryReforge applies.
const FORGE_CARD = { id: 'forge', kind: 'rare', name: 'Кузня удачи', icon: '⚒', level: 0,
	desc: `Легендарная перековка случайного предмета: оружию +${RARITIES[3].levels} уровня и +${RARITIES[3].rerolls} переброс, артефакту — легендарная прибавка` };
const fieldSource = (src) => (src?.weapon ?? 'other') + ':' + (src?.component ?? 'signature');
function trimOwned(list, owner, max, match) {
	let excess = list.filter(item => item.owner === owner && match(item)).length - max;
	if (excess <= 0) return;
	let kept = 0;
	for (const item of list) {
		if (excess > 0 && item.owner === owner && match(item)) { excess--; continue; }
		list[kept++] = item;
	}
	list.length = kept;
}
// До PROTO42 у ловушки пять полей. До PROTO44 у самоцвета только базовый ранг.
export function legacySnapshot(msg, shortTraps = true) {
	const tr = shortTraps ? msg.tr : null, w = SNAP_STRIDE.tr, g = msg.g;
	const cooled = g?.some((v, i) => i % 4 === 3 && v >= 4);
	if (!tr?.length && !cooled) return msg;
	const out = { ...msg };
	if (tr?.length) {
		const old = [];
		for (let i = 0; i + w <= tr.length; i += w) old.push(tr[i], tr[i + 1], tr[i + 2], tr[i + 3] === TRAP_SPRUNG ? 0 : tr[i + 3], tr[i + 4]);
		out.tr = old;
	}
	if (cooled) out.g = g.map((v, i) => (i % 4 === 3 ? v & 3 : v));
	return out;
}
const shuffle = (a) => {
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
};
const TYPE_INDEX = Object.fromEntries(ENEMY_TYPES.map((t, i) => [t, i]));
const KIND_INDEX = Object.fromEntries(PROJECTILE_KINDS.map((k, i) => [k, i]));
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r2 = (v) => Math.round(v * 100) / 100;

export function sanitizeName(v) {
	if (typeof v !== 'string') return '';
	return v.replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
}

const sanitizeHero = (v) => (typeof v === 'string' && Object.hasOwn(HEROES, v) ? v : null);
const sanitizeMode = (v) => (typeof v === 'string' && Object.hasOwn(MODES, v) ? v : null);
// Heroes a client says it has opened (trusted, see UNLOCKS); null = no list, everything allowed.
// #138: a member's hat and the totals mid-run hat openings count from (null when unknown).
const hatFields = (hat, base) => ({ hat: sanitizeHat(hat), hatBase: base && typeof base === 'object' ? base : null });

export const sanitizeUnlocked = (v) => {
	if (!Array.isArray(v)) return null;
	const set = new Set(v.slice(0, 32).map(sanitizeHero).filter(Boolean));
	return set.size ? set : null;
};
// Kills by knives or anything grown out of them count for the «Следопыт» unlock.
// #147: per-weapon damage window for the duo card and the fusion report.
const DMG_SAMPLE_S = 2, DMG_WINDOW_S = 20, DMG_MIN_SPAN_S = 6, DUO_REPORT_S = 20;
const KNIFE_SRC = new Set(['knives', EVO_BY_WEAPON.knives, ...DUO_IDS.filter((id) => DUOS[id].parts.includes('knives'))]);

class Grid {
	constructor(cell) {
		this.inv = 1 / cell;
		this.cells = new Map();
		this.used = [];
	}

	clear() {
		for (const a of this.used) a.length = 0;
		this.used.length = 0;
		if (this.cells.size > 8192) this.cells.clear();
	}

	key(cx, cy) {
		return (clamp(cx, -32000, 32000) + 32768) * 65536 + (clamp(cy, -32000, 32000) + 32768);
	}

	insert(e) {
		const k = this.key(Math.floor(e.x * this.inv), Math.floor(e.y * this.inv));
		let a = this.cells.get(k);
		if (!a) this.cells.set(k, a = []);
		if (a.length === 0) this.used.push(a);
		a.push(e);
	}

	query(x, y, r, out) {
		out.length = 0;
		const x0 = Math.floor((x - r) * this.inv), x1 = Math.floor((x + r) * this.inv);
		const y0 = Math.floor((y - r) * this.inv), y1 = Math.floor((y + r) * this.inv);
		for (let cx = x0; cx <= x1; cx++) {
			for (let cy = y0; cy <= y1; cy++) {
				const a = this.cells.get(this.key(cx, cy));
				if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
			}
		}
		return out;
	}
}

const STAT_LABELS = {
	dmg: 'урон', cd: 'перезарядка', count: 'кол-во', pierce: 'пробивание', range: 'дальность',
	width: 'ширина', radius: 'радиус', strikes: 'удары', chain: 'цепь', duration: 'длительность',
	tick: 'такт', rps: 'скорость', speed: 'скорость', fuse: 'фитиль', slow: 'замедление', dur: 'длительность',
	freeze: 'заморозка', max: 'капканов', root: 'удержание', splash: 'осколки',
};
const PCT_STATS = new Set(['slow']);

function upgradeDesc(weaponId, toLevel, fromLevel = toLevel - 1) {
	const W = weaponDef(weaponId);
	const a = W.levels[fromLevel - 1], b = W.levels[toLevel - 1];
	const parts = [];
	for (const k of Object.keys(b)) {
		if (k === 'back') { // Клинок (#149): the arc behind the hero
			if (b.back && !a.back) parts.push(`удар за спину ${b.back}°`);
			else if (a.back !== b.back) parts.push(`за спину ${a.back}°→${b.back}°`);
			continue;
		}
		if (k === 'arc') {
			if (a.arc !== b.arc) parts.push(`дуга ${a.arc}°→${b.arc}°`);
			continue;
		}
		if (a[k] !== b[k] && STAT_LABELS[k] && k !== 'speed' && k !== 'spread' && k !== 'hitCd' && k !== 'fuse') {
			const f = (v) => (PCT_STATS.has(k) ? `${Math.round(v * 100)}%` : v);
			parts.push(k === 'freeze' && !a[k] ? `заморозка ${b[k]} с` : `${STAT_LABELS[k]} ${f(a[k])}→${f(b[k])}`);
		}
	}
	return parts.join(', ') || W.desc;
}

const lateKey = (pid, uid) => (uid !== null && uid !== undefined ? 'u:' + uid : 'p:' + pid);

function combatLook(h) {
	return h.wear?.weapon ? { author: h.author, weapon: h.wear.weapon, facet: h.wear.facets?.weapon } : {};
}

function makeHero(member, x, y, isLiving) {
	const h = HEROES[member.hero];
	const { hp, speed } = isLiving ? LIVING_STATS[member.hero] : h;
	return {
		pid: member.pid, name: member.name, hero: member.hero, color: member.color, cos: sanitizeCosmetic(member.cos), hat: member.hat ?? null, taken: 0,
		wear: member.wear, skinAttack: shopItem(member.wear?.weapon)?.attack,
		x, y, fx: 1, fy: 0, lastPosT: 0, mvx: 1, mvy: 0, movedT: -1, trapRing: 0, rageT: 0,
		hp, baseHp: hp, maxHp: hp, speed,
		level: 1, xp: 0, st: 0, rev: 0, iframes: 0,
		weapons: new Map([[h.weapon, { lvl: 1, t: 0.3 }]]),
		trait: isLiving ? NO_TRAIT : heroTrait(member.hero),
		verb: isLiving ? null : newVerb(member.hero), // #232 the hero's verb (server/hero-verbs.js)
		passives: new Map(),
		mods: baseMods(),
		kills: 0, dmg: 0, dmgBy: {}, supportDamage: 0, support: newSupport(), revives: 0, knifeKills: 0,
		offer: null, queue: 0, boostQueue: 0, floors: [], offerBoost: false, offerFloor: 0, pval: {}, rerolls: REROLLS_START, lastOfferNewW: false, combos: [],
		forgeUsed: false, forgeDefer: 0, buildChestDone: false, swapPending: false, swapUsed: false, fused: new Set(), duoDefer: {}, offerNo: 0, startWeapon: h.weapon, evolved: new Set(), embers: {}, ward: 0, wardMax: 0,
		guard: 0, blockCharge: 0, bondMul: 1, bannerT: 0, fireW: !!WEAPONS[h.weapon].tags?.includes('fire'),
		bans: BANS_START, banned: new Set(), spinQueue: 0, offerSpin: false,
		// #40 / #151 items (internally relics): up to MAX_RELICS, one active at most; the totem once per run.
		// relicReady: id -> game time the active item is ready again; relicUses: id -> activations (run log).
		relics: new Set(), totemTaken: false, offerRelics: null, eliteQueue: 0, offerElite: false, relicReady: {}, relicUses: {},
		trophyQueue: [], offerTrophy: false, // «Трофей отряда»: per queued boss chest — does it carry this hero's item cards
		itemTuning: { lvl: ITEM_LEVEL, t: 0.5 }, cloakAt: 0, hornT: 0,
		// #151 wave 2: the item shield's clock (Оберег / Бастион), the light clocks; lanternT / beaconT — the light burns until.
		itemWard: { lvl: ITEM_LEVEL, t: 0 }, itemLight: { lvl: ITEM_LEVEL, t: 0 }, lanternT: 0, beaconT: 0, relicSwaps: [], relicGifts: [], watchDone: false,
		affN: Object.fromEntries(AFFINITY_IDS.map((id) => [id, 0])), affSeen: new Set(), // v24 affinity triggers
		// v23 results card: the strongest single hit [dmg, source, time], kill times of the last STREAK_WINDOW s, best streak [kills, time].
		bestHit: [0, null, 0], kq: [], kqi: 0, bestStreak: [0, 0],
		streakT: 0, altarDmgT: 0, altarCurseT: 0, altarXpT: 0, altarDeal: null, downT: 0, offline: false,
		mark: null, // #22 team mark {kind, x, y, until, ready}
	};
}

const ROOM_CLOSED = 'Комната закрыта хостом'; // #133
const LATE_JOIN_OFF = 'Хост закрыл вход в идущий забег'; // #134

export class Room {
	constructor(code, send, { smithy = false, forgeItems = false, forgeLevels = false } = {}) {
		this.forgeItemsEnabled = forgeItems;
		this.forgeLevelsEnabled = forgeLevels;
		this.smithyEnabled = smithy;
		this.smithyClock = null;
		this.smithyOpen = false;
		this.code = code;
		this.send = send;
		this.circle = new Circle(this); // #432 «Круг у костра»; the Hub hands it the bank of bundles
		this.mode = DEFAULT_MODE;
		this.map = DEFAULT_MAP; // lobby choice of the host (Issue #34)
		this.runMap = DEFAULT_MAP; // the map of the current run: fixed at start, the Daily always runs on the default field
		this.dailySelected = false;
		this.dailyPreview = dailyFor();
		this.daily = null;
		this.ruleset = 'pve';
		this.directorPid = null;
		this.runLength = RUN_SECONDS; // setMode() or a sim may change it before start(); peaks, bosses and waves follow it
		this.tscale = 1;
		this.xpMul = 1;
		this.modeHp = 1;
		this.crowdHp = 1;
		this.crowdDmg = 1;
		this.paused = false; // solo pause from the menu
		this.frozen = false; // pause or a solo level-up offer: the tick stands still
		this.state = 'lobby';
		this.startsAt = null;
		this.inviteRevision = 0;
		this.open = true; // #133: a closed room takes no new players, neither in the lobby nor in the run
		this.weaponPaths = false;
		this.announcedPaths = false;
		this.lateJoin = true; // #134: the host may forbid joining the running game (#9); the lobby stays as it is
		this.members = new Map(); // pid -> {pid, name, hero, ready, color}
		this.host = null;
		this.heroes = new Map();
		this.lateDrafts = new Map(); // #9: pid -> catch-up hero drafting its levels outside the simulation
		this.departed = new Set(); // #9: uid or pid of those who left this run: no second entry
		this.sandboxes = new Map(); // #708: pid -> the meadow where this lobby member tries his hero
		this.chat = new Chat(); // lives with the room through lobby, run and results; memory only
	}

	get size() {
		return this.members.size;
	}

	get isLiving() { return this.ruleset === LIVING; }
	get isHorde() { return this.ruleset === HORDE_RULESET; }
	get forgeLevels() { return this.forgeLevelsEnabled && this.forgeItems; }
	get forgeItems() {
		return this.forgeItemsEnabled && this.smithy;
	}

	get smithy() {
		if (this.state !== 'lobby') return !!this.smithyClock;
		// Old standalone clients can still start a classic solo run while their page updates.
		return this.smithyEnabled && this.ruleset === 'pve' && !this.dailySelected && [...this.members.keys()].every(isCompatible);
	}
	get heroCount() { return [...this.members.values()].filter((m) => m.role !== 'director').length; }
	get campSeats() { return this.isLiving ? LIVING_SEATS : CAMP_SEATS; }
	get maxMembers() { return this.isHorde ? HORDE_MAX_HEROES + 1 : this.campSeats.length; }
	resultHeroes() { return this.isHorde ? this.runHeroes : this.heroes; }

	setRuleset(id) {
		// Living rooms are isolated at creation, including the catch-up roster.
		if (id === LIVING || this.isLiving) {
			if (this.state !== 'lobby' || this.size || this.isLiving) return 'Для других правил создайте новую комнату';
			this.ruleset = LIVING;
			this.setMode(LIVING_MODE);
			this.dailySelected = false;
			return null;
		}
		if (this.state !== 'lobby' || (id !== 'pve' && id !== HORDE_RULESET)) return 'Неизвестные правила игры';
		if (this.startsAt !== null) return 'Остановите отсчёт перед изменением правил игры';
		if (id === this.ruleset) return null;
		if (id === HORDE_RULESET) {
			if ([...this.members.keys()].some((pid) => !isCompatible(pid))) return 'Игра обновилась — обновите страницу (F5), чтобы играть за орду';
			if (this.size > HORDE_MAX_HEROES + 1) return 'В Орде могут играть до пяти участников';
			const uids = [...this.members.values()].map((m) => m.uid).filter((uid) => uid !== null && uid !== undefined).map(String);
			if (new Set(uids).size !== uids.length) return 'В Орде один пользователь может занимать только одно место';
		}
		const wasDirector = this.members.get(this.directorPid);
		this.ruleset = id;
		this.dailySelected = false;
		this.daily = null;
		this.directorPid = this.isHorde ? this.host : null;
		this.runLength = this.isHorde ? HORDE_SECONDS : MODES[this.mode].seconds;
		this.startsAt = null;
		for (const m of this.members.values()) { m.role = m.pid === this.directorPid ? 'director' : 'hero'; m.ready = false; }
		// #391: the former director becomes a hero; the one who already had his hero keeps it.
		if (wasDirector?.role === 'hero' && this.heroHolder(wasDirector.hero, wasDirector.pid)) this.autoHero(wasDirector, wasDirector.hero);
		return null;
	}

	setRole(pid, role) {
		if (!this.isHorde || this.state !== 'lobby' || (role !== 'hero' && role !== 'director')) return 'Роль можно выбрать в лобби Орды';
		const m = this.members.get(pid);
		if (!m) return 'Участник не найден';
		if (role === 'director' && this.directorPid !== null && this.directorPid !== pid) return 'Место полководца уже занято';
		m.role = role;
		if (role === 'hero' && !this.canTake(m, m.hero)) this.autoHero(m, m.hero); // #391
		if (role === 'director') this.directorPid = pid;
		else if (this.directorPid === pid) this.directorPid = null;
		m.ready = false;
		this.startsAt = null;
		return null;
	}

	broadcast(msg) {
		const json = JSON.stringify(msg);
		for (const pid of this.members.keys()) this.send(pid, msg, json);
	}

	// Night time: the clock of waves, pressure and elites (runs faster in shorter modes).
	get nt() {
		return this.time * this.tscale;
	}

	setMode(id) {
		if (this.isLiving && id !== LIVING_MODE) return false;
		const mode = sanitizeMode(id);
		if (!mode || this.startsAt !== null) return false;
		this.mode = mode;
		this.runLength = this.isHorde ? HORDE_SECONDS : MODES[mode].seconds;
		return true;
	}

	// The host picks the map in the lobby; Horde keeps its own arena, the Daily its default field.
	setMap(id) {
		const map = sanitizeMap(id);
		if (!map || this.state !== 'lobby' || this.startsAt !== null || this.isHorde) return false;
		this.map = map;
		return true;
	}

	// #133: who may enter. A closed room still lets in the portal users the host invited to this start.
	// Hub.handle('join') asks first, so a refusal leaves the player in his room; addPlayer and lateJoinError repeat it.
	admits(uid) {
		if (this.open) return true;
		return uid != null && (this.inviteBatch?.ids ?? []).some((id) => String(id) === String(uid));
	}

	lobbyMap() {
		return this.isHorde ? null : this.dailySelected ? DEFAULT_MAP : this.map;
	}

	addPlayer(pid, name, hero, unlocked = null, uid = null, cos = null, hat = null, hatBase = null, wear = null) {
		if (this.state !== 'lobby') return 'Игра уже идёт';
		const twin = this.twin(pid, uid);
		if (twin) {
			this.takePlace(twin, { pid, name, unlocked: this.isLiving ? null : unlocked, uid, cos: sanitizeCosmetic(cos), ...hatFields(hat, hatBase), wear: sanitizeWear(wear) });
			return null;
		}
		if (!this.admits(uid)) return ROOM_CLOSED;
		if (this.isHorde && !isCompatible(pid)) return 'Игра обновилась — обновите страницу (F5), чтобы играть за орду';
		if (this.members.size >= this.maxMembers) return 'Комната заполнена';
		if (this.isHorde && uid !== null && uid !== undefined && [...this.members.values()].some((m) => m.uid !== null && m.uid !== undefined && String(m.uid) === String(uid))) return 'В Орде один пользователь может занимать только одно место';
		const usedColors = new Set([...this.members.values()].map((m) => m.color));
		const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[0];
		const want = sanitizeHero(hero) ?? 'knight';
		const m = { pid, name, putKey: randomUUID(), hero: null, role: 'hero', ready: false, color, unlocked: this.isLiving ? null : unlocked, uid, cos: sanitizeCosmetic(cos), ...hatFields(hat, hatBase), wear: sanitizeWear(wear) };
		this.autoHero(m, want); // #391: before the member is in, so he does not hold his own wish
		m.seat = this.freeSeat();
		this.members.set(pid, m);
		if (this.host === null) this.host = pid;
		this.sendLobby();
		this.tellSwap(m, want);
		this.sendChat(pid);
		this.send(pid, this.circle.msg()); // #432: bundles at the fire
		return null;
	}

	// #719: the same portal user already in this lobby through another tab (or one closed a moment ago). The Horde and
	// a running game refuse him instead, guests have no profile to compare.
	twin(pid, uid) {
		if (this.state !== 'lobby' || this.isHorde || uid === null || uid === undefined) return null;
		return [...this.members.values()].find((m) => m.pid !== pid && m.uid !== null && m.uid !== undefined && String(m.uid) === String(uid)) ?? null;
	}

	// The new tab gets the place of the old one: order, hero, colour, seat and the host's role; ready is asked again.
	takePlace(twin, fields) {
		const { pid } = fields;
		const m = { ...fields, putKey: randomUUID(), hero: null, role: 'hero', ready: false, color: twin.color, seat: twin.seat };
		this.setHero(m, twin.hero);
		this.members = new Map([...this.members].map(([id, o]) => (id === twin.pid ? [pid, m] : [id, o])));
		if (this.host === twin.pid) this.host = pid;
		this.circle?.leave(twin.pid);
		this.sendLobby();
		this.sendChat(pid);
		this.send(pid, this.circle.msg());
	}

	// #453: a random free place of the MAX_PLAYERS at the camp fire. It stays the player's while he is in the room, so the
	// others do not jump when someone comes or goes.
	freeSeat(rnd = Math.random) {
		const used = new Set([...this.members.values()].map((m) => m.seat));
		const free = this.campSeats.filter((i) => !used.has(i));
		return free.length ? free[Math.floor(rnd() * free.length)] : 0;
	}

	// #391: one hero — one player in the room, in the lobby and in the run (a drafting latecomer included).
	// The member other than `pid` who holds `hero`; the Horde's director has no hero.
	heroHolder(hero, pid = null) {
		for (const m of this.members.values()) if (m.pid !== pid && m.role !== 'director' && m.hero === hero) return m;
		return null;
	}

	// #391 «Герой на одну ночь»: a free hero is the member's if it is open to him, is already his, or every hero open
	// to him is held by others — then he borrows a locked one for this run (m.loan, a label only).
	canTake(m, hero) {
		if (!HEROES[hero] || this.heroHolder(hero, m.pid)) return false;
		if (!m.unlocked || m.unlocked.has(hero) || m.hero === hero) return true;
		return ![...m.unlocked].some((id) => !this.heroHolder(id, m.pid));
	}

	setHero(m, hero) {
		m.hero = hero;
		m.loan = !!m.unlocked && !m.unlocked.has(hero);
	}

	// The wanted hero if he may take it; else the first free open one (start heroes first), else a free locked one.
	// With 8 heroes and at most 8 seats there is always a free hero (unique-heroes-test.js keeps that invariant).
	autoHero(m, want) {
		const order = [want, ...START_HEROES, ...Object.keys(HEROES)];
		const pick = order.find((id) => id && (!m.unlocked || m.unlocked.has(id)) && this.canTake(m, id))
			?? Object.keys(HEROES).find((id) => this.canTake(m, id)) ?? want;
		this.setHero(m, pick);
		return pick;
	}

	// The joining player wanted a hero someone holds: he learns which one he got instead.
	tellSwap(m, want) {
		if (want && want !== m.hero && this.heroHolder(want, m.pid)) this.send(m.pid, { t: 'hero-swap', want, hero: m.hero, loan: !!m.loan });
	}

	sendChat(pid) {
		const log = this.chat.snapshot();
		const msg = { t: 'chat', code: this.code, log };
		// 50 eight-owner announcements with long UTF-8 names can exceed 60 KiB.
		// Split only on message boundaries, without replaying history as live chat.
		if (!isCompatible(pid) || Buffer.byteLength(JSON.stringify(msg)) <= 60 * 1024) return this.send(pid, msg);
		const series = this.chatSeries = (this.chatSeries ?? 0) + 1;
		const mid = Math.ceil(log.length / 2);
		this.send(pid, { ...msg, series, part: 1, log: log.slice(0, mid) });
		this.send(pid, { ...msg, series, part: 2, log: log.slice(mid) });
	}

	removePlayer(pid) {
		const m = this.members.get(pid);
		if (!this.members.delete(pid)) return;
		this.sandboxes.delete(pid);
		if (this.state === 'play') this.departed.add(lateKey(pid, m?.uid));
		this.lateDrafts.delete(pid);
		const had = this.heroes.size;
		const leaving = this.heroes.get(pid);
		if (leaving) {
			endDash(this, leaving);
			discardHornThrows(this, leaving);
		}
		this.heroes.delete(pid);
		if (this.fin?.hold && (this.fin.hold.pid === pid || this.heroes.size < 2)) this.fin.hold = null;
		this.circle?.leave(pid);
		const wasHost = this.host === pid;
		if (wasHost) this.host = this.members.keys().next().value ?? null;
		if (this.members.size === 0) return;
		if (this.state === 'lobby') {
			if (this.directorPid === pid) this.directorPid = null;
			this.sendLobby();
		}
		else if (this.state === 'play') {
			if (this.isHorde && (pid === this.directorPid || this.heroes.size === 0)) {
				this.finish(pid === this.directorPid, pid === this.directorPid ? 1 : 0, pid === this.directorPid ? 'director-left' : 'heroes-left');
				return;
			}
			if (this.heroes.size && this.heroes.size < had) this.rescaleGroup(had, this.heroes.size, pid);
			this.checkAllDown();
			this.updateFrozen();
		}
		else if (this.state === 'over' && wasHost) {
			// #691: only the host can press «Ещё раз». The stored results are repeated on a reconnect, so they name him too.
			this.overMsg.host = this.host;
			this.broadcast({ t: 'host', host: this.host });
		}
	}

	// v19: a player left mid-run — living enemies, bosses and the mode multipliers follow the new group size,
	// so the rest does not fight enemies sized for the old group.
	rescaleGroup(from, to, pid) {
		const nt = this.nt;
		const own = !this.isHorde && MODES[this.mode].seconds === this.runLength;
		const hpOld = own ? modeHpMul(this.mode, from) : 1, hpNew = own ? modeHpMul(this.mode, to) : 1;
		const dmgOld = own ? modeDmgMul(this.mode, from) : 1, dmgNew = own ? modeDmgMul(this.mode, to) : 1;
		this.modeHp = hpNew;
		this.modeDmg = dmgNew;
		// #206: the ordinary horde also follows its CROWD multipliers; bosses never carry them.
		const crowdHpK = own ? crowdMul(this.mode, 'hp', to) / crowdMul(this.mode, 'hp', from) : 1;
		const crowdDmgK = own ? crowdMul(this.mode, 'dmg', to) / crowdMul(this.mode, 'dmg', from) : 1;
		this.crowdHp = own ? crowdMul(this.mode, 'hp', to) : 1;
		this.crowdDmg = own ? crowdMul(this.mode, 'dmg', to) : 1;
		const hpK = (enemyHpScale(nt, to) / enemyHpScale(nt, from)) * (hpNew / hpOld);
		// #660: only a new arena slot starts a ramp. Drafts and reconnects never pass here.
		// Each slot has its own deadline; leaving drops the last step, even mid-ramp.
		const ramps = own && !this.isLiving;
		if (ramps) {
			if (to > from) this.arrivals.push({ at: this.time, pid });
			else {
				const last = this.arrivals.pop();
				// The remaining arrival takes the vacated slot, not a new 20s discount.
				const vacant = this.arrivals.find(a => a.pid === pid);
				if (vacant) vacant.pid = last.pid;
			}
			this.updateEntry(from);
		}
		const bossK = (bossHpScale(nt, to) / bossHpScale(nt, from)) * (hpNew / hpOld);
		const dmgK = (enemyDmgScale(nt, to) / enemyDmgScale(nt, from)) * (dmgNew / dmgOld);
		const cohortNt = this.outposts?.creationNt ?? nt;
		const guardHpK = (enemyHpScale(cohortNt, to) / enemyHpScale(cohortNt, from)) * (hpNew / hpOld);
		const guardDmgK = (enemyDmgScale(cohortNt, to) / enemyDmgScale(cohortNt, from)) * (dmgNew / dmgOld);
		const caravanNt = this.caravan?.creationNt ?? nt;
		const caravanHpK = (enemyHpScale(caravanNt, to) / enemyHpScale(caravanNt, from)) * (hpNew / hpOld);
		const caravanDmgK = (enemyDmgScale(caravanNt, to) / enemyDmgScale(caravanNt, from)) * (dmgNew / dmgOld);
		if (this.fin?.lord) this.finDmg = finaleDmgMul(to, this.mode, this.smithy, this.forgeLevels);
		for (const e of this.enemies) {
			if (e.dead) continue;
			if (this.isHorde) {
				// Every cohort keeps its birth-time scaling and its purchased level when a hero leaves.
				const born = e.hordeNt ?? nt;
				const scale = e.boss ? bossHpScale : enemyHpScale;
				const k = scale(born, to) / scale(born, from);
				e.hp *= k; e.maxHp *= k;
				if (e.hordeBarrier > 0) e.hordeBarrier *= k;
				const dk = enemyDmgScale(born, to) / enemyDmgScale(born, from);
				e.dmg *= dk; e.dmgMul *= dk;
				continue;
			}
			// The finale Lord also follows his own per-group multiplier; the arena keeps its size.
			// #660: updateEntry has already moved the ordinary horde to its place on the ramp.
			const ramped = ramps && !e.boss && !e.outpost && !e.caravan;
			const k = ramped ? 1 : e.outpost ? guardHpK : e.caravan ? caravanHpK : e.finLord ? bossK * (finaleHpMul(this.mode, to) / finaleHpMul(this.mode, from))
				: e.powerSized ? ((to + 1) / (from + 1)) : e.boss ? bossK : hpK;
			const born = (e.born ?? this.time) * this.tscale;
			const pack = this.forgeLevels && !e.boss ? arsenalPackHp(born, to) / arsenalPackHp(born, from) : 1;
			const ck = e.boss || ramped ? 1 : crowdHpK * pack, cdk = e.boss ? 1 : crowdDmgK;
			e.hp *= k * ck;
			e.maxHp *= k * ck;
			if (e.barMax) e.barMax *= k * ck;
			if (this.forgeLevels && e.finLord) {
				// Contact was priced at spawn. Rebuild that value for the new party,
				// just like the Lord's percent attacks, even if FIN_DMG used to be zero.
				e.dmgMul = enemyDmgScale(born, to) * dmgNew * this.finDmg;
				e.dmg = e.def.dmg * e.dmgMul;
				continue;
			}
			e.dmg *= (e.outpost ? guardDmgK : e.caravan ? caravanDmgK : dmgK) * cdk;
			e.dmgMul *= (e.outpost ? guardDmgK : e.caravan ? caravanDmgK : dmgK) * cdk;
		}
		this.runLog?.groupChange(this, from, to);
	}

	// #328: connection telemetry of a hero in the run (the Horde's director has no hero and is skipped).
	netHeard(pid, msg) {
		const h = this.state === 'play' ? this.heroes.get(pid) : null;
		if (h) this.runLog?.heard(this, h, msg);
	}

	// v19: a dropped connection mid-run. The hero lies down at once (allies can lift it) instead of standing as a
	// free target; with nobody left online the run waits (solo too). The server keeps the hero for PLAY_GRACE.
	setOffline(pid, off) {
		if (this.isHorde && pid === this.directorPid) return;
		this.sandboxes.get(pid)?.setOffline(pid, off);
		const h = this.heroes.get(pid);
		if (!h || this.state !== 'play' || h.offline === off) return;
		h.offline = off;
		if (off && h.pathDraft) h.pathDraft.resume = h.smithyChoice;
		if (off) {
			loseDashControl(this, h);
			const spirit = h.bossItems?.spirit;
			if (spirit) { spirit.dx = spirit.dy = 0; delete spirit.until; }
		}
		if (this.isLiving) h.liveAim = null;
		if (off && this.fin?.hold?.pid === pid) this.fin.hold = null;
		this.runLog?.offline(this, h, off);
		const online = [...this.heroes.values()].some((o) => !o.offline);
		if (online) for (const other of this.heroes.values()) {
			if (!other.offline || !other.flight) continue;
			land(this, other);
			if (other !== h) this.downHero(other, 'offline');
		}
		if (off && (online || this.isHorde) && h.st === 0) this.downHero(h, 'offline');
		if (this.isHorde) this.checkAllDown();
		this.updateFrozen();
	}

	downHero(h, from) {
		h.taken += Math.max(0, h.hp); // #138: an instant down takes the rest of the health
		h.hp = 0;
		h.st = 1;
		if (this.isLiving) h.liveAim = null;
		h.rev = 0;
		h.downT = this.time;
		h.downCause = null;
		this.countDown(h, from);
		this.horde?.combat.clearHero(h);
		this.fx.push(['down', h.pid]);
		this.events.onDown(h);
		this.runLog?.down(this, h, from);
	}

	rename(pid, name) {
		const m = this.members.get(pid);
		if (!m) return;
		m.name = name;
		const h = this.heroes.get(pid);
		if (h) h.name = name;
		if (this.state === 'lobby') this.sendLobby();
	}

	lobbyMsg() {
		return {
			t: 'lobby', code: this.code, host: this.host, mode: this.mode, map: this.lobbyMap(),
			...(this.smithy ? { smithy: true } : {}),
			...(this.forgeItems ? { forgeItems: true } : {}),
			...(this.forgeLevels ? { forgeLevels: true } : {}),
			...(this.forgeLevels && this.weaponPaths ? { weaponPaths: true } : {}),
			dailySelected: this.dailySelected, daily: this.isHorde || this.isLiving ? null : this.daily ?? dailyInMode(this.dailyPreview, this.mode),
			ruleset: this.ruleset, directorPid: this.directorPid, open: this.open, lateJoin: this.lateJoin,
			bossSchedule: this.isHorde ? { type: HORDE_BOSS_TYPE, at: HORDE_BOSS_AT } : null,
			startsAt: this.startsAt, serverNow: Date.now(),
			inviteBatchId: this.inviteBatch?.id ?? null, inviteRevision: this.inviteRevision,
			players: [...this.members.values()].map(({ pid, name, hero, ready, color, role, cos, hat, loan, wear, seat, putKey }) => ({ pid, name, putKey, hero, ready, color, role, cos: cos ?? null, hat: hat ?? null, loan: !!loan, wear: wear ?? null, seat, ...(this.sandboxes.has(pid) ? { sandbox: true } : {}) })),
		};
	}

	sendLobby() {
		const paths = this.weaponPaths && this.forgeLevels;
		if (paths !== this.announcedPaths) {
			this.announcedPaths = paths;
			for (const member of this.members.values()) member.ready = false;
			// Отмена сама рассылает лобби с новым правилом и снятой готовностью.
			if (this.cancelStart()) return;
		}
		const back = sandboxSweep(this);
		this.broadcast(this.lobbyMsg());
		// The bundles at the fire come after the lobby, as on a reconnect.
		for (const pid of back) this.send(pid, this.circle.msg());
	}

	startMsg() {
		return {
			t: 'start', mode: this.mode, map: this.runMap, len: this.runLength, daily: this.daily, paused: this.frozen, menu: this.paused,
			mobilityRun: this.runLog?.id, serverNow: Date.now(),
			...(this.smithy ? { smithy: true, smithyOpen: this.smithyOpen } : {}),
			...(this.forgeItems ? { forgeItems: true } : {}),
			...(this.forgeLevels ? { forgeLevels: true } : {}),
			...(this.forgeLevels && this.weaponPaths ? { weaponPaths: true } : {}),
			ruleset: this.ruleset, directorPid: this.directorPid, arena: this.isHorde ? HORDE_ARENA : null,
			roundId: this.horde?.roundId ?? null,
			bossSchedule: this.isHorde ? { type: HORDE_BOSS_TYPE, at: HORDE_BOSS_AT } : null,
			// Клиент возобновляет отправку pos с этой точки. Округление имитирует шаг и прерывает стойку.
			players: [...this.heroes.values()].map((h) => ({ pid: h.pid, name: h.name, hero: h.hero, color: h.color, cos: h.cos, hat: h.hat ?? null, ...combatLook(h), x: h.x, y: h.y, fx: h.fx, fy: h.fy, dashRequest: h.dashRequest ?? 0 })),
			broken: this.brokenList ?? [],
			...(this.mapFinds ? { findField: this.mapFinds.field(), findLive: this.mapFinds.live(this), findTime: this.time } : {}),
		};
	}

	// #369: возвращаем игроку то, что ещё видно на поле.
	resumeRelicField(events = []) {
		const rows = [];
		for (const [kind, zones] of [['salt', this.salts], ['camp', this.camps]]) {
			for (const z of zones ?? []) if (!z.bossItem && z.t > this.time) {
				const row = [kind, Math.round(z.x), Math.round(z.y), z.r, z.t];
				if (kind === 'camp') row.push(z.born);
				rows.push(row);
			}
		}
		const itemCones = new Set();
		for (const h of this.heroes.values()) {
			const cone = h.itemLight?.cone;
			if (cone) itemCones.add(cone.fx);
			if (h.lanternT > this.time) {
				rows.push(['ilight', h.pid, h.lanternT, RELIC_IDS.indexOf('lantern')]);
			}
			if (cone?.end > this.time) rows.push([...cone.fx, cone.born, cone.end]);
			if (h.beaconT > this.time) rows.push(['ilight', h.pid, h.beaconT, RELIC_IDS.indexOf('beacon')]);
		}
		// Эти события уже представлены в состоянии поля на момент ключевого снимка.
		const pending = [];
		for (const [i, ev] of events.entries()) {
			const itemUse = ev[0] === 'use' && ['camp', 'salt', 'lantern', 'beacon'].includes(RELIC_IDS[ev[2]]);
			if (itemUse || ev[0] === 'salt' || ev[0] === 'camp' || ev[0] === 'ilight' || itemCones.has(ev)) pending.push(i);
		}
		if (pending.length) return { rows, pending };
		if (rows.length) return { rows };
	}

	// Re-sends current state to a reconnected player.
	resync(pid, protocolChanged = false) {
		if (this.daily && isLegacy(pid)) { this.send(pid, { t: 'err', msg: 'Обновите страницу, чтобы участвовать в испытании дня' }); return; }
		if (this.isHorde && !isCompatible(pid)) {
			this.send(pid, { t: 'err', msg: 'Игра обновилась — обновите страницу (F5), чтобы играть за орду' });
			return;
		}
		if (this.state === 'lobby') {
			if (protocolChanged) this.sendLobby();
			else this.send(pid, this.lobbyMsg());
			this.sendChat(pid);
			this.send(pid, this.circle.msg());
			this.sandboxes.get(pid)?.resync(pid);
			return;
		}
		if (this.state === 'play' && this.lateDrafts.has(pid)) {
			const h = this.lateDrafts.get(pid);
			this.send(pid, this.lateMsg(h));
			this.sendPassives(h);
			if (h.lastForge) this.send(pid, h.lastForge);
			if (h.offer) this.sendOffer(h);
			this.sendChat(pid);
			return;
		}
		if (this.state === 'play') {
			this.needKey?.add(pid);
			const start = this.startMsg();
			// Граница очереди отделяет применения до возврата от новых применений союзников.
			start.relicResume = { sq: this.snapCodec.sq + 1, fxCount: this.fx.length };
			// #634: only the reconnecting player missed earlier launches. A queued
			// launch can already have hit, so it need not be among the live shots.
			const live = this.hostile.filter(s => s.fanShot && s.life > 0).map(s => s.fanShot);
			if (live.length || this.pendingFan) start.fan = { live, pending: this.pendingFan ?? [] };
			this.send(pid, start);
			const h = this.heroes.get(pid);
			if (h) {
				// #399: replay the finishing cause privately, without rebuilding the five-second damage list.
				const down = h.downCause;
				if (this.isHorde && h.st === 1 && down && down.downT === h.downT && down.roundId === this.horde.roundId) {
					this.send(pid, { t: 'down-report', pid, restored: true, roundId: down.roundId, cause: down.cause });
				}
				if (h.smithy) sendSmithy(this, h);
				sendBossHand(this, h);
				this.sendEmbers(h);
				this.sendPassives(h);
				this.sendRelics(h);
				// #93: a later caravan/outpost must not overwrite the receipt for a pending forge pick.
				// Keep the event as the outer message for older clients.
				if (h.lastReforge) this.send(pid, h.lastForge && h.lastForge !== h.lastReforge
					? { ...h.lastReforge, forge: h.lastForge } : h.lastReforge);
			}
			if (h?.offer) this.sendOffer(h);
			// A paused solo game has no next tick to deliver the key requested above.
			if (this.frozen && this.isSolo()) {
				this.snapshot();
				if (!needsLegacyRows(pid)) this.send(pid, this.pauseMsg());
			}
			// #208: the finale's telegraphs under way (a Midnight with its islands too), with the time they have left.
			const tele = this.fin?.lord && !this.fin.lord.dead ? this.finTeleNow() : [];
			const pose = this.resumeLordPose();
			if (tele.length || pose) this.send(pid, { t: 'tele', tm: round3(this.time), fx: tele, pose });
			if (pid === this.directorPid) this.horde?.sendState();
			this.horde?.combat.sendStatus(pid);
			this.horde?.sendResync?.(pid);
		} else if (this.state === 'over' && this.overMsg) {
			this.send(pid, this.overMsg);
		}
		this.sendChat(pid); // after the state messages, which reconnecting clients expect first
	}

	handle(pid, msg) {
		const m = this.members.get(pid);
		if (!m) return;
		if (this.isHorde && !isCompatible(pid)) {
			this.send(pid, { t: 'err', msg: 'Игра обновилась — обновите страницу (F5), чтобы играть за орду' });
			return;
		}
		if (this.sandboxes.has(pid) && sandboxPlay(this, pid, msg)) return;
		switch (msg.t) {
			case 'sandbox':
				sandboxAction(this, pid, msg, Sandbox);
				break;
			case 'chat': {
				const r = this.chat.accept(pid, m.name, msg.text, msg.cid, m.wear, m.role === 'hero' ? m.hero : null);
				if (r.error) this.send(pid, { t: 'chat-err', code: this.code, cid: r.cid, msg: r.error });
				else if (r.duplicate) this.send(pid, { t: 'chat', code: this.code, m: r.message });
				else {
					this.broadcast({ t: 'chat', code: this.code, m: r.message });
					this.onChat?.(this, r.message);
				}
				break;
			}
			case 'ruleset': {
				if (this.state !== 'lobby') break;
				const error = pid === this.host ? this.setRuleset(msg.id) : 'Правила выбирает хост';
				if (error) this.send(pid, { t: 'err', msg: error });
				else this.sendLobby();
				break;
			}
			case 'role': {
				const error = this.setRole(pid, msg.role);
				if (error) this.send(pid, { t: 'err', msg: error });
				else this.sendLobby();
				break;
			}
			case 'horde':
				if (this.state === 'play' && this.isHorde && pid === this.directorPid && m.role === 'director') this.horde.handle(msg);
				else this.send(pid, { t: 'err', msg: 'Управление ордой доступно только полководцу во время игры' });
				break;
			case 'hero': {
				const hero = sanitizeHero(msg.hero);
				if (this.state === 'lobby' && hero) {
					// #391: the first request wins; the second keeps his hero and gets the lobby that shows who took it.
					const holder = m.role !== 'director' && this.heroHolder(hero, pid);
					if (holder) {
						this.send(pid, { t: 'err', msg: `${HEROES[hero].name} уже в отряде: его взял ${holder.name}` });
						this.send(pid, this.lobbyMsg());
						break;
					}
					if (!this.canTake(m, hero)) {
						this.send(pid, { t: 'err', msg: 'Этот герой ещё не открыт' });
						this.send(pid, this.lobbyMsg());
						break;
					}
					this.setHero(m, hero);
					this.sendLobby();
				}
				break;
			}
			case 'cos':
				// #19: look in the lobby only; ownership of a portal user is checked by the server before this.
				if (this.state === 'lobby' && m.role === 'hero') {
					m.cos = sanitizeCosmetic(msg.id);
					this.sendLobby();
				}
				break;
			case 'trophy': {
				if (!this.isLiving || this.state !== 'play' || this.outposts?.status !== 'active') break;
				const h = this.heroes.get(pid);
				if (!h?.trophies || (msg.i !== 0 && msg.i !== 1)) break;
				h.markedTrophy = msg.i;
				this.sendLiving(h);
				break;
			}
			case 'circle': {
				if (this.isLiving) break;
				// #432 «Круг у костра»: only in the lobby; a refusal is a toast for that member.
				if (this.state !== 'lobby' || this.isHorde) break;
				const error = this.circle.handle(pid, msg, m);
				if (error) this.send(pid, { t: 'err', msg: error });
				break;
			}
			case 'wear':
				// #139: title, sign and plate from «Лавка Свечника»; a portal user's purchases are checked by the server before this.
				if (this.state !== 'lobby' && this.state !== 'over') break;
				m.wear = sanitizeWear(msg.wear);
				if (this.state === 'lobby') this.sendLobby();
				break;
			case 'hat':
				// #138: same as the look; a guest's choice must at least be opened by the totals the browser sent.
				if (this.state === 'lobby' || this.state === 'over') {
					const id = sanitizeHat(msg.id);
					if (id && m.hatBase && !hatOwned(m.hatBase, id)) break;
					m.hat = id;
					// From the results screen («Надеть») the choice waits for the next lobby.
					if (this.state === 'lobby') this.sendLobby();
				}
				break;
			case 'heroes':
				if (this.isLiving) break;
				// A hero opened during the session (end of a run): the client resends its list.
				m.unlocked = sanitizeUnlocked(msg.heroes) ?? m.unlocked;
				// #391: the list may come after the player entered (a portal user's object is read later).
				if (this.state === 'lobby' && m.unlocked) {
					const own = m.unlocked.has(m.hero) || ![...m.unlocked].some((id) => !this.heroHolder(id, pid));
					// A hero for one night is never taken away; only a hero he could not have got is replaced.
					if (!own && !m.loan && m.role !== 'director') this.autoHero(m, m.hero);
					else this.setHero(m, m.hero);
					this.sendLobby();
				}
				break;
			case 'daily':
				if (this.isLiving) break;
				if (this.isHorde || this.state !== 'lobby' || this.startsAt !== null) break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Испытание выбирает хост' });
				else if (typeof msg.enabled === 'boolean') {
					this.dailySelected = msg.enabled;
					this.dailyPreview = dailyFor();
					this.daily = null;
					for (const member of this.members.values()) member.ready = false;
					this.sendLobby();
				}
				break;
			case 'mode':
				if (this.state !== 'lobby') break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Режим выбирает хост' });
				else if (this.setMode(msg.mode)) this.sendLobby();
				break;
			case 'room-open':
				if (this.state !== 'lobby' || typeof msg.open !== 'boolean') break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Доступ в комнату выбирает хост' });
				else { this.open = msg.open; this.sendLobby(); }
				break;
			case 'weapon-paths':
				if (this.state === 'lobby' && this.startsAt == null && pid === this.host && this.forgeLevels && typeof msg.enabled === 'boolean') {
					this.weaponPaths = msg.enabled;
					this.sendLobby();
				}
				break;
			case 'late-join':
				// Not a condition of the run: the host may still change it during the countdown, never inside the run.
				if (this.state !== 'lobby' || typeof msg.allow !== 'boolean') break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Вход в идущий забег выбирает хост' });
				else { this.lateJoin = msg.allow; this.sendLobby(); }
				break;
			case 'map':
				if (this.state !== 'lobby' || this.isHorde) break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Карту выбирает хост' });
				else if (this.setMap(msg.map)) this.sendLobby();
				break;
			case 'boss-focus':
			case 'boss-pick':
				if (this.paused) return; // меню закрывает карточки, вслепую не выбираем
				takeBossItem(this, this.heroes.get(pid), msg);
				return;
			case 'smithy':
			case 'evolution-ready':
			case 'evolution-focus':
			case 'evolution-pick':
			case 'smithy-open':
				smithyAction(this, pid, msg);
				break;
			case 'pause':
				// A drafting latecomer has no hero on the field and must not hold someone else's solo run.
				if (this.lateDrafts.has(pid)) break;
				// #112: a late menu request must not take over an offer's freeze. Until the
				// next tick after the pick, updateFrozen would have no change to announce.
				if (msg.v === true && (this.frozen || this.heroes.get(pid)?.offer)) break;
				this.setPaused(msg.v === true);
				break;
			case 'quit':
				// Solo only: leave the run for the room lobby without results.
				if (this.state === 'play' && this.isSolo() && this.heroes.has(pid)) this.toLobby();
				break;
			case 'ready':
				if (this.state === 'lobby') {
					m.ready = msg.v === true;
					this.sendLobby();
				}
				break;
			case 'start':
				if (this.state !== 'lobby') break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Начать игру может только хост' });
				else if (this.startsAt === null) this.start();
				break;
			case 'cancel-start':
				if (pid === this.host) this.cancelStart();
				break;
			case 'again':
				if (this.state !== 'over') break;
				if (pid !== this.host) this.send(pid, { t: 'err', msg: 'Перезапустить может только хост' });
				else this.toLobby();
				break;
			case 'pos':
				this.onPos(pid, msg);
				break;
			case 'tug': // #208 wave 2: tearing free of «Капкан»
				this.onTug(pid, msg);
				break;
			case 'dash-hold':
				confirmRope(this, this.heroes.get(pid), msg);
				break;
			case 'dash-release': {
				const h = this.heroes.get(pid);
				if (h && msg.run === this.runLog?.id && msg.request === h.dashAcceptedRequest) {
					if (h.dash) h.dash.held = false;
					delete h.ropeOffer;
				}
				break;
			}
			case 'spirit':
				steerSpirit(this, this.heroes.get(pid), msg);
				break;
			case 'dash':
				requestDash(this, pid, msg);
				break;
			case 'use':
				this.onUse(pid);
				break;
			case 'mark':
				this.onMark(pid, msg);
				break;
			case 'pick':
				this.onPick(pid, msg);
				break;
			case 'reroll':
				this.onReroll(pid, msg);
				break;
			case 'ban':
				this.onBan(pid, msg);
				break;
			case 'skip':
				this.onSkip(pid, msg);
				break;
			case 'kf':
				this.needKey?.add(pid);
				break;
		}
	}

	toLobby() {
		this.daily = null;
		this.startsAt = null;
		this.state = 'lobby';
		if (!this.members.has(this.directorPid)) this.directorPid = null;
		this.paused = false;
		this.frozen = false;
		this.heroes.clear();
		this.resetSim();
		for (const m of this.members.values()) {
			m.ready = false;
			if (m.nextWear) { m.wear = m.nextWear; delete m.nextWear; }
		}
		// #391: a hero for one night lasts one run. At the next lobby a borrower with an own free hero gets it back;
		// with the shortage still on he keeps the borrowed one (or picks another free one for the night).
		// A return frees the borrowed hero, which may be another borrower's own one: repeat until nobody changes.
		for (let changed = true; changed;) {
			changed = false;
			for (const m of this.members.values()) {
				if (!m.loan || m.role === 'director' || ![...m.unlocked].some((id) => !this.heroHolder(id, m.pid))) continue;
				this.autoHero(m, null);
				changed = true;
			}
		}
		this.sendLobby();
	}

	resetSim() {
		this.mapFinds = null;
		if (this.isLiving) {
			this.livingMisses = 0;
			this.affinityOff = true;
		}
		this.smithyClock = null;
		this.smithyOpen = false;
		this.time = 0;
		this.lateDrafts = new Map();
		this.departed = new Set();
		this.controlCredited = new Set();
		this.runHeroes = new Map();
		this.bossKills = 0;
		this.bossChests = 0;
		this.aegisTaken = 0;
		this.bossFieldSeq = 0;
		this.bossFields = [];
		this.bossTrophies = [];
		// #138: a new run checks hats on its own clock and starts with nobody fallen.
		this.hatCheckT = 0;
		this.anyDown = false;
		if (this.isHorde) this.runLength = HORDE_SECONDS;
		this.tscale = this.isHorde ? 1 : timeScale(this.runLength);
		this.xpMul = this.isHorde ? 1 : MODES[this.mode].seconds === this.runLength ? MODES[this.mode].xpMul : this.tscale;
		this.bossAt = this.isHorde ? [] : bossTimes(this.runLength);
		// До выхода Владыки остаётся 70 секунд на бой и пять на сундук.
		if (this.forgeLevels && this.mode === 'lunch' && this.runLength === MODES.lunch.seconds) this.bossAt[3] -= 15;
		this.modeHp = !this.isHorde && MODES[this.mode].seconds === this.runLength ? modeHpMul(this.mode, this.heroCount) : 1;
		this.modeDmg = !this.isHorde && MODES[this.mode].seconds === this.runLength ? modeDmgMul(this.mode, this.heroCount) : 1;
		this.crowdHp = !this.isHorde && MODES[this.mode].seconds === this.runLength ? crowdMul(this.mode, 'hp', this.heroCount) : 1;
		this.crowdDmg = !this.isHorde && MODES[this.mode].seconds === this.runLength ? crowdMul(this.mode, 'dmg', this.heroCount) : 1;
		this.paused = false;
		this.frozen = false;
		this.kills = 0;
		this.tickNo = 0;
		this.contactFrames = null;
		this.wardGiftFxShown = new WeakSet();
		this.nextId = 1;
		this.enemies = [];
		this.projectiles = [];
		this.coldWaves = [];
		this.gems = [];
		this.xpHot = this.xpCool = 0; // #156: xp collected hot / cooled
		this.puddles = [];
		this.emberTimes = null;
		this.bosses = [];
		this.bossIdx = 0;
		// #199: the last regular boss sized by BOSS_POWER: { group, dealt, near (s with an alive hero close), nearMark }.
		this.bossTrack = null;
		this.bossPlan = shuffle([...BOSS_POOL]);
		this.hostile = [];
		this.smokes = [];
		// #151 wave 2: a new run must not inherit the last run's salt circles, camps or dropped items (and their owners).
		this.salts = [];
		this.camps = [];
		this.relicDrops = [];
		this.contactEnemy = null;
		this.outposts = null;
		this.caravan = null;
		this.nextCaravanTry = 0;
		this.blasts = [];
		this.traps = [];
		this.items = [];
		this.broken = new Set();
		this.brokenList = [];
		this.nextEliteT = ELITE_START / this.tscale;
		this.nextInvasionT = INVASION.from / this.tscale;
		this.peaks = this.isHorde ? [] : peakSchedule(this.runLength, this.bossAt);
		// v21 finale: plan (absolute times) or null for runs too short for it; this.fin lives from the prelude on.
		const fight = this.isHorde ? 0 : finaleFight(this.runLength);
		this.finPlan = fight ? { warn: this.runLength - fight - FINALE.prelude - FINALE.warn, pre: this.runLength - fight - FINALE.prelude, lord: this.runLength - fight, fight } : null;
		this.swarm = initSwarm(this);
		this.fin = null;
		this.finWarned = false;
		this.finDmg = 1;
		this.grade = 0;
		this.peakIdx = 0;
		this.peakWarned = 0;
		this.peak = null;
		this.nextGemSweep = GEM_SWEEP_EVERY;
		this.nextGroundCall = GROUND_CALL_EVERY;
		this.groundCallWarnings = [];
		this.nextMagnetT = MAGNET_ITEM_EVERY;
		this.critFx = 0;
		this.orbs = [];
		this.steams = [];
		this.banners = [];
		this.reactN = Object.fromEntries(REACTION_IDS.map((id) => [id, 0]));
		this.reactFx = 0;
		this.timers = [];
		this.synergy = 0;
		this.spawnAcc = 0;
		this.arrivals = [];
		this.entrySize = null;
		this.fx = [];
		this.enemyDrops = null;
		this.pendingFan = null;
		this.hitFx = 0;
		this.heatJumps = 0;
		this.dieFx = 0;
		this.grid = new Grid(CELL);
		this.q1 = [];
		this.q2 = [];
		this.q3 = [];
		this.overMsg = null;
		this.SRC_STAR = SRC_STAR;
		this.specialT = Object.fromEntries(SPECIAL_IDS.map((id) => [id, 0]));
		this.routes = newRoutes(this);
		this.events = this.isLiving ? new LivingEncounters(this) : new Events(this);
		this.eventSlots = [...this.members.keys()].every(isCompatible) && !this.daily && !this.isHorde && !this.isLiving && this.runLength === MODES[this.mode].seconds
			? new EventSlots(this) : null;
		this.horde = this.isHorde ? new HordeMode(this) : null;
		this.resultReason = null;
	}

	cancelStart(startsAt = this.startsAt) {
		if (this.state !== 'lobby' || startsAt === null || this.startsAt !== startsAt) return false;
		this.startsAt = null;
		this.daily = null;
		this.inviteRevision++;
		this.sendLobby();
		return true;
	}

	lockDaily(now = Date.now(), contract = this.daily ?? dailyFor(now)) {
		this.daily = !this.isHorde && this.dailySelected ? Object.freeze({ ...dailyInMode(contract, this.mode), mode: this.mode }) : null;
	}

	// Compare and lock the same UTC snapshot for direct and scheduled starts.
	prepareDaily(now = Date.now()) {
		if (this.isHorde) { this.dailySelected = false; this.daily = null; return true; }
		if (this.dailySelected && !this.daily) {
			const next = dailyFor(now);
			if (next.day !== this.dailyPreview.day || next.version !== this.dailyPreview.version) {
				this.dailyPreview = next;
				for (const member of this.members.values()) member.ready = false;
				this.sendLobby();
				this.send(this.host, { t: 'err', msg: 'Условия дня изменились. Проверьте их и начните заново' });
				return false;
			}
			this.lockDaily(now, next);
		} else if (!this.dailySelected) this.daily = null;
		return true;
	}

	start() {
		if (this.dailySelected && [...this.members.keys()].some(pid => isLegacy(pid))) {
			if (this.startsAt !== null) this.cancelStart();
			this.send(this.host, { t: 'err', msg: 'Перед испытанием дня всем игрокам нужно обновить страницу' });
			return false;
		}
		if (!this.isHorde && !this.dailySelected && this.members.size >= 2 && [...this.members.keys()].some(pid => !isCompatible(pid))) {
			if (this.startsAt !== null) this.cancelStart();
			this.broadcast({ t: 'err', msg: 'Перед совместным забегом всем игрокам нужно обновить страницу' });
			return false;
		}
		if (!this.prepareDaily()) return false;
		if (this.daily) this.daily = Object.freeze({ ...this.daily, players: this.members.size });
		this.startsAt = null;
		if (this.isHorde && [...this.members.keys()].some((pid) => !isCompatible(pid))) {
			this.send(this.host, { t: 'err', msg: 'Игра обновилась — обновите страницу (F5), чтобы играть за орду' });
			return false;
		}
		if (this.isHorde && (this.members.get(this.directorPid)?.role !== 'director' || this.heroCount < 1 || this.heroCount > HORDE_MAX_HEROES)) {
			this.send(this.host, { t: 'err', msg: 'Для Орды нужны один полководец и от одного до четырёх героев' });
			this.sendLobby();
			return false;
		}
		this.runMap = this.lobbyMap();
		this.resetSim();
		if (this.smithy) {
			this.smithyClock = smithyClock(this.mode, this.forgeItems, this.forgeLevels);
			if (this.forgeLevels && this.weaponPaths) this.smithyClock.weaponPaths = true;
		}
		this.forgeQueue = null;
		this.circle?.reset(); // #432: unopened bundles go back to their owners
		this.sandboxes.clear(); // #708: everyone plays from here on
		this.state = 'play';
		this.heroes.clear();
		const members = [...this.members.values()];
		this.runDirectorName = this.isHorde ? this.members.get(this.directorPid)?.name ?? '' : null;
		const list = members.filter((m) => !this.isHorde || m.role === 'hero');
		this.hornContacts = null;
		this.landingPushes = null;
		this.nextAuthor = 1;
		this.runUids = members.map((m) => m.uid).filter(Boolean);
		list.forEach((m, i) => {
			const a = (i / list.length) * Math.PI * 2;
			const r = list.length > 1 ? 50 : 0;
			const h = makeHero(m, Math.cos(a) * r, Math.sin(a) * r, this.isLiving);
			h.author = this.nextAuthor++;
			if (this.smithyClock) initSmithy(this, h);
			else h.recent = this.recentWeapons(m);
			this.equip(h);
			this.recalcMods(h);
			h.hp = h.maxHp;
			this.heroes.set(m.pid, h);
		});
		if (this.isHorde) this.runHeroes = new Map(this.heroes);
		this.runLog = new RunLog(this);
		if (this.smithy && !this.daily && !this.isHorde && !this.isLiving && Number.isFinite(this.runLength)
			&& list.every(m => isCompatible(m.pid))) this.mapFinds = new MapFinds(this, this.runLog.id);
		this.snapCodec = new SnapshotEncoder(SNAP_STRIDE);
		this.itemSnapshot = null;
		this.needKey = new Set();
		this.consumedAttacks = new Map();
		this.broadcast(this.startMsg());
		if (this.isLiving) for (const h of this.heroes.values()) this.sendLiving(h);
		if (this.smithyClock) for (const h of this.heroes.values()) sendSmithy(this, h);
		this.horde?.sendState();
		this.horde?.combat.sendStatus();
		return true;
	}

	equip() {} // #708: the sandbox deals its cards here

	// --- solo pause: the menu (Esc / ⏸) and an open level-up offer both stop the tick ---

	isSolo() {
		return !this.isHorde && this.heroes.size === 1;
	}

	setPaused(on) {
		if (this.state !== 'play' || (on && !this.isSolo())) return;
		this.paused = on;
		this.updateFrozen();
	}

	pauseMsg() {
		const msg = { t: 'pause', on: this.frozen, menu: this.paused, ...(this.smithyClock ? { smithy: this.smithyOpen } : {}) };
		if (this.frozen && this.isSolo() && !needsLegacyRows(this.heroes.keys().next().value)) msg.keySq = this.snapCodec.sq;
		return msg;
	}

	updateFrozen() {
		if (this.isHorde) {
			this.paused = false;
			if (this.frozen) { this.frozen = false; this.broadcast({ t: 'pause', on: false, menu: false }); }
			return;
		}
		const solo = this.isSolo();
		if (!solo) this.paused = this.smithyOpen = false;
		const offer = solo && [...this.heroes.values()].some((h) => h.offer || (h.pathDraft && h.smithyChoice?.kind === 'evolution'));
		const away = this.heroes.size > 0 && [...this.heroes.values()].every((h) => h.offline);
		const frozen = this.state === 'play' && (this.paused || this.smithyOpen || offer || away);
		if (frozen === this.frozen) return;
		this.frozen = frozen;
		if (frozen && this.isLiving) for (const h of this.heroes.values()) h.liveAim = null;
		// The last tick's state goes out first so the client freezes on it.
		if (frozen && this.tickNo % SNAPSHOT_EVERY !== 0) this.snapshot();
		this.broadcast(this.pauseMsg());
	}

	// #22 team mark: the server takes the hero position (never the client's) and keeps one mark per cooldown.
	// #22/#135: marks need a team. In the Horde only heroes mark, and only when there are at least two of them.
	marksOn() {
		return this.isHorde ? this.heroes.size >= 2 : !this.isSolo();
	}

	onMark(pid, msg) {
		if (this.state !== 'play' || !this.marksOn() || typeof msg.kind !== 'string') return;
		const h = this.heroes.get(pid);
		const kind = MARK_INDEX.get(msg.kind);
		if (!h || kind === undefined || (h.mark && this.time < h.mark.ready)) return;
		h.mark = { kind, x: h.x, y: h.y, until: this.time + MARKS.life, ready: this.time + MARKS.cooldown };
	}

	onPos(pid, msg) {
		if (this.state !== 'play' || this.frozen) return;
		const h = this.heroes.get(pid);
		if (!h || h.st !== 0) return;
		// While the dash acknowledgement is in flight, accept aim only for the
		// exact accepted request. Never accept coordinates from the old epoch.
		const pending = this.isLiving && msg.dashRequest > 0 && msg.dashRequest === h.dashAcceptedRequest
			&& msg.epoch + 1 === h.moveEpoch;
		if (!pending && (msg.epoch ?? 0) !== (h.moveEpoch ?? 0)) return;
		if (this.isLiving && !h.offline) {
			const {ax, ay} = msg;
			const valid = Number.isInteger(ax) && Number.isInteger(ay) && Math.abs(ax) <= 1 && Math.abs(ay) <= 1;
			const len = valid ? Math.hypot(ax,ay) : 0;
			h.liveAim = len ? {x:ax/len, y:ay/len} : null;
			h.liveAimUntil = this.time + .4;
			if (h.trap && Number.isSafeInteger(msg.seq) && msg.seq > 0) h.posAck = msg.seq;
		}
		if (h.dash || h.trap || pending || (this.isLiving && msg.dashRequest !== undefined)) return;
		const x = num(msg.x), y = num(msg.y);
		if (x !== null && y !== null) {
			const pos = this.isHorde ? clampHordePosition(x, y, PLAYER_RADIUS) : { x: clamp(x, -WORLD_LIMIT, WORLD_LIMIT), y: clamp(y, -WORLD_LIMIT, WORLD_LIMIT) };
			const tx = pos.x, ty = pos.y;
			const elapsed = clamp(this.time - h.lastPosT, 0, 1);
			let maxStep = h.speed * h.mods.speedMul * (hideKind(this,h) === 'fast' ? 1.25 : 1) * mountSpeed(h, this.time) * elapsed * 1.5 + 30;
			if (this.isHorde) {
				const slow = this.horde.heroSpeedMul(h);
				const speed = h.speed * h.mods.speedMul * slow;
				const packetElapsed = clamp(this.time - (h.hordeMoveAt ?? 0), 0, 1);
				const stale = packetElapsed > HORDE_POS_JITTER_SECONDS;
				// Ordinary jitter may catch up. A stale packet gets only the current tick,
				// never movement backdated across warnings or a queued formation's birth.
				const budgetElapsed = stale ? 1 / TICK_HZ : packetElapsed;
				const credit = stale ? 0 : (h.hordeMoveCredit ?? 30 * slow);
				h.hordeMoveCredit = Math.min(speed * 1.1 + 30 * slow,
					credit + speed * budgetElapsed * 1.1);
				h.hordeMoveAt = this.time;
				maxStep = h.hordeMoveCredit;
			}
			const dx = tx - h.x, dy = ty - h.y;
			const d = Math.hypot(dx, dy);
			// Credit belongs to this position interval. Standing still cannot bank it for a later leap.
			if (this.isHorde) h.hordeMoveCredit = 0;
			if (d > 0.5) {
				h.mvx = dx / d;
				h.mvy = dy / d;
				h.movedT = this.time;
			}
			if (d <= maxStep) {
				h.x = tx;
				h.y = ty;
			} else {
				h.x += (dx / d) * maxStep;
				h.y += (dy / d) * maxStep;
			}
			if (this.fin) [h.x, h.y] = clampToRing(h.x, h.y, this.fin.cx, this.fin.cy, this.fin.r - PLAYER_RADIUS);
			this.horde?.confine(h, PLAYER_RADIUS);
			// Several positions can share one server tick. Keep the last sample’s intent.
			h.lastPosStill = d <= 0.01;
			h.lastPosT = this.time;
			if (Number.isSafeInteger(msg.seq) && msg.seq > 0) h.posAck = msg.seq;
		}
		const fx = num(msg.fx), fy = num(msg.fy);
		if (fx !== null && fy !== null) {
			const l = Math.hypot(fx, fy);
			if (l > 0.01) {
				h.fx = fx / l;
				h.fy = fy / l;
			}
		}
	}

	// --- level-up offers ---

	// `boost` — extra chance for «Кузня удачи» (small chest); `floor` — lowest rarity of the best card (chests).
	// `spin` — a boss chest: the client reveals the cards one by one.
	healLiving(h, amount) { return livingHeal(this,h,amount); }

	livingEvent(event) {
		if (event === 'caravan') this.caravan.cargo = draft.cargo();
		for (const h of this.heroes.values()) {
			if (event === 'outposts') h.trophies = draft.trophies(h);
			this.sendLiving(h);
		}
	}

	sendLiving(h) {
		const caravan = this.caravan, active = this.outposts?.status === 'active';
		this.send(h.pid, { t:'living', build:{...h.build}, odds:draft.odds(this),
			cargo: caravan && !['claimed','expired'].includes(caravan.status) ? caravan.cargo : null,
			expires: caravan?.expires, trophies: active ? h.trophies : null, mark:h.markedTrophy ?? 0,
			gold:h.gold, best:h.livingBest });
	}

	livingAward(h, id, source, count = 1) {
		const before = h.maxHp;
		draft.collect(h,id,count);
		this.recalcMods(h);
		if (!h.st) h.hp += h.maxHp - before;
		if (CARDS[id].rar === 3) h.gold.push({ id, source, at: Math.round(this.time) });
		this.sendLiving(h);
	}

	queueLiving(h, source) {
		h.livingQueue.push(source);
		if (h.offer) h.queue++;
		else h.offer = this.makeChoices(h);
		this.sendOffer(h);
	}

	grantOwnCard(h, boost, floor) {
		if (h.pathDraft) return grantOwnCard(this, h);
		return this.grantOffer(h, boost, floor);
	}

	grantOffer(h, boost = false, floor = 0, spin = false, elite = false) {
		if (this.isLiving) {
			const source = floor === CHEST_FLOOR.elite ? (boost ? 'opener' : 'elite') : floor ? 'curse' : 'level';
			return this.queueLiving(h,source);
		}
		if (h.smithy) return smithyReward(this, h, 'chest');
		if (boost) h.boostQueue++;
		if (spin) h.spinQueue++;
		if (elite) h.eliteQueue++;
		if (floor > 0) h.floors.push(floor);
		if (h.offer) {
			h.queue++;
			this.sendOffer(h);
		} else {
			h.offer = this.makeChoices(h);
			this.sendOffer(h);
		}
	}

	// Embers taken so far: the HUD shows the totals (v20).
	sendEmbers(h) {
		this.send(h.pid, { t: 'emb', e: { ...h.embers } });
	}

	sendPassives(h) {
		if (this.isLiving) return this.sendLiving(h);
		this.send(h.pid, { t: 'ps', levels: Object.fromEntries(h.passives), values: { ...h.pval } });
	}

	// #40 / #151: the item slots for the HUD (a spent totem leaves its place empty); `ready` — game time the active one is ready.
	sendRelics(h) {
		this.send(h.pid, { t: 'rel', ids: [...h.relics], ready: { ...h.relicReady }, time: round3(this.time) });
	}

	// `rerolled` marks the reply to an accepted reroll, so the client deals it as a new draw.
	sendOffer(h, rerolled = false) {
		if (this.isLiving && h.st !== 0 && h.offer) return;
		const signature = JSON.stringify(h.offer);
		if (h.offer !== h.sentOffer || signature !== h.offerSignature) {
			h.offerEpoch = this.offerSequence = (this.offerSequence ?? 0) + 1;
			h.sentOffer = h.offer;
			h.offerSignature = signature;
		}
		const swap = h.offer?.[0]?.kind === 'swap';
		const closed = !h.offer?.length;
		const draft = this.lateDrafts?.get(h.pid) === h; // #9: no skip experience in the catch-up draft
		this.send(h.pid, {
			t: 'lvl', choices: closed ? null : h.offer, closed: closed || undefined, offerEpoch: h.offerEpoch, pending: h.queue, rerolls: swap ? 0 : h.rerolls, bans: h.bans, spin: !swap && h.offerSpin ? 1 : undefined, skipXp: swap || draft ? 0 : SKIP_XP,
			rerolled: rerolled || undefined,
			slots: this.isLiving ? [1,1,0,0] : [h.weapons.size, MAX_WEAPONS, h.passives.size, MAX_PASSIVES],
			...(this.isLiving ? { source: h.livingDeal?.source } : {}),
			relicSlots: [h.relics.size, MAX_RELICS, this.activeRelic(h) ? 1 : 0, MAX_ACTIVE_RELICS],
		});
	}

	// Untokened internal/legacy callers remain compatible until an asynchronous reward
	// replaces their offer. Browser actions always echo the epoch sent with `lvl`.
	acceptOfferAction(h, msg = {}) {
		if (!h || h.smithy) return false;
		if (this.isLiving && h.st !== 0) return false;
		const epoch = msg.offerEpoch;
		if (h.offer && ((epoch === undefined && !h.offerEpochRequired)
			|| (Number.isSafeInteger(epoch) && epoch === h.offerEpoch))) {
			if (epoch !== undefined) h.offerEpochRequired = true;
			return true;
		}
		// Game.pick updates passives optimistically. A stale pick must restore the
		// authoritative inventory as well as reopening the current card array.
		this.sendPassives(h);
		this.sendOffer(h);
		return false;
	}

	// Weighted offer (G4): slot 1 — upgrade of something owned, slot 2 — 50/50 upgrade or new, slot 3 — anything.
	// A new weapon is offered in at most every other offer; low hp turns slot 3 into healing.
	// A reroll keeps the chest boost and rarity floor of the offer it replaces.
	makeChoices(h, reroll = false) {
		if (this.isLiving) {
			if (reroll) return draft.redraw(h);
			const source = h.livingQueue.shift() ?? 'level';
			const cards = draft.draw(h,source);
			if (source === 'gold') h.goldOffers.push(Math.round(this.time));
			return cards;
		}
		// The altar swap is built for a fresh offer only: a reroll keeps rerolling the regular cards.
		if (h.swapPending && !reroll) {
			const swap = this.swapCards(h);
			if (swap.length) return swap;
			h.swapPending = false;
		}
		const cards = this.rollChoiceCandidates(h, reroll);
		for (const card of cards) this.applyCardReforge(h, card);
		return cards;
	}

	regularChoicePool(h) {
		const ups = [], newW = [], newP = [];
		for (const id of [...WEAPON_IDS, ...DUO_IDS, ...EVO_IDS]) {
			const w = h.weapons.get(id);
			const W = weaponDef(id);
			if (h.banned.has('weapon:' + id)) continue;
			if (w) {
				if (w.lvl < weaponMaxLevel(id)) {
					const up = { id, kind: 'weapon', name: W.name, icon: W.icon, desc: upgradeDesc(id, w.lvl + 1), level: w.lvl + 1, duo: DUOS[id] ? 1 : undefined };
					this.lineageNote(h, up);
					ups.push(up);
				}
			} else if (WEAPONS[id] && !h.fused.has(id) && !h.evolved.has(id) && h.weapons.size < MAX_WEAPONS) {
				const card = { id, kind: 'weapon', name: W.name, icon: W.icon, desc: W.desc, level: 1 };
				newW.push(card);
				// The hero's starting weapon pulls its duo partners: weight ×2. #342: an owned rule-duo part late in the run
				// pulls its partner with weight ×RULE_DUO_PULL_WEIGHT.
				if (this.ruleDuoPull(h, id)) for (let k = 1; k < RULE_DUO_PULL_WEIGHT; k++) newW.push(card);
				else if (baseWeaponPull(h, id)) newW.push(card);
			}
		}
		for (const id of PASSIVE_IDS) {
			const lvl = h.passives.get(id) ?? 0;
			const P = PASSIVES[id];
			if ((P.coop && this.heroes.size < 2) || h.banned.has('passive:' + id)) continue;
			if (lvl ? lvl < MAX_LEVEL : h.passives.size < MAX_PASSIVES) {
				(lvl ? ups : newP).push({ id, kind: 'passive', name: P.name, icon: P.icon, desc: P.desc, level: lvl + 1 });
			}
		}
		return { ups, newW, newP };
	}

	rollChoiceCandidates(h, reroll) {
		if (!reroll) {
			h.offerBoost = h.boostQueue > 0;
			if (h.offerBoost) h.boostQueue--;
			h.offerFloor = h.floors.shift() ?? 0;
			h.offerSpin = h.spinQueue > 0;
			if (h.offerSpin) h.spinQueue--;
			h.offerElite = h.eliteQueue > 0;
			if (h.offerElite) h.eliteQueue--;
			// #40 / #151: a boss chest brings two items to choose from, an elite chest sometimes one; a reroll or a banish of
			// this offer keeps them (no new draw).
			// «Трофей отряда»: in a big party this boss chest's items went to another hero.
			const skip = h.offerSpin && h.trophyQueue.shift() === false;
			h.offerTrophy = h.offerSpin && !skip && this.bigParty();
			h.offerRelics = h.offerSpin ? (skip ? null : this.rollRelics(h, RELIC_BOSS_CARDS, true))
				: h.offerElite && this.canRollRelic(h) && Math.random() < RELIC_ELITE_CHANCE * (1 + h.mods.luck) ? this.rollRelics(h, 1) : null;
		} else h.offerSpin = false;
		const boost = h.offerBoost;
		h.offerNo++;
		this.updateCombos(h);
		const { ups, newW, newP } = this.regularChoicePool(h);
		shuffle(ups);
		shuffle(newW);
		shuffle(newP);
		const out = [];
		const used = new Set();
		let newWTaken = false;
		// A single weapon is a trap: new weapons are offered every time and marked as recommended.
		const lonely = h.weapons.size < 2;
		// v29: fewer than WEAPON_SHORT.count weapons by WEAPON_SHORT.frac of the run (live logs: two weapons and all picks in
		// artifacts by 5:00) — new weapons every offer, ahead of new artifacts, marked as recommended.
		const short = !lonely && h.weapons.size < WEAPON_SHORT.count && this.time >= WEAPON_SHORT.frac * this.runLength && newW.length > 0;
		const allowNewW = lonely || short || !h.lastOfferNewW;
		const take = (arr) => {
			for (const c of arr) {
				const key = c.kind + c.id;
				if (used.has(key) || (c.kind === 'weapon' && c.level === 1 && (newWTaken || !allowNewW))) continue;
				used.add(key);
				out.push(c);
				if (c.kind === 'weapon' && c.level === 1) newWTaken = true;
				return true;
			}
			return false;
		};
		const available = [...newW, ...newP];
		const compatible = shuffle(available.filter((c) => this.fitsBuild(h, c)));
		// #342: a late-pulled rule-duo partner leads a fresh pick with the fitting cards (the build chest's «fit» card does not).
		const late = newW.filter((c, i) => newW.indexOf(c) === i && !compatible.includes(c) && this.ruleDuoPull(h, c.id));
		const lead = late.length ? shuffle([...compatible, ...late]) : compatible;
		const fresh = () => short ? [...shuffle([...newW]), ...shuffle([...newP])]
			: Math.random() < 0.55 ? [...lead, ...shuffle(available)] : shuffle(available);
		// A ready duo goes to slot 1 (unless the player declined it recently).
		// An evolution or a ready duo goes to slot 1 (unless the player declined it recently).
		const forge = this.forgeCards(h);
		const evo = this.readyEvo(h);
		const ready = h.combos.find((c) => c.ready && !(h.duoDefer[c.id] > h.offerNo));
		// v20: a weapon ready for an overclock brings both variants as two cards (unless declined recently) — once the build
		// is nearly done: while two or more regular cards (upgrades or new picks) are available, the overclock waits.
		// An overclock replaces embers, it does not compete with upgrades (with it mid-run the human bot fell 43% → 27%).
		const regular = ups.length + (h.weapons.size < MAX_WEAPONS ? newW.length : 0) + newP.length;
		const ovr = forge.length || evo || ready || regular >= OVR_REGULAR_MAX ? null : this.readyOvr(h);
		const alternate = !short && h.offerFloor > 0 && !h.buildChestDone && compatible.length
			? shuffle(available.filter((c) => !this.fitsBuild(h, c) && c.kind === 'passive')) : [];
		if (!forge.length && !evo && !ready && alternate.length && compatible.some((c) => c.kind === 'passive' || allowNewW)) {
			take(this.buildChestPool(h, compatible));
			take(alternate);
			out[0].draft = 'fit';
			out[1].draft = 'pivot';
		} else if (forge.length) out.push(...forge);
		else if (evo) out.push(this.evoCard(h, evo));
		else if (ready) out.push(this.duoCard(h, ready));
		else if (ovr) out.push(...this.ovrCards(h, ovr));
		else if (!take(ups)) take(fresh());
		if (out.length < 2) {
			if (short) {
				if (!take(fresh())) take(ups); // v29: short of weapons — slot 2 is a new pick, a new weapon first
			} else if (Math.random() < 0.5) {
				if (!take(ups)) take(fresh());
			} else if (!take(fresh())) take(ups);
		}
		if (short && !newWTaken) take(newW); // v29: and a new weapon somewhere in every offer
		take(shuffle([...ups, ...newW, ...newP]));
		h.lastOfferNewW = newWTaken;
		// Nothing left to upgrade: a free weapon slot beats embers, the new-weapon pacing rules give way.
		for (const c of shuffle([...newW, ...newP])) {
			if (out.length >= 3) break;
			if (used.has(c.kind + c.id)) continue;
			used.add(c.kind + c.id);
			out.push(c);
		}
		this.preferNovelWeapons(h, out, used, newW);
		const heal = { id: 'heal', kind: 'heal', name: 'Лечение', icon: '✚', desc: `+${HEAL_AMOUNT} здоровья`, level: 0 };
		// Not enough to upgrade: overclocks fill the offer, the recently declined ones too.
		if (out.length < 3 && !ovr) {
			for (const id of this.ovrList(h, true)) {
				const cards = this.ovrCards(h, id);
				if (out.length + cards.length > 3) continue;
				out.unshift(...cards);
			}
		}
		// v20: embers are the fallback — only when there is nothing left to upgrade or overclock.
		if (!out.length) out.push(...this.emberCards(h, 3));
		for (const c of out) {
			if ((lonely || short) && c.kind === 'weapon' && !h.weapons.has(c.id)) c.rec = lonely ? 1 : 2; // 2: «мало оружия» (v29)
			this.duoHint(h, c);
			this.waveHints(h, c);
		}
		const slot3 = Math.min(2, out.length);
		if (h.st === 0 && h.hp < h.maxHp * HEAL_OFFER_HP) {
			out[slot3] = { ...heal, desc: `+${HEAL_AMOUNT} здоровья (здоровья меньше ${Math.round(HEAL_OFFER_HP * 100)}%)` };
		} else {
			const rare = (boost ? CHEST_RARE_CHANCE : RARE_CHANCE) * (1 + h.mods.fortune); // #207: the level-up screen is Клевер's
			if (Math.random() < rare && this.reforgePool(h).length) out[slot3] = { ...FORGE_CARD };
		}
		// #40 / #151: items take the last places (healing / «Кузня удачи» give way); slot 1 keeps the build going.
		if (h.offerRelics?.length) {
			const cards = h.offerRelics.map((id) => ({ ...this.relicCard(h, id), ...(h.offerTrophy ? { trophy: 1 } : {}) }));
			const at = Math.max(1, Math.min(out.length, 3) - cards.length);
			for (let i = 0; i < cards.length; i++) out[at + i] = cards[i];
			out.length = Math.min(3, Math.max(out.length, at + cards.length));
		}
		this.rollRarities(h, out, h.offerFloor);
		return out;
	}

	// Every plain weapon or artifact card rolls a rarity; a chest floor lifts one of them if none reached it.
	// #207: only Клевер (`fortune`) shifts rarity — Подкова (`luck`) is about drops; Клевер V adds a rare floor.
	rollRarities(h, out, floor = 0) {
		const fortune = h.mods.fortune;
		if ((h.passives.get('clover') ?? 0) >= CLOVER_FLOOR_LEVEL) floor = Math.max(floor, 1);
		const cards = out.filter((c) => (c.kind === 'weapon' && WEAPONS[c.id]) || (c.kind === 'passive' && !PASSIVES[c.id].noRarity));
		for (const c of cards) this.setRarity(h, c, rollRarity(fortune));
		if (floor > 0 && cards.length && !cards.some((c) => c.rar >= floor)) {
			this.setRarity(h, cards[Math.floor(Math.random() * cards.length)], rollRarity(fortune, floor));
		}
		// #232: own weapon cards carry the hero's badge; the first own weapon of the run comes at least «Редкая».
		for (const c of cards) {
			if (c.kind !== 'weapon' || !isNativeCard(h.hero, c.id)) continue;
			c.native = h.hero;
			if (c.rar < 1 && !h.weapons.has(c.id) && ![...h.weapons.keys()].some((id) => id !== h.startWeapon && isNativeCard(h.hero, id))) {
				this.setRarity(h, c, 1);
			}
		}
	}

	// Заряд расходуется только на карту, которая попадёт в предложение.
	applyCardReforge(h, card) {
		if (!card.native) return;
		const rar = reforgeCard(h, card, card.rar, RARITIES.length - 1);
		if (rar !== card.rar) this.setRarity(h, card, rar);
	}

	// Final numbers of a card at rarity `rar`: weapons +levels (and rerolls), artifacts a scaled step.
	setRarity(h, c, rar) {
		const R = RARITIES[rar];
		c.rar = rar;
		if (c.kind === 'weapon') {
			const from = h.weapons.get(c.id)?.lvl ?? 0;
			c.from = from;
			c.add = Math.max(1, Math.min(weaponMaxLevel(c.id) - from, R.levels));
			c.level = from + c.add;
			c.desc = from ? upgradeDesc(c.id, c.level, from) : WEAPONS[c.id].desc;
			this.lineageNote(h, c);
			if (R.rerolls) c.rerolls = R.rerolls;
			else delete c.rerolls;
		} else {
			c.val = passiveStep(c.id, rar);
			c.desc = passiveDesc(c.id, c.val);
		}
	}

	// #147: a duo level-up lifts its parts to the new design level, so the lineage multiplier of higher parts shrinks.
	// The card shows it (`lineage: [now, after]`) whenever it changes; the levels are tuned so the level-up still gains.
	lineageNote(h, c) {
		const w = DUOS[c.id] ? h.weapons.get(c.id) : null;
		const now = w ? duoLineagePower(w.lvl, w.parts ?? []) : 1, after = w ? duoLineagePower(c.level, w.parts ?? []) : 1;
		if (w && now - after > 0.004) c.lineage = [now, after];
		else delete c.lineage;
	}

	// One entry per owned item: slots and item kinds do not bias the random choice.
	reforgePool(h) {
		return [...[...h.weapons].filter(([id, w]) => w.lvl < weaponMaxLevel(id)).map(([id]) => ({ id, kind: 'weapon' })),
			...[...h.passives].filter(([id, lvl]) => lvl < MAX_LEVEL && !PASSIVES[id].noRarity).map(([id]) => ({ id, kind: 'passive' }))];
	}

	caravanOnlyEmbers(h) {
		if (h.swapPending) return false;
		if (h.offer) {
			if (h.offer.some(c => !['ember', 'relic', 'heal'].includes(c.kind))) return false;
			const wouldOfferHeal = !h.offerRelics?.length && h.st === 0 && h.hp < h.maxHp * HEAL_OFFER_HP;
			if (h.offer.some(c => c.kind === 'heal') !== wouldOfferHeal) return false;
		}
		// Отложенные связки, эволюции и перековки ещё могут вернуться в выбор.
		const next = { ...h, offerNo: Infinity };
		const { ups, newW, newP } = this.regularChoicePool(next);
		if (ups.length || newW.length || newP.length) return false;
		return !this.updateCombos(next).some(c => c.ready) && !this.forgeCards(next).length
			&& !this.readyEvo(next) && !this.ovrList(next, true).length;
	}

	sendReforge(h, receipt) {
		if (receipt.source === 'forge') {
			receipt.offerEpoch = h.offerEpoch;
			h.lastForge = receipt;
		}
		// #93: identify both receipts across F5, including picks made before the late joiner's start.
		if (h.lastForge) {
			h.reforgeEvent = (h.reforgeEvent ?? 0) + 1;
			receipt.eventId = `${this.runLog?.id}:${h.reforgeEvent}`;
		}
		h.lastReforge = receipt;
		this.send(h.pid, receipt);
	}

	legendaryReforge(h, source = 'forge') {
		if (h.pathDraft) return grantOwnCard(this, h);
		if (h.smithy) return smithyReward(this, h, source === 'outposts' ? source : 'caravan');
		const pool = this.reforgePool(h);
		const item = pool[Math.floor(Math.random() * pool.length)];
		if (!item) {
			const receipt = { t: 'reforge', source, result: null };
			if (source === 'caravan') {
				const kind = this.caravanOnlyEmbers(h) ? 'ember_dmg' : 'reroll';
				if (kind === 'ember_dmg') this.grantEmber(h, kind);
				else {
					h.rerolls++;
					if (h.offer) this.sendOffer(h);
				}
				receipt.fallback = { kind, amount: 1 };
				this.runLog?.reforged(this, h, source, { fallback: kind, amount: 1 });
			}
			this.sendReforge(h, receipt);
			return null;
		}
		const { id, kind } = item;
		const from = kind === 'weapon' ? h.weapons.get(id).lvl : h.passives.get(id);
		const def = kind === 'weapon' ? weaponDef(id) : PASSIVES[id];
		const result = { id, kind, name: def.name, from, to: from + 1, rar: 3 };
		if (kind === 'weapon') {
			// #142: the same numbers as a legendary weapon card — its levels (capped by the max) and its rerolls.
			const R = RARITIES[3];
			const add = Math.max(1, Math.min(weaponMaxLevel(id) - from, R.levels));
			h.weapons.get(id).lvl = from + add;
			h.rerolls += R.rerolls;
			result.to = from + add;
			result.add = add;
			result.rerolls = R.rerolls;
			result.bonus = `+${add} ${add === 1 ? 'уровень' : 'уровня'} · +${R.rerolls} переброс`;
			this.updateCombos(h);
		} else {
			const val = passiveStep(id, 3);
			h.pval[id] = (h.pval[id] ?? passiveValue(id, from)) + val;
			h.passives.set(id, from + 1);
			const before = h.maxHp;
			this.recalcMods(h);
			if (h.st === 0) h.hp += Math.max(0, h.maxHp - before);
			result.val = val;
			result.bonus = passiveDesc(id, val);
			this.sendPassives(h);
		}
		this.sendReforge(h, { t: 'reforge', source, result });
		this.runLog?.reforged(this, h, source, result);
		// A Кузня card names the carrier's current level, which the pick keeps and the log records.
		if (source !== 'forge' && kind === 'weapon' && h.offer?.some(c => c.kind === 'imprint' && c.id === id)) {
			h.offerEpochRequired = true;
			h.offer = h.offer.map(c => (c.kind === 'imprint' && c.id === id ? { ...c, level: result.to } : c));
		}
		// The Altar swap lists every owned artifact with its level: refresh that list and the epoch,
		// keeping the offered cards and the queue.
		if (source !== 'forge' && kind === 'passive'
			&& h.offer?.some(c => c.kind === 'swap' && c.replace?.some(r => r.id === id))) {
			h.offerEpochRequired = true;
			h.offer = h.offer.map(c => (c.kind === 'swap'
				? { ...c, replace: c.replace.map(r => (r.id === id ? { ...r, level: result.to } : r)) }
				: c));
		}
		// A reward can arrive while a card is open: rebase it, or replace a now-maxed card.
		if (source !== 'forge' && kind === 'weapon' && h.offer?.some(c => c.kind === 'duo' && c.parts?.includes(id))) {
			// Replace the array even if the tier stays the same: inherited part levels changed.
			h.offerEpochRequired = true;
			h.offer = h.offer.filter(c => !(c.kind === kind && c.id === id && result.to === weaponMaxLevel(id))
				&& !(c.kind === 'rare' && c.id === 'forge' && !this.reforgePool(h).length)).map(c => {
				if (c.kind === 'duo' && c.parts?.includes(id)) {
					const current = this.currentDuoCard(h, c);
					if (current) return { ...c, ...current };
				}
				if (c.kind === kind && c.id === id) {
					const rebased = { ...c, level: result.to + 1 };
					if (c.rar !== undefined) this.setRarity(h, rebased, c.rar);
					else { rebased.desc = upgradeDesc(id, rebased.level); this.lineageNote(h, rebased); }
					return rebased;
				}
				return c;
			});
		} else if (source !== 'forge' && h.offer && (h.offer.some(c => c.kind === kind && c.id === id)
			|| (h.offer.some(c => c.kind === 'rare' && c.id === 'forge') && !this.reforgePool(h).length))) {
			h.offerEpochRequired = true;
			if (result.to === (kind === 'weapon' ? weaponMaxLevel(id) : MAX_LEVEL)) {
				// #464: only the card that can no longer be taken (and «Кузня удачи» with nothing left to reforge) is
				// replaced, in its own place; the other cards and their order stay as the player saw them.
				const gone = c => (c.kind === kind && c.id === id) || (c.kind === 'rare' && c.id === 'forge' && !this.reforgePool(h).length);
				const fresh = this.rollChoiceCandidates(h, true).filter(n => !gone(n) && !h.offer.some(c => c.kind === n.kind && c.id === n.id));
				h.offer = h.offer.map(c => {
					if (!gone(c)) return c;
					const replacement = fresh.shift();
					if (replacement) this.applyCardReforge(h, replacement);
					return replacement;
				}).filter(Boolean);
			} else for (const c of h.offer) if (c.kind === kind && c.id === id) {
				c.level = result.to + 1;
				if (c.rar !== undefined) this.setRarity(h, c, c.rar);
				else if (kind === 'weapon') { c.desc = upgradeDesc(id, c.level); this.lineageNote(h, c); }
			}
		}
		if (source !== 'forge' && h.offer) this.sendOffer(h);
		return result;
	}

	// #18: ordinary runs of a portal user only; guests, the daily challenge and the Horde keep the plain offers.
	recentWeapons(member) {
		if (this.daily || this.isHorde || !member.uid) return new Set();
		return new Set(runStore.recentWeapons(String(member.uid), NOVELTY.runs));
	}

	// #18: swap a new-weapon card from the recent runs for an unseen new weapon. Kind, level and the number of cards stay;
	// the duo partner of the starting weapon keeps its pull, a «fit» draft card is swapped only for a fitting weapon.
	preferNovelWeapons(h, out, used, newW, roll = Math.random) {
		if (!h.recent?.size) return;
		for (let i = 0; i < out.length; i++) {
			const c = out[i];
			if (c.kind !== 'weapon' || c.level !== 1 || !WEAPONS[c.id] || !h.recent.has(c.id)) continue;
			if (baseWeaponPull(h, c.id) || (c.draft !== 'fit' && this.ruleDuoPull(h, c.id))) continue;
			const pool = newW.filter((x) => !h.recent.has(x.id) && !used.has('weapon' + x.id) && (c.draft !== 'fit' || this.fitsBuild(h, x)));
			if (!pool.length || roll() >= NOVELTY.swap) continue;
			const alt = c.draft === 'fit' ? this.buildChestPool(h, pool)[0] : pool.find((x) => this.fitsBuild(h, x)) ?? pool[0];
			used.delete('weapon' + c.id);
			used.add('weapon' + alt.id);
			out[i] = { ...alt, ...(c.draft ? { draft: c.draft } : {}) };
		}
	}

	// #342 «поздний зов»: from RULE_DUO_PULL_FRAC of the run an owned weapon (level ≥ DUO_MIN_LEVEL, no imprint) pulls its
	// rule-duo partner `id` while the rule-duo place is free. Not fitsBuild: the build chest's first card stays as on #231.
	ruleDuoPull(h, id) {
		if (this.time < RULE_DUO_PULL_FRAC * this.runLength || !WEAPONS[id] || !this.duoSlotOpen(h, null, true)) return false;
		for (const [o, w] of h.weapons) {
			if (o === id || w.imprint || !WEAPONS[o] || w.lvl < DUO_MIN_LEVEL) continue;
			const duo = DUO_BY_PAIR[duoKey(id, o)];
			if (duo && isRuleDuo(duo)) return true;
		}
		return false;
	}

	// У карты «по сборке» и у её замены остаются базовые веса, даже если партнёр подходит под поздний зов.
	buildChestPool(h, cards) {
		if (!cards.some(c => c.kind === 'weapon' && this.ruleDuoPull(h, c.id))) return cards;
		const pool = [];
		for (const c of new Set(cards)) {
			pool.push(c);
			if (c.kind === 'weapon' && baseWeaponPull(h, c.id)) pool.push(c);
		}
		return shuffle(pool);
	}

	fitsBuild(h, card) {
		const ids = [...h.weapons.keys(), ...h.passives.keys()];
		if (BUILD_FAMILIES.some((family) => family.has(card.id) && ids.some((id) => family.has(id)))) return true;
		if (card.kind !== 'weapon') return false;
		return !!reactionHint(card.id, [...h.weapons.keys()]) || [...h.weapons.keys()].some((id) =>
			!h.weapons.get(id).imprint && (forgeRecipe(card.id, id) || duoPulls(card.id, id)));
	}

	offerAltarSwap(h) {
		if (this.isLiving) {
			if (h.swapUsed || Object.keys(h.build).length < 6) return;
			h.swapUsed = true;
			return this.queueLiving(h,'altar');
		}
		if (h.pathDraft) return grantOwnCard(this, h);
		if (h.smithy) return smithyReward(this, h, 'altar');
		if (h.swapUsed || h.swapPending || !this.swapCards(h).length) return;
		h.swapPending = true;
		this.grantOffer(h);
	}

	swapCards(h) {
		if (h.passives.size < MAX_PASSIVES) return [];
		const replace = [...h.passives].map(([id, level]) => ({ id, name: PASSIVES[id].name, level }));
		const available = shuffle(PASSIVE_IDS.filter((id) => !h.passives.has(id) && !h.banned.has('passive:' + id)
			&& (!PASSIVES[id].coop || this.heroes.size > 1)));
		available.sort((a, b) => Number(this.fitsBuild(h, { id: b })) - Number(this.fitsBuild(h, { id: a })));
		return available.slice(0, 3).map((id) => ({
			id, kind: 'swap', level: 1, replace,
			name: PASSIVES[id].name, icon: PASSIVES[id].icon, desc: PASSIVES[id].desc,
		}));
	}

	forgeCards(h) {
		if (h.forgeUsed || h.offerNo < h.forgeDefer) return [];
		const ready = [...h.weapons].filter(([id, w]) => WEAPONS[id] && w.lvl >= FORGE_MIN_LEVEL);
		for (const [a] of ready) {
			const pair = ready.find(([b]) => b !== a && forgeRecipe(a, b));
			if (!pair) continue;
			const [b] = pair;
			return [[a, b], [b, a]].map(([carrier, donor]) => ({
				id: carrier, donor, kind: 'imprint', level: h.weapons.get(carrier).lvl,
				icon: WEAPONS[carrier].icon, carrierName: WEAPONS[carrier].name, donorName: WEAPONS[donor].name,
				...forgeRecipe(carrier, donor),
			}));
		}
		return [];
	}

	imprint(h, { id, donor }) {
		const carrier = h.weapons.get(id), part = h.weapons.get(donor);
		if (h.forgeUsed || !forgeRecipe(id, donor) || !carrier || !part
			|| carrier.lvl < FORGE_MIN_LEVEL || part.lvl < FORGE_MIN_LEVEL) return false;
		carrier.imprint = donor;
		h.weapons.delete(donor);
		h.fused.add(donor);
		h.forgeUsed = true;
		this.fx.push(['lvl', h.pid]);
		return true;
	}

	// #151: a duo part is an owned weapon or a catalyst item in the item slots (it counts as ITEM_LEVEL and stays).
	duoPart(h, id) {
		const w = h.weapons.get(id);
		if (w) return w;
		return ITEM_ATTACKS[id] && h.relics.has(id) ? { lvl: ITEM_LEVEL, item: true } : null;
	}

	duoCard(h, c) {
		const D = DUOS[c.id];
		const level = duoStartLevel(this.duoPart(h, c.a).lvl + this.duoPart(h, c.b).lvl);
		const items = [c.a, c.b].filter((id) => this.duoPart(h, id).item);
		const now = this.weaponDps(h, [c.a, c.b]);
		return {
			id: c.id, kind: 'duo', name: D.name, icon: D.icon, desc: D.desc, level, parts: [c.a, c.b],
			partNames: [partDef(c.a).name, partDef(c.b).name], partIcons: [partDef(c.a).icon, partDef(c.b).icon],
			loseOvr: this.ovrNames(h, [c.a, c.b]), ...(items.length ? { items } : {}),
			// #147: what the two parts deal right now, so the card shows the real price of the fusion.
			now: now ?? undefined,
		};
	}

	// #289: the fight only advances: horde (including the prelude), then Lord phases 1–3.
	// Unlike finPhase(), this changes on absorption and every combat phase, but not at dawn alone.
	damagePhase() {
		return this.fin?.lord ? this.fin.phase : 0;
	}

	// #147: a short rolling window of the hero's per-weapon damage (one sample every DMG_SAMPLE_S, ~20 s kept),
	// for «Сейчас A + B: X урона/с» on the duo card and the report DUO_REPORT_S after a fusion.
	sampleDamage(h) {
		const win = (h.dmgWin ??= []);
		const rep = h.duoRep;
		if (rep) {
			// The report is honest only for a hero who fought the whole window: a down or a pause cancels it.
			if (this.time - rep.seen > 0.5) h.duoRep = null;
			else {
				rep.seen = this.time;
				if (this.time - rep.at >= DUO_REPORT_S) {
					const dealt = rep.sources.reduce((sum, [id, base]) => sum + ((h.dmgBy[id] ?? 0) - base), 0);
					const after = Math.round(dealt / (this.time - rep.at));
					const before = rep.startPhase === this.damagePhase() ? rep.before : null;
					this.send(h.pid, { t: 'duorep', id: rep.id, after, ...(before !== null ? { before } : {}) });
					this.runLog?.duoGain?.(this, h, rep.id, before, after);
					h.duoRep = null;
				}
			}
		}
		if (win.length && this.time - win[win.length - 1].t < DMG_SAMPLE_S) return;
		win.push({ t: this.time, phase: this.damagePhase(), by: { ...h.dmgBy } });
		if (win.length > 1 + DMG_WINDOW_S / DMG_SAMPLE_S) win.shift();
		// Когда снова набралось шесть секунд, возвращаем сравнение в открытый выбор.
		if (h.offer) this.refreshDuoDps(h, true);
	}

	// Пока герой лежит, образцы не записываются, но время забега идёт.
	damageBaseline(h) {
		return h.dmgWin?.find(s => this.time - s.t <= DMG_WINDOW_S);
	}

	// Damage per second of these weapons over the window; null until there are at least DMG_MIN_SPAN_S of samples.
	weaponDps(h, ids) {
		const old = this.damageBaseline(h);
		const span = old ? this.time - old.t : 0;
		if (span < DMG_MIN_SPAN_S) return null;
		let dealt = 0;
		for (const id of ids) dealt += (h.dmgBy[id] ?? 0) - (old.by[id] ?? 0);
		return Math.max(0, Math.round(dealt / span));
	}

	refreshDuoDps(h, missingOnly = false) {
		const card = h.offer?.find(c => c.kind === 'duo');
		if (!card || (missingOnly && card.now != null)) return;
		const now = this.weaponDps(h, card.parts) ?? undefined;
		if (card.now === now) return;
		card.now = now;
		h.offerEpochRequired = true;
		this.sendOffer(h);
	}

	currentDuoCard(h, card) {
		if (!DUOS[card.id] || !Array.isArray(card.parts) || card.parts.length !== 2 || h.weapons.has(card.id) || !this.duoSlotOpen(h, card.id)) return null;
		const [a, b] = card.parts, first = this.duoPart(h, a), second = this.duoPart(h, b);
		if (DUO_BY_PAIR[duoKey(a, b)] !== card.id || !first || !second || first.imprint || second.imprint
			|| first.lvl < DUO_MIN_LEVEL || second.lvl < DUO_MIN_LEVEL) return null;
		// Two catalyst items make a new weapon: it needs a free weapon slot.
		if (first.item && second.item && h.weapons.size >= MAX_WEAPONS) return null;
		return this.duoCard(h, { id: card.id, a, b });
	}

	// «🔗 с Грозой → Громовой разрез (нужно 3 + 3)» on weapon cards that pair with something already owned.
	// v24: every owned partner (`duoHints`, the highest level first, at most two; `duoHint` = the first one for old clients)
	// and, when this weapon pairs with nothing owned, the affinity with the first owned plain weapon (`affHint`).
	duoHint(h, c) {
		if (c.kind !== 'weapon' || !WEAPONS[c.id] || h.weapons.get(c.id)?.imprint) return;
		if (!h.forgeUsed) {
			const donor = [...h.weapons.keys()].find((id) => id !== c.id && forgeRecipe(c.id, id));
			if (donor) c.forgeHint = { withName: WEAPONS[donor].name, need: FORGE_MIN_LEVEL };
		}
		// A weapon carrying an imprint (Кузня) joins no duo, but keeps its affinities: it still attacks on its own.
		const list = [];
		for (const [id, w] of h.weapons) {
			if (w.imprint || id === c.id || !WEAPONS[id]) continue;
			const duo = DUO_BY_PAIR[duoKey(c.id, id)];
			if (duo && this.duoSlotOpen(h, duo)) list.push({ with: id, withName: WEAPONS[id].name, id: duo, name: DUOS[duo].name, need: DUO_MIN_LEVEL, lvl: w.lvl });
		}
		// #151: an item in the slots is a catalyst partner («с предметом …»).
		for (const id of h.relics) {
			const duo = ITEM_ATTACKS[id] && DUO_BY_PAIR[duoKey(c.id, id)];
			if (duo && this.duoSlotOpen(h, duo)) list.push({ with: id, withName: RELICS[id].name, id: duo, name: DUOS[duo].name, need: DUO_MIN_LEVEL, lvl: ITEM_LEVEL, item: 1 });
		}
		list.sort((a, b) => b.lvl - a.lvl);
		if (list.length) {
			c.duoHints = list.slice(0, 2);
			c.duoHint = c.duoHints[0];
			return;
		}
		for (const [id, w] of h.weapons) {
			const a = affinityOf(c.id, id);
			if (a) {
				c.affHint = { id: a, with: id, withName: WEAPONS[id].name, name: AFFINITY[a].name, desc: AFFINITY[a].desc };
				return;
			}
		}
	}

	// «💥 реакция «Проводник» с «Зелье» (союзник)» on new weapons; «✦ …» for weapon + artifact synergies.
	waveHints(h, c) {
		if (c.kind === 'weapon' && c.level === 1 && WEAPONS[c.id]) {
			for (const { a, b, desc } of WEAPON_PAIR_HINTS) {
				const partner = c.id === a ? b : c.id === b ? a : null;
				if (!partner) continue;
				const mine = h.weapons.has(partner);
				if (mine || [...this.heroes.values()].some((o) => o !== h && o.weapons.has(partner))) {
					c.pairHint = { withName: WEAPONS[partner].name, ally: !mine, desc };
					break;
				}
			}
			const mine = [...h.weapons.keys()];
			const team = [];
			for (const o of this.heroes.values()) if (o !== h) team.push(...o.weapons.keys());
			const hint = reactionHint(c.id, mine) ?? reactionHint(c.id, team);
			if (hint) c.reactHint = { name: REACTIONS[hint.reaction].name, withName: weaponDef(hint.with).name, ally: !mine.includes(hint.with) };
		}
		for (const { weapon, relic, passive, desc } of SYNERGIES) {
			const partner = relic ?? weapon;
			if (c.kind === 'passive' && c.id === passive && (relic ? h.relics : h.weapons).has(partner)) {
				c.synHint = { withName: (relic ? RELICS : WEAPONS)[partner].name, desc };
				break;
			}
			if (c.kind === (relic ? 'relic' : 'weapon') && c.id === partner && h.passives.has(passive)) {
				c.synHint = { withName: PASSIVES[passive].name, desc };
				break;
			}
		}
	}

	// --- v20: overclocks and banishing ---

	// Names of the overclocks that a duo or an evolution of these weapons would drop (shown on the card), or undefined.
	ovrNames(h, ids) {
		const out = ids.map((id) => OVERCLOCKS[id]?.[(h.weapons.get(id)?.oc ?? 0) - 1]?.name).filter(Boolean);
		return out.length ? out : undefined;
	}

	// Weapons that may be overclocked now: plain, level 5, no overclock yet, a variant left in the pool.
	// A weapon whose duo partner is owned (and a duo slot is left) waits for the duo. A weapon whose evolution is still within reach waits: the artifact is owned (the evolution card comes by itself,
	// unless it was declined) or can still be taken into a free slot. `all` ignores a recent refusal.
	ovrList(h, all = false) {
		const out = [];
		for (const [id, w] of h.weapons) {
			if (!OVERCLOCKS[id] || w.oc || w.lvl < MAX_LEVEL) continue;
			if (!OVERCLOCKS[id].some((_, k) => !h.banned.has(`ovr:${id}:${k + 1}`))) continue;
			if (!all && h.duoDefer['ovr:' + id] > h.offerNo) continue;
			// v24: a duo partner of level ≥ DUO_MIN_LEVEL is owned: the duo is at hand (it would drop the overclock), wait for it.
			// With 4 partners per weapon a merely owned partner would starve overclocks. Imprints (Кузня) take no part.
			if (!w.imprint && [...h.weapons].some(([o, part]) => o !== id && !part.imprint && WEAPONS[o] && part.lvl >= DUO_MIN_LEVEL
				&& DUO_BY_PAIR[duoKey(id, o)] && this.duoSlotOpen(h, DUO_BY_PAIR[duoKey(id, o)]))) continue;
			const evo = !w.imprint && EVO_BY_WEAPON[id];
			if (evo) {
				const req = EVOS[evo].requires;
				if (h.passives.has(req)) {
					if (!(h.duoDefer[evo] > h.offerNo)) continue;
				} else if (h.passives.size < MAX_PASSIVES && !h.banned.has('passive:' + req) && !(PASSIVES[req].coop && this.heroes.size < 2)) continue;
			}
			out.push(id);
		}
		return out;
	}

	readyOvr(h) {
		return this.ovrList(h)[0] ?? null;
	}

	ovrCards(h, id) {
		const W = WEAPONS[id];
		return OVERCLOCKS[id].map((O, k) => ({ id, kind: 'ovr', v: k + 1, name: O.name, icon: W.icon, desc: O.desc, level: 0, wName: W.name }))
			.filter((c) => !h.banned.has(`ovr:${id}:${c.v}`));
	}

	// «Изгнать»: the card leaves the pool for the rest of the run, the offer is rebuilt for free.
	// Duos, evolutions, healing, embers and «Кузня удачи» cannot be banished.
	onBan(pid, msg) {
		if (this.state !== 'play') return;
		const h = this.heroFor(pid);
		const i = num(msg.i);
		if (!this.acceptOfferAction(h, msg) || h.bans <= 0 || i === null || !Number.isInteger(i) || i < 0 || i >= h.offer.length) return;
		const c = h.offer[i];
		if (this.isLiving) {
			const next = draft.replace(h,i);
			if (!next) return;
			this.runLog?.choice(this,h,'ban',c,h.offer);
			h.bans--;
			h.offer = next;
			this.sendOffer(h);
			return;
		}
		if (c.kind !== 'weapon' && c.kind !== 'passive' && c.kind !== 'ovr') return;
		if (c.kind === 'weapon' && !WEAPONS[c.id]) return;
		this.runLog?.choice(this, h, 'ban', c, h.offer);
		h.banned.add(c.kind === 'ovr' ? `ovr:${c.id}:${c.v}` : `${c.kind}:${c.id}`);
		h.bans--;
		h.offer = this.makeChoices(h, true); // like a reroll: the new cards show at once, no chest reveal
		this.sendOffer(h);
	}

	overclock(h, c) {
		const w = h.weapons.get(c.id);
		if (!w || w.oc || w.lvl < MAX_LEVEL || !OVERCLOCKS[c.id]?.[c.v - 1]) return false;
		w.oc = c.v;
		w.t = Math.min(w.t, 0.3);
		if (c.id === 'ward') h.ward = Math.min(h.ward, weaponLevel('ward', w.lvl, w.oc).charges + h.mods.amount);
		this.fx.push(['ovr', h.pid, c.id, c.v]);
		return true;
	}

	// rule: undefined — every duo; true / false — only rule duos (#342) / only the others.
	duoCount(h, rule) {
		let n = 0;
		for (const id of h.weapons.keys()) if (DUOS[id] && (rule === undefined || isRuleDuo(id) === rule)) n++;
		return n;
	}

	// #342: a rule duo needs a free rule-duo place (MAX_RULE_DUOS), any other duo a MAX_DUOS place.
	duoSlotOpen(h, id, rule = isRuleDuo(id)) {
		return rule ? this.duoCount(h, true) < MAX_RULE_DUOS : this.duoCount(h, false) < MAX_DUOS;
	}

	// The two parts leave, the duo takes the first part's slot (Map order is the HUD order).
	fuseDuo(h, card) {
		const current = this.currentDuoCard(h, card);
		if (!current || current.level !== card.level) return false;
		const [a, b] = card.parts;
		// The duo inherits the live shield: the ward weapon, else the ward duo that refills it now (#151 wave 2: the item
		// stays and its own timer is frozen while a duo holds the shield), else the item.
		const liveDuo = this.wardDuo(h);
		const shield = card.parts.includes('ward')
			? (h.weapons.get('ward') ?? (liveDuo ? h.weapons.get(liveDuo) : null) ?? (h.relics.has('ward') ? h.itemWard : null)) : null;
		// #151: a catalyst item is not in the weapon slots and stays in its item slot; the duo takes the weapon's slot.
		const weaponParts = card.parts.filter((part) => h.weapons.has(part));
		const duo = { lvl: card.level, t: shield ? shield.t : 0.3,
			...(shield ? { init: shield.init ?? false } : {}),
			parts: [a, b].map((part) => ({ id: part, lvl: this.duoPart(h, part).lvl, t: 0.3 })) };
		const next = new Map();
		for (const [id, w] of h.weapons) {
			if (id === weaponParts[0]) next.set(card.id, duo);
			else if (!weaponParts.includes(id)) next.set(id, w);
		}
		if (!weaponParts.length) next.set(card.id, duo);
		const before = current.now ?? null;
		h.weapons = next;
		for (const part of weaponParts) h.fused.add(part);
		// После слияния урон наносят сама связка и оставшиеся в поясе части рецепта.
		const sources = [card.id, ...(current.items ?? [])].map(id => [id, h.dmgBy[id] ?? 0]);
		const startPhase = this.damageBaseline(h)?.phase;
		h.duoRep = { id: card.id, before, startPhase, at: this.time, seen: this.time, sources };
		h.dmgWin = [];
		// Consumed attacks end at fusion; unrelated weapons keep their own fields and missiles.
		const consumed = (effect) => effect.owner === h && card.parts.includes(effect.src?.weapon);
		const removedPools = new Set(this.puddles.filter(consumed));
		for (const pool of removedPools) pool.life = 0;
		for (const enemy of this.enemies) if (removedPools.has(enemy.wetZ)) enemy.wetZ = null;
		for (const [key, kind] of [['projectiles', 0], ['blasts', 1], ['coldWaves', 2], ['orbs', 3]]) {
			for (const effect of this[key]) if (consumed(effect) && effect.id !== undefined) {
				this.fx.push(['cancel', kind, effect.id]);
				(this.consumedAttacks ??= new Map()).set(`${kind}:${effect.id}`, [kind, effect.id]);
			}
		}
		for (const key of ['projectiles', 'coldWaves', 'puddles', 'traps', 'blasts', 'orbs']) this[key] = this[key].filter(effect => !consumed(effect));
		this.fx.push(['duo', h.pid, card.id]);
		this.runLog?.fused(this, h, 'duo', card.id);
		this.updateSynergy();
		return true;
	}

	// «Слаженность»: +4% damage for the whole team per unique duo in the party (identical duos count once).
	updateSynergy() {
		const ids = new Set();
		for (const p of this.heroes.values()) for (const id of p.weapons.keys()) if (DUOS[id]) ids.add(id);
		this.synergy = Math.min(SYNERGY_MAX, SYNERGY_PER * ids.size);
	}

	onPick(pid, msg) {
		if (this.state !== 'play') return;
		const h = this.heroFor(pid);
		const i = num(msg.i);
		if (!this.acceptOfferAction(h, msg) || i === null || !Number.isInteger(i) || i < 0 || i >= h.offer.length) return;
		const c = h.offer[i];
		if (this.isLiving) {
			this.runLog?.choice(this,h,'pick',c,h.offer);
			if (c.id === 'heal') livingHeal(this,h,HEAL_AMOUNT);
			else this.livingAward(h,c.target ?? c.id,h.livingDeal.source === 'gold' ? 'boss' : h.livingDeal.source,c.target ? 2 : 1);
			this.nextOffer(h);
			return;
		}
		if (c.kind === 'duo') {
			const current = this.currentDuoCard(h, c);
			if (!current || current.level !== c.level) {
				if (current) {
					h.offer = h.offer.map(card => card === c ? { ...card, ...current } : card);
					h.offerEpochRequired = true;
				}
				this.sendPassives(h);
				this.sendOffer(h);
				return;
			}
		}
		if (c.kind === 'rare' && c.id === 'forge' && !this.reforgePool(h).length) {
			h.offerEpochRequired = true;
			h.offer = this.makeChoices(h, true);
			this.sendPassives(h);
			this.sendOffer(h);
			return;
		}
		if (c.kind === 'imprint' && !this.imprint(h, c)) return;
		// #151 wave 2: an item that does not fit needs a valid item to replace.
		if (c.kind === 'relic' && !this.relicFits(h, c.id) && !this.relicSwapTargets(h, c.id).includes(msg.drop)) {
			// The belt changed under an open offer (an ally's drop picked up): show the cards as they are now.
			this.refreshRelicCards(h);
			this.sendOffer(h);
			return;
		}
		if (c.kind === 'swap') {
			if (h.swapUsed || !h.swapPending || !c.replace.some(({ id }) => id === msg.drop)
				|| !h.passives.has(msg.drop) || h.passives.has(c.id)) return;
			h.passives.delete(msg.drop);
			delete h.pval[msg.drop];
			h.passives.set(c.id, 1);
			h.swapPending = false;
			h.swapUsed = true;
			const before = h.maxHp;
			this.recalcMods(h);
			if (h.st === 0) h.hp = Math.min(h.maxHp, h.hp + Math.max(0, h.maxHp - before)); // not a downed hero
			this.sendPassives(h);
		}
		this.runLog?.choice(this, h, 'pick', c, h.offer);
		this.deferSkippedDuos(h, c);
		if (c.kind === 'duo') {
			if (!this.fuseDuo(h, c)) return;
		} else if (c.kind === 'evo') {
			this.evolve(h, c);
		} else if (c.kind === 'ovr') {
			this.overclock(h, c);
		} else if (c.kind === 'ember') {
			this.grantEmber(h, c.id);
		} else if (c.kind === 'weapon') {
			const w = h.weapons.get(c.id);
			if (w?.lvl >= weaponMaxLevel(c.id)) { this.nextOffer(h); return; }
			const add = c.add ?? 1;
			if (w) w.lvl = Math.min(weaponMaxLevel(c.id), w.lvl + add);
			else h.weapons.set(c.id, { lvl: Math.min(weaponMaxLevel(c.id), add), t: 0.2 });
			if (c.rerolls) h.rerolls += c.rerolls;
		} else if (c.kind === 'passive') {
			const lvl = h.passives.get(c.id) ?? 0;
			if (lvl >= MAX_LEVEL) { this.nextOffer(h); return; }
			if (c.val !== undefined) h.pval[c.id] = (h.pval[c.id] ?? passiveValue(c.id, lvl)) + c.val;
			h.passives.set(c.id, Math.min(MAX_LEVEL, lvl + 1));
			const before = h.maxHp;
			this.recalcMods(h);
			if (h.maxHp > before && h.st === 0) h.hp += h.maxHp - before;
			this.sendPassives(h);
		} else if (c.kind === 'rare') {
			this.legendaryReforge(h);
		} else if (c.kind === 'relic') {
			this.takeRelic(h, c.id, msg.drop);
			this.updateCombos(h);
		} else if (c.kind === 'heal' && h.st === 0) {
			h.hp = Math.min(h.maxHp, h.hp + HEAL_AMOUNT);
		}
		if (c.kind === 'weapon' || c.kind === 'rare' || c.kind === 'duo' || c.kind === 'evo' || c.kind === 'imprint') this.updateCombos(h);
		this.runLog?.picked(this, h);
		this.nextOffer(h);
	}

	// #40 / #151: no items in the Daily (its rating) and the Horde (its own rules); a free slot, at most one active item,
	// the totem once per run. An awakened item counts as its item (no second Оберег next to Бастион).
	relicFits(h, id) {
		const R = RELICS[id];
		if (!R || this.relicOwned(h, id) || h.relics.size >= MAX_RELICS) return false;
		if (id === 'totem' && h.totemTaken) return false;
		return R.type !== 'active' || !this.activeRelic(h);
	}

	relicOwned(h, id) {
		for (const held of h.relics) {
			if (held === id || RELIC_AWAKEN[held]?.[1] === id || RELIC_AWAKEN[id]?.[1] === held) return true;
		}
		return false;
	}

	// #151 wave 2: what a boss-chest item can replace when it does not fit — an active item only the active one,
	// a passive item a passive one of a full belt.
	relicSwapTargets(h, id) {
		const R = RELICS[id];
		if (!R || R.awakened || this.relicOwned(h, id) || (id === 'totem' && h.totemTaken) || this.relicFits(h, id)) return [];
		if (R.type === 'active') {
			const a = this.activeRelic(h);
			return a ? [a] : [];
		}
		return h.relics.size >= MAX_RELICS ? [...h.relics].filter((x) => RELICS[x]?.type !== 'active') : [];
	}

	relicOffered(h, id, swap) {
		return this.relicFits(h, id) || (swap && this.relicSwapTargets(h, id).length > 0);
	}

	// `swap`: a boss chest also offers items that replace one in the belt (an elite chest only fills a free place).
	canRollRelic(h, swap = false) {
		return !this.isHorde && !this.daily && RELIC_POOL.some((id) => this.relicOffered(h, id, swap));
	}

	rollRelics(h, n, swap = false) {
		if (!this.canRollRelic(h, swap)) return null;
		const fit = shuffle(RELIC_POOL.filter((id) => this.relicFits(h, id)));
		let out = fit.slice(0, Math.min(n, MAX_RELICS - h.relics.size));
		// Two active items cannot both be taken anyway, but they still make a fair choice between them.
		if (swap && out.length < n) out.push(...shuffle(RELIC_POOL.filter((id) => !out.includes(id) && !fit.includes(id) && this.relicOffered(h, id, true))).slice(0, n - out.length));
		// #151 wave 2 «Дозор каждому»: the hero's first boss chest with items carries a watch item (Оберег or Фонарь).
		if (swap && !h.watchDone) {
			h.watchDone = true;
			const watch = RELIC_WATCH.first.filter((id) => this.relicOffered(h, id, true));
			if (watch.length) {
				const id = watch[Math.floor(Math.random() * watch.length)];
				out = [id, ...out.filter((x) => x !== id)].slice(0, n);
			}
		}
		return out.length ? out : null;
	}

	bigParty() {
		return this.heroes.size >= RELIC_PARTY.from;
	}

	// «Трофей отряда» cadence: in some modes a big party gets the trophy from every n-th boss chest only.
	trophyChest() {
		return this.bossChests % (RELIC_PARTY.every[this.mode] ?? 1) === 0;
	}

	// «Трофей отряда»: the hero who can still take an item and has the fewest, then the least damage (catch-up).
	trophyHero() {
		let best = null;
		for (const h of this.heroes.values()) {
			if (h.offline || !this.canRollRelic(h, true)) continue;
			if (!best || h.relics.size < best.relics.size || (h.relics.size === best.relics.size && h.dmg < best.dmg)) best = h;
		}
		return best;
	}

	activeRelic(h) {
		for (const id of h.relics) if (RELICS[id]?.type === 'active') return id;
		return null;
	}

	// #151 wave 2: rebuild the item cards of an open offer after the belt changed. A card that can no longer be taken is
	// dropped; an offer left empty becomes an ordinary one. Returns true when the offer changed.
	refreshRelicCards(h) {
		if (!h.offer?.some((c) => c.kind === 'relic' || (c.kind === 'passive' && c.id === 'counterweight' && !c.synHint && h.relics.has('ward')))) return false;
		const before = JSON.stringify(h.offer);
		const next = [];
		for (const c of h.offer) {
			if (c.kind === 'passive') this.waveHints(h, c);
			if (c.kind !== 'relic') next.push(c);
			else if (this.relicOffered(h, c.id, true)) next.push({ ...this.relicCard(h, c.id), ...(c.trophy ? { trophy: 1 } : {}) });
		}
		if (h.offerRelics) h.offerRelics = h.offerRelics.filter((id) => this.relicOffered(h, id, true));
		h.offer = next.length ? next : this.makeChoices(h, true);
		if (JSON.stringify(h.offer) === before) return false;
		h.offerEpochRequired = true;
		return true;
	}

	relicCard(h, id) {
		const R = RELICS[id];
		const card = { id, kind: 'relic', name: R.name, icon: R.icon, desc: R.desc, level: 0, type: R.type, cd: R.cd,
			...(R.counter ? { counter: R.counter } : {}) };
		// #151 wave 2: «Вас валил Плевун ×2» — what downed this hero this run among what the item is against.
		let killer = null;
		for (const k of R.counter ?? []) {
			const n = k === 'down' ? Object.values(h.downsBy ?? {}).reduce((a, b) => a + b, 0) : h.downsBy?.[k] ?? 0;
			if (n > (killer?.n ?? 0)) killer = { id: k, n };
		}
		if (killer) card.killer = killer;
		// A full belt: the card names what it replaces (the hero picks one, `drop`).
		const swap = this.relicFits(h, id) ? [] : this.relicSwapTargets(h, id);
		if (swap.length) card.swap = swap.map((x) => ({ id: x, name: RELICS[x].name, icon: RELICS[x].icon }));
		// The awakening this item leads to.
		if (RELIC_AWAKEN[id]) {
			const [req, awk] = RELIC_AWAKEN[id];
			card.awaken = { id: awk, name: RELICS[awk].name, req, reqName: PASSIVES[req].name, need: RELIC_AWAKEN_LEVEL };
		}
		// A catalyst item names the duos it opens with the weapons the hero already has.
		if (ITEM_ATTACKS[id]) {
			const list = [];
			for (const [wid, w] of h.weapons) {
				const duo = !DUOS[wid] && !w.imprint && DUO_BY_PAIR[duoKey(id, wid)];
				if (duo) list.push({ with: wid, withName: WEAPONS[wid]?.name ?? wid, id: duo, name: DUOS[duo].name, need: DUO_MIN_LEVEL, lvl: w.lvl });
			}
			list.sort((a, b) => b.lvl - a.lvl);
			if (list.length) card.duoHints = list.slice(0, 2);
		}
		this.waveHints(h, card);
		return card;
	}

	takeRelic(h, id, drop = null) {
		if (h.smithy) return false;
		if (!this.relicFits(h, id)) {
			if (!drop || !this.relicSwapTargets(h, id).includes(drop)) return false;
			this.removeRelic(h, drop, true);
			h.relicSwaps.push([round3(this.time), drop, id]);
			this.runLog?.relicSwap?.(this, h, drop, id);
		}
		h.relics.add(id);
		if (id === 'ward' || id === 'bastion') h.itemWard = { lvl: ITEM_LEVEL, t: 0 }; // a new shield fills on its first tick
		if (id === 'totem') h.totemTaken = true;
		if (id === 'cloak') h.cloakAt = this.time;
		if (RELICS[id].type === 'active') h.relicReady[id] = this.time;
		this.fx.push(['relic', h.pid, id]);
		this.runLog?.relic(this, h, id);
		this.sendRelics(h);
		return true;
	}

	// #151: the active item (message `use`): alive, not paused, not choosing a card, cooldown over.
	onUse(pid) {
		if (this.state !== 'play' || this.paused || this.frozen) return;
		const h = this.heroes.get(pid);
		const id = h && this.activeRelic(h);
		if (!id || h.st !== 0 || h.offline || h.offer || this.time < (h.relicReady[id] ?? 0)) return;
		const use = { anchor: this.useAnchor, smoke: this.useSmoke, horn: this.useHorn, lantern: this.useLantern, beacon: this.useBeacon,
			salt: this.useSalt, camp: this.useCamp }[id];
		const used = use ? use.call(this, h) : false;
		if (!used) return;
		h.relicReady[id] = this.time + RELICS[id].cd;
		h.relicUses[id] = (h.relicUses[id] ?? 0) + 1;
		this.fx.push(['use', h.pid, RELIC_IDS.indexOf(id)]);
		this.sendRelics(h);
	}

	useAnchor(h) {
		const L = { ...attackLevel('anchor', ITEM_LEVEL, 0, h.mods), range: RELIC_ANCHOR.range, radius: RELIC_ANCHOR.radius };
		return this.anchorPull(h, L, L.dmg * RELIC_ANCHOR.dmgMul * h.mods.dmgMul, this.weaponSource(h, SRC.anchor),
			{ pull: RELIC_ANCHOR.pull, root: RELIC_ANCHOR.root });
	}

	useSmoke(h) {
		const S = RELIC_SMOKE;
		const r = Math.round(S.radius * h.mods.areaMul), dur = S.dur * h.mods.durMul;
		(this.smokes ??= []).push({ x: h.x, y: h.y, r, t: this.time + dur, owner: h });
		this.fx.push(['smoke', Math.round(h.x), Math.round(h.y), r, round3(dur)]);
		return true;
	}

	useHorn(h) {
		const H = RELIC_HORN;
		const recipients = [];
		for (const o of this.heroes.values()) {
			if (o.st !== 0 || o.offline || dist2(o.x, o.y, h.x, h.y) > H.radius ** 2) continue;
			o.hornT = this.time + H.dur;
			recipients.push(o.pid);
			if (o.hp < o.maxHp) this.healSupport(h, o, H.heal);
		}
		this.fx.push(['horn', h.pid, Math.round(h.x), Math.round(h.y), H.radius, H.dur, recipients]);
		return true;
	}

	// #151 wave 2: Фонарь / Маяк light for a few seconds after the button (updateRelics casts while it burns).
	useLantern(h) {
		h.lanternT = this.time + RELIC_LANTERN.dur * h.mods.durMul;
		h.itemLight.t = 0;
		this.fx.push(['ilight', h.pid, round3(RELIC_LANTERN.dur * h.mods.durMul), RELIC_IDS.indexOf('lantern')]);
		return true;
	}

	useBeacon(h) {
		h.beaconT = this.time + RELIC_BEACON.dur * h.mods.durMul;
		h.itemLight.t = 0;
		this.fx.push(['ilight', h.pid, round3(RELIC_BEACON.dur * h.mods.durMul), RELIC_IDS.indexOf('beacon')]);
		return true;
	}

	// Соляной круг: a ring of salt around the hero for a few seconds (updateSalts keeps enemies out).
	useSalt(h) {
		const S = RELIC_SALT;
		const r = Math.round(S.radius * h.mods.areaMul), dur = S.dur * h.mods.durMul;
		(this.salts ??= []).push({ x: h.x, y: h.y, r, t: this.time + dur, owner: h, touches: new Map() });
		this.fx.push(['salt', Math.round(h.x), Math.round(h.y), r, dur, this.time]);
		return true;
	}

	// Костёр привала: heals heroes at the fire, speeds revives there, sets enemies at the fire alight (updateCamps).
	useCamp(h) {
		const C = RELIC_CAMP;
		const r = Math.round(C.radius * h.mods.areaMul), dur = C.dur * h.mods.durMul;
		(this.camps ??= []).push({ x: h.x, y: h.y, r, t: this.time + dur, born: this.time, owner: h, tickT: 0 });
		this.fx.push(['camp', Math.round(h.x), Math.round(h.y), r, round3(dur)]);
		return true;
	}

	// Ordinary enemies and elites stay on the salt's edge (pushed out after they move); bosses walk in slowed.
	updateSalts() {
		if (!this.salts?.length) return;
		this.salts = this.salts.filter((c) => c.t > this.time);
		for (const c of this.salts) {
			let sparks = 0;
			for (const e of this.enemies) {
				if (e.dead) continue;
				const dx = e.x - c.x, dy = e.y - c.y, edge = c.r + (e.r ?? 0);
				if (dx * dx + dy * dy >= edge * edge) continue;
				if (e.boss && c.bossItem && e.finLord) continue;
				const d = Math.hypot(dx, dy);
				fieldBarrier(this, e, c.owner, c.x + (d ? dx/d : 1)*edge, c.y + (d ? dy/d : 0)*edge, RELIC_SALT.bossSlow, .3);
				if (e.boss || !d) continue;
				const last = c.touches.get(e.id) ?? -Infinity;
				c.touches.set(e.id, this.time);
				// Одно касание при непрерывном напоре. Точка лежит на соли, у края тела.
				if (this.time - last > 0.2 && sparks < 3) {
					this.fx.push(['saltTouch', Math.round(c.x + dx / d * c.r), Math.round(c.y + dy / d * c.r), this.time, c.t]);
					sparks++;
				}
			}
		}
	}

	// Two ticks a second: heroes at the fire heal, enemies at the fire catch fire.
	updateCamps(dt) {
		if (!this.camps?.length) return;
		this.camps = this.camps.filter((c) => c.t > this.time);
		for (const c of this.camps) {
			if (c.bossItem) {
				for (const e of this.enemies) {
					if (e.dead || e.boss || e.elite) continue;
					const dx = e.x - c.x, dy = e.y - c.y, edge = c.r + e.r, d = Math.hypot(dx, dy);
					if (d >= edge) continue;
					e.x = c.x + (d ? dx / d : 1) * edge;
					e.y = c.y + (d ? dy / d : 0) * edge;
				}
				for (const o of this.heroes.values()) if (!o.st && !o.offline && o.campHealedAt !== this.time && dist2(o.x, o.y, c.x, c.y) <= c.r ** 2) {
					o.campHealedAt = this.time;
					if (o.hp < o.maxHp) {
						const healed = this.healSupport(c.owner, o, 5 * dt);
						o.campHealing = (o.campHealing || 0) + healed;
						if (o.campHealing >= 1 && !(o.campNumberAt > this.time)) {
							const points = Math.floor(o.campHealing);
							this.fx.push(['campheal', o.pid, Math.round(o.x), Math.round(o.y), points]);
							o.campHealing -= points;
							o.campNumberAt = this.time + .8;
						}
					}
				}
				continue;
			}
			c.tickT -= dt;
			if (c.tickT > 0) continue;
			c.tickT = 0.5;
			const r2 = c.r * c.r;
			for (const o of this.heroes.values()) {
				if (o.st === 0 && !o.offline && o.hp < o.maxHp && dist2(o.x, o.y, c.x, c.y) < r2) this.healSupport(c.owner, o, RELIC_CAMP.heal * 0.5);
			}
			for (const e of this.grid.query(c.x, c.y, c.r + MAX_ENEMY_R, [])) {
				if (!e.dead && dist2(e.x, e.y, c.x, c.y) < r2) this.burn(e, c.owner, RELIC_CAMP.burn * c.owner.mods.dmgMul, 2);
			}
		}
	}

	// A revive at a campfire goes RELIC_CAMP.revive times faster.
	campMul(h) {
		for (const c of this.camps ?? []) if (c.t > this.time && dist2(h.x, h.y, c.x, c.y) < c.r * c.r) return RELIC_CAMP.revive;
		return 1;
	}

	// #151: smoke clouds put out hostile shots inside them and slow the enemies there.
	updateSmokes() {
		if (!this.smokes?.length) return;
		this.smokes = this.smokes.filter((c) => c.t > this.time);
		for (const c of this.smokes) {
			const r2 = c.r * c.r;
			for (const s of this.hostile) if (s.life > 0 && dist2(s.x, s.y, c.x, c.y) < r2) s.life = 0;
			for (const e of this.grid.query(c.x, c.y, c.r, [])) {
				if (e.dead || dist2(e.x, e.y, c.x, c.y) >= r2 || (c.bossItem && (e.elite || e.boss))) continue;
				this.slowEnemy(e, RELIC_SMOKE.slow, c.bossItem ? 1.5 : .3, c.owner);
				if (c.bossItem) { e.smokeAim = c; e.smokeUntil = this.time + 1.5; }
			}
		}
	}

	// #151: passive items work on their own: the tuning fork casts at ITEM_LEVEL like the weapon did.
	updateRelics(h, dt) {
		if (!h.relics.size) return;
		if (h.relics.has('tuning')) this.castWeapon(h, 'tuning', h.itemTuning, dt);
		// One shield per hero: a duo built with the ward ticks its own charges (castWeapon), the item stays quiet then.
		if (this.itemShield(h) && !this.wardDuo(h)) this.wardTick(h, h.itemWard, this.itemShieldLevel(h), dt);
		if (h.relics.has('lantern') && h.lanternT > this.time) {
			const L = this.itemLanternLevel(h);
			h.itemLight.t -= dt;
			if (h.itemLight.t <= 0) h.itemLight.t = this.lanternTick(h, L, this.weaponSource(h, SRC.lantern), h.itemLight) ? L.tick : 0.2;
		}
		if (h.relics.has('beacon') && h.beaconT > this.time) this.beaconTick(h, h.itemLight, this.itemBeaconLevel(h), dt);
	}

	// #151 wave 2: Оберег / Бастион in the belt ('ward' | 'bastion' | null).
	itemShield(h) {
		return h.relics.has('bastion') ? 'bastion' : h.relics.has('ward') ? 'ward' : null;
	}

	// A duo built with the ward (its own shield), if any.
	wardDuo(h) {
		for (const id of h.weapons.keys()) if (DUOS[id]?.parts.includes('ward')) return id;
		return null;
	}

	itemShieldLevel(h) {
		const id = this.itemShield(h);
		if (id === 'bastion') return { ...attackLevel('bastion', 1, 0, h.mods), ...RELIC_BASTION };
		return { ...attackLevel('ward', ITEM_LEVEL, 0, h.mods), ...RELIC_WARD };
	}

	itemLanternLevel(h) {
		const R = RELIC_LANTERN;
		return { ...attackLevel('lantern', ITEM_LEVEL, 0, h.mods), range: R.range, angle: R.angle, mark: R.mark };
	}

	itemBeaconLevel(h) {
		return { ...attackLevel('beacon', 1, 0, h.mods), mark: RELIC_BEACON.mark };
	}

	// #151: the stone cloak swallows the next melee hit (not a shot) once per RELIC_CLOAK.cd seconds.
	cloakBlock(h, from) {
		if (!h.relics.has('cloak') || this.time < h.cloakAt || String(from).includes(':shot')) return false;
		h.cloakAt = this.time + RELIC_CLOAK.cd;
		h.iframes = PLAYER_IFRAMES;
		// Wave 2: the enemy whose body hit the cloak (bodyContact) is stunned; bosses are immune (stun()).
		if (this.contactEnemy && !this.contactEnemy.dead) this.stun(this.contactEnemy, RELIC_CLOAK.stun);
		this.fx.push(['buildring', Math.round(h.x), Math.round(h.y), 30, 2]);
		return true;
	}

	// #151 wave 2: an item leaves the belt; `drop` — it lies on the ground for an ally (RELIC_DROP).
	removeRelic(h, id, drop = false) {
		if (!h.relics.delete(id)) return;
		delete h.relicReady[id];
		if (id === 'lantern') h.lanternT = 0;
		if (id === 'beacon') h.beaconT = 0;
		if ((id === 'ward' || id === 'bastion') && !this.wardDuo(h)) {
			h.ward = 0;
			h.wardMax = 0;
		}
		if (!drop) return;
		const g = { id: this.nextId++, relic: id, x: h.x, y: h.y, owner: h, until: this.time + RELIC_DROP.life, allyAt: this.time + RELIC_DROP.allyOnly };
		(this.relicDrops ??= []).push(g);
		this.fx.push(['rdrop', g.id, RELIC_IDS.indexOf(id), Math.round(g.x), Math.round(g.y), h.pid]);
	}

	// A hero who walks over a dropped item takes it if it fits a free place: the first seconds — only an ally,
	// a totem — only a hero who has not spent one.
	updateRelicDrops() {
		if (!this.relicDrops?.length) return;
		const keep = [];
		for (const g of this.relicDrops) {
			if (g.until <= this.time) {
				this.fx.push(['rgone', g.id, 0]);
				continue;
			}
			let taker = null;
			for (const o of this.heroes.values()) {
				if (o.st !== 0 || o.offline || (o === g.owner && this.time < g.allyAt)) continue;
				if (dist2(o.x, o.y, g.x, g.y) > RELIC_PICK_R * RELIC_PICK_R) continue;
				if (g.relic === 'totem' ? o.totemUsed || o.relics.has('totem') || o.relics.size >= MAX_RELICS : !this.relicFits(o, g.relic)) continue;
				if (RELICS[g.relic].awakened && (o.relics.size >= MAX_RELICS || (RELICS[g.relic].type === 'active' && this.activeRelic(o)))) continue;
				taker = o;
				break;
			}
			if (!taker) {
				keep.push(g);
				continue;
			}
			taker.relics.add(g.relic);
			if (g.relic === 'totem') taker.totemTaken = true;
			if (g.relic === 'ward' || g.relic === 'bastion') taker.itemWard = { lvl: ITEM_LEVEL, t: 0 };
			if (g.relic === 'cloak') taker.cloakAt = this.time;
			if (RELICS[g.relic].type === 'active') taker.relicReady[g.relic] = this.time;
			if (taker !== g.owner) {
				g.owner.relicGifts.push([round3(this.time), g.relic, taker.pid]);
				this.runLog?.relicGift?.(this, g.owner, taker, g.relic);
			}
			this.fx.push(['rgone', g.id, taker.pid]);
			this.fx.push(['relic', taker.pid, g.relic]);
			this.updateCombos(taker);
			this.sendRelics(taker);
			if (this.refreshRelicCards(taker)) this.sendOffer(taker);
		}
		this.relicDrops = keep;
	}

	// #40: the totem turns a lethal hit into totem hp and a short invulnerability, once; it is spent on the spot.
	tryTotem(h, from) {
		if (h.st !== 0 || h.offline || !h.relics.has('totem')) return false;
		h.relics.delete('totem');
		h.totemUsed = true;
		h.hp = Math.max(1, Math.round(h.maxHp * RELIC_TOTEM.hpFrac));
		this.fx.push(['save', h.pid]);
		this.runLog?.save(this, h, from);
		this.sendRelics(h);
		return true;
	}

	// A duo card that was not taken (another card or «Отказаться») comes back after DUO_DEFER_OFFERS offers.
	deferSkippedDuos(h, picked) {
		for (const c of h.offer ?? []) {
			if (c.draft) h.buildChestDone = true;
			if (c.kind === 'imprint' && picked?.kind !== 'imprint') h.forgeDefer = h.offerNo + DUO_DEFER_OFFERS;
			if ((c.kind === 'duo' || c.kind === 'evo') && c !== picked) h.duoDefer[c.id] = h.offerNo + DUO_DEFER_OFFERS;
			// Taking the other variant is not a refusal.
			if (c.kind === 'ovr' && !(picked?.kind === 'ovr' && picked.id === c.id)) h.duoDefer['ovr:' + c.id] = h.offerNo + DUO_DEFER_OFFERS;
		}
	}

	// The single place where owned weapon pairs are matched against DUOS: h.combos = [{id, a, b, ready}].
	updateCombos(h) {
		h.fireW = [...h.weapons.keys()].some((id) => weaponDef(id).tags?.includes('fire')
			|| DUOS[id]?.parts.some((part) => partDef(part).tags?.includes('fire')));
		const own = [...h.weapons].filter(([id, w]) => !DUOS[id] && !w.imprint);
		// #151: catalyst items pair with weapons (and with each other while a weapon slot is free).
		for (const id of h.relics) if (ITEM_ATTACKS[id]) own.push([id, this.duoPart(h, id)]);
		const out = [];
		for (let i = 0; i < own.length; i++) {
			for (let j = i + 1; j < own.length; j++) {
				const id = DUO_BY_PAIR[duoKey(own[i][0], own[j][0])];
				if (!id || h.weapons.has(id) || !this.duoSlotOpen(h, id)) continue;
				if (own[i][1].item && own[j][1].item && h.weapons.size >= MAX_WEAPONS) continue;
				const ready = own[i][1].lvl >= DUO_MIN_LEVEL && own[j][1].lvl >= DUO_MIN_LEVEL;
				out.push({ id, a: own[i][0], b: own[j][0], ready, sum: own[i][1].lvl + own[j][1].lvl });
			}
		}
		out.sort((x, y) => y.sum - x.sum);
		h.combos = out;
		return out;
	}

	nextOffer(h) {
		h.offer = null;
		h.offerRelics = null;
		if (h.queue > 0) {
			h.queue--;
			h.offer = this.makeChoices(h);
			this.sendOffer(h);
		} else if (this.lateDrafts.get(h.pid) === h) this.admitLate(h);
		else if (this.isLiving) this.sendOffer(h);
	}

	heroFor(pid) {
		return this.heroes.get(pid) ?? this.lateDrafts.get(pid);
	}

	// --- #9: joining a running co-op run ---

	// Вкладка предыдущего выпуска уже умеет читать все боевые строки этой комнаты.
	canResumeEvents(pid, version) {
		return version >= EVENT_RESUME_PROTO && version < PROTO && clientProto.get(pid) === version
			&& !this.smithyClock?.weaponPaths
			&& !(version < GROUND_XP_PROTO && this.smithyClock?.forgeLevels)
			&& this.ruleset === 'pve' && !this.daily && this.state === 'play' && this.heroes.has(pid);
	}

	// A solo return is safe unless a partner left during an announced strike.
	// Count members, including late arrivals still choosing their upgrades.
	requiresGuardProtocol() {
		return this.state === 'play' && !this.daily && !!this.finPlan && (this.members.size >= 2 || !!this.fin?.guards);
	}

	// #724: the pid that holds this portal user's place in the running or just finished game. The Horde has its own rule.
	seatInRun(uid) {
		if (this.state === 'lobby' || this.isHorde || uid === null || uid === undefined) return null;
		return [...this.members.values()].find((m) => m.uid !== null && m.uid !== undefined && String(m.uid) === String(uid))?.pid ?? null;
	}

	// Why `pid` (with portal user `uid`) cannot join this running room now, or null.
	lateJoinError(pid, uid) {
		if (this.state === 'over') return 'Забег уже закончился — дождитесь новой игры в лобби';
		if (this.state !== 'play') return 'Игра в этой комнате уже идёт';
		if (!this.admits(uid)) return ROOM_CLOSED;
		if (this.isHorde) return 'В Орду нельзя войти после начала матча';
		if (this.daily) return 'В испытание дня нельзя войти после старта';
		if (!isCompatible(pid)) return 'Игра обновилась — обновите страницу (F5), чтобы войти в забег';
		if (!this.lateJoin) return LATE_JOIN_OFF;
		if (this.finPlan && [...this.members.keys()].some(id => !isCompatible(id))) return 'Перед совместным забегом всем игрокам нужно обновить страницу';
		if (this.members.size >= this.maxMembers) return 'Комната заполнена';
		if (this.departed.has(lateKey(pid, uid))) return 'В этот забег вернуться нельзя';
		if (uid != null && [...this.members.values()].some((m) => m.uid != null && String(m.uid) === String(uid))) return 'Вы уже участвуете в этом забеге';
		if (!this.lateWindowOpen()) return 'Забег почти закончился — присоединиться нельзя';
		return null;
	}

	lateUntil() {
		return Math.min(this.runLength * LATE_JOIN_WINDOW, this.finPlan?.warn ?? Infinity);
	}

	// The same window guards the start of a draft and the actual arrival on the field.
	lateWindowOpen() {
		return this.state === 'play' && !this.fin && this.time < this.lateUntil();
	}

	// The draft outlived the window: no arrival, the player learns why and leaves the room (the hub sets onLateClosed).
	closeLate(h) {
		if (this.lateDrafts.get(h.pid) !== h) return;
		this.lateDrafts.delete(h.pid);
		h.offer = null;
		h.queue = 0;
		this.send(h.pid, { t: 'late-closed', msg: 'Время на подготовку вышло: забег близится к концу, войти уже нельзя' });
		if (this.onLateClosed) this.onLateClosed(h.pid);
		else this.removePlayer(h.pid);
	}

	lateMsg(h) {
		return {
			t: 'late', ...(this.isLiving ? { ruleset:LIVING } : {}), code: this.code, mode: this.mode, len: this.runLength, time: Math.round(this.time), until: Math.floor(this.lateUntil()),
			hero: h.hero, loan: !!this.members.get(h.pid)?.loan, level: h.level, picks: h.offer ? h.queue + 1 : 0,
			players: [...this.heroes.values()].map((o) => ({ pid: o.pid, name: o.name, hero: o.hero, color: o.color, level: o.level })),
		};
	}

	// The member joins at once; its hero drafts the catch-up levels outside the simulation, so the shared
	// clock, enemies and the others' offers do not wait or change until it steps onto the field.
	// #138: a portal user's object came in after the member joined (it was still being read): its totals and hat.
	setHatBase(pid, hat, base) {
		const m = this.members.get(pid);
		if (!m) return;
		m.hatBase = hatFields(null, base).hatBase;
		if (this.state !== 'lobby' && this.state !== 'over') return;
		const id = sanitizeHat(hat);
		const next = id && m.hatBase && hatOwned(m.hatBase, id) ? id : null;
		if (m.hat === next) return;
		m.hat = next;
		if (this.state === 'lobby') this.sendLobby();
	}

	beginLateJoin(pid, name, hero, unlocked = null, uid = null, cos = null, hat = null, hatBase = null, wear = null) {
		const error = this.lateJoinError(pid, uid);
		if (error) return error;
		const usedColors = new Set([...this.members.values()].map((m) => m.color));
		const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[0];
		const want = sanitizeHero(hero) ?? 'knight';
		const m = { pid, name, putKey: randomUUID(), hero: null, role: 'hero', ready: true, color, unlocked: this.isLiving ? null : unlocked, uid, cos: sanitizeCosmetic(cos), ...hatFields(hat, hatBase), wear: sanitizeWear(wear) };
		this.autoHero(m, want); // #391: only a hero nobody in the run (or in its catch-up draft) holds
		m.seat = this.freeSeat();
		this.members.set(pid, m);
		this.tellSwap(m, want);
		if (this.host === null) this.host = pid;
		const h = makeHero(m, 0, 0, this.isLiving);
		const levels = [...this.heroes.values()].map((o) => o.level);
		const avg = levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : 1;
		h.level = Math.max(1, Math.floor(avg) - (this.forgeLevels ? LATE_JOIN_FORGE_GAP : LATE_JOIN_LEVEL_GAP));
		h.lateJoin = true;
		if (this.smithyClock) initSmithy(this, h);
		this.recalcMods(h);
		h.hp = h.maxHp;
		this.lateDrafts.set(pid, h);
		this.runLog?.addHero(h);
		if (h.smithy) { this.admitLate(h); this.sendChat(pid); return null; }
		for (const o of this.heroes.keys()) this.send(o, { t: 'late-joined', pid, name, level: h.level });
		const picks = h.level - 1;
		if (picks <= 0) { this.admitLate(h); this.sendChat(pid); return null; }
		h.queue = picks - 1;
		h.offer = this.makeChoices(h);
		this.send(pid, this.lateMsg(h));
		this.sendPassives(h);
		this.sendOffer(h);
		this.sendChat(pid);
		return null;
	}

	// The last catch-up card is taken: the hero appears next to a random living ally.
	admitLate(h) {
		if (this.state !== 'play' || this.lateDrafts.get(h.pid) !== h || !this.members.has(h.pid)) return;
		if (!this.lateWindowOpen()) { this.closeLate(h); return; }
		this.lateDrafts.delete(h.pid);
		const allies = [...this.heroes.values()];
		const living = allies.filter((o) => o.st === 0);
		const near = (living.length ? living : allies)[Math.floor(Math.random() * Math.max(1, (living.length ? living : allies).length))];
		const a = Math.random() * Math.PI * 2;
		h.x = clamp((near?.x ?? 0) + Math.cos(a) * LATE_JOIN_SPAWN_R, -WORLD_LIMIT, WORLD_LIMIT);
		h.y = clamp((near?.y ?? 0) + Math.sin(a) * LATE_JOIN_SPAWN_R, -WORLD_LIMIT, WORLD_LIMIT);
		h.lastPosT = this.time;
		h.offer = null;
		h.queue = 0;
		// #139: огарки of a catch-up hero count from here, and only the bosses slain after it.
		h.joinT = this.time;
		h.boss0 = this.bossKills ?? 0;
		const had = this.heroes.size;
		h.author = this.nextAuthor++;
		this.heroes.set(h.pid, h);
		this.updateSynergy();
		if (this.isLiving && this.outposts?.status === 'active') h.trophies = draft.trophies(h);
		const uid = this.members.get(h.pid)?.uid;
		if (uid) this.runUids?.push(uid);
		if (had) this.rescaleGroup(had, this.heroes.size, h.pid);
		this.updateFrozen();
		this.needKey?.add(h.pid);
		this.send(h.pid, this.startMsg());
		if (h.smithy) sendSmithy(this, h);
		this.sendEmbers(h);
		this.sendPassives(h);
		this.broadcast({ t: 'late-joined', pid: h.pid, name: h.name, level: h.level, arena: true, ...combatLook(h), hero: h.hero, color: h.color, cos: h.cos, hat: h.hat ?? null });
	}

	onReroll(pid, msg = {}) {
		if (this.state !== 'play') return;
		const h = this.heroFor(pid);
		if (!this.acceptOfferAction(h, msg) || h.rerolls <= 0 || h.offer[0]?.kind === 'swap') return;
		this.runLog?.choice(this, h, 'reroll', null, h.offer);
		h.rerolls--;
		h.offer = this.makeChoices(h, true);
		this.sendOffer(h, true);
	}

	// Declining the whole offer gives SKIP_XP instead (no junk in slots).
	onSkip(pid, msg = {}) {
		if (this.state !== 'play') return;
		const h = this.heroFor(pid);
		if (!this.acceptOfferAction(h, msg)) return;
		this.runLog?.choice(this, h, 'skip', null, h.offer);
		this.deferSkippedDuos(h, null);
		const swap = h.offer[0]?.kind === 'swap';
		if (swap) h.swapPending = false;
		// A catch-up draft gets no skip experience: it would turn a refusal into extra catch-up levels.
		const draft = this.lateDrafts.get(pid) === h;
		this.nextOffer(h);
		if (!swap && !draft) this.addXp(h, SKIP_XP);
	}

	recalcMods(h) {
		const m = { ...baseMods(), maxHp: 0 };
		if (this.isLiving) {
			if (!h.build) Object.assign(h, { build:{}, livingQueue:[], gold:[], goldOffers:[], offerEpochRequired:true });
			const b = h.build;
			m.maxHp = (b.vitality ?? 0) * 15;
			m.regen = (b.regen ?? 0) * .5;
			m.speedMul += (b.speed ?? 0) * .07;
			m.magnetMul += (b.magnet ?? 0) * .25;
		}
		for (const [id, lvl] of h.passives) {
			const P = PASSIVES[id];
			m[P.stat] += !P.values && h.pval?.[id] !== undefined ? h.pval[id] : passiveValue(id, lvl);
			for (const [k, arr] of Object.entries(P.extra ?? {})) m[k] = Math.max(m[k], arr[Math.min(arr.length, lvl) - 1]);
			for (const [k, v] of Object.entries(P.bonus ?? {})) m[k] += v * lvl;
		}
		for (const [id, n] of Object.entries(h.embers ?? {})) m[EMBERS[id].stat] += EMBERS[id].value * n;
		if (h.smithy) smithyMods(h, m);
		m.cdMul = Math.max(0.3, m.cdMul);
		const daily = this.daily?.mods;
		h.maxHp = (h.baseHp + m.maxHp) * (daily?.hp ?? 1);
		m.dmgMul *= daily?.damage ?? 1;
		m.speedMul *= daily?.speed ?? 1;
		m.armor += daily?.armor ?? 0;
		m.magnetMul *= daily?.pickup ?? 1;
		delete m.maxHp;
		if (h.victoryBanner) { m.dmgMul *= 1.25; m.areaMul *= 1.15; }
		h.mods = m;
		if (!m.brace) h.blockCharge = 0;
	}

	updateOutposts(alive) { updateOutposts(this, alive); }
	guardKilled(e) { guardKilled(this, e); }
	openOutpostChest(p) { return openOutpostChest(this, p); }
	closeOutposts() { closeOutposts(this); }
	confineGuard(e) { confineOutpostGuard(e); confineCaravanGuard(e); }

	// --- simulation ---

	tick(dt) {
		if (this.sandboxes.size) sandboxTick(this, dt);
		if (this.state === 'play') this.runLog?.netTick(this); // #328: before step(), which returns early while frozen
		if (!this.fin?.lord || this.state !== 'play') return this.step(dt);
		const t0 = performance.now();
		this.step(dt);
		if (this.state === 'play') this.runLog?.finTick(performance.now() - t0); // the last tick also builds the log
	}

	step(dt) {
		if (this.state !== 'play') return;
		if (this.lateDrafts.size && !this.lateWindowOpen()) for (const h of [...this.lateDrafts.values()]) this.closeLate(h);
		if (this.frozen) {
			if (this.smithyClock?.weaponPaths && !this.paused && !this.smithyOpen) smithyTick(this);
			this.updateFrozen();
			if (this.frozen) {
				if (this.needKey.size && this.isSolo() && this.needKey.has(this.heroes.keys().next().value)) this.snapshot();
				return;
			}
		}
		this.time += dt;
		// At 30 Hz, 27,000 additions of dt fall just short of 900 s. Snap only the final step.
		if (this.time >= this.runLength - 1e-6) this.time = this.runLength;
		// Аегис возвращает здоровье до первого попадания этого такта и до взлёта.
		if (this.smithyClock?.forgeLevels) for (const h of this.heroes.values()) tickRise(this, h);
		if (this.smithyClock) smithyTick(this);
		if (this.smithyClock?.forgeLevels) tickBossHands(this, dt);
		if (this.frozen) return;
		this.controlCredited.clear();
		resolveSwarm(this);
		this.contactFrames = new Map([...this.heroes.values()].map(h => [h, contactFrame(h, this.time, dt)]));
		this.tickNo++;
		this.lightBudget = 8; // death sparks and patches of lit enemies per tick
		if (this.tickNo % SNAPSHOT_EVERY === 1 % SNAPSHOT_EVERY) this.reactFx = 0;
		const alive = [];
		for (const h of this.heroes.values()) if (h.st === 0) alive.push(h);
		const anchors = alive.length ? alive : [...this.heroes.values()].filter(h => h.flight);
		stepMobility(this, dt);

		if (this.isHorde) this.horde.tick(dt, alive);
		else {
			this.updatePeaks(alive);
			this.updateFinale(dt, alive);
			updateCaravan(this, alive, dt);
			if (this.eventSlots) this.eventSlots.tick(alive, dt);
			else this.events.tick(alive);
			if (this.routes) tickRoute(this,alive);
			if (this.fin?.groundCallPending) {
				if (this.fin.lord || round3(this.time) >= this.finPlan.lord) this.fin.groundCallPending = false;
				else if (alive.some(h => !h.offline) && !this.groundCallBlocked()) {
					this.fin.groundCallPending = false;
					this.placeGroundCall(alive);
				}
			}
			if (anchors.length) this.spawn(dt, anchors, alive);
		}
		this.mapFinds?.tick(this, dt);
		const chalkPaths = anchors.length ? this.moveEnemies(dt, alive) : null;
		if (this.smithyClock?.forgeLevels) tickBossFields(this, dt);
		this.updateSalts(); // #151 wave 2: after the enemies moved, before the grid sees them
		if (this.fin) this.finaleWall();
		this.rebuildGrid();
		updateFireDashes(this); // #231 «Огненный рывок»: after the grid sees this tick's enemies
		if (this.mapFinds?.wheels.length) this.mapFinds.roll(this, dt);
		this.updateSmokes();
		this.updateCamps(dt);
		this.updateRelicDrops();
		this.updateHostile(dt);
		this.horde?.combat.tick(dt);
		this.updatePlayers(dt, alive);
		updatePoles(this, dt); // #231 «Громовые вешки»
		this.updateProjectiles(dt);
		this.updateColdWaves(dt);
		this.updateBlasts();
		this.updateOrbs(dt);
		this.updateTimers();
		if (!this.isLiving) hatTick(this); // #138
		this.updateTraps(dt);
		this.updatePuddles(dt);
		if (this.smithyClock?.forgeLevels) tickArsenal(this, dt);
		else if (this.smithyClock?.forgeItems) tickForgeEffects(this);
		for (const e of this.enemies) {
			if (e.outpost || e.caravan) this.confineGuard(e);
			this.horde?.confine(e);
		}
		// Удар оружия или толчок колеса тоже не переносит тело сквозь мел.
		if (chalkPaths) this.mapFinds.barriers(this, chalkPaths);
		this.horde?.retireFar(alive);
		this.compactEnemies();
		this.updateGems(dt, alive);
		this.updateItems(dt, alive);
		this.updateRevive(dt);
		if (alive.length) {
			if (this.fin) this.nextEliteT = this.nextInvasionT = Infinity; // no elites or invasions from the prelude on
			if (!this.isHorde && this.time >= this.nextEliteT) {
				this.nextEliteT = this.time + (this.nt >= 600 ? ELITE_EVERY_LATE : ELITE_EVERY) / this.tscale;
				this.makeElite(alive);
			}
			if (!this.isHorde && this.time >= this.nextInvasionT) {
				this.nextInvasionT = this.time + INVASION.every / this.tscale;
				if (!this.nearPeak()) this.invasion(alive);
			}
			if (this.forgeLevels) {
				if (!this.fin && this.time >= this.nextGroundCall && !this.groundCallBlocked()) {
					this.nextGroundCall = this.time + GROUND_CALL_EVERY;
					this.placeGroundCall(alive);
				}
			} else if (this.time >= this.nextGemSweep) {
				this.nextGemSweep = this.time + GEM_SWEEP_EVERY;
				this.sweepFarGems(alive);
			}
		}

		this.flushWardGiftFx();
		this.runLog?.tick(this);
		if (this.horde?.bossKilled) { this.finish(true, 2, 'boss'); return; }
		// The Lord fell this tick: dawn comes at once, even if the last hero fell with him.
		if (this.fin?.killed) {
			this.burnAll();
			this.finish(true, 2);
			return;
		}
		if (this.checkAllDown()) return;
		if (this.time >= this.runLength) {
			if (this.peaks.some((p) => p.burn)) this.burnAll();
			this.finish(true, 1, this.isHorde ? 'time' : null);
			return;
		}
		if (this.tickNo % SNAPSHOT_EVERY === 0 || this.fin?.guards?.id === this.tickNo) this.snapshot();
		this.updateFrozen();
	}

	randomRingPos(alive, distanceScale = 1) {
		if (this.isHorde) {
			let best = null, farthest = -1;
			for (let i = 0; i < 48; i++) {
				const h = alive[i % alive.length], a = Math.random() * Math.PI * 2;
				const d = HORDE_LIMITS.spawnDistance + 80 + Math.random() * 240;
				const p = i < 24 ? clampHordePosition(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, MAX_ENEMY_R)
					: clampHordePosition(HORDE_ARENA.minX + Math.random() * (HORDE_ARENA.maxX - HORDE_ARENA.minX), HORDE_ARENA.minY + Math.random() * (HORDE_ARENA.maxY - HORDE_ARENA.minY), MAX_ENEMY_R);
				const nearest = Math.min(...alive.map((o) => dist2(p.x, p.y, o.x, o.y)));
				if (nearest > farthest) { best = p; farthest = nearest; }
				if (nearest >= HORDE_LIMITS.spawnDistance ** 2) return [p.x, p.y];
			}
			return [best.x, best.y];
		}
		const p = alive[Math.floor(Math.random() * alive.length)];
		const a = Math.random() * Math.PI * 2;
		const d = (SPAWN_DISTANCE.min + Math.random() * (SPAWN_DISTANCE.max - SPAWN_DISTANCE.min)) * (this.peak?.spawnDist ?? 1) * distanceScale;
		return [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d];
	}

	spawnEnemy(type, alive, hpMul, position = null, { guard = false, hpNt = this.nt } = {}) {
		const E = WANDERERS[type] ?? ENEMIES[type];
		const speed = this.isLiving || this.isHorde ? E.speed : PURSUIT_SPEED[type] ?? E.speed;
		const [x, y] = position ?? this.randomRingPos(alive);
		// #206: CROWD multipliers press the ordinary horde only, never a boss (regular ones or the Lord).
		const crowdHp = E.boss ? 1 : this.crowdHp * (guard ? 1 : this.entryFactor(hpNt)), dmgMul = enemyDmgScale(this.nt, this.heroes.size) * this.modeDmg * this.finDmg * (E.boss ? 1 : this.crowdDmg);
		const hp = E.hp * hpMul * this.modeHp * crowdHp * (this.daily?.mods.enemyHp ?? 1)
			* (this.isLiving ? livingHealth(this, E.boss) : 1)
			* (this.forgeLevels && !E.boss ? arsenalPackHp(this.nt, this.heroes.size) : 1);
		const e = {
			id: this.nextId++, type: TYPE_INDEX[E.body ?? type], def: E, x, y, hp, maxHp: hp,
			speed: speed * (0.9 + Math.random() * 0.2), dmg: E.dmg * dmgMul, dmgMul, r: E.r, xp: E.xp * (this.peak?.xpMul ?? 1),
			dead: false, zig: type === 'wisp', phase: Math.random() * Math.PI * 2, oh: null,
			boss: E.boss === true, ai: E.ai ?? null, bk: E.bk ?? null, bs: 0, bt: 0, bcd: 2, dcd: 1, vulnT: 0, group: 0, tx: 0, ty: 0, bvx: 0, bvy: 0, split: false,
			slow: 0, slowT: 0, frozenT: 0, thawT: 0, knockT: 0, rootT: 0, wetT: 0, markT: 0, markMul: 0,
			affW: null, affPid: 0, affT: 0, affCd: null, dragT: 0, drag: 0, soakT: 0, soakPid: 0, aimT: 0,
			burnT: 0, burnDps: 0, burnOwner: null, burnAcc: 0, heat: 0, heatT: 0, heatOwner: null, heatAcc: 0,
			elite: null, windT: 0, fuseT: 0, shotT: E.shotCd ? E.shotCd * (0.5 + Math.random() * 0.5) : 0,
			fuseBy: null, exploded: false, auxT: 0, fa: 0, born: this.time, hpMinute: Math.floor(hpNt / 60),
			stunT: 0, statueUntil: 0, statueOwner: null, chain: null, netAt: null, netStunT: 0, // #231 wave 1
		};
		if (speed !== E.speed && type !== 'bat' && type !== 'wisp') e.closePace = E.speed / speed;
		if (this.isLiving && !e.boss) e.speed *= 1.07;
		if (E.ai === 'shield' && alive.length) e.fa = Math.atan2(alive[0].y - y, alive[0].x - x);
		if (this.isHorde) { e.hordeNt = this.nt; e.hordeSource = 'ambient'; this.horde.confine(e); }
		this.enemies.push(e);
		return e;
	}

	// Outpost guards own a separate, bounded budget and never thin ordinary encounters.
	ordinaryEnemyCount() {
		let n = 0;
		for (const e of this.enemies) if (!e.dead && !e.outpost && !e.caravan) n++;
		return n;
	}

	// Fractional party size for ordinary HP and spawn frequency only. Interpolate
	// the two real HP curves (their mode multipliers are indexed by integer size).
	// The forge's pack multiplier follows the moment of birth, not the stream's minute.
	ordinaryHp(nt, size, born = this.nt) {
		const hp = n => enemyHpScale(nt, n) * modeHpMul(this.mode, n) * crowdMul(this.mode, 'hp', n)
			* (this.forgeLevels ? arsenalPackHp(born, n) : 1);
		const lo = Math.floor(size), part = size - lo;
		return part ? hp(lo) * (1 - part) + hp(lo + 1) * part : hp(lo);
	}

	entryFactor(nt) {
		return this.entrySize == null ? 1 : this.ordinaryHp(nt, this.entrySize) / this.ordinaryHp(nt, this.heroes.size);
	}

	updateEntry(from) {
		const before = this.entrySize ?? from;
		while (this.arrivals.length && this.time - this.arrivals[0].at >= ENTRY_SECONDS) this.arrivals.shift();
		const after = this.arrivals.reduce((size, a) => size - (1 - (this.time - a.at) / ENTRY_SECONDS), this.heroes.size);
		this.entrySize = this.arrivals.length ? after : null;
		if (after === before) return;
		// Relative HP depends on the spawn stream's minute and, in the forge, on the birth time.
		// The continuous early multiplier cancels in the ratio.
		for (const e of this.enemies) {
			if (e.dead || e.boss || e.outpost || e.caravan) continue;
			const nt = e.hpMinute * 60, born = e.born * this.tscale;
			const k = this.ordinaryHp(nt, after, born) / this.ordinaryHp(nt, before, born);
			e.hp *= k;
			e.maxHp *= k;
			if (e.barMax) e.barMax *= k;
		}
	}

	spawnGroupSize(alive) {
		const n = this.heroes.size;
		if (!this.arrivals.length) return Math.max(alive.length, n - 1);
		// Discount at most one downed hero, and only their current share.
		let down = 0;
		for (const h of this.heroes.values()) {
			if (h.st !== 1) continue;
			const slot = this.arrivals.find(a => a.pid === h.pid);
			down = Math.max(down, slot ? (this.time - slot.at) / ENTRY_SECONDS : 1);
		}
		return Math.max(1, this.entrySize - down);
	}

	// Mix two spawn streams, not two equally likely rosters. A monster uses
	// the HP curve of its own stream, so the 30s window keeps its HP budget.
	wavePressure() {
		const t = this.nt;
		const progress = (t - WAVE_CHANGE + WAVE_BLEND) / (2 * WAVE_BLEND);
		if (this.isLiving || progress <= 0 || progress >= 1) {
			const wave = this.currentWave();
			return { wave, rate: wave.rate, hpNt: t, share: 0 };
		}
		const wave = WAVES[nextWaveIndex - 1], next = WAVES[nextWaveIndex];
		const rate = wave.rate * (1 - progress) + next.rate * progress;
		return {
			wave, next, rate, share: next.rate * progress / rate,
			hpNt: Math.min(t, WAVE_CHANGE - 0.001),
			nextNt: Math.max(t, WAVE_CHANGE),
		};
	}

	spawn(dt, alive, grounded = alive) {
		if (this.arrivals.length) this.updateEntry(this.heroes.size);
		this.trackBossNear(dt, grounded);
		if (grounded.length) this.updateOutposts(grounded);
		const n = this.heroes.size;
		// v19: downed (and dropped) players do not thin the spawn for the rest, but one lying ally cuts it by one at most.
		const spawnN = this.spawnGroupSize(alive);
		while (this.bossIdx < this.bossAt.length && this.time >= this.bossAt[this.bossIdx]) {
			const slot = this.bossIdx;
			const type = slot < BOSS_SCHEDULE.length ? this.bossPlan[slot % this.bossPlan.length] : FINAL_BOSS.type;
			this.bossIdx++;
			if (type === FINAL_BOSS.type && this.finPlan) this.finaleLord(alive, slot);
			else this.spawnBoss(type, alive, slot);
		}
		if (this.fin) return; // v21: from the prelude on the horde comes only as the finale's packs
		this.spawnSpecials(alive);
		const stream = this.wavePressure();
		const pk = this.peak;
		const peakMul = pk?.spawnMul ? 1 + (pk.spawnMul - 1) * Math.min(1, pk.ramp ? (this.time - pk.at) / pk.ramp : 1) : 1;
		this.spawnAcc += stream.rate * spawnRateScale(spawnN) * peakMul * dt * (this.daily?.mods.enemyRate ?? 1);
		if (this.spawnAcc < 1) return;
		const cap = MAX_ENEMIES + (this.peak?.capAdd ?? 0);
		let count = this.ordinaryEnemyCount();
		while (this.spawnAcc >= 1) {
			this.spawnAcc -= 1;
			if (count >= cap) {
				this.spawnAcc = 0;
				break;
			}
			const unit = this.isLiving ? this.events.waveUnit() : null;
			const useNext = stream.next && Math.random() < stream.share;
			const hpNt = useNext ? stream.nextNt : stream.hpNt;
			const enemy = this.spawnEnemy(unit ?? this.waveType(useNext ? stream.next : stream.wave), alive, enemyHpScale(hpNt, n), null, { hpNt });
			tagSwarmEnemy(this, enemy);
			count++;
		}
	}

	// v18: snipers and shieldbearers from the middle of the run, a few at a time (SPECIALS).
	spawnSpecials(alive) {
		const frac = this.time / this.runLength;
		let count = this.ordinaryEnemyCount();
		for (const id of SPECIAL_IDS) {
			if (count >= MAX_ENEMIES) break;
			const S = SPECIALS[id];
			const cap = specialCap(S, frac, this.heroes.size);
			if (!cap || this.time < this.specialT[id]) continue;
			this.specialT[id] = this.time + S.every / this.tscale;
			let n = 0;
			for (const e of this.enemies) if (!e.dead && !e.outpost && !e.caravan && e.def === ENEMIES[id]) n++;
			if (n >= cap) continue;
			const e = this.spawnEnemy(id, alive, enemyHpScale(this.nt, this.heroes.size));
			count++;
			this.runLog?.special(this, e, 'spawned');
		}
	}

	// В Кузне две доступные половины дают две секунды цели за секунду боя: обе получают урон по площади.
	trackBossNear(dt, alive) {
		const t = this.bossTrack;
		if (!t || t.nearMark === this.time) return;
		const r2 = BOSS_POWER.near * BOSS_POWER.near;
		for (const e of this.bosses) {
			if (e.group !== t.group || e.dead) continue;
			if (alive.some((h) => (h.x - e.x) ** 2 + (h.y - e.y) ** 2 < r2)) {
				t.near += dt;
				t.nearMark = this.time;
				if (!t.perBody) return;
			}
		}
	}

	forgeWeaponPower() {
		let power = 0;
		for (const h of this.heroes.values()) {
			const k = specs(h.hero, h.arsenal);
			power += k.harm * k.rate * h.mods.dmgMul / (k.tempo * h.mods.cdMul);
		}
		return power;
	}

	spawnBoss(type, alive, slot = -1) {
		const n = this.heroes.size;
		let hpMul = bossHpScale(this.nt, n, slot);
		// #199: a regular boss of a normal run follows the team's damage on the previous one (BOSS_POWER);
		// the horde boss and bosses spawned without a slot keep the curve.
		const E = ENEMIES[type];
		const own = !this.isHorde && MODES[this.mode].seconds === this.runLength;
		const sized = own && !this.isLiving && slot >= 0 && slot < BOSS_POWER.sec.length;
		if (sized) {
			const prev = this.bossTrack;
			const growth = prev?.gearPower ? this.forgeWeaponPower() / prev.gearPower : 1;
			const soloHp = E.hp * bossHpScale(this.nt, 1, slot) * modeHpMul(this.mode, 1);
			const groupHp = E.hp * hpMul * this.modeHp;
			hpMul = bossPowerHp(slot, soloHp, E, prev, n, this.forgeLevels, growth, groupHp) / (E.hp * this.modeHp);
		}
		const focus = sized && slot > 0 && this.forgeLevels;
		const b = this.spawnEnemy(type, alive, hpMul, focus ? this.randomRingPos(alive, 0.55) : null);
		b.focusTarget = focus;
		b.group = b.id;
		if (sized) {
			b.powerSized = true;
			this.bossTrack = { group: b.group, dealt: 0, near: 0, nearMark: -1, perBody: this.forgeLevels && !!E.splitAt };
		}
		this.bosses.push(b);
		this.fx.push(['boss', ENEMIES[type].name]);
		this.runLog?.bossSpawn(this, b);
		return b;
	}

	currentWave() {
		let wave = WAVES[0];
		for (const w of WAVES) if (w.at <= this.nt) wave = w;
		return wave;
	}

	waveType(wave) {
		const types = Object.entries(wave.types);
		let r = Math.random() * types.reduce((s, [, w]) => s + w, 0);
		for (const [t, w] of types) if ((r -= w) <= 0) return t;
		return types[0][0];
	}

	// --- peaks (this.peaks = peakSchedule(runLength)): warning fx, start fx with side effects, end; the active one is this.peak.
	updatePeaks(alive) {
		if (this.peak && this.time >= this.peak.at + this.peak.dur) {
			this.runLog?.peakEnd(this, this.peak);
			this.peak = null;
		}
		// Peaks already over (time jumped past them) are skipped, not started late.
		while (this.peaks[this.peakIdx] && this.time >= this.peaks[this.peakIdx].at + this.peaks[this.peakIdx].dur) this.peakIdx++;
		this.peakWarned = Math.max(this.peakWarned, this.peakIdx);
		const next = this.peaks[this.peakIdx];
		if (!next) return;
		if (this.peakWarned === this.peakIdx && this.time >= next.at - PEAK_WARN) {
			this.peakWarned++;
			this.fx.push(['peakw', this.peakIdx]);
		}
		if (this.time < next.at) return;
		this.peakIdx++;
		this.peak = next;
		this.fx.push(['peak', this.peakIdx - 1]);
		this.runLog?.peakStart(this, next);
		if (next.ring && alive.length) this.peakRing(next.ring, alive);
	}

	// Invasions skip a peak's warning and active time so the two never stack.
	nearPeak() {
		return this.peaks.some((p) => this.time >= p.at - PEAK_WARN - 1 && this.time < p.at + p.dur);
	}

	// One ring per cluster of alive players: `count` enemies (scaled like spawn) on a circle around the cluster.
	peakRing(R, alive) {
		const wave = this.currentWave();
		const hpMul = enemyHpScale(this.nt, this.heroes.size);
		const left = new Set(alive);
		let spawned = 0;
		let ordinary = this.ordinaryEnemyCount();
		for (const h of alive) {
			if (!left.has(h)) continue;
			const group = [...left].filter((o) => dist2(o.x, o.y, h.x, h.y) < R.cluster * R.cluster);
			for (const o of group) left.delete(o);
			const cx = group.reduce((s, o) => s + o.x, 0) / group.length, cy = group.reduce((s, o) => s + o.y, 0) / group.length;
			const r = R.r + Math.max(...group.map((o) => Math.hypot(o.x - cx, o.y - cy)));
			const count = Math.round(R.count * spawnRateScale(group.length));
			this.fx.push(['pring', Math.round(cx), Math.round(cy), Math.round(r)]);
			for (let i = 0; i < count && ordinary < MAX_ENEMIES + 120; i++) {
				const e = this.spawnEnemy(R.type ?? this.waveType(wave), alive, hpMul);
				tagSwarmEnemy(this, e);
				const a = (i / count) * Math.PI * 2;
				e.x = cx + Math.cos(a) * r;
				e.y = cy + Math.sin(a) * r;
				spawned++;
				ordinary++;
			}
		}
		this.runLog?.peakNote(this, 'spawned', spawned);
	}

	// --- v21 finale «Последний рубеж» (FINALE): prelude → the Lord absorbs the horde → rage → «Светает».
	// this.fin = {cx, cy, r, r1, lord, fightAt, phase, phaseAt, rage, last, revived, killed}.
	updateFinale(dt, alive) {
		const P = this.finPlan;
		if (!P) return;
		if (!this.finWarned && this.time >= P.warn) {
			this.finWarned = true;
			if (this.time < P.pre) this.fx.push(['finw']);
		}
		if (!this.fin) {
			if (this.time < P.pre) return;
			this.startFinale(alive);
		}
		const f = this.fin;
		if (f.r > f.r1) f.r = Math.max(f.r1, f.r - FINALE.ring.shrink * dt);
		const lord = f.lord;
		if (!lord || lord.dead) return;
		if (!f.last && this.peak?.id === 'dawn') {
			f.last = true;
			this.fx.push(['fin', 4]);
		}
		// #42/#208: a phase threshold reached after the phase's combos (hurtEnemy stops the hp there), the phase's time or
		// «Светает» — the next phase starts between combos: while he walks, in his window before «Отмашка» is warned, or stunned.
		if (this.isLiving && this.time >= lord.immuneT && f.phase < 3) {
			const phase = f.last || lord.hp <= lord.maxHp * FINALE.phases[1] ? 3 :
				lord.hp <= lord.maxHp * FINALE.phases[0] ? 2 : 1;
			if (phase > f.phase) this.lordPhase(lord,phase);
		}
		if (f.phase < 3 && this.time >= lord.immuneT && this.lordBetween(lord)
			&& (f.last || (lord.hp <= lord.maxHp * FINALE.phases[f.phase - 1] + 1e-6 && f.shown >= FINALE.minCombo[f.phase - 1])
				|| this.time >= f.fightAt + this.finPhaseAt(f.phase))) {
			this.lordPhase(lord, f.last ? 3 : f.phase + 1);
		}
		if (lord.finLord) this.updateWaltz(dt);
		// The ray of dawn (groups, once): pairs get it at the rage (the third phase), as in v21; from FINALE.groupFrom players
		// at the rage or at the middle of the fight, whichever is first, as soon as somebody online lies down (v23, #9FKPYY).
		const big = this.heroes.size >= FINALE.groupFrom;
		const due = f.phase >= 3 || (big && this.time >= f.fightAt + this.finPlan.fight * FINALE.rayAt);
		if (!f.ray && FINALE.rageRevive && this.heroes.size >= 2 && this.time >= f.fightAt + FINALE.lordSpawnWarn && due
			&& (!big || [...this.heroes.values()].some((h) => h.st === 1 && !h.offline))) {
			f.ray = true;
			f.revived = this.dawnRevive();
			this.fx.push(['ray', f.revived]);
			this.runLog?.finRay(this, f.revived);
		}
	}

	// #208: the second / third phase also comes by time: FINALE.phaseAt[mode] s of the fight (Infinity past the last).
	finPhaseAt(phase) {
		const at = FINALE.phaseAt[this.mode] ?? FINALE.phaseAt.night;
		return at[phase - 1] ?? Infinity;
	}

	// Horde 2.0: quicker pursuit between combos. Keep every windup and the full heart window.
	lordSpeed(phase) {
		return FINALE.waltz.speed[phase - 1] * (this.isLiving ? 1.12 : 1);
	}

	lordGap() {
		return FINALE.waltz.gap[this.fin.phase - 1] * (this.isLiving ? 0.88 : 1);
	}

	// Between combos: walking, in the heart window before «Отмашка» is warned, or stunned at the wall.
	lordBetween(e) {
		if (e.bs === 0 || e.bs === 'stun') return true;
		return e.bs === 'open' && (e.openKind !== 'heart' || this.time < e.openT - FINALE.atk.slap.warn);
	}

	// #42: the Lord roars into the next phase: stands immune for phaseHold s; the third phase is the rage.
	lordPhase(lord, to) {
		const f = this.fin;
		this.cancelGuards('phase');
		f.pose = null;
		const interrupted = this.isLiving && (f.wave || f.hits.length || lord.combo);
		if (interrupted) {
			f.wave = null;
			f.hits.length = 0;
			f.tele = f.tele.filter(t => !t.livingStrike);
		}
		f.phase = to;
		f.shown = 0;
		lord.ep = (lord.ep ?? 0) + 1; // delayed parts of the old phase (a slap, a stun's end) are void
		lord.bonusT = 0;
		lord.combo = null;
		lord.speed = this.lordSpeed(to);
		f.phaseAt.push(Math.round((this.time - f.fightAt) * 10) / 10);
		lord.immuneT = this.time + FINALE.phaseHold;
		lord.bs = 0;
		lord.openT = 0;
		lord.windT = FINALE.phaseHold;
		lord.atkAt = lord.immuneT + 0.4;
		lord.atkI = 0;
		// The rage closes the ring on a group (fx field 5 = 1: the client says so).
		const close = to === 3 && this.heroes.size >= 2;
		if (close) f.r1 = Math.round(f.r1 * this.finPress('rageRing', FINALE.rageRing));
		this.fx.push(['finph', to, round3(FINALE.phaseHold), Math.round(lord.x), Math.round(lord.y), close ? 1 : 0, ...(interrupted ? [1] : [])]);
		if (to === 3) {
			f.rage = true;
			f.rageT = this.time;
			this.fx.push(['fin', 3]);
			this.runLog?.finRage(this);
		}
		this.runLog?.finPhase(this, to);
	}

	// The ring: centred on the alive hero closest to the middle of the group, starts wide enough for everyone.
	startFinale(alive) {
		this.closeOutposts();
		const all = [...this.heroes.values()];
		const pool = alive.length ? alive : all;
		const mx = pool.reduce((s, h) => s + h.x, 0) / (pool.length || 1), my = pool.reduce((s, h) => s + h.y, 0) / (pool.length || 1);
		let c = pool[0] ?? { x: 0, y: 0 };
		for (const h of pool) if (dist2(h.x, h.y, mx, my) < dist2(c.x, c.y, mx, my)) c = h;
		const r1 = finaleRingR(this.heroes.size);
		const far = Math.max(0, ...all.map((h) => Math.hypot(h.x - c.x, h.y - c.y)));
		this.fin = { rescueUsed: false, hold: null, heart: null, cx: Math.round(c.x), cy: Math.round(c.y), r: Math.max(r1, far) + FINALE.ring.pad, r1, lord: null, fightAt: 0, phase: 1, shown: 0, phaseAt: [], rage: false, rageT: 0, ray: false, last: false, revived: 0, killed: null,
			hits: [], pools: [], tele: [], combos: 0, midnight: 0, lastWaltz: 0, floorTold: false };
		if (this.forgeLevels) this.fin.groundCallPending = true;
		this.fx.push(['fin', 1]);
		this.runLog?.finStart(this);
	}

	finPhase() {
		const f = this.fin;
		return !f ? 0 : f.last ? 4 : f.rage ? 3 : f.lord ? 2 : 1;
	}

	// The wall holds heroes (the downed and the dropped are dragged inside too) and the Lord; the horde walks through it.
	finaleWall() {
		const f = this.fin;
		for (const h of this.heroes.values()) [h.x, h.y] = clampToRing(h.x, h.y, f.cx, f.cy, f.r - PLAYER_RADIUS);
		const e = f.lord;
		if (e && !e.dead) [e.x, e.y] = clampToRing(e.x, e.y, f.cx, f.cy, f.r - e.r);
	}

	// The Lord absorbs the whole horde (no xp, gems, chests or kills) and comes out in the middle of the ring.
	finaleLord(alive, slot) {
		discardAbsentHands(this);
		if (!this.fin) this.startFinale(alive);
		const f = this.fin;
		let n = 0;
		for (const e of this.enemies) if (!e.dead) {
			e.dead = true;
			n++;
		}
		for (const b of this.bosses) this.runLog?.bossAbsorbed(this, b);
		this.bosses.length = 0;
		this.hostile.length = 0;
		this.blasts = this.blasts.filter((b) => b.kind === 0);
		this.fx.push(['absorb', n, f.cx, f.cy]);
		const players = this.heroes.size;
		this.finDmg = finaleDmgMul(players, this.mode, this.smithy, this.forgeLevels);
		let x = f.cx, y = f.cy;
		if (alive.some((h) => dist2(h.x, h.y, x, y) < 150 * 150)) {
			// Somebody stands in the middle: the spot inside half the arena that is farthest from the alive heroes.
			let best = -1;
			for (let i = 0; i < 16; i++) {
				const a = (i / 16) * Math.PI * 2;
				const px = f.cx + Math.cos(a) * f.r1 * 0.5, py = f.cy + Math.sin(a) * f.r1 * 0.5;
				const d = Math.min(...alive.map((h) => dist2(h.x, h.y, px, py)));
				if (d > best) [best, x, y] = [d, px, py];
			}
		}
		const b = this.spawnEnemy(FINAL_BOSS.type, alive, bossHpScale(this.nt, players, slot) * finaleHpMul(this.mode, players));
		b.x = x;
		b.y = y;
		b.group = b.id;
		b.finLord = true;
		b.by = new Map();
		b.soloHp = lordSoloHp(this, slot); // #138: per-run cap of «Рога Владыки»
		b.immuneT = this.time + FINALE.lordSpawnWarn;
		this.bosses.push(b);
		b.bs = 0;
		b.openT = 0;
		b.bonusT = 0;
		b.atkI = 0;
		b.ep = 0;
		b.speed = this.lordSpeed(1);
		b.atkAt = b.immuneT + 0.8;
		f.lord = b;
		f.fightAt = this.time;
		this.fx.push(['warn', Math.round(x), Math.round(y), FINALE.lordSpawnR, round3(FINALE.lordSpawnWarn)]);
		this.fx.push(['boss', b.def.name]);
		this.runLog?.bossSpawn(this, b);
		this.runLog?.finFight(this, b, n);
		return b;
	}

	// The ray of dawn (groups only, once): every downed hero who is online gets up. Nobody is credited with a revive.
	dawnRevive() {
		let n = 0;
		for (const h of this.heroes.values()) {
			if (h.st !== 1 || h.offline) continue;
			h.st = 0;
			if (this.isLiving && h.offer) this.sendOffer(h);
			else this.refreshDuoDps(h);
			h.downCause = null;
			h.rev = 0;
			h.hp = h.maxHp * REVIVE_HP_FRACTION;
			h.iframes = REVIVE_IFRAMES;
			h.lastPosT = this.time;
			this.fx.push(['up', h.pid]);
			this.runLog?.up(this, h);
			n++;
		}
		return n;
	}

	// Dawn: at the end of the run every enemy and enemy shot burns away (no kills or xp).
	burnAll() {
		let n = 0;
		for (const e of this.enemies) if (!e.dead) {
			e.dead = true;
			n++;
		}
		this.hostile.length = 0;
		this.fx.push(['dawn', n]);
		this.runLog?.peakNote(this, 'burned', n);
	}

	// A ring of the current wave's enemies around every alive player, closing in (may exceed the cap a little).
	invasion(alive) {
		const wave = this.currentWave();
		const count = invasionCount(this.nt, this.heroes.size);
		if (count <= 0) return;
		const hpMul = enemyHpScale(this.nt, this.heroes.size);
		const cap = MAX_ENEMIES + 60;
		let ordinary = this.ordinaryEnemyCount();
		for (const h of alive) {
			this.fx.push(['inv', h.pid, INVASION.radius]);
			for (let i = 0; i < count && ordinary < cap; i++) {
				const e = this.spawnEnemy(this.waveType(wave), alive, hpMul);
				const a = (i / count) * Math.PI * 2;
				e.x = h.x + Math.cos(a) * INVASION.radius;
				e.y = h.y + Math.sin(a) * INVASION.radius;
				ordinary++;
			}
		}
	}

	rebuildGrid() {
		this.grid.clear();
		for (const e of this.enemies) if (!e.dead) this.grid.insert(e);
	}

	moveEnemies(dt, alive) {
		const lures = this.forgeLevels && readyLures(this, alive);
		// Capture the whole cohort before any AI side effects; read endpoints after finally/confineGuard.
		if (alive.some(hasActualDash)) {
			for (const e of this.enemies) if (!e.dead) e.dashMotion = { x: e.x, y: e.y, tick: this.tickNo, warped: false };
		}
		// A direct AI step also starts a new contribution interval for native callers.
		this.controlCredited.clear();
		this.rebuildGrid();
		const barriers = this.mapFinds?.lines.length ? this.mapFinds.barrierCandidates(this) : null;
		const near = this.q1;
		const taunters = alive.filter((p) => p.trait.taunt > 0);
		const now = this.time;
		const speedMul = this.peak?.speedMul ?? 1;
		const mire = this.runMap === 'mire' ? this.runMap : null;
		const fog = this.events.active?.id === 'fog';
		for (const e of this.enemies) {
			if (e.dead) continue;
			let controlMotion = null, controlPlainEnd = null, controlRandomOverlap = false;
			try {
				if (e.burnT > now) this.burnTick(e, dt);
				if (e.heat > 0 && !e.dead) this.heatTick(e, dt);
				if (e.dead) continue;
				if (e.sandUntil > now || e.hornCarrier) continue;
				let led = null; // #687 a weapon move leads this body
				if (e.hold) {
					led = drive(this, e, dt);
					if (led === true) continue;
				}
				if (e.chain) { // «Ночной ловчий» (#231): the hooked enemy is dragged along the chain, no AI meanwhile
					const c = e.chain, k = Math.min(1, (now - c.t0) / Math.max(0.01, c.t1 - c.t0));
					e.x = c.x0 + (c.x1 - c.x0) * k;
					e.y = c.y0 + (c.y1 - c.y0) * k;
					if (k >= 1) e.chain = null;
					continue;
				}
				if (((e.outpost || e.caravan) && e.guardReadyAt > now) || e.hordeReadyAt > now) continue;
				resolveControl(e, 'slow', now);
				resolveControl(e, 'drag', now);
				if (!alive.length) {
					// Уже показанные атаки завершаются по старому направлению.
					if (e.slotHunt) e.windT = 0; // После посадки мини-босс начинает новый замах по наземной цели.
					else if (e.bk && e.bs) this.bossTick(e, null, Infinity, 0, 0, 0, dt);
					else if (e.ai === 'shield' && e.bs) this.dashTick(e, null, Infinity, dt, false);
					else if (e.ai === 'sniper' && e.windT > 0) this.sniperTick(e, null, Infinity, dt);
					else if (e.ai === 'ranged' && e.windT > 0) this.rangedTick(e, e.spitAim, Infinity, dt);
					else if (e.ai === 'exploder' && e.fuseT > 0 && (e.fuseT -= dt) <= 0) this.killEnemy(e, e.fuseBy, SRC_BLAST);
					continue;
				}
				let best = null, bd = Infinity, crown = null, crownDistance = Infinity;
				let swarmOwner, ownerDistance = Infinity;
				for (const p of alive) {
					if (ignoresBat(p,e)) {
						const d = dist2(e.x, e.y, p.x, p.y);
						if (d < ownerDistance) { swarmOwner = p; ownerDistance = d; }
						continue;
					}
					if (e.outpost && dist2(p.x, p.y, e.outpost.x, e.outpost.y) > OUTPOST.pursuit ** 2) continue;
					if (e.caravan && dist2(p.x, p.y, e.caravan.x, e.caravan.y) > CARAVAN.pursuit ** 2) continue;
					const d = dist2(e.x, e.y, p.x, p.y);
					if (d < crownDistance && p.bossItems && attractsCrowd(p,e)) { crown=p; crownDistance=d; }
					if (d < bd) {
						bd = d;
						best = p;
					}
				}
				const circling = !best && swarmOwner && !e.outpost && !e.caravan;
				if (circling) {
					const angle = e.phase + now * .45;
					best = { x: swarmOwner.x + 82 * Math.cos(angle), y: swarmOwner.y + 82 * Math.sin(angle) };
					bd = dist2(e.x, e.y, best.x, best.y);
				}
				if (!this.isHorde && !e.outpost && !e.caravan && bd > FAR_DIST2 && e.ai !== 'flee') {
					[e.x, e.y] = this.randomRingPos(alive);
					if (e.dashMotion) e.dashMotion.warped = true;
					e.windT = 0;
					e.bs = 0;
					continue;
				}
				if (!best && (e.outpost || e.caravan)) {
					const anchor = e.outpost ?? e.caravan;
					const dx = anchor.x - e.x, dy = anchor.y - e.y, d = Math.hypot(dx, dy) || 1;
					const locked = e.frozenT > now || e.rootT > now || e.stunT > now;
					const step = locked ? 0 : Math.min(d, e.speed * dt);
					if (locked) {
						const actualEnd = projectControlPoint(e, e.x, e.y, this.isHorde), plainStep = Math.min(d, e.speed * dt);
						const plainEnd = projectControlPoint(e, e.x + dx / d * plainStep, e.y + dy / d * plainStep, this.isHorde);
						if (controlPointDiffers(actualEnd[0], actualEnd[1], plainEnd)) controlTick(e, now, dt, 'lock', this.controlCredited);
					}
					e.x += dx / d * step;
					e.y += dy / d * step;
					e.bs = 0;
					e.windT = 0;
					continue;
				}
				if (crown) { best=crown; bd=crownDistance; }
				else if (taunters.length) [best, bd] = this.tauntTarget(e, taunters, best, bd);
				if (e.elite) this.eliteTick(e, best, dt);
				const aim = e.smokeUntil > now ? e.smokeAim : best;
				if (aim !== best) bd = dist2(e.x, e.y, aim.x, aim.y);
				const d = Math.sqrt(bd) || 1;
				// В последней длине рывка передний ряд идёт обычным шагом. На двух длинах погоня достигает полной скорости.
				const pace = e.closePace && d < 2 * DASH.distance
					? e.closePace + (1 - e.closePace) * Math.max(0, d / DASH.distance - 1) : 1;
				if (e.frozenT > now || e.rootT > now || e.stunT > now) {
					if (lockDelivered(e, best, alive, now, dt, pace * speedMul * (this.horde?.combat.unitSpeedMul(e) ?? 1) * (fog && this.events.inFog(e) ? FOG_DEF.speedMul : 1), this.grid, e.r + MAX_ENEMY_R, SEPARATION_NEIGHBORS, this.isHorde)) controlTick(e, now, dt, 'lock', this.controlCredited);
					// A locked sniper's windup runs on with its fading lanes: once they are gone, it aims anew after the lock,
					// but not within a snapshot of their end, so the old lanes are off every screen before the new ones.
					if (e.ai === 'sniper' && e.windT > 0 && (e.windT -= dt) <= 0) {
						e.windT = e.shotT = 0;
						e.aimAfter = now + 1 / SNAPSHOT_HZ;
					}
					continue;
				}
				let dx = aim.x - e.x, dy = aim.y - e.y;
				dx /= d;
				dy /= d;
				// Stop at contact distance so enemies don't stack on the player.
				const controlScale = (e.slowT > now ? 1 - e.slow : 1) * (e.dragT > now ? 1 - e.drag : 1);
				let speed = (e.slowT > now ? e.speed * (1 - e.slow) : e.speed) * speedMul * pace;
				speed *= this.horde?.combat.unitSpeedMul(e) ?? 1;
				if (e.dragT > now) speed *= 1 - e.drag; // affinity «Вязкость»: a slow that is not cold
				if (fog && this.events.inFog(e)) speed *= FOG_DEF.speedMul;
				if (mire) speed *= mapSpeedAt(mire, e.x, e.y); // «Гиблая топь»: pools slow enemies as much as heroes
				if (lures && lures.has(best) && steerToDouble(this, alive, best, e, lures.get(best), speed, dt)) speed = 0;
				let maxStep = Math.max(0, d - e.r - PLAYER_RADIUS + 2);
				if (e.panicUntil > now) { // #687 a pack without its leader
					dx = -dx;
					dy = -dy;
					speed *= 1.2;
					maxStep = Infinity;
				}
				if (led) {
					dx = led.x;
					dy = led.y;
					speed = led.speed;
					maxStep = Infinity;
				}
				if (e.bk && this.bossTick(e, best, d, dx, dy, speed, dt)) continue;
				if (e.def.body && wandererCast(this, e, best, d, dt, alive)) continue;
				if (led) {
					// No attack and no keeping of a distance while led.
				} else if (e.ai === 'sniper') {
					if (this.sniperTick(e, best, d, dt)) continue;
					const [kmin, kmax] = e.outpost ? OUTPOST.sniperKeep : e.def.keep;
					if (d < kmin) {
						dx = -dx;
						dy = -dy;
						maxStep = Infinity;
					} else if (d <= kmax) {
						const s = Math.sin(e.phase + now * 0.4) >= 0 ? 1 : -1;
						[dx, dy] = [-dy * s, dx * s];
						speed *= 0.4;
					}
				} else if (e.ai === 'shield') {
					if (this.dashTick(e, best, d, dt, true)) {
						if (e.bs === 'aim' || e.bs === 'dash') e.fa = Math.atan2(e.bvy, e.bvx);
						continue;
					}
					this.turnShield(e, dx, dy, dt);
				} else if (e.ai === 'flee') {
					// Loops around the nearest player: mostly sideways (the side flips every `turn` s), away when close,
					// back when far, so a hero cutting the circle catches up.
					const F = e.def;
					const side = Math.floor((now - e.born) / F.turn + e.phase) % 2 ? 1 : -1;
					const showing = now - e.born < F.show;
					const out = showing ? 0 : d < F.near ? 1.2 : d > F.far ? -0.8 : 0.2;
					if (showing) speed *= F.showSpeed;
					[dx, dy] = [-dy * side - dx * out, dx * side - dy * out];
					const l = Math.hypot(dx, dy) || 1;
					dx /= l;
					dy /= l;
					maxStep = Infinity;
				} else if (e.ai === 'ranged') {
					if (this.rangedTick(e, best, d, dt)) continue;
					const [kmin, kmax] = e.def.keep;
					if (d < kmin) {
						dx = -dx;
						dy = -dy;
						maxStep = Infinity;
					} else if (d <= kmax) {
						// Strafe around the target inside the keep ring.
						const s = Math.sin(e.phase) >= 0 ? 1 : -1;
						[dx, dy] = [-dy * s, dx * s];
						speed *= 0.5;
					}
				} else if (e.ai === 'exploder' && e.fuseT > 0) {
					e.fuseT -= dt;
					if (e.fuseT <= 0) this.killEnemy(e, e.fuseBy, SRC_BLAST);
					continue;
				}
				if (circling && !led) speed *= .4;
				if (e.zig && !led && !circling) {
					const s = Math.sin(now * 5 + e.phase) * 0.9;
					const zx = dx - dy * s, zy = dy + dx * s;
					const l = Math.hypot(zx, zy) || 1;
					dx = zx / l;
					dy = zy / l;
				}
				const step = Math.min(speed * dt, maxStep);
				if (controlScale < 1) {
					const plainStep = Math.min(speed / controlScale * dt, maxStep);
					if (step < plainStep) controlMotion = [e.x + dx * plainStep, e.y + dy * plainStep];
				}
				e.x += dx * step;
				e.y += dy * step;

				this.grid.query(e.x, e.y, e.r + MAX_ENEMY_R, near);
				if (controlMotion) controlPlainEnd = projectControlSeparation(this.grid, e, controlMotion[0], controlMotion[1], e.r + MAX_ENEMY_R, SEPARATION_NEIGHBORS, this.isHorde);
				let checked = 0;
				for (let i = 0; i < near.length && checked < SEPARATION_NEIGHBORS; i++) {
					const o = near[i];
					if (o === e || o.hold?.ghost) continue;
					const ox = e.x - o.x, oy = e.y - o.y;
					const min = e.r + o.r;
					const dd = ox * ox + oy * oy;
					if (dd >= min * min) continue;
					checked++;
					if (dd < 0.0001) {
						controlRandomOverlap = true;
						e.x += (Math.random() - 0.5) * 2;
						continue;
					}
					const l = Math.sqrt(dd);
					// Heavier enemies (boss) are pushed less; an ice statue (#231) is a wall — the walker resolves the whole overlap.
					const push = o.statueUntil > now ? (min - l) * 2 : (min - l) * 0.5 * (o.r / (e.r + o.r)) * 2;
					e.x += (ox / l) * push * 0.5;
					e.y += (oy / l) * push * 0.5;
				}
			} finally {
				if (e.nail?.end > now) { e.x = e.nail.x; e.y = e.nail.y; }
				// Compare independently projected separation, never the slowed displacement.
				// Random-overlap frames have no identifiable deterministic counterfactual.
				this.confineGuard(e);
				this.horde?.confine(e);
				if (controlPlainEnd && !controlRandomOverlap && controlPointDiffers(e.x, e.y, controlPlainEnd)) controlTick(e, now, dt, 'movement', this.controlCredited);
			}
		}
		if (barriers) this.mapFinds.barriers(this, barriers);
		return barriers;
	}

	// --- bosses: every attack is telegraphed (warn circle, lane or windup glow) for ≥ 0.6 s. Returns true when it moved itself.

	bossTick(e, t, d, dx, dy, speed, dt) {
		const E = e.def;
		const rage = E.rage && e.hp < e.maxHp * E.rage;
		if (e.windT > 0) e.windT = Math.max(0, e.windT - dt);
		switch (e.bk) {
			case 'ram':
				return this.dashTick(e, t, d, dt, true);
			case 'brood': {
				if (e.bs === 'call') {
					e.bt -= dt;
					if (e.bt <= 0) {
						this.summon(e, E.call, e.tx, e.ty);
						e.bs = 0;
						e.bcd = E.callCd * (rage ? 0.8 : 1);
					}
					return true;
				}
				if (this.dashTick(e, t, d, dt, rage)) return true;
				e.bcd -= dt;
				if (e.bcd <= 0 && d < 700) {
					e.bs = 'call';
					e.bt = e.windT = E.windup;
					e.vulnT = this.time + E.windup;
					e.tx = t.x;
					e.ty = t.y;
					this.fx.push(['warn', Math.round(t.x), Math.round(t.y), E.call.ring + 20, round3(E.windup)]);
					return true;
				}
				return false;
			}
			case 'gunner': {
				if (e.bs === 'wind') {
					e.bt -= dt;
					if (e.bt <= 0) {
						e.bs = 0;
						e.bcd = E.cd;
						this.shotRing(e, E.shots, E.shotSpeed, E.shotDmg, E.shotLife, Math.random() * Math.PI);
						if (rage) this.after(0.35, () => !e.dead && this.shotRing(e, E.shots, E.shotSpeed, E.shotDmg, E.shotLife, Math.random() * Math.PI));
					}
					return true;
				}
				e.bcd -= dt;
				if (e.bcd <= 0 && d < 600) {
					e.bs = 'wind';
					e.bt = e.windT = E.windup;
					return true;
				}
				const [kmin, kmax] = E.keep;
				if (d < kmin) this.bossStep(e, -dx, -dy, speed, dt, true);
				else if (d <= kmax) {
					const sg = Math.sin(e.phase + this.time * 0.3) >= 0 ? 1 : -1;
					this.bossStep(e, -dy * sg, dx * sg, speed * 0.6, dt, true);
				} else this.bossStep(e, dx, dy, speed, dt, true);
				return true;
			}
			case 'twin':
				if (!e.split && e.hp > 0 && e.hp <= e.maxHp * E.splitAt) {
					this.splitTwin(e);
					return true;
				}
				return false;
			case 'half': {
				if (e.bs === 'blink') {
					e.bt -= dt;
					if (e.bt <= 0) {
						this.fx.push(['blink', Math.round(e.x), Math.round(e.y)]);
						if (e.dashMotion && (e.x !== e.tx || e.y !== e.ty)) e.dashMotion.warped = true;
						e.x = e.tx;
						e.y = e.ty;
						e.bs = 0;
						e.bcd = E.blinkCd;
					}
					return true;
				}
				e.bcd -= dt;
				if (e.bcd <= 0 && d > 120 && d < 900) {
					const step = Math.min(E.blinkDist, d - e.r - PLAYER_RADIUS);
					e.tx = e.x + dx * step;
					e.ty = e.y + dy * step;
					e.bs = 'blink';
					e.bt = e.windT = E.blinkWarn;
					this.fx.push(['warn', Math.round(e.tx), Math.round(e.ty), Math.round(e.r + 24), round3(E.blinkWarn)]);
					return true;
				}
				return false;
			}
			case 'lord':
				if (e.immuneT > this.time) return true; // coming out of the dark or roaring into a phase: stands still
				return e.finLord && this.fin ? this.lordDuelTick(e, t, d, dt) : this.lordTick(e, t, d, dt, rage);
		}
		return false;
	}

	bossStep(e, dx, dy, speed, dt, controlled = false) {
		const ox = e.x, oy = e.y;
		const scale = controlled ? observedControlScale(e, this.time) : 1;
		const plainEnd = scale < 1 ? projectControlPoint(e, ox + dx * speed / scale * dt, oy + dy * speed / scale * dt, this.isHorde) : null;
		e.x += dx * speed * dt;
		e.y += dy * speed * dt;
		this.confineGuard(e);
		const actualEnd = plainEnd ? projectControlPoint(e, e.x, e.y, this.isHorde) : null;
		if (plainEnd && controlPointDiffers(actualEnd[0], actualEnd[1], plainEnd)) controlTick(e, this.time, dt, 'movement', this.controlCredited);
	}

	// Charge: a red lane for dashWarn seconds, a straight dash, then a rest. `allowed` — may start a new charge.
	dashTick(e, t, d, dt, allowed) {
		if (e.nail?.end > this.time) return false;
		const E = e.ai === 'shield' && !this.isLiving && !this.isHorde ? PVE_SHIELD_CHARGE : e.def;
		if (e.bs === 'aim') {
			e.bt -= dt;
			if (e.bt <= 0) {
				e.bs = 'dash';
				e.bt = E.dashTime;
			}
			return true;
		}
		if (e.bs === 'dash') {
			const travel = E === PVE_SHIELD_CHARGE ? Math.min(dt, e.bt) : dt;
			e.bt -= dt;
			this.bossStep(e, e.bvx, e.bvy, E.dashSpeed, travel);
			if (e.bt <= 0) {
				e.bs = 'rest';
				e.bt = E.rest;
			}
			return true;
		}
		if (e.bs === 'rest') {
			e.bt -= dt;
			if (e.bt <= 0) e.bs = 0;
			return true;
		}
		e.dcd -= dt;
		if (!allowed || e.dcd > 0 || d > E.trigger || d < e.r) return false;
		const l = d || 1;
		e.bvx = (t.x - e.x) / l;
		e.bvy = (t.y - e.y) / l;
		e.bs = 'aim';
		e.bt = e.windT = E.dashWarn;
		e.dcd = E.dashCd ?? 0.5;
		const len = E.dashSpeed * E.dashTime;
		this.fx.push(['bline', Math.round(e.x), Math.round(e.y), Math.round(e.x + e.bvx * len), Math.round(e.y + e.bvy * len), Math.round(e.r * 2), round3(E.dashWarn)]);
		return true;
	}

	// #208: a telegraph of the waltz goes out as fx and is remembered with its life, so a hero who reconnects in the
	// middle of a windup gets the shapes he still has to answer (resync → `tele`), with the time they have left.
	finFx(ev, kind = null) {
		const f = this.fin, i = FIN_TELE_LIFE[ev[0]];
		const livingStrike = this.isLiving && !!kind && !!f?.lord;
		// Append the cast origin and absolute clock to the actual shape. On
		// reconnect only the legacy countdown changes, never the trajectory.
		if (livingStrike) {
			const cast = { kind, x: f.lord.x, y: f.lord.y, born: round3(this.time), duration: ev[i] };
			if (kind === 'trap' && f.lord.combo?.[f.lord.beat]?.includes('fan')) cast.paired = true;
			const life = poseLife(cast, ev);
			if (life && (!f.pose || cast.born + life > f.pose.born + f.pose.life)) {
				f.pose = { ...cast, life, ev: ev.slice() };
			}
			ev.push(cast);
		}
		this.fx.push(ev);
		if (!f || i === undefined) return;
		const now = this.time;
		f.tele = f.tele.filter((t) => t.at + t.life > now);
		f.tele.push({ ev, i, at: now, life: +ev[i], livingStrike });
	}

	// A reconnect during a charge, a gap or the spiral needs only the
	// current body motion. Never resend its expired collision shape as FX.
	resumeLordPose() {
		const p = this.fin?.pose;
		if (!p || this.fin.lord?.dead) return;
		const t = round3(this.time - p.born);
		if (t >= p.duration && t < p.life) return { ...p, t };
	}

	// The telegraphs still under way, their life cut to what is left (a finished one is not sent again).
	finTeleNow() {
		const f = this.fin, now = this.time;
		if (!f?.tele) return [];
		return f.tele.filter((t) => t.at + t.life > now + 1e-6).map((t) => {
			const ev = t.ev.slice();
			ev[t.i] = round3(t.life - (now - t.at));
			return ev;
		});
	}

	// #208 «Полночный вальс». States of the Lord: 0 walks at the target until atkAt; 'wind' — standing while the beats of
	// a combo are warned and land; 'aim' / 'dash' — «Три шага»; 'open' — the heart window after a combo (its last
	// slap.warn s are the windup of «Отмашка»); 'stun' — crashed into the wall. Pending hits live in fin.hits and land in
	// updateWaltz (every tick, the Lord's own state aside), so a beat lands on time whatever he is doing.
	lordDuelTick(e, t, d, dt) {
		const f = this.fin, now = this.time;
		if ((e.bs === 'aim' || e.bs === 'dash') && e.combo) return this.stepsTick(e, dt);
		if (e.bs === 'aim' || e.bs === 'dash' || e.bs === 'rest') {
			// A plain boss charge (dashTick) started outside a combo: run it out, then he walks.
			this.dashTick(e, t, d, dt, false);
			if (e.bs === 'rest') e.bs = 0;
			return true;
		}
		if (e.bs === 'wind' || e.bs === 'stun') return true;
		if (e.bs === 'open') {
			if (now < e.openT) return true;
			e.bs = 0;
			e.atkAt = now + this.lordGap() * this.finPress('gap', 1) * (f.last ? FINALE.lastCd : 1);
			return false;
		}
		if (now < e.atkAt || d > 900) {
			// While somebody is caught, he walks at him (the pressure is visible).
			const c = [...this.heroes.values()].find((h) => h.trap);
			if (!c) return false;
			const cx = c.x - e.x, cy = c.y - e.y, cd = Math.hypot(cx, cy);
			if (cd > e.r + PLAYER_RADIUS + 30) this.bossStep(e, cx / cd, cy / cd, e.speed, dt);
			return true;
		}
		const list = FINALE.waltz.combos[f.phase - 1];
		let next = f.phase === 3 && !f.midnight ? [['midnight']] : list[e.atkI % list.length];
		// «Вальс на всех»: a group's every other combo opens with a chain or a spread mark (from the second phase).
		const grp = FINALE.waltz.group[f.phase - 1];
		if (grp?.length && this.waltzAlive().length >= 2 && e.atkI % 2 === (f.phase === 3 ? 0 : 1) && next[0][0] !== 'midnight') next = [...grp, ...next];
		if (f.phase === 2 && e.atkI === 0 && !this.daily && !this.isHorde && this.heroes.size >= 2
			&& this.heroes.size <= 8 && MODES[this.mode]?.seconds === this.runLength) {
			f.guards = prepareGuards(this, e, this.waltzAlive());
			if (f.guards) next = [['guards'], next[1]];
		}
		if (this.isLiving) next = livingCombo(f, next);
		if (this.lastWaltzDue(e, next)) return this.startCombo(e, FINALE.waltz.last.beats, true);
		if (f.phase === 3 && !f.midnight) return this.startCombo(e, next); // the rage opens with Midnight
		e.atkI++;
		return this.startCombo(e, next);
	}

	// A combo: its beats one after another (each launched `step` s after the previous one lands), then the heart opens.
	startCombo(e, beats, last = false) {
		e.combo = beats;
		e.beat = 0;
		e.comboLast = last;
		this.fin.combos++;
		if (last) {
			this.fin.lastWaltz = 1;
			this.fin.lastWaltzAt = this.time;
			this.runLog?.finLastWaltz(this);
		}
		this.runLog?.finCombo(beats);
		const out = this.launchBeat(e);
		// #264: name it after its Midnight (sent by the first beat), so the client's banner of Midnight comes first.
		if (last) this.fx.push(['lastw']);
		return out;
	}

	launchBeat(e) {
		const kinds = e.combo[e.beat];
		e.bs = 'wind';
		let end = this.time;
		for (const kind of kinds) end = Math.max(end, this.launchStrike(e, kind));
		e.beatEnd = end;
		if (end < Infinity) e.windT = Math.max(0, end - this.time); // «Три шага» keep their own lane windup
		return true;
	}

	// Called when a beat is over (all its strikes landed): the next beat, or the window.
	beatDone(e) {
		if (e.dead || !this.fin) return;
		if (e.bs === 'stun') return; // a crash ends the combo with its own window
		if (++e.beat < e.combo.length) {
			e.bs = 'wind';
			e.windT = FINALE.waltz.step;
			const ep = e.ep;
			this.after(FINALE.waltz.step, () => this.lordLive(e, ep) && e.bs === 'wind' && this.launchBeat(e));
			return;
		}
		this.lordOpen(e, e.comboLast ? 'last' : 'heart');
	}

	// Every strike: the fx telegraph now, the hit at now + warn. Returns when the strike is over.
	launchStrike(e, kind) {
		const A = FINALE.atk[kind], now = this.time, f = this.fin, alive = this.waltzAlive(), ep = e.ep;
		this.runLog?.finAttack(kind);
		if (this.isLiving && !A) return livingStrike(this, e, kind, alive);
		const at = now + A.warn, x = e.x, y = e.y;
		this.fx.push(['lcue', kind, Math.round(x), Math.round(y)]); // its own sound at the windup (the client's audio)
		if (this.isLiving && TIDES[kind]) {
			if (kind === 'flood') f.guards = null;
			return launchTide(this, e, kind, alive);
		}
		switch (kind) {
			case 'guards': {
				const g = f.guards;
				this.waltzHit(at, kind, 'boss:guards', A.pct, alive.filter(g.test), g.test, () => {
					this.fx.push(['lcue', 'shut', Math.round(x), Math.round(y)]);
					this.waltzBeat(e, kind);
				}, { guards: g.log });
				return at;
			}
			case 'ebb': {
				this.finFx(['warn', Math.round(x), Math.round(y), A.r, round3(A.warn)]);
				const dbl = this.lordDouble(e, kind, at, alive);
				this.waltzHit(at, kind, 'boss:ebb', A.pct, alive, (h) => dist2(h.x, h.y, x, y) < (A.r + PLAYER_RADIUS) ** 2, dbl ? null : () => this.waltzBeat(e, kind));
				return dbl || at;
			}
			case 'flood': {
				f.guards = null;
				this.finFx(['lring', Math.round(x), Math.round(y), A.r0, A.r1, round3(A.warn)]);
				const inner = Math.max(0, A.r0 - PLAYER_RADIUS);
				this.waltzHit(at, kind, 'boss:flood', A.pct, alive, (h) => {
					const q = dist2(h.x, h.y, x, y);
					return q > inner * inner && q < (A.r1 + PLAYER_RADIUS) ** 2;
				}, () => this.waltzBeat(e, kind));
				return at;
			}
			case 'bow': {
				const near = alive.reduce((b, h) => (!b || dist2(h.x, h.y, x, y) < dist2(b.x, b.y, x, y) ? h : b), null);
				const a = near ? Math.atan2(near.y - y, near.x - x) : 0, half = (A.arc / 2) * Math.PI / 180;
				this.finFx(['lcone', Math.round(x), Math.round(y), round3(a), A.arc, A.r, round3(A.warn)], 'bow');
				const dbl = this.lordDouble(e, kind, at, alive);
				this.waltzHit(at, kind, 'boss:bow', A.pct, alive, (h) => inCone(h, x, y, a, half, A.r), dbl ? null : () => this.waltzBeat(e, kind));
				return dbl || at;
			}
			case 'fan': {
				// Two salvos: the second half a step aside, drawn now too (fainter, its own countdown).
				const a0 = Math.round(Math.random() * Math.PI * 1000) / 1000, a1 = round3(a0 + Math.PI / A.shots), len = Math.round(A.speed * A.life);
				this.finFx(['lspk', Math.round(x), Math.round(y), a0, A.shots, len, round3(A.warn)], 'fan');
				this.finFx(['lspk', Math.round(x), Math.round(y), a1, A.shots, len, round3(A.warn + A.again)], 'fan');
				this.waltzStrike(kind, alive);
				// У двух залпов общий список героев, которые ещё могут уклониться от этого «Веера».
				const fanDodgers = new Set(alive.map(h => h.pid));
				const salvo = (b) => {
					for (let i = 0; i < A.shots; i++)
						this.lordShot(e, x, y, b + (i / A.shots) * Math.PI * 2, A.speed, A.life, A.pct, 'boss:shot', fanDodgers);
				};
				this.after(A.warn, () => this.lordLive(e, ep) && salvo(a0));
				this.after(A.warn + A.again, () => {
					if (!this.lordLive(e, ep)) return;
					salvo(a1);
					this.waltzBeat(e, kind);
				});
				return at + A.again;
			}
			case 'whirl': {
				// Arms of needles fired over dur s while the spout turns at spin °/s: run around the circle with the gap.
				const a0 = Math.round(Math.random() * Math.PI * 1000) / 1000, spin = A.spin * Math.PI / 180;
				this.finFx(['lwhirl', Math.round(x), Math.round(y), a0, A.arms, round3(spin), A.dur, A.speed, round3(A.warn)], 'whirl');
				this.waltzStrike(kind, alive);
				for (let i = 0; i < A.per; i++) {
					const tau = (i / Math.max(1, A.per - 1)) * A.dur;
					this.after(A.warn + tau, () => {
						if (!this.lordLive(e, ep)) return;
						for (let k = 0; k < A.arms; k++) this.lordShot(e, x, y, a0 + (k / A.arms) * Math.PI * 2 + spin * tau, A.speed, A.life, A.pct, 'boss:whirl:shot'); // a needle: the rules of a shot (the cloak does not take it)
						if (i === A.per - 1) this.waltzBeat(e, kind);
					});
				}
				return at + A.dur;
			}
			case 'pincer': {
				this.lordPincer(e, A.targets[f.phase - 1], at);
				return at;
			}
			case 'steps':
				e.steps = A.n;
				this.waltzStrike(kind, []);
				this.lordCharge(e);
				return Infinity;
			case 'midnight':
				this.lordMidnight(e, at);
				return at;
			case 'trap':
				return this.lordTrap(e, at);
			case 'chain':
				return this.lordChain(e, at);
			case 'mark':
				return this.lordMark(e, at);
		}
		return now;
	}

	// The beat is over when its last strike lands (strikes of one beat may end at different moments).
	waltzBeat(e, kind) {
		if (e.dead || !this.fin || e.bs !== 'wind') return;
		if (this.time + 1e-6 >= e.beatEnd) this.beatDone(e);
	}

	waltzAlive() {
		return [...this.heroes.values()].filter((h) => h.st === 0 && !h.offline);
	}

	// A pending hit: at `at` every living hero for whom test() holds takes pct of his max hp. Exposed heroes are counted
	// for the log (a dodge is an exposed hero who was not hit).
	// opts: onHit(h) after the damage (a trap catches), pctOf(h) a share per hero (a spread mark).
	waltzHit(at, kind, from, pct, exposed, test, then = null, opts = null) {
		this.waltzStrike(kind, exposed);
		// «Рассветная метка» is for those who stood in its way when it was warned and stepped out of it.
		const inWay = exposed.filter((h) => test(h));
		this.fin.hits.push({ t: at, kind, from, pct, test, then, exposed: inWay, ...opts });
	}

	waltzStrike(kind, exposed) {
		this.runLog?.finExposed(kind, exposed.length);
	}

	waltzDmg(h, pct) {
		return pct * strikeHp(h) * this.finDmg;
	}

	cancelGuards(reason) {
		const f = this.fin;
		if (!f?.guards) return;
		f.guards.log.cancel = reason;
		f.hits = f.hits.filter(p => !p.guards);
		f.guards = null;
	}

	// Lands the due pending hits and bites the heroes standing in the darkness pools; runs every tick of the fight.
	updateWaltz(dt) {
		const f = this.fin, now = this.time;
		if (f.guards) {
			const l = f.lord;
			if (!this.lordLive(l, f.guards.ep) || f.phase !== 2 || l.bs !== 'wind' || !l.combo) this.cancelGuards('interrupted');
			else if (l.beat === 0) trackGuards(this, f.guards);
		}
		if (f.hits.length) {
			const due = [];
			f.hits = f.hits.filter((p) => (p.t <= now + 1e-9 ? (due.push(p), false) : true));
			for (const p of due) {
				// #550: resolve island occupancy at impact, before the first fall can free a place.
				const midnightHits = p.kind === 'midnight'
					? new Set([...this.heroes.values()].filter(h => h.st === 0 && p.test(h)))
					: null;
				for (const h of this.heroes.values()) {
					if (h.st !== 0 || p.spent?.has(h)) continue;
					const hit = midnightHits ? midnightHits.has(h) : p.test(h);
					if (!hit) {
						if (p.exposed?.includes(h) && !h.offline) {
							this.dawnMark(h);
							p.guards?.marks.push(h.pid);
						}
						continue;
					}
					p.guards?.hits.push(h.pid);
					if (h.iframes > 0) {
						p.guards?.blocks.push(h.pid);
						continue;
					}
					const before = h.taken;
					this.hurtPlayer(h, this.waltzDmg(h, p.pctOf ? p.pctOf(h) : p.pct), p.from);
					if (p.guards) {
						if (h.taken === before) p.guards.blocks.push(h.pid);
						else p.guards.hp.push([h.pid, h.taken - before]);
						if (h.st !== 0) p.guards.downs.push(h.pid);
					}
					if (h.st === 0) p.onHit?.(h);
				}
				p.then?.();
			}
		}
		this.updateLordTraps(dt);
		if (f.pools.length) {
			const Z = FINALE.atk.pincer;
			f.pools = f.pools.filter((z) => z.until > now);
			for (const z of f.pools) {
				if (now < z.next) continue;
				z.next += Z.tick;
				for (const h of this.heroes.values()) {
					if (h.st !== 0 || h.iframes > 0 || dist2(h.x, h.y, z.x, z.y) >= (Z.r + PLAYER_RADIUS) ** 2) continue;
					this.hurtPlayer(h, this.waltzDmg(h, Z.restPct), 'boss:dark');
				}
			}
		}
	}

	// «Клещи»: darkness under n heroes (the fallen first, online) and where a running one will be in lead s; a pool stays.
	lordPincer(e, n, at) {
		const Z = FINALE.atk.pincer, all = [...this.heroes.values()];
		const down = all.filter((h) => h.st === 1 && !h.offline), up = all.filter((h) => h.st === 0 && !h.offline);
		const caught = up.filter((h) => h.trap), free = up.filter((h) => !h.trap);
		const spots = [], targets = [];
		for (const pool of [down, caught, free]) for (; n > 0 && pool.length; n--) {
			const h = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
			targets.push(h);
			spots.push([h.x, h.y]);
			const moving = h.st === 0 && this.time - h.movedT < 0.3;
			if (moving) {
				const lead = Math.min(Z.maxLead, Z.lead * h.speed * h.mods.speedMul * mapSpeedAt(this.runMap, h.x, h.y));
				const [lx, ly] = this.fin ? clampToRing(h.x + h.mvx * lead, h.y + h.mvy * lead, this.fin.cx, this.fin.cy, this.fin.r1 - PLAYER_RADIUS) : [h.x, h.y];
				if (dist2(lx, ly, h.x, h.y) > (Z.r * 0.8) ** 2) spots.push([lx, ly]);
			}
		}
		const warn = at - this.time;
		for (const [x, y] of spots) this.finFx(['warn', Math.round(x), Math.round(y), Z.r, round3(warn)], 'pincer');
		this.waltzHit(at, 'pincer', 'boss:pincer', Z.pct, targets.filter((h) => h.st === 0),
			(h) => spots.some(([x, y]) => dist2(h.x, h.y, x, y) < (Z.r + PLAYER_RADIUS) ** 2), () => {
				for (const [x, y] of spots) {
					this.fin.pools.push({ x, y, until: this.time + Z.rest, next: this.time + Z.tick });
					this.finFx(['ldark', Math.round(x), Math.round(y), Z.r, Z.rest]);
				}
				this.waltzBeat(e, 'pincer');
			});
	}

	// «Три шага»: a lane of his diameter at the farthest living hero (where he will be in lead s), cut by the wall.
	lordCharge(e) {
		const S = FINALE.atk.steps, f = this.fin, alive = this.waltzAlive();
		const far = alive.reduce((b, h) => (!b || dist2(h.x, h.y, e.x, e.y) > dist2(b.x, b.y, e.x, e.y) ? h : b), null);
		let tx = far ? far.x : e.x + 1, ty = far ? far.y : e.y;
		if (far && this.time - far.movedT < 0.3) {
			const lead = S.lead * far.speed * far.mods.speedMul * mapSpeedAt(this.runMap, far.x, far.y);
			tx += far.mvx * lead;
			ty += far.mvy * lead;
		}
		const l = Math.hypot(tx - e.x, ty - e.y) || 1;
		e.bvx = l > 1 ? (tx - e.x) / l : 1;
		e.bvy = l > 1 ? (ty - e.y) / l : 0;
		// Distance to the wall along the lane (the Lord's body stays inside the ring).
		const R = f.r1 - e.r, ox = e.x - f.cx, oy = e.y - f.cy;
		const b = ox * e.bvx + oy * e.bvy, c = ox * ox + oy * oy - R * R;
		const wall = Math.max(0, -b + Math.sqrt(Math.max(0, b * b - c)));
		const len = Math.min(S.len, wall);
		e.dashLen = len;
		e.crash = wall <= S.len && len >= S.crashMin;
		e.bs = 'aim';
		e.bt = e.windT = S.warn;
		this.runLog?.finExposed('steps', far ? 1 : 0);
		this.finFx(['bline', Math.round(e.x), Math.round(e.y), Math.round(e.x + e.bvx * len), Math.round(e.y + e.bvy * len), Math.round(e.r * 2), round3(S.warn)], 'steps');
		return true;
	}

	stepsTick(e, dt) {
		const S = FINALE.atk.steps;
		if (e.bs === 'aim') {
			e.bt -= dt;
			if (e.bt <= 0) {
				e.bs = 'dash';
				e.bt = e.dashLen / S.speed;
			}
			return true;
		}
		const step = Math.min(e.bt, dt);
		e.bt -= dt;
		e.x += e.bvx * S.speed * step;
		e.y += e.bvy * S.speed * step;
		if (e.bt > 0) return true;
		if (e.crash) {
			// Into the wall: stunned, the window from anywhere; the rest of the combo is skipped.
			this.runLog?.finCrash();
			this.fx.push(['lcrash', Math.round(e.x), Math.round(e.y), FINALE.open.crash]);
			e.steps = 0;
			e.bs = 'stun';
			this.lordOpen(e, 'crash');
			return true;
		}
		if (--e.steps > 0) return this.lordCharge(e);
		e.bs = 'wind';
		e.beatEnd = this.time;
		this.beatDone(e);
		return true;
	}

	// «Полночь»: the arena goes dark; light islands hold `cap` heroes each; outside them (or in an overcrowded one) — pct.
	lordMidnight(e, at) {
		const M = FINALE.atk.midnight, f = this.fin, alive = this.waltzAlive();
		const n = alive.length <= 1 ? 2 : Math.ceil(alive.length / 2) + 1;
		const isl = this.lightIslands(alive, n);
		const warn = at - this.time;
		this.finFx(['mid', round3(warn), isl.length], 'midnight');
		for (const [x, y] of isl) this.finFx(['light', Math.round(x), Math.round(y), M.r, round3(warn), M.cap], 'midnight');
		f.midnight++;
		this.runLog?.finMidnight();
		const safe = (h) => {
			const i = isl.findIndex(([x, y]) => dist2(h.x, h.y, x, y) <= M.r * M.r);
			if (i < 0) return false;
			const [x, y] = isl[i];
			let n = 0;
			for (const o of this.heroes.values()) if (o.st === 0 && !o.offline && dist2(o.x, o.y, x, y) <= M.r * M.r) n++;
			return n <= M.cap;
		};
		this.waltzHit(at, 'midnight', 'boss:night', M.pct, alive, (h) => !safe(h), () => this.waltzBeat(e, 'midnight'));
	}

	// Islands of light: for every living hero (in a random order) one at near..far px from him, inside the arena and apart
	// from the others; the rest anywhere apart. Deterministic enough for tests: candidates on a fixed grid of the ring.
	lightIslands(alive, n) {
		const M = FINALE.atk.midnight, f = this.fin, R = Math.max(M.r, f.r1 - M.r - 20), out = [];
		const cand = [];
		for (let k = 1; k <= 4; k++) for (let i = 0; i < 12 + k * 6; i++) {
			const a = (i / (12 + k * 6)) * Math.PI * 2 + k * 0.37, rr = (R * k) / 4;
			cand.push([f.cx + Math.cos(a) * rr, f.cy + Math.sin(a) * rr]);
		}
		const apart = (p) => out.every(([x, y]) => dist2(p[0], p[1], x, y) >= (M.r * 2 + 30) ** 2);
		const clear = (p) => alive.every((h) => dist2(p[0], p[1], h.x, h.y) >= M.near * M.near * 0.64);
		const order = alive.slice().sort(() => Math.random() - 0.5);
		for (const h of order) {
			if (out.length >= n) break;
			const mid = (M.near + M.far) / 2;
			let best = null, bd = Infinity;
			for (const p of cand) {
				const q = Math.hypot(p[0] - h.x, p[1] - h.y);
				if (q < M.near || q > M.far || !apart(p) || !clear(p)) continue;
				const s = Math.abs(q - mid) + Math.random() * 30;
				if (s < bd) [bd, best] = [s, p];
			}
			if (!best) for (const p of cand) {
				const q = Math.hypot(p[0] - h.x, p[1] - h.y);
				if (!apart(p) || q < M.near * 0.8) continue;
				const s = Math.abs(q - M.far);
				if (s < bd) [bd, best] = [s, p];
			}
			if (best) out.push(best);
		}
		// Solo: the second island on the other side of the hero.
		for (const p of cand.slice().sort(() => Math.random() - 0.5)) {
			if (out.length >= n) break;
			if (apart(p) && clear(p)) out.push(p);
		}
		return out;
	}

	// The window: 'heart' after a combo (the bonus near him, then «Отмашка»), 'crash' after a charge into the wall,
	// 'last' after the last waltz (both from anywhere). The phase counts a shown combo.
	lordOpen(e, kind) {
		const O = FINALE.open, now = this.time, f = this.fin;
		f.shown++;
		e.windT = 0;
		e.combo = null;
		e.openKind = kind;
		f.hold = null;
		f.heart = kind === 'heart' ? { tick: this.tickNo, phase: f.phase, ep: e.ep } : null;
		if (kind === 'heart') {
			e.bs = 'open';
			e.openT = now + O.t;
			e.bonusT = now + O.bonus;
			e.bonusMul = O.mul;
			e.bonusR = O.r;
			const S = FINALE.atk.slap, ep = e.ep;
			this.after(O.t - S.warn, () => {
				if (!this.lordLive(e, ep) || e.bs !== 'open') return;
				const x = e.x, y = e.y;
				this.finFx(['warn', Math.round(x), Math.round(y), S.r, round3(S.warn)], 'slap');
				this.fx.push(['lcue', 'slap', Math.round(x), Math.round(y)]); // #262: its own heavy windup, not the common click
				this.runLog?.finAttack('slap');
				this.waltzHit(this.time + S.warn, 'slap', 'boss:slap', S.pct, this.waltzAlive(), (h) => dist2(h.x, h.y, x, y) < (S.r + PLAYER_RADIUS) ** 2);
			});
		} else {
			const t = kind === 'crash' ? O.crash : O.last;
			e.bs = kind === 'crash' ? 'stun' : 'open';
			e.openT = now + t;
			e.bonusT = now + t;
			e.bonusMul = kind === 'crash' ? O.crashMul : O.lastMul;
			e.bonusR = 0;
			if (kind === 'last') f.lastWaltz = 2;
			const ep = e.ep;
			if (kind === 'crash') this.after(t, () => {
				if (!this.lordLive(e, ep) || e.bs !== 'stun') return;
				e.bs = 0;
				e.atkAt = this.time + this.lordGap() * this.finPress('gap', 1);
			});
		}
		this.fx.push(['lopen', Math.round(e.x), Math.round(e.y), round3(e.openT - now), kind === 'heart' ? O.r : 0, round3(e.bonusT - now)]);
	}

	// «Последний вальс»: in the rage, after its combos, once he is at the kill floor — or as late as it still fits before
	// the dawn with its window (PR #217: a waltz begun at 71–74 s of 75 ate the last blow): the combo he would start now
	// must end before that moment, or the waltz comes instead.
	lastWaltzDue(e, next = null) {
		const f = this.fin;
		if (f.phase < 3 || f.lastWaltz) return false;
		const end = f.fightAt + this.finPlan.fight, need = this.lastWaltzNeed();
		const busy = next ? this.comboTime(next) : 0;
		if (end - this.time < need) return false; // too late for it: the floor is lifted instead (hurtEnemy)
		const late = this.time + busy >= end - need - FINALE.waltz.last.before;
		return late || (f.shown >= FINALE.minCombo[2] && e.hp <= e.maxHp * FINALE.killFloor + 1e-6);
	}

	// Seconds a beat takes from its windup to its end (the longest strike), a combo with its window and walk.
	beatTime(kinds) {
		const A = FINALE.atk;
		return Math.max(...kinds.map((k) => k === 'fan' ? A.fan.warn + A.fan.again : k === 'whirl' ? A.whirl.warn + A.whirl.dur
			: k === 'steps' ? A.steps.n * (A.steps.warn + A.steps.len / A.steps.speed) : this.isLiving && TIDES[k] ? A[k].warn + TIDES[k].travel
			: A[k]?.warn ?? livingStrikeTime(k)));
	}

	comboTime(beats) {
		const W = FINALE.waltz;
		return beats.reduce((t, b) => t + this.beatTime(b), 0) + W.step * (beats.length - 1) + FINALE.open.t + this.lordGap();
	}

	// The last waltz from its first windup to the end of its window.
	lastWaltzNeed() {
		const L = FINALE.waltz.last;
		return L.beats.reduce((t, b) => t + this.beatTime(b), 0) + FINALE.waltz.step * (L.beats.length - 1) + FINALE.open.last;
	}

	// FINALE.press[mode][key][players − 1], or `def` where the mode has none.
	finPress(key, def) {
		const t = FINALE.press[this.mode]?.[key];
		return t ? t[Math.min(Math.max(1, this.heroes.size), t.length) - 1] : def;
	}

	// The heart bonus for a hit by h (a gold ring of bonusR around him, 0 — from anywhere).
	lordBonus(e, h) {
		if (!(e.bonusT > this.time)) return 1;
		if (e.bonusR > 0 && (!h || dist2(h.x, h.y, e.x, e.y) > e.bonusR * e.bonusR)) return 1;
		return e.bonusMul;
	}

	// --- #208 wave 2 «Вальс на всех» ---

	// «Двойник» (solo, phase 2+): his shadow stands on the far side of the hero (the Lord mirrored through him) and repeats
	// «Отлив» / «Поклон» `delay` s later; drawn now with its own longer warning. Returns when it lands, or 0 (no double).
	lordDouble(e, kind, at, alive) {
		const D = FINALE.waltz.double, A = FINALE.atk[kind], f = this.fin;
		if (alive.length !== 1 || f.phase < 2 || !D.kinds.includes(kind)) return 0;
		const h = alive[0];
		const [mx, my] = clampToRing(2 * h.x - e.x, 2 * h.y - e.y, f.cx, f.cy, f.r1);
		const when = at + D.delay, warn = when - this.time;
		this.runLog?.finAttack('double');
		let test;
		if (kind === 'ebb') {
			this.finFx(['warn', Math.round(mx), Math.round(my), A.r, round3(warn)]);
			test = (o) => dist2(o.x, o.y, mx, my) < (A.r + PLAYER_RADIUS) ** 2;
		} else {
			const a = Math.atan2(h.y - my, h.x - mx), half = (A.arc / 2) * Math.PI / 180;
			this.finFx(['lcone', Math.round(mx), Math.round(my), round3(a), A.arc, A.r, round3(warn)], 'double');
			test = (o) => inCone(o, mx, my, a, half, A.r);
		}
		this.fx.push(['ldouble', Math.round(mx), Math.round(my), round3(warn)]);
		this.waltzHit(when, 'double', kind === 'ebb' ? 'boss:ebb' : 'boss:bow', A.pct, alive, test, () => this.waltzBeat(e, kind));
		return when;
	}

	// «Капкан»: grey teeth under the targets (living, online, not caught yet; never every hero of a group). A hero still in
	// it when it lands is bitten and caught (onHit); the next beat punishes him where he stands.
	lordTrap(e, at) {
		const T = FINALE.atk.trap, f = this.fin, alive = this.waltzAlive().filter((h) => !h.trap);
		const n = Math.min(T.targets[f.phase - 1], alive.length, Math.max(1, this.waltzAlive().length - 1));
		const targets = alive.sort(() => Math.random() - 0.5).slice(0, n), spots = targets.map((h) => [h.x, h.y]);
		const warn = at - this.time;
		for (const [x, y] of spots) this.finFx(['ltrap', Math.round(x), Math.round(y), T.r, round3(warn)], 'trap');
		this.waltzHit(at, 'trap', 'boss:trap', T.pct, targets, (h) => !h.trap && spots.some(([x, y]) => dist2(h.x, h.y, x, y) < (T.r + PLAYER_RADIUS) ** 2),
			() => this.waltzBeat(e, 'trap'), { onHit: (h) => this.trapRoom() > 0 && this.trapHero(h) });
		return at;
	}

	// How many more may be held now (PR #217 review on #259: a group that closed up for «Цепь» was caught whole by one
	// circle): solo — one; a group — at most `max` at once and always one living ally left free to break a chain.
	trapRoom() {
		const alive = this.waltzAlive(), held = alive.filter((h) => h.trap).length;
		const cap = alive.length <= 1 ? 1 : Math.min(FINALE.atk.trap.max, alive.length - 1);
		return cap - held;
	}

	trapHero(h) {
		const T = FINALE.atk.trap, f = this.fin;
		endDash(this, h);
		h.trap = { x: h.x, y: h.y, need: T.need[f.phase - 1], done: 0, side: 0, lastAt: -Infinity, until: this.time + T.rust, free: 0, at: this.time };
		this.fx.push(['ltrapped', h.pid, h.trap.need, Math.round(h.x), Math.round(h.y)]);
		this.runLog?.finTrap('caught');
	}

	// A change of side (A⇄D, a stick swing, a tap on the other half): counts while it alternates, at most `rate` a second.
	onTug(pid, msg) {
		const h = this.heroes.get(pid), t = h?.trap;
		if (!t || h.st !== 0 || this.state !== 'play' || this.frozen) return;
		const d = msg?.d === 1 ? 1 : msg?.d === -1 ? -1 : 0;
		if (!d || d === t.side || this.time - t.lastAt < 1 / FINALE.atk.trap.rate - 1e-9) return;
		t.side = d;
		t.lastAt = this.time;
		if (++t.done >= t.need) this.releaseTrap(h, 'escaped');
	}

	releaseTrap(h, how, by = null) {
		const t = h.trap;
		if (!t) return;
		h.trap = null;
		h.lastPosT = this.time;
		this.fx.push(['ltrapx', h.pid, how, Math.round(h.x), Math.round(h.y), by?.pid ?? 0]);
		this.runLog?.finTrap(how, this.time - t.at, by);
	}

	// The caught stand where they were caught; the trap rusts away; an ally standing next to him (or dashing through) frees him.
	updateLordTraps(dt) {
		const T = FINALE.atk.trap, now = this.time;
		for (const h of this.heroes.values()) {
			const t = h.trap;
			if (!t) continue;
			if (h.st !== 0 || h.offline) { this.releaseTrap(h, 'down'); continue; }
			h.x = t.x;
			h.y = t.y;
			if (now >= t.until) { this.releaseTrap(h, 'rust'); continue; }
			let ally = null;
			for (const o of this.heroes.values()) {
				if (o === h || o.st !== 0 || o.offline || o.trap) continue;
				const d2 = dist2(o.x, o.y, h.x, h.y);
				if (o.dash && d2 < (PLAYER_RADIUS * 2.5) ** 2) { ally = o; t.free = T.freeT; break; }
				if (d2 < T.freeR * T.freeR) ally = o;
			}
			if (ally) t.free += dt;
			if (t.free >= T.freeT - 1e-9) this.releaseTrap(h, 'freed', ally);
		}
	}

	// «Цепь» (2+): a chain between two living heroes; farther than `max` apart when it lands — both are hurt.
	lordChain(e, at) {
		const C = FINALE.atk.chain, alive = this.waltzAlive();
		if (alive.length < 2) return this.time;
		const [a, b] = alive.sort(() => Math.random() - 0.5);
		this.finFx(['lchain', a.pid, b.pid, round3(at - this.time), C.max], 'chain');
		const far = () => dist2(a.x, a.y, b.x, b.y) > C.max * C.max;
		this.waltzHit(at, 'chain', 'boss:chain', C.pct, [a, b], (h) => (h === a || h === b) && far(), () => {
			if (this.isLiving) this.fx.push(['lchainend', a.x, a.y, b.x, b.y]);
			this.waltzBeat(e, 'chain');
		}, { pair: [a, b], max: C.max });
		return at;
	}

	// «Метка» (2+): marks over heroes (never all); when it lands it bursts at the marked one — allies near take pct, he selfPct.
	lordMark(e, at) {
		const M = FINALE.atk.mark, f = this.fin, alive = this.waltzAlive();
		if (alive.length < 2) return this.time;
		const marked = alive.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(M.targets[f.phase - 1], alive.length - 1));
		for (const m of marked) this.finFx(['lmark', m.pid, M.r, round3(at - this.time)], 'mark');
		const near = (h, m) => dist2(h.x, h.y, m.x, m.y) < (M.r + PLAYER_RADIUS) ** 2;
		this.waltzHit(at, 'mark', 'boss:mark', M.pct, alive, (h) => marked.some((m) => h === m || near(h, m)), () => {
			for (const m of marked) this.fx.push(['boom', Math.round(m.x), Math.round(m.y), M.r, 9]);
			this.waltzBeat(e, 'mark');
		}, { pctOf: (h) => (marked.some((m) => m !== h && near(h, m)) ? M.pct : M.selfPct), marked, r: M.r });
		return at;
	}

	// «Рассветная метка»: +per damage to the Lord for `life` s per clean step out, up to `max` stacks. #292: a stack gained
	// is told to the client (fx `ldawn pid stacks`); a refresh at the cap only renews the time the snapshot carries.
	dawnMark(h) {
		const D = FINALE.dawnMark, now = this.time, was = h.dawnT > now ? h.dawnN : 0;
		h.dawnN = Math.min(D.max, was + 1);
		h.dawnT = now + D.life;
		if (h.dawnN > was) this.fx.push(['ldawn', h.pid, h.dawnN]);
		this.runLog?.finDawn();
	}

	// A delayed part of a strike still belongs to this Lord, this fight and this phase (lordPhase bumps the epoch).
	lordLive(e, ep) {
		return !e.dead && this.fin?.lord === e && e.ep === ep;
	}

	// One needle of the Lord from a fixed point (a spiral arm); its damage is pct of the hero it hits.
	lordShot(e, x, y, a, speed, life, pct, from, fanDodgers) {
		if (this.hostile.length >= MAX_LORD_SHOTS) return;
		const s = { id: this.nextId++, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life, dmg: 0, pct, from };
		s.bornAt = this.time;
		if (fanDodgers) s.fanDodgers = fanDodgers;
		this.hostile.push(s);
		const shot = ['eshot', s.id, Math.round(x), Math.round(y), Math.round(s.vx), Math.round(s.vy), round3(life), round3(this.time)];
		this.fx.push(shot);
		if (from === 'boss:shot' || (this.isLiving && from === 'boss:whirl:shot')) {
			s.fanShot = shot; // retain the original rounded trajectory until impact or expiry
			(this.pendingFan ??= []).push(s.id);
		}
	}

	// The Lord cycles: shock ring around itself → ring of bolts → swarm call. Faster below half hp.
	lordTick(e, t, d, dt, rage) {
		const E = e.def;
		if (e.bs === 'ring') {
			e.bt -= dt;
			if (e.bt <= 0) {
				e.bs = 0;
				this.shotRing(e, E.ring.shots, E.ring.speed, E.ring.dmg, E.ring.life, Math.random() * Math.PI);
				if (rage) this.after(0.4, () => !e.dead && this.shotRing(e, E.ring.shots, E.ring.speed, E.ring.dmg, E.ring.life, Math.random() * Math.PI));
			}
			return true;
		}
		e.bcd -= dt;
		if (e.bcd > 0 || d > 700) return false;
		e.bcd = E.cd * (rage ? 0.65 : 1);
		const move = e.bt2 = ((e.bt2 ?? -1) + 1) % 3;
		if (move === 0) {
			this.addBlast(e.x, e.y, E.wave.r, E.wave.dmg * e.dmgMul, 0, null, 9, E.wave.warn, SRC_NONE, 'boss:wave');
			return false;
		}
		if (move === 1) {
			e.bs = 'ring';
			e.bt = e.windT = E.ring.windup;
			return true;
		}
		const tx = t.x, ty = t.y;
		this.fx.push(['warn', Math.round(tx), Math.round(ty), E.call.ring + 20, round3(E.call.warn)]);
		this.after(E.call.warn, () => !e.dead && this.summon(e, E.call, tx, ty),
			this.isHorde ? { x: tx, y: ty, r: E.call.ring + 20 } : null, e);
		return false;
	}

	summon(e, call, x, y) {
		// Появление свиты уже предупреждено в этой точке, даже если цели взлетели.
		const alive = [...this.heroes.values()].filter(h => h.st === 0 || h.flight);
		if (!alive.length) return;
		const count = Math.round(call.count * (1 + 0.25 * (this.heroes.size - 1)));
		const hpMul = enemyHpScale(this.nt, this.heroes.size);
		if (this.isHorde) {
			const c = this.horde.counts();
			for (let i = 0; i < count && c.ambient < HORDE_LIMITS.ambient && c.total + c.reserved < HORDE_LIMITS.total; i++) {
				const a = i / count * Math.PI * 2;
				const m = this.spawnEnemy(call.type, alive, hpMul, [x + Math.cos(a) * call.ring, y + Math.sin(a) * call.ring]);
				m.hordeSource = 'boss-add'; m.hordeReadyAt = this.time + HORDE_LIMITS.preparation;
				c.ambient++; c.total++;
			}
			return;
		}
		const cap = MAX_ENEMIES + 60;
		let ordinary = this.ordinaryEnemyCount();
		for (let i = 0; i < count && ordinary < cap; i++) {
			const m = this.spawnEnemy(call.type, alive, hpMul);
			const a = (i / count) * Math.PI * 2;
			m.x = x + Math.cos(a) * call.ring;
			m.y = y + Math.sin(a) * call.ring;
			ordinary++;
		}
	}

	shotRing(e, n, speed, dmg, life, a0, from = enemyKey(e) + ':shot') {
		for (let i = 0; i < n; i++) {
			const a = a0 + (i / n) * Math.PI * 2;
			const s = { id: this.nextId++, x: e.x, y: e.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life, dmg: dmg * e.dmgMul, from };
			s.bornAt = this.time;
			if (this.isLiving || e.slotHunt) s.shooter = e;
			this.hostile.push(s);
			this.fx.push(['eshot', s.id, Math.round(s.x), Math.round(s.y), Math.round(s.vx), Math.round(s.vy), round3(s.life), round3(this.time)]);
		}
	}

	// The twin leaves the field (no kill, no chest) and two halves take over its group; the chest drops after both.
	splitTwin(e) {
		const E = e.def;
		e.split = true;
		if (e.nail?.end > this.time) e.nail.field.end = this.time;
		e.dead = true;
		const bi = this.bosses.indexOf(e);
		if (bi >= 0) this.bosses.splice(bi, 1);
		this.fx.push(['blink', Math.round(e.x), Math.round(e.y)]);
		for (const side of [-1, 1]) {
			const h = this.spawnEnemy('twinhalf', [], 1, [e.x + side * 50, e.y]);
			h.hp = h.maxHp = e.maxHp * E.halfHp;
			h.dmgMul = e.dmgMul;
			h.dmg = h.def.dmg * e.dmgMul;
			h.group = e.group;
			if (this.forgeLevels) h.itemLimits = itemLimits(e);
			h.focusTarget = e.focusTarget;
			h.powerSized = e.powerSized; // #199: halves rescale like the whole twin
			h.barMax = e.maxHp / 2; // the bar continues from the whole twin's hp
			h.bcd = 1.5 + (side > 0 ? 1.2 : 0);
			this.bosses.push(h);
		}
	}

	// Ranged enemy: wind up, then spit at the target's current position. Returns true while it stands still.
	rangedTick(e, target, d, dt) {
		const E = e.def;
		if (e.windT > 0) {
			e.windT -= dt;
			if (e.windT <= 0) {
				e.windT = 0;
				if (target) this.fireHostile(e, target);
			}
			return true;
		}
		e.shotT -= dt;
		if (e.shotT <= 0 && d < E.keep[1] + 80) {
			e.spitAim = { x: target.x, y: target.y };
			e.windT = E.windup;
			e.shotT = E.shotCd;
			return true;
		}
		return false;
	}

	fireHostile(e, target) {
		const E = e.def;
		const dx = target.x - e.x, dy = target.y - e.y;
		const d = Math.hypot(dx, dy) || 1;
		const s = {
			id: this.nextId++, x: e.x, y: e.y, vx: (dx / d) * E.shotSpeed, vy: (dy / d) * E.shotSpeed,
			commonShot: !e.boss && !e.elite && !e.champion && !e.def.special && !e.def.body && !e.outpost && !e.caravan,
			life: E.shotLife, dmg: E.shotDmg * e.dmgMul * (this.events.inFog(e) ? FOG_DEF.dmgMul : 1), from: (e.elite ? 'elite' : enemyKey(e)) + ':shot',
		};
		boundGuardShot(e, s);
		boundCaravanShot(e, s);
		s.bornAt = this.time;
		if (this.isLiving) s.shooter = e;
		this.hostile.push(s);
		this.fx.push(['eshot', s.id, Math.round(s.x), Math.round(s.y), Math.round(s.vx), Math.round(s.vy), round3(s.life), round3(this.time)]);
	}

	// Sniper: a lane telegraph (as bosses' charges) for `windup` s, then one slow big orb along it. True while standing.
	sniperTick(e, target, d, dt) {
		const E = e.def;
		if (e.windT > 0) {
			e.windT -= dt;
			if (e.windT <= 0) {
				e.windT = 0;
				const a0 = Math.atan2(e.bvy, e.bvx);
				const dmg = E.shotDmg * e.dmgMul * (this.events.inFog(e) ? FOG_DEF.dmgMul : 1);
				for (let i = 0; i < E.fan; i++) {
					const a = a0 + (i - (E.fan - 1) / 2) * E.spread;
					// From where it aimed, even if knocked or pulled since: the volley follows the lanes on screen.
					const s = {
						id: this.nextId++, x: e.aimX ?? e.x, y: e.aimY ?? e.y, vx: Math.cos(a) * E.shotSpeed, vy: Math.sin(a) * E.shotSpeed, r: E.shotR,
						life: E.shotLife, dmg, from: 'sniper:shot',
					};
					boundGuardShot(e, s);
					s.bornAt = this.time;
					if (this.isLiving) s.shooter = e;
					this.hostile.push(s);
					this.fx.push(['eorb', s.id, Math.round(s.x), Math.round(s.y), Math.round(s.vx), Math.round(s.vy), round3(s.life), round3(this.time), s.r]);
				}
				this.runLog?.special(this, e, 'shots');
			}
			return true;
		}
		e.shotT -= dt;
		const keep = e.outpost ? OUTPOST.sniperKeep : E.keep;
		if (e.shotT <= 0 && d < keep[1] + 150 && !(e.aimAfter > this.time)) {
			// Aim where the target will be in `lead` s if it keeps moving (the lane shows it; turning dodges).
			const moving = target.movedT !== undefined && this.time - target.movedT < 0.3;
			// The hero's real speed: run modifiers and the map ground («Гиблая топь» slows heroes in pools, Issue #34).
			const lead = moving ? E.lead * target.speed * (target.mods?.speedMul ?? 1) * mapSpeedAt(this.runMap, target.x, target.y) : 0;
			const tx = target.x + (target.mvx ?? 0) * lead, ty = target.y + (target.mvy ?? 0) * lead;
			const l = Math.hypot(tx - e.x, ty - e.y) || 1;
			e.bvx = (tx - e.x) / l;
			e.bvy = (ty - e.y) / l;
			e.windT = E.windup;
			e.shotT = E.shotCd;
			e.aimX = e.x;
			e.aimY = e.y;
			// Living keeps the local teal glow, attack animation and aim direction only.
			if (this.isLiving) return true;
			// v19: one lane per orb of the fan, so the safe gaps are where the picture shows them.
			const a0 = Math.atan2(e.bvy, e.bvx);
			for (let i = 0; i < E.fan; i++) {
				const a = a0 + (i - (E.fan - 1) / 2) * E.spread;
				const ca = Math.cos(a), sa = Math.sin(a);
				const preview = boundGuardShot(e, { x: e.x, y: e.y, vx: ca * E.shotSpeed, vy: sa * E.shotSpeed, life: E.shotLife });
				const len = E.shotSpeed * preview.life;
				this.fx.push(['bline', Math.round(e.x), Math.round(e.y), Math.round(e.x + ca * len), Math.round(e.y + sa * len), E.shotR * 2 + 8, round3(E.windup)]);
			}
			return true;
		}
		return false;
	}

	// The shield turns toward its target at `turn` rad/s; circling players get behind it.
	turnShield(e, dx, dy, dt) {
		const want = Math.atan2(dy, dx);
		let da = want - e.fa;
		while (da > Math.PI) da -= Math.PI * 2;
		while (da < -Math.PI) da += Math.PI * 2;
		const step = e.def.turn * dt;
		e.fa += Math.abs(da) <= step ? da : Math.sign(da) * step;
	}

	// Damage multiplier of the shield for a hit by `h` (from the hero's side); burn and raw hits ignore it.
	shieldMul(e, h) {
		const ax = h.x - e.x, ay = h.y - e.y;
		const l = Math.hypot(ax, ay) || 1;
		return (ax * Math.cos(e.fa) + ay * Math.sin(e.fa)) / l >= SHIELD_COS ? e.def.front : 1;
	}

	updateHostile(dt) {
		const frames = this.contactFrames ?? new Map([...this.heroes.values()].map(h => [h, contactFrame(h, this.time, dt)]));
		this.contactFrames = null;
		// Early AI hazards keep their legacy phase priority; preserve their new grant.
		for (const [h, frame] of frames) if (h.iframes > frame.protectedUntil - frame.start + 1e-9)
			frame.protectedUntil = Math.max(frame.protectedUntil, this.time + h.iframes);
		const events = [], motions = new Map(), now = this.time, frameStart = now - dt;
		const gloveEntry = (h,s,x0,y0,x1,y1,from,to) => {
			if (s.pct || !h.dashPath?.glove || h.st || h.offline) return;
			const hit = dashContactTime(h,x0,y0,x1,y1,dt,35+(s.r ?? HOSTILE_R),from,to);
			if (hit !== null && hit <= h.dashPath.duration + 1e-8) {
				const at=frameStart+hit;
				events.push({at,h,s,id:s.id,kind:-2,resolve:()=>catchShot(h,at)});
			}
		};
		const order = (a,b) => a.at - b.at || a.id - b.id || a.kind - b.kind || a.h.pid - b.h.pid;
		// Dash bodies join the existing projectile timeline; ordinary bodies retain main's endpoint phase.
		for (const h of this.heroes.values()) {
			if (h.st !== 0 || !hasActualDash(h)) continue;
			for (const e of this.enemies) {
				if (e.dead || e.born > now || ((e.outpost || e.caravan) && e.guardReadyAt > now) || e.hordeReadyAt > now) continue;
				const motion = e.dashMotion?.tick === this.tickNo ? e.dashMotion : null, radius = e.r + PLAYER_RADIUS;
				// AI can create a body at the frame endpoint (Twin halves, summons). It has no earlier path.
				const from = Math.min(dt,Math.max(0,Math.max(e.born ?? frameStart, e.hordeReadyAt ?? frameStart, (e.outpost || e.caravan) ? e.guardReadyAt ?? frameStart : frameStart)-frameStart)), fraction = dt>0 ? from/dt : 1;
				const sx = motion ? motion.x+(e.x-motion.x)*fraction : e.x, sy = motion ? motion.y+(e.y-motion.y)*fraction : e.y;
				const at = motion?.warped ? (dist2(e.x,e.y,h.x,h.y) < radius ** 2 ? dt : null)
					: dashContactTime(h,sx,sy,e.x,e.y,dt,radius,from,dt);
				if (at !== null) events.push({at:frameStart+at,h,e,id:e.id,kind:0});
			}
		}
		for (const s of this.hostile) {
			if (s.sandUntil >= now && s.life > 0) {
				motions.set(s, { start: now, step: 0, ox: s.x, oy: s.y, smokeAt: Infinity });
				for (const h of this.heroes.values()) gloveEntry(h,s,s.x,s.y,s.x,s.y,0,dt);
				continue;
			}
			const start = Math.max(now - dt, s.bornAt ?? now - dt, s.sandUntil ?? -Infinity);
			const elapsed = Math.max(0, this.time - start), step = Math.min(elapsed, Math.max(0, s.life));
			const ox = s.x, oy = s.y;
			s.life -= elapsed; s.x += s.vx * step; s.y += s.vy * step;
			const motion = {start, step, ox, oy, smokeAt: Infinity};
			motions.set(s, motion);
			// Positive-life newborns may overlap at their birth endpoint, but never traverse pre-birth history.
			if (step <= 0 && !(elapsed === 0 && s.life > 0 && start <= this.time)) continue;
			for (const c of this.smokes) {
				const t = movingCircleImpact(ox, oy, s.x, s.y, c.x, c.y, c.x, c.y, c.r);
				if (t !== null) motion.smokeAt = Math.min(motion.smokeAt, start + t * step);
			}
			if (this.forgeLevels) {
				// Collect candidates first. A shot cannot spend a later defence
				// if it already hit a player or another weapon earlier in this tick.
				const radius = s.r ?? HOSTILE_R;
				if (!s.pct && !s.outpost && !s.caravan) shotImpacts(this, s, radius, start, step, ox, oy, events);
			}
			const from = dt > 0 ? (start - (this.time - dt)) / dt : 1, to = Math.min(1, from + step / dt);
			for (const h of this.heroes.values()) {
				if (h.st !== 0) continue;
				gloveEntry(h,s,ox,oy,s.x,s.y,start-frameStart,start-frameStart+step);
				if ((h.bossItems?.bats ?? 0) > 0 && !s.pct && !s.from?.startsWith('boss:')) {
					const rad = (s.r ?? HOSTILE_R) + 38;
					let entry;
					if (hasActualDash(h)) {
						const hit = dashContactTime(h,ox,oy,s.x,s.y,dt,rad,start-frameStart,start-frameStart+step);
						entry = hit === null ? null : frameStart+hit;
					} else {
						const prev = h.hostilePos ?? h;
						const hit = movingCircleImpact(ox,oy,s.x,s.y,prev.x+(h.x-prev.x)*from,prev.y+(h.y-prev.y)*from,
							prev.x+(h.x-prev.x)*to,prev.y+(h.y-prev.y)*to,rad);
						entry = hit === null ? null : start+hit*step;
					}
					if (entry !== null) {
						const x = ox + (entry - start) * s.vx, y = oy + (entry - start) * s.vy;
						events.push({at:entry,s,h,id:s.id,kind:-1,resolve:()=>interceptBat(this,h,entry,x,y)});
					}
				}
				const radius = (s.r ?? HOSTILE_R) + PLAYER_RADIUS;
				let at;
				if (hasActualDash(h)) {
					// Follow the real dash ray and later wall projection; birth and TTL share main's motion clip.
					const t = dashContactTime(h,ox,oy,s.x,s.y,dt,radius,start-frameStart,start-frameStart+step);
					at = t === null ? null : frameStart+t;
				} else {
					const prev = h.hostilePos ?? h;
					const hx0 = prev.x + (h.x - prev.x) * from, hy0 = prev.y + (h.y - prev.y) * from;
					const hx1 = prev.x + (h.x - prev.x) * to, hy1 = prev.y + (h.y - prev.y) * to;
					const t = movingCircleImpact(ox,oy,s.x,s.y,hx0,hy0,hx1,hy1,radius);
					at = t === null ? null : start+t*step;
				}
				if (at !== null) events.push({s,h,at,id:s.id,kind:1});
			}
		}
		const wave = this.fin?.wave;
		if (wave && now + 1e-9 >= wave.born + FINALE.atk[wave.kind].warn) {
			for (const h of this.heroes.values()) {
				if (h.st !== 0 || wave.spent.has(h)) continue;
				const contact = waveContact(wave, h, now, dt);
				if (contact) events.push({ ...contact, h, wave, id: -1, kind: 2 });
			}
		}
		events.sort(order);
		const impacts = new Map();
		this.dashContactChanged = new Set();
		try {
		while (events.length) {
			const { s, h, e, at, kind, resolve, wave: crest, x, y } = events.shift();
			if (s && ((s.sandUntil > now && kind !== -2) || at > motions.get(s).smokeAt)) continue;
			if (h.st !== 0 || e?.dead || s && impacts.has(s) || e?.goldFrom <= at && e.goldUntil > at || e?.glass?.at <= at && e.glassUntil > at) continue;
			if (e && !s && (e.hornCarrier || ignoresBat(h,e) || harmless(e) || overhead(h, e, at))) continue;
			if (kind < 0) {
				if (resolve()) impacts.set(s, at);
				continue;
			}
			if (crest) {
				crest.spent.add(h); // A shield or invulnerability also consumes the crossing.
				applyContact(h, frames.get(h), at, () => this.hurtPlayer(h,
					this.waltzDmg(h, FINALE.atk[crest.kind].pct), 'boss:' + crest.kind, at, { x, y }));
			} else if (s) {
				impacts.set(s,at); // A protected entry still consumes its projectile, exactly as on main.
				applyContact(h, frames.get(h), at, () =>
					this.hurtPlayer(h, s.pct ? this.waltzDmg(h, s.pct) : s.dmg, s.from, at, h, s.fanDodgers));
			} else if (e.ai === 'exploder') {
				if (e.fuseT <= 0) {e.fuseT=e.def.fuse;e.fuseBy=null;}
			} else if (e.dmg > 0 && !(e.immuneT > now)) {
				if (e.frozenT > now) {
					// Observe only an available body hit; a suppressed event grants no protection.
					if (at >= frames.get(h).protectedUntil - 1e-9) controlTick(e,now,dt,'lock',this.controlCredited);
				} else applyContact(h,frames.get(h),at,()=>this.bodyContact(h,e,at));
			}
			// A real impulse invalidates future body trajectories; do not sweep across the teleport itself.
			if (this.dashContactChanged.size) {
				for (const changed of this.dashContactChanged) {
					for(let i=events.length-1;i>=0;i--) if(events[i].e===changed) events.splice(i,1);
					if (changed.dead || changed.born > now || ((changed.outpost || changed.caravan) && changed.guardReadyAt > now) || changed.hordeReadyAt > now) continue;
					for (const hero of this.heroes.values()) {
						if (hero.st !== 0 || !hasActualDash(hero)) continue;
						const entry = dashContactTime(hero,changed.x,changed.y,changed.x,changed.y,dt,
							changed.r+PLAYER_RADIUS,Math.min(dt,Math.max(0,at-frameStart,Math.max(changed.born ?? frameStart, changed.hordeReadyAt ?? frameStart, (changed.outpost || changed.caravan) ? changed.guardReadyAt ?? frameStart : frameStart)-frameStart)),dt);
						if (entry !== null) events.push({at:frameStart+entry,h:hero,e:changed,id:changed.id,kind:0});
					}
				}
				this.dashContactChanged.clear();events.sort(order);
			}
		}
		} finally {this.dashContactChanged=null;}
		let j = 0;
		for (const s of this.hostile) {
			const {start, step, ox, oy, smokeAt} = motions.get(s), at = impacts.get(s);
			const end = at ?? smokeAt;
			const done = end !== Infinity || s.life <= 0 || (s.outpost && dist2(s.x,s.y,s.outpost.x,s.outpost.y) > OUTPOST.shotRange ** 2);
			if (done) {
				const travel = end === Infinity ? step : end - start;
				const moving = s.sandUntil >= now ? 0 : travel;
				this.fx.push(['epend',s.id,round3(start+travel),round3(ox+s.vx*moving),round3(oy+s.vy*moving),at === undefined ? 0 : 1]);
			} else this.hostile[j++] = s;
		}
		this.hostile.length = j;
		if (this.forgeLevels) releaseGloves(this);
		if (wave && now + 1e-9 >= wave.end) {
			this.fin.wave = null;
			for (const h of wave.exposed) {
				if (!wave.spent.has(h) && !h.offline && h.st === 0) this.dawnMark(h);
			}
			this.waltzBeat(this.fin.lord, wave.kind);
		}
		for (const [h,frame] of frames) {
			finishContactFrame(h,frame);h.contactFrameEnd=this.time;h.hostilePos={x:h.x,y:h.y};
		}
	}

	bodyContact(h, e, contactAt = this.time) {
		// In a packed party knock() can veto both exits for a staggered walker.
		// The body that was struck is harmless until it recovers. No player iframes.
		if (e.pikeUntil > contactAt) return;
		const fog = this.events.active?.id === 'fog';
		const cd = (e.steamT > this.time && this.inSteam(e) ? e.dmg * REACT.steamContact : e.dmg) * (fog && this.events.inFog(e) ? FOG_DEF.dmgMul : 1);
		const braced = this.time - h.movedT >= 0.45 ? Math.min(0.55, h.mods.brace) : 0;
		// #208: «Три шага» hit as a share of the hero's hp, like every strike of the waltz.
		if (e.finLord && e.bs === 'dash' && this.fin) {
			return this.hurtPlayer(h, this.waltzDmg(h, FINALE.atk.steps.pct), 'boss:dash', contactAt);
		}
		this.contactEnemy = e;
		try { this.hurtPlayer(h, cd * (1 - braced), e.caravan ? 'caravan' : e.outpost ? 'outpost' : e.elite ? 'elite' : enemyKey(e), contactAt); }
		finally { this.contactEnemy = null; }
	}

	eliteTick(e, target, dt) {
		if (e.elite === 'leech') {
			e.auxT -= dt;
			if (e.auxT > 0) return;
			e.auxT = LEECH_EVERY;
			for (const o of this.grid.query(e.x, e.y, LEECH_R, this.q3)) {
				if (o === e || o.dead || dist2(o.x, o.y, e.x, e.y) > LEECH_R * LEECH_R) continue;
				o.hp = Math.min(o.maxHp, o.hp + o.maxHp * LEECH_FRAC * LEECH_EVERY);
			}
		} else if (e.elite === 'blink') {
			e.auxT -= dt;
			if (e.auxT > 0 || e.frozenT > this.time || e.rootT > this.time) return;
			e.auxT = BLINK_EVERY;
			const dx = target.x - e.x, dy = target.y - e.y;
			const d = Math.hypot(dx, dy) || 1;
			const step = Math.min(BLINK_DIST, Math.max(0, d - e.r - PLAYER_RADIUS - 20));
			this.fx.push(['blink', Math.round(e.x), Math.round(e.y)]);
			if (step > 0 && e.dashMotion) e.dashMotion.warped = true;
			e.x += (dx / d) * step;
			e.y += (dy / d) * step;
			this.confineGuard(e);
		}
	}

	// Once in a while a regular enemy near the players turns into an elite with one affix.
	makeElite(alive) {
		const cand = [];
		for (const e of this.enemies) {
			if (e.dead || e.hold || e.outpost || e.caravan || e.boss || e.elite || e.ai === 'exploder' || e.def.special) continue;
			for (const h of alive) {
				if (dist2(e.x, e.y, h.x, h.y) < ELITE_PICK_DIST2) {
					cand.push(e);
					break;
				}
			}
		}
		if (!cand.length) return null;
		// Prefer tougher enemies.
		cand.sort((a, b) => b.maxHp - a.maxHp);
		const e = cand[Math.floor(Math.random() * Math.min(cand.length, 12))];
		const affix = ELITE_AFFIXES[Math.floor(Math.random() * ELITE_AFFIXES.length)].id;
		this.setElite(e, affix);
		return e;
	}

	setElite(e, affix) {
		if (e.outpost || e.caravan) return;
		e.elite = affix;
		e.hp *= ELITE_HP_MUL;
		e.maxHp *= ELITE_HP_MUL;
		e.r *= ELITE_R_MUL;
		e.xp *= 3;
		e.auxT = affix === 'blink' ? BLINK_EVERY : 0;
		if (affix === 'fast') e.speed *= 1.4;
		this.fx.push(['elite', e.id, ELITE_AFFIX_INDEX[affix]]);
	}

	// Taunting heroes pull enemies within their taunt range away from the nearest player.
	tauntTarget(e, taunters, best, bd) {
		let tb = null, td = Infinity;
		for (const p of taunters) {
			if (ignoresBat(p,e)) continue;
			if (e.outpost && dist2(p.x, p.y, e.outpost.x, e.outpost.y) > OUTPOST.pursuit ** 2) continue;
			if (e.caravan && dist2(p.x, p.y, e.caravan.x, e.caravan.y) > CARAVAN.pursuit ** 2) continue;
			const d = dist2(e.x, e.y, p.x, p.y);
			if (d < p.trait.taunt * p.trait.taunt && d < td) {
				td = d;
				tb = p;
			}
		}
		return tb ? [tb, td] : [best, bd];
	}

	// The single damage entry point: mark → crit → reactions → armor → hp → burn.
	hurtEnemy(e, dmg, h, src = SRC_NONE, fallX, fallY, contactAt) {
		this.lastCrit = false;
		if (e.dead || dmg <= 0) return 0;
		if (e.ai === 'flee' && !h) return 0; // the golden shade is the players' catch only
		if (e.immuneT > this.time) return 0; // the finale Lord while he comes out
		if (e.hold && deferred(e, h, src)) return owe(e, dmg, h, src);
		if (e.glassUntil > this.time && e.glass && blow(this, e, dmg, h, src)) return 0; // #758
		if (src.living) {
			// Keep crowds and early bosses manageable without speeding up the final duel.
			const scale = e.finLord ? 1 : e.boss ? 1.65 : 1 + .014 * Math.min(h.level - 1, 40);
			dmg *= h.mods.dmgMul * scale * (LIVING_POWER[this.heroes.size - 1] ?? 1);
		}
		src = this.weaponSource(h, src);
		if (!src.raw && !src.react) dmg *= src.scale ?? 1;
		if (src.arsenalHit) dmg = strikeDamage(this, h, e, dmg, src.arsenalHit);
		if (src.smithy) dmg *= e.boss ? (e.finLord ? src.smithy.lord : src.smithy.boss) : (src.smithy.pack ?? 1);
		const now = this.time;
		const weaponDamage = dmg;
		let crit = !!src.living && !!src.crit;
		if (!src.raw && e.markT > now) dmg *= 1 + e.markMul;
		if (!src.raw && e.aimT > now) dmg *= 1 + AFFINITY.aim.vuln; // affinity «Наводка», on top of any mark
		if (e.vulnT > now) dmg *= e.def.vuln ?? 1;
		if (e.finLord && e.bonusT > now) dmg *= this.lordBonus(e, h); // #208: the heart open (near him), a stun or the last waltz
		if (e.finLord && h?.dawnT > now) dmg *= 1 + FINALE.dawnMark.per * h.dawnN; // #208 wave 2: «Рассветная метка»
		let critAdd = 0;
		if (h && !src.raw && WEAPONS[src.weapon] && !this.affinityOff) {
			const a = this.affinity(e, h, src.weapon);
			if (a) {
				const A = AFFINITY[a];
				if (A.mul && a !== 'soak') dmg *= 1 + A.mul;
				if (A.crit) critAdd = A.crit;
			}
			if (e.soakT > now && e.soakPid === h.pid && WEAPONS[src.weapon].role === 'trace') dmg *= 1 + AFFINITY.soak.mul;
		}
		if (h && !src.raw) {
			if (h.rageT > now) dmg *= ITEMS.rage.mul;
			if (h.hornT > now) dmg *= RELIC_HORN.mul;
			if (h.streakT > now) dmg *= STREAK_MUL;
			if (h.altarDmgT > now) dmg *= ALTAR_DEALS[0].dmgMul;
			if (this.synergy > 0) dmg *= 1 + this.synergy;
			if (h.bondMul > 1) dmg *= h.bondMul;
			if (h.bannerT > now) dmg *= 1 + EVOS.banner.levels[0].dmgBuff;
			if (h.mods.chillVuln > 0 && e.slowT > now) dmg *= 1 + h.mods.chillVuln;
			if (h.mods.critChance + critAdd > 0 && Math.random() < h.mods.critChance + critAdd) {
				crit = true;
				dmg *= h.mods.critMul;
			}
		}
		const resonant = e.resonanceT > now;
		const canSeedAsh = h?.mods.ashHops > 0 && !src.raw && !src.react && !src.perk && src.coilJumps === undefined;
		// «Уголёк» heat counts as burning for the Seal; its owner and strength are taken now, before this hit's
		// reactions (steam, flash) can put the heat out.
		const ashHeat = e.heat > 0 && e.heatOwner?.mods.ashHops > 0 ? { h: e.heatOwner, dps: this.heatDps(e), src:e.heatSource } : null;
		const burning = (e.burnT > now && e.burnOwner?.mods.ashHops > 0) || !!ashHeat;
		if (h && !src.react && !src.raw && h.blockCharge > 0) {
			dmg *= 1 + 0.55 * h.blockCharge;
			h.blockCharge = 0;
			this.fx.push(['buildring', Math.round(e.x), Math.round(e.y), 56, 2]);
		}
		// Reaction additions belong to this hit, including when splash damage nests hurtEnemy calls.
		const reaction = { fixed: 0, flash: 0 };
		if (!src.react && !src.raw && src.tags.length) dmg = this.react(e, dmg, h, src, reaction);
		if (e.elite === 'armored' && src.tags.includes('proj')) {
			dmg *= 0.5;
			reaction.fixed *= 0.5;
			reaction.flash *= 0.5;
		}
		if (e.ai === 'shield' && h && !src.raw && !src.dot) {
			const m = this.shieldMul(e, h);
			if (m < 1) {
				this.runLog?.special(this, e, 'blocked', dmg * (1 - m));
				dmg *= m;
				reaction.fixed *= m;
				reaction.flash *= m;
			}
		}
		if (src.itemLimit !== undefined) dmg = Math.min(dmg,src.itemLimit);
		const beforeBarrier = dmg;
		const fixedBeforeBarrier = reaction.fixed;
		this.lastCrit = crit;
		dmg = this.horde?.combat.barrier(e, dmg) ?? dmg;
		if (dmg <= 0) return 0;
		// #42: a phase threshold stops the finale Lord's hp; updateFinale starts the next phase.
		// #208: in the rage the last sliver waits for «Последний вальс» to be danced (then his last window).
		if (e.finLord && this.fin && !this.isLiving) {
			const f = this.fin;
			// …unless it no longer fits before the dawn: then the last blow is the team's at once (PR #217).
			const end = f.fightAt + this.finPlan.fight;
			const fits = f.lastWaltz === 1 ? f.lastWaltzAt + this.lastWaltzNeed() <= end + 1e-6 : end - this.time >= this.lastWaltzNeed();
			const floor = f.phase < 3 ? FINALE.phases[f.phase - 1] : f.lastWaltz < 2 && fits ? FINALE.killFloor : 0;
			if (floor > 0) {
				// #264: the first blow the kill floor holds back says why the bar stands at 1% (once a fight).
				if (f.phase >= 3 && !f.floorTold && dmg > e.hp - e.maxHp * floor) {
					f.floorTold = true;
					this.fx.push(['lfloor']);
				}
				dmg = Math.min(dmg, e.hp - e.maxHp * floor);
				if (dmg <= 0) return 0;
			}
		}
		if (dmg < beforeBarrier) {
			const remaining = dmg / beforeBarrier;
			reaction.fixed *= remaining;
			reaction.flash *= remaining;
		}
		const dealt = Math.min(dmg, e.hp);
		const absorbed = beforeBarrier - dmg;
		let withoutLocalMarkBeforeBarrier = beforeBarrier;
		let withoutLocalMark = dmg;
		if (!src.raw && e.markT > now && e.markOwner && e.markMul > 0) {
			withoutLocalMarkBeforeBarrier = fixedBeforeBarrier + (beforeBarrier - fixedBeforeBarrier) / (1 + e.markMul);
			withoutLocalMark = Math.max(0, withoutLocalMarkBeforeBarrier - absorbed);
			const gain = Math.max(0, dealt - Math.min(e.hp, withoutLocalMark));
			e.markOwner.supportDamage += gain;
			if (h && h !== e.markOwner) e.markOwner.support.allyDamage += gain;
		}
		if (!src.raw && src.markSupport) {
			// A reaction can carry another target's mark into this hit. Credit that
			// inherited gain before the local mark, so their cross term is counted once.
			const withoutEitherMark = Math.max(0, withoutLocalMarkBeforeBarrier * (1 - src.markSupport.fraction) - absorbed);
			const gain = Math.max(0, Math.min(e.hp, withoutLocalMark) - Math.min(e.hp, withoutEitherMark));
			src.markSupport.owner.supportDamage += gain;
			if (h && h !== src.markSupport.owner) src.markSupport.owner.support.allyDamage += gain;
		}
		const flashPart = Math.min(reaction.flash, dealt);
		if (h) {
			h.dmg += dealt;
			const by = src.echo ? 'verb_witch' : src.weapon; // #232 the double's casts count as Ведьма's verb
			h.dmgBy[by] = (h.dmgBy[by] ?? 0) + dealt - flashPart;
			if (flashPart > 0) h.dmgBy.r_flash = (h.dmgBy.r_flash ?? 0) + flashPart;
			if (dmg > h.bestHit[0]) h.bestHit = [dmg, src.weapon, this.time];
		}
		e.hp -= dmg;
		if (h?.bossItems) nativeItemContact(this, h, e, src, dealt);
		if (e.boss && this.bossTrack?.group === e.group && (h || !this.forgeLevels)) this.bossTrack.dealt += dealt;
		if (e.boss) this.runLog?.bossHit(this, e, dealt, h);
		if (e.finLord && h) e.by.set(h.pid, (e.by.get(h.pid) ?? 0) + dealt);
		this.lastCrit = crit;
		// Момент контакта принадлежит удару, даже когда в пакете нет места для числа.
		const itemContact = !src.dot && (src.bossItem || h?.bossItems?.arc?.start === now ||
			(e.nail?.field?.start === now && e.nail.field.pid === h?.pid));
		const hitAt = contactAt ?? (itemContact ? now : undefined);
		const pathKill = e.hp <= 0 && hitAt !== undefined && h?.smithy?.paths &&
			(src.weapon === h.startWeapon || src.weapon === 'face') && Object.keys(h.smithy.paths).length;
		const fallAt = pathKill ? hitAt : contactAt;
		if (src.living) {
			const batch = h.liveHits ??= new Map();
			const hit = batch.get(e);
			if (hit) {
				hit.damage += dealt;
				hit.crit ||= crit;
			} else batch.set(e, { damage: dealt, crit, pid: h.pid, x: Math.round(e.x), y: Math.round(e.y) });
		} else if (crit && this.critFx < MAX_CRIT_FX) {
			this.critFx++;
			const hit = ['hit', Math.round(e.x), Math.round(e.y), Math.max(1, Math.round(dmg)), 1, h.pid];
			if (fallAt !== undefined) hit.push(fallAt, src.weapon);
			this.fx.push(hit);
		} else if (this.hitFx < MAX_HIT_FX) {
			this.hitFx++;
			// Fire over time (weapon burn, «Уголёк» heat) shows orange numbers (flag 2; older clients draw them plain).
			if (src.dot) this.fx.push(['hit', Math.round(e.x), Math.round(e.y), Math.max(1, Math.round(dmg)), 2]);
			else {
				const hit = ['hit', Math.round(e.x), Math.round(e.y), Math.max(1, Math.round(dmg))];
				if (hitAt !== undefined) hit.push(0, h.pid, hitAt, src.weapon);
				this.fx.push(hit);
			}
		}
		if (e.hp <= 0) {
			// Прямое добивание героем; у выстрела и площадной атаки своя геометрия.
			if (fallX === undefined && src === SRC_NONE && h) {
				fallX = e.x - h.x;
				fallY = e.y - h.y;
			}
			this.killEnemy(e, h, src, fallX, fallY, fallAt, reaction.statueShards);
			if (burning && !src.bossItem) this.spreadAsh(e, ashHeat);
			if (!src.bossItem && e.heat > 0) this.jumpHeat(e);
			else if (canSeedAsh && this.seedAsh(e, h, weaponDamage, src)) this.spreadAsh(e);
			if (h?.mods.coil > 0 && !src.react && !src.raw) this.coilJump(e, h,
				{ ...src, coilPower: src.coilPower ?? (src.tags.includes('shock') || resonant ? 0.66 : 0.38) }, dmg);
		} else if (h && h.mods.emberHeat > 0 && !src.raw && (!src.react || src.dot === 'burn')) {
			// «Уголёк»: a direct hit (×fireMul if fire) or a burn tick stores a share of its pre-crit damage as heat.
			this.addHeat(e, h, weaponDamage * h.mods.emberHeat * (src.dot !== 'burn' && src.tags.includes('fire') ? EMBER.fireMul : 1), src);
		}
		if (!e.dead && canSeedAsh) this.seedAsh(e, h, weaponDamage, src);
		if (src.arsenalHit && dealt > 0 && !src.react && !src.raw) arsenalContact(this, h, e, src);
		const contact = !src.forgeHit || (dealt > 0 && !src.react && !src.raw && onForgeHit(this, h, e, src.forgeHit));
		if (!src.bossItem && e.dead && e.forgeMarks) onForgeDeath(this, e, src);
		if (contact && h?.verb && h.st === 0 && !h.offline && dealt > 0 && !src.raw && !src.react && !src.perk
			&& src.coilJumps === undefined && !src.echo && Object.hasOwn(SRC, src.weapon)) onVerbHit(this, h, e, weaponDamage, src);
		this.lastCrit = crit;
		return dmg;
	}

	// Affinity (v24): a hit by plain weapon `w` on an enemy this player hit with another plain weapon within AFFINITY_WINDOW s.
	// Returns the rule id when it fires (side effects applied here, damage and crit by the caller), else null.
	affinity(e, h, w) {
		const now = this.time, prev = e.affW;
		const fresh = prev && prev !== w && e.affPid === h.pid && now - e.affT <= AFFINITY_WINDOW;
		e.affW = w;
		e.affPid = h.pid;
		e.affT = now;
		if (!fresh || !h.weapons.has(prev) || !h.weapons.has(w)) return null;
		const a = affinityOf(prev, w);
		if (!a) return null;
		const key = prev < w ? prev + '+' + w : w + '+' + prev;
		if ((e.affCd?.[key] ?? 0) > now) return null;
		(e.affCd ??= {})[key] = now + AFFINITY_EVERY;
		const A = AFFINITY[a];
		if (a === 'recoil' && !e.boss) this.knock(e, h.x, h.y, A.kb);
		else if (a === 'drag' && !e.boss) {
			timedControl(e, 'drag', A.slow, A.dur, h, now);
		} else if (a === 'aim') e.aimT = now + A.dur;
		else if (a === 'soak') {
			e.soakT = now + A.dur;
			e.soakPid = h.pid;
		}
		h.affN[a]++;
		if (!h.affSeen.has(a)) {
			h.affSeen.add(a);
			this.send(h.pid, { t: 'aff', id: a, a: prev, b: w });
		}
		return a;
	}

	seedAsh(e, h, damage, src) {
		// A weapon can start a fire, but its own lightning cannot both ignite and detonate the same hit.
		// Haste, Echo and overlapping zones cannot refresh this ignition more than once per 2.5 seconds.
		if ((e.ashSeedAt?.[h.pid] ?? -Infinity) > this.time) return false;
		(e.ashSeedAt ??= {})[h.pid] = this.time + 2.5;
		this.burn(e, h, Math.max(1, damage * 0.08), 2.5, e.burnT > this.time ? e.ashHops : undefined, src);
		return true;
	}

	// `ashHeat` — the «Уголёк» heat at the start of the killing hit ({h, dps}), see hurtEnemy. A Seal burn wins when it
	// is still alive or there is no heat; a burn put out by this very hit (a flash) still spreads from its owner, as
	// before heat existed. The stronger of the two fires is passed on when one hero owns both.
	spreadAsh(e, ashHeat = null) {
		const burnH = e.burnOwner?.mods.ashHops > 0 ? e.burnOwner : null;
		const fromBurn = !!burnH && (e.burnT > this.time || !ashHeat);
		const h = fromBurn ? burnH : ashHeat?.h;
		if (!h) return;
		const hops = fromBurn ? e.ashHops ?? h.mods.ashHops : h.mods.ashHops;
		const dps = Math.max(fromBurn ? e.burnDps : 0, ashHeat?.h === h ? ashHeat.dps : 0);
		const src = fromBurn && dps === e.burnDps ? e.burnSource : ashHeat?.src;
		if (h.st !== 0 || hops <= 0 || !(dps > 0)) return;
		const radius = (59 + 7 * h.passives.get('ashseal')) * h.mods.areaMul;
		const targets = this.grid.query(e.x, e.y, radius, []).filter((o) =>
			!o.dead && o.burnT <= this.time && dist2(e.x, e.y, o.x, o.y) <= radius ** 2);
		if (!targets.length) return;
		this.fx.push(['buildring', Math.round(e.x), Math.round(e.y), Math.round(radius), 3]);
		for (const o of targets) this.burn(o, h, dps * 0.8, 2.6, hops - 1, src);
	}

	coilJump(e, h, src, dmg) {
		const jumps = src.coilJumps ?? h.mods.coil;
		if (h.st !== 0 || jumps <= 0) return;
		const next = this.nearestFrom(e, [e], 115 + 10 * h.passives.get('coil'));
		if (!next) return;
		this.fx.push(['zap', Math.round(e.x), Math.round(e.y), Math.round(next.x), Math.round(next.y)]);
		this.hurtEnemy(next, Math.min(260, dmg * (src.coilPower ?? 0.66)), h,
			inheritOrigin({ weapon: src.weapon, tags: ['shock'], coilJumps: jumps - 1, coilPower: src.coilPower ?? 0.66 }, src), next.x - e.x, next.y - e.y);
	}

	// Carry only the primary mark's proportional contribution, excluding fixed
	// reaction additions. This is accounting metadata; combat damage stays intact.
	reactionSource(e, source, parent, dmg, fixed = 0) {
		const src = inheritOrigin(source, parent);
		const markable = dmg - fixed;
		if (!(e.markT > this.time && e.markOwner && e.markMul > 0 && markable > 0)) return src;
		const extra = markable - markable / (1 + e.markMul);
		return { ...src, markSupport: { owner: e.markOwner, fraction: extra / dmg } };
	}

	// Reactions (5.3): the enemy's states meet the hit's tags; returns the (possibly multiplied) damage.
	react(e, dmg, h, src, reaction = {}) {
		const now = this.time, t = src.tags;
		const fire = t.includes('fire'), cold = t.includes('cold'), shock = t.includes('shock');
		if (t.includes('phys') && e.resonanceT > now) {
			e.resonanceT = 0;
			const r = 58;
			this.fx.push(['buildring', Math.round(e.x), Math.round(e.y), r, 1]);
			this.splash(e.x, e.y, r, dmg * 0.65 * e.resonancePower, h,
				this.reactionSource(e, { weapon: e.resonanceWeapon ?? 'tuning', tags: [], react: true }, src, dmg), e);
		}
		if (fire && e.rootT > now && t.includes('aoe')) {
			dmg *= REACT.blastMul;
			this.reacted('blast', e.x, e.y, 0);
		}
		if (t.includes('phys') && e.frozenT > now) {
			dmg *= REACT.shatterMul;
			e.frozenT = now;
			e.thawT = now + FREEZE_IMMUNE;
			reaction.statueShards = breakStatue(this, e); // #231 «Ледяная крепость»: anyone's physical hit shatters the statue
			this.reacted('shatter', e.x, e.y, REACT.shatterR);
			this.splash(e.x, e.y, REACT.shatterR, dmg * REACT.shatterFrac, h, this.reactionSource(e, SRC_R.shatter, src, dmg), e);
		}
		if (shock && e.burnT > now) {
			e.burnT = 0;
			this.reacted('flash', e.x, e.y, REACT.flashR);
			// «Уголёк»: the flash detonates the stored heat as part of its fixed blast.
			const fixed = REACT.flashBase * (h?.mods.dmgMul ?? 1) + e.heat;
			e.heat = 0;
			const flash = fixed + dmg * REACT.flashFrac;
			this.splash(e.x, e.y, REACT.flashR, flash, h, this.reactionSource(e, SRC_R.flash, src, flash, fixed), e);
			dmg += flash;
			reaction.fixed = fixed;
			reaction.flash = flash; // hurtEnemy books this part as r_flash, rather than weapon damage
		}
		if (shock && e.wetT > now && e.wetZ && e.wetZ.life > 0 && !(e.wetZ.condT > now)) {
			const z = e.wetZ;
			z.condT = now + REACT.condEvery;
			this.reacted('cond', z.x, z.y, z.r);
			this.splash(z.x, z.y, z.r, dmg * REACT.condFrac, h, this.reactionSource(e, SRC_R.cond, src, dmg, reaction.fixed), e);
		}
		if (cold && e.wetT > now && !e.boss && e.frozenT <= now && this.freeze(e, REACT.icingFreeze * (h?.mods.ctrlMul ?? 1), h)) this.reacted('icing', e.x, e.y, 0);
		if (!(e.steamT > now) && ((cold && e.burnT > now) || (fire && e.slowT > now && e.frozenT <= now))) {
			e.burnT = 0;
			e.heat = 0; // steam puts out «Уголёк» heat too
			e.slowT = 0;
			e.slowSources?.clear();
			e.steamT = now + REACT.steamLife;
			this.reacted('steam', e.x, e.y, REACT.steamR);
			if (this.steams.length >= MAX_STEAMS) this.steams.shift();
			this.steams.push({ x: e.x, y: e.y, r: REACT.steamR, t: now + REACT.steamLife });
		}
		return dmg;
	}

	reacted(kind, x, y, r) {
		this.reactN[kind]++;
		if (this.reactFx >= MAX_REACT_FX) return;
		this.reactFx++;
		this.fx.push(['react', REACT_INDEX[kind], Math.round(x), Math.round(y), Math.round(r)]);
	}

	// Damage everyone in a circle (except `skip`) from a reaction or a side effect.
	splash(x, y, r, dmg, h, src, skip) {
		for (const o of this.grid.query(x, y, r + MAX_ENEMY_R, [])) {
			if (o === skip || o.dead || dist2(o.x, o.y, x, y) >= (r + o.r * 0.5) ** 2) continue;
			this.hurtEnemy(o, dmg, h, src);
		}
	}

	// Steam clouds halve contact damage of enemies standing in them.
	inSteam(e) {
		for (const c of this.steams) if (c.t > this.time && dist2(e.x, e.y, c.x, c.y) < c.r * c.r) return true;
		return false;
	}

	// #231 wave 1 helpers for duo-wave1.js.
	levelOf(h, id, w) { return attackLevel(id, w.lvl, w.oc, h.mods, w.parts); }
	srcOf(id) { return SRC[id]; }
	get maxEnemyR() { return MAX_ENEMY_R; }
	dashCooldown(h) {
		if (this.isLiving) return livingDashCooldown(h.build.recovery);
		if (h.arsenal) return spurCooldown(h.arsenal.dash || 0) * (hideKind(this,h) === 'fast' ? .5 : 1);
		return firestepCooldown(this, h) ?? (this.isHorde ? DASH.hordeCooldown : DASH.cooldown);
	}
	// Damage a duo deals outside castWeapon (arcs, the dash corridor) carries the duo's power like its casts do.
	withDuo(h, id, fn) {
		const w = h.weapons.get(id), previous = this.weaponContext;
		this.weaponContext = { h, weapon: id, part: id, scale: (DUOS[id].signaturePower ?? DUO_SIGNATURE_POWER) * duoLineagePower(w.lvl, w.parts ?? []) };
		try { return fn(); } finally { this.weaponContext = previous; }
	}
	onDashStart(h) {
		if (this.isLiving) return livingDash(this,h);
		const cast = h.arsenal && arsenalDash(this, h);
		startFireDash(this, h);
		verbDash(this, h); // #232 the dash is the hero's button
		if (h.arsenal) afterVerbDash(this, h, cast);
	}

	// «Громовые вешки» (#231): a short stun from an arc — no reactions (unlike root), bosses are immune.
	stun(e, dur) {
		if (e.boss || dur <= 0) return false;
		e.stunT = Math.max(e.stunT ?? 0, this.time + dur);
		if ((e.dash || e.ropeOffer) && this.heroes.get(e.pid) === e) endDash(this, e);
		return true;
	}

	root(e, dur, owner) {
		if (e.boss || dur <= 0) return;
		if(this.time + dur > e.rootT) e.rootOwner = owner;
		e.rootT = Math.max(e.rootT, this.time + dur);
	}

	burn(e, h, dps, dur, ashHops, src) {
		const fresh = e.burnT <= this.time;
		if (fresh) e.burnAcc = 0;
		if (fresh || dps >= e.burnDps) {
			e.burnDps = dps;
			e.burnOwner = h;
			e.burnSource = inheritOrigin(SRC_BURN, src);
			e.ashHops = ashHops;
		}
		e.burnT = Math.max(e.burnT, this.time + dur * h.mods.durMul);
	}

	// «Уголёк» heat (Issue #150). The owner is whoever put in the larger share; a fresh pool restarts the tick clock.
	addHeat(e, h, amount, src) {
		if (!(amount > 0) || e.dead) return;
		if (e.heat <= 0) e.heatAcc = 0;
		if (e.heat <= 0 || !e.heatOwner || (e.heatOwner !== h && amount >= e.heat)) {
			e.heatOwner = h;
			e.heatSource = inheritOrigin(SRC_EMBER, src);
		} else if (e.heatOwner === h) {
			e.heatSource = inheritOrigin(e.heatSource ?? SRC_EMBER, src);
		}
		e.heat += amount;
		e.heatT = this.time + EMBER.dur;
	}

	// Damage per second the heat burns with now: the pool spread evenly to heatT.
	heatDps(e) {
		return e.heat > 0 ? e.heat / Math.max(BURN_TICK, e.heatT - this.time) : 0;
	}

	heatTick(e, dt) {
		e.heatAcc += dt;
		if (e.heatAcc < BURN_TICK) return;
		e.heatAcc -= BURN_TICK;
		const dmg = Math.min(e.heat, this.heatDps(e) * BURN_TICK);
		e.heat -= dmg;
		if (e.heat < 0.05) e.heat = 0;
		this.hurtEnemy(e, dmg, e.heatOwner, e.heatSource ?? SRC_EMBER);
	}

	// A kill with heat left: jumpFrac of it flies to the nearest enemy, as a coal (fx 'coal' x1 y1 x2 y2).
	jumpHeat(e) {
		const h = e.heatOwner, left = e.heat * EMBER.jumpFrac;
		e.heat = 0;
		if (!h || h.st !== 0 || left < EMBER.minJump || this.heatJumps >= EMBER.maxJumps) return;
		const next = this.nearestFrom(e, [e], EMBER.jumpR * h.mods.areaMul);
		if (!next) return;
		this.heatJumps++;
		h.emberJumps = (h.emberJumps ?? 0) + 1;
		this.fx.push(['coal', Math.round(e.x), Math.round(e.y), Math.round(next.x), Math.round(next.y)]);
		this.addHeat(next, h, left, e.heatSource);
	}

	burnTick(e, dt) {
		e.burnAcc += dt;
		if (e.burnAcc < BURN_TICK) return;
		e.burnAcc -= BURN_TICK;
		this.hurtEnemy(e, e.burnDps * BURN_TICK, e.burnOwner, e.burnSource ?? SRC_BURN);
	}

	slowEnemy(e, slow, dur, owner, bossLimit = .4) {
		slow = Math.min(e.boss ? bossLimit : 0.7, Math.max(0, slow));
		timedControl(e, 'slow', slow, dur, owner, this.time);
	}

	killEnemy(e, h, src = SRC_NONE, fallX = 0, fallY = 0, fallAt, statueShards) {
		statueShards ??= breakStatue(this, e);
		if (e.dead) return;
		e.dead = true;
		if (fallAt !== undefined) {
			statueShards?.push(fallAt);
			if (e.glass) e.glass.fallAt = fallAt;
		}
		if (e.nail?.end > this.time) e.nail.field.end = this.time;
		if (this.forgeLevels) { skinOnDeath(this, h, e, src); dollDeath(this, e, src); }
		if (h?.arsenal?.ash && !src.bossItem) leaveEmbers(this, h, e, src);
		killedSwarmEnemy(this, e);
		this.horde?.combat.onKilled(e, h, src);
		if (e.outpost) this.guardKilled(e);
		if (e.caravan) caravanGuardKilled(this, e);
		this.kills++;
		if (h) {
			h.kills++;
			if (!src.bossItem) collectSoul(this, h, e);
			if (!src.bossItem || src.weapon === 'lantern') repayKill(this, h);
			if (KNIFE_SRC.has(src.weapon)) h.knifeKills++;
			else if (((h.smithy?.picks ?? h.smithy?.items)?.length ?? h.smithy?.stage) >= 2 && src.weapon === h.startWeapon) h.smithyKills++;
			this.countStreak(h);
		}
		if (this.dieFx < MAX_DIE_FX || fallAt !== undefined) {
			const ev = ['die', Math.round(e.x), Math.round(e.y), e.type];
			if ((fallX || fallY) && !e.boss && !e.def.special && !e.elite) {
				const scale = 127 / Math.hypot(fallX, fallY);
				ev.push(Math.round(fallX * scale), Math.round(fallY * scale));
			}
			if (fallAt !== undefined) {
				if (ev.length === 4) ev.push(0, 0);
				ev.push(fallAt, e.id);
				// Облик мог измениться уже после предыдущего снимка.
				if (statueShards || e.glass || e.goldUntil > this.time) ev.push(1);
			}
			if (this.dieFx < MAX_DIE_FX) {
				this.dieFx++;
				this.fx.push(ev);
			} else {
				// После сорока отдельных die сохраняем обязательные контакты пачкой.
				// Граница пачки сохраняет порядок раскола статуи и соседних смертей.
				const last = this.fx.at(-1);
				if (last?.[0] === 'pathFalls') last.push(ev);
				else this.fx.push(['pathFalls', ev]);
			}
		}
		const luck = h ? h.mods.luck : 0;
		const gold = Math.random() < GOLD_GEM_CHANCE * (1 + luck);
		let xp = e.beaconT > this.time ? e.xp * EVOS.beacon.levels[0].xpMul : e.xp;
		const inFog = this.events.inFog(e);
		if (inFog) xp *= FOG_DEF.xpMul;
		this.dropGem(e.x, e.y, gold ? xp * GOLD_GEM_MUL : xp, gold, e.id);
		if (h && src.weapon === 'fireworks') this.gems[this.gems.length - 1].pull = h;
		if (inFog) this.runLog?.fog(this, gold ? xp * GOLD_GEM_MUL : xp);
		this.events.onKill(e, h);
		if (e.slotHunt) this.eventSlots.huntKilled(e);
		if (e.def.special && e.ai !== 'flee') this.runLog?.special(this, e, 'killed');
		if (!src.bossItem && e.burnT > this.time && e.burnOwner?.weapons.has('firepath')) this.spreadFire(e);
		if (!src.bossItem && e.markT > this.time && e.lightBy) this.lightDeath(e);
		const blastSource = src.bossItem || src.lampBoost ? SRC_ITEM_BLAST : SRC_BLAST;
		if (e.ai === 'exploder' && !e.exploded) {
			e.exploded = true;
			const E = e.def;
			// Killed by a player: short fuse at the spot; fuse burnt out: blows up right away.
			// In PvP every actual zone warns independently; friendly splash cannot start an unannounced recursive chain.
			this.addBlast(e.x, e.y, E.blastR, E.blastDmg * e.dmgMul, this.isHorde ? 0 : E.blastEnemyDmg, h, 1,
				this.isHorde ? Math.max(HORDE_COMBAT.warning, E.fuse) : e.fuseT > 0 || src === SRC_BLAST || src === SRC_ITEM_BLAST ? 0 : E.fuse,
				blastSource);
		}
		if (e.elite && !e.outpost) {
			if (e.elite === 'volatile') this.addBlast(e.x, e.y, VOLATILE_R, ENEMIES.bloater.blastDmg, ENEMIES.bloater.blastEnemyDmg, h, 2, ENEMIES.bloater.fuse, blastSource);
			if (Math.random() < ELITE_CHEST_CHANCE * (1 + luck)) this.dropItem('chest', e.x, e.y);
			else this.dropGem(e.x + 12, e.y, e.xp * GOLD_GEM_MUL, true, e.id);
		}
		if (h && h.st === 0 && !e.boss && Math.random() < DEW_DROP.chance * (h.hp < h.maxHp * DEW_DROP.lowHp ? DEW_DROP.lowMul : 1)) this.dropItem('dew', e.x, e.y);
		if (!this.forgeLevels && e.def === ENEMIES.brute && this.time >= this.nextMagnetT) {
			this.nextMagnetT = this.time + MAGNET_ITEM_EVERY;
			this.dropItem('magnet', e.x, e.y + 10);
		}
		const bi = this.bosses.indexOf(e);
		if (bi >= 0) {
			this.bosses.splice(bi, 1);
			if (e.hordeBoss) {
				this.runLog?.bossKilled(this, e);
				this.bossKills++;
				this.horde.bossKilled = true;
			} else if (e.finLord) {
				// The finale Lord leaves no chest: the run ends at the end of this tick (step()).
				this.runLog?.bossKilled(this, e);
				this.bossKills++;
				this.cancelGuards('death');
				if (this.isLiving) this.fin.wave = null;
				this.fin.killed = { pid: h?.pid ?? null, name: h?.name ?? null, t: this.time };
				this.fx.push(['lorddie', h?.pid ?? 0, Math.round(e.x), Math.round(e.y)]);
			} else if (!this.bosses.some((o) => o.group === e.group)) {
				if (this.forgeLevels && this.bossTrack?.group === e.group) this.bossTrack.gearPower = this.forgeWeaponPower();
				this.fx.push(['chest', Math.round(e.x), Math.round(e.y)]);
				this.runLog?.bossKilled(this, e);
				this.bossKills++;
				// Every hero, downed too: team xp keeps a downed ally level with the rest, chests do the same (v18.1).
				// #151 «Трофей отряда»: in a big party only one hero gets the item cards of this chest.
				this.bossChests++;
				if (this.isLiving) {
					const source = draft.rollBoss(this) ? 'gold' : 'boss';
					for (const p of this.heroes.values()) {
						this.queueLiving(p,source);
						this.sendLiving(p);
					}
					return;
				}
				if (this.smithyClock?.forgeLevels) return bossLoot(this, e);
				const trophy = !this.smithyClock && this.trophyChest() ? this.trophyHero() : null;
				for (const p of this.heroes.values()) {
					if (!p.smithy) p.trophyQueue.push(!this.bigParty() || p === trophy);
					this.grantOffer(p, false, CHEST_FLOOR.boss, true);
				}
				if (trophy && this.bigParty()) this.fx.push(['trophy', trophy.pid]);
			}
		}
	}

	// v23: the best kill streak — most kills within STREAK_WINDOW seconds (a queue of kill times with a moving head).
	countStreak(h) {
		const q = h.kq, t = this.time;
		q.push(t);
		while (q[h.kqi] < t - STREAK_WINDOW) h.kqi++;
		const n = q.length - h.kqi;
		if (n > h.bestStreak[0]) h.bestStreak = [n, t];
		if (h.kqi > 256) {
			q.splice(0, h.kqi);
			h.kqi = 0;
		}
	}

	// kind: 0 petard (enemies only), 1 bloater, 2 volatile elite (both hurt players too).
	addBlast(x, y, r, pdmg, edmg, owner, kind, delay, src = SRC_BLAST, from = null) {
		const b = { x, y, r, pdmg, edmg, owner, kind, t: this.time + delay, src, from };
		if (delay <= 0) {
			this.explode(b);
			return;
		}
		this.blasts.push(b);
		if (kind !== 0) this.fx.push(['warn', Math.round(x), Math.round(y), Math.round(r), round3(delay)]);
	}

	updateBlasts() {
		if (!this.blasts.length) return;
		let j = 0;
		const due = [];
		for (const b of this.blasts) {
			if (b.t <= this.time + 1e-9) due.push(b);
			else this.blasts[j++] = b;
		}
		this.blasts.length = j;
		for (const b of due) this.explode(b);
	}

	explode(b) {
		this.fx.push(['boom', Math.round(b.x), Math.round(b.y), Math.round(b.r), b.kind]);
		if (b.src === SRC.bomb && b.owner.mods.ashHops > 0) {
			// Петарда + Пепельная печать: a burning zone of its own (not the owner's trail), drawn as fire; its ticks wake no perks.
			this.addPatch(b.owner, b.x, b.y, b.r * 0.7, 1.6, b.edmg * 0.15, 0.4, inheritOrigin(SRC_ASH_ZONE,b.src), b.edmg * 0.1, 'ash', 12);
		}
		const near = this.grid.query(b.x, b.y, b.r + MAX_ENEMY_R, []);
		for (const e of near) {
			const rr = b.r + e.r * 0.5;
			if (e.dead || e === b.skip || dist2(e.x, e.y, b.x, b.y) >= rr * rr) continue;
			this.hurtEnemy(e, e.boss && b.bossMul ? b.edmg * b.bossMul : b.edmg, b.owner, b.src, e.x - b.x, e.y - b.y);
			if (b.burn && !e.dead) this.burn(e, b.owner, b.edmg * b.burn.frac, b.burn.dur, undefined, b.src);
			if (b.kb && !e.dead && !e.boss) this.knock(e, b.x, b.y, b.kb);
		}
		if (b.then) b.then(b);
		if (b.pdmg > 0) {
			for (const h of this.heroes.values()) {
				const rr = b.r + PLAYER_RADIUS;
				if (h.st === 0 && h.iframes <= 0 && dist2(h.x, h.y, b.x, b.y) < rr * rr) {
					this.hurtPlayer(h, b.pdmg, b.from ?? (b.kind === 2 ? 'elite:blast' : 'bloater:blast'), this.time, h, undefined, b.src);
				}
			}
		}
		if (b.owner) this.breakAround(b.x, b.y, b.r, b.owner);
	}

	dropGem(x, y, xp, gold = false, enemyId) {
		let cool = false;
		if (this.gems.length >= MAX_GEMS) {
			// G1: fold the gem farthest from every player into the new one, so XP never drifts out of reach.
			let wi = 0, wd = -1;
			for (let i = 0; i < this.gems.length; i++) {
				const g = this.gems[i];
				let d = Infinity;
				for (const h of this.heroes.values()) {
					const dd = dist2(g.x, g.y, h.x, h.y);
					if (dd < d) d = dd;
				}
				if (d > wd) {
					wd = d;
					wi = i;
				}
			}
			const far = this.gems[wi];
			if (this.isLiving || this.forgeLevels) {
				// Consolidate an outlying pair in place. Never transfer an old
				// cache to a fresh kill near a player, even under heavy load.
				let other, nearest = Infinity;
				for (const g of this.gems) if (g !== far) {
					const d = dist2(far.x,far.y,g.x,g.y);
					if (d < nearest) { nearest = d; other = g; }
				}
				other.xp += far.xp;
				other.base += far.base;
				other.gold ||= far.gold;
				other.cool ||= far.cool;
			} else {
				xp += far.xp;
				cool = far.cool;
			}
			this.gems[wi] = this.gems[this.gems.length - 1];
			this.gems.pop();
		}
		const id = this.nextId++;
		if (enemyId !== undefined && this.smithyClock?.forgeLevels) (this.enemyDrops ??= []).push(enemyId, id);
		this.gems.push({ id, x, y, xp, gold, pull: null, born: this.time, cool, base: xp,
			...(this.smithyClock?.forgeLevels ? { from: { x, y } } : {}) });
	}

	// G1: gems farther than FAR from all players are merged next to the nearest one, at the edge of the view.
	sweepFarGems(alive) {
		if (this.isLiving || this.forgeLevels) return;
		const groups = new Map();
		let j = 0;
		for (const g of this.gems) {
			let best = null, bd = Infinity;
			for (const h of alive) {
				const d = dist2(g.x, g.y, h.x, h.y);
				if (d < bd) {
					bd = d;
					best = h;
				}
			}
			if (bd <= FAR_DIST2 || g.pull) {
				this.gems[j++] = g;
				continue;
			}
			let gr = groups.get(best);
			if (!gr) groups.set(best, gr = { xp: 0, sx: 0, sy: 0, n: 0, cool: false });
			gr.xp += g.xp;
			if (g.cool) gr.cool = true;
			gr.sx += g.x;
			gr.sy += g.y;
			gr.n++;
		}
		this.gems.length = j;
		for (const [h, gr] of groups) {
			const dx = gr.sx / gr.n - h.x, dy = gr.sy / gr.n - h.y;
			const d = Math.hypot(dx, dy) || 1;
			this.gems.push({ id: this.nextId++, x: h.x + (dx / d) * GEM_SWEEP_PLACE, y: h.y + (dy / d) * GEM_SWEEP_PLACE, xp: gr.xp, gold: false, pull: null,
				born: this.time, cool: gr.cool, base: gr.xp });
		}
	}

	groundCallBlocked() {
		return this.events.active || this.eventSlots?.route || this.eventSlots?.hunt || this.peak
			|| this.caravan?.status === 'guarded' || this.caravan?.status === 'open' || this.outposts?.status === 'active';
	}

	placeGroundCall(alive) {
		if (this.groundCallBlocked() || !this.gems.some(g => g.cool)) return;
		const party = alive.filter(h => !h.offline && h.st === 0);
		if (!party.length) return;
		// Та же близость, что у групп в натиске «Кольцо». При равенстве остаётся первая группа.
		let group = [];
		for (const h of party) {
			const near = party.filter(o => dist2(o.x, o.y, h.x, h.y) <= 320 ** 2);
			if (near.length > group.length) group = near;
		}
		const cx = group.reduce((sum, h) => sum + h.x, 0) / group.length;
		const cy = group.reduce((sum, h) => sum + h.y, 0) / group.length;
		const [min, mid, max] = this.fin ? [200, 250, 300] : [350, 425, 500];
		const enemies = this.enemies.filter(e => !e.dead);
		const bosses = enemies.filter(e => e.boss);
		const warnings = this.groundCallWarnings.filter(w => w.until > this.time).map(w => w.event);
		for (const ev of this.fx) if (ev[0] === 'warn' || ev[0] === 'bline') warnings.push(ev);

		const occupied = [
			...this.items.filter(it => !it.groundCall),
			...(this.mapFinds?.stakes ?? []).filter(s => !s.taken),
		];
		for (const h of this.heroes.values()) {
			const state = h.arsenalState;
			if (state?.smithAnvil) occupied.push(state.smithAnvil);
			if (state?.oldAnvils) occupied.push(...state.oldAnvils);
		}
		const findSpot = (ox, oy) => {
			let spot, clearance = 48;
			for (const radius of [mid, max, min]) {
				for (let i = 0; i < 32; i++) {
					const angle = i * Math.PI / 16;
					const x = Math.round(ox + radius * Math.cos(angle)), y = Math.round(oy + radius * Math.sin(angle));
					if (Math.max(Math.abs(x), Math.abs(y)) > WORLD_LIMIT) continue;
					if (party.some(h => dist2(x, y, h.x, h.y) < min ** 2)) continue;
					// Рисунок целиком помещается на ПК 1280×720 хотя бы у одного героя этой группы.
					if (!group.some(h => Math.abs(h.y - y) <= 320 && dist2(x, y, h.x, h.y) <= max ** 2)) continue;
					if (this.fin && dist2(x, y, this.fin.cx, this.fin.cy) > (this.fin.r1 - PLAYER_RADIUS) ** 2) continue;
					if (bosses.some(e => (e.x - cx) * (x - cx) + (e.y - cy) * (y - cy) > 0)) continue;
					if (warnings.some(ev => groundCallInWarning(x, y, ev))) continue;
					if (occupied.some(p => dist2(x, y, p.x, p.y) <= 64 ** 2)) continue;
					let gap = Infinity;
					for (const e of enemies) gap = Math.min(gap, Math.hypot(e.x - x, e.y - y) - e.r);
					if (gap > clearance) { spot = { x, y }; clearance = gap; }
				}
			}
			return spot;
		};
		// У широкой группы центр может быть окружён своими героями. Ищем и от её края.
		let spot = findSpot(cx, cy);
		for (const h of group) {
			if (spot) break;
			if (h.x !== cx || h.y !== cy) spot = findSpot(h.x, h.y);
		}
		if (!spot) return;
		const old = this.items.findIndex(it => it.groundCall);
		if (old >= 0) this.items.splice(old, 1);
		const item = this.dropItem('magnet', spot.x, spot.y);
		if (item) {
			item.groundCall = true;
			item.life = Infinity;
		}
	}

	dropItem(type, x, y) {
		// In living mode the speed pickup helps the player reach drops.
		if (this.isLiving && type === 'magnet') type = 'feather';
		if (this.smithyClock && type === 'feather') return this.dropGem(x, y, 10, true);
		if (this.items.length >= MAX_ITEMS) {
			let i = this.items.findIndex((it) => it.type !== ITEM_INDEX.chest && !it.groundCall);
			if (i < 0 && (type === 'chest' || type === 'star')) i = this.items.findIndex(it => it.groundCall);
			if (i < 0) return null;
			this.items.splice(i, 1);
		}
		const it = { id: this.nextId++, type: ITEM_INDEX[type], x, y, life: type === 'chest' ? ITEM_LIFE * 2 : ITEM_LIFE };
		this.items.push(it);
		return it;
	}

	updateItems(dt, alive) {
		if (!this.items.length) return;
		const squadInFlight = !alive.length && this.heroes.values().some(h => h.flight);
		let j = 0;
		for (const it of this.items) {
			if (!(squadInFlight && (it.slotReward || it.starfall))) it.life -= dt;
			if (it.life <= 0) continue;
			let taker = null;
			for (const h of alive) {
				if (h.offline && this.forgeLevels && it.type === ITEM_INDEX.magnet) continue;
				if (h.st === 0 && (dist2(h.x, h.y, it.x, it.y) < ITEM_PICK_R * ITEM_PICK_R || ((it.starfall || it.slotReward) && touches(h,it,ITEM_PICK_R)))) {
					taker = h;
					break;
				}
			}
			if (taker) this.useItem(taker, it, alive);
			else if (!it.groundCall || !this.fin || groundCallReachable(this.fin, it.x, it.y)) this.items[j++] = it;
		}
		this.items.length = j;
	}

	useItem(h, it, alive) {
		const type = ITEM_TYPES[it.type];
		this.fx.push(['item', h.pid, it.type, Math.round(it.x), Math.round(it.y)]);
		const now = this.time;
		switch (type) {
			case 'dew':
				if (this.isLiving) livingHeal(this,h,ITEMS.dew.heal);
				else h.hp = Math.min(h.maxHp, h.hp + ITEMS.dew.heal);
				shareCup(this, h);
				break;
			case 'magnet':
				if (this.forgeLevels) {
					for (const g of this.gems) this.collectGem(h, g.xp, g.cool, g);
					if (this.gems.length) h.gemStep[8] = 2;
					this.gems.length = 0;
				} else for (const g of this.gems) g.pull = h;
				break;
			case 'rage': {
				const R = ITEMS.rage.radius;
				for (const o of alive) if (o.st === 0 && dist2(o.x, o.y, h.x, h.y) < R * R) o.rageT = now + ITEMS.rage.dur;
				break;
			}
			case 'cracker': {
				if (this.isLiving) { h.cracker = (h.cracker ?? 0) + 1; break; }
				const R = ITEMS.cracker.radius;
				for (const e of this.enemies) {
					if (e.dead || dist2(e.x, e.y, h.x, h.y) >= R * R) continue;
					this.hurtEnemy(e, e.boss || e.elite || e.def.special ? e.maxHp * ITEMS.cracker.bigFrac : e.hp + 1, h, SRC_CRACKER);
				}
				break;
			}
			case 'slowtime': {
				const R = ITEMS.slowtime.radius;
				for (const e of this.enemies) {
					if (e.dead || dist2(e.x, e.y, h.x, h.y) >= R * R) continue;
					this.slowEnemy(e, ITEMS.slowtime.slow, ITEMS.slowtime.dur, h);
				}
				break;
			}
			case 'feather':
				h.rerolls++;
				h.bans++;
				if (h.offer) this.sendOffer(h);
				break;
			case 'chest':
				// Shared like a boss chest: elites do not multiply with players, so every hero (downed too) gets an offer,
				// the one who opened it with the boost (v18.1).
				this.fx.push(['open', h.pid, Math.round(it.x), Math.round(it.y)]);
				if (this.smithyClock) this.smithyClock.eliteChests++;
				for (const o of this.heroes.values()) this.grantOffer(o, o === h, CHEST_FLOOR.elite, false, o === h || !this.bigParty());
				break;
			case 'star':
				if (it.starfall) this.eventSlots.collectShard(it);
				else this.events.starShard();
				break;
		}
	}

	// Breakable props (deterministic per tile, see content.js) break from any hit that covers them.
	breakAround(x, y, r, h) {
		const R = r + BREAK_R;
		const tx0 = Math.floor((x - R) / BREAK_TILE), tx1 = Math.floor((x + R) / BREAK_TILE);
		const ty0 = Math.floor((y - R) / BREAK_TILE), ty1 = Math.floor((y + R) / BREAK_TILE);
		for (let tx = tx0; tx <= tx1; tx++) {
			for (let ty = ty0; ty <= ty1; ty++) {
				const b = breakableAt(tx, ty);
				if (!b || dist2(b.x, b.y, x, y) >= R * R) continue;
				const key = tx * 100003 + ty;
				if (this.broken.has(key)) continue;
				this.broken.add(key);
				this.brokenList.push(tx, ty);
				this.breakProp(b, h);
			}
		}
	}

	breakProp(b, h) {
		let r = Math.random() * BREAK_DROP_TOTAL;
		let drop = BREAK_DROPS[0][0];
		for (const [id, w] of BREAK_DROPS) {
			if ((r -= w) <= 0) {
				drop = id;
				break;
			}
		}
		this.fx.push(['brk', b.tx, b.ty]);
		// В Кузне общий зов размещает расписание. Из разбитого предмета остаётся обычная горсть опыта.
		if (drop === 'gems' || (this.forgeLevels && drop === 'magnet')) {
			for (let i = 0; i < 5; i++) {
				const a = (i / 5) * Math.PI * 2;
				this.dropGem(b.x + Math.cos(a) * 18, b.y + Math.sin(a) * 18, 3);
			}
		} else {
			this.dropItem(drop, b.x, b.y);
		}
	}

	compactEnemies() {
		let j = 0;
		for (const e of this.enemies) if (!e.dead) this.enemies[j++] = e;
		this.enemies.length = j;
	}

	updatePlayers(dt, alive) {
		const near = this.q1;
		const now = this.time;
		const fog = this.events.active?.id === 'fog';
		this.updateBuffs(alive);
		// Settle endpoint gift reservations even for a recipient downed earlier in this tick.
		for (const h of this.heroes.values()) expireWardGift(h, now);
		for (const h of alive) {
			if (h.st !== 0) continue;
			if (h.contactFrameEnd !== now) h.iframes = Math.max(0, h.iframes - dt);
			if (h.mods.regen > 0 && !h.bossItems?.riseAt) {
				if (this.isLiving) livingHeal(this,h,h.mods.regen * dt);
				else h.hp = Math.min(h.maxHp, h.hp + h.mods.regen * dt);
			}

			// A fast crossing enemy can end outside the hero segment's grid cells.
			// Only real dash travel uses the early body pass; a wholly rejected ray keeps ordinary endpoint contact.
			const contacts = hasActualDash(h) ? [] : this.grid.query(h.x, h.y, PLAYER_RADIUS + MAX_ENEMY_R, near);
			for (const e of contacts) {
				if (e.dead || ((e.outpost || e.caravan) && e.guardReadyAt > now) || e.hordeReadyAt > now) continue;
				const min = e.r + PLAYER_RADIUS;
				const distance = dist2(e.x, e.y, h.x, h.y);
				if (distance >= min * min) continue;
				if (e.hornCarrier || ignoresBat(h,e) || harmless(e) || overhead(h, e, now)) continue;
				if (e.ai === 'exploder') {
					if (e.fuseT <= 0) {
						e.fuseT = e.def.fuse;
						e.fuseBy = null;
					}
					continue;
				}
				// Observe the body event that freeze suppresses only after early shots
				// have established this hero's actual endpoint protection.
				if (e.frozenT > now && h.iframes <= 0 && e.dmg > 0 && !(e.immuneT > now)) controlTick(e, now, dt, 'lock', this.controlCredited);
				if (h.iframes > 0 || e.dmg <= 0 || e.frozenT > now || e.immuneT > now || e.goldUntil > now || e.glassUntil > now) continue;
				this.bodyContact(h, e);
				if (h.st !== 0) break;
			}
			if (h.st !== 0) continue;
			this.breakAround(h.x, h.y, PLAYER_RADIUS, h);
			if (this.isLiving) {
				if (this.time > h.liveAimUntil || h.offline) h.liveAim = null;
				livingTick(this,h,dt);
				this.sampleDamage(h);
				continue;
			}
			for (const [id, w] of h.weapons) this.updateWeapon(h, id, w, dt);
			this.updateRelics(h, dt);
			this.sampleDamage(h);
			heroVerbTick(this, h, dt);
		}
	}

	// Bond (+dmg per ally nearby, +2% to allies near a bond holder) and Banner (+dmg inside its radius).
	updateBuffs(alive) {
		const now = this.time;
		if (this.steams.length && this.steams[0].t <= now) this.steams = this.steams.filter((c) => c.t > now);
		if (this.banners.length) this.banners = this.banners.filter((b) => b.t > now);
		for (const h of alive) {
			h.bondMul = 1;
			for (const b of this.banners) if (dist2(h.x, h.y, b.x, b.y) < b.r * b.r) h.bannerT = now + 0.2;
		}
		if (alive.length < 2) return;
		for (const h of alive) {
			let n = 0, holders = 0;
			for (const o of alive) {
				if (o === h || dist2(o.x, o.y, h.x, h.y) > BOND_R * BOND_R) continue;
				n++;
				if (o.mods.bond > 0) holders++;
			}
			h.bondMul = 1 + h.mods.bond * Math.min(3, n) + BOND_ALLY * holders;
		}
	}

	healSupport(owner, target, amount, field = false) { return healSupport(this, owner, target, amount, field); }


	hurtPlayer(h, dmg, from = 'other', contactAt = this.time, contact = h, fanDodgers, source) {
		if (!from.startsWith('boss:') && hideKind(this,h) === 'blink' && (h.dash || h.bossItems.ghostUntil > contactAt)) return;
		if (h.st === AIRBORNE || h.bossItems?.riseAt > this.time || (h.dashPath?.ferry && !from.startsWith('boss:'))) return;
		if (h.bossItems?.shieldUntil > contactAt && contactAt >= h.bossItems.shieldUntil-3 && !from.startsWith('boss:')) {
			delete h.bossItems.shieldUntil;
			return;
		}
		// Swept contacts use their entry time; ordinary/early AI hazards use this.time.
		// Only gift eligibility uses contactAt: do not rewind the room or other perks.
		if (h.arsenal) dmg *= arsenalIncoming(h.hero, from, this.heroes.size);
		const gift = expireWardGift(h, contactAt);
		const mail = mailMul(h); // #677 «Кольчуга» cuts what is left after armour
		const prevented = Math.min(h.hp, Math.max(1, (dmg * (h.altarCurseT > this.time ? ALTAR_DEALS[1].takenMul : 1) * h.trait.dmgTaken - h.mods.armor - h.guard) * mail));
		if (h.ward > 0 || gift) {
			(gift?.owner ?? h).support.blocked += prevented;
			this.wardAbsorb(h, contactAt);
			return;
		}
		if ((h.verb && blockHeroHit(this, h)) || this.cloakBlock(h, from) || (h.arsenal && blockWithLine(this, h))) { h.support.blocked += prevented; return; }
		const guard = h.guard;
		h.guard = 0;
		if (h.altarCurseT > this.time) dmg *= ALTAR_DEALS[1].takenMul;
		if (this.isLiving) {
			dmg *= (LIVING_PRESSURE[this.heroes.size - 1] ?? 1) / (1 + .12 * (h.build.armor ?? 0));
		} else {
			dmg *= coverMul(this, h); // #232 «Рубеж»: inside a standing Guard's ring
			onHeroHurt(this, h);
		}
		const incoming = Math.max(1, (dmg * h.trait.dmgTaken - h.mods.armor - guard) * mail);
		const lost = Math.min(h.hp, wardHit(this, h, incoming * (1 - .08*Math.min(5,Math.floor((h.bossItems?.pack || 0)/5))) * (hideKind(this,h) === 'armored' ? .65 : 1), nativeItemStrike, source));
		h.hp -= lost;
		if (lost > 0) itemWound(this,h);
		h.taken += lost; // #138 «Перо невредимого»
		const stopped = stopTime(this, h, h.hp + lost);
		const saved = !stopped && h.hp <= 0 && (activateAegis(this, h) || this.tryTotem(h, from));
		this.runLog?.hurt(this, h, lost, from, fanDodgers);
		h.iframes = h.bossItems?.riseAt > this.time ? 2 : saved ? Math.max(PLAYER_IFRAMES, RELIC_TOTEM.iframes) : PLAYER_IFRAMES;
		this.fx.push(['hurt', h.pid]);
		if (this.isLiving && this.fin?.lord && from.startsWith('boss:')) {
			this.fx.push(['lcontact', contact.x, contact.y, round3(contactAt)]);
		}
		if (h.hp <= 0) {
			h.hp = 0;
			h.st = 1;
			lightCandle(this, h);
			if (this.isLiving) h.liveAim = null;
			h.rev = 0;
			h.downT = this.time;
			this.countDown(h, from);
			this.horde?.combat.clearHero(h);
			this.fx.push(['down', h.pid]);
			this.events.onDown(h);
			this.reportDown(h, from);
		} else if (h.arsenal && !h.bossItems?.riseAt) spendBandage(this, h);
	}

	// #155: in the Horde the downed hero alone learns what finished them (a direct message, not the snapshot).
	reportDown(h, from) {
		if (!this.isHorde || !this.runLog) return;
		const report = this.runLog.downReport(this, h, from);
		h.downCause = { cause: report.cause, downT: h.downT, roundId: this.horde.roundId };
		this.send(h.pid, { t: 'down-report', pid: h.pid, ...report });
	}

	// #151 wave 2: what downed this hero this run (enemy kind, «boss:dash» → «boss»), for «Вас валил …» on item cards.
	countDown(h, from) {
		loseDashControl(this, h);
		h.findHand = null;
		h.findReviveFloor = 0;
		if (this.fin?.hold?.pid === h.pid) this.fin.hold = null;
		const key = String(from ?? 'other').split(':')[0];
		(h.downsBy ??= {})[key] = (h.downsBy[key] ?? 0) + 1;
		this.anyDown = true; // #138: kept for the whole run, a fallen hero who leaves still spoils «Знамя стаи»
	}

	// #168 «фокус» of a control duo: the boss within range — control does not hold him, so the strike goes there —
	// otherwise the enemy nearest to the point.
	focusEnemy(x, y, range) {
		let best = null, bd = range * range;
		for (const e of this.enemies) {
			if (e.dead || !e.boss) continue;
			const d = dist2(x, y, e.x, e.y);
			if (d <= bd) { bd = d; best = e; }
		}
		return best ?? this.nearestEnemies(x, y, 1, range)[0] ?? null;
	}

	nearestEnemies(x, y, count, range) {
		const r2max = range * range;
		const picked = [];
		for (let k = 0; k < count; k++) {
			let best = null, bd = r2max;
			for (const e of this.enemies) {
				if (e.dead || picked.includes(e)) continue;
				const d = dist2(x, y, e.x, e.y);
				if (d < bd) {
					bd = d;
					best = e;
				}
			}
			if (!best) break;
			picked.push(best);
		}
		return picked;
	}

	// Up to `count` points in the densest groups within `range` (most neighbors in DENSE_R among the 12 nearest).
	densestPoints(h, count, range) {
		const cand = this.nearestEnemies(h.x, h.y, 12, range);
		if (!cand.length) return [];
		const scored = cand.map((c) => {
			let n = 0;
			for (const o of this.grid.query(c.x, c.y, DENSE_R, this.q3)) if (!o.dead && dist2(o.x, o.y, c.x, c.y) < DENSE_R * DENSE_R) n++;
			return [n, c];
		});
		scored.sort((a, b) => b[0] - a[0]);
		const out = [];
		for (const [, c] of scored) {
			if (out.length >= count) break;
			if (out.some((p) => dist2(p.x, p.y, c.x, c.y) < 50 * 50)) continue;
			out.push({ x: c.x, y: c.y });
		}
		for (let i = 0; out.length < count; i++) {
			const p = out[i % out.length];
			const a = Math.random() * Math.PI * 2;
			out.push({ x: p.x + Math.cos(a) * 60, y: p.y + Math.sin(a) * 60 });
		}
		return out;
	}

	weaponSource(h, src) {
		const context = this.weaponContext;
		if (!context || context.h !== h || src.weapon !== context.part || src.lineage || src.react || src.raw) return src;
		return { ...src, weapon: context.weapon, component: context.part, scale: context.scale, lineage: true };
	}

	updateWeapon(h, id, w, dt) {
		if (DUOS[id]) {
			w.parts ??= DUOS[id].parts.map((part) => ({ id: part, lvl: duoPartLevel(w.lvl), t: 0.2 }));
			const previous = this.weaponContext;
			try {
				for (const part of w.parts) part.lvl = Math.max(part.lvl, duoPartLevel(w.lvl));
				this.weaponContext = { h, weapon: id, part: id,
					scale: (DUOS[id].signaturePower ?? DUO_SIGNATURE_POWER) * duoLineagePower(w.lvl, w.parts) };
				this.castVerbWeapon(h, id, w, dt);
			} finally { this.weaponContext = previous; }
			return;
		}
		this.castVerbWeapon(h, id, w, dt);
	}

	// #232: a cast that starts this tick gets the verb's cooldown factor; Ведьма's double re-casts her own weapons.
	castVerbWeapon(h, id, w, dt) {
		if (h.smithy?.items && !h.arsenal) dt *= forgeHaste(h, this.time);
		const before = w.t;
		const ready = h.arsenal ? arsenalReady(w.t, dt) : w.t <= dt;
		const echo = ready && echoes(h, id) ? { ...w } : null;
		const twins = echo && h.smithy?.items ? {} : null;
		const beforeId = this.nextId, beforeDamage = h.dmg, beforeTimers = this.timers.length;
		this.castWeapon(h, id, w, dt, 1, twins);
		if (!h.arsenal && w.t > before) w.t *= castCdMul(this, h, id);
		if (!echo || (this.nextId === beforeId && h.dmg === beforeDamage && this.timers.length === beforeTimers)) return;
		const d = doublePos(this, h), saved = SRC[id], x = h.x, y = h.y, dmgMul = h.mods.dmgMul;
		SRC[id] = { ...saved, echo: true };
		h.x = d.x;
		h.y = d.y;
		// The echo's share goes through the hero's damage multiplier: some casts (Путеводная звезда, Сияние, Светоч…)
		// compute their damage from h.mods and ignore castWeapon's damageScale.
		h.mods.dmgMul = dmgMul * HERO_VERBS.witch.damage;
		try {
			this.castWeapon(h, id, echo, dt, 1, twins);
		} finally {
			SRC[id] = saved;
			h.mods.dmgMul = dmgMul;
			h.x = x;
			h.y = y;
		}
		this.fx.push(['buildring', Math.round(d.x), Math.round(d.y), 24, 0]);
	}

	castWeapon(h, id, w, dt, damageScale = 1, twins = null) {
		if (h.smithy) {
			const cast = h.arsenal ? castArsenal : h.smithy.items ? castForgeWeapon : castSmithy;
			if (cast(this, h, id, w, dt, damageScale, this.weaponSource(h, SRC[id]), twins)) return;
		}
		const L = attackLevel(id, w.lvl, w.oc, h.mods, w.parts);
		const oc = overclockId(id, w.oc);
		const { cdMul, areaMul, amount, durMul } = h.mods;
		const dmgMul = h.mods.dmgMul * damageScale;
		const src = this.weaponSource(h, SRC[id]);
		if (DUOS[id]?.effect) {
			if (L.charges) this.wardTick(h, w, L, dt);
			w.castT = (w.castT ?? 0) - dt;
			if (w.castT <= 0) w.castT = castConfluence(this, h, L, src, DUOS[id].effect) ? L.castCd * cdMul : 0.15;
			return;
		}
		switch (id) {
			case 'orbit':
				this.orbitHits(h, L, dmgMul, areaMul, amount);
				return;
			case 'windmill':
				this.windmillHits(h, L, dmgMul, areaMul, amount);
				return;
			case 'orrery':
				this.orreryTick(h, w, L, dt);
				return;
			case 'tripwire':
				this.tripwireTick(h, w, L, dt);
				return;
			case 'millstones':
				this.millstoneHits(h, L);
				return;
			case 'moonblade':
				this.moonbladeHits(h, L);
				return;
			case 'ward':
			case 'bastion':
				this.wardTick(h, w, L, dt);
				return;
			case 'phalanx':
				this.wardTick(h, w, L, dt);
				w.a = (w.a ?? 0.5) - dt;
				if (w.a <= 0) w.a = this.phalanxWall(h, L) ? L.atkCd * cdMul : 0.2;
				return;
			case 'firewheel':
				this.firewheelTick(h, w, L, dt);
				return;
			case 'guide':
				this.guideTick(h, w, L, dt);
				return;
			case 'glow':
				w.t -= dt;
				if (w.t <= 0) w.t = this.glowTick(h, L) ? L.tick : 0.2;
				return;
			case 'dome':
				this.wardTick(h, w, L, dt);
				w.a = (w.a ?? 0.2) - dt;
				if (w.a <= 0) {
					w.a = L.tick;
					this.domeTick(h, L);
				}
				return;
			case 'riposte':
				this.wardTick(h, w, L, dt);
				w.a = (w.a ?? 0.3) - dt;
				if (w.a <= 0) w.a = this.riposteSwing(h, L) ? L.atkCd * cdMul : 0.1;
				return;
			case 'rod':
				this.wardTick(h, w, L, dt);
				w.a = (w.a ?? 0.3) - dt;
				if (w.a <= 0) w.a = this.rodStrikes(h, L) ? L.atkCd * cdMul : 0.2;
				return;
			case 'whirlwind':
				this.whirlwindTick(h, w, L, dt);
				return;
			case 'icefortress': // #231 wave 1
				icefortressTick(this, h, w, L);
				return;
			case 'pitch':
				w.t -= dt;
				if (w.t <= 0) w.t = this.pitchTick(h, L) ? L.every : 0.05;
				return;
			case 'stormlight':
				this.stormlightTick(h, w, L, dt);
				return;
			case 'beacon':
				this.beaconTick(h, w, L, dt);
				return;
			case 'aurora':
			case 'blizzard':
				w.p = (w.p ?? L.pulse) - dt;
				if (w.p <= 0) {
					w.p = L.pulse * cdMul;
					this.auroraPulse(h, L, 1);
				}
				break;
			case 'tocsin':
				w.p = (w.p ?? L.wave) - dt;
				if (w.p <= 0) {
					w.p = L.wave;
					this.tocsinWave(h, L);
				}
				break;
		}
		w.t -= dt;
		if (w.t > 0) return;
		const dmg = L.dmg * dmgMul;
		switch (id) {
			case 'prism':
				w.t = this.prismAttack(h, L, dmg, src) ? L.cd * cdMul : 0.2;
				return;
			case 'tuning':
				w.t = this.tuningWave(h, L, dmg, src) ? L.cd * cdMul : 0.2;
				return;
			case 'anchor':
				w.t = this.anchorPull(h, L, dmg, src) ? L.cd * cdMul : 0.2;
				return;
			case 'bolt':
			case 'swarm': {
				const count = L.count + amount;
				const targets = this.nearestEnemies(h.x, h.y, count, BOLT_RANGE);
				if (!targets.length) {
					w.t = 0.1;
					return;
				}
				if (oc === 'ball') {
					// One big slow spark carries the damage of the whole volley and keeps seeking after every hit.
					const t = targets[0];
					this.addProjectile(h, 'bolt', Math.atan2(t.y - h.y, t.x - h.x), L.speed * 0.7, dmg * count * 0.34, L.pierce + 4, 3, t, 0, { src, r: 13, seek: true, big: 1 });
					w.t = L.cd * cdMul;
					return;
				}
				if (oc === 'ring') {
					const n = count * 2;
					w.rot = (w.rot ?? 0) + 0.4;
					for (let i = 0; i < n; i++) this.addProjectile(h, 'bolt', w.rot + (i * Math.PI * 2) / n, L.speed, dmg * 0.75, L.pierce, 1.2, null, 0, { src });
					w.t = L.cd * cdMul;
					return;
				}
				for (let i = 0; i < count; i++) {
					const t = targets[i % targets.length];
					const a = Math.atan2(t.y - h.y, t.x - h.x) + (i - (count - 1) / 2) * 0.25;
					this.addProjectile(h, 'bolt', a, L.speed, dmg, L.pierce, 2.5, t, 0, { src, split: L.split ?? 0 });
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'knives': {
				// Aim at the nearest enemy: players usually run away from the horde, so facing would shoot into empty space.
				const count = L.count + amount;
				const target = this.nearestEnemies(h.x, h.y, 1, KNIFE_AIM_RANGE)[0];
				const base = target ? Math.atan2(target.y - h.y, target.x - h.x) : Math.atan2(h.fy, h.fx);
				for (let i = 0; i < count; i++) {
					this.addProjectile(h, 'knife', base + (i - (count - 1) / 2) * L.spread, L.speed, dmg, L.pierce, oc === 'fan' ? 0.5 : 1.1, null, 0, { seek: oc === 'ricochet' });
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'sickle': {
				const count = L.count + amount;
				const range = L.range * areaMul;
				const targets = this.nearestEnemies(h.x, h.y, count, range + 60);
				if (!targets.length) {
					w.t = 0.1;
					return;
				}
				for (let i = 0; i < count; i++) {
					const t = targets[i % targets.length];
					const spread = i < targets.length ? 0 : (i - targets.length + 1) * 0.5;
					const a = oc === 'whirl' ? (w.rot ?? 0) + (i * Math.PI * 2) / count : Math.atan2(t.y - h.y, t.x - h.x) + spread;
					const speed = L.speed * h.mods.speedMul; // Серп + Лёгкость
					const trail = w.imprint === 'frost' ? { acc: 0, every: 0.11, r: 24, life: 1.6, slow: 0.3 } : null;
					this.addProjectile(h, 'sickle', a, speed, dmg, Infinity, (range / speed) * 2 + 1.5, null, range / speed, { trail, returnTrail: !!trail });
				}
				if (oc === 'whirl') w.rot = (w.rot ?? 0) + 0.5;
				w.t = L.cd * cdMul;
				return;
			}
			case 'thundermarks': // #231 wave 1
				thundermarksCast(this, h, w, L, dmg, src);
				return;
			case 'nighthunter':
				nighthunterCast(this, h, w, L, dmg, src);
				return;
			case 'firestep':
				firestepCast(this, h, w, L, dmg, src);
				return;
			case 'whip': {
				const range = L.range * areaMul;
				const back = stanceBack(h, L.back); // #232 a standing Guard cuts behind him too
				const swing = back === L.back ? L : { ...L, back };
				this.whipSwing(h, swing, range, dmg);
				if (oc === 'twin') {
					const equipped = h.weapons.get(id);
					this.after(0.25, () => {
						if (h.st !== 0 || h.weapons.get('whip') !== equipped) return;
						this.whipSwing(h, swing, range, dmg);
					});
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'aura':
			case 'tocsin': {
				const r = L.radius * areaMul;
				if (L.heal) {
					for (const o of this.heroes.values()) {
						if (o !== h && o.st === 0 && dist2(o.x, o.y, h.x, h.y) < r * r) this.healSupport(h, o, L.heal * L.tick, true);
					}
				}
				const near = this.grid.query(h.x, h.y, r + MAX_ENEMY_R, this.q2);
				const chill = h.passives.has('frostcore'); // Ореол + Ледяное сердце
				for (const e of near) {
					const rr = r + e.r * 0.5;
					if (e.dead || dist2(e.x, e.y, h.x, h.y) >= rr * rr) continue;
					let heat = 1;
					if (id === 'aura') {
						const key = h.pid + ':' + src.weapon;
						const prev = e.auraContact?.[key];
						const held = prev && this.time - prev.last <= L.tick + 0.15 ? Math.min(2, prev.held + this.time - prev.last) : 0;
						(e.auraContact ??= {})[key] = { held, last: this.time };
						heat += held * 0.25;
						if (held >= 2 && !(e.heatFxT > this.time)) {
							e.heatFxT = this.time + 0.7;
							this.fx.push(['buildring', Math.round(e.x), Math.round(e.y), 22, 3]);
						}
					}
					this.hurtEnemy(e, dmg * heat, h, src);
					if (chill && !e.dead) this.slowEnemy(e, AURA_CHILL, L.tick + 0.2, h);
				}
				this.breakAround(h.x, h.y, r, h);
				if (oc === 'pulse') this.fx.push(['apulse', h.pid, Math.round(r)]);
				w.t = L.tick;
				return;
			}
			case 'frost': {
				const target = this.densestPoints(h, 1, L.radius * areaMul)[0];
				if (!target) { w.t = 0.2; return; }
				const a = Math.atan2(target.y - h.y, target.x - h.x);
				const wave = { id: this.nextId++, owner: h, x: h.x, y: h.y, dx: Math.cos(a), dy: Math.sin(a), distance: 0,
					range: L.radius * areaMul, width: L.width * areaMul, speed: 420, dmg, src, hit: new Set(),
					slow: L.slow, dur: L.dur * durMul, freeze: L.freeze * h.mods.ctrlMul * durMul };
				this.coldWaves.push(wave);
				this.fx.push(['coldwave', Math.round(h.x), Math.round(h.y), round3(a), Math.round(wave.range), Math.round(wave.width), wave.speed, wave.id]);
				if (w.imprint === 'sickle') for (const off of [-0.55, 0, 0.55])
					this.addProjectile(h, 'sickle', a + off, 320, dmg * 0.55, Infinity, 1.7, null, 0.46, { src });
				w.t = L.cd * cdMul;
				return;
			}
			case 'bomb':
			case 'molotov':
			case 'icebomb': {
				const lobKind = id === 'bomb' ? 0 : id === 'molotov' ? 1 : 2;
				// Overclocks: «Большой заряд» — one bomb (Echo widens it), «Кассета» — every bomb in a cross around one point.
				const n = oc === 'big' ? 1 : L.count + amount;
				const cross = oc === 'big' ? 0 : oc === 'cluster' ? n - 1 : id === 'bomb' && amount >= 2 ? amount : 0; // Петарда + Эхо
				const bigMul = oc === 'big' ? 1 + 0.1 * amount : 1;
				const thrown = this.throwBombs(h, n, L.fuse, lobKind, (x, y) => ({
					x, y, r: L.radius * areaMul * bigMul, pdmg: 0, edmg: dmg, owner: h, src, burn: id === 'bomb' ? BOMB_BURN : null,
					kind: lobKind === 0 ? 0 : lobKind === 1 ? 6 : 4,
					then: lobKind === 1 ? (b) => this.firePool(h, b, L, dmgMul, damageScale, src) : lobKind === 2 ? (b) => this.iceBurst(h, b, L, src) : null,
				}), cross);
				w.t = thrown ? L.cd * cdMul : 0.2;
				return;
			}
			case 'traps': {
				const target = this.nearestEnemies(h.x, h.y, 1, 260)[0];
				const d = target ? Math.hypot(target.x - h.x, target.y - h.y) || 1 : 1;
				const reach = Math.min(120, d * 0.7);
				const o = { r: L.radius * areaMul, dmg, root: L.root * h.mods.ctrlMul * durMul, splash: L.splash * areaMul, max: L.max, src, shards: oc === 'shards', uses: 2, rearm: 1.8 * cdMul, rootTargets: 2 + Math.floor(w.lvl / 2),
					...(target ? { x: h.x + (target.x - h.x) / d * reach, y: h.y + (target.y - h.y) / d * reach } : {}) }; // + Песочные часы
				if (oc === 'circle') {
					w.rot = (w.rot ?? 0) + 0.7;
					for (let k = 0; k < 3; k++) this.layTrap(h, { ...o, x: h.x + Math.cos(w.rot + k * 2.094) * 64, y: h.y + Math.sin(w.rot + k * 2.094) * 64 });
				} else this.layTrap(h, o);
				w.t = L.cd * cdMul;
				return;
			}
			case 'minefield':
				this.layTrap(h, { kind: 1, r: L.trigger * areaMul, dmg, blastR: L.radius * areaMul, kb: L.kb, recharge: L.recharge, max: L.max, src, burn: MINE_BURN, bossMul: L.bossMul });
				w.t = L.cd * cdMul;
				return;
			case 'thunderslash': {
				const range = L.range * areaMul;
				w.n = (w.n ?? 0) + 1;
				const big = w.n % 3 === 0;
				const ang = this.bladeAim(h, range);
				const hit = [];
				this.bladeArc(h, ang, L.arc, range, dmg, src, big ? 2 : 1, hit);
				this.bladeArc(h, ang + Math.PI, L.back, range, dmg, src, big ? 2 : 1, hit);
				// Every enemy hit becomes a lightning rod: a strike from the sky 0.3 s later, chaining on.
				const rods = hit.slice(0, 5);
				const chain = L.chain + h.trait.chainBonus;
				if (rods.length) this.after(0.3, () => { for (const e of rods) this.strikeAt(h, e, dmg * L.rodFrac, chain, src); });
				if (big) this.thunderFan(h, L, range, src, dmgMul);
				w.t = L.cd * cdMul;
				return;
			}
			case 'orb': {
				const pts = this.densestPoints(h, L.count + amount, 420);
				if (!pts.length) {
					w.t = 0.2;
					return;
				}
				for (const p of pts) {
					const o = {
						id: this.nextId++, owner: h, x: h.x, y: h.y, tx: p.x, ty: p.y, speed: L.speed, life: L.life,
						r: L.radius * areaMul, dmg, tick: L.tick, t: L.tick, boom: L.boom * dmgMul, boomR: L.boomR * areaMul, zap: (L.zap ?? 0) * dmgMul, src, aimT: ORB_AIM_EVERY,
					};
					this.orbs.push(o);
					this.fx.push(['orb', o.id, Math.round(o.x), Math.round(o.y), Math.round(o.tx), Math.round(o.ty), o.speed, round3(o.life), round3(this.time), Math.round(o.r)]);
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'fanback': {
				const count = L.count + amount;
				const range = L.range * areaMul;
				const target = this.nearestEnemies(h.x, h.y, 1, range + 200)[0];
				if (!target) {
					w.t = 0.1;
					return;
				}
				const base = Math.atan2(target.y - h.y, target.x - h.x);
				for (let i = 0; i < count; i++) {
					this.addProjectile(h, 'knife', base + (i - (count - 1) / 2) * L.spread, L.speed, dmg, Infinity, (range / L.speed) * 2 + 1.2, null, range / L.speed, { src });
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'frostsnare':
				this.layTrap(h, {
					r: L.radius * areaMul, dmg, root: L.root * h.mods.ctrlMul * durMul, max: L.max, src,
					frost: { r: L.waveR * areaMul, dmg: L.waveDmg * dmgMul, slow: L.slow, dur: L.slowDur * durMul, freeze: L.freeze * h.mods.ctrlMul * durMul },
				});
				w.t = L.cd * cdMul;
				return;
			case 'abatis':
				w.t = this.abatisSwing(h, L) ? L.cd * cdMul : 0.1;
				return;
			case 'harpoon': {
				const t = this.toughest(h, L.range * areaMul + 60);
				if (!t) {
					w.t = 0.2;
					return;
				}
				const a = Math.atan2(t.y - h.y, t.x - h.x), n = L.count + amount, range = L.range * areaMul;
				for (let i = 0; i < n; i++) {
					this.addProjectile(h, 'spear', a + (i - (n - 1) / 2) * 0.14, L.speed, dmg, L.pierce, (range / L.speed) * 2 + 1.2, null, range / L.speed, { src, kb: L.kb, r: L.width / 2 });
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'rockets': {
				const pts = this.densestPoints(h, L.count + amount, 420);
				if (!pts.length) {
					w.t = 0.2;
					return;
				}
				for (const p of pts) {
					const t = this.nearestEnemies(p.x, p.y, 1, 120)[0] ?? null;
					this.addProjectile(h, 'bolt', Math.atan2(p.y - h.y, p.x - h.x), L.speed, dmg, 1, 2.5, t, 0, {
						src, boom: { r: L.radius * areaMul, burn: L.burn },
					});
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'stingers': {
				const count = L.count + amount;
				const target = this.nearestEnemies(h.x, h.y, 1, KNIFE_AIM_RANGE)[0];
				const base = target ? Math.atan2(target.y - h.y, target.x - h.x) : Math.atan2(h.fy, h.fx);
				const drop = { r: L.dropR * areaMul, life: L.dropLife * durMul, dmg: L.dropDmg * dmgMul, tick: L.tick, max: L.max };
				for (let i = 0; i < count; i++) {
					this.addProjectile(h, 'knife', base + (i - (count - 1) / 2) * L.spread, L.speed, dmg, L.pierce, 1.1, null, 0, { src, drop });
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'firescythe': {
				const count = L.count + amount;
				const range = L.range * areaMul;
				const targets = this.nearestEnemies(h.x, h.y, count, range + 60);
				if (!targets.length) {
					w.t = 0.1;
					return;
				}
				for (let i = 0; i < count; i++) {
					const t = targets[i % targets.length];
					const a = Math.atan2(t.y - h.y, t.x - h.x) + (i < targets.length ? 0 : (i - targets.length + 1) * 0.5);
					const speed = L.speed * h.mods.speedMul;
					this.addProjectile(h, 'sickle', a, speed, dmg, Infinity, (range / speed) * 2 + 1.5, null, range / speed, {
						src, burnHit: L.burn,
						fire: { every: L.every, acc: L.every, r: L.patchR * areaMul, life: L.patchLife * durMul, dmg: L.patchDmg * dmgMul, tick: L.tick, burn: L.burn },
					});
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'icedisc': {
				const count = L.count + amount;
				const range = L.range * areaMul;
				const targets = this.nearestEnemies(h.x, h.y, count, range + 60);
				if (!targets.length) {
					w.t = 0.1;
					return;
				}
				for (let i = 0; i < count; i++) {
					const t = targets[i % targets.length];
					const a = Math.atan2(t.y - h.y, t.x - h.x) + (i < targets.length ? 0 : (i - targets.length + 1) * 0.5);
					this.addProjectile(h, 'icedisc', a, L.speed, dmg, Infinity, (range / L.speed) * 2 + 1.5, null, range / L.speed, {
						src, trail: { r: L.trailR * areaMul, life: L.trailLife * durMul, slow: L.trailSlow, every: 0.08, acc: 0 },
						freezeBack: L.freeze * h.mods.ctrlMul * durMul,
					});
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'aurora':
			case 'blizzard': {
				const r = L.radius * areaMul;
				for (const e of this.grid.query(h.x, h.y, r + MAX_ENEMY_R, this.q2)) {
					const rr = r + e.r * 0.5;
					if (e.dead || dist2(e.x, e.y, h.x, h.y) >= rr * rr) continue;
					this.hurtEnemy(e, dmg, h, src);
					if (!e.dead) this.slowEnemy(e, L.slow, L.tick + 0.2, h);
				}
				this.breakAround(h.x, h.y, r, h);
				w.t = L.tick;
				return;
			}
			case 'censer': {
				const z = {
					id: this.nextId++, owner: h, x: h.x, y: h.y, r: L.radius * areaMul, life: L.life * durMul, dmg, tick: L.tick, t: 0,
					slow: h.trait.puddleSlow, heal: L.heal, wet: true, src,
				};
				this.puddles.push(z);
				this.fx.push(['zk', z.id, 2]);
				w.t = L.every;
				return;
			}
			case 'lightning':
			case 'tempest': {
				const cand = [];
				const R2 = LIGHTNING_RANGE * LIGHTNING_RANGE;
				for (const e of this.enemies) if (!e.dead && dist2(e.x, e.y, h.x, h.y) < R2) cand.push(e);
				if (!cand.length) {
					w.t = 0.2;
					return;
				}
				if (id === 'tempest' || oc === 'near') cand.sort((a, b) => dist2(a.x, a.y, h.x, h.y) - dist2(b.x, b.y, h.x, h.y)); // the first strike hits the nearest
				for (let s = 0; s < L.strikes + amount && cand.length; s++) {
					const idx = id === 'tempest' && s === 0 ? 0 : Math.floor(Math.random() * cand.length);
					let t = cand[idx];
					if (oc === 'near') t = cand.shift();
					else {
						cand[idx] = cand[cand.length - 1];
						cand.pop();
					}
					this.fx.push(['zap', Math.round(t.x), Math.round(t.y - 320), Math.round(t.x), Math.round(t.y)]);
					const hit = [t];
					if (s === 0 && w.imprint === 'flask') {
						this.puddles.push({ id: this.nextId++, owner: h, x: t.x, y: t.y, r: 72 * areaMul, life: 2.4,
							dmg: dmg * 0.12, tick: 0.5, t: 0, wet: true, src: SRC.flask });
					}
					this.hurtEnemy(t, dmg, h, src, 0, 1);
					if (!t.dead && h.mods.emberHeat > 0 && t.heat > 0) { // Гроза + Уголёк: the bolt burns the heat at once
						const d = t.heat * EMBER.boltMul;
						t.heat = 0;
						this.hurtEnemy(t, d, h, SRC_EMBER);
					}
					// Tempest: a critical strike jumps further along the chain.
					const chain = L.chain + h.trait.chainBonus + (id === 'tempest' && this.lastCrit ? L.critChain : 0);
					for (let c = 0; c < chain; c++) {
						const next = this.nearestFrom(t, hit, CHAIN_RANGE);
						if (!next) break;
						this.fx.push(['zap', Math.round(t.x), Math.round(t.y), Math.round(next.x), Math.round(next.y)]);
						hit.push(next);
						this.hurtEnemy(next, dmg, h, src, next.x - t.x, next.y - t.y);
						t = next;
					}
					if (oc === 'blast') this.explode({ x: t.x, y: t.y, r: 70 * areaMul, pdmg: 0, edmg: dmg * 0.5, owner: h, kind: 0, src });
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'lantern':
				w.t = this.lanternTick(h, L, src) ? L.tick : 0.2;
				return;
			case 'trail':
			case 'firepath':
				w.t = this.trailTick(h, L, src, w, damageScale) ? L.every : 0.05;
				return;
			case 'spear':
			case 'volley':
			case 'sunspear':
			case 'banner': {
				const t = this.toughest(h, SPEAR_RANGE);
				if (!t) {
					w.t = 0.2;
					return;
				}
				const a = Math.atan2(t.y - h.y, t.x - h.x);
				const n = (L.count ?? 1) + amount;
				const bond = h.mods.bond > 0;
				const fly = SPEAR_RANGE / L.speed;
				for (let i = 0; i < n; i++) {
					this.addProjectile(h, 'spear', a + (i - (n - 1) / 2) * 0.12, L.speed, dmg, L.pierce, oc === 'back' ? fly * 2 + 1 : fly + 0.25, null, oc === 'back' ? fly * 0.8 : 0, {
						src, kb: L.kb, r: L.width / 2, bond,
						caltrop: oc === 'caltrop' ? { every: 90, acc: 45, dmg: dmg * OVR_SPIKE.frac } : null,
						shed: id === 'volley' ? { every: L.every, acc: 0, dmg: L.knifeDmg * dmgMul, speed: 560, life: 0.45 } : null,
						lane: id === 'sunspear' ? { every: L.laneR * 1.6, acc: 0, r: L.laneR * areaMul, life: L.laneLife * durMul, mark: L.mark, dmg: L.laneDmg * dmgMul, tick: L.tick } : null,
						onEnd: id === 'banner' && i === 0 ? (p) => this.plantBanner(h, p.x, p.y, L) : null,
					});
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'crescent':
				this.crescentStrike(h, L, src);
				w.t = L.cd * cdMul;
				return;
			case 'bladestorm': {
				const count = L.count + amount;
				w.rot = (w.rot ?? 0) + 0.45;
				const rot = w.rot;
				for (let k = 0; k < count; k++) {
					this.after(k * L.gap, () => {
						if (h.st !== 0 || !h.weapons.has('bladestorm')) return;
						this.addProjectile(h, 'knife', rot + (k * Math.PI * 2) / count, L.speed, dmg, L.pierce, 1.0, null, 0, { src });
					});
				}
				w.t = L.cd * cdMul;
				return;
			}
			case 'fireworks': {
				const thrown = this.throwBombs(h, L.count + amount, L.fuse, 3, (x, y) => ({
					x, y, r: L.radius * areaMul, pdmg: 0, edmg: dmg, owner: h, src, kind: 8, then: (b) => this.fireworkSparks(h, b, L),
				}));
				w.t = thrown ? L.cd * cdMul : 0.2;
				return;
			}
			case 'pitfall':
				this.layTrap(h, { kind: 4, r: L.radius * areaMul, dmg, blastR: L.blastR * areaMul, root: L.root * h.mods.ctrlMul, max: L.max, src });
				w.t = L.cd * cdMul;
				return;
			case 'flask':
			case 'quagmire': {
				const total = L.count + amount;
				const count = oc === 'lake' ? 1 : total;
				const targets = this.nearestEnemies(h.x, h.y, count, 300);
				if (oc === 'moat') w.rot = (w.rot ?? 0) + 1;
				for (let i = 0; i < count; i++) {
					let x, y;
					const t = targets[i];
					if (oc === 'moat') {
						x = h.x + Math.cos(w.rot + (i * Math.PI * 2) / count) * 70;
						y = h.y + Math.sin(w.rot + (i * Math.PI * 2) / count) * 70;
					} else if (t) {
						x = t.x;
						y = t.y;
					} else {
						const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 100;
						x = h.x + Math.cos(a) * d;
						y = h.y + Math.sin(a) * d;
					}
					const zr = L.radius * areaMul * (oc === 'lake' ? Math.sqrt(total) * 1.25 : 1);
					const z = { id: this.nextId++, owner: h, x, y, r: zr, life: L.duration * durMul, dmg, tick: L.tick, t: 0, slow: Math.max(h.trait.puddleSlow, L.slow ?? 0), wet: true, src, charged: w.imprint === 'lightning' };
					this.puddles.push(z);
					if (z.slow > 0) this.fx.push(['slowz', z.id]);
				}
				w.t = L.cd * cdMul;
				return;
			}
		}
	}

	updateColdWaves(dt) {
		let n = 0;
		for (const wave of this.coldWaves) {
			const from = wave.distance;
			wave.distance = Math.min(wave.range, from + wave.speed * dt);
			const middle = (from + wave.distance) / 2;
			const x = wave.x + wave.dx * middle, y = wave.y + wave.dy * middle;
			for (const e of this.grid.query(x, y, wave.width + wave.speed * dt + MAX_ENEMY_R, [])) {
				if (e.dead || wave.hit.has(e)) continue;
				const ex = e.x - wave.x, ey = e.y - wave.y;
				const along = ex * wave.dx + ey * wave.dy;
				const across = Math.abs(ex * wave.dy - ey * wave.dx);
				if (along < from - e.r || along > wave.distance + e.r || across > wave.width + e.r) continue;
				wave.hit.add(e);
				this.hurtEnemy(e, wave.dmg * (e === wave.focus ? wave.focusMul : 1), wave.owner, wave.src);
				if (e.dead) continue;
				this.slowEnemy(e, wave.slow, wave.dur, wave.owner);
				if (!e.boss && wave.freeze > 0) this.freeze(e, wave.freeze, wave.owner);
				if (wave.resonance) { e.resonanceT = this.time + wave.dur; e.resonancePower = wave.resonance; e.resonanceWeapon = wave.src.weapon; }
			}
			if (wave.distance < wave.range) this.coldWaves[n++] = wave;
		}
		this.coldWaves.length = n;
	}

	prismAttack(h, L, dmg, src) {
		const target = this.nearestEnemies(h.x, h.y, 1, L.range)[0];
		if (!target) return false;
		const x = target.x, y = target.y;
		const angle = Math.atan2(y - h.y, x - h.x);
		const fx = (x1, y1, x2, y2) => this.fx.push(['buildbeam', Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2)]);
		fx(h.x, h.y, x, y);
		this.hurtEnemy(target, dmg, h, src);
		const seen = new Set([target]);
		const lens = Math.min(0.65, h.mods.piercePower);
		const reach = L.range * 0.65;
		const nearby = this.grid.query(x, y, reach + MAX_ENEMY_R, []);
		for (const turn of lens ? [-0.48, 0, 0.48] : [-0.42, 0.42]) {
			const dx = Math.cos(angle + turn), dy = Math.sin(angle + turn);
			fx(x, y, x + dx * reach, y + dy * reach);
			for (const e of nearby) {
				if (e.dead || seen.has(e)) continue;
				const ex = e.x - x, ey = e.y - y;
				const along = ex * dx + ey * dy, across = Math.abs(ex * dy - ey * dx);
				if (along <= 0 || along > reach || across > L.width * h.mods.areaMul + e.r) continue;
				seen.add(e);
				this.hurtEnemy(e, dmg * (L.branch ?? 0.58) * (1 + lens), h, src);
			}
		}
		return true;
	}

	tuningWave(h, L, dmg, src) {
		const r = L.radius * h.mods.areaMul;
		const hit = this.grid.query(h.x, h.y, r, []).filter((e) => !e.dead && dist2(e.x, e.y, h.x, h.y) <= r ** 2);
		if (!hit.length) return false;
		this.fx.push(['buildring', Math.round(h.x), Math.round(h.y), Math.round(r), 1]);
		// #168 Звонкий бастион: the wave strikes its focus (a boss in the ring, else the nearest enemy) ×focusMul.
		const focus = L.focusMul ? (hit.find((e) => e.boss) ?? hit.reduce((a, e) => (dist2(e.x, e.y, h.x, h.y) < dist2(a.x, a.y, h.x, h.y) ? e : a))) : null;
		for (const e of hit) {
			this.hurtEnemy(e, dmg * (e === focus ? L.focusMul : 1), h, src);
			if (e.dead) continue;
			e.resonanceT = this.time + L.dur * h.mods.durMul;
			e.resonancePower = L.resonance ?? 1;
			e.resonanceWeapon = src.weapon;
		}
		return true;
	}

	// opt (#151 item throw): pull — the largest share of the way to the centre, root — seconds the pulled enemies are held.
	anchorPull(h, L, dmg, src, opt = {}) {
		const center = this.densestPoints(h, 1, L.range)[0];
		if (!center) return false;
		const { x, y } = center;
		const r = L.radius * h.mods.areaMul;
		this.fx.push(['buildring', Math.round(x), Math.round(y), Math.round(r), 0]);
		const hit = this.grid.query(x, y, r, []).filter((e) => !e.dead && dist2(e.x, e.y, x, y) <= r ** 2);
		let pulled = 0;
		for (const e of hit) {
			if (e.boss || e.elite || e.def.special) continue;
			if (opt.root) this.root(e, opt.root * h.mods.ctrlMul, h);
			if (e.x !== x || e.y !== y) {
				const force = opt.pull ?? Math.min(0.65, 52 / Math.max(1, Math.hypot(e.x - x, e.y - y)));
				e.x += (x - e.x) * force;
				e.y += (y - e.y) * force;
				this.confineGuard(e);
				pulled++;
			}
		}
		if (pulled) this.rebuildGrid();
		for (const e of hit) this.hurtEnemy(e, dmg, h, src);
		if (pulled >= 2 && h.mods.brace > 0) {
			this.fx.push(['buildring', Math.round(x), Math.round(y), 55, 2]);
			this.splash(x, y, 55, dmg, h, { ...src, react: true }, null);
		}
		const pool = this.puddles.find((z) => z.life > 0 && z.wet && !z.anchorExtended && dist2(x, y, z.x, z.y) < z.r ** 2);
		if (pool) {
			pool.anchorExtended = true;
			pool.life += 1.6;
			if (pool.brew) {
				pool.brew[5] = round3(pool.brew[5] + 1.6);
				this.fx.push(['brewEnd', pool.id, pool.brew[5]]);
			}
		}
		return true;
	}

	// --- wave 3: evolutions, new weapons, embers ---

	evoCard(h, id) {
		const E = EVOS[id];
		// #151 wave 2: an item in the belt awakens (the awakened item's own name and text).
		if (!h.weapons.has(E.from) && h.relics.has(E.from)) {
			const A = RELICS[id], F = RELICS[E.from];
			return {
				id, kind: 'evo', item: 1, name: A.name, icon: A.icon, desc: A.desc, level: 1, from: E.from, requires: E.requires, type: A.type,
				fromName: F.name, fromIcon: F.icon, reqName: PASSIVES[E.requires].name, reqIcon: PASSIVES[E.requires].icon, loseOvr: [],
			};
		}
		return {
			id, kind: 'evo', name: E.name, icon: E.icon, desc: E.desc, level: 1, from: E.from, requires: E.requires,
			fromName: partDef(E.from).name, fromIcon: partDef(E.from).icon, reqName: PASSIVES[E.requires].name, reqIcon: PASSIVES[E.requires].icon,
			loseOvr: this.ovrNames(h, [E.from]),
		};
	}

	// Weapon at level 5 + its artifact (any level) → evolution; null if nothing is ready or it was declined recently.
	readyEvo(h) {
		for (const [id, w] of h.weapons) {
			const evo = EVO_BY_WEAPON[id];
			if (!evo || w.imprint || w.lvl < MAX_LEVEL || !h.passives.has(EVOS[evo].requires)) continue;
			if (h.duoDefer[evo] > h.offerNo) continue;
			return evo;
		}
		// #151 wave 2: an item in the belt + its artifact at RELIC_AWAKEN_LEVEL. A ward duo already holds the shield.
		for (const [item, [req, awk]] of Object.entries(RELIC_AWAKEN)) {
			if (!h.relics.has(item) || (h.passives.get(req) ?? 0) < RELIC_AWAKEN_LEVEL || h.duoDefer[awk] > h.offerNo) continue;
			if (item === 'ward' && this.wardDuo(h)) continue;
			return awk;
		}
		return null;
	}

	evolve(h, card) {
		const E = EVOS[card.id];
		if (E && !h.weapons.has(E.from) && h.relics.has(E.from) && RELIC_AWAKEN[E.from]?.[1] === card.id) {
			h.relics.delete(E.from);
			h.relics.add(card.id);
			if (RELICS[card.id].type === 'active') h.relicReady[card.id] = h.relicReady[E.from] ?? this.time;
			delete h.relicReady[E.from];
			if (E.from === 'lantern') h.lanternT = 0;
			h.evolved.add(E.from);
			this.fx.push(['evo', h.pid, card.id]);
			this.runLog?.fused(this, h, 'evo', card.id);
			this.sendRelics(h);
			return true;
		}
		if (!E || !h.weapons.has(E.from)) return false;
		// #432: the level the source reached stays known after it turns into the evolution (the weekday task counts it).
		h.weaponPeak = { ...h.weaponPeak, [E.from]: Math.max(h.weaponPeak?.[E.from] ?? 0, h.weapons.get(E.from).lvl ?? 0) };
		const next = new Map();
		for (const [id, w] of h.weapons) next.set(id === E.from ? card.id : id, id === E.from ? { lvl: 1, t: 0.3 } : w);
		h.weapons = next;
		h.evolved.add(E.from);
		this.fx.push(['evo', h.pid, card.id]);
		this.runLog?.fused(this, h, 'evo', card.id);
		return true;
	}

	grantEmber(h, id) {
		h.embers[id] = (h.embers[id] ?? 0) + 1;
		this.sendEmbers(h);
		const before = h.maxHp;
		this.recalcMods(h);
		if (h.st === 0) h.hp = Math.min(h.maxHp, h.hp + (h.maxHp - before) + (EMBERS[id].heal ?? 0));
	}

	emberCards(h, n) {
		return Object.entries(EMBERS).slice(0, n).map(([id, E]) => ({ id, kind: 'ember', name: E.name, icon: E.icon, desc: E.desc, level: (h.embers[id] ?? 0) + 1 }));
	}

	// The toughest enemy within range: boss > elite > most hp.
	toughest(h, range) {
		let best = null, score = -1;
		for (const e of this.grid.query(h.x, h.y, range + MAX_ENEMY_R, this.q3)) {
			if (e.dead || dist2(e.x, e.y, h.x, h.y) > range * range) continue;
			const s = (e.boss ? 1e9 : 0) + (e.elite ? 1e8 : 0) + e.hp;
			if (s > score) {
				score = s;
				best = e;
			}
		}
		return best;
	}

	// Lantern: a cone of light on the densest group marks enemies (+damage from everyone).
	lanternTick(h, L, src, itemLight) {
		const cast = this.lightCone(h, L.range * h.mods.areaMul, L.angle, L.mark, 3 * h.mods.durMul, L.dmg * h.mods.dmgMul, src,
			this.toughest(h, L.range * h.mods.areaMul));
		if (cast && itemLight) {
			itemLight.cone = { fx: cast.fx, born: this.time, end: this.time + RELIC_LANTERN.pulse };
		}
		return cast !== null;
	}

	trailTick(h, L, src, w = {}, damageScale = 1) {
		if (this.time - h.movedT > MOVE_RECENT) return false;
		const r = L.radius * h.mods.areaMul;
		const last = w.lastTrail;
		const distance = last ? Math.hypot(h.x - last.x, h.y - last.y) : 0;
		const steps = last && distance < 500 ? Math.min(8, Math.max(1, Math.ceil(distance / r))) : 1;
		for (let i = 1; i <= steps; i++) {
			const z = { id: this.nextId++, owner: h, x: last && distance < 500 ? last.x + (h.x - last.x) * i / steps : h.x,
				y: last && distance < 500 ? last.y + (h.y - last.y) * i / steps : h.y, r, life: L.dur * h.mods.durMul,
				dmg: L.dmg * h.mods.dmgMul * damageScale, tick: L.tick, t: 0, src, burn: L.burn * damageScale,
				burnDur: 3.5, trail: true, baseTrail: true };
			this.puddles.push(z);
			this.fx.push(['zk', z.id, 1]);
		}
		w.lastTrail = { x: h.x, y: h.y };
		trimOwned(this.puddles, h, L.max ?? TRAIL_MAX, p => p.trail && fieldSource(p.src) === fieldSource(src));
		return true;
	}

	wardBash(h, w, L, dt, src = SRC.ward) {
		// Independent offensive clock: it never grants extra charges or changes the knight's passive.
		if (h.ward > 0 && L.burstDmg) {
			w.bashT = (w.bashT ?? 0) - dt;
			if (w.bashT <= 0) {
				w.bashT = 3 * h.mods.cdMul;
				const e = this.nearestEnemies(h.x, h.y, 1, 180 * h.mods.areaMul)[0];
				if (e) {
					this.hurtEnemy(e, L.burstDmg * 0.7 * h.mods.dmgMul, h, src);
					if (!e.dead && !e.boss) this.knock(e, h.x, h.y, 20);
					this.fx.push(['buildbeam', Math.round(h.x), Math.round(h.y), Math.round(e.x), Math.round(e.y)]);
				}
			}
		}
	}

	// Ward / Bastion: charges refill one per cd; a full shield starts the run full.
	wardTick(h, w, L, dt) {
		// #151 wave 2: Оберег is a catalyst that stays, so a hero can hold several ward duos. They share one shield, and only
		// the first of them (`wardDuo`) refills it — one timer, one limit.
		const wid = this.weaponContext?.weapon;
		if (w !== h.itemWard && DUOS[wid]?.parts.includes('ward') && wid !== this.wardDuo(h)) return;
		// The item shield keeps its own limit (Оберег 1, Бастион 2): «Эхо» adds no charge to an item.
		h.wardMax = L.charges + (w === h.itemWard ? 0 : h.mods.amount);
		if (h.ward > h.wardMax && w.init) h.ward = h.wardMax;
		if (!w.init) {
			w.init = true;
			h.ward = h.wardMax;
			w.t = L.cd * h.mods.cdMul;
		}
		if (!DUOS[this.weaponContext?.weapon]) this.wardBash(h, w, L, dt, h.weapons.has('bastion') || (w === h.itemWard && h.relics.has('bastion')) ? SRC.bastion : SRC.ward);
		if (h.ward >= h.wardMax) {
			w.t = L.cd * h.mods.cdMul;
			return;
		}
		w.t -= dt;
		if (w.t <= 0) {
			h.ward++;
			w.t = L.cd * h.mods.cdMul;
			this.fx.push(['ward', h.pid, h.ward]);
		}
	}

	// A charge eats the whole hit; Ward bursts when the last charge breaks, Bastion on every charge and shares one.
	wardAbsorb(h, contactAt = this.time) {
		if(expireWardGift(h, contactAt)) {
			h.sharedWard = null; h.iframes = PLAYER_IFRAMES;
			this.fx.push(['ward', h.pid, h.ward]); return;
		}
		// #151 wave 2: a ward duo answers first; otherwise the item in the belt (Бастион / Оберег) with its own numbers.
		const weaponId = [...h.weapons.keys()].find((k) => k === 'bastion' || DUOS[k]?.parts.includes('ward')) ?? (h.weapons.has('ward') ? 'ward' : undefined);
		const item = weaponId ? null : this.itemShield(h);
		const id = weaponId ?? item ?? 'ward';
		const w = weaponId ? h.weapons.get(id) : item ? h.itemWard : undefined, previous = this.weaponContext;
		const L = item ? this.itemShieldLevel(h) : null;
		if(DUOS[id]) this.weaponContext={h,weapon:id,part:id,scale:(DUOS[id].signaturePower ?? DUO_SIGNATURE_POWER)*duoLineagePower(w.lvl,w.parts)};
		try { this.wardAnswer(h,id,w,contactAt,L); } finally { this.weaponContext=previous; }
	}

	// #68: a reservation is not a charge. A later rejected grant must not flash, so the recipient flashes once,
	// at the end of the tick, for the gift that actually stands; a gift spent in the same tick shows only its absorb.
	flushWardGiftFx() {
		for (const h of this.heroes.values()) {
			const gift = activeWardGift(h, this.time);
			if (!gift || this.wardGiftFxShown.has(gift)) continue;
			this.wardGiftFxShown.add(gift);
			this.fx.push(['ward', h.pid, h.ward + 1]);
		}
	}

	wardAnswer(h, id, w, contactAt, itemL = null) {
		const L = itemL ?? attackLevel(id, w?.lvl ?? 1, w?.oc, h.mods, w?.parts);
		h.ward--;
		if (h.mods.brace > 0) h.blockCharge = Math.min(3, h.blockCharge + 1);
		h.iframes = PLAYER_IFRAMES;
		this.fx.push(['ward', h.pid, h.ward]);
		if (DUOS[id]?.effect === 'sonicShield') {
			this.tuningWave(h, L, L.dmg * 1.8 * h.mods.dmgMul, SRC[id]);
			return;
		}
		if (w && h.ward < h.wardMax) w.t = Math.min(w.t, L.cd * h.mods.cdMul);
		if (id === 'phalanx') {
			this.spearRing(h, L);
			return;
		}
		if (id === 'dome') {
			this.explode({ x: h.x, y: h.y, r: L.burstR * h.mods.areaMul, pdmg: 0, edmg: L.burstDmg * h.mods.dmgMul, owner: h, kind: 7, src: SRC.dome, kb: L.kb });
			return;
		}
		if (id === 'riposte') {
			this.riposteAnswer(h, L);
			return;
		}
		if (id === 'rod') {
			const t = this.nearestEnemies(h.x, h.y, 1, 260)[0];
			if (t) this.strikeAt(h, t, L.counter * h.mods.dmgMul, L.counterChain + h.trait.chainBonus, SRC.rod);
			return;
		}
		if (id === 'ward' || id === 'bastion' || h.ward <= 0) {
			this.explode({ x: h.x, y: h.y, r: L.burstR * h.mods.areaMul, pdmg: 0, edmg: L.burstDmg * h.mods.dmgMul, owner: h, kind: 7, src: SRC[id], kb: L.kb });
		}
		if (id === 'bastion') {
			for (const o of this.heroes.values()) {
				if (!canReceiveWardGift(h, o, L.share)) continue;
				// A future AI eligibility read must not erase a token live at an earlier contact.
				if (this.contactFrames ? activeWardGift(o, contactAt) : expireWardGift(o, contactAt)) continue;
				const gift = { owner: h, grantedAt: contactAt, until: contactAt + 8, range: L.share };
				// AI runs first, but its endpoint grant must wait behind earlier projectile contacts.
				if (this.contactFrames) deferWardGift(o, gift);
				else o.sharedWard = gift;
				break;
			}
		}
	}

	// Фаланга: a wall of parallel spears at the toughest enemy.
	phalanxWall(h, L) {
		const t = this.toughest(h, SPEAR_RANGE);
		if (!t) return false;
		const a = Math.atan2(t.y - h.y, t.x - h.x);
		const n = L.wall + h.mods.amount, nx = -Math.sin(a), ny = Math.cos(a);
		for (let i = 0; i < n; i++) {
			const off = (i - (n - 1) / 2) * 22;
			this.addProjectile(h, 'spear', a, L.speed, L.dmg * h.mods.dmgMul, L.pierce, SPEAR_RANGE / L.speed + 0.25, null, 0, {
				x: h.x + nx * off, y: h.y + ny * off, src: SRC.phalanx, kb: L.kb, r: L.width / 2, bond: h.mods.bond > 0,
			});
		}
		return true;
	}

	// A broken Phalanx charge bristles into a ring of spears.
	spearRing(h, L) {
		for (let i = 0; i < L.ring; i++) {
			const a = (i / L.ring) * Math.PI * 2;
			this.addProjectile(h, 'spear', a, L.speed, L.dmg * h.mods.dmgMul, L.pierce, 0.45, null, 0, { src: SRC.phalanx, kb: L.kb, r: L.width / 2 });
		}
	}

	// Огненное колесо: burning wheels on an orbit; each hit ignites, the ring leaves fire patches.
	firewheelTick(h, w, L, dt) {
		const { dmgMul, areaMul, amount, durMul } = h.mods;
		const count = L.count + amount, R = L.radius * areaMul, wr = ORBIT_BLADE_R * 1.3 * areaMul;
		const key = h.pid * 10 + 9;
		const xs = [], ys = [];
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(this.time, L.rps, i, count);
			xs.push(h.x + Math.cos(a) * R);
			ys.push(h.y + Math.sin(a) * R);
		}
		for (const e of this.grid.query(h.x, h.y, R + wr + MAX_ENEMY_R, this.q2)) {
			if (e.dead || (e.oh && (e.oh[key] ?? 0) > this.time)) continue;
			const rr = (wr + e.r) ** 2;
			for (let i = 0; i < count; i++) {
				if (dist2(e.x, e.y, xs[i], ys[i]) >= rr) continue;
				(e.oh ??= {})[key] = this.time + L.hitCd;
				this.hurtEnemy(e, L.dmg * dmgMul, h, SRC.firewheel);
				if (!e.dead) this.burn(e, h, L.burn, 3);
				break;
			}
		}
		w.t -= dt;
		if (w.t > 0) return;
		w.t = L.every;
		w.k = ((w.k ?? 0) + 1) % count;
		const z = {
			id: this.nextId++, owner: h, x: xs[w.k], y: ys[w.k], r: L.patchR * areaMul, life: L.patchLife * durMul, dmg: L.patchDmg * dmgMul,
			tick: L.tick, t: 0, src: this.weaponSource(h, SRC.firewheel), trail: true,
		};
		this.puddles.push(z);
		this.fx.push(['zk', z.id, 1]);
		trimOwned(this.puddles, h, TRAIL_MAX, p => p.trail && fieldSource(p.src) === fieldSource(z.src));
	}

	// Enemies inside a cone; marks them. Returns {dir, list} or null when no target.
	lightCone(h, range, angleDeg, mark, markDur, dmg, src, priority = null) {
		const pt = priority ?? this.densestPoints(h, 1, range)[0];
		if (!pt) return null;
		const dir = Math.atan2(pt.y - h.y, pt.x - h.x);
		const half = (angleDeg * Math.PI) / 360;
		const list = [];
		for (const e of this.grid.query(h.x, h.y, range + MAX_ENEMY_R, this.q2)) {
			if (e.dead) continue;
			const dx = e.x - h.x, dy = e.y - h.y;
			if (dx * dx + dy * dy > (range + e.r) ** 2) continue;
			let da = Math.abs(Math.atan2(dy, dx) - dir);
			if (da > Math.PI) da = Math.PI * 2 - da;
			if (da > half) continue;
			if (e.markT <= this.time || mark >= e.markMul) {
				e.markMul = mark;
				e.markT = this.time + markDur;
				e.markOwner = h;
			}
			list.push(e);
			this.hurtEnemy(e, dmg, h, src);
		}
		const fx = ['cone', h.pid, Math.round(dir * 100), Math.round(range), Math.round(angleDeg / 2)];
		this.fx.push(fx);
		return { dir, list, fx };
	}

	// Прожектор бури: the cone marks; lightning strikes a random enemy in it and chains only through marked ones.
	stormlightTick(h, w, L, dt) {
		const { dmgMul, areaMul, amount, cdMul } = h.mods;
		w.t -= dt;
		if (w.t <= 0) {
			const c = this.lightCone(h, L.range * areaMul, L.angle, L.mark, L.tick + 0.3, L.dmg * dmgMul, SRC.stormlight);
			w.t = c ? L.tick : 0.2;
			if (c) w.cone = c.list;
		}
		w.s = (w.s ?? L.strikeCd) - dt;
		if (w.s > 0) return;
		const cand = (w.cone ?? []).filter((e) => !e.dead);
		if (!cand.length) {
			w.s = 0.1;
			return;
		}
		w.s = L.strikeCd * cdMul;
		const chain = L.chain + h.trait.chainBonus;
		for (let k = 0; k < 1 + amount && cand.length; k++) {
			const i = Math.floor(Math.random() * cand.length);
			let t = cand[i];
			cand.splice(i, 1);
			const dmg = L.strikeDmg * dmgMul;
			this.fx.push(['zap', Math.round(t.x), Math.round(t.y - 320), Math.round(t.x), Math.round(t.y)]);
			const hit = [t];
			this.hurtEnemy(t, dmg, h, SRC.stormlight, 0, 1);
			for (let c = 0; c < chain; c++) {
				let next = null, bd = CHAIN_RANGE * CHAIN_RANGE;
				for (const e of this.grid.query(t.x, t.y, CHAIN_RANGE, this.q3)) {
					if (e.dead || hit.includes(e) || !(e.markT > this.time)) continue;
					const d = dist2(t.x, t.y, e.x, e.y);
					if (d < bd) {
						bd = d;
						next = e;
					}
				}
				if (!next) break;
				this.fx.push(['zap', Math.round(t.x), Math.round(t.y), Math.round(next.x), Math.round(next.y)]);
				hit.push(next);
				this.hurtEnemy(next, dmg, h, SRC.stormlight, next.x - t.x, next.y - t.y);
				t = next;
			}
		}
	}

	// Маяк: beams sweep around the hero; everyone under a beam is marked (×2 XP on death).
	beaconTick(h, w, L, dt) {
		w.t -= dt;
		if (w.t > 0) return;
		w.t = L.tick;
		const range = L.range * h.mods.areaMul, half = (L.half * Math.PI) / 180;
		const key = h.pid * 10 + 6;
		const dirs = [];
		for (let b = 0; b < L.beams; b++) dirs.push(beaconAngle(this.time, h.pid, L.rps) + (b * Math.PI * 2) / L.beams);
		for (const e of this.grid.query(h.x, h.y, range + MAX_ENEMY_R, this.q2)) {
			if (e.dead) continue;
			const dx = e.x - h.x, dy = e.y - h.y;
			if (dx * dx + dy * dy > (range + e.r) ** 2) continue;
			const ang = Math.atan2(dy, dx);
			let inBeam = false;
			for (const d of dirs) {
				let da = Math.abs(ang - d) % (Math.PI * 2);
				if (da > Math.PI) da = Math.PI * 2 - da;
				if (da <= half) inBeam = true;
			}
			if (!inBeam) continue;
			if (e.markT <= this.time || L.mark > e.markMul) { e.markMul = L.mark; e.markOwner = h; }
			e.markT = this.time + L.markDur;
			e.beaconT = e.markT;
			if ((e.oh?.[key] ?? 0) > this.time) continue;
			(e.oh ??= {})[key] = this.time + 0.5;
			this.hurtEnemy(e, L.dmg * h.mods.dmgMul, h, SRC.beacon);
		}
	}

	// --- v24 duos (связки v2) ---

	// Путеводный огонь: the cone marks a group; sparks fly only at marked enemies and stretch the mark.
	guideTick(h, w, L, dt) {
		const { dmgMul, areaMul, amount, cdMul } = h.mods;
		w.t -= dt;
		if (w.t <= 0) {
			const c = this.lightCone(h, L.range * areaMul, L.angle, L.mark, L.tick + 0.3, L.dmg * dmgMul, SRC.guide);
			w.t = c ? L.tick : 0.2;
			if (c) {
				w.cone = c.list;
				for (const e of c.list) e.lightBy = h;
			}
		}
		w.s = (w.s ?? 0.3) - dt;
		if (w.s > 0) return;
		const cand = (w.cone ?? []).filter((e) => !e.dead && e.markT > this.time);
		if (!cand.length) {
			w.s = 0.1;
			return;
		}
		cand.sort((a, b) => dist2(a.x, a.y, h.x, h.y) - dist2(b.x, b.y, h.x, h.y));
		const n = L.count + amount;
		for (let i = 0; i < n; i++) {
			const t = cand[i % cand.length];
			const a = Math.atan2(t.y - h.y, t.x - h.x) + (i - (n - 1) / 2) * 0.2;
			this.addProjectile(h, 'bolt', a, L.speed, L.sparkDmg * dmgMul, L.pierce, 2.5, t, 0, { src: SRC.guide, markExt: 1 });
		}
		w.s = L.sparkCd * cdMul;
	}

	// Зарево: the cone marks and ignites.
	glowTick(h, L) {
		const c = this.lightCone(h, L.range * h.mods.areaMul, L.angle, L.mark, L.tick + 0.3, L.dmg * h.mods.dmgMul, SRC.glow);
		if (!c) return false;
		for (const e of c.list) {
			e.lightBy = h;
			if (!e.dead) this.burn(e, h, L.burn, 2);
		}
		return true;
	}

	// A marked enemy lit by Путеводный огонь or Зарево dies: sparks into neighbours or a burning patch.
	lightDeath(e) {
		const h = e.lightBy;
		if (!this.heroes.has(h.pid)) return;
		const gw = h.weapons.get('guide');
		if (gw && this.lightBudget > 0) {
			const L = attackLevel('guide', gw.lvl, gw.oc, h.mods);
			const exclude = [e];
			for (let i = 0; i < L.deathSparks && this.lightBudget > 0; i++, this.lightBudget--) {
				const t = this.nearestFrom(e, exclude, 260);
				if (!t) break;
				exclude.push(t);
				this.addProjectile(h, 'bolt', Math.atan2(t.y - e.y, t.x - e.x), L.speed, L.sparkDmg * 0.5 * h.mods.dmgMul, 1, 1.0, t, 0, { x: e.x, y: e.y, src: SRC.guide });
			}
		}
		const lw = h.weapons.get('glow');
		if (lw && e.burnT > this.time && this.lightBudget > 0) {
			this.lightBudget--;
			const L = attackLevel('glow', lw.lvl, lw.oc, h.mods);
			this.addPatch(h, e.x, e.y, L.patchR * h.mods.areaMul, L.patchLife * h.mods.durMul, L.patchDmg * h.mods.dmgMul, L.patchTick, SRC.glow, 0, 'glowp', 12);
		}
	}

	// A burning patch of a duo (zk 1); at most `max` of this `tag` per player, the oldest goes.
	addPatch(h, x, y, r, life, dmg, tick, src, burn, tag, max, extra = null) {
		const z = { id: this.nextId++, owner: h, x, y, r, life, dmg, tick, t: 0, src: this.weaponSource(h, src), burn, tag, ...extra };
		this.puddles.push(z);
		const zk = extra?.zk ?? (extra?.mark ? 3 : 1);
		if (tag === 'embers') {
			z.emberBorn = round3(this.time);
			z.emberUntil = round3(this.time + emberDuration(life));
			(this.emberTimes ??= []).push(z.id, z.emberBorn, z.emberUntil);
		}
		if (zk) this.fx.push(['zk', z.id, zk]);
		let mine = 0;
		for (const p of this.puddles) if (p.owner === h && p.tag === tag) mine++;
		if (mine > max) {
			const [oldest] = this.puddles.splice(this.puddles.findIndex((p) => p.owner === h && p.tag === tag), 1);
			if (oldest.brew) this.fx.push(['brewEnd', oldest.id, round3(this.time)]);
			if (tag === 'embers') (this.emberTimes ??= []).push(oldest.id, oldest.emberBorn, round3(this.time));
		}
		return z;
	}

	// Солнечное копьё: a lane of light behind the spear marks everyone in it.
	dropLane(p, dt) {
		const l = p.lane;
		l.acc += p.speed * dt;
		if (l.acc < l.every) return;
		l.acc -= l.every;
		this.addPatch(p.owner, p.x, p.y, l.r, l.life, l.dmg, l.tick, p.src, 0, 'lane', 60, { mark: l.mark });
	}

	// Огненный серп: a burning strip along the whole flight, both ways.
	dropFire(p, dt) {
		const f = p.fire;
		f.acc += p.speed * dt;
		if (f.acc < f.every) return;
		f.acc -= f.every;
		this.addPatch(p.owner, p.x, p.y, f.r, f.life, f.dmg, f.tick, p.src, f.burn, 'scythe', 48);
	}

	// Купол: an aura that is wider and stronger while the shield holds a charge.
	domeTick(h, L) {
		const charged = h.ward > 0;
		const r = L.radius * h.mods.areaMul * (charged ? L.chargeArea : 1);
		const dmg = L.dmg * h.mods.dmgMul * (charged ? L.chargeMul : 1);
		for (const e of this.grid.query(h.x, h.y, r + MAX_ENEMY_R, this.q2)) {
			const rr = r + e.r * 0.5;
			if (e.dead || dist2(e.x, e.y, h.x, h.y) >= rr * rr) continue;
			this.hurtEnemy(e, dmg, h, SRC.dome);
		}
		this.breakAround(h.x, h.y, r, h);
	}

	// Контрудар: a blade arc into the crowd and one behind.
	riposteSwing(h, L) {
		const range = L.range * h.mods.areaMul;
		if (!this.nearestEnemies(h.x, h.y, 1, range + BLADE_AIM_SLACK)[0]) return false;
		const ang = this.bladeAim(h, range);
		for (const [a, arc] of [[ang, L.arc], [ang + Math.PI, L.back]]) this.bladeArc(h, a, arc, range, L.dmg * h.mods.dmgMul, SRC.riposte);
		return true;
	}

	// A charge eaten by Контрудар answers with a round swing.
	riposteAnswer(h, L) {
		const r = L.ripR * h.mods.areaMul;
		this.fx.push(['crescent', h.pid, Math.round(r)]);
		for (const e of this.grid.query(h.x, h.y, r + MAX_ENEMY_R, this.q2)) {
			const rr = r + e.r * 0.5;
			if (e.dead || dist2(e.x, e.y, h.x, h.y) >= rr * rr) continue;
			this.hurtEnemy(e, L.dmg * L.ripMul * h.mods.dmgMul, h, SRC.riposte);
			if (!e.dead && !e.boss) this.knock(e, h.x, h.y, L.kb);
		}
		this.breakAround(h.x, h.y, r, h);
	}

	// Громоотвод: lightning into the enemies nearest to the hero.
	rodStrikes(h, L) {
		const near = this.nearestEnemies(h.x, h.y, L.strikes + h.mods.amount, L.radius * h.mods.areaMul);
		if (!near.length) return false;
		for (const t of near) this.strikeAt(h, t, L.dmg * h.mods.dmgMul, L.chain + h.trait.chainBonus, SRC.rod);
		return true;
	}

	// Смола: burning pitch behind a moving hero, wide pools that burn and slow.
	pitchTick(h, L) {
		if (this.time - h.movedT > MOVE_RECENT) return false;
		const z = this.addPatch(h, h.x, h.y, L.radius * h.mods.areaMul, L.dur * h.mods.durMul, L.dmg * h.mods.dmgMul, L.tick, SRC.pitch, L.burn, 'pitch', L.max);
		// Not a cold slow: with its own fire a cold slow would make «Пар» on every tick and put the burn out.
		z.drag = Math.max(L.slow, h.trait.puddleSlow);
		return true;
	}

	// Ледяные силки: a trap that goes off bursts into a cold wave (slow, freeze) around it.
	frostWave(t, src) {
		const f = t.frost;
		this.fx.push(['frost', t.owner.pid, Math.round(f.r), Math.round(t.x), Math.round(t.y)]);
		for (const e of this.grid.query(t.x, t.y, f.r + MAX_ENEMY_R, this.q2)) {
			const rr = f.r + e.r * 0.5;
			if (e.dead || dist2(e.x, e.y, t.x, t.y) >= rr * rr) continue;
			this.hurtEnemy(e, f.dmg, t.owner, src);
			if (e.dead) continue;
			this.slowEnemy(e, f.slow, f.dur, t.owner);
			if (!e.boss) this.freeze(e, f.freeze, t.owner);
		}
	}

	// Засека: a blade arc into the crowd and one behind, rooted enemies take more; the trap lands in the crowd itself.
	abatisSwing(h, L) {
		const range = L.range * h.mods.areaMul;
		if (!this.nearestEnemies(h.x, h.y, 1, range + BLADE_AIM_SLACK)[0]) return false;
		const now = this.time, pts = this.densestPoints(h, L.traps, range + BLADE_AIM_SLACK);
		const ang = Math.atan2(pts[0].y - h.y, pts[0].x - h.x);
		const rooted = (e) => (e.rootT > now ? L.rootMul : 1);
		for (const [a, arc] of [[ang, L.arc], [ang + Math.PI, L.back]]) this.bladeArc(h, a, arc, range, L.dmg * h.mods.dmgMul, SRC.abatis, 0, null, rooted);
		for (const p of pts) {
			// In the crowd the arc cut, never past its edge.
			const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, (range * 0.9) / d);
			this.layTrap(h, {
				x: h.x + dx * k, y: h.y + dy * k, r: L.radius * h.mods.areaMul, dmg: L.trapDmg * h.mods.dmgMul,
				root: L.root * h.mods.ctrlMul * h.mods.durMul, max: L.max, src: SRC.abatis,
			});
		}
		return true;
	}

	// Ядовитые жала: a knife breaks into a small wet poison puddle where it hits or falls (once per knife).
	dropPoison(p, x, y) {
		p.dropped = true;
		const d = p.drop;
		this.addPatch(p.owner, x, y, d.r, d.life, d.dmg, d.tick, p.src, 0, 'sting', d.max, { wet: true, zk: 0 });
	}

	// Смерч: the aura pulls enemies toward the ring of blades (bosses and elites stay, Щитоносец at half speed).
	whirlwindTick(h, w, L, dt) {
		const { dmgMul, areaMul, amount } = h.mods;
		const R = L.radius * areaMul, ring = L.ring * areaMul;
		for (const e of this.grid.query(h.x, h.y, R + MAX_ENEMY_R, this.q2)) {
			if (e.dead || e.boss || e.elite) continue;
			const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
			if (d > R + e.r * 0.5 || d <= ring) continue;
			const step = Math.min(d - ring, L.pull * (e.ai === 'shield' ? 0.5 : 1) * dt);
			e.x += (dx / d) * step;
			e.y += (dy / d) * step;
			this.confineGuard(e);
		}
		this.orbitHits(h, { count: L.count, radius: L.ring, rps: L.rps, hitCd: L.hitCd, dmg: L.bladeDmg }, dmgMul, areaMul, amount, SRC.whirlwind);
		w.t -= dt;
		if (w.t > 0) return;
		w.t = L.tick;
		for (const e of this.grid.query(h.x, h.y, R + MAX_ENEMY_R, this.q2)) {
			const rr = R + e.r * 0.5;
			if (e.dead || dist2(e.x, e.y, h.x, h.y) >= rr * rr) continue;
			this.hurtEnemy(e, L.dmg * dmgMul, h, SRC.whirlwind);
		}
		this.breakAround(h.x, h.y, R, h);
	}

	// Огненная тропа: a burning enemy that dies sets its neighbours on fire.
	spreadFire(e) {
		const h = e.burnOwner, L = EVOS.firepath.levels[0];
		for (const o of this.grid.query(e.x, e.y, L.spread + MAX_ENEMY_R, [])) {
			if (o !== e && !o.dead && dist2(o.x, o.y, e.x, e.y) < L.spread * L.spread) this.burn(o, h, Math.max(L.burn, e.burnDps), 3, undefined, e.burnSource);
		}
	}

	crescentStrike(h, L, src) {
		const r = L.radius * h.mods.areaMul;
		this.fx.push(['crescent', h.pid, Math.round(r)]);
		let kills = 0;
		for (const e of this.grid.query(h.x, h.y, r + MAX_ENEMY_R, this.q2)) {
			const rr = r + e.r * 0.5;
			if (e.dead || dist2(e.x, e.y, h.x, h.y) >= rr * rr) continue;
			this.hurtEnemy(e, L.dmg * h.mods.dmgMul, h, src);
			if (e.dead) kills++;
		}
		const heal = Math.min(kills * L.heal, L.healCap * L.cd * h.mods.cdMul);
		if (heal > 0) h.hp = Math.min(h.maxHp, h.hp + heal);
		this.breakAround(h.x, h.y, r, h);
	}

	// Two rings of hammers spinning in opposite directions.
	millstoneHits(h, L) {
		const { dmgMul, areaMul } = h.mods;
		const blade = ORBIT_BLADE_R * areaMul;
		const pts = [];
		for (const [R, dir] of [[L.radius * areaMul, 1], [L.radius2 * areaMul, -1]]) {
			for (let i = 0; i < L.count; i++) {
				const a = dir * orbitAngle(this.time, L.rps, i, L.count);
				pts.push(h.x + Math.cos(a) * R, h.y + Math.sin(a) * R);
			}
		}
		const key = h.pid * 10 + 7;
		for (const e of this.grid.query(h.x, h.y, L.radius2 * areaMul + blade + MAX_ENEMY_R, this.q2)) {
			if (e.dead || (e.oh && (e.oh[key] ?? 0) > this.time)) continue;
			const rr = (blade + e.r) ** 2;
			for (let i = 0; i < pts.length; i += 2) {
				if (dist2(e.x, e.y, pts[i], pts[i + 1]) >= rr) continue;
				(e.oh ??= {})[key] = this.time + L.hitCd;
				this.hurtEnemy(e, L.dmg * dmgMul, h, SRC.millstones);
				if (!e.dead && !e.boss) this.knock(e, h.x, h.y, L.kb);
				break;
			}
		}
	}

	// Four sickles circling on a wide ellipse around the hero.
	moonbladeHits(h, L) {
		const { dmgMul, areaMul } = h.mods;
		const key = h.pid * 10 + 8;
		for (let i = 0; i < L.count; i++) {
			const a = orbitAngle(this.time, L.rps, i, L.count);
			const x = h.x + Math.cos(a) * L.rx * areaMul, y = h.y + Math.sin(a) * L.ry * areaMul;
			if (this.tickNo % 3 === 0) this.breakAround(x, y, L.r, h);
			for (const e of this.grid.query(x, y, L.r + MAX_ENEMY_R, this.q2)) {
				if (e.dead || (e.oh && (e.oh[key] ?? 0) > this.time)) continue;
				if (dist2(e.x, e.y, x, y) >= (L.r + e.r) ** 2) continue;
				(e.oh ??= {})[key] = this.time + L.hitCd;
				this.hurtEnemy(e, L.dmg * dmgMul, h, SRC.moonblade);
			}
		}
	}

	tocsinWave(h, L) {
		const r = L.radius * h.mods.areaMul;
		this.fx.push(['bell', h.pid, Math.round(r)]);
		for (const e of this.grid.query(h.x, h.y, r + MAX_ENEMY_R, this.q2)) {
			if (!e.dead && !e.boss && dist2(e.x, e.y, h.x, h.y) < (r + e.r) ** 2) this.knock(e, h.x, h.y, L.kb);
		}
	}

	// Fireworks: after the blast, sparks fly out in a ring.
	fireworkSparks(h, b, L) {
		for (let i = 0; i < L.sparks; i++) {
			const a = (i / L.sparks) * Math.PI * 2;
			this.addProjectile(h, 'bolt', a, 420, b.edmg * L.sparkFrac, 1, 0.5, null, 0, { x: b.x, y: b.y, src: SRC.fireworks });
		}
	}

	after(delay, fn, warning = null, carrier = null) {
		this.timers.push({ t: this.time + delay, fn, ...(warning ? { warning, carrier } : {}) });
	}

	updateTimers() {
		if (!this.timers.length) return;
		const now = this.time + 1e-9;
		const due = this.timers.filter((x) => x.t <= now);
		if (!due.length) return;
		this.timers = this.timers.filter((x) => x.t > now);
		for (const x of due) x.fn();
	}

	// Control caps: an enemy that just thawed cannot be frozen again for FREEZE_IMMUNE seconds, and is knocked back
	// at most once per KNOCK_EVERY (elites at half strength), so no build turns into a permanent wall.
	// limit: the longest one freeze may last (an ice statue of «Ледяная крепость» III lasts 2,8 s).
	freeze(e, dur, owner, limit = 2.5) {
		if(e.boss || dur <= 0) return false;
		if (e.frozenT > this.time) {
			const end = Math.min(e.freezeLimit ?? e.frozenT, this.time + dur);
			if(end > e.frozenT) { e.frozenT=end; e.frozenOwner=owner; }
			e.thawT=e.frozenT+FREEZE_IMMUNE;
			return true;
		}
		if (e.thawT > this.time) return false;
		e.freezeLimit=this.time+limit;
		e.frozenT=Math.min(e.freezeLimit,this.time+dur);e.frozenOwner=owner;
		e.thawT=e.frozenT+FREEZE_IMMUNE;
		return true;
	}

	knock(e, fromX, fromY, dist) {
		if (e.nail?.end > this.time || e.knockT > this.time || (e.shackleReady > this.time && e.rootT > this.time)) return;
		if (e.elite) dist *= 0.5;
		const oldX = e.x, oldY = e.y;
		const dx = e.x - fromX, dy = e.y - fromY;
		const d = Math.hypot(dx, dy) || 1;
		e.x += (dx / d) * dist;
		e.y += (dy / d) * dist;
		this.confineGuard(e);
		// In the forge a sideways dash or a radial wave can otherwise push a mob through
		// an ally. Check the actual, possibly confined segment, not just its endpoint.
		if (this.smithyClock?.forgeItems) {
			for (const h of this.heroes.values()) {
				if (h.st !== 0 || h.offline) continue;
				if ((oldX - h.x) * (e.x - oldX) + (oldY - h.y) * (e.y - oldY) < -1e-8) {
					e.x = oldX;
					e.y = oldY;
					return;
				}
			}
		}
		e.knockT = this.time + KNOCK_EVERY;
		if (e.x !== oldX || e.y !== oldY) this.dashContactChanged?.add(e);
	}

	// Lightning from the sky into `t` (or the nearest enemy if it already died), then a chain.
	strikeAt(h, t, dmg, chain, src) {
		if (t.dead) t = this.nearestFrom(t, [], 80);
		if (!t) return;
		this.fx.push(['zap', Math.round(t.x), Math.round(t.y - 320), Math.round(t.x), Math.round(t.y)]);
		const hit = [t];
		this.hurtEnemy(t, dmg, h, src, 0, 1);
		for (let c = 0; c < chain; c++) {
			const next = this.nearestFrom(t, hit, CHAIN_RANGE);
			if (!next) break;
			this.fx.push(['zap', Math.round(t.x), Math.round(t.y), Math.round(next.x), Math.round(next.y)]);
			hit.push(next);
			this.hurtEnemy(next, dmg, h, src, next.x - t.x, next.y - t.y);
			t = next;
		}
	}

	// Every 3rd Thunder Slash: a fan of bolts from the hero into enemies spread around the swing.
	thunderFan(h, L, range, src, dmgMul) {
		const R = range * 1.3;
		this.fx.push(['tfan', h.pid, Math.round(R)]);
		const cand = this.grid.query(h.x, h.y, R + MAX_ENEMY_R, this.q2).filter((e) => !e.dead && dist2(e.x, e.y, h.x, h.y) < R * R);
		const ang = (e) => Math.atan2(e.y - h.y, e.x - h.x);
		cand.sort((a, b) => ang(a) - ang(b));
		const dmg = L.fanDmg * dmgMul;
		for (let i = 0; i < L.fan; i++) {
			const e = cand.length ? cand[Math.floor(((i + 0.5) / L.fan) * cand.length)] : null;
			const a = (i / L.fan) * Math.PI * 2;
			const x = e ? e.x : h.x + Math.cos(a) * range, y = e ? e.y : h.y + Math.sin(a) * range;
			this.fx.push(['zap', Math.round(h.x), Math.round(h.y), Math.round(x), Math.round(y)]);
			if (e && !e.dead) this.hurtEnemy(e, dmg, h, src, e.x - h.x, e.y - h.y);
		}
	}

	// Blade (#149): where to swing — the densest group within reach, else where the hero looks.
	bladeAim(h, range) {
		const p = this.densestPoints(h, 1, range + BLADE_AIM_SLACK)[0];
		return p && (p.x !== h.x || p.y !== h.y) ? Math.atan2(p.y - h.y, p.x - h.x) : Math.atan2(h.fy, h.fx);
	}

	// One blade arc: `arc` degrees wide toward `ang`. The 'arc' event draws exactly this sector at the swing's origin.
	// kind: 0 steel, 1 thunder, 2 thunder (3rd swing). `hit` gets the enemies still alive after it; `mul(e)` scales per enemy.
	bladeArc(h, ang, arc, range, dmg, src, kind = 0, hit = null, mul = null, origin = h, struck = null, targets = null) {
		if (!(arc > 0)) return 0;
		const half = (arc * Math.PI) / 360;
		this.fx.push(['arc', h.pid, Math.round(ang * 100), Math.round(arc), Math.round(range), round3(origin.x), round3(origin.y), kind]);
		let n = 0;
		for (const e of this.grid.query(origin.x, origin.y, range + MAX_ENEMY_R, this.q2)) {
			if (e.dead || struck?.has(e) || !circleOverlapsArc(e.x, e.y, e.r, origin.x, origin.y, ang, half, range)) continue;
			struck?.add(e);
			targets?.add(e);
			n++;
			this.hurtEnemy(e, mul ? dmg * mul(e) : dmg, h, src, e.x - origin.x, e.y - origin.y);
			if (hit && !e.dead) hit.push(e);
		}
		const mid = arc >= 360 ? 0 : range / 2;
		this.breakAround(origin.x + Math.cos(ang) * mid, origin.y + Math.sin(ang) * mid, arc >= 180 ? range : range / 2, h);
		return n;
	}

	// Lob bombs into the densest groups; `blast(x, y)` builds the explosion. Returns false if there was no target.
	// `cross` extra bombs land in a cross around the first point instead of other groups.
	throwBombs(h, count, fuse, lobKind, blast, cross = 0) {
		const pts = this.densestPoints(h, count - cross, BOMB_RANGE);
		if (!pts.length) return false;
		for (let k = 0; k < cross; k++) {
			const step = CROSS_STEP * (1 + (k >> 2)), a = (k % 4) * Math.PI / 2;
			pts.push({ x: pts[0].x + Math.cos(a) * step, y: pts[0].y + Math.sin(a) * step });
		}
		for (const p of pts) {
			const id = this.nextId++;
			this.fx.push(['lob', id, Math.round(h.x), Math.round(h.y), Math.round(p.x), Math.round(p.y), round3(fuse), round3(this.time), lobKind]);
			this.blasts.push({ ...blast(p.x, p.y), id, t: this.time + fuse });
		}
		return true;
	}

	// #403: the pool lands after the fuse, when Отзвук has already restored the hero's multiplier and SRC, so the cast
	// passes its own multiplier and source in.
	firePool(h, b, L, dmgMul, damageScale, src) {
		const share = src.echo ? HERO_VERBS.witch.damage : 1;
		const z = {
			id: this.nextId++, owner: h, x: b.x, y: b.y, r: b.r * 0.9, life: L.pool * h.mods.durMul, dmg: L.poolDmg * dmgMul,
			tick: L.tick, t: 0, slow: h.trait.puddleSlow, src, wet: true, burn: L.poolDmg * MOLOTOV_BURN * damageScale * share, burnDur: 1.5,
		};
		this.puddles.push(z);
		this.fx.push(['zk', z.id, 1]);
	}

	// Freeze everyone in the blast; 0.5 s later the frozen ones shatter into shards around them.
	iceBurst(h, b, L, src) {
		const frozen = [];
		const dur = L.freeze * h.mods.ctrlMul * h.mods.durMul;
		for (const e of this.grid.query(b.x, b.y, b.r + MAX_ENEMY_R, this.q3)) {
			const rr = b.r + e.r * 0.5;
			if (e.dead || e.boss || dist2(e.x, e.y, b.x, b.y) >= rr * rr) continue;
			this.freeze(e, dur, h);
			if (frozen.length < 8) frozen.push(e);
		}
		const shard = b.edmg * L.shardFrac;
		if (frozen.length) this.after(0.5, () => {
			for (const f of frozen) {
				this.fx.push(['shard', Math.round(f.x), Math.round(f.y)]);
				for (const e of this.grid.query(f.x, f.y, L.shardR + MAX_ENEMY_R, this.q3)) {
					const rr = L.shardR + e.r * 0.5;
					if (!e.dead && dist2(e.x, e.y, f.x, f.y) < rr * rr) this.hurtEnemy(e, shard, h, src);
				}
			}
		});
	}

	auroraPulse(h, L, mul = 2) {
		const R = L.radius * h.mods.areaMul * mul;
		const dur = L.freeze * h.mods.ctrlMul * h.mods.durMul;
		for (const e of this.grid.query(h.x, h.y, R + MAX_ENEMY_R, this.q2)) {
			const rr = R + e.r * 0.5;
			if (!e.dead && !e.boss && dist2(e.x, e.y, h.x, h.y) < rr * rr) this.freeze(e, dur, h);
		}
		this.fx.push(['frost', h.pid, Math.round(R)]);
	}

	// Traps (kind 0), mines (1) and knife spikes (3): behind a moving hero, in a ring around a standing one, or at o.x/o.y.
	layTrap(h, o) {
		let x, y;
		const track = trailSpot(this, h, o); // #232 «Гон»: own traps on full chase go onto the track
		if (track) {
			x = track.x;
			y = track.y;
		} else if (o.x !== undefined) {
			x = o.x;
			y = o.y;
		} else if (this.time - h.movedT < MOVE_RECENT) {
			x = h.x - h.mvx * TRAP_BEHIND + (Math.random() - 0.5) * 16;
			y = h.y - h.mvy * TRAP_BEHIND + (Math.random() - 0.5) * 16;
		} else {
			const a = h.trapRing++ * 2.4;
			x = h.x + Math.cos(a) * 48;
			y = h.y + Math.sin(a) * 48;
		}
		const kind = o.kind ?? 0;
		this.traps.push({
			id: this.nextId++, owner: h, x, y, kind, r: o.r, dmg: o.dmg, root: o.root ?? 0, splash: o.splash ?? 0, src: o.src ? this.weaponSource(h, o.src) : o.src, shards: o.shards ?? false,
			uses: o.uses, rootTargets: o.rootTargets ?? 1, blastR: o.blastR ?? 0, kb: o.kb ?? 0, recharge: o.recharge ?? 0, burn: o.burn ?? null, bossMul: o.bossMul ?? 1, rearm: o.rearm ?? 0, life: o.life ?? Infinity, armT: this.time + TRAP_ARM, frost: o.frost ?? null,
		});
		if (o.max) {
			const source = fieldSource(this.traps.at(-1).src);
			trimOwned(this.traps, h, o.max, t => t.kind === kind && fieldSource(t.src) === source);
		}
	}

	orreryTick(h, w, L, dt) {
		const { dmgMul, areaMul, amount, cdMul } = h.mods;
		const count = L.count + amount;
		w.ready ??= [];
		while (w.ready.length < count) w.ready.push(0);
		w.t -= dt;
		if (w.t > 0) return;
		const target = this.nearestEnemies(h.x, h.y, 1, L.trigger * areaMul)[0];
		if (!target) return;
		const R = L.radius * areaMul;
		let best = -1, bd = Infinity, bx = 0, by = 0;
		for (let i = 0; i < count; i++) {
			if (w.ready[i] > this.time) continue;
			const a = orbitAngle(this.time, L.rps, i, count);
			const x = h.x + Math.cos(a) * R, y = h.y + Math.sin(a) * R;
			const d = dist2(x, y, target.x, target.y);
			if (d < bd) {
				bd = d;
				best = i;
				bx = x;
				by = y;
			}
		}
		if (best < 0) return;
		w.ready[best] = this.time + L.respawn * cdMul;
		this.addProjectile(h, 'bolt', Math.atan2(target.y - by, target.x - bx), L.speed, L.dmg * dmgMul, L.pierce, 2, target, 0, { x: bx, y: by, src: SRC.orrery });
		w.t = 0.12;
	}

	// Sparks still on the orbit as a bit mask for the snapshot (the client draws only those).
	orreryMask(h, w) {
		if (!w.ready) return 0x3fffffff;
		let m = 0;
		for (let i = 0; i < w.ready.length && i < 30; i++) if (w.ready[i] <= this.time) m |= 1 << i;
		return m;
	}

	windmillHits(h, L, dmgMul, areaMul, amount) {
		const count = L.count + amount;
		const len = L.len * areaMul, half = (L.width * areaMul) / 2;
		const cs = [], sn = [];
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(this.time, L.rps, i, count);
			cs.push(Math.cos(a));
			sn.push(Math.sin(a));
		}
		if (this.tickNo % 3 === 0) for (let i = 0; i < count; i++) this.breakAround(h.x + cs[i] * len * 0.75, h.y + sn[i] * len * 0.75, len * 0.25, h);
		const key = -h.pid;
		for (const e of this.grid.query(h.x, h.y, len + MAX_ENEMY_R, this.q2)) {
			if (e.dead || (e.oh && (e.oh[key] ?? 0) > this.time)) continue;
			const dx = e.x - h.x, dy = e.y - h.y;
			for (let i = 0; i < count; i++) {
				const along = dx * cs[i] + dy * sn[i];
				if (along < 0 || along > len + e.r) continue;
				if (Math.abs(-dx * sn[i] + dy * cs[i]) >= half + e.r) continue;
				(e.oh ??= {})[key] = this.time + L.hitCd;
				this.hurtEnemy(e, L.dmg * dmgMul, h, SRC.windmill);
				if (!e.dead && !e.boss) this.knock(e, h.x, h.y, L.kb);
				break;
			}
		}
	}

	tripwireTick(h, w, L, dt) {
		const { dmgMul, cdMul, areaMul, amount, durMul, ctrlMul } = h.mods;
		const src = SRC.tripwire;
		w.t -= dt;
		if (w.t <= 0) {
			const count = L.count + amount;
			const target = this.nearestEnemies(h.x, h.y, 1, KNIFE_AIM_RANGE)[0];
			const base = target ? Math.atan2(target.y - h.y, target.x - h.x) : Math.atan2(h.fy, h.fx);
			for (let i = 0; i < count; i++) {
				this.addProjectile(h, 'knife', base + (i - (count - 1) / 2) * L.spread, L.speed, L.dmg * dmgMul, L.pierce, 1.1, null, 0, {
					src, spike: { dmg: L.spikeDmg * dmgMul, life: L.spikeLife * durMul, root: L.spikeRoot * ctrlMul },
				});
			}
			w.t = L.cd * cdMul;
		}
		w.tt = (w.tt ?? 0) - dt;
		if (w.tt <= 0) {
			const o = { r: L.radius * areaMul, dmg: L.trapDmg * dmgMul, root: L.root * ctrlMul, max: L.max, src, rearm: L.rearm };
			const pack = this.densestNear(h.x, h.y, TRIPWIRE_CAST_R);
			if (pack) {
				const dx = pack.x - h.x, dy = pack.y - h.y, d = Math.hypot(dx, dy) || 1;
				// Around a boss the pair closes in so both traps bite it; in a pack the thread spans the crowd's path.
				const half = pack.boss ? (o.r + pack.r * 0.5) * 0.8 : TRIPWIRE_SPAN / 2;
				const nx = -dy / d * half, ny = dx / d * half;
				this.layTrap(h, { ...o, x: pack.x + nx, y: pack.y + ny });
				this.layTrap(h, { ...o, x: pack.x - nx, y: pack.y - ny });
				this.fx.push(['wire', Math.round(pack.x + nx), Math.round(pack.y + ny), Math.round(pack.x - nx), Math.round(pack.y - ny), 0]);
			} else this.layTrap(h, o);
			w.tt = L.trapCd * cdMul;
		}
		w.wt = (w.wt ?? 0) - dt;
		if (w.wt <= 0) {
			w.wt = L.wireTick;
			this.wireHits(h, L.link, L.wireDmg * dmgMul, src);
		}
	}

	// Threads between the owner's traps no farther than `link` apart cut everything on the line.
	wireHits(h, link, dmg, src) {
		const mine = this.traps.filter((t) => t.owner === h && t.kind === 0);
		let flashes = 0;
		for (let i = 0; i < mine.length; i++) {
			for (let j = i + 1; j < mine.length; j++) {
				const a = mine[i], b = mine[j];
				let cut = false;
				const lx = b.x - a.x, ly = b.y - a.y, l2 = lx * lx + ly * ly;
				if (l2 > link * link || l2 < 1) continue;
				const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
				for (const e of this.grid.query(mx, my, Math.sqrt(l2) / 2 + MAX_ENEMY_R, this.q3)) {
					if (e.dead) continue;
					const k = clamp(((e.x - a.x) * lx + (e.y - a.y) * ly) / l2, 0, 1);
					const px = a.x + lx * k, py = a.y + ly * k;
					if (dist2(e.x, e.y, px, py) >= (e.r + 6) * (e.r + 6)) continue;
					this.hurtEnemy(e, dmg, h, src);
					if (!cut) {
						cut = true;
						if (flashes++ < WIRE_CUT_FX) this.fx.push(['wire', Math.round(a.x), Math.round(a.y), Math.round(b.x), Math.round(b.y), 1]);
					}
				}
			}
		}
	}

	// The densest spot within `range` of (x, y): the enemy with the most neighbors among the 12 nearest.
	densestNear(x, y, range) {
		let best = null, bn = -1;
		for (const c of this.nearestEnemies(x, y, 12, range)) {
			let n = 0;
			for (const o of this.grid.query(c.x, c.y, DENSE_R, this.q3)) if (!o.dead && dist2(o.x, o.y, c.x, c.y) < DENSE_R * DENSE_R) n++;
			if (n > bn) {
				bn = n;
				best = c;
			}
		}
		return best;
	}

	// Ball lightning homes in on the densest group near it; clients get the new leg as 'orbm'.
	aimOrb(o) {
		o.aimT = ORB_AIM_EVERY;
		const c = this.densestNear(o.x, o.y, ORB_AIM_RANGE);
		if (!c || dist2(c.x, c.y, o.tx, o.ty) < ORB_AIM_MIN * ORB_AIM_MIN) return;
		o.tx = c.x;
		o.ty = c.y;
		this.fx.push(['orbm', o.id, Math.round(o.x), Math.round(o.y), Math.round(o.tx), Math.round(o.ty), o.speed, round3(o.life), round3(this.time), Math.round(o.r)]);
	}

	updateOrbs(dt) {
		if (!this.orbs.length) return;
		let j = 0;
		for (const o of this.orbs) {
			o.aimT -= dt;
			if (o.aimT <= 0) this.aimOrb(o);
			const dx = o.tx - o.x, dy = o.ty - o.y;
			const d = Math.hypot(dx, dy);
			if (d > 0.01) {
				const step = Math.min(d, o.speed * dt);
				o.x += (dx / d) * step;
				o.y += (dy / d) * step;
			}
			o.t -= dt;
			if (o.t <= 0) {
				o.t = o.tick;
				let zaps = 0, core = null, cd = Infinity;
				for (const e of this.grid.query(o.x, o.y, o.r + MAX_ENEMY_R, this.q1)) {
					const rr = o.r + e.r * 0.5;
					const d = dist2(e.x, e.y, o.x, o.y);
					if (e.dead || d >= rr * rr) continue;
					if (zaps++ < 3) this.fx.push(['zap', Math.round(o.x), Math.round(o.y), Math.round(e.x), Math.round(e.y)]);
					this.hurtEnemy(e, o.dmg, o.owner, o.src, e.x - o.x, e.y - o.y);
					if (!e.dead && d < cd) {
						cd = d;
						core = e;
					}
				}
				// The core discharge: the nearest enemy takes a heavy bolt, so a lone boss still melts.
				if (core && o.zap > 0) this.hurtEnemy(core, o.zap, o.owner, o.src, core.x - o.x, core.y - o.y);
			}
			o.life -= dt;
			if (o.life <= 0) {
				this.explode({ x: o.x, y: o.y, r: o.boomR, pdmg: 0, edmg: o.boom, owner: o.owner, kind: 3, src: o.src });
				continue;
			}
			this.orbs[j++] = o;
		}
		this.orbs.length = j;
	}

	nearestFrom(from, exclude, range) {
		// Kill-triggered chains can search while an area attack is iterating q2.
		const near = this.grid.query(from.x, from.y, range, []);
		let best = null, bd = range * range;
		for (const e of near) {
			if (e.dead || exclude.includes(e)) continue;
			const d = dist2(from.x, from.y, e.x, e.y);
			if (d < bd) {
				bd = d;
				best = e;
			}
		}
		return best;
	}

	// Лечение считает врага один раз за взмах, даже если обе дуги нанесли ему урон.
	whipSwing(h, L, range, dmg) {
		const ang = this.bladeAim(h, range);
		const targets = new Set();
		const cut = (angle, arc) => this.bladeArc(h, angle, arc, range, dmg, SRC.whip, 0, null, null, h, null, targets);
		const n = cut(ang, L.arc) + cut(ang + Math.PI, L.back);
		if (targets.size >= BLADE_MEND.hits && h.st === 0 && this.time >= (h.mendT ?? 0)) {
			h.mendT = this.time + BLADE_MEND.every;
			h.hp = Math.min(h.maxHp, h.hp + BLADE_MEND.hp);
		}
		return n;
	}

	// opts (#231 «Ледяная крепость»): skip(e) — blades pass this enemy; mul(e) — damage factor; onHit(e) — after the damage.
	orbitHits(h, L, dmgMul, areaMul, amount, src = SRC.orbit, opts = null) {
		src = this.weaponSource(h, src);
		// Inherited Orbit and the duo's signature ring each own one clock for all their blades.
		const key = `${h.pid}:${src.weapon}:${src.component ?? src.weapon}`;
		const R = L.radius * areaMul;
		const bladeR = ORBIT_BLADE_R * areaMul;
		const count = L.count + amount;
		const bx = [], by = [];
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(this.time, L.rps, i, count);
			bx.push(h.x + Math.cos(a) * R);
			by.push(h.y + Math.sin(a) * R);
		}
		if (this.tickNo % 3 === 0) for (let i = 0; i < count; i++) this.breakAround(bx[i], by[i], bladeR, h);
		const near = this.grid.query(h.x, h.y, R + bladeR + MAX_ENEMY_R, this.q2);
		if (!near.length) return;
		for (const e of near) {
			if (e.dead) continue;
			if (e.oh && (e.oh[key] ?? 0) > this.time) continue;
			if (opts?.skip?.(e)) continue;
			const rr = (bladeR + e.r) * (bladeR + e.r);
			for (let i = 0; i < bx.length; i++) {
				if (dist2(e.x, e.y, bx[i], by[i]) < rr) {
					(e.oh ??= {})[key] = this.time + L.hitCd;
					this.hurtEnemy(e, L.dmg * dmgMul * (opts?.mul?.(e) ?? 1), h, src);
					opts?.onHit?.(e);
					if (h.mods.armor > 0) h.guard = Math.min(3, h.guard + 1); // Хоровод + Кольчуга
					break;
				}
			}
		}
	}

	// `outT` > 0 makes a returning projectile (sickle): straight out for outT seconds, then back to the owner.
	// opts: x, y (start), src, spike (knife becomes a spike on a miss), trail (ice trail), freezeBack (freeze on the way back).
	addProjectile(h, kind, ang, speed, dmg, pierce, life, target, outT = 0, opts = {}) {
		const p = {
			id: this.nextId++, kind: KIND_INDEX[kind], src: this.weaponSource(h, opts.src ?? SRC[kind === 'knife' ? 'knives' : kind]), owner: h,
			x: opts.x ?? h.x, y: opts.y ?? h.y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, speed, dmg, pierce, life, target,
			hit: [], outT, returns: outT > 0, spike: opts.spike ?? null, trail: opts.trail ?? null, freezeBack: opts.freezeBack ?? 0, anyHit: false,
			r: opts.r ?? PROJ_R, kb: opts.kb ?? 0, split: opts.split ?? 0, shed: opts.shed ?? null, bond: opts.bond ?? false, onEnd: opts.onEnd ?? null,
			seek: opts.seek ?? false, caltrop: opts.caltrop ?? null, returnTrail: opts.returnTrail ?? false, lane: opts.lane ?? null, fire: opts.fire ?? null,
			burnHit: opts.burnHit ?? 0, markExt: opts.markExt ?? 0, boom: opts.boom ?? null, drop: opts.drop ?? null,
		};
		this.projectiles.push(p);
		// Projectiles often live shorter than a snapshot interval, so clients simulate them from events.
		const ev = ['shot', p.id, p.kind, Math.round(p.x), Math.round(p.y), Math.round(p.vx), Math.round(p.vy),
			round3(life), target ? target.id : -1, round3(this.time)];
		if (outT > 0) ev.push(h.pid, round3(outT));
		else {
			if (opts.big) ev.push(-1, 0, opts.big);
			// A return already has a pid. The short cosmetic author never initiates a turn.
			if (h.skinAttack === kind && h.author) ev.push(h.author);
		}
		this.fx.push(ev);
		return p;
	}

	// Swarm: a spark that hits breaks into smaller sparks seeking other enemies.
	splitSpark(p, e) {
		const exclude = [e];
		for (let i = 0; i < p.split; i++) {
			const t = this.nearestFrom(e, exclude, 260);
			if (t) exclude.push(t);
			const a = t ? Math.atan2(t.y - e.y, t.x - e.x) : Math.random() * Math.PI * 2;
			this.addProjectile(p.owner, 'bolt', a, p.speed, p.dmg * 0.5, 1, 1.0, t ?? null, 0, { x: e.x, y: e.y, src: p.src });
		}
	}

	iceTrail(p, dt) {
		const tr = p.trail;
		tr.acc += dt;
		if (tr.acc < tr.every) return;
		tr.acc = 0;
		// Not sent to clients: they draw the trail from the disc's own path.
		this.puddles.push({ id: this.nextId++, owner: p.owner, x: p.x, y: p.y, r: tr.r, life: tr.life, dmg: 0, tick: 1, t: 1, slow: tr.slow, hidden: true });
	}

	// Залп: the spear drops a pair of knives to both sides every `every` px of flight.
	shedKnives(p, dt) {
		const s = p.shed;
		s.acc += p.speed * dt;
		if (s.acc < s.every) return;
		s.acc -= s.every;
		const a = Math.atan2(p.vy, p.vx);
		for (const side of [1, -1]) {
			this.addProjectile(p.owner, 'knife', a + side * (Math.PI / 2 - 0.35), s.speed, s.dmg, 1, s.life, null, 0, { x: p.x, y: p.y, src: p.src });
		}
	}

	// Копьё + Узы: a spear that flies past an ally gets +30% damage.
	spearBond(p) {
		for (const o of this.heroes.values()) {
			if (o === p.owner || o.st !== 0 || dist2(o.x, o.y, p.x, p.y) > SPEAR_BOND_R * SPEAR_BOND_R) continue;
			p.bonded = true;
			p.dmg *= SPEAR_BOND_MUL;
			return;
		}
	}

	plantBanner(h, x, y, L) {
		const b = { owner: h, x, y, r: L.radius * h.mods.areaMul, t: this.time + L.life * h.mods.durMul };
		this.banners = this.banners.filter((o) => o.owner !== h);
		this.banners.push(b);
		this.fx.push(['banner', h.pid, Math.round(x), Math.round(y), round3(L.life * h.mods.durMul), Math.round(b.r)]);
	}

	seekNext(p, from) {
		let best = null, bd = 260 * 260;
		for (const e of this.grid.query(from.x, from.y, 260, this.q3)) {
			if (e.dead || p.hit.includes(e.id)) continue;
			const d = dist2(from.x, from.y, e.x, e.y);
			if (d < bd) {
				bd = d;
				best = e;
			}
		}
		return best;
	}

	endProjectile(p) {
		this.fx.push(['pend', p.id, Math.round(p.x), Math.round(p.y), round3(this.time)]);
	}

	updateProjectiles(dt) {
		const near = this.q1;
		let j = 0;
		for (const p of this.projectiles) {
			if (p.ricochet) {
				if (stepRicochet(this, p, dt)) this.projectiles[j++] = p;
				else this.endProjectile(p);
				continue;
			}
			p.life -= dt;
			if (p.life <= 0 || p.pierce <= 0) {
				if (p.onEnd) p.onEnd(p);
				if (p.spike && !p.anyHit) this.layTrap(p.owner, { kind: 3, x: p.x, y: p.y, r: 14, dmg: p.spike.dmg, root: p.spike.root, life: p.spike.life, src: p.src });
				if (p.drop && !p.dropped) this.dropPoison(p, p.x, p.y);
				this.endProjectile(p);
				continue;
			}
			if (p.trail && (!p.returnTrail || p.outT <= 0)) {
				this.iceTrail(p, dt);
				// One ring every RING_FX_EVERY s, not every trail patch (0.11 s): fx budget.
				if (p.returnTrail && p.trail.acc < dt && this.time >= (p.ringT ?? 0)) {
					p.ringT = this.time + RING_FX_EVERY;
					this.fx.push(['buildring', Math.round(p.x), Math.round(p.y), p.trail.r, 2]);
				}
			}
			if (p.shed) this.shedKnives(p, dt);
			if (p.lane) this.dropLane(p, dt);
			if (p.fire) this.dropFire(p, dt);
			if (p.caltrop && !(p.returns && p.outT <= 0)) {
				p.caltrop.acc += p.speed * dt;
				if (p.caltrop.acc >= p.caltrop.every) {
					p.caltrop.acc -= p.caltrop.every;
					this.layTrap(p.owner, { kind: 3, x: p.x, y: p.y, r: 14, dmg: p.caltrop.dmg, root: OVR_SPIKE.root, life: OVR_SPIKE.life, max: OVR_SPIKE.max, src: p.src });
				}
			}
			if (p.bond && !p.bonded) this.spearBond(p);
			if (p.outT > 0) {
				p.outT -= dt;
				if (p.outT <= 0) {
					p.hit.length = 0; // a new pass on the way back
					if (p.backSrc) {
						p.src = p.backSrc;
						if (p.target) {
							p.target = null;
							this.fx.push(['ptgt', p.id, -1, round3(this.time)]);
						}
					}
				}
			} else if (p.returns) {
				// Returning: fly straight at the owner and vanish on touch.
				const dx = p.owner.x - p.x, dy = p.owner.y - p.y;
				const d = Math.hypot(dx, dy) || 1;
				if (d < SICKLE_CATCH) {
					this.endProjectile(p);
					continue;
				}
				p.vx = (dx / d) * p.speed;
				p.vy = (dy / d) * p.speed;
			}
			if (p.target) {
				if (p.target.dead) {
					p.target = p.seek ? this.seekNext(p, p) : this.nearestEnemies(p.x, p.y, 1, 400)[0] ?? null;
					this.fx.push(['ptgt', p.id, p.target ? p.target.id : -1, round3(this.time)]);
				}
				if (p.target) {
					const dx = p.target.x - p.x, dy = p.target.y - p.y;
					const d = Math.hypot(dx, dy) || 1;
					const k = Math.min(1, dt * 10);
					p.vx += ((dx / d) * p.speed - p.vx) * k;
					p.vy += ((dy / d) * p.speed - p.vy) * k;
					const v = Math.hypot(p.vx, p.vy) || 1;
					p.vx = (p.vx / v) * p.speed;
					p.vy = (p.vy / v) * p.speed;
				}
			}
			const sweep = p.spool ? { x: p.x, y: p.y } : null;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			if (sweep) sweepGems(this, p, sweep);
			this.breakAround(p.x, p.y, p.r, p.owner);
			this.grid.query(p.x, p.y, p.r + MAX_ENEMY_R, near);
			for (const e of near) {
				if (e.dead || p.hit.includes(e.id)) continue;
				const min = e.r + p.r;
				if (dist2(e.x, e.y, p.x, p.y) >= min * min) continue;
				p.hit.push(e.id);
				p.anyHit = true;
				// «Таран» (Копейщица): her spears hit harder for every enemy already pierced.
				const ram = p.kind === KIND_INDEX.spear ? p.owner.trait.spearRam : 0;
				if (p.src === SRC.sickle && p.outT > 0 && p.owner.mods.piercePower > 0) (p.outHits ??= new Set()).add(e.id);
				const followUp = p.hit.length > 1 || (p.outT <= 0 && p.outHits?.has(e.id));
				const lens = followUp ? Math.min(0.65, p.owner.mods.piercePower) : 0;
				this.hurtEnemy(e, p.dmg * (1 + ram * (p.hit.length - 1)) * (1 + lens), p.owner, p.src, p.vx, p.vy);
				if (p.onHit) p.onHit(p, e);
				if (this.lastCrit && p.src === SRC.knives && !p.critPierced) { // Ножи + Острота
					p.critPierced = true;
					p.pierce++;
				}
				if (p.freezeBack > 0 && p.outT <= 0 && !e.dead && !e.boss) this.freeze(e, p.freezeBack, p.owner);
				if (p.kb && !e.dead && !e.boss && !(p.returns && p.outT <= 0)) this.knock(e, e.x - p.vx, e.y - p.vy, ram ? p.kb * p.owner.trait.spearKb : p.kb);
				if (p.split) this.splitSpark(p, e);
				if (p.burnHit && !e.dead) this.burn(e, p.owner, p.burnHit, 2, undefined, p.src);
				if (p.markExt && !e.dead && e.markT > this.time) e.markT = Math.max(e.markT, this.time + p.markExt);
				if (p.boom) {
					this.explode({ x: e.x, y: e.y, r: p.boom.r, pdmg: 0, edmg: p.dmg, owner: p.owner, kind: 0, src: p.src, burn: { frac: p.boom.burn / Math.max(1, p.dmg), dur: 2 }, skip: e });
				}
				if (p.drop && !p.dropped) this.dropPoison(p, e.x, e.y);
				if (--p.pierce <= 0) break;
				if (p.seek) {
					// Overclocks «Рикошет» and «Шаровая молния»: after a hit the projectile turns to a neighbour it has not hit yet.
					p.target = this.seekNext(p, e);
					this.fx.push(['ptgt', p.id, p.target ? p.target.id : -1, round3(this.time)]);
				} else if (p.target === e) {
					p.target = null;
					this.fx.push(['ptgt', p.id, -1, round3(this.time)]);
				}
			}
			if (p.pierce > 0) this.projectiles[j++] = p;
			else this.endProjectile(p);
		}
		this.projectiles.length = j;
	}

	updateTraps(dt) {
		if (!this.traps.length) return;
		const near = [];
		const shards = [];
		let j = 0;
		for (const t of this.traps) {
			if (!this.heroes.has(t.owner.pid) || dist2(t.x, t.y, t.owner.x, t.owner.y) > TRAP_FAR2) continue;
			t.life -= dt;
			if (t.life <= 0) continue;
			let victim = null;
			if (t.armT <= this.time) {
				this.grid.query(t.x, t.y, t.r + MAX_ENEMY_R, near);
				for (const e of near) {
					const rr = t.r + e.r * 0.5;
					if (!e.dead && dist2(e.x, e.y, t.x, t.y) < rr * rr) {
						victim = e;
						break;
					}
				}
			}
			if (!victim) {
				this.traps[j++] = t;
				continue;
			}
			const src = t.src ?? SRC.traps;
			const stays = t.rearm > 0 && (t.uses === undefined || t.uses > 1);
			if (t.uses > 0) t.uses--; // Растяжка: traps hold the thread net and re-arm instead of vanishing
			if (t.kind === 4) {
				// Wolf pit: a blast that roots everyone around.
				this.explode({ x: t.x, y: t.y, r: t.blastR, pdmg: 0, edmg: t.dmg, owner: t.owner, kind: 5, src });
				for (const e of this.grid.query(t.x, t.y, t.blastR + MAX_ENEMY_R, near)) {
					if (!e.dead && dist2(e.x, e.y, t.x, t.y) < (t.blastR + e.r) ** 2) this.root(e, t.root, t.owner);
				}
				continue;
			}
			if (t.kind === 1) {
				// Mine: blast and recharge instead of vanishing.
				// #168 Минное поле: a boss in the blast takes the mine ×bossMul; everyone else — the plain blast.
				this.explode({ x: t.x, y: t.y, r: t.blastR, pdmg: 0, edmg: t.dmg, owner: t.owner, kind: 5, src, kb: t.kb, burn: t.burn, bossMul: t.bossMul });
				t.armT = this.time + t.recharge;
				this.traps[j++] = t;
				continue;
			}
			this.fx.push(['snap', Math.round(t.x), Math.round(t.y)]);
			this.root(victim, t.root, t.owner);
			this.hurtEnemy(victim, t.dmg * (t.uses !== undefined && victim.boss ? 1.5 : 1), t.owner, src);
			if (t.frost) this.frostWave(t, src);
			if (stays) {
				t.armT = this.time + t.rearm;
				t.fired = true;
				this.traps[j++] = t;
			}
			if (t.shards) shards.push(t);
			if (t.splash > 0) {
				let rooted = 1;
				for (const e of this.grid.query(t.x, t.y, t.splash + MAX_ENEMY_R, near)) {
					const rr = t.splash + e.r * 0.5;
					if (e !== victim && !e.dead && dist2(e.x, e.y, t.x, t.y) < rr * rr) {
						this.hurtEnemy(e, t.dmg * SPLASH_FRAC * (t.uses !== undefined && e.boss ? 1.5 : 1), t.owner, src);
						if (rooted++ < t.rootTargets) this.root(e, t.root, t.owner);
					}
				}
			}
		}
		this.traps.length = j;
		// «Осколки»: three spikes around a trap that went off.
		for (const t of shards) {
			const a0 = Math.random() * Math.PI * 2;
			for (let k = 0; k < 3; k++) {
				this.layTrap(t.owner, { kind: 3, x: t.x + Math.cos(a0 + k * 2.094) * 38, y: t.y + Math.sin(a0 + k * 2.094) * 38, r: 14, dmg: t.dmg * OVR_SPIKE.frac, root: OVR_SPIKE.root, life: OVR_SPIKE.life, max: OVR_SPIKE.max, src: t.src });
			}
		}
	}

	updatePuddles(dt) {
		const near = [];
		let j = 0;
		for (const z of this.puddles) {
			z.life -= dt;
			if (z.life <= 0) {
				if (z.tag === 'embers' && z.emberUntil !== round3(this.time)) {
					(this.emberTimes ??= []).push(z.id, z.emberBorn, round3(this.time));
				}
				if (z.brew && z.brew[5] !== round3(this.time)) this.fx.push(['brewEnd', z.id, round3(this.time)]);
				if (!z.brew || this.time >= z.brew[5] - .001) z.onEmpty?.();
				continue;
			}
			if (z.slow > 0) this.slowInPuddle(z);
			z.t -= dt;
			if (z.t <= 0) {
				z.t = z.tick;
				this.grid.query(z.x, z.y, z.r + MAX_ENEMY_R, near);
				if (z.dmg > 0) {
					let stained, points;
					for (const e of near) {
						const rr = z.r + e.r * 0.5;
						if (e.dead || dist2(e.x, e.y, z.x, z.y) >= rr * rr) continue;
						if ((z.tag === 'imprint' || z.tag === 'mixture' || z.tag === 'embers') && !allowFieldTick(this, e, z)) continue;
						let entry = false;
						if (z.baseTrail) {
							const key = z.owner.pid + ':' + z.src.weapon;
							const previous = e.trailHits?.[key];
							if (previous && previous.next > this.time) continue;
							entry = !previous || this.time - previous.last > 0.6;
							(e.trailHits ??= {})[key] = { next: this.time + z.tick - 1e-8, last: this.time };
						}
						if (z.wet) {
							e.wetT = this.time + WET_HOLD;
							e.wetZ = z;
						}
						if (z.charged) {
							z.charged = false;
							this.fx.push(['zap', Math.round(e.x), Math.round(e.y - 180), Math.round(e.x), Math.round(e.y)]);
							this.hurtEnemy(e, z.dmg * 2.4, z.owner, inheritOrigin(SRC_CHARGED, z.src), 0, 1); // wakes no perks (DESIGN: perks only from weapon hits)
						}
						let src = z.src ?? (z.heal ? SRC.censer : SRC.flask);
						const first = z.firstTick && !z.firstTick.seen.has(e.id);
						if (first) {
							src = z.firstTick.src;
							if (!z.brew) z.firstTick.seen.add(e.id);
						}
						const glassDebt = first ? (e.glass?.owed.length ?? 0) : 0;
						const hp = e.hp;
						const dealt = this.hurtEnemy(e, z.dmg * (entry ? 2.5 : 1), z.owner, src,
							z.brew ? z.x - e.x : undefined, z.brew ? z.y - e.y : undefined, z.brew ? round3(this.time) : undefined);
						// Невредимый босс может выйти из защиты до тика соседней лужи.
						if (z.brew && e.boss && e.immuneT > this.time) e.mixtureTicks.delete(z.owner.pid);
						// Захват возвращает принятый урон, свежее Стекло записывает его в долг.
						if (z.brew && first && (dealt > 0 || e.glass?.owed.length > glassDebt)) z.firstTick.seen.add(e.id);
						if (z.brew && dealt > 0 && (e.dead || e.hp < hp)) {
							(stained ??= []).push(e.id);
							(points ??= []).push(Math.round(e.x), Math.round(e.y));
						}
						if (z.burn && !e.dead) this.burn(e, z.owner, z.burn, z.burnDur ?? 2, undefined, z.src);
						if (z.resonance && !e.dead) { e.resonanceT = this.time + 1; e.resonancePower = z.resonance; e.resonanceWeapon = z.src.weapon; }
						if (z.drag && !e.dead && !e.boss) {
							timedControl(e, 'drag', z.drag, z.tick + 0.1, z.owner, this.time);
						}
						if (z.mark && !e.dead) {
							if (e.markT <= this.time || z.mark > e.markMul) { e.markMul = z.mark; e.markOwner = z.owner; }
							e.markT = Math.max(e.markT, this.time + z.tick + 0.3);
						}
					}
					if (stained) this.fx.push(['pathContact', z.owner.pid, 'potion', Math.round(this.time * 1000), stained, points]);
					this.breakAround(z.x, z.y, z.r, z.owner);
				}
			}
			if (z.heal > 0) {
				for (const o of this.heroes.values()) {
					if (o !== z.owner && o.st === 0 && dist2(o.x, o.y, z.x, z.y) < z.r * z.r) this.healSupport(z.owner, o, z.heal * dt, true);
				}
			}
			this.puddles[j++] = z;
		}
		this.puddles.length = j;
	}

	slowInPuddle(z) {
		const near = this.grid.query(z.x, z.y, z.r + MAX_ENEMY_R, this.q2);
		for (const e of near) {
			const rr = z.r + e.r * 0.5;
			if (e.dead || dist2(e.x, e.y, z.x, z.y) >= rr * rr) continue;
			this.slowEnemy(e, z.slow, SLOW_HOLD, z.owner);
		}
	}

	updateGems(dt, alive) {
		if (!alive.length) return;
		if (this.isLiving || this.forgeLevels) {
			const forge = this.forgeLevels;
			let kept = 0;
			for (const g of this.gems) {
				const catcher = forge && (g.caught?.st === 0 && !g.caught.offline ? g.caught : g.pull);
				if (catcher && catcher.st === 0 && !catcher.offline && this.heroes.get(catcher.pid) === catcher) {
					this.collectGem(catcher, g.xp, g.cool, g);
					continue;
				}
				let closest = null, best = Infinity;
				for (const h of alive) {
					if (h.st !== 0 || h.offline) continue;
					const radius = (forge ? BASE_MAGNET : 36) * h.mods.magnetMul;
					const d = dist2(h.x, h.y, g.x, g.y);
					if (d <= radius * radius && d < best) { closest = h; best = d; }
				}
				if (closest) this.collectGem(closest, g.xp, g.cool, g);
				else {
					if (forge && !this.fin && this.time - g.born >= GEM_COOL.after) g.cool = true;
					this.gems[kept++] = g;
				}
			}
			this.gems.length = kept;
			return;
		}
		// #156 «Хвост кометы»: no cooling and no crawl from the finale prelude on and in «Орда».
		const comet = !this.fin && !this.isHorde;
		let j = 0;
		for (const g of this.gems) {
			let best = null, bd = Infinity;
			if (g.caught && g.caught.st === 0 && !g.caught.offline && this.heroes.get(g.caught.pid) === g.caught) {
				this.collectGem(g.caught, g.xp, g.cool, g);
				continue;
			}
			if (g.pull && g.pull.st === 0 && this.heroes.has(g.pull.pid)) {
				best = g.pull;
				bd = dist2(g.x, g.y, best.x, best.y);
			} else {
				g.pull = null;
				for (const h of alive) {
					if (h.st !== 0) continue;
					const d = dist2(g.x, g.y, h.x, h.y);
					const mr = BASE_MAGNET * h.mods.magnetMul;
					if (d < mr * mr && d < bd) {
						bd = d;
						best = h;
					}
				}
			}
			if (best) {
				const d = Math.sqrt(bd);
				if (d < PLAYER_RADIUS + 6) {
					this.collectGem(best, g.xp, g.cool, g);
					continue;
				}
				const step = Math.min(d, (g.pull ? GEM_PULL_SPEED * 2 : GEM_PULL_SPEED) * dt);
				g.x += ((best.x - g.x) / d) * step;
				g.y += ((best.y - g.y) / d) * step;
			} else if (comet) this.crawlGem(g, alive, dt);
			this.gems[j++] = g;
		}
		this.gems.length = j;
	}

	// #156: a gem nobody's magnet reached for GEM_COOL.after s cools once (cheaper) and crawls to the nearest living hero.
	crawlGem(g, alive, dt) {
		if (!g.cool) {
			if (this.time - (g.born ?? this.time) < GEM_COOL.after) return;
			g.cool = true;
			g.xp *= g.gold ? GEM_COOL.goldMul : GEM_COOL.mul;
		}
		let best = null, bd = GEM_COOL.reach * GEM_COOL.reach;
		for (const h of alive) {
			if (h.st !== 0) continue;
			const d = dist2(g.x, g.y, h.x, h.y);
			if (d < bd) {
				bd = d;
				best = h;
			}
		}
		if (!best) return;
		const d = Math.sqrt(bd) || 1;
		const step = Math.min(d, (GEM_COOL.speed + GEM_COOL.magnetSpeed * (best.build?.magnet ?? best.passives.get('magnet') ?? 0)) * dt);
		g.x += ((best.x - g.x) / d) * step;
		g.y += ((best.y - g.y) / d) * step;
	}

	collectGem(h, xp, cool = false, gem = null) {
		if (this.forgeLevels && gem) {
			const at = Math.round(this.time * 1000);
			const tier = gemTier(gem.base ?? xp, gem.gold);
			let ev = h.gemStep;
			if (!ev || ev[4] !== at) {
				ev = ['footgem', h.pid, Math.round(gem.x), Math.round(gem.y), at, tier, 1, [], 1];
				this.fx.push(ev);
				h.gemStep = ev;
			}
			if (tier > ev[5]) {
				ev[2] = Math.round(gem.x);
				ev[3] = Math.round(gem.y);
				ev[5] = tier;
			}
			if (!cool) ev[6] = 0;
			ev[7].push(gem.id);
		}
		if (gem && h.arsenal?.flint) arsenalGem(this, h, gem);
		xp *= this.xpMul;
		if (cool) this.xpCool += xp;
		else this.xpHot += xp;
		const greed = (o) => (o.altarXpT > this.time ? ALTAR_DEALS[1].xpMul : 1);
		this.addXp(h, xp * h.mods.xpMul * greed(h));
		for (const o of this.heroes.values()) if (o !== h) this.addXp(o, xp * o.mods.xpMul * greed(o));
	}

	xpNeed(h) {
		return (this.forgeLevels ? forgeXpForNext : xpForNext)(h.level, this.heroes.size);
	}

	// #693. A share of the level from a chest, a caravan or a star. A forge level costs two old ones, the xp stays the same.
	addLevelShare(h, share) {
		this.addXp(h, this.xpNeed(h) * (this.forgeLevels && h.level > 1 ? share / 2 : share));
	}

	addXp(h, xp) {
		h.xp += xp * (this.daily?.mods.xp ?? 1);
		let need = this.xpNeed(h);
		while (h.xp >= need) {
			h.xp -= need;
			h.level++;
			this.fx.push(['lvl', h.pid]);
			if (h.smithy) smithyReward(this, h, 'level');
			else this.grantOffer(h);
			need = this.xpNeed(h);
		}
	}

	// The heart lasts longer than its damage bonus. Use tick numbers for the strict 17/18 boundary.
	rescueLeft() {
		const f = this.fin, w = f?.heart;
		if (!w || f.rescueUsed || f.killed || this.state !== 'play' || !this.finPlan || this.daily || this.isHorde
			|| this.heroes.size < 2 || this.heroes.size > 8 || MODES[this.mode]?.seconds !== this.runLength
			|| Math.round(this.time * TICK_HZ) >= this.runLength * TICK_HZ) return 0;
		const l = f.lord;
		if (f.phase !== w.phase || !this.lordLive(l, w.ep) || l.bs !== 'open' || l.openKind !== 'heart' || this.time >= l.openT) return 0;
		return Math.max(0, HEART_TICKS - (this.tickNo - w.tick));
	}

	rescueHands(target) {
		const hands = [];
		for (const h of this.heroes.values()) {
			if (!h.offline && h.st === 0 && dist2(h.x, h.y, target.x, target.y) < REVIVE_RADIUS ** 2) hands.push(h);
		}
		return hands;
	}

	// Sample before anyone stands up. Changing helpers is fine, an empty tick loses the hold.
	rescueContact() {
		const f = this.fin, left = this.rescueLeft();
		const old = f.hold;
		f.hold = null;
		if (!left) return null;
		let best = Infinity, chosen = null;
		for (const h of this.heroes.values()) {
			if (h.st !== 1 || h.offline) continue;
			const hands = this.rescueHands(h);
			if (!hands.length) continue;
			if (old?.pid === h.pid && old.last === this.tickNo - 1) {
				old.last = this.tickNo;
				f.hold = old;
				return hands;
			}
			if (left <= HOLD_TICKS) continue;
			const d = Math.min(...hands.map(o => dist2(o.x, o.y, h.x, h.y)));
			if (d < best || (d === best && h.pid < chosen.pid)) {
				best = d;
				chosen = { pid: h.pid, hands };
			}
		}
		if (!chosen) return null;
		f.hold = { pid: chosen.pid, start: this.tickNo, last: this.tickNo };
		this.fx.push(['rhold', chosen.pid, this.tickNo]);
		return chosen.hands;
	}

	rescueSnapshot() {
		const f = this.fin;
		if (f.rescueUsed) return [3];
		const left = this.rescueLeft();
		if (!left) return;
		const { hold, heart } = f;
		if (hold) {
			const h = this.heroes.get(hold.pid);
			if (h?.st === 1 && !h.offline && this.rescueHands(h).length)
				return [2, heart.tick, left, hold.start, hold.pid, hold.last - hold.start + 1];
		}
		if (left <= HOLD_TICKS) return;
		const online = [...this.heroes.values()].filter(h => !h.offline);
		if (!online.some(h => h.st === 0)) return;
		const pids = online.filter(h => h.st === 1).map(h => h.pid).sort((a, b) => a - b);
		if (pids.length) return [1, heart.tick, left, ...pids];
	}

	manualRevive(h, helpers, hold = null) {
		if (h.bossItems) delete h.bossItems.spirit;
		h.st = 0;
		if (this.isLiving && h.offer) this.sendOffer(h);
		else this.refreshDuoDps(h);
		h.downCause = null;
		h.rev = 0;
		h.hp = h.maxHp * liftHp(helpers);
		h.iframes = REVIVE_IFRAMES;
		h.lastPosT = this.time;
		for (const o of helpers) o.revives++;
		this.fx.push(hold ? ['up', h.pid, 'rescue', hold.start, this.tickNo] : ['up', h.pid]);
		this.runLog?.up(this, h);
	}

	updateRevive(dt) {
		const hands = this.fin?.heart && !this.fin.rescueUsed ? this.rescueContact() : null;
		const rate = (100 / REVIVE_SECONDS) * dt;
		for (const h of this.heroes.values()) {
			if (h.st !== 1) continue;
			const helpers = [];
			for (const o of this.heroes.values()) {
				if (o.st === 0 && dist2(o.x, o.y, h.x, h.y) < REVIVE_RADIUS * REVIVE_RADIUS) helpers.push(o);
			}
			const helped = helpers.length > 0;
			const ferry = helpers.some(o => o.bossItems?.lifting?.pid === h.pid && o.bossItems.lifting.down === h.downT);
			h.rev = helped ? h.rev + rate * reviveSpeedMul(helpers.length) * liftSpeed(helpers) * this.campMul(h) * (ferry ? 2 : 1) : Math.max(h.findReviveFloor ?? 0, h.rev - rate * 0.5);
			if (h.rev >= 100) this.manualRevive(h, helpers);
		}
		if (!hands) return;
		const f = this.fin, hold = f.hold, h = this.heroes.get(hold.pid);
		if (h.st !== 1) f.hold = null; // ordinary help won, including ties
		else if (this.tickNo - hold.start + 1 >= HOLD_TICKS) {
			f.rescueUsed = true;
			f.hold = null;
			this.manualRevive(h, hands, hold);
		}
	}

	checkAllDown() {
		if (this.state !== 'play' || this.heroes.size === 0) return false;
		if (this.horde?.bossKilled) { this.finish(true, 2, 'boss'); return true; }
		for (const h of this.heroes.values()) if (h.st !== 1) return false;
		this.finish(false, 0, this.isHorde ? 'wipe' : null);
		return true;
	}

	// This run's share of the hero-unlock stats (UNLOCKS) for one player; the client adds it to its totals.
	runAchievements(h, win) {
		if (this.isHorde) return undefined;
		if (h.lateJoin) return null; // #9: a catch-up hero gets no wins, bosses or hero unlocks for this run
		return {
			wins: win ? 1 : 0,
			// v19: a Knight lying at the end counts up to his last down; lifted ones go on counting.
			knightBest: h.hero === 'knight' ? Math.floor(h.st === 1 ? h.downT : this.time) : 0,
			revives: h.revives,
			// Keep one unlock counter across rollout and rollback. Weekday facts keep the two sources separate.
			knifeKills: h.knifeKills + (h.smithyKills ?? 0),
			bosses: this.bossKills ?? 0,
			lords: this.grade === 2 ? 1 : 0,
			...hatRunStats(this, h, win),
		};
	}

	// #139: огарки of one hero for this run (wallet.js); a catch-up hero counts from his entry.
	runOgarki(h, win, card) {
		if (!h) return { n: 0, lines: [] };
		const joinT = h.joinT ?? 0;
		return runOgarki({
			present: Math.max(0, this.time - joinT), time: this.time, len: this.runLength, mode: this.mode, grade: win ? this.grade : 0,
			bosses: Math.max(0, (this.bossKills ?? 0) - (h.boss0 ?? 0)), revives: h.revives ?? 0,
			awards: Array.isArray(card?.awards) ? card.awards.filter((a) => a.pid === h.pid).length : 0,
			late: !!h.lateJoin, daily: !!this.daily,
		});
	}

	// #432: the highest level a weapon reached this run, also when it is gone into an evolution or lives on in a duo.
	weaponLineLevel(h, id) {
		let lvl = Math.max(h.weapons.get(id)?.lvl ?? 0, h.weaponPeak?.[id] ?? 0);
		for (const [duo, w] of h.weapons) {
			if (!DUOS[duo]?.parts.includes(id)) continue;
			const part = w.parts?.find((x) => x.id === id);
			lvl = Math.max(lvl, part?.lvl ?? duoPartLevel(w.lvl));
		}
		return lvl;
	}

	// #432: the facts of one hero's run for the weekday board (budniki.js sanitizeFacts).
	budFacts(h, card, players) {
		if (!h) return null;
		const start = HEROES[h.hero]?.weapon;
		return {
			present: Math.max(0, Math.floor(this.time - (h.joinT ?? 0))), mode: this.mode, hero: h.hero, kills: h.kills ?? 0,
			bosses: Math.max(0, (this.bossKills ?? 0) - (h.boss0 ?? 0)), weapons: h.weapons.size, lvl: h.level ?? 0,
			duos: [...h.weapons.keys()].filter((id) => DUOS[id]).length,
			...(h.smithy ? { smithy: (h.smithy.picks ?? h.smithy.items)?.length ?? h.smithy.stage, smithyKills: h.smithyKills } : {}),
			awards: Array.isArray(card?.awards) ? card.awards.filter((a) => a.pid === h.pid).length : 0,
			revives: h.revives ?? 0, knifeKills: h.knifeKills ?? 0, startLvl: this.weaponLineLevel(h, start),
			daily: !!this.daily, squad: players >= 2,
		};
	}

	// What the finale came to, for `over` and the run log: null if the Lord never came out.
	finaleResult() {
		const f = this.fin, L = f?.lord;
		if (!L) return null;
		const total = [...L.by.values()].reduce((s, v) => s + v, 0) || 1;
		const end = f.killed?.t ?? this.time;
		return {
			killedAt: f.killed ? Math.round(end * 10) / 10 : null, sec: Math.round((end - f.fightAt) * 10) / 10,
			hpLeft: f.killed ? 0 : Math.max(0.001, round3(Math.max(0, L.hp) / L.maxHp)), lastHit: f.killed?.name ?? null,
			by: [...L.by].map(([pid, d]) => ({ pid, share: Math.round((d / total) * 100) / 100 })),
		};
	}

	// grade: 0 — the group fell, 1 — «Ночь пережита» (lived to the end), 2 — «Владыка повержен». `win` is true for both.
	// #18: base weapons of every portal user in an ordinary run (a duo counts as its parts, an evolution as its source).
	runBuilds() {
		if (this.daily || this.isHorde || this.isLiving) return null;
		const builds = {};
		for (const [pid, h] of this.heroes) {
			const uid = this.members.get(pid)?.uid;
			if (!uid) continue;
			builds[String(uid)] = [...new Set([...h.weapons.keys()].flatMap((id) => DUOS[id]?.parts ?? (EVOS[id] ? [EVOS[id].from] : [id])))];
		}
		return Object.keys(builds).length ? builds : null;
	}

	finish(win, grade = win ? 1 : 0, reason = null) {
		if (this.state === 'over') return;
		this.cancelGuards('finish');
		for (const h of this.heroes.values()) {
			endDash(this, h);
			discardHornThrows(this, h);
		}
		this.grade = grade;
		this.resultReason = this.isHorde ? reason ?? (win ? 'time' : 'wipe') : null;
		if (this.fin && this.forgeLevels) this.items = this.items.filter(it => !it.groundCall);
		this.snapshot();
		this.state = 'over';
		this.smithyOpen = false;
		this.controlCredited.clear();
		this.paused = false;
		this.frozen = false;
		for (const h of this.heroes.values()) {
			if (h.smithy) h.smithyChoice = null;
			h.offer = null;
			h.queue = 0;
		}
		this.lateDrafts.clear();
		const log = this.runLog?.build(this, win) ?? null;
		this.lastLog = log;
		const stats = [...this.resultHeroes().values()].map((h) => ({
			pid: h.pid, name: h.name, hero: h.hero, color: h.color, cos: h.cos, hat: h.hat ?? null, kills: h.kills, dmg: Math.round(h.dmg), level: h.level,
			...(this.members.get(h.pid)?.loan ? { loan: true } : {}),
			...(this.isLiving ? { build:h.build, gold:h.gold, best:h.livingBest } :
				!this.isHorde ? { ach: this.daily ? null : this.runAchievements(h, win) } : {}),
		}));
		// #139: the results card goes first: its awards pay огарки. Then every hero's огарки (`og`), the wallet hook may
		// replace them (a daily challenge already paid today) and add the balance.
		let card = null;
		try {
			card = this.isHorde || this.isLiving ? null : this.runLog?.card(this, log) ?? null;
		} catch (e) {
			console.error('results card', e);
		}
		const runId = log?.id ?? null;
		for (const s of stats) {
			s.wear = this.heroes.get(s.pid)?.wear ?? this.members.get(s.pid)?.wear ?? null;
			if (this.isLiving) continue;
			s.og = this.isHorde ? hordeOgarki() : this.runOgarki(this.heroes.get(s.pid), win, card);
			// #432: what the weekday board counts of this run (budniki.js); a guest's browser counts the same facts.
			if (!this.isHorde) s.bf = this.budFacts(this.heroes.get(s.pid), card, stats.length);
		}
		// v22: the server keeps the totals of portal users; `tot` is a player's totals after this run.
		if (!this.isHorde && !this.isLiving && this.onRunEnd) {
			const duos = new Map([...this.heroes.values()].map((h) => [h.pid, [...h.weapons.keys()].filter((id) => DUOS[id])]));
			try {
				const tot = this.onRunEnd({ win, grade, daily: this.daily, mode: this.mode, time: Math.round(this.time), players: stats.length, stats, duos, runId });
				for (const s of stats) if (tot?.has(s.pid)) s.tot = tot.get(s.pid);
			} catch (e) {
				console.error('run end hook', e);
			}
		}
		// #138: hats opened by this run — on the results and one line in the room chat.
		const hatsOpened = this.isHorde || this.isLiving || this.daily ? [] : hatsOfRun(this, stats);
		if (hatsOpened.length) {
			const message = this.chat.system?.(`✦ Открыт знак — ${hatChatLine(hatsOpened)}`);
			if (message) this.broadcast({ t: 'chat', code: this.code, m: message });
		}
		if (log) runStore.add(log, this.runUids, card, this.runBuilds());
		this.overMsg = {
			t: 'over', win, grade, daily: this.daily, fin: this.finaleResult(), card, time: Math.round(this.time * 10) / 10, host: this.host, mode: this.mode, len: this.runLength,
			ruleset: this.ruleset, directorPid: this.directorPid, directorWin: this.isHorde && !win, reason: this.resultReason,
			stats,
			runId, log,
		};
		this.broadcast(this.overMsg);
	}

	enemyState(en) {
		const t = this.time;
		let st = en.outpost || en.caravan ? ST.guard : 0;
		if (en.burnT > t || en.heat > 0) st |= ST.burn;
		if (en.heat > 0 && en.heat >= EMBER.hotFrac * en.hp) st |= ST.hot;
		if (en.resonanceT > t) st |= ST.resonance;
		if (netCharged(en, t)) st |= ST.stormMarked; // #232 «Сеть»: a charged enemy
		if (en.slowT > t) st |= ST.chill;
		if (en.frozenT > t) st |= ST.frozen;
		if (en.wetT > t) st |= ST.wet;
		if (en.markT > t) st |= ST.mark;
		if (en.forgeMarks) for (const s of en.forgeMarks.values()) {
			if (s.tar > t) { st |= ST.mark; break; }
		}
		if (en.rootT > t) st |= ST.root;
		if (en.hornCarrier) st |= ST.hornCarried;
		if (en.glassUntil > t) st |= ST.glass; // #758
		else if (en.stunT > t) st |= ST.stun;
		if (en.statueUntil > t) st |= ST.statue;
		if (en.goldUntil > t) st |= ST.gold;
		if (en.hookedT > t) st |= ST.hooked;
		if (en.elite || en.champion) st |= ST.elite;
		if (en.def?.body) st |= WANDERER;
		if (en.windT > 0 || en.fuseT > 0) st |= ST.windup;
		// #360: the Sniper's sprite faces the side its fan flies to, not the side it last walked to.
		if (en.ai === 'sniper' && en.windT > 0 && en.bvx < 0) st |= ST.aimLeft;
		if (en.ai === 'shield') {
			const k = Math.round((en.fa / (Math.PI * 2)) * SHIELD_DIRS);
			st |= ST.shield | ((((k % SHIELD_DIRS) + SHIELD_DIRS) % SHIELD_DIRS) << SHIELD_SHIFT);
		}
		return st;
	}

	// Round after grouping. Show the largest totals, so a carpet of tiny
	// poison ticks can't obscure the main strike or the enemy telegraphs.
	flushLivingHits(ps) {
		const totals = [];
		for (const h of ps) {
			if (!h.liveHits?.size) continue;
			for (const hit of h.liveHits.values()) if (hit.damage >= .5) totals.push(hit);
			h.liveHits.clear();
		}
		totals.sort((a,b) => b.damage - a.damage);
		let shown = 0;
		for (const {x,y,damage,crit,pid} of totals) {
			if (crit && this.critFx < MAX_CRIT_FX) {
				this.critFx++;
				this.fx.push(['hit', x, y, Math.round(damage), 1, pid]);
			} else if (this.hitFx < MAX_HIT_FX) {
				this.hitFx++;
				this.fx.push(['hit', x, y, Math.round(damage)]);
			}
			if (++shown >= 5) break;
		}
	}

	snapshot() {
		const ps = [...this.heroes.values()];
		if (this.isLiving) this.flushLivingHits(ps);
		const visible = (x, y) => {
			if (this.isHorde) return true;
			for (const h of ps) {
				if (dist2(x, y, h.x, h.y) < VIEW_DIST2) return true;
				const spirit = h.bossItems?.spirit;
				if (spirit && dist2(x,y,spirit.x,spirit.y) < VIEW_DIST2) return true;
			}
			return false;
		};
		const p = ps.map((h) => [
			h.pid, Math.round(h.x), Math.round(h.y), Math.ceil(h.hp), Math.round(h.maxHp), h.level,
			Math.floor(h.xp), this.xpNeed(h), h.st === AIRBORNE ? 0 : h.st, Math.round(h.rev), r2(h.fx), r2(h.fy),
			// Orbit gets a 3rd field with extra blades (Echo) so clients draw what the server hits with.
			// v20: an overclocked weapon gets a 4th field with the variant (1 or 2).
			[...h.weapons].map(([id, w]) => (DUOS[id] ? [id, w.lvl, h.mods.amount, id === 'orrery' ? this.orreryMask(h, w) : 0, 0, (w.parts ?? DUOS[id].parts.map((part) => ({ id: part, lvl: duoPartLevel(w.lvl) }))).map((part) => [part.id, part.lvl])]
				: h.smithy && (id === 'orbit' || id === 'aura') ? [id, w.lvl, 0, 0, 0, w.smithyOrbit ?? 0, Math.round((h.arsenal ? arsenalRadius(h, id) : forgeArea(h)) * 1000),
					...(h.arsenal && id === 'orbit' ? [h.arsenal.teeth ? 2 : 1] : [])]
				: w.imprint ? [id, w.lvl, h.mods.amount, w.oc ?? 0, w.imprint]
				: w.oc ? [id, w.lvl, h.mods.amount, w.oc]
				: (id === 'orbit' || id === 'windmill' || id === 'firewheel') && h.mods.amount > 0 ? [id, w.lvl, h.mods.amount] : [id, w.lvl])),
			h.ward, h.verb && heroShieldReady(h) ? 1 : 0, h.verb ? verbRow(this, h) : null, // #232 the verb state (HUD)
			...(h.arsenal ? [arsenalRow(h, this)] : []),
		]);
		const e = [];
		for (const en of this.enemies) {
			if (en.dead || !visible(en.x, en.y)) continue;
			e.push(en.id, en.type, Math.round(en.x), Math.round(en.y), clamp(Math.ceil((en.hp / en.maxHp) * 100), 1, 100), this.enemyState(en));
		}
		const b = []; // projectiles travel as shot/ptgt/pend events in fx
		const g = [];
		for (const gm of this.gems) {
			if (!visible(gm.x, gm.y)) continue;
			// #156: a cooled gem keeps the tier it was born with and rides as tier + 4.
			g.push(gm.id, Math.round(gm.x), Math.round(gm.y), gemTier(gm.base ?? gm.xp, gm.gold) + (gm.cool ? 4 : 0));
		}
		const z = [];
		let zLooks;
		for (const pz of this.puddles) {
			const seen = !pz.hidden && visible(pz.x, pz.y);
			if (pz.brew) {
				if (seen && pz.outOfView) this.fx.push(['brewPool', ...pz.brew]);
				pz.outOfView = !seen;
			}
			if (pz.tag === 'embers') {
				if (seen && pz.outOfView) (this.emberTimes ??= []).push(pz.id, pz.emberBorn, pz.emberUntil);
				pz.outOfView = !seen;
			}
			if (!seen) continue;
			z.push(pz.id, Math.round(pz.x), Math.round(pz.y), Math.round(pz.r));
			if (pz.zk >= 5 && pz.zk <= 7) (zLooks ??= []).push(pz.id, pz.zk);
		}
		const tr = [];
		for (const t of this.traps) {
			if (!visible(t.x, t.y)) continue;
			// #120: the trigger radius rides along so the drawn zone is the real one; 5 — a snare that went off and re-arms.
			const kind = t.armT <= this.time ? t.kind : t.kind === 1 ? TRAP_MINE_RECHARGING : t.kind === 0 && t.fired ? TRAP_SPRUNG : t.kind;
			tr.push(t.id, Math.round(t.x), Math.round(t.y), kind, t.owner.pid, Math.round(t.r));
		}
		const it = [];
		for (const i of this.items) if (i.groundCall || visible(i.x, i.y)) it.push(i.id, i.type, Math.round(i.x), Math.round(i.y));
		// #151 wave 2: a dropped item rides the item channel as type ITEM_TYPES.length + its index in RELIC_IDS.
		for (const g of this.relicDrops ?? []) if (visible(g.x, g.y)) it.push(g.id, ITEM_TYPES.length + RELIC_IDS.indexOf(g.relic), Math.round(g.x), Math.round(g.y));
		const boss = this.bosses.find((x) => !x.dead);
		let bossBar = null;
		if (boss) {
			// Group bar: a split twin shows both halves as one bar; [hp, maxHp, enemy type].
			let hp = 0, max = 0;
			for (const o of this.bosses) if (o.group === boss.group && !o.dead) { hp += o.hp; max += o.barMax ?? o.maxHp; }
			bossBar = [Math.ceil(hp), Math.round(max), boss.type];
			if (this.forgeLevels && !boss.finLord && this.finPlan?.lord - this.time <= 30) bossBar.push(1);
		}
		const msg = {
			t: 's', tm: Math.round(this.time * 100) / 100, swarm: swarmSnapshot(this), swarmResult: swarmResultSnapshot(this), k: this.kills, p, e, b, g, z, tr, it, mob: mobilitySnapshot(this), cv: caravanSnapshot(this),
			pa: ps.filter((h) => h.posAck !== undefined).map((h) => [h.pid, h.posAck, h.moveEpoch ?? 0]), syn: Math.round(this.synergy * 100),
			support: ps.filter((h) => h.supportDamage > 0 || Object.values(h.support).some(n=>n>0)).map((h) => [h.pid, Math.round(h.supportDamage), ...Object.values(supportStats(h))]),
			fx: this.fx, boss: bossBar, op: outpostSnapshot(this), trophy: ps.filter(h => h.victoryBanner).map(h => h.pid),
			wardGift: ps.flatMap(h => { const gift=activeWardGift(h,this.time);return gift?[[h.pid,gift.until]]:[]; }),
		};
		if (this.bossFields?.length) {
			this.bossFields = this.bossFields.filter(f => f.end > this.time - .25);
			msg.bossFields = this.bossFields.map(f => ({...f}));
		}
		if (this.smithyClock?.forgeLevels && ps.some(h => h.bossItems?.ids.length)) {
			msg.bossItems = Object.fromEntries(ps.filter(h => h.bossItems?.ids.length || h.bossItems?.shieldUntil > this.time).map(h => {
				const { ids, ready, runes, spent, riseAt, log } = h.bossItems;
				return [h.pid, { ids: [...ids], ready: { ...ready }, runes, spent, riseAt, picked: log.at(-1)?.[0],
					...(ids.includes('duo-chain') ? { partner:!h.offline && !h.st && this.heroes.get(h.bossItems.partner)?.st===0 ? h.bossItems.partner : null,
						partnerAt:h.bossItems.partnerAt, chainLit:h.bossItems.chainLit } : {}),
					...(ids.includes('cursed-crown') ? { pack:h.bossItems.pack || 0, packAt:h.bossItems.packAt } : {}),
					...(ids.includes('pin-doll') ? { threads:threadRows(h), tugAt:h.bossItems.tugAt } : {}),
					...(ids.includes('catcher-glove') ? { glove:(h.dash?.glove || this.time - h.bossItems.releaseAt < .4) && h.bossItems.lastGlove ? {...h.bossItems.lastGlove,times:[...h.bossItems.lastGlove.times]} : null, releaseAt:h.bossItems.releaseAt } : {}),
					...(ids.includes('lamp') ? { flames:h.bossItems.flames || 0, flameAt:h.bossItems.flameAt } : {}),
					...(hideKind(this,h) ? { hide:{ ...h.bossItems.hide } } : {}),
					...(h.bossItems.ids.includes('rope') ? { aim:ropeAim(this,h) } : {}),
					...(h.bossItems.bats !== undefined ? { bats:h.bossItems.bats, batChanges:h.bossItems.batChanges?.filter(change => change[0] > this.time-.5) } : {}),
					...(h.bossItems.pipes ? { pipes:h.bossItems.pipes } : {}),
					...(h.bossItems.shade ? { shade:{...h.bossItems.shade} } : {}),
					...(h.bossItems.souls ? { souls: h.bossItems.souls } : {}),
					...(h.bossItems.spirit ? { spirit: { x:h.bossItems.spirit.x, y:h.bossItems.spirit.y, start:h.bossItems.spirit.start } } : {}),
					...(h.bossItems.shieldUntil > this.time ? { shieldUntil: h.bossItems.shieldUntil } : {}) }];
			}));
		}
		if (this.mapFinds) msg.findLive = this.mapFinds.live(this, visible);
		const flights = ps.filter(h => h.flightPose && (h.flight || this.time - h.flightPose[2] <= .8));
		if (this.hornContacts) {
			msg.hornContacts = this.hornContacts;
			this.hornContacts = null;
		}
		if (this.landingPushes?.length) {
			msg.landingPushes = this.landingPushes;
			this.landingPushes = null;
		}
		if (flights.length) msg.flights = flights.map(h => h.flightPose);
		if (this.smithyClock?.weaponPaths) pathContacts(msg, ps, this.enemyDrops);
		else if (this.enemyDrops && this.fx.some(ev => ev[0] === 'forgefx' && ev[2] === 74)) msg.stormDrops = this.enemyDrops;
		this.enemyDrops = null;
		if (zLooks) msg.zLooks = zLooks;
		if (this.emberTimes) {
			msg.emberTimes = this.emberTimes;
			this.emberTimes = null;
		}
		// Active peak: [index into PEAKS, seconds left, duration]; drives the client's eclipse mask, dawn tint and HUD.
		if (this.peak) msg.pk = [this.peak.i, Math.round((this.peak.at + this.peak.dur - this.time) * 10) / 10, this.peak.dur];
		// v21 finale: [phase 1..4, seconds left (prelude: to the Lord, then to the end), ring centre x, y, radius now, final radius].
		if (this.fin) {
			const f = this.fin;
			// #42: + [duel phase 1..3, window seconds left]; #208: the window is the heart's bonus, + its radius (0 — from
			// anywhere: a stun, the last waltz). Older clients read the first six.
			const L = f.lord, open = L && !L.dead ? Math.max(0, L.bonusT - this.time) : 0;
			msg.fin = [this.finPhase(), Math.max(0, Math.round(((f.lord ? this.runLength : this.finPlan.lord) - this.time) * 10) / 10), f.cx, f.cy, Math.round(f.r), f.r1,
				f.phase, Math.round(open * 10) / 10, open > 0 ? L.bonusR : 0,
				// Тот же порог, по которому updateTimers уже объявляет замах на этом такте.
				Number(open > 1e-9 && L.bs === 'open' && (L.openKind === 'heart' || L.openKind === 'last'))];
			// #208 wave 2: the caught — [pid, x, y, changes done, needed, seconds to rust]; «Рассветная метка» — [pid, stacks, s].
			const gd = guardRow(this);
			if (gd) msg.gd = gd;
			const rs = this.rescueSnapshot();
			if (rs) msg.rs = rs;
			const caught = [], dawn = [];
			for (const h of this.heroes.values()) {
				if (h.trap) caught.push([h.pid, Math.round(h.trap.x), Math.round(h.trap.y), h.trap.done, h.trap.need, Math.round(Math.max(0, h.trap.until - this.time) * 10) / 10]);
				if (h.dawnT > this.time) dawn.push([h.pid, h.dawnN, Math.round((h.dawnT - this.time) * 10) / 10]);
			}
			if (caught.length) msg.trap = caught;
			if (dawn.length) msg.dawn = dawn;
		}
		const ev = this.events?.snap();
		if (ev) msg.ev = ev;
		this.eventSlots?.snapshot(msg);
		if (this.routes?.active) msg.route = routeSnapshot(this);
		// #22 team marks: [pid, kind, x, y, until, ready] while the mark or its cooldown lasts; room members only.
		const mk = [];
		if (this.marksOn()) for (const h of ps) {
			const m = h.mark;
			if (m && this.time < Math.max(m.until, m.ready)) mk.push([h.pid, m.kind, Math.round(m.x), Math.round(m.y), Math.round(m.until * 10) / 10, Math.ceil(m.ready * 10 - 1e-6) / 10]);
		}
		if (mk.length) msg.mk = mk;
		// #231 «Громовые вешки»: rods [id, pid, x, y, until] and arcs [ownerPid, a, b]; a/b > 0 a rod id, < 0 minus a hero pid.
		const pol = polesSnapshot(this);
		if (pol) msg.pol = pol;
		if (this.poleArcs?.length) msg.pla = this.poleArcs;
		// Перед очисткой пакета сохраняем геометрию красных атак до конца их предупреждения.
		if (this.forgeLevels && !this.fin) {
			if (this.groundCallWarnings.length) this.groundCallWarnings = this.groundCallWarnings.filter(w => w.until > this.time);
			for (const event of this.fx) {
				if (event[0] === 'warn' || event[0] === 'bline') {
					this.groundCallWarnings.push({ event, until: this.time + event.at(-1) });
				}
			}
		}
		this.fx = [];
		this.pendingFan = null;
		this.hitFx = 0;
		this.heatJumps = 0;
		this.dieFx = 0;
		this.critFx = 0;
		this.sendSnapshot(msg);
		return msg;
	}

	// Everyone gets the same delta; keys go to all every KEY_EVERY snapshots and to clients that asked;
	// clients of an older protocol get the plain snapshot.
	sendSnapshot(msg) {
		this.snapCodec ??= new SnapshotEncoder(SNAP_STRIDE);
		this.needKey ??= new Set();
		const compact = Object.values(msg.bossItems ?? {}).some(kit => kit.ids.some(id => compactItems.has(id)))
			|| msg.bossFields?.some(f => compactItems.has(f.id));
		const items = compact || this.itemSnapshot ? (this.itemSnapshot ??= new BossItemSnapshot()).prepare(msg) : null;
		if (!compact) this.itemSnapshot = null;
		const world = items ? {...msg} : msg;
		if (items) { delete world.bossItems; delete world.bossFields; }
		const steps = this.forgeLevels && world.fx.some(ev => ev[0] === 'footgem')
			? world.fx.filter(ev => ev[0] === 'footgem') : null;
		const out = this.snapCodec.encode(steps ? { ...world, fx: world.fx.filter(ev => ev[0] !== 'footgem'),
			gp: packGroundSteps(steps, world.tm) } : world);
		let delta = null, key = null, plain = null;
		// #135: the Horde director never receives the heroes' team marks. `mk` is a raw field, not a codec
		// channel, so dropping it for one recipient leaves the shared delta state intact.
		const hideFrom = this.isHorde && msg.mk ? this.directorPid : null;
		const blind = hideFrom === null ? null : { msg: withoutMarks(world), delta: null, key: null };
		for (const pid of this.members.keys()) {
			if (this.daily && isLegacy(pid)) continue;
			if (this.lateDrafts.has(pid)) continue;
			const v = pid === hideFrom ? blind : null;
			let json;
			const keyFrame = out.isKey || this.needKey.has(pid);
			if (needsLegacyRows(pid)) {
				const shortTraps = clientProto.get(pid) < 42;
				const format = shortTraps ? 'plain5' : 'plain6';
				const cache = v ?? (plain ??= {});
				json = cache[format] ??= JSON.stringify(legacySnapshot(v?.msg ?? world, shortTraps));
			}
			else if (keyFrame) {
				const make = () => {
					const full = { ...out.key(), relicField: this.resumeRelicField(msg.fx), consumedAttacks: [...(this.consumedAttacks?.values() ?? [])] };
					if (this.mapFinds) full.findField = this.mapFinds.field();
					// Возврат в бой восстанавливает и возраст уже горящих углей.
					const sandShots = sandRows(this);
					if (sandShots.length) full.sandShots = sandShots;
					const active = this.puddles.filter(z => z.tag === 'embers' && !z.outOfView);
					const brews = this.puddles.filter(z => z.brew && !z.outOfView);
					if (brews.length) full.brews = brews.map(z => z.brew);
					if (active.length) full.emberTimes = [...(msg.emberTimes ?? []), ...active.flatMap(z => [z.id, z.emberBorn, z.emberUntil])];
					return full;
				};
				json = v ? (v.key ??= JSON.stringify(withoutMarks(make()))) : (key ??= JSON.stringify(make()));
			} else json = v ? (v.delta ??= JSON.stringify(withoutMarks(out.delta))) : (delta ??= JSON.stringify(out.delta));
			let message = v?.msg ?? world;
			if (items) {
				const extra = items(pid, keyFrame, plainItemClients.has(pid) || needsLegacyRows(pid));
				const tail = JSON.stringify(extra);
				if (tail.length > 2) json = json.slice(0,-1) + ',' + tail.slice(1);
				message = {...message, ...extra};
			}
			this.needKey.delete(pid);
			this.send(pid, message, json);
		}
	}
}

const Sandbox = sandboxOf(Room);

function withoutMarks(o) {
	const { mk, ...rest } = o;
	return rest;
}

// Lobby/rooms router. Knows nothing about transports: everything goes through send(pid, msg, json?).
export class Hub {
	constructor(send, { smithy = false, forgeItems = false, forgeLevels = false } = {}) {
		this.forgeItems = smithy && forgeItems;
		this.forgeLevels = this.forgeItems && forgeLevels;
		this.smithy = smithy;
		this.send = send;
		this.players = new Map(); // pid -> {pid, name, room}
		this.rooms = new Map();
		this.isConnected = () => true;
		this.onReturn = null; // #724: (pid, seat) — the tab `pid` of a player whose place `seat` in a run waits for him
		this.onRunEnd = null; // v22: (info) => Map pid -> totals, given to every room
	}

	addPlayer(pid, name, uid = null) {
		this.players.set(pid, { pid, name, uid, room: null });
	}

	// The last member left: an open «Круг у костра» ends now with the choices made and the defaults (#432) — a room that
	// is gone is neither ticked nor seen by finishCircles(), and the spent bundles must reach their owners.
	dropRoom(room) {
		room.circle?.cancelCheck();
		if (room.circle?.open) room.circle.finish();
		this.rooms.delete(room.code);
	}

	// #432: the server stops (deploy): every open «Круг у костра» ends with the choices made so far and the defaults, so
	// the spent bundles reach their owners' records before the last write. Returns how many circles were closed.
	finishCircles() {
		let n = 0;
		for (const room of this.rooms.values()) {
			room.circle?.cancelCheck();
			if (room.circle?.open) { room.circle.finish(); n++; }
		}
		return n;
	}

	// Deploy check (/api/busy): rooms in a run and players in them, no names or codes.
	busy() {
		let playing = 0, players = 0, scheduled = 0;
		for (const r of this.rooms.values()) {
			if (r.startsAt !== null) scheduled++;
			if (r.state !== 'play') continue;
			playing++;
			players += r.heroes.size;
		}
		return { playing, players, online: this.players.size, scheduled };
	}

	// Called on every (re)connection.
	welcome(pid, protocolChanged = false) {
		const p = this.players.get(pid);
		if (!p) return;
		const log = p.room?.runLog;
		const at = log?.clock() ?? performance.now();
		log?.reconnect(pid, at);
		const previous = clientProto.get(pid);
		const v = p.room?.canResumeEvents(pid, previous) ? previous : PROTO;
		this.send(pid, { t: 'welcome', at, v, pid, name: p.name, room: p.room?.code ?? null, ...(this.smithy ? { smithy: true } : {}), ...(this.forgeItems ? { forgeItems: true } : {}), ...(this.forgeLevels ? { forgeLevels: true } : {}) });
		if (p.room) p.room.resync(pid, protocolChanged);
	}

	removePlayer(pid) {
		this.leaveRoom(pid);
		this.players.delete(pid);
	}

	// v19: is the player in a running game (the server keeps a dropped one longer then)?
	inRun(pid) {
		return this.players.get(pid)?.room?.state === 'play';
	}

	setOffline(pid, off) {
		this.players.get(pid)?.room?.setOffline(pid, off);
	}

	leaveRoom(pid) {
		const p = this.players.get(pid);
		const room = p?.room;
		if (!room) return;
		p.room = null;
		room.removePlayer(pid);
		if (room.size === 0 && room.startsAt === null) this.dropRoom(room);
		this.pushRooms();
	}

	roomList() {
		const out = [];
		for (const r of this.rooms.values()) {
			if (r.state !== 'lobby' || r.size === 0) continue;
			out.push({ code: r.code, host: r.members.get(r.host)?.name ?? '', players: r.size, state: r.state, mode: r.mode, map: r.lobbyMap(),
				ruleset: r.ruleset, heroCount: r.heroCount, directorPresent: r.directorPid !== null, open: r.open });
		}
		return out;
	}

	// Pushes the room list to everyone who is in the menu.
	pushRooms() {
		const msg = { t: 'rooms', rooms: this.roomList() };
		const json = JSON.stringify(msg);
		for (const p of this.players.values()) if (!p.room) this.send(p.pid, msg, json);
	}

	newCode() {
		for (;;) {
			let c = '';
			for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
			if (!this.rooms.has(c)) return c;
		}
	}

	handle(pid, msg) {
		const p = this.players.get(pid);
		if (!p || !msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.t !== 'string') return;
		p.room?.netHeard(pid, msg);
		const err = (text) => this.send(pid, { t: 'err', msg: text });
		switch (msg.t) {
			case 'ping': {
				const c = msg.c;
				if (num(c) !== null || (typeof c === 'string' && c.length <= 32)) {
					const pong = { t: 'pong', c };
					if (msg.rttAt !== undefined) pong.at = p.room?.runLog?.clock() ?? performance.now();
					this.send(pid, pong);
				}
				return;
			}
			case 'name': {
				const name = sanitizeName(msg.name);
				if (!name) return err('Пустое имя');
				p.name = name;
				p.room?.rename(pid, name);
				return;
			}
			case 'list':
				this.send(pid, { t: 'rooms', rooms: this.roomList() });
				return;
			case 'create': {
				if (msg.ruleset === HORDE_RULESET && !isCompatible(pid)) return err('Игра обновилась — обновите страницу (F5), чтобы играть за орду');
				this.leaveRoom(pid);
				const room = new Room(this.newCode(), this.send, { smithy: this.smithy, forgeItems: this.forgeItems, forgeLevels: this.forgeLevels });
				room.onRunEnd = this.onRunEnd;
				room.onChat = this.onChat;
				room.circle.bank = this.bundles ?? null;
				room.onLateClosed = (pid) => this.leaveRoom(pid);
				if (msg.ruleset === LIVING) room.setRuleset(LIVING);
				else room.setMode(msg.mode);
				room.setMap(msg.map);
				this.rooms.set(room.code, room);
				room.addPlayer(pid, p.name, msg.hero, sanitizeUnlocked(msg.heroes), p.uid, msg.cos, msg.hat, msg.hatBase, msg.wear);
				if (msg.ruleset === HORDE_RULESET) { room.setRuleset(HORDE_RULESET); room.sendLobby(); }
				p.room = room;
				this.pushRooms();
				return;
			}
			case 'join': {
				const code = typeof msg.code === 'string' ? msg.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '';
				const room = this.rooms.get(code);
				if (!room) return err('Комната не найдена');
				if (room.isHorde && !isCompatible(pid)) return err('Игра обновилась — обновите страницу (F5), чтобы играть за орду');
				// #724: his tab was closed during the run and this one is new: he goes back to the kept place, as on a reconnect.
				const seat = p.room === room ? null : room.seatInRun(p.uid);
				if (seat !== null && this.onReturn && !this.isConnected(seat)) {
					this.leaveRoom(pid);
					this.onReturn(pid, seat);
					return;
				}
				if (p.room === room) {
					room.resync(pid);
					return;
				}
				const twin = room.twin(pid, p.uid); // #719: he needs no new place
				if (!twin && !room.admits(p.uid)) return err(ROOM_CLOSED);
				if (room.state !== 'lobby') {
					const late = room.lateJoinError(pid, p.uid);
					if (late) return err(late);
					this.leaveRoom(pid);
					const e = room.beginLateJoin(pid, p.name, msg.hero, sanitizeUnlocked(msg.heroes), p.uid, msg.cos, msg.hat, msg.hatBase, msg.wear);
					if (e) return err(e);
					p.room = room;
					this.pushRooms();
					return;
				}
				if (!twin && room.size >= room.maxMembers) return err('Комната заполнена');
				if (room.isHorde && p.uid !== null && p.uid !== undefined && [...room.members.values()].some((m) => m.uid !== null && m.uid !== undefined && String(m.uid) === String(p.uid))) return err('В Орде один пользователь может занимать только одно место');
				this.leaveRoom(pid);
				const e = room.addPlayer(pid, p.name, msg.hero, sanitizeUnlocked(msg.heroes), p.uid, msg.cos, msg.hat, msg.hatBase, msg.wear);
				if (e) return err(e);
				if (twin) {
					const old = this.players.get(twin.pid);
					if (old) old.room = null;
					this.send(twin.pid, { t: 'moved', msg: 'Комната открыта в другой вкладке' });
				}
				p.room = room;
				this.pushRooms();
				return;
			}
			case 'leave':
				this.leaveRoom(pid);
				return;
			default: {
				const room = p.room;
				if (!room) return;
				room.handle(pid, msg);
				if (['start', 'again', 'mode', 'map', 'ruleset', 'role', 'daily', 'room-open'].includes(msg.t)) this.pushRooms();
			}
		}
	}

	hostLobby(pid, code) {
		const room = this.players.get(pid)?.room;
		return room?.host === pid && room.code === code && room.state === 'lobby' ? room : null;
	}

	scheduleStart(room, pid, startsAt, batch = null) {
		if (this.hostLobby(pid, room.code) !== room || room.startsAt !== null) return false;
		if (!room.prepareDaily()) return false;
		room.startsAt = startsAt;
		room.inviteBatch = batch;
		room.inviteRevision++;
		if (batch) batch.revision = room.inviteRevision;
		room.sendLobby();
		return true;
	}

	tick(dt, now = Date.now()) {
		let started = false;
		for (const room of this.rooms.values()) {
			if (room.startsAt === null || room.startsAt > now) {
				room.tick(dt);
				continue;
			}
			const startsAt = room.startsAt;
			for (const pid of room.members.keys()) if (!this.isConnected(pid)) this.leaveRoom(pid);
			if (room.size === 0) this.dropRoom(room);
			else if (room.startsAt === startsAt) { // a leaver can change the rules and cancel the countdown
				room.start();
				started = true;
			}
		}
		if (started) this.pushRooms();
	}
}
