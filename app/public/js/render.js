import { drawRicochet, drawCatch } from './ranger-path.js';
import { brewTiming } from '/shared/weapon-paths.js';
import { brewGround, brewSplashes, brewTouches, drawBottleBreak } from './alchemist-paths.js';
import { kitAt } from './boss-items.js';
import { findContactPose, findFlags, findGround, findHeroes, mapRadar } from './map-finds.js';
// Canvas 2D renderer: everything is procedural.
import {
	ENEMIES, ENEMY_TYPES, HEROES, WEAPONS, HOSTILE_R, orbitAngle, MAX_ENEMIES, ST, ELITE_R_MUL, ELITE_AFFIXES, ITEM_TYPES,
	BREAK_TILE, breakableAt, PROJECTILE_KINDS, DUOS, EVOS, REACTIONS, beaconAngle, SHIELD_DIRS, SHIELD_SHIFT, weaponLevel, FINALE, finaleFight,
	REVIVE_RADIUS, RELIC_IDS, RELICS, RELIC_LANTERN,
} from '/shared/content.js';
import { ICON_ATLAS_FILE, iconCell } from '/shared/icon-atlas.js';
import { MARK_INDEX, MARK_STRIP_FILE } from '/shared/marks.js';
import { verbFrac } from '/shared/verb-gauge.js';
import { smithyOrbitRadius } from '/shared/smithy-weapons.js';
import { GUARD } from '/shared/arsenal.js';

const gearAboveCrowd = new Set(['cursed-crown','strange-hide','duo-chain','coffin-nail','pin-doll','catcher-glove']);

// #151 wave 2: a dropped item is drawn with its atlas icon (the same picture as in the HUD).
const iconAtlas = typeof Image === 'function' ? Object.assign(new Image(), { src: ICON_ATLAS_FILE }) : null;
// Уменьшенный первый кадр насыпи виден и при недоступном сетевом атласе.
const saltPreview = typeof Image === 'function' ? Object.assign(new Image(), {
	src: 'data:image/webp;base64,UklGRvYHAABXRUJQVlA4TOoHAAAvf8AfEBehJpKt5v8PSEAIDpFFjQg6+kybgw22kSQ12qOKLLAJmtCw8LTmtVTbSFJz/0Bj9B8heiD03rKtrT1JfJVUKVMrPpPtwRocSu2oGITW/QTgQ/gJfADc70Bv7D7PXY99Tesp6TzXg8TN/+XYxSxl9LvTfb4v83n2gBjpvriiPoRph8QPycfzBJcIgAoIQ0sRI0ExJpJ9X6GOvZhm2LUKB/l+q/SuAQDvtm3LbhvbWlBjygtO+hhzASSAuVa3svb+TwmaCTAjdvojov8TwP8e9b+9f8v2K2nA/vez5tgwr6bH9m/iC86bAMY3Mu1vfePf8rdrN7e+DFf5ip8gpmePuhjsq6ReVQZYt2ddyeDViFmt/mHGeWP1+XzWqwd125akATY2EJ5MAJFh40vXdtU42WM7n7ddb77YL7Z9NBNODJy86XbfVjhuxvu2vXJ+2beX88atnemYR+DNQUnFuHZJ23jR8Kt4xa8Pe1MvXL3bOHMWmTYMtYO6zmedN66SMYDhdOFVmzGkLh3UewLYU7h1l/b9ZR8e23Ccng1gwP8YhoDh3nR7dpUnkV1dOu/7vo2L+VwneNt2aZekcSQf7Zh0HSTt2/DVHrYdOP2meAPYsI5tu9k3e/ix3ANJOu/Dg+vgLh1jgHdJKpsHw137/rJtBgO+h1snXbt0hnVNP05QOkj7hm0TwR3bY2z72dQJm3gQW7dng80DXsdV3e7pAN/dL2OfXiTttoP796vjculNRAYPaK/PknZjwHf36nXQD9oHYN9b2ZK077Z5VBu7JGmcbPuObP4eq6Wm7RvmsT2Gbo/cdwJdZ+3GPHRyurDdmKvvxVTHlIYHmMf3cezaxzruJ8al1LUXEMzR0rYS9wJcdNA+jM0czZC8YvsOAnr1RSOZqF0vOmGbu+hN0tn4yzyC1V2bOld/HmiRNDAzNZa0aByPxOeYi5937bvrSEwkf1yapEUm+GR7HdKLGWaq7tp36Wx89OfA9VnaCObr464Nvl1MfIJturZReD5wkY4E5sN9Q2nDnZiPvUl28snpq842Uw58Np/4ZBu4HjSYFFkXXbs/DJxU7weZmJRtaXycDZbO+8BM2xI4PizMkOSJJaVr8pmlRfKXeYHVMyv8ISatRbsxkzZHlzZ85GPwaullX+cVYUtS1hV/DJb2zcaTAnLsahrpdxmwzbNkm3nHsYYO4sPtg87d68RwdZ03qGJ9SzAMmXmStuPJxLxATep1NW9+7TJySFfMzINnScvSWf2W2+6q7NLlytTd102SBubtxs6VvkiF7XlRyc3FPL0NsKtrOWgFm5gW+LRpWUS8x2vWRZI6ZSZufnG6uZLv4Hisv4cW9ejG8wIf+7JIA7/FRzCVXYuGzdSfQNJ5P/FmG5/soxZpZXJkdmkfx7dBlkmpqRU5tSBrSCr8vqx2OCxtTI6nf3GSNMh3rJ2utkgCzw1S6sO8e+WqtpxVBDMPjknXIN7lI3VYpO2H5wZrrpLxu9LV20EarEzf7s53PZG1tEX9mHhyNqnqvNdkP0jqJNNPSqfv70pquVGy/jtYOul3BCEth6YVzy5u5PU9kENS08kxO8i+aPD+oEtaysfwzEyWtajK7/oSHtuujpm6qd5bk5rxO3Bl7JKp5Oe8guxq7SARvMtrSkv3Wt88L8Kl5aBFJz7yuGtRL8zEzarb/ep3mSxJTT2ZetIPZ2nwAe5dZy265NHzCuramvSM+cAxtl2LxNHErEhq0cu2Ot5nrllSk67M3NmllyT42Na0SL0mFmHpea3vfGh40YvOp5wa1Q58YteQMPOOn3WQnPkBT5gsu6TunFdSUg8+9kjvUFralZ/2nJLqKuhJvM/GpE+SKiPn9ARqB4fLfKDNbXWpd8yUs6q11kk++huVaS2dYMpBV2uS8UeB7XSXyeOMnD+0LFJ+xqurVL2ICfVqrbVy4g+LX5GVavIxPJ90b4s0bD4xyOKGGQe9aR98sqHUmsjjjNQ08KeY7K6ltaWPnE0E1ZaO+eTcsKTWOuGpBJFLU89PA3ofOjQZIGZhML01FZ+f2HRpr8ynn0wxvgT81urQdF4r8Sfdpi9Sz4TKh4sAMF3S/mwqiTsIsqQis47EgwGVv7WqReObSe7TZB9aehWREY9kMiPdmlrrBD3tuwBstda6gUr8MLCuYKktcjls7rgfWmuHXrZ57MqvrS0a+In7DTJKS7s9JH6cCFO9LZIJwHeTVGVJS2ut9cz0owDVW7uMCvOAXa8uZR40fkZhNZn+Nw9omy6ptV4ZcX8/Caqo5TBIqvDdAW6tqbWmQRL3BuS1libJGUfzgLZLi9RaW0wQcU8Rf9Tvy9KaNpeTBx59dLW2JMk9Bxxaa21R8Wo8SnDb+6Ed0k7HvQSu1prUq5xF8Lj/ynAWpdZa62RmxKdFJPm1tabnAqjHej3ylZbc/vJHhG8inQFZrR3UnRlhJmhT7XZZ+Np+M/yZr8RrwW38+Vdy6z9ba4du/jFiAvl70yL1dqvV18q/4ldC3ECQBSSVX79KS2vdmQ7fTNDO6lXDfBvVu1r7am4zCUem06uz/9GaJPXScjgl8400cMzj763pjyKrnIALIGpRL4ydvZeZbESsmTjtnozRl9aWpfdDX6uyyr1X77yayWp7Mm93AO5NldXLWVXpBGesBJGVNjOOeA0yE4YhVzKBAoJ/r/4JGc4A47Qh4h/i3wKY/y8S',
}) : null;
// #157: the team mark in the world is its pixel icon (sprites/marks.png), not a caption; `ready` only after the load.
const markStrip = typeof Image === 'function' ? Object.assign(new Image(), { src: MARK_STRIP_FILE }) : null;
import { P, groundCallAt, displayHealth, wardCharges, lerpEnemy, E_STRIDE, TR_STRIDE, ZK_FIRE, ZK_CLOUD, ZK_LIGHT, ZK_FURROW, COAL_LIFE, GEM_EMERGE_TIME, GEM_FLASH_TIME } from './game.js';
import { drawRamSpear, drawRamTurf, ramPose } from './evo-spearmaiden.js';
import { airPose, drawEvolutionLanding, drawEyeFlares, drawFlightPlume, flightAt, flightMotion, stamp } from './evo-sprites.js';
import { statueSheet, glassSheet, flask as drawFlask, puddle as drawMixture } from './evo-alchemist.js';
import { Squad, dress, harmless, hornStateAt, toneOf, warm } from './squad-clarity.js';
import { bendBellGrass } from './evo-herald.js';
import { collectSkins, drawWeapons } from './evo-weapons.js';
import { signals, drawHeroSigns, drawFlagLink } from './arsenal-signs.js';
import { Threads } from './threads.js';
import { sprites, blit, walkFrame, attackFrame } from './sprites.js';
import { Overlay, DprController } from './display.js';
import { drawLordCasts, drawLordGround, lordGesture, GESTURE_BLEND } from './living-lord.js';
import { drawMotion } from './lord-motion.js';
import { drawLordHammer } from './lord-hammer.js';
import { turnedPointer, PointerGlide } from './edge-pointers.js';
import { LordCamera } from './lord-camera.js';
import { WANDERER, HUNT_BY_BODY } from '/shared/living-encounters.js';
import { ROUTES } from '/shared/living-routes.js';
import { drawRouteScene, drawHuntBody } from './event-route-art.js';
import { drawRoute } from './living-routes.js';
import { drawWanderer } from './living-encounters.js';
import { MapArt } from './map-art.js';
import { mapSpeedAt } from '/shared/maps.js';
import { HORDE_LIMITS, HORDE_PACKS } from '/shared/horde-content.js';
import { BUBBLE, bubbleLayout, wrapLines, placeBubbles, farness } from './chat-bubbles.js';

// The inventory row already describes the only active attack. Parts are lineage metadata.
const visualWeapons = (list) => Array.isArray(list) ? list : [];

const TILE = 96;
const VIEW_PAD = 60;
const CAMERA_GLIDE_SECONDS = 0.45; // #182: ease of the camera pulled home by a revive
const GEM_COLORS = ['#4fc3f7', '#81c784', '#f06292', '#ffd54f'];
const GEM_SIZE = [5, 6.5, 8.5, 9.5];
// #156: a cooled gem glows ember instead of its tier colour; at most this many crawling ones get a spark tail per frame,
// the sparks stand this far apart behind it.
const GEM_COOL_GLOW = '#ff8f3a', GEM_TAILS = 60, GEM_TAILS_LITE = 30, GEM_TAIL_STEP = 7;
// #123: the gem sheet holds two frames per tier (plain, glint); a gem's foot lies this far under its centre.
const GEM_FOOT = [6, 7.5, 9.5, 10.5];
// По часам показа снимков: сначала видно тело, затем кристалл раскрывается в своей точке.
function gemScaleAt(view, id) {
	const taken = view.b.gemTaken?.get(id);
	if (taken !== undefined && view.tm >= taken) return 0;
	const reveal = view.b.gemReveal?.get(id);
	if (reveal === undefined) return 1;
	const age = view.tm - reveal;
	return age < 0 ? 0 : .3 + .7 * Math.min(1, age / GEM_EMERGE_TIME);
}
// A rejoin sends the remaining lifetime. Resume the art without changing the warning clock.
const midnightStep = (signal, sheet) => Math.floor((signal.t + Math.max(0, FINALE.atk.midnight.warn - signal.life)) * sheet.fps);
const BOSS_T = ENEMY_TYPES.indexOf('boss');
// Finale Lord mark radius (just outside the cloak spikes) and how much numbers and particles over his body are dimmed.
const LORD_MARK_R = ENEMIES.boss.r * 1.45;
const LORD_FX_ALPHA = 0.35;
const BOSS_SET = new Set(ENEMY_TYPES.map((t, i) => (ENEMIES[t].boss ? i : -1)).filter((i) => i >= 0));
const SPITTER_T = ENEMY_TYPES.indexOf('spitter');
const BLOATER_T = ENEMY_TYPES.indexOf('bloater');
const SNIPER_T = ENEMY_TYPES.indexOf('sniper');
const SHIELD_T = ENEMY_TYPES.indexOf('shield');
const GOLD_T = ENEMY_TYPES.indexOf('goldshade');
const SHIELD_ARC = (ENEMIES.shield.arc * Math.PI) / 180;
const shieldAngle = (st) => (((st >> SHIELD_SHIFT) & (SHIELD_DIRS - 1)) / SHIELD_DIRS) * Math.PI * 2;
const SICKLE_K = PROJECTILE_KINDS.indexOf('sickle');
const ICEDISC_K = PROJECTILE_KINDS.indexOf('icedisc');
const SPEAR_K = PROJECTILE_KINDS.indexOf('spear');
const duoLevel = (id, lvl) => DUOS[id].levels[Math.max(0, Math.min(2, (lvl | 0) - 1))];
const BAR_TYPES = new Set(['ghoul', 'wisp', 'skel', 'brute', 'spitter', 'sniper', 'shield', 'goldshade'].map((t) => ENEMY_TYPES.indexOf(t)));
const GROUND = ['#13171b', '#141a1d', '#12161a', '#151a1b'];
const TYPE_COUNT = ENEMY_TYPES.length;
const CAP = MAX_ENEMIES + 64;
const MAX_FIRECRACKER_CORES = 10;
const MAX_FIRECRACKER_TAILS = 38;
const FIRECRACKER_CORE_TIME = .09;
const TAU = Math.PI * 2;
// Две отдельные крупинки с прозрачными полями в первом кадре насыпи (7×7).
const SALT_GRAINS = [[166, 20], [25, 205]];
// Sheets are drawn at 2x game units: 0.5 gives one art pixel per device pixel at DPR 2.
const ART = 0.5;
// Центр застёжки в клетке позы и номер кадра камня. В конце Отмашки цепь закрыта рукавом.
const OPEN_CLASP = [[123, 96, 0], [121, 96, 1], [120, 96, 2], [121, 96, 2]];
const SLAP_CLASP = [[121, 94, 1], [119, 94, 0]];
const BLADE_STRIPS = ['blade_steel', 'blade_thunder', 'blade_thunder_third'];
// #295: the caught hero's «A ⇄ D» line and chain icon stand under him (world px from his centre): the hp bar ends at
// +26 and the trap ring at +32.5, the line takes 54…70, the icon 76.8…99.2. Over him is only his name.
const WALTZ_HINT_DY = 62, WALTZ_CHAIN_DY = 88;
const PROJ_ART = { bolt: 0.8, knife: 0.8, sickle: 1, icedisc: 1, spear: 1.6, hostile: 0.75 };
const DECOR = ['prop_gravestone', 'prop_stump', 'prop_mushrooms'];
// #124: breakable props, whole or broken (the last frame lies where the prop stood).
const PROP_ART = { tomb: 'prop_tomb', barrel: 'prop_barrel', lamp: 'prop_lamp' };
// #125: an enemy body is the atlas sheet or, without it, the embedded pixel silhouette — never blank, never vector
// next to sprites. The vector draw* code below is only the last resort before the silhouettes decode.
// #701: the sheets of bodies led by a weapon move.
const LED_SHEETS = ['evo_knight_folk', 'evo_knight_low', 'evo_knight_air', 'evo_knight_hare', 'evo_ranger_bodies', 'evo_ranger_brute', 'evo_smith_down', 'evo_alchemist_glass_bat', 'evo_alchemist_glass_ghoul', 'evo_alchemist_glass_wisp', 'evo_alchemist_glass_skel', 'evo_alchemist_glass_brute', 'evo_alchemist_glass_spitter', 'evo_alchemist_glass_bloater'];
const OVERLAP = 45; // world px between two heroes whose bodies touch
const TEAM_NUMBER = 0.85; // #701: damage numbers of a squad, the own crits excepted
const enemyArt = (sp, id) => (sp.visual ? sp.visual(id) : sp.get(id));
// Outpost palisade: stake angles on the 165×125 ellipse, with the entrance (0.5…2.3 rad) left open.
const STAKES = Array.from({ length: 15 }, (_, i) => i / 15 * TAU).filter((a) => a <= .5 || a >= 2.3)
	.map((a, i) => ({ x: Math.round(Math.cos(a) * 165), y: Math.round(Math.sin(a) * 125) + 12, v: i }));
const DECOR_CELL = 200;
// #120: trap sheet by snapshot kind (0 snare, 1 mine, 2 mine recharging, 3 spike, 4 wolf pit, 5 sprung snare), the radius
// used if a row has none, and the kinds that are snares (Растяжка threads them, sprung or not).
const TRAP_SHEET = ['trap_jaw', 'trap_mine', 'trap_mine', 'trap_spike', 'trap_pit', 'trap_jaw'];
const TRAP_R = [30, 26, 26, 14, 30, 30];
const SNARE = [true, false, false, false, false, true];
// Frame: an open snare 0, a sprung one 2 (frame 1 is the closing jaws of drawTrapSnaps); an armed mine blinks 0/1, a
// recharging one is frame 2; spikes and the pit idle through their frames. Neighbours are out of phase by id.
function trapFrame(kind, s, now, id) {
	if (kind === 0) return 0;
	if (kind === 5 || kind === 2) return Math.min(2, s.frames - 1);
	const n = kind === 1 ? Math.min(2, s.frames) : s.frames;
	return n > 1 && s.fps ? Math.floor(now * s.fps + id * 0.618 * n) % n : 0;
}
const ITEM_ARROWS = 3;
const ALLY_ARROWS = 4; // standing-ally arrows after merging close directions
const MARK_ARROWS = 3; // #22 team marks off-screen, nearest first
const MARK_R = 36;
const MARK_ICON = 24; // #157: the 32 px mark icon at 24 world units, like a dropped item
const ALLY_MERGE = 0.4; // rad: allies closer in direction share an arrow
// #268: what the tug arrows must keep clear of — the HUD and the floating buttons that swallow taps.
const TUG_OBSTACLES = '.hud-xp, .hud-left > *, .hud-center > *, .hud-right > *, #hud-allies, #hud-support,'
	+ ' .hud-challenge > *, #hud-boss, #hud-caravan, #hud-down, #banner, #horde-controls, #snd, #chat-toggle,'
	+ ' #chat-panel, #hud-marks, #hud-dash, #hud-item, .fx-minimap, #toasts > *, #hud-support-tip, #hud-syn-tip';
// #311: what the edge pointers (icon and caption) keep clear of on the left — the sound buttons, the rows of the left
// column, the support line, the chat button, the command row, the item and «Рывок»; a pointer slides along its edge (or onto the next
// one) to a free spot, its icon still turned to the target.
const ARROW_OBSTACLES = '#snd, .hud-left > *, #hud-support, #chat-toggle, #hud-marks, #hud-item, #hud-dash';
// Kept clear too while there is room; given up first on a crowded screen (they pass or only hold text).
const ARROW_SOFT = '#toasts > *';
// #695: the rest of the HUD, for the pointers that keep to the line of their target (edge-pointers.js).
const ARROW_PANELS = '.hud-center > *, #hud-allies, #hud-pause, #hud-caravan, .hud-challenge > *, #hud-spectate, #smithy-dock, #evolution-panel, #chat-panel, #snd-panel';
const ARROW_SIZE = 15, ARROW_SIZE_DOWN = 20; // обычные указатели у края экрана
const ARROW_PULSE = 0.15;
// От центра SVG до дальнего угла стрелки, включая круглую обводку толщиной 2 px.
const ARROW_RADIUS = Math.hypot(11, 10) + 1;
const FALLEN_EDGE = 16; // px: a body nearer to the window edge than this is cut off by it
const ARROW_STEP = 2; // px between the spots tried along the edges (the gaps in a full HUD are narrow)
const ARROW_SKEW = 1.35; // rad: a moved pointer stays within this of the target's bearing from the screen centre
const TUG_SIZES = [44, 34, 26]; // px: the glyph shrinks only when the HUD leaves no room for a bigger one
const MM_RANGE = 1600; // world units from the hero to the minimap rim
// Видимый глаз во втором кадре обычного листа, пока лист полёта недоступен.
const PROFILE_EYE = { knight: [63, 29], witch: [57, 36], ranger: [63, 29], herald: [53, 23],
	smith: [62, 16], stormcaller: [66, 25], alchemist: [58, 33], spearmaiden: [65, 33] };
const HERO_FOOT = 14 * 0.95;
const ENTRANCE_HERO_ZOOM = 0.78;
const EMPTY_FLINCHES = [];
const SIGN_SCALE = 0.7; // the board over a fallen hero is bigger than life: it is read from across the fight
const NAME_FALLEN = 68; // the name of a fallen hero stands over the board of his sign
const REVIVE_RING = 28, RING_WIDTH = 3, PROGRESS_WIDTH = 4;
const SIGN_DROP = 0.4, SIGN_DROP_H = 12;
const HORDE_FX_COLORS = {
	venom: '#c1ed76', frost: '#9beaff', storm: '#ffe18c', ember: '#ffad85', reaper: '#edc5ff',
	arbalest: '#ffeec7', barrier: '#cbb8ff', conductor: '#ffd38a', heal: '#8af2bf',
};

function hash2(x, y) {
	let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return (h ^ (h >>> 16)) >>> 0;
}

function shade(hex, k) {
	const n = parseInt(hex.slice(1), 16);
	const f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
	return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const byFeet = (a, b) => a.feet - b.feet;

// #338: living allies within REVIVE_RADIUS of a downed hero, by snapshot positions (the same rule the server applies).
function reviveHelpers(rows, fallen) {
	const r2 = REVIVE_RADIUS * REVIVE_RADIUS;
	let n = 0;
	for (const o of rows) {
		if (o[P.st] !== 0) continue;
		const dx = o[P.x] - fallen[P.x], dy = o[P.y] - fallen[P.y];
		if (dx * dx + dy * dy < r2) n++;
	}
	return n;
}

// #440: use world coordinates throughout so camera motion cannot change the overlap.
const sameCenter = (x, y, p) => Math.abs(x - p.x) < 1 && Math.abs(y - p.y) < 1;

function textBounds(ctx, text, x, y, scale = 1) {
	const m = ctx.measureText(text), pad = ctx.lineWidth / 2;
	return {
		left: x - (m.actualBoundingBoxLeft + pad) * scale, right: x + (m.actualBoundingBoxRight + pad) * scale,
		top: y - (m.actualBoundingBoxAscent + pad) * scale, bottom: y + (m.actualBoundingBoxDescent + pad) * scale,
	};
}

function fallenBody(sprite, flip, x, y) {
	if (!sprite?.fallenBox) return { left: x - 18, right: x + 18, top: y - 6, bottom: y + 14 };
	const [u, v, w, h] = sprite.fallenBox, scale = ART * 14 / (sprite.body || 14);
	const left = x + (flip ? sprite.ax - u - w : u - sprite.ax) * scale;
	const top = y + HERO_FOOT + (v - sprite.ay) * scale;
	return { left, right: left + w * scale, top, bottom: top + h * scale };
}

function overlaps(a, b) {
	return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function coversFallen(ctx, targets, value, x, y, scale = 1) {
	if (!targets?.length) return false;
	let worldBox;
	for (const f of targets) {
		let box;
		if (f.scale > 1) {
			// Во вступлении свой герой увеличен относительно ног. Вернём число в координаты кольца.
			const foot = f.y + HERO_FOOT;
			box = textBounds(ctx, value, f.x + (x - f.x) / f.scale, foot + (y - foot) / f.scale, scale / f.scale);
		} else {
			if (Math.abs(y - f.y) > 42 + 20 * scale) continue;
			box = worldBox ??= textBounds(ctx, value, x, y, scale);
		}
		if (overlaps(box, f.body) || overlaps(box, f.name)) return true;
		// The ring is hollow. Only its completed arc has the wider green stroke.
		const dx = Math.max(box.left, Math.min(box.right, f.x)) - f.x;
		const dy = Math.max(box.top, Math.min(box.bottom, f.y)) - f.y;
		const farX = f.x - box.left > box.right - f.x ? box.left - f.x : box.right - f.x;
		const farY = f.y - box.top > box.bottom - f.y ? box.top - f.y : box.bottom - f.y;
		const near = dx * dx + dy * dy, far = farX * farX + farY * farY;
		if (near < (REVIVE_RING + RING_WIDTH / 2) ** 2 && far > (REVIVE_RING - RING_WIDTH / 2) ** 2) return true;
		if (f.rev && near < (REVIVE_RING + PROGRESS_WIDTH / 2) ** 2 && far > (REVIVE_RING - PROGRESS_WIDTH / 2) ** 2) {
			const angle = near > REVIVE_RING ** 2 ? Math.atan2(dx, -dy) : Math.atan2(farX, -farY);
			if ((angle + TAU) % TAU <= TAU * f.rev / 100) return true;
		}
	}
	return false;
}

export class Renderer {
	constructor(canvas) {
		this.canvas = canvas;
		this.ctx = canvas.getContext('2d', { alpha: false });
		this.w = 0;
		this.h = 0;
		this.dpr = 1;
		this.zoom = 1;
		this.camX = 0;
		this.camY = 0;
		this.camAnchor = { x: 0, y: 0 };
		this.idle = 0;
		this.tmp = { x: 0, y: 0 };
		// #156: a touch device draws half the spark tails.
		this.phone = !!globalThis.matchMedia?.('(pointer: coarse)')?.matches;
		// Per-type batched enemy buffers (no per-frame allocation).
		this.ex = [];
		this.ey = [];
		this.eh = [];
		this.eid = [];
		this.edx = [];
		this.est = [];
		this.ecount = new Int32Array(TYPE_COUNT);
		this.elites = [];
		this.skins = new Map(); // #687: enemy id -> look given by a weapon move
		this.heroSkins = new Map();
		this.squad = new Squad(); // #701: whose move it is and who is dangerous
		this.threads = new Threads(); // #710: cords and flag strings that hang all their life
		this.one = { x: new Float32Array(1), y: new Float32Array(1), h: new Float32Array(1), id: new Int32Array(1), dx: new Float32Array(1), st: new Int32Array(1) };
		for (let i = 0; i < TYPE_COUNT; i++) {
			this.ex.push(new Float32Array(CAP));
			this.ey.push(new Float32Array(CAP));
			this.eh.push(new Float32Array(CAP));
			this.eid.push(new Int32Array(CAP));
			this.edx.push(new Float32Array(CAP));
			this.est.push(new Int32Array(CAP));
		}
		this.shades = {};
		for (const id of ENEMY_TYPES) {
			const c = ENEMIES[id].color;
			this.shades[id] = { base: c, dark: shade(c, 0.55), light: shade(c, 1.25) };
		}
		this.sprites = sprites;
		this.heroMotion = new Map();
		this.arrowBuf = [];
		this.itemArrows = [];
		this.allyArrows = [];
		this.arrowBox = { at: -1, w: 0, h: 0, l: 0, r: 0, t: 0, b: 0, mmX: Infinity, mmY: Infinity };
		this.tugBox = { at: -1, w: 0, h: 0, lx: 0, ly: 0, rx: 0, ry: 0, size: 44 };
		this.mmShown = null;
		this.mmAt = 0;
		this.mmSize = 0;
		this.overlay = new Overlay();
		this.mapArt = new MapArt();
		this.dprCtl = new DprController(() => this.resize());
		this.resize();
		addEventListener('resize', () => this.resize());
	}

	resize() {
		this.dpr = this.dprCtl.value;
		this.w = window.innerWidth;
		this.h = window.innerHeight;
		this.canvas.width = Math.round(this.w * this.dpr);
		this.canvas.height = Math.round(this.h * this.dpr);
		this.baseZoom = Math.min(1.1, Math.max(0.6, Math.min(this.w, this.h) / 720));
		if (!this.lordFrame) this.zoom = this.baseZoom;
	}

	// The snapshot countdown points to the entrance in the prelude and to
	// dawn afterwards. Both deadlines are whole seconds in either mode.
	updateLordFrame(game) {
		const snap = game?.latest?.();
		let frame = null;
		if (snap?.fin && game.teleTm != null && game.isAlive() && game.spectate === null
			&& !game.isDirector() && this.w >= 1280 && this.h >= 720) {
			const f = game.finale();
			const deadline = Math.round(snap.tm + snap.fin[1]);
			const start = f.phase === 1 ? deadline : deadline - finaleFight(deadline);
			this.lordCamera ??= new LordCamera(FINALE, ENEMIES.boss.r);
			frame = this.lordCamera.frame(f, game.teleTm - start, game.warns, game.local,
				this.w, this.h, this.baseZoom, () => {
					const center = document.querySelector('.hud-center').getBoundingClientRect();
					// Reserve the bar and banner before the boss arrives, even on an empty HUD.
					return Math.max(210, center.bottom + 104);
				});
			if (frame && !this.lordCamera.announced && game.warns.some(v => v.r === FINALE.lordSpawnR)) {
				document.getElementById('hud-lord-live').textContent = 'Явился Владыка ночи!';
				this.lordCamera.announced = true;
			}
		} else {
			this.lordCamera = null;
		}
		if (!!frame !== !!this.lordFrame) {
			document.body.classList.toggle('lord-entrance', !!frame);
			if (!frame) document.getElementById('hud-lord-live').textContent = '';
		}
		this.lordFrame = frame;
	}

	// bubbles: ChatBubbles (#144) or null; tests and old callers pass nothing.
	draw(game, dt, bubbles = null, updateHud) {
		const ctx = this.ctx;
		const { w, h, dpr } = this;
		let z = this.zoom = this.baseZoom * (game.isDirector() ? game.directorCamera.zoom : 1);
		const now = performance.now() / 1000;
		this.dt = dt;
		this.trapHint = null;
		if (this.sprites?.ready && !this.warmed) {
			this.warmed = true;
			warm([...ENEMY_TYPES.filter((_, i) => !BOSS_SET.has(i)), 'shield_up', 'shield_down'].map(id => enemyArt(this.sprites, id)), LED_SHEETS.map(id => this.sprites.get(id)));
			dress(this.sprites.get('hostile'), 'danger');
		}
		const view = game.view;
		const inGame = game.running && view.b;
		if (this.guard && (!game.guard || !inGame)) this.guardButtons?.forEach(b => b.classList.remove('over-guard'));
		this.guard = inGame ? game.guard : null;
		this.signs = inGame ? signals(game, now) : null; // #676: the own hero only
		this.game = game;
		// Simplified effects (Issue #11): no shake, flashes, glow blur, trails or lightning halos, fewer particles.
		// Warnings, enemy shots and everything else needed to dodge stay as they are.
		const lite = this.lite = game.visual?.effects === 'lite';

		if (inGame) {
			const anchor = game.isDirector() ? game.directorCamera : game.cameraAnchor(this.camAnchor);
			// #182: a revive pulls the camera home with a short ease instead of a cut.
			if (game.cameraGlide !== this.glideSeq) {
				if (this.glideSeq !== undefined) this.glide = { x: this.camX, y: this.camY, t: 0 };
				this.glideSeq = game.cameraGlide;
			}
			if (this.glide) {
				this.glide.t = Math.min(1, this.glide.t + dt / CAMERA_GLIDE_SECONDS);
				const k = 1 - (1 - this.glide.t) ** 3;
				this.camX = this.glide.x + (anchor.x - this.glide.x) * k;
				this.camY = this.glide.y + (anchor.y - this.glide.y) * k;
				if (this.glide.t >= 1) this.glide = null;
			} else {
				this.camX = anchor.x;
				this.camY = anchor.y;
			}
		} else {
			this.glide = null;
			this.idle += dt;
			this.camX = this.idle * 18;
			this.camY = Math.sin(this.idle * 0.1) * 120;
		}
		this.updateLordFrame(inGame ? game : null);
		if (this.lordFrame) {
			this.camX = this.lordFrame.x;
			this.camY = this.lordFrame.y;
			z = this.zoom = this.lordFrame.zoom;
		}
		let sx = 0, sy = 0;
		if (game.shake > 0 && !lite && !this.lordFrame) {
			sx = (Math.random() - 0.5) * game.shake;
			sy = (Math.random() - 0.5) * game.shake;
		}
		const halfW = w / 2 / z, halfH = h / 2 / z;
		const vx0 = this.camX - halfW - VIEW_PAD, vx1 = this.camX + halfW + VIEW_PAD;
		const vy0 = this.camY - halfH - VIEW_PAD, vy1 = this.camY + halfH + VIEW_PAD;
		this.vx0 = vx0; this.vx1 = vx1; this.vy0 = vy0; this.vy1 = vy1;

		this.ox = (w / 2 + sx - this.camX * z) * dpr;
		this.oy = (h / 2 + sy - this.camY * z) * dpr;
		this.k = dpr * z;
		ctx.setTransform(this.k, 0, 0, this.k, this.ox, this.oy);
		ctx.imageSmoothingEnabled = false;
		this.drawGround(ctx, vx0, vy0, vx1, vy1);
		if (inGame && view.b.flights?.length) this.drawEvolutionLights(ctx, game, now, true);
		if (inGame && game.arena) this.drawArena(ctx, game.arena);

		if (inGame) {
			const tm = view.tm;
			this.squad?.update(game);
			this.apart = !!this.squad && !this.lordFrame && !game.isDirector?.();
			this.trackSlowPuddles(game);
			this.drawProps(ctx, game, now);
			this.drawOutposts(ctx, game, now);
			this.drawCaravan(ctx, game);
			this.drawIceTrail(ctx, game);
			drawRamTurf(ctx, this, game);
			this.drawPuddles(ctx, view.b, now, game);
			if (view.b.brews || view.b.brewBursts) brewGround(ctx, this.sprites, view.b, tm);
			if (game.enemyFalls?.length || (!view.b.applied && view.b.fallBodies?.size)) this.drawEnemyFalls(ctx, game, now);
			this.drawItemZones(ctx, game, now);
			const bossKits = view.b?.bossItems ?? view.a?.bossItems;
			const call = groundCallAt(view);
			const drawCall = call && this.visible(call.x, call.y);
			const groundPickArt = game.gemFlashes?.length || drawCall;
			const itemWarnings = bossKits && Object.values(bossKits).some(kit => kit.ids?.some(id => gearAboveCrowd.has(id)));
			const swarm = bossKits && Object.values(bossKits).some(kit => kit.bats != null);
			if (view.a?.bossFields?.length || view.b?.bossFields?.length || bossKits) this.bossFields?.(ctx, this, game, false);
			this.drawSteams(ctx, game, now);
			this.drawBanners(ctx, game, now);
			this.lightningLift?.clear();
			collectSkins(this, game);
			if (game.forgeLevels) {
				this.drawPlacedWeapons(ctx, game, now);
				drawWeapons(ctx, this, game, now, 'ground');
				this.drawFirecrackers(ctx, game.rings, tm, false);
			}
			drawEvolutionLanding(ctx, this.sprites, view.b.flights, tm);
			this.drawEventGround(ctx, game, now);
			if (game.ruleset === 'living') {
				if (view.b.route) drawRoute(ctx, view.b.route, now);
			}
			if (!this.lordFrame) this.drawMarks(ctx, game, now);
			if (game.findField) {
				this.drawGems(ctx, view, now);
				findGround(ctx, this, game);
			}
			this.drawWarns(ctx, game, now);
			if (game.lordCasts?.length) drawLordGround(ctx, this.sprites, game);
			this.drawTraps(ctx, view.b, now, game);
			this.drawItems(ctx, view.b, now);
			if (!game.findField) this.drawGems(ctx, view, now);
			if (game.ruleset === 'living') game.drawLiving?.(ctx, game.view.tm);
			else this.drawAuras(ctx, game, now);
			this.entranceBoss = null;
			this.drawEnemies(ctx, view, now);
			if (game.lobs?.size) this.drawLobs(ctx, game, now, true);
			if (view.b.brews || view.b.brewBursts) brewSplashes(ctx, this.sprites, view.b, tm);
			if (view.b.knifeRows) drawRicochet(ctx, this.sprites, view.b.knifeRows, tm);
			if (view.b.brewTouches) brewTouches(ctx, this.sprites, view.b, tm, game);
			if (game.findField) findFlags(ctx, this, game);
			if (game.forgeLevels) this.drawFirecrackers(ctx, game.rings, tm, true);
			if (game.saltSparks?.length) this.drawSaltSparks(ctx, game);
			if (game.ruleset === 'living') game.drawLiving?.(ctx, game.view.tm, true);
			this.drawWires(ctx, view.b, now, game); // Растяжка (#148): threads over the crowd, so the cut is visible
			this.threads?.draw(ctx, this, game);
			this.drawPoles(ctx, game, now); // #231 «Громовые вешки»: rods and arcs over the crowd
			if (game.forgeLevels) drawWeapons(ctx, this, game, now, 'front');
			if (game.zaps?.some(z => z.born !== undefined)) this.drawChainStorm(ctx, game);
			if (view.b.flights?.length) this.drawEvolutionLights(ctx, game, now);
			this.drawSigns(ctx, game); // #676: over the crowd, under every warning and enemy shot
			if (game.ruleset === 'pve' && (view.b.route || view.a?.route || view.b.routeArt || view.b.sealLink || view.a?.sealLink || view.a?.routeArt?.won || view.b.huntGift || view.a?.huntGift)) {
				drawRouteScene(ctx, game, this.sprites);
			}
			if (bossKits) {
				this.bossFields?.(ctx, this, game, true);
				this.bossCompanions?.(ctx, this, game);
			}
			if (this.guard) this.drawGuards(ctx, this.guard);
			if (!this.lordFrame && !game.findField && !swarm && !itemWarnings && !groundPickArt) this.drawWarnEdges(ctx, game, now);
			if (game.lordCasts?.length) drawLordCasts(ctx, this.sprites, game);
			this.drawPlayers(ctx, game, now);
			if (!this.apart) this.drawWaltzHeroes(ctx, game, now);
			if (game.ruleset !== 'living') this.drawOrbits(ctx, game, tm);
			this.drawProjectiles(ctx, game, now);
			this.drawDuoFx(ctx, game, now); // #231: hooks and chains, ice shards, fire cuts
			this.drawOrbs(ctx, game, now);
			this.drawThunder(ctx, game, now);
			this.drawCones(ctx, game);
			this.drawColdWaves(ctx, game);
			this.drawCrescents(ctx, game);
			this.drawLobs(ctx, game, now, false);
			this.drawEventSky(ctx, game, now);
			this.drawEffects(ctx, game);
			this.drawHordeCombatFx(ctx, game);
			this.drawReactions(ctx, game);
			const pinned = view.a?.bossFields?.some(f=>f.id==='coffin-nail') || view.b?.bossFields?.some(f=>f.id==='coffin-nail');
			if (pinned && !this.lordFrame) this.bossFields?.(ctx, this, game, 'nail');
			// The own hero, alone or in a squad: over every friendly effect, companion and number, under whatever hurts.
			if (this.apart) {
				this.drawPlayers(ctx, game, now, true);
				this.drawWaltzHeroes(ctx, game, now); // the snare on his feet stays over him
			}
			if (view.b.knifeRows) drawCatch(ctx, this.sprites, view.b.knifeRows, tm, game);
			if (drawCall) {
				const hearth = this.sprites?.get('ground_call');
				if (hearth) blit(ctx, hearth, 0, call.x, call.y + 12, 1, false);
				else drawItem(ctx, 'magnet', call.x, call.y, now, 0, this.sprites?.get('item_magnet'));
			}
			if (game.gemFlashes?.length) this.drawGemFlashes(ctx, game);
			if (swarm) this.bossSwarm?.(ctx, this, game);
			if (game.findField) {
				findHeroes(ctx, this, game);
			}
			if (!this.lordFrame && (game.findField || swarm || itemWarnings || groundPickArt)) this.drawWarnEdges(ctx, game, now);
			this.drawHostile(ctx, game, now); // #701: over every friendly effect and damage number
			this.drawFinale(ctx, game, now, vx0, vy0, vx1, vy1);
			this.drawMidnight(ctx, game, now, vx0, vy0, vx1, vy1);
			if (this.lordFrame) {
				// Keep the mark visible at the wall. The warning still takes priority.
				this.drawMarks(ctx, game, now);
				// Draw the Lord above overlapping combat effects, still below the warning.
				const boss = this.entranceBoss;
				if (boss) {
					this.scaleAt(ctx, boss.x, boss.y, 0.47);
					this.drawBoss(ctx, boss.x, boss.y, now, boss.type, boss.st, boss.id, boss.dx);
					ctx.restore();
				}
				if (pinned) this.bossFields?.(ctx, this, game, 'nail');
				this.drawWarnEdges(ctx, game, now);
				// Keep the local silhouette above the wall and effects.
				this.drawPlayers(ctx, game, now, true);
			}
			this.lordOpen = game.finale?.()?.open ?? 0;
			this.lordOpenR = game.finale?.()?.openR ?? 0;
			this.drawFallenSigns(ctx, game, now);
			this.drawBossMarks(ctx, now);
			this.drawRescue(ctx, game);
			if (game.isDirector()) this.drawHordeOrders(ctx, game, now);
		}

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		if (inGame) this.drawWorldLabels(ctx, game);
		if (inGame) this.drawTugZones(ctx, game, now, w, h);
		if (inGame && game.evoFlash && !lite) {
			// Own evolution: a 120 ms full-screen flash in the weapon colour.
			ctx.globalAlpha = 0.35 * (1 - game.evoFlash.t / 0.12);
			ctx.fillStyle = game.evoFlash.color;
			ctx.fillRect(0, 0, w, h);
			ctx.globalAlpha = 1;
		}
		// Панели этого кадра уже должны занимать свои места при расчёте указателей.
		updateHud?.();
		this.bubbles = bubbles;
		if (inGame && bubbles) this.drawChatBubbles(ctx, game, bubbles, now);
		this.overlay.hurt(inGame ? game.hurtFlash : 0);
		this.overlay.peak(inGame ? game : null);
		// #192: chat captions keep below the top HUD line the bubbles use and inside the window.
		const arrows = inGame ? this.arrowList(game, now) : null;
		this.overlay.arrows(arrows, arrows ? { left: 4, top: Math.max(4, this.arrowBox.t - 20), right: this.w - 4, bottom: this.h - 4 } : null);
		this.updateMinimap(game, now, inGame);
		this.dprCtl.frame();
	}

	// A legibility floor for sprites only. The projected world anchor stays put.
	scaleAt(ctx, x, y, minZoom) {
		const scale = Math.max(1, minZoom / this.zoom);
		ctx.save();
		ctx.translate(x, y);
		ctx.scale(scale, scale);
		ctx.translate(-x, -y);
	}

	toScreen(x, y, out) {
		out.x = (x - this.camX) * this.zoom + this.w / 2;
		out.y = (y - this.camY) * this.zoom + this.h / 2;
		return out;
	}

	toWorld(x, y, out) {
		out.x = this.camX + (x - this.w / 2) / this.zoom;
		out.y = this.camY + (y - this.h / 2) / this.zoom;
		return out;
	}

	drawArena(ctx, arena) {
		ctx.save();
		ctx.beginPath();
		ctx.rect(this.vx0 - 60, this.vy0 - 60, this.vx1 - this.vx0 + 120, this.vy1 - this.vy0 + 120);
		ctx.rect(arena.minX, arena.minY, arena.maxX - arena.minX, arena.maxY - arena.minY);
		ctx.fillStyle = 'rgba(3, 4, 10, 0.82)';
		ctx.fill('evenodd');
		ctx.strokeStyle = '#ff8a65'; ctx.lineWidth = 3 / this.zoom;
		ctx.strokeRect(arena.minX, arena.minY, arena.maxX - arena.minX, arena.maxY - arena.minY);
		ctx.strokeStyle = 'rgba(255, 183, 77, 0.3)'; ctx.lineWidth = 10;
		ctx.strokeRect(arena.minX + 8, arena.minY + 8, arena.maxX - arena.minX - 16, arena.maxY - arena.minY - 16);
		ctx.restore();
	}

	drawHordeOrders(ctx, game, now) {
		ctx.save();
		if (game.hordeSelected) {
			// The preview is guidance only; the server rechecks the actual placement and all spending limits.
			ctx.strokeStyle = 'rgba(255, 112, 95, 0.38)'; ctx.lineWidth = 1.5 / this.zoom;
			ctx.setLineDash([12 / this.zoom, 10 / this.zoom]);
			for (const row of game.view.b.p) {
				ctx.beginPath(); ctx.arc(row[P.x], row[P.y], HORDE_LIMITS.spawnDistance + 64, 0, TAU); ctx.stroke();
			}
			ctx.setLineDash([]);
		}
		const privateState = game.hordeState;
		for (const order of privateState?.pending ?? []) {
			const age = Math.max(0, now - privateState.receivedAt);
			const left = Math.max(0, order.remaining - age);
			const r = (25 + Math.sin(now * 5) * 3) / this.zoom;
			ctx.strokeStyle = '#ffcc80'; ctx.lineWidth = 2 / this.zoom;
			ctx.fillStyle = 'rgba(255, 167, 38, 0.12)';
			ctx.beginPath(); ctx.arc(order.x, order.y, r, 0, TAU); ctx.fill(); ctx.stroke();
			ctx.font = `600 ${12 / this.zoom}px system-ui, sans-serif`; ctx.textAlign = 'center';
			ctx.lineWidth = 3 / this.zoom; ctx.strokeStyle = '#080a10';
			const text = `${HORDE_PACKS[order.pack]?.name || 'Отряд'} · ${left.toFixed(1)} с`;
			ctx.strokeText(text, order.x, order.y - r - 10 / this.zoom);
			ctx.fillStyle = '#ffcc80'; ctx.fillText(text, order.x, order.y - r - 10 / this.zoom);
		}
		const target = game.hordeTarget;
		if (target && game.hordeSelected) {
			const r = 16 / this.zoom;
			ctx.strokeStyle = target.valid ? '#a5d6a7' : '#ff7060'; ctx.lineWidth = 2 / this.zoom;
			ctx.beginPath(); ctx.arc(target.x, target.y, r, 0, TAU);
			ctx.moveTo(target.x - r * 1.5, target.y); ctx.lineTo(target.x + r * 1.5, target.y);
			ctx.moveTo(target.x, target.y - r * 1.5); ctx.lineTo(target.x, target.y + r * 1.5); ctx.stroke();
		}
		ctx.restore();
	}

	strokeHordeFx(ctx, color, width = 2) {
		ctx.strokeStyle = '#080b12'; ctx.lineWidth = (width + 3) / this.zoom; ctx.stroke();
		ctx.strokeStyle = color; ctx.lineWidth = width / this.zoom; ctx.stroke();
	}

	drawHordeCombatFx(ctx, game) {
		if (!game.hordeFx.length) return;
		ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
		for (const fx of game.hordeFx) {
			const color = HORDE_FX_COLORS[fx.kind];
			const u = Math.min(1, fx.t / fx.life), x = fx.x2, y = fx.y2;
			ctx.globalAlpha = Math.min(1, (1 - u) * 1.5);
			if (fx.kind === 'storm' || fx.kind === 'conductor' || fx.kind === 'arbalest') {
				const dx = x - fx.x, dy = y - fx.y, len = Math.hypot(dx, dy) || 1;
				ctx.beginPath(); ctx.moveTo(fx.x, fx.y);
				for (let i = 1; i < 7; i++) {
					const offset = fx.kind === 'arbalest' ? 0 : (i % 2 ? 1 : -1) * 10;
					ctx.lineTo(fx.x + dx * i / 7 - dy / len * offset, fx.y + dy * i / 7 + dx / len * offset);
				}
				ctx.lineTo(x, y); this.strokeHordeFx(ctx, color);
				ctx.beginPath(); ctx.arc(x, y, (7 + 10 * u) / this.zoom, 0, TAU); this.strokeHordeFx(ctx, color, 1.5);
			} else if (fx.kind === 'barrier') {
				const r = Math.max(22, fx.r) * (0.9 + u * 0.15);
				ctx.beginPath();
				for (let i = 0; i <= 6; i++) {
					const a = i / 6 * TAU - Math.PI / 2;
					const px = fx.x + Math.cos(a) * r, py = fx.y + Math.sin(a) * r;
					if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
				}
				this.strokeHordeFx(ctx, color, 2.5);
			} else if (fx.kind === 'heal') {
				const r = 11 / this.zoom;
				ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
				ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); this.strokeHordeFx(ctx, color, 3);
				ctx.beginPath(); ctx.arc(x, y, Math.max(20, fx.r) * (0.6 + u * 0.4), 0, TAU); this.strokeHordeFx(ctx, color, 1);
			} else if (fx.kind === 'reaper') {
				ctx.beginPath(); ctx.arc(x, y, Math.max(35, fx.r) * (0.8 + u * 0.2), -Math.PI * 0.8 + u, Math.PI * 0.6 + u);
				this.strokeHordeFx(ctx, color, 3);
			} else if (fx.kind === 'frost') {
				const r = (14 + u * 12) / this.zoom;
				ctx.beginPath();
				for (let i = 0; i < 6; i++) {
					const a = i / 6 * TAU;
					ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
				}
				this.strokeHordeFx(ctx, color);
			} else if (fx.kind === 'venom') {
				ctx.beginPath();
				for (let i = 0; i < 3; i++) {
					const a = i / 3 * TAU + u, r = (8 + u * 13) / this.zoom;
					ctx.moveTo(x + Math.cos(a) * r + 4 / this.zoom, y + Math.sin(a) * r);
					ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 4 / this.zoom, 0, TAU);
				}
				this.strokeHordeFx(ctx, color);
			} else if (fx.kind === 'ember') {
				ctx.beginPath(); ctx.arc(x, y, Math.max(25, fx.r) * (0.5 + u * 0.6), 0, TAU); this.strokeHordeFx(ctx, color, 2.5);
			}
		}
		ctx.restore();
	}

	drawHordeHeroStatus(ctx, game, pid, x, y, now) {
		const status = game.hordeStatus(pid);
		if (!status) return;
		ctx.save();
		const poison = status.poisonLeft > 0, chill = status.chillLeft > 0;
		const color = chill ? HORDE_FX_COLORS.frost : HORDE_FX_COLORS.venom;
		ctx.globalAlpha = 0.7 + Math.sin(now * 5) * 0.15;
		ctx.beginPath(); ctx.ellipse(x, y + 8, 26, 14, 0, 0, TAU); this.strokeHordeFx(ctx, color, 1.5);
		ctx.globalAlpha = 1;
		const parts = [];
		if (poison) parts.push(`☣ ${Math.ceil(status.poisonLeft)}с`);
		if (chill) parts.push(`❄ ${Math.ceil(status.chillLeft)}с`);
		ctx.font = `700 ${11 / this.zoom}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
		ctx.lineWidth = 3 / this.zoom; ctx.strokeStyle = '#080b12'; ctx.strokeText(parts.join('  '), x, y + 29 + 9 / this.zoom);
		ctx.fillStyle = color; ctx.fillText(parts.join('  '), x, y + 29 + 9 / this.zoom);
		ctx.restore();
	}

	drawGround(ctx, x0, y0, x1, y1) {
		const g = this.sprites.ready && this.sprites.get('ground');
		if (!g) {
			this.drawGroundVector(ctx, x0, y0, x1, y1);
			return this.drawMapGround(ctx, x0, y0, x1, y1);
		}
		// Tiles blitted on whole device pixels: much cheaper than a transformed pattern under software raster.
		const k = this.k, step = g.cw * ART;
		const size = Math.ceil(step * k);
		const tx0 = Math.floor(x0 / step), tx1 = Math.floor(x1 / step);
		const ty0 = Math.floor(y0 / step), ty1 = Math.floor(y1 / step);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		for (let ty = ty0; ty <= ty1; ty++) {
			const dy = Math.round(this.oy + ty * step * k);
			for (let tx = tx0; tx <= tx1; tx++) ctx.drawImage(g.img, Math.round(this.ox + tx * step * k), dy, size, size);
		}
		ctx.setTransform(k, 0, 0, k, this.ox, this.oy);
		if (this.game?.running && this.game.forgeLevels && this.game.view.b?.p) bendBellGrass(ctx, this.game, g.img, ART);
		this.drawMapGround(ctx, x0, y0, x1, y1);
		if (!this.game?.running || this.game.ruleset !== 'living') this.drawDecor(ctx, x0, y0, x1, y1);
	}

	// Issue #34: the ground of the run map, under decor, props and everything else.
	drawMapGround(ctx, x0, y0, x1, y1) {
		if (this.game?.running && this.game.map === 'mire') this.mapArt.drawMire(ctx, x0, y0, x1, y1);
	}

	// Rare non-colliding decor, seeded by world cell; never on top of a breakable prop.
	drawDecor(ctx, x0, y0, x1, y1) {
		const mire = this.game?.running && this.game.map === 'mire' ? 'mire' : null;
		const cx0 = Math.floor((x0 - 40) / DECOR_CELL), cx1 = Math.floor((x1 + 40) / DECOR_CELL);
		const cy0 = Math.floor(y0 / DECOR_CELL), cy1 = Math.floor((y1 + 40) / DECOR_CELL);
		for (let cy = cy0; cy <= cy1; cy++) {
			for (let cx = cx0; cx <= cx1; cx++) {
				const hv = hash2(cx * 7 + 3301, cy * 13 - 911);
				if (hv % 9 !== 0) continue;
				const s = this.sprites.get(DECOR[(hv >>> 8) % DECOR.length]);
				if (!s) continue;
				const x = cx * DECOR_CELL + 30 + ((hv >>> 12) % (DECOR_CELL - 60));
				const y = cy * DECOR_CELL + 30 + ((hv >>> 20) % (DECOR_CELL - 60));
				const b = breakableAt(Math.floor(x / BREAK_TILE), Math.floor(y / BREAK_TILE));
				if (b && (b.x - x) ** 2 + (b.y - y) ** 2 < 4900) continue;
				if (mire && mapSpeedAt(mire, x, y) < 1) continue; // no stumps standing in the water
				blit(ctx, s, 0, x, y, ART, (hv & 16) !== 0);
			}
		}
	}

	drawGroundVector(ctx, x0, y0, x1, y1) {
		const tx0 = Math.floor(x0 / TILE), tx1 = Math.floor(x1 / TILE);
		const ty0 = Math.floor(y0 / TILE), ty1 = Math.floor(y1 / TILE);
		for (let b = 0; b < GROUND.length; b++) {
			ctx.fillStyle = GROUND[b];
			ctx.beginPath();
			for (let ty = ty0; ty <= ty1; ty++) {
				for (let tx = tx0; tx <= tx1; tx++) {
					if ((hash2(tx, ty) & 3) === b) ctx.rect(tx * TILE, ty * TILE, TILE + 0.5, TILE + 0.5);
				}
			}
			ctx.fill();
		}
		if (this.game?.running && this.game.ruleset === 'living') return;
		// Grass tufts.
		ctx.strokeStyle = 'rgba(80,120,70,0.35)';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		for (let ty = ty0; ty <= ty1; ty++) {
			for (let tx = tx0; tx <= tx1; tx++) {
				const hv = hash2(tx, ty);
				const n = (hv >>> 2) % 4;
				for (let i = 0; i < n; i++) {
					const hh = hash2(hv, i);
					const gx = tx * TILE + (hh % TILE);
					const gy = ty * TILE + ((hh >>> 8) % TILE);
					ctx.moveTo(gx - 3, gy);
					ctx.lineTo(gx - 4, gy - 6);
					ctx.moveTo(gx, gy);
					ctx.lineTo(gx, gy - 8);
					ctx.moveTo(gx + 3, gy);
					ctx.lineTo(gx + 5, gy - 6);
				}
			}
		}
		ctx.stroke();
		// Stones and dark patches.
		ctx.fillStyle = 'rgba(255,255,255,0.045)';
		ctx.beginPath();
		for (let ty = ty0; ty <= ty1; ty++) {
			for (let tx = tx0; tx <= tx1; tx++) {
				const hv = hash2(tx + 911, ty - 377);
				if ((hv & 7) !== 0) continue;
				const gx = tx * TILE + (hv >>> 4) % TILE;
				const gy = ty * TILE + (hv >>> 12) % TILE;
				const r = 2 + ((hv >>> 20) % 4);
				ctx.moveTo(gx + r * 1.4, gy);
				ctx.ellipse(gx, gy, r * 1.4, r, 0, 0, TAU);
			}
		}
		ctx.fill();
		ctx.fillStyle = 'rgba(0,0,0,0.18)';
		ctx.beginPath();
		for (let ty = ty0; ty <= ty1; ty++) {
			for (let tx = tx0; tx <= tx1; tx++) {
				const hv = hash2(tx - 51, ty + 1203);
				if ((hv % 11) !== 0) continue;
				const gx = tx * TILE + (hv >>> 5) % TILE;
				const gy = ty * TILE + (hv >>> 13) % TILE;
				const r = 18 + ((hv >>> 21) % 22);
				ctx.moveTo(gx + r * 1.5, gy);
				ctx.ellipse(gx, gy, r * 1.5, r, 0, 0, TAU);
			}
		}
		ctx.fill();
	}

	visible(x, y, inset = 0) {
		return x > this.vx0 + inset && x < this.vx1 - inset && y > this.vy0 + inset && y < this.vy1 - inset;
	}

	// Puddles that slow enemies are announced by a 'slowz' event; snapshots are scanned once each.
	trackSlowPuddles(game) {
		if (!this.slowZ) {
			this.slowZ = new Set();
			this.slowScanned = new WeakSet();
		}
		for (const s of game.snaps) {
			if (this.slowScanned.has(s)) continue;
			this.slowScanned.add(s);
			for (const ev of s.fx) if (Array.isArray(ev) && ev[0] === 'slowz') this.slowZ.add(ev[1]);
		}
		const z = game.view?.b?.z;
		if (this.slowZ.size > 64 && z) {
			const live = new Set();
			for (let i = 0; i + 4 <= z.length; i += 4) live.add(z[i]);
			for (const id of this.slowZ) if (!live.has(id)) this.slowZ.delete(id);
		}
	}

	isSlowPuddle(id) {
		return !!this.slowZ && this.slowZ.has(id);
	}

	drawFireGround(ctx, snap, tm, sheet, prior) {
		if (!snap?.fireGround) return;
		const z = snap.z;
		for (let i = 0; i + 4 <= z.length; i += 4) {
			const id = z[i], heat = snap.fireGround.get(id);
			if (!heat || tm < heat.born || (prior && (prior.fireGround?.has(id) || heat.born <= prior.tm))) continue;
			const x = z[i + 1], y = z[i + 2], r = z[i + 3];
			if (x + r < this.vx0 || x - r > this.vx1 || y + r < this.vy0 || y - r > this.vy1) continue;
			const age = tm - heat.born, left = heat.end - tm;
			if (left <= 0) continue;
			// Кадры 0–2 дают вспышку и устойчивый жар, 3–6 остужают уголь перед исчезновением.
			const frame = left < 0.2 ? 6 - Math.floor(left / 0.05) : Math.min(2, Math.floor(age / 0.1));
			const size = r * sheet.cw / sheet.body;
			const opacity = this.squad?.fill(this.squad.zones.get(id)) ?? 1;
			stamp(ctx, sheet, frame, x, y, size, size, opacity, (id % 4) * Math.PI / 2);
		}
	}

	drawPuddles(ctx, snap, now, game) {
		const z = snap.z;
		if (!z.length && !game.view.a?.fireGround) return;
		const embers = this.sprites.get('ember_ground');
		if (embers) {
			const view = game.view;
			const prior = view.t < 1 ? view.a : null;
			if (prior) this.drawFireGround(ctx, prior, view.tm, embers);
			if (!prior || snap.earlyFire) this.drawFireGround(ctx, snap, view.tm, embers, prior);
		}
		if (!z.length) return;
		const look = (i) => snap.brews?.has(z[i]) ? -1 : snap.fireGround?.has(z[i]) ? ZK_FIRE : game.zk.get(z[i]) | 0;
		// Burning pools (Коктейль) and censer clouds (Кадило) have their own look.
		for (let i = 0; i + 4 <= z.length; i += 4) {
			const k = look(i);
			if (k <= 0 || (k === ZK_FIRE && embers)) continue;
			const x = z[i + 1], y = z[i + 2], r = z[i + 3];
			ctx.globalAlpha = this.squad?.fill(this.squad.zones.get(z[i])) ?? 1;
			if (k >= 5 && k <= 7) {
				drawMixture(ctx, this.sprites, k, z[i], x, y, r);
			} else if (k === ZK_FIRE) {
				const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
				g.addColorStop(0, 'rgba(255,214,0,0.45)');
				g.addColorStop(0.6, 'rgba(255,112,67,0.32)');
				g.addColorStop(1, 'rgba(120,200,80,0.12)');
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.ellipse(x, y, r, r * 0.8, 0, 0, TAU);
				ctx.fill();
				ctx.fillStyle = 'rgba(255,171,64,0.85)';
				ctx.beginPath();
				for (let f = 0; f < 4; f++) {
					const a = f * 1.6 + z[i] * 0.3, ph = (now * 2 + f * 0.25 + z[i] * 0.07) % 1;
					const fx = x + Math.cos(a) * r * 0.5, fy = y + Math.sin(a) * r * 0.35 - ph * 14;
					ctx.moveTo(fx + 3, fy);
					ctx.arc(fx, fy, 3 * (1 - ph), 0, TAU);
				}
				ctx.fill();
			} else if (k === ZK_FURROW) {
				const fur = this.sprites.ready ? this.sprites.get('duo_furrow') : null;
				if (fur) blit(ctx, fur, walkFrame(fur, now, z[i]), x, y, ART * r / (fur.body || r), false);
				else {
					ctx.fillStyle = 'rgba(255,138,50,0.35)';
					ctx.beginPath();
					ctx.arc(x, y, r * 0.7, 0, TAU);
					ctx.fill();
				}
			} else if (k === ZK_LIGHT) {
				const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.3);
				g.addColorStop(0, 'rgba(255,241,118,0.30)');
				g.addColorStop(1, 'rgba(255,213,79,0)');
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(x, y, r * 1.3, 0, TAU);
				ctx.fill();
			} else if (k === ZK_CLOUD) {
				ctx.fillStyle = 'rgba(200,230,201,0.07)';
				ctx.beginPath();
				for (let c = 0; c < 3; c++) {
					const a = c * 2.1 + now * 0.6 + z[i] * 0.2;
					const cx = x + Math.cos(a) * r * 0.3, cy = y + Math.sin(a) * r * 0.25 - 4;
					ctx.moveTo(cx + r * 0.7, cy);
					ctx.arc(cx, cy, r * 0.7, 0, TAU);
				}
				ctx.fill();
				ctx.strokeStyle = 'rgba(232,245,233,0.14)';
				ctx.lineWidth = 1;
				ctx.stroke();
			}
		}
		ctx.globalAlpha = 1;
		ctx.fillStyle = 'rgba(120,220,90,0.22)';
		ctx.beginPath();
		let plain = false;
		for (let i = 0; i + 4 <= z.length; i += 4) {
			if (look(i)) continue;
			const x = z[i + 1], y = z[i + 2], r = z[i + 3];
			ctx.moveTo(x + r, y);
			ctx.ellipse(x, y, r, r * 0.8, 0, 0, TAU);
			plain = true;
		}
		if (!plain) return;
		ctx.fill();
		ctx.strokeStyle = 'rgba(160,255,120,0.5)';
		ctx.lineWidth = 2;
		ctx.stroke();
		if (this.slowZ?.size) {
			// Frosty rim on slowing puddles.
			ctx.beginPath();
			for (let i = 0; i + 4 <= z.length; i += 4) {
				if (!this.slowZ.has(z[i])) continue;
				const x = z[i + 1], y = z[i + 2], r = z[i + 3];
				ctx.moveTo(x + r * 0.9, y);
				ctx.ellipse(x, y, r * 0.9, r * 0.72, 0, 0, TAU);
			}
			ctx.strokeStyle = 'rgba(150,205,255,0.75)';
			ctx.setLineDash([6, 6]);
			ctx.lineDashOffset = -now * 12;
			ctx.stroke();
			ctx.setLineDash([]);
		}
		ctx.fillStyle = 'rgba(190,255,150,0.55)';
		ctx.beginPath();
		for (let i = 0; i + 4 <= z.length; i += 4) {
			if (look(i) === ZK_FIRE) continue;
			const x = z[i + 1], y = z[i + 2], r = z[i + 3];
			for (let k = 0; k < 4; k++) {
				const a = k * 1.7 + z[i] * 0.37;
				const ph = (now * 1.3 + k * 0.29 + z[i] * 0.11) % 1;
				const br = 1.5 + ph * 3;
				const bx = x + Math.cos(a) * r * 0.55, by = y + Math.sin(a) * r * 0.45 - ph * 4;
				ctx.moveTo(bx + br, by);
				ctx.arc(bx, by, br, 0, TAU);
			}
		}
		ctx.fill();
	}

	drawGemFlashes(ctx, game) {
		const sheet = this.sprites?.get('gem_step') ?? this.sprites?.get('gem_spark');
		if (!sheet) return;
		for (const flash of game.gemFlashes) {
			if (!this.visible(flash.x, flash.y)) continue;
			const age = (game.view.tm - flash.start) / GEM_FLASH_TIME;
			const frame = Math.min(2, Math.max(0, Math.floor(age * 3)));
			const scale = (flash.call ? .50 : .90) + .13 * flash.tier;
			const strip = flash.tier >= 2 && sheet.frames === 6 ? 3 : 0;
			blit(ctx, sheet, strip + frame, flash.x, flash.y, scale, false);
		}
	}

	drawGems(ctx, view, now) {
		const { a, b, t } = view;
		const g = (t < 1 && b.beforeBreakGems) || b.groundBeforePickup || b.g;
		if (!g.length) return;
		// #123: pixel gems from the Codex sheet; the soft tier glow under them stays an effect layer.
		// #156: tier + 4 is a cooled gem («Хвост кометы»): its own sheet, an ember glow and, while it crawls, a spark tail.
		const sheet = this.sprites?.get('gems') ?? null, cool = this.sprites?.get('gems_cool') ?? sheet;
		const spark = this.sprites?.get('gem_spark') ?? null;
		for (let k = 0; k < 8; k++) {
			const tier = k & 3, cooled = k >= 4;
			ctx.fillStyle = cooled ? GEM_COOL_GLOW : GEM_COLORS[tier];
			ctx.globalAlpha = cooled ? 0.1 : 0.18;
			ctx.beginPath();
			for (let i = 0; i + 4 <= g.length; i += 4) {
				if ((g[i + 3] | 0) !== k) continue;
				const s = GEM_SIZE[tier] * gemScaleAt(view, g[i]);
				if (!s) continue;
				const p = this.lerpFlat(a.g, a.gIdx, g, i, t, this.tmp);
				if (!this.visible(p.x, p.y)) continue;
				ctx.moveTo(p.x + s * 2, p.y);
				ctx.arc(p.x, p.y, s * 2, 0, TAU);
			}
			ctx.fill();
			ctx.globalAlpha = 1;
			if (sheet) continue;
			ctx.beginPath();
			for (let i = 0; i + 4 <= g.length; i += 4) {
				if ((g[i + 3] | 0) !== k) continue;
				const s = GEM_SIZE[tier] * gemScaleAt(view, g[i]);
				if (!s) continue;
				const p = this.lerpFlat(a.g, a.gIdx, g, i, t, this.tmp);
				if (!this.visible(p.x, p.y)) continue;
				const bob = Math.sin(now * 4 + g[i]) * 1.5;
				const y = p.y + bob;
				ctx.moveTo(p.x, y - s * 1.3);
				ctx.lineTo(p.x + s, y);
				ctx.lineTo(p.x, y + s * 1.3);
				ctx.lineTo(p.x - s, y);
				ctx.closePath();
			}
			ctx.fill();
		}
		if (sheet) {
			let tails = this.lite || this.phone ? GEM_TAILS_LITE : GEM_TAILS;
			for (let i = 0; i + 4 <= g.length; i += 4) {
				const scale = gemScaleAt(view, g[i]);
				if (!scale) continue;
				const p = this.lerpFlat(a.g, a.gIdx, g, i, t, this.tmp);
				if (!this.visible(p.x, p.y)) continue;
				const code = g[i + 3] | 0, cooled = code >= 4, tier = code & 3;
				const bob = Math.sin(now * 4 + g[i]) * 1.5;
				if (cooled && spark && tails > 0) {
					// The crawl between the two snapshots gives the tail its direction; a resting gem has none.
					const j = a.gIdx.get(g[i]);
					const dx = j === undefined ? 0 : g[i + 1] - a.g[j + 1], dy = j === undefined ? 0 : g[i + 2] - a.g[j + 2];
					const d = Math.hypot(dx, dy);
					if (d > 0.5) {
						tails--;
						for (let n = 0; n < 3; n++) {
							const back = GEM_TAIL_STEP * (n + 1) / d;
							blit(ctx, spark, n, p.x - dx * back, p.y + bob - dy * back, ART * scale, false);
						}
					}
				}
				// Each gem glints a quarter of the time, out of phase with its neighbours.
				const glint = (Math.floor(now * 1.6 + g[i] * 0.37) & 3) === 0 ? 1 : 0;
				blit(ctx, cooled ? cool : sheet, tier * 2 + (cooled && cool === sheet ? 0 : glint), p.x, p.y + bob + GEM_FOOT[tier] * scale, ART * scale, false);
			}
			return;
		}
		ctx.fillStyle = 'rgba(255,255,255,0.75)';
		ctx.beginPath();
		for (let i = 0; i + 4 <= g.length; i += 4) {
			if ((g[i + 3] | 0) >= 4) continue;
			const p = this.lerpFlat(a.g, a.gIdx, g, i, t, this.tmp);
			if (!this.visible(p.x, p.y)) continue;
			const s = GEM_SIZE[(g[i + 3] | 0) & 3] * 0.35 * gemScaleAt(view, g[i]);
			if (!s) continue;
			const y = p.y + Math.sin(now * 4 + g[i]) * 1.5 - s;
			ctx.moveTo(p.x - s * 0.5, y);
			ctx.lineTo(p.x, y - s);
			ctx.lineTo(p.x + s * 0.5, y);
			ctx.closePath();
		}
		ctx.fill();
	}

	lerpFlat(aArr, aIdx, bArr, i, t, out) {
		const bx = bArr[i + 1], by = bArr[i + 2];
		const j = aIdx.get(bArr[i]);
		if (j === undefined) {
			out.x = bx;
			out.y = by;
		} else {
			out.x = aArr[j + 1] + (bx - aArr[j + 1]) * t;
			out.y = aArr[j + 2] + (by - aArr[j + 2]) * t;
		}
		return out;
	}

	drawCaravan(ctx, game) {
		const c = game.view.b?.cv;
		if (!c || c.x < this.vx0 - 100 || c.x > this.vx1 + 100 || c.y < this.vy0 - 100 || c.y > this.vy1 + 100) return;
		// The wagon faces its way along the route (the server shuttles it back and forth).
		const prev = this.caravanPrev;
		if (prev && Math.abs(c.x - prev.x) > 0.01) this.caravanLeft = c.x < prev.x;
		this.caravanPrev = { x: c.x, y: c.y };
		ctx.save(); ctx.translate(c.x, c.y);
		ctx.fillStyle = '#0007'; ctx.beginPath(); ctx.ellipse(0, 15, 53, 27, 0, 0, TAU); ctx.fill();
		const sprite = this.sprites?.ready ? this.sprites.get('caravan') : null;
		if (sprite) {
			// #124: frames 0–1 guarded, 2–3 open; two frames of rolling wheels each.
			const roll = sprite.fps ? Math.floor(performance.now() / 1000 * sprite.fps) % 2 : 0;
			blit(ctx, sprite, (c.status === 'open' ? 2 : 0) + roll, 0, 30, ART, !!this.caravanLeft);
		} else {
			ctx.strokeStyle = '#25262b'; ctx.lineWidth = 8;
			for (const x of [-35, 35]) { ctx.beginPath(); ctx.moveTo(x, -14); ctx.lineTo(x, 31); ctx.stroke(); }
			ctx.fillStyle = '#896744'; ctx.fillRect(-41, -19, 82, 46);
			ctx.strokeStyle = '#d5b878'; ctx.lineWidth = 3; ctx.strokeRect(-41, -19, 82, 46);
			ctx.fillStyle = c.status === 'open' ? '#ffe082' : '#a94b42'; ctx.fillRect(-24, -38, 48, 38);
			ctx.strokeStyle = '#f1d28c'; ctx.strokeRect(-24, -38, 48, 38);
			ctx.fillStyle = '#fff0b8'; ctx.fillRect(-3, -24, 6, 18);
		}
		ctx.restore();
	}

	drawOutposts(ctx, game, now) {
		const op = game.view.b?.op;
		if (!op) return;
		const ready = this.sprites?.ready;
		const stake = ready ? this.sprites.get('outpost_post') : null, flag = ready ? this.sprites.get('outpost_flag') : null;
		const chestArt = ready ? this.sprites.get('outpost_chest') : null;
		for (const [id, x, y, killed, spawned, chest, total] of op.posts) {
			if (x + 280 < this.vx0 || x - 280 > this.vx1 || y + 280 < this.vy0 || y - 280 > this.vy1) continue;
			const closed = chest === 3, cleared = killed === total;
			ctx.save();
			ctx.translate(x, y);
			// Zone of the camp in its state colour: a layer of information, not part of the camp art.
			ctx.fillStyle = closed ? 'rgba(50,55,60,.25)' : cleared ? 'rgba(42,106,78,.2)' : 'rgba(119,48,36,.22)';
			ctx.beginPath(); ctx.ellipse(0, 15, 220, 170, 0, 0, TAU); ctx.fill();
			if (stake && flag && chestArt) this.drawOutpostArt(ctx, id, chest, closed ? 2 : cleared ? 1 : 0, stake, flag, chestArt, now);
			else {
				ctx.strokeStyle = closed ? '#54616b' : cleared ? '#6aae88' : '#9e6250';
				ctx.lineWidth = 5;
				// Broken palisade with a wide entrance toward the chest.
				for (let i = 0; i < 15; i++) {
					const a = i / 15 * TAU;
					if (a > .5 && a < 2.3) continue;
					const px = Math.cos(a) * 165, py = Math.sin(a) * 125;
					ctx.beginPath(); ctx.moveTo(px, py + 12); ctx.lineTo(px, py - 17); ctx.stroke();
				}
				for (const side of [-1, 1]) {
					ctx.strokeStyle = '#9b8970'; ctx.lineWidth = 3;
					ctx.beginPath(); ctx.moveTo(side * 110, 20); ctx.lineTo(side * 110, -85); ctx.stroke();
					ctx.fillStyle = closed ? '#54616b' : cleared ? '#81c784' : '#bd493f';
					const wave = Math.sin(now * 3 + id) * 3;
					ctx.beginPath(); ctx.moveTo(side * 110, -85); ctx.lineTo(side * 110 + 35, -76 + wave); ctx.lineTo(side * 110, -57); ctx.fill();
				}
				// Chest body and lid use separate silhouettes for locked, available and claimed states.
				ctx.fillStyle = closed ? '#4c535a' : chest === 1 ? '#e3b74f' : chest === 2 ? '#806b3a' : '#705139';
				ctx.fillRect(-24, -10, 48, 29);
				ctx.strokeStyle = closed ? '#69727a' : '#f1d18b'; ctx.lineWidth = 2;
				ctx.strokeRect(-24, -10, 48, 29);
				ctx.fillStyle = chest === 2 ? '#b99b57' : '#957047';
				ctx.fillRect(-25, chest === 2 ? -31 : -22, 50, 13);
				if (chest === 0) {
					ctx.strokeStyle = '#ffd180'; ctx.lineWidth = 3;
					ctx.beginPath(); ctx.arc(0, -2, 6, Math.PI, TAU); ctx.stroke();
					ctx.fillStyle = '#ffd180'; ctx.fillRect(-7, -2, 14, 12);
				}
			}
			if (chest === 1) {
				// Pulsing ring of the chest that is ready to open (reward telegraph).
				ctx.strokeStyle = '#ffe082'; ctx.lineWidth = 2;
				ctx.beginPath(); ctx.arc(0, 0, 43 + Math.sin(now * 4) * 3, 0, TAU); ctx.stroke();
			}
			ctx.restore();
		}
	}

	// #124: pixel camp. Stakes behind the chest first, then banners and the chest, then the front stakes.
	drawOutpostArt(ctx, id, chest, state, stake, flag, chestArt, now) {
		for (const p of STAKES) if (p.y < 19) blit(ctx, stake, (p.v + id) % stake.frames, p.x, p.y, ART, false);
		const wave = flag.fps ? Math.floor(now * flag.fps + id) % 3 : 0;
		for (const side of [-1, 1]) blit(ctx, flag, state * 3 + (wave + (side > 0 ? 1 : 0)) % 3, side * 110, 20, ART, side < 0);
		blit(ctx, chestArt, Math.max(0, Math.min(3, chest)), 0, 19, ART, false);
		for (const p of STAKES) if (p.y >= 19) blit(ctx, stake, (p.v + id) % stake.frames, p.x, p.y, ART, false);
	}

	// #124: names and states of camps and the caravan in the screen layer: constant size at any zoom, crisp text.
	drawWorldLabels(ctx, game) {
		const b = game.view.b;
		if (!b) return;
		const s = { x: 0, y: 0 }, w = this.w, h = this.h;
		// Below the top HUD line (edge pointers use the same edge); a caption whose subject is still lower slides down
		// to stay readable instead of hiding under the timer.
		const top = (this.arrowBox?.t ?? 0) + 12;
		const label = (text, x, y, font, fill, subjectY = y) => {
			const p = this.toScreen(x, y, s);
			if (p.x < -120 || p.x > w + 120 || p.y < -30 || p.y > h + 30) return;
			let ly = p.y;
			if (ly < top && (subjectY - y) * this.zoom + p.y > top + 40) ly = top;
			ctx.font = font; ctx.fillStyle = fill;
			ctx.strokeText(text, Math.round(p.x), Math.round(ly)); ctx.fillText(text, Math.round(p.x), Math.round(ly));
		};
		ctx.save();
		ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = '#15191f';
		if (b.route) {
			const d=ROUTES[b.route.id];
			for (const {x,y} of b.route.points) label(d.target,x,y-(game.ruleset === 'pve' && d.id === 'beacons' ? 120 : 86),'bold 14px system-ui',d.color,y);
		}
		const op = b.op;
		for (const [id, x, y, killed, , chest, total] of op?.posts ?? []) {
			const closed = chest === 3, cleared = killed === total;
			label(`⚑ Аванпост ${id}`, x, y - 170, 'bold 15px system-ui', closed ? '#9eabb4' : '#ffdb9b', y);
			const status = closed ? (op.status === 'won' ? 'Сундук закрыт финалом' : 'Закрыт · награда упущена') : chest === 2 ? 'Сундук открыт' : chest === 1 ? 'Сундук: опыт и лечение' : `Повержено ${killed}/${total} · сундук заперт`;
			label(status, x, y + 62, '12px system-ui', cleared ? '#a5d6a7' : '#eee0c9');
		}
		const c = b.cv;
		if (c) label(c.status === 'open' ? '◆ Заберите груз' : `◆ Караван · ${c.killed}/${c.total}`, c.x, c.y - 56, 'bold 14px system-ui', '#fff0b8', c.y);
		ctx.restore();
	}

	drawEnemyFalls(ctx, game, now) {
		const { b, t } = game.view;
		let room = game.enemyFallLimit;
		const lite = game.visual.effects === 'lite';
		let flashes = lite ? 2 : 4;
		for (const f of game.enemyFalls) {
			if (room === 0) break;
			const s = this.sprites.get('fall_' + f.type);
			if (!s) continue;
			const r = ENEMIES[f.type].r, heavy = f.type === 'brute';
			const flight = Math.min(1, f.t / (heavy ? .185 : .135));
			const travel = r * 1.35 * flight * (2 - flight);
			const lift = r * (heavy ? .48 : .72) * 4 * flight * (1 - flight);
			const x = f.x + f.dx * travel, y = f.y + f.dy * travel + r * .85;
			// Квадратный кадр ленты привязан к стопам падающего врага.
			const top = y - lift - s.ay * ART;
			if (!this.visible(x, top + s.ch * ART / 2, VIEW_PAD - s.cw * ART / 2)) continue;
			room--;
			const flip = this.sides?.get(f.id)?.left ?? f.flip;
			const traceAt = heavy ? .24 : .20;
			let frame = f.t < (heavy ? .12 : .09) ? 0 : 1;
			if (f.t >= traceAt) frame = 2;
			else if (f.t <= .050 && flashes > 0) { frame = 3; flashes--; }
			ctx.globalAlpha = frame === 2 ? (f.life - f.t) / (f.life - traceAt) : 1;
			blit(ctx, s, frame, x, y - lift, ART, flip);

			if (lite || f.t < .035) continue;
			// Два разных рисунка материала летят в стороны от линии удара.
			const spread = Math.min(1, (f.t - .035) / .18);
			const thrown = spread * (2 - spread);
			const fan = r * 1.55 * thrown, along = r * .9 * thrown;
			const up = r * (.35 + 3 * spread * (1 - spread)) * (1 - spread);
			blit(ctx, s, 4, x + f.dx * along - f.dy * fan, y + f.dy * along + f.dx * fan - lift - up, ART, flip);
			blit(ctx, s, 2, x - f.dx * along + f.dy * fan, y - f.dy * along - f.dx * fan - lift - up * 1.4, ART, !flip);
			if (heavy && flight === 1) {
				const dust = (f.t - .185) / (f.life - .185);
				ctx.globalAlpha = 1 - dust;
				blit(ctx, s, 5, x, y + 2, ART * (.65 + dust * .65), flip);
			}
		}
		ctx.globalAlpha = 1;
		// b уже без убитого, хотя часы показа ещё между a и b.
		if (b?.fallBodies && !b.applied) {
			for (const body of b.fallBodies.values()) {
				if (room <= 0) break;
				// Строка до контакта уже рисуется в drawEnemies.
				if (b.deathTimes?.has(body.id) || body.special || body.transformed) continue;
				const x = body.fromX + (body.x - body.fromX) * t, y = body.fromY + (body.y - body.fromY) * t;
				if (!this.visible(x, y, VIEW_PAD)) continue;
				const s = enemyArt(this.sprites, body.type);
				if (!s) continue;
				const frame = body.st & (ST.frozen | ST.root) ? 0 : walkFrame(s, now, body.id);
				blit(ctx, s, frame, x, y + ENEMIES[body.type].r * .85, ART, this.sides?.get(body.id)?.left ?? body.x < body.fromX);
				room--;
			}
		}
	}

	drawEnemies(ctx, view, now) {
		const b = view.b;
		const e = view.t < 1 && b.beforeBreakEnemies || b.e;
		const cnt = this.ecount;
		cnt.fill(0);
		const p = this.tmp;
		const elites = this.elites;
		elites.length = 0;
		for (let i = 0; i + E_STRIDE <= e.length; i += E_STRIDE) {
			if (view.tm >= b.deathTimes?.get(e[i])) continue;
			const type = e[i + 1] | 0;
			if (type < 0 || type >= TYPE_COUNT) continue;
			lerpEnemy(view, i, p, e);
			const hits = b.findBodyHits?.get(e[i]);
			if (hits && hits[0][3] === type && view.tm < b.tm) {
				const j = view.a.eIdx.get(e[i]), before = view.a.e;
				findContactPose(hits,5,view.tm,view.a.tm,b.tm,j === undefined ? p.x : before[j+2],
					j === undefined ? p.y : before[j+3],e[i+2],e[i+3],p);
			}
			if (!this.visible(p.x, p.y) && !BOSS_SET.has(type)) continue;
			const st = hornStateAt(view, e[i], e[i + 5] | 0);
			if (st & ST.elite) {
				elites.push({ type, x: p.x, y: p.y, h: e[i + 4], id: e[i], dx: this.facing(e[i], p.dx, view.b.tm), st });
				continue;
			}
			const n = cnt[type];
			// Event packs and outpost garrisons have independent budgets; retain every visible enemy.
			if (n >= this.ex[type].length) {
				for (const buffers of [this.ex, this.ey, this.eh, this.eid, this.edx, this.est]) {
					const old = buffers[type], grown = new old.constructor(Math.max(n + 1, old.length * 2));
					grown.set(old); buffers[type] = grown;
				}
			}
			this.ex[type][n] = p.x;
			this.ey[type][n] = p.y;
			this.eh[type][n] = e[i + 4];
			this.eid[type][n] = e[i];
			this.edx[type][n] = this.facing(e[i], p.dx, view.b.tm);
			this.est[type][n] = st;
			cnt[type] = n + 1;
		}

		// Shadows for everyone in one path.
		ctx.fillStyle = 'rgba(0,0,0,0.32)';
		ctx.beginPath();
		for (let ty = 0; ty < TYPE_COUNT; ty++) {
			const r = ENEMIES[ENEMY_TYPES[ty]].r;
			const xs = this.ex[ty], ys = this.ey[ty];
			for (let k = 0; k < cnt[ty]; k++) {
				if (this.skins?.get(this.eid[ty][k])?.hide) continue;
				const y = ys[k] + r * 0.85;
				ctx.moveTo(xs[k] + r, y);
				ctx.ellipse(xs[k], y, r, r * 0.35, 0, 0, TAU);
			}
		}
		for (const el of elites) {
			const r = ENEMIES[ENEMY_TYPES[el.type]].r * ELITE_R_MUL;
			ctx.moveTo(el.x + r, el.y + r * 0.85);
			ctx.ellipse(el.x, el.y + r * 0.85, r, r * 0.35, 0, 0, TAU);
		}
		ctx.fill();

		this.drawWindupWarnings(ctx, cnt, now);
		// Тени и круги атаки используют координаты земли. Поднимаем только тела.
		if (this.lightningLift?.size || b.knifeFlinches) {
			for (let ty = 0; ty < TYPE_COUNT; ty++) {
				for (let k = 0; k < cnt[ty]; k++) {
					const id = this.eid[ty][k];
					let lift = this.lightningLift?.get(id) ?? 0;
					for (const at of b.knifeFlinches?.get(id) ?? EMPTY_FLINCHES) {
						const age = view.tm - at;
						if (age >= 0 && age < .12) lift = Math.max(lift, 6 * (1 - age / .12) ** 2);
					}
					this.ey[ty][k] -= lift;
				}
			}
			for (const el of elites) el.y -= this.lightningLift?.get(el.id) ?? 0;
		}
		// #701: those who cannot hurt lie under those who can.
		for (this.pass = 1; this.pass < 3; this.pass++) for (let ty = 0; ty < TYPE_COUNT; ty++) if (!BOSS_SET.has(ty)) this.drawType(ctx, ty, cnt[ty], now);
		this.pass = 0;
		// Bosses and elites after the horde (Issue #42), among themselves by depth (Issue #136): lower feet on top.
		const big = this.bigBuf ??= [], pool = this.bossPool ??= [];
		big.length = 0;
		for (const el of elites) { el.feet = el.y + ENEMIES[ENEMY_TYPES[el.type]].r * ELITE_R_MUL * 0.85; big.push(el); }
		let used = 0;
		for (const ty of BOSS_SET) for (let k = 0; k < cnt[ty]; k++) {
			const b = pool[used] ??= { boss: true, type: 0, x: 0, y: 0, st: 0, id: 0, dx: 0, feet: 0 };
			used++;
			b.type = ty; b.x = this.ex[ty][k]; b.y = this.ey[ty][k]; b.st = this.est[ty][k]; b.id = this.eid[ty][k]; b.dx = this.edx[ty][k];
			b.feet = b.y + ENEMIES[ENEMY_TYPES[ty]].r * 0.85;
			big.push(b);
		}
		// Stable: on equal feet a boss (pushed after the elites) stays on top, as before.
		if (big.length > 1) big.sort(byFeet);
		// Двигается только тело. Тень, коллизия и точка попадания остаются на месте.
		let tugs;
		if (big.length) for (const snap of [view.a,view.b]) for (const f of snap?.bossFields || []) {
			if (f.start <= view.tm && (f.id==='coffin-nail' || f.id==='pin-doll')) (tugs ??= new Map()).set(f.key,f);
		}
		if (tugs) for (const f of tugs.values()) {
			if (view.tm >= f.end) continue;
			const body = big.find(o=>o.id===f.target);
			if (!body) continue;
			if (f.id==='coffin-nail') body.x += Math.sin((view.tm-f.start)*38)*1.8;
			else if (view.tm >= f.impact) {
				const age=view.tm-f.impact;
				body.x += Math.sign(f.x-f.toX)*4*Math.sin(Math.PI*age/.14);
				body.y -= 2*Math.sin(Math.PI*age/.14);
			}
		}
		for (const o of big) {
			if (this.lordFrame && o.boss && o.type === BOSS_T) this.entranceBoss = o;
			else if (o.boss) this.drawBoss(ctx, o.x, o.y, now, o.type, o.st, o.id, o.dx);
			else this.drawElite(ctx, o, now);
		}
		this.drawStates(ctx, cnt, now);

		ctx.strokeStyle = '#ffb36b'; ctx.lineWidth = 1.5;
		ctx.beginPath();
		for (let ty = 0; ty < TYPE_COUNT; ty++) for (let k = 0; k < cnt[ty]; k++) {
			if (!(this.est[ty][k] & ST.guard)) continue;
			const x = this.ex[ty][k], y = this.ey[ty][k], r = ENEMIES[ENEMY_TYPES[ty]].r + 4;
			ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
			ctx.moveTo(x, y - r - 5); ctx.lineTo(x, y - r - 17); ctx.lineTo(x + 8, y - r - 13); ctx.lineTo(x, y - r - 10);
		}
		ctx.stroke();

		// Health bars for wounded tougher enemies.
		ctx.fillStyle = 'rgba(0,0,0,0.6)';
		ctx.beginPath();
		for (const ty of BAR_TYPES) {
			const r = ENEMIES[ENEMY_TYPES[ty]].r;
			for (let k = 0; k < cnt[ty]; k++) {
				if (this.eh[ty][k] >= 100 || this.skins?.get(this.eid[ty][k])?.calm) continue;
				ctx.rect(this.ex[ty][k] - r, this.ey[ty][k] - r - 8, r * 2, 3);
			}
		}
		ctx.fill();
		ctx.fillStyle = '#ef5350';
		ctx.beginPath();
		for (const ty of BAR_TYPES) {
			const r = ENEMIES[ENEMY_TYPES[ty]].r;
			for (let k = 0; k < cnt[ty]; k++) {
				const hp = this.eh[ty][k];
				if (hp >= 100 || this.skins?.get(this.eid[ty][k])?.calm) continue;
				ctx.rect(this.ex[ty][k] - r, this.ey[ty][k] - r - 8, r * 2 * Math.max(0, hp) / 100, 3);
			}
		}
		ctx.fill();
	}

	drawType(ctx, ty, n, now) {
		if (n && this.drawEnemySprites(ctx, ty, n, now) || this.pass === 1) return;
		switch (ty) {
			case 0: return this.drawBats(ctx, n, now);
			case 1: return this.drawGhouls(ctx, n, now);
			case 2: return this.drawWisps(ctx, n, now);
			case 3: return this.drawSkels(ctx, n);
			case 4: return this.drawBrutes(ctx, n, now);
			case SPITTER_T: return this.drawSpitters(ctx, n, now);
			case BLOATER_T: return this.drawBloaters(ctx, n, now);
		}
	}

	drawEnemySprites(ctx, ty, n, now) {
		const s = enemyArt(this.sprites, ENEMY_TYPES[ty]);
		if (!s) return false;
		const r = ENEMIES[ENEMY_TYPES[ty]].r;
		const sc = ART * r / (s.body || r);
		const foot = r * 0.85;
		const xs = this.ex[ty], ys = this.ey[ty], ids = this.eid[ty], st = this.est[ty], dx = this.edx[ty];
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k], f = st[k];
			const skin = this.skins?.size ? this.skins.get(ids[k]) : null;
			const safe = harmless(f, skin);
			if (this.pass && safe !== (this.pass === 1)) continue;
			const body = dress(s, toneOf(f, skin), !safe && !!this.squad?.rim(x, y));
			if (skin) {
				this.drawSkin(ctx, body, skin, x, y, foot, sc, f & ST.gold ? 0 : walkFrame(s, now, ids[k]), dx[k] < -.3);
				continue;
			}
			if (f & ST.gold) {
				blit(ctx, statueSheet(s), 0, x, y + foot, sc, dx[k] < -.3);
				continue;
			}
			if (f & ST.glass) {
				// Caught in the very step it was making.
				const poses = this.poses ??= new Map();
				if (poses.size > 400) poses.clear();
				if (!poses.has(ids[k])) poses.set(ids[k], [walkFrame(s, now, ids[k]), dx[k] < -.3]);
				blit(ctx, glassSheet(this.sprites, ENEMY_TYPES[ty], s), poses.get(ids[k])[0], x, y + foot, sc, poses.get(ids[k])[1]);
				// The light runs over the crowd, each body in its turn.
				const shine = (now * .7 + ids[k] * .37) % 1;
				if (shine < .24) stamp(ctx, this.sprites.get('evo_alchemist_sparkle'), Math.floor(shine * 12), x - r * .35, y - r * .8, 14);
				continue;
			}
			this.poses?.delete(ids[k]);
			let scale = sc;
			if (ty === SPITTER_T || ty === BLOATER_T) {
				const wind = (f & ST.windup) !== 0;
				if (ty === SPITTER_T) {
					scale *= wind ? 1.18 + Math.sin(now * 40) * 0.04 : 1 + Math.sin(now * 3 + ids[k]) * 0.04;
					if (wind) {
						ctx.fillStyle = 'rgba(178,255,89,0.35)';
						ctx.beginPath();
						ctx.arc(x, y, r * 1.9, 0, TAU);
						ctx.fill();
					}
				} else scale *= wind ? 1.25 + Math.sin(now * 35) * 0.08 : 1;
			}
			const still = (f & (ST.frozen | ST.root)) !== 0;
			if (ty === SHIELD_T) {
				this.drawShieldUnit(ctx, body, x, y, foot, scale, f, still, ids[k], now, v => dress(v, toneOf(f, skin), !safe && !!this.squad?.rim(x, y)));
				continue;
			}
			if ((f & WANDERER) && drawWanderer(ctx, ENEMY_TYPES[ty], x, y, now, ids[k],
				dx[k] < -.3, still, f & ST.windup, f & ST.elite)) continue;
			if (ty === SNIPER_T || ty === GOLD_T) this.drawSpecialGlow(ctx, ty, x, y, r, f, now, ids[k]);
			const frame = still ? 0 : ty === SNIPER_T && (f & ST.windup) ? attackFrame(s, now) : walkFrame(s, now, ids[k]);
			// #360: in the windup the Sniper faces its volley (server bit), otherwise the side it moves to.
			const flip = ty === SNIPER_T && (f & ST.windup) ? (f & ST.aimLeft) !== 0 : dx[k] < -0.3;
			blit(ctx, body, frame, x, y + foot, scale, flip);
			if (ty === BLOATER_T && (f & ST.windup) && Math.sin(now * 30) > 0) {
				ctx.fillStyle = 'rgba(255,82,82,0.45)';
				ctx.beginPath();
				ctx.arc(x, y - 2, r * 1.2, 0, TAU);
				ctx.fill();
			}
		}
		return true;
	}

	// A body led by a weapon move. The anchor stays at the feet, so a lift or a squash does not slide it.
	drawSkin(ctx, base, skin, x, y, foot, sc, frame, flip) {
		if (skin.at) ({ x, y } = skin.at); // a body on the hero's own spear follows the hero, not the snapshot
		const strip = skin.sheet ? this.sprites.get(skin.sheet) : null, s = strip ? dress(strip, skin.calm && !skin.gold ? 'muted' : null) : base;
		const scale = (s === base ? sc : ART) * (skin.scale ?? 1), side = skin.flip ?? flip;
		const info = { w: s.cw * scale, h: s.ch * scale, foot, flip: side };
		const top = y - (skin.lift ?? 0);
		skin.under?.(ctx, x, top, info);
		if (!skin.hide) {
			const mid = info.h * .42;
			ctx.save();
			ctx.globalAlpha *= skin.alpha ?? 1;
			ctx.translate(x, top + foot * (skin.scale ?? 1));
			if (skin.rot || skin.flipY) {
				ctx.translate(0, -mid);
				if (skin.rot) ctx.rotate(skin.rot);
				if (skin.flipY) ctx.scale(1, -1);
				ctx.translate(0, mid);
			}
			ctx.scale(skin.sx ?? 1, skin.sy ?? 1);
			blit(ctx, s, (skin.frame ?? frame) % s.frames, 0, 0, scale, side);
			ctx.restore();
		}
		skin.over?.(ctx, x, top, info);
	}

	// Shieldbearer: the figure faces its shield; a steel arc marks the guarded front (×0,2 damage), the rest is open.
	drawShieldUnit(ctx, side, x, y, foot, scale, st, still, id, now, look = v => v) {
		const a = shieldAngle(st), r = ENEMIES.shield.r;
		const dir = (st >> SHIELD_SHIFT) & (SHIELD_DIRS - 1);
		// Keep the side pose on exact diagonals. Pick the sheet before stepping (the fallback has two frames).
		const vertical = dir >= 3 && dir <= 5 ? enemyArt(this.sprites, 'shield_down')
			: dir >= 11 && dir <= 13 ? enemyArt(this.sprites, 'shield_up') : null;
		const sheet = vertical ? look(vertical) : side;
		const frame = still ? 0 : walkFrame(sheet, now, id);
		blit(ctx, sheet, frame, x, y + foot, scale, !vertical && Math.cos(a) < 0);
		ctx.save();
		ctx.lineCap = 'round';
		ctx.strokeStyle = 'rgba(20,30,40,0.85)';
		ctx.lineWidth = 7;
		ctx.beginPath();
		ctx.arc(x, y, r * 1.45, a - SHIELD_ARC, a + SHIELD_ARC);
		ctx.stroke();
		ctx.strokeStyle = `rgba(176,212,236,${0.8 + Math.sin(now * 5) * 0.15})`;
		ctx.lineWidth = 4;
		ctx.stroke();
		ctx.restore();
	}

	// Golden shade (v18.1): a trail of fading gold sparks behind it, a bright pulsing halo and a light beam,
	// so it stands out of the horde at once.
	drawGoldShade(ctx, x, y, r, now, id) {
		const trails = this.goldTrails ??= new Map();
		let t = trails.get(id);
		if (!t) trails.set(id, t = { pts: [], at: 0 });
		if (now - t.at > 0.04) {
			t.at = now;
			t.pts.push(x, y, now);
			if (t.pts.length > 3 * 18) t.pts.splice(0, 3);
		}
		t.seen = now;
		for (let i = 0; i < t.pts.length; i += 3) {
			const age = now - t.pts[i + 2];
			if (age > 0.7) continue;
			const k = 1 - age / 0.7;
			const jx = Math.sin(t.pts[i + 2] * 37 + i) * 5, jy = Math.cos(t.pts[i + 2] * 29 + i) * 5;
			ctx.fillStyle = `rgba(255,${200 + Math.round(55 * k)},${Math.round(120 * k)},${0.85 * k})`;
			ctx.beginPath();
			ctx.arc(t.pts[i] + jx, t.pts[i + 1] + jy, 1.5 + 3.5 * k, 0, TAU);
			ctx.fill();
		}
		if (trails.size > 8) for (const [k2, v] of trails) if (now - v.seen > 2) trails.delete(k2);
		const g = ctx.createLinearGradient(x, y - 140, x, y);
		g.addColorStop(0, 'rgba(255,213,79,0)');
		g.addColorStop(1, `rgba(255,213,79,${0.35 + Math.sin(now * 5) * 0.1})`);
		ctx.fillStyle = g;
		ctx.fillRect(x - 7, y - 140, 14, 140);
		const p = 1 + Math.sin(now * 9 + id) * 0.12;
		ctx.fillStyle = 'rgba(255,193,7,0.22)';
		ctx.beginPath();
		ctx.arc(x, y, r * 3.2 * p, 0, TAU);
		ctx.fill();
		ctx.fillStyle = 'rgba(255,236,179,0.45)';
		ctx.beginPath();
		ctx.arc(x, y, r * 1.8 * p, 0, TAU);
		ctx.fill();
		ctx.strokeStyle = '#ffd54f';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(x, y, r * 2.4 * p, 0, TAU);
		ctx.stroke();
	}

	// Sniper: an aura in the colour of its orb, brighter while aiming.
	drawSpecialGlow(ctx, ty, x, y, r, st, now, id) {
		if (ty === GOLD_T) return this.drawGoldShade(ctx, x, y, r, now, id);
		const wind = (st & ST.windup) !== 0;
		ctx.fillStyle = wind ? `rgba(255,74,61,${0.3 + Math.sin(now * 30) * 0.1})` : 'rgba(255,74,61,0.12)';
		ctx.beginPath();
		ctx.arc(x, y, r * (wind ? 2.2 : 1.7), 0, TAU);
		ctx.fill();
	}

	// Elites: the regular figure scaled up, golden halo and the affix name.
	drawElite(ctx, el, now) {
		const r = ENEMIES[ENEMY_TYPES[el.type]].r * ELITE_R_MUL;
		const hunt = (el.st & WANDERER) && HUNT_BY_BODY[ENEMY_TYPES[el.type]];
		const target = this.game?.view?.b?.slotHunt;
		let bodyState = el.st;
		if (hunt && target?.id === hunt.id) {
			const tm = this.game.view.tm;
			if (tm < target.at) return;
			const transformed = el.st & (ST.glass | ST.gold | ST.statue) || this.skins?.has(el.id);
			if (!transformed) {
				if (drawHuntBody(ctx, el, target, tm, this.sprites, el.st & ST.windup)) {
					this.drawStateOne(ctx, el.x, el.y, r, el.st, now, false);
					return;
				}
				// Замах уже обозначен рисунком земли и при запасном теле.
				if (this.sprites?.get?.('hunt_earth') || this.sprites?.get?.('evo_smith_crack')) bodyState &= ~ST.windup;
			}
		}
		const pulse = 1 + Math.sin(now * 4 + el.id) * 0.08;
		ctx.fillStyle = 'rgba(255,213,79,0.16)';
		ctx.beginPath();
		ctx.arc(el.x, el.y, r * 1.6 * pulse, 0, TAU);
		ctx.fill();
		const o = this.one;
		const saved = [this.ex[el.type], this.ey[el.type], this.eh[el.type], this.eid[el.type], this.edx[el.type], this.est[el.type]];
		o.x[0] = el.x; o.y[0] = el.y; o.h[0] = el.h; o.id[0] = el.id; o.dx[0] = el.dx; o.st[0] = bodyState;
		this.ex[el.type] = o.x; this.ey[el.type] = o.y; this.eh[el.type] = o.h; this.eid[el.type] = o.id; this.edx[el.type] = o.dx; this.est[el.type] = o.st;
		ctx.save();
		ctx.translate(el.x, el.y);
		ctx.scale(ELITE_R_MUL, ELITE_R_MUL);
		ctx.translate(-el.x, -el.y);
		if (BOSS_SET.has(el.type)) this.drawBoss(ctx, el.x, el.y, now, el.type, el.st, el.id, el.dx);
		else this.drawType(ctx, el.type, 1, now);
		ctx.restore();
		[this.ex[el.type], this.ey[el.type], this.eh[el.type], this.eid[el.type], this.edx[el.type], this.est[el.type]] = saved;
		ctx.strokeStyle = '#ffd54f';
		ctx.lineWidth = 2.5;
		ctx.beginPath();
		if (hunt) {
			// The gold rim must not cover the crown, casting tell or wings.
			ctx.arc(el.x, el.y, r * 1.45, .16*Math.PI, .84*Math.PI);
		} else ctx.arc(el.x, el.y, r * 1.12, 0, TAU);
		ctx.stroke();
		this.drawStateOne(ctx, el.x, el.y, r, el.st, now, !BOSS_SET.has(el.type) && !(el.st & WANDERER) && !!enemyArt(this.sprites, ENEMY_TYPES[el.type]));
		// Health bar and affix.
		ctx.fillStyle = 'rgba(0,0,0,0.65)';
		ctx.fillRect(el.x - r, el.y - r - 10, r * 2, 4);
		ctx.fillStyle = '#ffca28';
		ctx.fillRect(el.x - r, el.y - r - 10, r * 2 * Math.max(0, el.h) / 100, 4);
		const affix = this.game?.eliteAffix.get(el.id);
		const name = hunt ? hunt.name : ELITE_AFFIXES[affix]?.name ?? 'Элита';
		ctx.font = '700 11px system-ui, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.lineWidth = 3;
		ctx.strokeStyle = 'rgba(0,0,0,0.85)';
		ctx.strokeText('★ ' + name, el.x, el.y - r - 20);
		ctx.fillStyle = '#ffe082';
		ctx.fillText('★ ' + name, el.x, el.y - r - 20);
	}

	// Danger circles under bloaters with a lit fuse.
	drawWindupWarnings(ctx, cnt, now) {
		const n = cnt[BLOATER_T];
		if (!n) return;
		const R = ENEMIES.bloater.blastR;
		ctx.beginPath();
		let any = false;
		for (let k = 0; k < n; k++) {
			if (!(this.est[BLOATER_T][k] & ST.windup)) continue;
			const x = this.ex[BLOATER_T][k], y = this.ey[BLOATER_T][k];
			ctx.moveTo(x + R, y);
			ctx.arc(x, y, R, 0, TAU);
			any = true;
		}
		if (!any) return;
		ctx.fillStyle = `rgba(239,83,80,${0.12 + 0.1 * Math.sin(now * 30)})`;
		ctx.fill();
		ctx.strokeStyle = 'rgba(255,82,82,0.85)';
		ctx.lineWidth = 2;
		ctx.setLineDash([7, 5]);
		ctx.stroke();
		ctx.setLineDash([]);
	}

	// Visual states from the snapshot bit mask: chill, frozen, roots.
	drawStates(ctx, cnt, now) {
		for (let ty = 0; ty < TYPE_COUNT; ty++) {
			const n = cnt[ty];
			if (!n) continue;
			const r = ENEMIES[ENEMY_TYPES[ty]].r;
			const st = this.est[ty], painted = !BOSS_SET.has(ty) && !!enemyArt(this.sprites, ENEMY_TYPES[ty]);
			for (let k = 0; k < n; k++) if (!(this.skins?.size && this.skins.get(this.eid[ty][k])?.calm) && !(st[k] & ST.glass) && st[k] & (ST.chill | ST.frozen | ST.root | ST.burn | ST.mark | ST.wet | ST.resonance | ST.stormMarked | ST.stun | ST.statue | ST.hooked)) this.drawStateOne(ctx, this.ex[ty][k], this.ey[ty][k], r, st[k], now, painted && !(st[k] & WANDERER));
		}
	}

	// painted: the body itself already shows the cold (#701). The circle stays for bosses and while no sheet is loaded.
	drawStateOne(ctx, x, y, r, st, now, painted = false) {
		// #231 «Ледяная крепость»: an ice statue is a Codex overlay on the enemy; the plain frozen ring is not drawn.
		const statue = st & ST.statue && this.sprites.ready ? this.sprites.get(r > 18 ? 'duo_statue_big' : 'duo_statue') : null;
		if (statue) blit(ctx, statue, 0, x, y + r * 0.95, ART * 1.4 * r / (statue.body || r), false);
		// «Ночной ловчий»: the hook mark above the target, seen by everyone.
		const hooked = st & ST.hooked && this.sprites.ready ? this.sprites.get('duo_hooked') : null;
		if (hooked) blit(ctx, hooked, 0, x, y - r - 14, ART * 2, false);
		if (st & ST.stun && !(st & ST.gold)) {
			const spark = this.sprites.get('evo_stormcaller_spark');
			if (spark) {
				const phase = Math.floor(now * 9 + Math.abs(x)) % spark.frames;
				ctx.drawImage(spark.img, phase * spark.cw, 0, spark.cw, spark.ch, x - r, y - r, 2 * r, 1.35 * r);
			} else {
				ctx.strokeStyle = 'rgba(179,229,252,0.9)';
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				const a = now * 9 + x * 0.1;
				ctx.moveTo(x + Math.cos(a) * r, y - r * 0.6);
				ctx.lineTo(x, y - r * 0.9);
				ctx.lineTo(x - Math.cos(a) * r, y - r * 0.5);
				ctx.stroke();
			}
		}
		if (st & ST.frozen && !statue && !painted) {
			ctx.fillStyle = 'rgba(200,235,255,0.32)';
			ctx.strokeStyle = 'rgba(255,255,255,0.95)';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(x, y, r * 1.1, 0, TAU);
			ctx.fill();
			ctx.stroke();
			// Frost crystals on the rim.
			ctx.fillStyle = '#e1f5fe';
			ctx.beginPath();
			for (let i = 0; i < 4; i++) {
				const a = i * 1.57 + 0.4;
				const cx = x + Math.cos(a) * r * 1.1, cy = y + Math.sin(a) * r * 1.1;
				ctx.moveTo(cx + 3, cy);
				ctx.lineTo(cx, cy - 4);
				ctx.lineTo(cx - 3, cy);
				ctx.lineTo(cx, cy + 4);
				ctx.closePath();
			}
			ctx.fill();
		} else if (st & ST.chill && !statue && !painted) {
			ctx.fillStyle = 'rgba(90,160,255,0.38)';
			ctx.beginPath();
			ctx.arc(x, y, r * 1.05, 0, TAU);
			ctx.fill();
		}
		// #120: a caught enemy wears closed steel jaws round its feet (Codex sheet); the strokes are the atlas-less fallback.
		const caught = st & ST.root && this.sprites.ready ? this.sprites.get('trap_root') : null;
		if (caught) blit(ctx, caught, caught.frames > 1 && caught.fps ? (Math.floor(now * caught.fps + Math.abs(x) * 0.37) % caught.frames) : 0, x, y + r * 0.85, ART * r / (caught.body || r), false);
		else if (st & ST.root) {
			ctx.strokeStyle = '#8d6e63';
			ctx.lineWidth = 2;
			ctx.beginPath();
			for (let i = -2; i <= 2; i++) {
				const bx = x + i * r * 0.35;
				ctx.moveTo(bx, y + r * 0.9);
				ctx.lineTo(bx + Math.sin(now * 3 + i) * 3, y + r * 0.2);
			}
			ctx.stroke();
		}
		if (st & ST.mark) {
			// Lantern mark: a golden diamond over the head.
			const my = y - r - 9 + Math.sin(now * 5 + x) * 1.5;
			ctx.fillStyle = '#ffd54f';
			ctx.beginPath();
			ctx.moveTo(x, my - 5);
			ctx.lineTo(x + 4, my);
			ctx.lineTo(x, my + 5);
			ctx.lineTo(x - 4, my);
			ctx.closePath();
			ctx.fill();
		}
		if (st & ST.stormMarked) {
			ctx.strokeStyle = '#82e8ff';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(x, y, r + 5, Math.PI * 1.15, Math.PI * 1.85);
			ctx.stroke();
		}
		if (st & ST.resonance) {
			ctx.strokeStyle = '#ffd47e';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(x, y, r + 4, Math.PI * 0.14, Math.PI * 0.86);
			ctx.stroke();
		}
		if (st & ST.wet) {
			// Wet: two blue drops dripping down the sides.
			ctx.fillStyle = 'rgba(79,195,247,0.85)';
			ctx.beginPath();
			for (let i = 0; i < 2; i++) {
				const ph = (now * 1.2 + i * 0.5 + y * 0.013) % 1;
				const dx = x + (i ? r * 0.7 : -r * 0.7), dy = y - r * 0.2 + ph * r * 0.9;
				ctx.moveTo(dx, dy - 4);
				ctx.quadraticCurveTo(dx + 2.6, dy + 0.5, dx, dy + 2.5);
				ctx.quadraticCurveTo(dx - 2.6, dy + 0.5, dx, dy - 4);
			}
			ctx.fill();
		}
		// «Уголёк» (Issue #150): pixel flames from the atlas; a hot enemy (its heat will finish it) gets the tall ones.
		const flame = st & ST.burn && this.sprites.ready ? this.sprites.get(st & ST.hot ? 'ember_flame_hot' : 'ember_flame') : null;
		if (flame) blit(ctx, flame, walkFrame(flame, now, x * 0.37 + y * 0.11), x, y + r * 0.85, ART * r / (flame.body || r), false);
		else if (st & ST.burn) {
			ctx.fillStyle = 'rgba(255,138,50,0.8)';
			ctx.beginPath();
			for (let i = 0; i < 2; i++) {
				const ph = (now * 1.5 + i * 0.5 + x * 0.01) % 1;
				const fx = x + Math.sin(i * 2.4 + now * 4) * r * 0.5, fy = y - ph * r * 1.6;
				ctx.moveTo(fx + 2.5, fy);
				ctx.arc(fx, fy, 2.5 * (1 - ph), 0, TAU);
			}
			ctx.fill();
		}
	}

	// #758. In a crowd bodies push each other a pixel to and fro. The side a body looks to follows its way, not a push.
	facing(id, dx, tm) {
		const sides = this.sides ??= new Map(), q = sides.get(id);
		if (!q || Math.abs(tm - q.tm) > 2) { sides.set(id, { tm, way: dx * 3, left: dx < -.3 }); return dx; }
		if (q.tm !== tm) {
			q.tm = tm;
			q.way = q.way * .7 + dx;
			if (q.left ? q.way > 2 : q.way < -2) q.left = !q.left;
			if (sides.size > 2000) for (const [k, s] of sides) if (Math.abs(tm - s.tm) > 2) sides.delete(k);
		}
		return q.left ? Math.min(dx, -.31) : Math.max(dx, 0);
	}

	eyes(ctx, ty, n, r, dy, spread, size) {
		const xs = this.ex[ty], ys = this.ey[ty], dx = this.edx[ty];
		for (let k = 0; k < n; k++) {
			const look = dx[k] > 0.5 ? r * 0.18 : dx[k] < -0.5 ? -r * 0.18 : 0;
			const x = xs[k] + look, y = ys[k] + dy;
			ctx.moveTo(x - spread + size, y);
			ctx.arc(x - spread, y, size, 0, TAU);
			ctx.moveTo(x + spread + size, y);
			ctx.arc(x + spread, y, size, 0, TAU);
		}
	}

	drawBats(ctx, n, now) {
		if (!n) return;
		const sh = this.shades.bat, r = ENEMIES.bat.r;
		const xs = this.ex[0], ys = this.ey[0], ids = this.eid[0];
		ctx.fillStyle = sh.dark;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			const flap = Math.sin(now * 18 + ids[k]) * r * 0.7;
			ctx.moveTo(x - r * 0.4, y);
			ctx.lineTo(x - r * 1.9, y - flap - r * 0.3);
			ctx.lineTo(x - r * 1.2, y + r * 0.2);
			ctx.lineTo(x - r * 0.4, y + r * 0.35);
			ctx.closePath();
			ctx.moveTo(x + r * 0.4, y);
			ctx.lineTo(x + r * 1.9, y - flap - r * 0.3);
			ctx.lineTo(x + r * 1.2, y + r * 0.2);
			ctx.lineTo(x + r * 0.4, y + r * 0.35);
			ctx.closePath();
		}
		ctx.fill();
		ctx.fillStyle = sh.base;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			ctx.moveTo(xs[k] + r * 0.7, ys[k]);
			ctx.ellipse(xs[k], ys[k], r * 0.7, r * 0.8, 0, 0, TAU);
			// Ears.
			ctx.moveTo(xs[k] - r * 0.5, ys[k] - r * 0.5);
			ctx.lineTo(xs[k] - r * 0.35, ys[k] - r * 1.15);
			ctx.lineTo(xs[k] - r * 0.1, ys[k] - r * 0.6);
			ctx.moveTo(xs[k] + r * 0.5, ys[k] - r * 0.5);
			ctx.lineTo(xs[k] + r * 0.35, ys[k] - r * 1.15);
			ctx.lineTo(xs[k] + r * 0.1, ys[k] - r * 0.6);
		}
		ctx.fill();
		ctx.fillStyle = '#ffeb3b';
		ctx.beginPath();
		this.eyes(ctx, 0, n, r, -r * 0.15, r * 0.28, 1.6);
		ctx.fill();
	}

	drawGhouls(ctx, n, now) {
		if (!n) return;
		const sh = this.shades.ghoul, r = ENEMIES.ghoul.r;
		const xs = this.ex[1], ys = this.ey[1], ids = this.eid[1];
		ctx.fillStyle = sh.dark;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const sway = Math.sin(now * 5 + ids[k]) * 3;
			ctx.moveTo(xs[k] - r * 0.7 + 4, ys[k] + r * 0.1 + sway);
			ctx.arc(xs[k] - r * 0.95, ys[k] + r * 0.1 + sway, 4, 0, TAU);
			ctx.moveTo(xs[k] + r * 0.95 + 4, ys[k] + r * 0.1 - sway);
			ctx.arc(xs[k] + r * 0.95, ys[k] + r * 0.1 - sway, 4, 0, TAU);
		}
		ctx.fill();
		ctx.fillStyle = sh.base;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			ctx.moveTo(x + r * 0.85, y);
			ctx.ellipse(x, y, r * 0.85, r, 0, 0, TAU);
		}
		ctx.fill();
		ctx.fillStyle = sh.dark;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			ctx.rect(xs[k] - r * 0.35, ys[k] + r * 0.3, r * 0.7, r * 0.18);
		}
		ctx.fill();
		ctx.fillStyle = '#d4ff6b';
		ctx.beginPath();
		this.eyes(ctx, 1, n, r, -r * 0.25, r * 0.32, 2.2);
		ctx.fill();
	}

	drawWisps(ctx, n, now) {
		if (!n) return;
		const sh = this.shades.wisp, r = ENEMIES.wisp.r;
		const xs = this.ex[2], ys = this.ey[2], ids = this.eid[2];
		ctx.fillStyle = 'rgba(255,152,0,0.22)';
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const rr = r * (2 + Math.sin(now * 9 + ids[k]) * 0.3);
			ctx.moveTo(xs[k] + rr, ys[k]);
			ctx.arc(xs[k], ys[k], rr, 0, TAU);
		}
		ctx.fill();
		ctx.fillStyle = sh.base;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			const flick = Math.sin(now * 14 + ids[k] * 1.7) * 3;
			ctx.moveTo(x - r, y);
			ctx.quadraticCurveTo(x - r, y - r * 1.2, x + flick, y - r * 2.2);
			ctx.quadraticCurveTo(x + r, y - r * 1.2, x + r, y);
			ctx.arc(x, y, r, 0, Math.PI);
		}
		ctx.fill();
		ctx.fillStyle = '#fff8e1';
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			ctx.moveTo(xs[k] + r * 0.45, ys[k]);
			ctx.arc(xs[k], ys[k], r * 0.45, 0, TAU);
		}
		ctx.fill();
	}

	drawSkels(ctx, n) {
		if (!n) return;
		const sh = this.shades.skel, r = ENEMIES.skel.r;
		const xs = this.ex[3], ys = this.ey[3];
		ctx.fillStyle = sh.base;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			ctx.moveTo(x + r * 0.85, y - r * 0.15);
			ctx.arc(x, y - r * 0.15, r * 0.85, 0, TAU);
			ctx.rect(x - r * 0.5, y + r * 0.45, r, r * 0.45);
		}
		ctx.fill();
		ctx.strokeStyle = sh.dark;
		ctx.lineWidth = 1.5;
		ctx.stroke();
		ctx.fillStyle = '#1a1a1a';
		ctx.beginPath();
		this.eyes(ctx, 3, n, r, -r * 0.15, r * 0.33, 3);
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k] + r * 0.5;
			ctx.rect(x - r * 0.25, y, 1.5, r * 0.35);
			ctx.rect(x, y, 1.5, r * 0.35);
			ctx.rect(x + r * 0.25, y, 1.5, r * 0.35);
		}
		ctx.fill();
		ctx.fillStyle = '#ff5252';
		ctx.beginPath();
		this.eyes(ctx, 3, n, r, -r * 0.15, r * 0.33, 1.2);
		ctx.fill();
	}

	drawBrutes(ctx, n, now) {
		if (!n) return;
		const sh = this.shades.brute, r = ENEMIES.brute.r;
		const xs = this.ex[4], ys = this.ey[4], ids = this.eid[4];
		ctx.fillStyle = '#d7ccc8';
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			ctx.moveTo(x - r * 0.6, y - r * 0.7);
			ctx.lineTo(x - r * 1.0, y - r * 1.35);
			ctx.lineTo(x - r * 0.3, y - r * 0.85);
			ctx.moveTo(x + r * 0.6, y - r * 0.7);
			ctx.lineTo(x + r * 1.0, y - r * 1.35);
			ctx.lineTo(x + r * 0.3, y - r * 0.85);
		}
		ctx.fill();
		ctx.fillStyle = sh.dark;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			const bob = Math.sin(now * 4 + ids[k]) * 2;
			ctx.roundRect(xs[k] - r * 1.25, ys[k] - r * 0.3 + bob, r * 0.5, r * 0.9, 5);
			ctx.roundRect(xs[k] + r * 0.75, ys[k] - r * 0.3 - bob, r * 0.5, r * 0.9, 5);
		}
		ctx.fill();
		ctx.fillStyle = sh.base;
		ctx.beginPath();
		for (let k = 0; k < n; k++) {
			ctx.roundRect(xs[k] - r * 0.85, ys[k] - r * 0.9, r * 1.7, r * 1.8, r * 0.5);
		}
		ctx.fill();
		ctx.fillStyle = '#ff7043';
		ctx.beginPath();
		this.eyes(ctx, 4, n, r, -r * 0.35, r * 0.3, 3);
		ctx.fill();
	}

	drawLordPose(ctx, pose, x, y, r, dx) {
		const sheet = this.sprites.get('lord_' + pose.kind);
		const age = pose.t + pose.offset;
		const timedFrame = sheet && Math.min(sheet.frames - 1, Math.floor(age * sheet.fps));
		const slap = pose.kind === 'slap' && (!pose.cast || pose.cast.kind === 'slap') && this.game?.latest()?.fin?.[9] === 0;
		const clasp = pose.heart ? OPEN_CLASP : slap ? SLAP_CLASP : null;
		const heart = sheet && clasp && this.sprites.get('lord_heart');
		if (pose.hammer) {
			if (drawLordHammer(ctx, pose.hammer, x, y, pose.carry)) return true;
		} else if (pose.cast) {
			const socket = clasp?.[timedFrame];
			if (drawMotion(ctx, pose, x, y, socket && heart, socket?.[2])) return true;
		}
		if (!sheet) return false;
		const frame = pose.frame ?? timedFrame;
		const flip = pose.flip ?? (dx < -.3), scale = ART * r / sheet.body;
		blit(ctx, sheet, frame, x, y + r * .85, scale, flip);
		const socket = clasp?.[frame];
		if (heart && socket) {
			const [cx, cy, cell] = socket;
			const offsetX = (cx - sheet.ax) * scale;
			blit(ctx, heart, cell, x + (flip ? -offsetX : offsetX), y + r * .85 + (cy - sheet.ay) * scale, scale, flip);
		}
		return true;
	}

	drawLordGesture(ctx, pose, x, y, r, dx) {
		if (!pose.prev || typeof OffscreenCanvas === 'undefined') return this.drawLordPose(ctx, pose, x, y, r, dx);
		// Blend complete silhouettes at art resolution. Applying alpha to
		// individual joints would show the arms through the body and cloak.
		const layer = this.lordLayer ??= new OffscreenCanvas(384, 384).getContext('2d');
		const mix = this.lordMix ??= new OffscreenCanvas(384, 384).getContext('2d');
		const k = pose.t / GESTURE_BLEND, weight = k * k * (3 - 2 * k);
		mix.clearRect(0, 0, 384, 384);
		for (const p of [pose.prev, pose]) {
			layer.setTransform(2, 0, 0, 2, 192, 192);
			layer.imageSmoothingEnabled = false;
			layer.clearRect(-96, -96, 192, 192);
			if (!this.drawLordPose(layer, p, 0, 0, r, dx)) return this.drawLordPose(ctx, pose, x, y, r, dx);
			mix.globalCompositeOperation = 'lighter';
			mix.globalAlpha = p === pose ? weight : 1 - weight;
			mix.drawImage(layer.canvas, 0, 0);
		}
		ctx.drawImage(mix.canvas, x - 96, y - 96, 192, 192);
		return true;
	}

	// Bosses: windup glow (an attack is coming) under a per-kind figure. Not for the Lord (#42 visual review): in the
	// duel he winds up almost all the time, so the yellow disc read as a permanent golden aura; his windup cue is the thin
	// telegraph-coloured ring of drawBossMarks.
	drawBoss(ctx, x, y, now, ty = BOSS_T, st = 0, id = 0, dx = 0) {
		const def = ENEMIES[ENEMY_TYPES[ty]] || ENEMIES.boss;
		const r = def.r;
		if (st & ST.windup && ty !== BOSS_T) {
			const k = 0.5 + 0.5 * Math.sin(now * 18);
			ctx.fillStyle = `rgba(255,235,59,${0.18 + 0.2 * k})`;
			ctx.beginPath();
			ctx.arc(x, y, r * (1.75 + 0.15 * k), 0, TAU);
			ctx.fill();
			ctx.strokeStyle = `rgba(255,241,118,${0.6 + 0.4 * k})`;
			ctx.lineWidth = 3;
			ctx.stroke();
		}
		let signal = ty === BOSS_T && lordGesture(this.game);
		if (ty === BOSS_T && this.game?.ruleset === 'living' && this.game.latest()?.fin) {
			if (signal?.flip != null) this.lordLeft = signal.flip;
			else if (Math.abs(dx) > .3) this.lordLeft = dx < 0;
			signal ??= { kind: 'idle', cast: { kind: 'idle', t: this.game.teleTm ?? now, duration: Infinity } };
			signal.flip ??= !!this.lordLeft;
		}
		if (signal && this.drawLordGesture(ctx, signal, x, y, r, dx)) return;
		const night = ty === BOSS_T && this.game?.lordNight?.[0];
		const pose = night && this.sprites.get('lord_midnight');
		if (pose) {
			const step = midnightStep(night, pose);
			// Raise once, then hold the gesture on the last pair.
			const frame = step < 2 ? step : 2 + step % 2;
			return blit(ctx, pose, frame, x, y + r * 0.85, ART * r / pose.body, dx < -0.3);
		}
		const s = enemyArt(this.sprites, ENEMY_TYPES[ty]);
		if (s) {
			const f = this.guard && ty === BOSS_T ? 0 : (st & ST.windup) && s.attack ? attackFrame(s, now) : (st & (ST.frozen | ST.root)) ? 0 : walkFrame(s, now, id);
			return blit(ctx, s, f, x, y + r * 0.85, ART * r / (s.body || r), dx < -0.3);
		}
		switch (def.bk) {
			case 'brood': return this.drawBrood(ctx, x, y, r, def.color, now, id);
			case 'ram': return this.drawRam(ctx, x, y, r, def.color);
			case 'gunner': return this.drawGunner(ctx, x, y, r, def.color, now);
			case 'twin':
			case 'half': return this.drawTwin(ctx, x, y, r, def.color, now, def.bk === 'half');
		}
		return this.drawLord(ctx, x, y, now);
	}

	drawBrood(ctx, x, y, r, color, now, id) {
		ctx.save();
		ctx.translate(x, y);
		ctx.strokeStyle = '#4a148c';
		ctx.lineWidth = 5;
		ctx.lineCap = 'round';
		ctx.beginPath();
		for (let i = 0; i < 8; i++) {
			const a = (i / 8) * TAU + 0.2;
			const wig = Math.sin(now * 6 + i * 1.7 + id) * 0.18;
			ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
			ctx.quadraticCurveTo(Math.cos(a + wig) * r * 1.35, Math.sin(a + wig) * r * 1.35 - 6, Math.cos(a + wig * 2) * r * 1.6, Math.sin(a + wig * 2) * r * 1.6);
		}
		ctx.stroke();
		ctx.shadowColor = '#e040fb';
		ctx.shadowBlur = this.lite ? 0 : 18;
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.ellipse(0, 0, r * 0.95, r * 0.8, 0, 0, TAU);
		ctx.fill();
		ctx.shadowBlur = 0;
		ctx.fillStyle = '#ce93d8';
		ctx.beginPath();
		for (let i = 0; i < 5; i++) {
			const a = (i / 5) * TAU + now * 0.5;
			const er = r * (0.14 + 0.03 * Math.sin(now * 5 + i));
			ctx.moveTo(Math.cos(a) * r * 0.5 + er, Math.sin(a) * r * 0.45);
			ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.45, er, 0, TAU);
		}
		ctx.fill();
		ctx.fillStyle = '#ff1744';
		ctx.beginPath();
		for (const [ex, ey] of [[-0.2, -0.15], [0.2, -0.15], [-0.1, 0.05], [0.1, 0.05]]) {
			ctx.moveTo(ex * r + r * 0.08, ey * r);
			ctx.arc(ex * r, ey * r, r * 0.08, 0, TAU);
		}
		ctx.fill();
		ctx.restore();
	}

	drawRam(ctx, x, y, r, color) {
		ctx.save();
		ctx.translate(x, y);
		ctx.fillStyle = 'rgba(141,110,99,0.2)';
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.5, 0, TAU);
		ctx.fill();
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, TAU);
		ctx.fill();
		ctx.fillStyle = shade(color, 0.6);
		ctx.beginPath();
		ctx.ellipse(0, r * 0.35, r * 0.5, r * 0.35, 0, 0, TAU);
		ctx.fill();
		ctx.strokeStyle = '#efebe9';
		ctx.lineWidth = r * 0.28;
		ctx.lineCap = 'round';
		for (const sg of [-1, 1]) {
			ctx.beginPath();
			ctx.moveTo(sg * r * 0.55, -r * 0.55);
			ctx.quadraticCurveTo(sg * r * 1.5, -r * 1.1, sg * r * 1.25, -r * 0.1);
			ctx.stroke();
		}
		ctx.fillStyle = '#ff3d00';
		ctx.beginPath();
		ctx.arc(-r * 0.32, -r * 0.15, r * 0.11, 0, TAU);
		ctx.arc(r * 0.32, -r * 0.15, r * 0.11, 0, TAU);
		ctx.fill();
		ctx.strokeStyle = '#ffd54f';
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.arc(0, r * 0.62, r * 0.16, 0, TAU);
		ctx.stroke();
		ctx.restore();
	}

	drawGunner(ctx, x, y, r, color, now) {
		ctx.save();
		ctx.translate(x, y);
		ctx.fillStyle = '#78909c';
		ctx.strokeStyle = '#37474f';
		ctx.lineWidth = 2;
		[0.55, 0.85, 1.1, 0.85, 0.55].forEach((hgt, i) => {
			const px = (i - 2) * r * 0.36 - r * 0.13;
			ctx.beginPath();
			ctx.rect(px, -r * 0.5 - r * hgt, r * 0.26, r * hgt);
			ctx.fill();
			ctx.stroke();
		});
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.arc(0, 0, r * 0.9, 0, TAU);
		ctx.fill();
		ctx.strokeStyle = '#eceff1';
		ctx.lineWidth = 3;
		ctx.stroke();
		ctx.fillStyle = '#212121';
		ctx.beginPath();
		ctx.ellipse(-r * 0.32, -r * 0.1, r * 0.2, r * 0.24, 0, 0, TAU);
		ctx.ellipse(r * 0.32, -r * 0.1, r * 0.2, r * 0.24, 0, 0, TAU);
		ctx.fill();
		const glow = r * 0.07 * (1 + 0.3 * Math.sin(now * 7));
		ctx.fillStyle = '#80deea';
		ctx.beginPath();
		ctx.arc(-r * 0.32, -r * 0.08, glow, 0, TAU);
		ctx.arc(r * 0.32, -r * 0.08, glow, 0, TAU);
		ctx.fill();
		ctx.fillStyle = '#212121';
		for (let i = -2; i <= 2; i++) ctx.fillRect(i * r * 0.14 - r * 0.04, r * 0.35, r * 0.08, r * 0.2);
		ctx.restore();
	}

	drawTwin(ctx, x, y, r, color, now, half) {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(Math.sin(now * 1.3) * 0.25);
		ctx.fillStyle = 'rgba(38,166,154,0.18)';
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.5, 0, TAU);
		ctx.fill();
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.arc(0, 0, r, Math.PI / 2, Math.PI * 1.5);
		ctx.fill();
		ctx.fillStyle = half ? shade(color, 0.7) : '#263238';
		ctx.beginPath();
		ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
		ctx.fill();
		ctx.strokeStyle = '#e0f2f1';
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.moveTo(0, -r);
		for (let i = 1; i <= 6; i++) ctx.lineTo((i % 2 ? 1 : -1) * r * 0.12, -r + (i / 6) * r * 2);
		ctx.stroke();
		ctx.fillStyle = '#fff';
		ctx.beginPath();
		ctx.arc(-r * 0.42, -r * 0.15, r * 0.13, 0, TAU);
		ctx.fill();
		ctx.fillStyle = '#ff5252';
		ctx.beginPath();
		ctx.arc(r * 0.42, -r * 0.15, r * 0.13, 0, TAU);
		ctx.fill();
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(-r * 0.4, r * 0.3, r * 0.22, 0.2, Math.PI - 0.2);
		ctx.moveTo(r * 0.62, r * 0.45);
		ctx.arc(r * 0.4, r * 0.45, r * 0.22, 0, -Math.PI, true);
		ctx.stroke();
		ctx.restore();
	}

	drawLord(ctx, x, y, now) {
		const r = ENEMIES.boss.r;
		const pulse = 1 + Math.sin(now * 3) * 0.05;
		ctx.save();
		ctx.translate(x, y);
		ctx.fillStyle = 'rgba(211,47,47,0.18)';
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.7 * pulse, 0, TAU);
		ctx.fill();
		// Cloak spikes.
		ctx.fillStyle = '#4a0f12';
		ctx.beginPath();
		const spikes = 14;
		for (let i = 0; i <= spikes * 2; i++) {
			const a = (i / (spikes * 2)) * TAU + now * 0.4;
			const rr = i % 2 ? r * 1.0 : r * 1.35;
			if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
			else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
		}
		ctx.fill();
		ctx.shadowColor = '#ff1744';
		ctx.shadowBlur = this.lite ? 0 : 20;
		ctx.fillStyle = '#d32f2f';
		ctx.beginPath();
		ctx.arc(0, 0, r * 0.85, 0, TAU);
		ctx.fill();
		ctx.shadowBlur = 0;
		// Crown.
		ctx.fillStyle = '#ffd54f';
		ctx.beginPath();
		ctx.moveTo(-r * 0.55, -r * 0.6);
		ctx.lineTo(-r * 0.55, -r * 1.1);
		ctx.lineTo(-r * 0.27, -r * 0.82);
		ctx.lineTo(0, -r * 1.2);
		ctx.lineTo(r * 0.27, -r * 0.82);
		ctx.lineTo(r * 0.55, -r * 1.1);
		ctx.lineTo(r * 0.55, -r * 0.6);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = '#1a0000';
		ctx.beginPath();
		ctx.ellipse(-r * 0.3, -r * 0.1, r * 0.2, r * 0.13, 0.3, 0, TAU);
		ctx.ellipse(r * 0.3, -r * 0.1, r * 0.2, r * 0.13, -0.3, 0, TAU);
		ctx.fill();
		ctx.fillStyle = '#ffeb3b';
		ctx.beginPath();
		ctx.arc(-r * 0.3, -r * 0.1, r * 0.07, 0, TAU);
		ctx.arc(r * 0.3, -r * 0.1, r * 0.07, 0, TAU);
		ctx.fill();
		ctx.restore();
	}

	drawAuras(ctx, game, now) {
		const b = game.view.b;
		for (const row of b.p) {
			const w = visualWeapons(row[P.w]);
			if (!Array.isArray(w) || row[P.st] === 1) continue;
			for (const wl of w) {
				if (!Array.isArray(wl)) continue;
				if (wl[0] === 'aurora') {
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (pos) this.drawAurora(ctx, pos.x, pos.y, duoLevel('aurora', wl[1]).radius * game.areaMul(row[P.pid]), now);
					continue;
				}
				if (wl[0] === 'blizzard') {
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (pos) this.drawBlizzard(ctx, pos.x, pos.y, EVOS.blizzard.levels[0].radius * game.areaMul(row[P.pid]), now);
					continue;
				}
				if (wl[0] === 'whirlwind') {
					// Смерч: a swirling aura (the blades are drawn with the orbits).
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (!pos) continue;
					const L = duoLevel('whirlwind', wl[1]);
					const r = L.radius * game.areaMul(row[P.pid]);
					this.drawWhirl(ctx, pos.x, pos.y, r, game.meta(row[P.pid]).color, now);
					continue;
				}
				if (wl[0] === 'dome') {
					// Купол: the aura is wider while the shield holds a charge (server domeTick).
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (!pos) continue;
					const L = duoLevel('dome', wl[1]);
					const charged = (row[P.ward] | 0) > 0;
					const r = L.radius * (charged ? L.chargeArea : 1) * game.areaMul(row[P.pid]);
					this.drawDome(ctx, pos.x, pos.y, r, charged, game.meta(row[P.pid]).color, now);
					continue;
				}
				if (wl[0] !== 'aura' && wl[0] !== 'tocsin') continue;
				if (row[P.arsenal] && wl[0] === 'aura') continue;
				// v20: an overclock (wl[3]) changes the radius the server hits with.
				const def = wl[0] === 'tocsin' ? EVOS.tocsin.levels[0] : weaponLevel('aura', Math.max(1, Math.min(5, wl[1] | 0)), wl[3] | 0);
				const pos = game.playerPos(row[P.pid], this.tmp);
				if (!pos) continue;
				// Smithy rows carry the full size including the banner, even for allies.
				const r = def.radius * (wl[6] ? wl[6] / 1000 : game.areaMul(row[P.pid]));
				const meta = game.meta(row[P.pid]);
				ctx.fillStyle = meta.color;
				ctx.globalAlpha = 0.08 + Math.sin(now * 3) * 0.03;
				ctx.beginPath();
				ctx.arc(pos.x, pos.y, r, 0, TAU);
				ctx.fill();
				ctx.globalAlpha = 0.35;
				ctx.strokeStyle = meta.color;
				ctx.lineWidth = 2;
				ctx.setLineDash([8, 10]);
				ctx.lineDashOffset = -now * 30;
				ctx.stroke();
				ctx.setLineDash([]);
				ctx.globalAlpha = 1;
			}
		}
	}

	drawWhirl(ctx, x, y, r, color, now) {
		ctx.fillStyle = color;
		ctx.globalAlpha = 0.07;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, TAU);
		ctx.fill();
		ctx.globalAlpha = 0.35;
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		for (let k = 0; k < 3; k++) {
			const a0 = -now * 2.2 + (k * TAU) / 3;
			ctx.beginPath();
			ctx.arc(x, y, r * (0.55 + k * 0.15), a0, a0 + 1.6);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
	}

	drawDome(ctx, x, y, r, charged, color, now) {
		ctx.fillStyle = charged ? '#ffe082' : color;
		ctx.globalAlpha = (charged ? 0.12 : 0.07) + Math.sin(now * 3) * 0.03;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, TAU);
		ctx.fill();
		ctx.globalAlpha = charged ? 0.6 : 0.3;
		ctx.strokeStyle = charged ? '#ffd54f' : color;
		ctx.lineWidth = charged ? 3 : 2;
		if (!charged) ctx.setLineDash([8, 10]);
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.globalAlpha = 1;
	}

	drawOrbits(ctx, game, tm) {
		const b = game.view.b;
		ctx.fillStyle = '#e3f2fd';
		ctx.strokeStyle = 'rgba(144,202,249,0.9)';
		ctx.lineWidth = 2;
		for (const row of b.p) {
			const w = visualWeapons(row[P.w]);
			if (!Array.isArray(w) || row[P.st] === 1) continue;
			for (const wl of w) {
				if (!Array.isArray(wl)) continue;
				if (wl[0] === 'millstones' || wl[0] === 'moonblade') {
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (!pos) continue;
					const area = game.areaMul(row[P.pid]);
					if (wl[0] === 'millstones') this.drawMillstones(ctx, pos.x, pos.y, EVOS.millstones.levels[0], area, tm);
					else this.drawMoonblades(ctx, pos.x, pos.y, EVOS.moonblade.levels[0], area, tm, performance.now() / 1000);
					ctx.fillStyle = '#e3f2fd';
					ctx.strokeStyle = 'rgba(144,202,249,0.9)';
					ctx.lineWidth = 2;
					continue;
				}
				if (wl[0] === 'firewheel' || wl[0] === 'beacon') {
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (!pos) continue;
					const area = game.areaMul(row[P.pid]);
					if (wl[0] === 'firewheel') {
						const L = duoLevel('firewheel', wl[1]);
						this.drawFirewheels(ctx, pos.x, pos.y, L, L.count + Math.max(0, wl[2] | 0), area, tm);
					} else this.drawBeacon(ctx, pos.x, pos.y, EVOS.beacon.levels[0], area, tm, row[P.pid]);
					ctx.fillStyle = '#e3f2fd';
					ctx.strokeStyle = 'rgba(144,202,249,0.9)';
					ctx.lineWidth = 2;
					continue;
				}
				if (wl[0] === 'windmill' || wl[0] === 'orrery') {
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (!pos) continue;
					const area = game.areaMul(row[P.pid]);
					const L = duoLevel(wl[0], wl[1]);
					const count = L.count + Math.max(0, wl[2] | 0);
					if (wl[0] === 'windmill') this.drawWindmill(ctx, pos.x, pos.y, L, count, area, tm, game.meta(row[P.pid]).color);
					else this.drawOrrery(ctx, pos.x, pos.y, L, count, area, tm, wl[3] === undefined ? -1 : wl[3] | 0);
					ctx.fillStyle = '#e3f2fd';
					ctx.strokeStyle = 'rgba(144,202,249,0.9)';
					ctx.lineWidth = 2;
					continue;
				}
				if (wl[0] === 'icefortress') {
					const pos = game.playerPos(row[P.pid], this.tmp);
					if (!pos) continue;
					const L = duoLevel('icefortress', wl[1]);
					const count = L.count + Math.max(0, wl[2] | 0), r = L.radius * game.areaMul(row[P.pid]);
					if (!this.drawMugs(ctx, game.looks?.get(row[P.pid]), pos.x, pos.y, L, count, r, tm))
						this.drawIceBlades(ctx, pos.x, pos.y, L, count, r, tm);
					continue;
				}
				if (wl[0] !== 'orbit' && wl[0] !== 'whirlwind') continue;
				// v28: Смерч draws its blades on the ring like Хоровод.
				const W = wl[0] === 'whirlwind' ? duoLevel('whirlwind', wl[1]) : null;
				const lv = W ? { count: W.count, radius: W.ring, rps: W.rps } : weaponLevel('orbit', Math.max(1, Math.min(5, wl[1] | 0)), wl[3] | 0); // v20: overclocks change radius and speed
				const def = { ...lv, count: lv.count + Math.max(0, wl[2] | 0) }; // + Echo blades
				const pos = game.playerPos(row[P.pid], this.tmp);
				if (!pos) continue;
				const px = pos.x, py = pos.y;
				const r = def.radius * (wl[6] ? wl[6] / 1000 : game.areaMul(row[P.pid]));
				def.smithyOrbit = wl[5];
				if (row[P.arsenal] && wl[0] === 'orbit') continue;
				if (this.drawMugs(ctx, game.looks?.get(row[P.pid]), px, py, def, def.count, r, tm)) continue;
				if (HEROES[game.meta(row[P.pid]).hero]?.orbitSkin === 'hammer') {
					this.drawHammers(ctx, px, py, r, def, tm);
					continue;
				}
				ctx.beginPath();
				for (let i = 0; i < def.count; i++) {
					const a = orbitAngle(tm, def.rps, i, def.count);
					const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r;
					// Blade oriented along the tangent.
					const tx = -Math.sin(a), ty = Math.cos(a);
					const nx = Math.cos(a), ny = Math.sin(a);
					ctx.moveTo(x + tx * 12, y + ty * 12);
					ctx.lineTo(x + nx * 4, y + ny * 4);
					ctx.lineTo(x - tx * 8, y - ty * 8);
					ctx.lineTo(x - nx * 4, y - ny * 4);
					ctx.closePath();
				}
				ctx.fill();
				ctx.stroke();
			}
		}
	}

	// #231 «Ледяная крепость»: Codex ice blades on the Хоровод ring, the edge along the tangent.
	drawIceBlades(ctx, px, py, L, count, r, tm) {
		const blade = this.sprites.ready ? this.sprites.get('duo_iceblade') : null;
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(tm, L.rps, i, count);
			const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r;
			if (blade) {
				ctx.save();
				ctx.translate(x, y);
				ctx.rotate(a + Math.PI / 2);
				blit(ctx, blade, walkFrame(blade, tm, i), 0, 0, ART * 2, false);
				ctx.restore();
			} else {
				ctx.fillStyle = '#e1f5fe';
				ctx.beginPath();
				ctx.arc(x, y, 6, 0, TAU);
				ctx.fill();
			}
		}
	}

	// #231 «Громовые вешки»: a strip sprite tiled along a→b by whole repeats, anchored at its left edge.
	tileStrip(ctx, s, frame, ax, ay, bx, by, scale) {
		const d = Math.hypot(bx - ax, by - ay);
		if (d < 1) return;
		const step = s.cw * scale, n = Math.max(1, Math.round(d / step));
		ctx.save();
		ctx.translate(ax, ay);
		ctx.rotate(Math.atan2(by - ay, bx - ax));
		ctx.scale(d / (n * step), 1);
		for (let i = 0; i < n; i++) blit(ctx, s, frame, i * step, 0, scale, false);
		ctx.restore();
	}

	drawPoles(ctx, game, now) {
		const b = game.view.b;
		const pol = b?.pol;
		if (!pol?.length) return;
		const rod = this.sprites.ready ? this.sprites.get('duo_rod') : null;
		const arc = this.sprites.ready ? this.sprites.get('duo_arc') : null;
		const at = new Map();
		for (const p of pol) at.set(p[0], { x: +p[2], y: +p[3] });
		const node = (ref, out) => ref > 0 ? at.get(ref) : game.playerPos(-ref, out);
		const pa = this.tmp2 ??= { x: 0, y: 0 }, pb = this.tmp3 ??= { x: 0, y: 0 };
		for (const [, ra, rb] of b.pla ?? []) {
			const A = node(ra, pa), B = A && node(rb, pb);
			if (!A || !B) continue;
			// Arcs start at the rod tip, at a hero's chest.
			const ay = A.y - (ra > 0 ? 54 : 10), by = B.y - (rb > 0 ? 54 : 10);
			if (arc) this.tileStrip(ctx, arc, Math.floor(now * arc.fps + ra * 0.37) % arc.frames, A.x, ay, B.x, by, ART * 2.4);
			else {
				ctx.strokeStyle = 'rgba(179,229,252,0.9)';
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(A.x, ay);
				ctx.lineTo(B.x, by);
				ctx.stroke();
			}
		}
		for (const p of pol) {
			const x = +p[2], y = +p[3], left = +p[4] - game.view.tm;
			if (left < 1.2 && Math.floor(now * 8) % 2) continue; // a fading rod blinks
			if (rod) blit(ctx, rod, walkFrame(rod, now, p[0]), x, y, ART * 2, false);
			else {
				ctx.strokeStyle = '#b0bec5';
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.moveTo(x, y);
				ctx.lineTo(x, y - 30);
				ctx.stroke();
			}
		}
	}

	drawDuoFx(ctx, game, now) {
		if (!game.duoFx?.length) return;
		const sp = this.sprites.ready ? this.sprites : null;
		const pa = this.tmp2 ??= { x: 0, y: 0 }, pb = this.tmp3 ??= { x: 0, y: 0 };
		for (const f of game.duoFx) {
			if (f.kind === 'hook') {
				const h = game.playerPos(f.pid, pa), e = h && game.enemyPos(f.eid, pb);
				if (!h || !e) continue;
				// Out: the hook flies from the hero to the enemy. Back: it stays on the enemy that the chain drags.
				const k = Math.min(1, f.t / f.fly);
				const x = h.x + (e.x - h.x) * k, y = h.y + (e.y - h.y) * k;
				const chain = sp?.get('duo_hookchain'), hook = sp?.get('duo_hook');
				if (chain) this.tileStrip(ctx, chain, Math.floor(now * 8) % 2, h.x, h.y, x, y, ART * 1.5);
				else {
					ctx.strokeStyle = 'rgba(176,190,197,0.9)';
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.moveTo(h.x, h.y);
					ctx.lineTo(x, y);
					ctx.stroke();
				}
				if (hook) {
					ctx.save();
					ctx.translate(x, y);
					ctx.rotate(Math.atan2(e.y - h.y, e.x - h.x));
					blit(ctx, hook, Math.floor(now * hook.fps) % hook.frames, 0, 0, ART * 1.2, false);
					ctx.restore();
				}
			} else if (f.kind === 'icesh') {
				const sh = sp?.get('duo_iceshards');
				if (sh) blit(ctx, sh, Math.min(sh.frames - 1, Math.floor(f.t / f.life * sh.frames)), f.x, f.y, ART * (f.big ? 1.5 : 1.1), false);
			} else if (f.kind === 'cut') {
				const cut = sp?.get('duo_dashcut');
				ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
				if (cut) this.tileStrip(ctx, cut, Math.min(cut.frames - 1, Math.floor(f.t / f.life * cut.frames)), f.x0, f.y0, f.x1, f.y1, ART * 2); // the corridor is 44 wide
				else {
					ctx.strokeStyle = 'rgba(255,171,64,0.9)';
					ctx.lineWidth = 10;
					ctx.beginPath();
					ctx.moveTo(f.x0, f.y0);
					ctx.lineTo(f.x1, f.y1);
					ctx.stroke();
				}
				ctx.globalAlpha = 1;
			}
		}
	}

	drawHammers(ctx, px, py, radius, def, tm) {
		ctx.save();
		for (let i = 0; i < def.count; i++) {
			const a = orbitAngle(tm, def.rps, i, def.count);
			const r = smithyOrbitRadius(tm, def.rps, i, radius, def.smithyOrbit);
			const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r;
			ctx.save();
			ctx.translate(x, y);
			// Handle points to the hero, head trails along the tangent.
			ctx.rotate(a + tm * 6);
			ctx.strokeStyle = '#6d4c41';
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.moveTo(-11, 0);
			ctx.lineTo(5, 0);
			ctx.stroke();
			ctx.fillStyle = '#b0bec5';
			ctx.strokeStyle = 'rgba(0,0,0,0.7)';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.rect(3, -7, 9, 14);
			ctx.fill();
			ctx.stroke();
			ctx.fillStyle = '#eceff1';
			ctx.fillRect(10, -7, 2, 14);
			ctx.restore();
		}
		ctx.restore();
		ctx.fillStyle = '#e3f2fd';
		ctx.strokeStyle = 'rgba(144,202,249,0.9)';
		ctx.lineWidth = 2;
	}

	drawProjectiles(ctx, game, now) {
		if (!game.shots.size) return;
		const shots = [];
		for (const s of game.shots.values()) if (s.show && !s.ricochet && this.visible(s.x, s.y)) shots.push(s);
		if (!shots.length) return;
		// v20 «Шаровая молния»: a big crackling ball under the usual spark.
		for (const s of shots) {
			if (!s.big) continue;
			const g = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, 26);
			g.addColorStop(0, 'rgba(255,255,255,0.95)');
			g.addColorStop(0.45, 'rgba(206,147,216,0.75)');
			g.addColorStop(1, 'rgba(126,87,194,0)');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(s.x, s.y, 26, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = 'rgba(225,190,231,0.9)';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			for (let k = 0; k < 4; k++) {
				const a = now * 9 + k * 1.57 + s.st * 3;
				ctx.moveTo(s.x + Math.cos(a) * 6, s.y + Math.sin(a) * 6);
				ctx.lineTo(s.x + Math.cos(a + 0.5) * 17, s.y + Math.sin(a + 0.5) * 17);
			}
			ctx.stroke();
		}
		if (this.drawShotSprites(ctx, shots, now)) return;
		this.drawSickles(ctx, shots, now);
		this.drawIceDiscs(ctx, shots, now);
		this.drawSpears(ctx, shots);
		const dirOf = (s) => {
			const v = Math.hypot(s.vx, s.vy) || 1;
			return [s.vx / v, s.vy / v];
		};
		// Motion trails make fast projectiles readable.
		ctx.lineCap = 'round';
		for (const [kind, color, len, width] of this.lite ? [] : [[0, 'rgba(206,147,216,0.45)', 26, 6], [1, 'rgba(236,239,241,0.35)', 22, 3]]) {
			ctx.strokeStyle = color;
			ctx.lineWidth = width;
			ctx.beginPath();
			for (const s of shots) {
				if (s.kind !== kind) continue;
				const [c, n] = dirOf(s);
				ctx.moveTo(s.x - c * len, s.y - n * len);
				ctx.lineTo(s.x, s.y);
			}
			ctx.stroke();
		}
		ctx.lineCap = 'butt';
		// Bolts: glow + core.
		ctx.fillStyle = 'rgba(206,147,216,0.35)';
		ctx.beginPath();
		for (const s of shots) {
			if (s.kind !== 0) continue;
			ctx.moveTo(s.x + 12, s.y);
			ctx.arc(s.x, s.y, 12, 0, TAU);
		}
		ctx.fill();
		ctx.fillStyle = '#f8eefa';
		ctx.beginPath();
		for (const s of shots) {
			if (s.kind !== 0) continue;
			const [c, n] = dirOf(s);
			ctx.moveTo(s.x + c * 9, s.y + n * 9);
			ctx.lineTo(s.x - n * 5, s.y + c * 5);
			ctx.lineTo(s.x - c * 11, s.y - n * 11);
			ctx.lineTo(s.x + n * 5, s.y - c * 5);
			ctx.closePath();
		}
		ctx.fill();
		// Knives.
		ctx.fillStyle = '#eceff1';
		ctx.strokeStyle = '#546e7a';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		for (const s of shots) {
			if (s.kind !== 1) continue;
			const [c, n] = dirOf(s);
			ctx.moveTo(s.x + c * 13, s.y + n * 13);
			ctx.lineTo(s.x - n * 3.5, s.y + c * 3.5);
			ctx.lineTo(s.x - c * 10, s.y - n * 10);
			ctx.lineTo(s.x + n * 3.5, s.y - c * 3.5);
			ctx.closePath();
		}
		ctx.fill();
		ctx.stroke();
	}

	// Sprite at x,y rotated by ang around its anchor; resets to the world transform afterwards via endRot().
	rotBlit(ctx, s, f, x, y, ang, scale, row = 0) {
		const k = this.k, c = Math.cos(ang) * k, n = Math.sin(ang) * k;
		ctx.setTransform(c, n, -n, c, this.ox + k * x, this.oy + k * y);
		ctx.drawImage(s.img, f * s.cw, row * s.ch, s.cw, s.ch, -s.ax * scale, -s.ay * scale, s.cw * scale, s.ch * scale);
	}

	endRot(ctx) {
		ctx.setTransform(this.k, 0, 0, this.k, this.ox, this.oy);
	}

	skinRow(look) {
		if (!look) return 0;
		if (look.facet !== 'dawn') return look.row;
		this.motionQuery ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
		return look.row + (this.motionQuery?.matches ? 0 : Math.floor(performance.now() / 500) % 2);
	}

	drawMugs(ctx, look, px, py, def, count, radius, tm) {
		if (look?.attack !== 'orbit') return false;
		const sh = this.sprites.get(look.sheet);
		if (!sh) return false;
		const row = this.skinRow(look);
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(tm, def.rps, i, count);
			const r = smithyOrbitRadius(tm, def.rps, i, radius, def.smithyOrbit);
			this.rotBlit(ctx, sh, walkFrame(sh, tm, i), px + Math.cos(a) * r, py + Math.sin(a) * r, a + Math.PI / 2, 0.8, row);
		}
		this.endRot(ctx);
		return true;
	}

	drawShotSprites(ctx, shots, now) {
		const sp = this.sprites;
		if (!sp.ready) return false;
		const sheets = PROJECTILE_KINDS.map((k) => sp.get(k));
		if (sheets.some((x) => !x)) return false;
		// Motion trails keep fast projectiles readable.
		ctx.lineCap = 'round';
		for (const [kind, color, len, width] of this.lite ? [] : [[0, 'rgba(206,147,216,0.45)', 26, 6], [1, 'rgba(236,239,241,0.35)', 22, 3], [SPEAR_K, 'rgba(255,224,178,0.35)', 60, 7]]) {
			ctx.strokeStyle = color;
			ctx.lineWidth = width;
			ctx.beginPath();
			for (const s of shots) {
				if (s.kind !== kind) continue;
				const v = Math.hypot(s.vx, s.vy) || 1;
				ctx.moveTo(s.x - s.vx / v * len, s.y - s.vy / v * len);
				ctx.lineTo(s.x, s.y);
			}
			ctx.stroke();
		}
		ctx.lineCap = 'butt';
		for (const s of shots) {
			const skin = s.look && sp.get(s.look.sheet);
			const sh = skin || sheets[s.kind];
			if (!sh) continue;
			const id = PROJECTILE_KINDS[s.kind];
			const ang = s.kind === SICKLE_K ? now * 16 + s.st * 7 : s.kind === ICEDISC_K ? now * 14 + s.st * 5 : Math.atan2(s.vy, s.vx);
			ctx.globalAlpha = this.squad?.loud(s.by) ?? 1;
			this.rotBlit(ctx, sh, walkFrame(sh, now, (s.st * 997) | 0), s.x, s.y, ang, PROJ_ART[id] ?? 1, skin ? this.skinRow(s.look) : 0);
		}
		ctx.globalAlpha = 1;
		this.endRot(ctx);
		return true;
	}

	drawSickles(ctx, shots, now) {
		ctx.fillStyle = '#eceff1';
		ctx.strokeStyle = 'rgba(176,190,197,0.9)';
		ctx.lineWidth = 1.5;
		for (const s of shots) {
			if (s.kind !== SICKLE_K) continue;
			const a = now * 16 + s.st * 7;
			ctx.save();
			ctx.translate(s.x, s.y);
			ctx.rotate(a);
			ctx.globalAlpha = 0.25;
			ctx.beginPath();
			ctx.arc(0, 0, 17, 0, TAU);
			ctx.fill();
			ctx.globalAlpha = 1;
			ctx.beginPath();
			ctx.arc(0, 0, 14, -1.9, 1.9);
			ctx.arc(5, 0, 10, 1.7, -1.7, true);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}
	}

	// Spitter: green sac on stubby legs, swells and glows while winding up a shot.
	drawSpitters(ctx, n, now) {
		if (!n) return;
		const sh = this.shades.spitter, r = ENEMIES.spitter.r;
		const xs = this.ex[SPITTER_T], ys = this.ey[SPITTER_T], ids = this.eid[SPITTER_T], st = this.est[SPITTER_T], dx = this.edx[SPITTER_T];
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			const wind = (st[k] & ST.windup) !== 0;
			const sw = wind ? 1.18 + Math.sin(now * 40) * 0.04 : 1 + Math.sin(now * 3 + ids[k]) * 0.04;
			if (wind) {
				ctx.fillStyle = 'rgba(178,255,89,0.35)';
				ctx.beginPath();
				ctx.arc(x, y, r * 1.9, 0, TAU);
				ctx.fill();
			}
			ctx.fillStyle = sh.dark;
			ctx.beginPath();
			ctx.ellipse(x - r * 0.5, y + r * 0.75, r * 0.25, r * 0.18, 0, 0, TAU);
			ctx.ellipse(x + r * 0.5, y + r * 0.75, r * 0.25, r * 0.18, 0, 0, TAU);
			ctx.fill();
			ctx.fillStyle = sh.base;
			ctx.beginPath();
			ctx.ellipse(x, y, r * sw, r * 0.9 * sw, 0, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = sh.dark;
			ctx.lineWidth = 1.5;
			ctx.stroke();
			// Mouth points to the side it moves.
			const side = dx[k] < -0.3 ? -1 : 1;
			ctx.fillStyle = wind ? '#ccff90' : '#33691e';
			ctx.beginPath();
			ctx.ellipse(x + side * r * 0.55, y + r * 0.1, r * 0.3, r * 0.38 * (wind ? 1.3 : 1), 0, 0, TAU);
			ctx.fill();
			ctx.fillStyle = '#1b2a0d';
			ctx.beginPath();
			ctx.arc(x - side * r * 0.1, y - r * 0.35, 2.2, 0, TAU);
			ctx.arc(x + side * r * 0.25, y - r * 0.4, 2.2, 0, TAU);
			ctx.fill();
		}
	}

	// Bloater: pink balloon that swells and flashes red once its fuse is lit.
	drawBloaters(ctx, n, now) {
		if (!n) return;
		const sh = this.shades.bloater, r = ENEMIES.bloater.r;
		const xs = this.ex[BLOATER_T], ys = this.ey[BLOATER_T], ids = this.eid[BLOATER_T], st = this.est[BLOATER_T];
		for (let k = 0; k < n; k++) {
			const x = xs[k], y = ys[k];
			const fuse = (st[k] & ST.windup) !== 0;
			const sw = fuse ? 1.25 + Math.sin(now * 35) * 0.08 : 1 + Math.sin(now * 5 + ids[k]) * 0.05;
			ctx.fillStyle = fuse && Math.sin(now * 30) > 0 ? '#ff5252' : sh.base;
			ctx.beginPath();
			ctx.arc(x, y - 2, r * sw, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = sh.dark;
			ctx.lineWidth = 1.5;
			ctx.stroke();
			ctx.fillStyle = 'rgba(255,255,255,0.45)';
			ctx.beginPath();
			ctx.ellipse(x - r * 0.35 * sw, y - r * 0.45 * sw, r * 0.25, r * 0.15, -0.6, 0, TAU);
			ctx.fill();
			ctx.fillStyle = sh.dark;
			ctx.beginPath();
			ctx.arc(x - r * 0.3, y, 1.8, 0, TAU);
			ctx.arc(x + r * 0.3, y, 1.8, 0, TAU);
			ctx.arc(x + r * 0.1, y + r * 0.6 * sw, 2.5, 0, TAU);
			ctx.fill();
		}
	}

	// Breakable props: deterministic per tile (same function as the server), minus broken ones.
	drawProps(ctx, game, now) {
		const tx0 = Math.floor((this.vx0 - 40) / BREAK_TILE), tx1 = Math.floor((this.vx1 + 40) / BREAK_TILE);
		const ty0 = Math.floor((this.vy0 - 40) / BREAK_TILE), ty1 = Math.floor((this.vy1 + 40) / BREAK_TILE);
		for (let tx = tx0; tx <= tx1; tx++) {
			for (let ty = ty0; ty <= ty1; ty++) {
				const b = breakableAt(tx, ty);
				if (!b) continue;
				const broken = game.broken.has(tx * 100003 + ty);
				const s = this.sprites?.ready ? this.sprites.get(PROP_ART[b.kind]) : null;
				if (s) drawPropSprite(ctx, s, b, broken, now);
				else if (!broken) drawProp(ctx, b, now);
			}
		}
	}

	drawWarns(ctx, game, now) {
		this.drawSpokes(ctx, game, now, false);
		this.drawWaltz(ctx, game, now, false);
		for (const l of game.blines) {
			const k = Math.min(1, l.t / l.life);
			const dx = l.x2 - l.x1, dy = l.y2 - l.y1, len = Math.hypot(dx, dy) || 1;
			ctx.save();
			ctx.translate(l.x1, l.y1);
			ctx.rotate(Math.atan2(dy, dx));
			ctx.fillStyle = `rgba(239,83,80,${0.12 + 0.2 * k})`;
			ctx.fillRect(0, -l.w / 2, len, l.w);
			ctx.fillStyle = 'rgba(255,82,82,0.35)';
			if (!l.cast || l.cast === 'steps') ctx.fillRect(0, -l.w / 2, len * k, l.w);
			ctx.strokeStyle = 'rgba(255,82,82,0.9)';
			ctx.lineWidth = 2;
			ctx.setLineDash([10, 6]);
			ctx.lineDashOffset = -now * 60;
			ctx.strokeRect(0, -l.w / 2, len, l.w);
			ctx.setLineDash([]);
			ctx.restore();
		}
		for (const w of game.warns) {
			const k = Math.min(1, w.t / w.life);
			ctx.fillStyle = `rgba(239,83,80,${0.1 + 0.25 * k})`;
			ctx.strokeStyle = 'rgba(255,82,82,0.9)';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(w.x, w.y, w.r, 0, TAU);
			ctx.fill();
			ctx.setLineDash([7, 5]);
			ctx.lineDashOffset = -now * 40;
			ctx.stroke();
			ctx.setLineDash([]);
			if (w.cast) continue;
			ctx.beginPath();
			ctx.arc(w.x, w.y, w.r * k, 0, TAU);
			ctx.stroke();
		}
	}

	// Telegraph edges once more over the horde (Issue #42): the tinted area stays under the bodies, while the border
	// and the filling progress stay readable in a dense crowd. Heroes are drawn after, so they are never hidden.
	drawWarnEdges(ctx, game, now) {
		this.drawSpokes(ctx, game, now, true);
		this.drawWaltz(ctx, game, now, true);
		if (!game.blines.length && !game.warns.length) return;
		ctx.lineWidth = this.lordFrame ? Math.max(3, 2.6 / this.zoom) : 3;
		ctx.strokeStyle = 'rgba(20,0,0,0.55)';
		this.warnEdgePaths(ctx, game);
		ctx.stroke();
		ctx.lineWidth = this.lordFrame ? Math.max(2, 1.55 / this.zoom) : 2;
		ctx.strokeStyle = 'rgba(255,138,128,0.95)';
		ctx.setLineDash([10, 6]);
		ctx.lineDashOffset = -now * 50;
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.beginPath();
		for (const w of game.warns) {
			if (w.cast) continue;
			const r = w.r * Math.min(1, w.t / w.life);
			ctx.moveTo(w.x + r, w.y);
			ctx.arc(w.x, w.y, r, 0, TAU);
		}
		ctx.stroke();
	}

	// The whole capsule is dangerous at once. The closing shields never
	// shorten it, even if the sheet has not arrived yet.
	drawGuardWarning(ctx, { ax, ay, bx, by, r, tick }, edges) {
		const angle = Math.atan2(by - ay, bx - ax), normal = angle + Math.PI / 2;
		ctx.beginPath();
		ctx.arc(ax, ay, r, normal, normal + Math.PI);
		ctx.arc(bx, by, r, normal + Math.PI, normal + TAU);
		ctx.closePath();
		if (!edges) {
			ctx.fillStyle = 'rgba(255,60,55,' + (0.18 + 0.25 * tick / 36) + ')';
			ctx.fill();
			return;
		}
		ctx.strokeStyle = '#290d18';
		ctx.lineWidth = 6;
		ctx.stroke();
		ctx.strokeStyle = tick < 30 ? '#ff7770' : '#ffded1';
		ctx.lineWidth = 3;
		ctx.stroke();
	}

	drawGuards(ctx, { ax, ay, bx, by, tick }) {
		const s = this.sprites?.get('lord_guard');
		if (!s || tick >= 45) return;
		const frame = tick < 5 ? 0 : tick < 20 ? 1 : tick < 30 ? 2 : tick < 36 ? 3 : tick < 41 ? 4 : 5;
		const x = (ax + bx) / 2, y = (ay + by) / 2;
		const leftA = ax < bx || (ax === bx && ay < by);
		const t = Math.min(1, Math.max(0, (tick - 29) / 6));
		// 2 art pixels per world unit. Register [48,48] on the axis, feet at [48,90].
		const dx = (x - (leftA ? ax : bx)) * (1 - t) + (tick < 36 ? 30 : 20) * t;
		const dy = (y - (leftA ? ay : by)) * (1 - t);
		// On narrow screens an end can sit behind the audio controls or team marks.
		// Only fade the backdrop. Keep both hit targets, symbols and focus rings fixed.
		if (typeof document !== 'undefined') {
			this.guardButtons ??= document.querySelectorAll('#snd .snd-btn, #hud-marks .hud-mark');
			for (const b of this.guardButtons) {
				const box = b.getBoundingClientRect(), margin = 24 * this.zoom;
				const overlaps = sign => {
					const px = (this.ox + (x + sign * dx) * this.k) / this.dpr;
					const py = (this.oy + (y + sign * dy) * this.k) / this.dpr;
					return px + margin >= box.left && px - margin <= box.right && py + margin >= box.top && py - margin <= box.bottom;
				};
				b.classList.toggle('over-guard', overlaps(-1) || overlaps(1));
			}
		}
		blit(ctx, s, frame, x - dx, y - dy + 21, 0.5, false);
		blit(ctx, s, frame, x + dx, y + dy + 21, 0.5, true);
	}

	// #208 «Полночный вальс» telegraphs. Under the bodies (edges = false) a tinted area; over them (edges = true) a dark
	// underline, a bright running edge and the fill of the windup, as drawWarns/drawWarnEdges do for circles and lanes.
	// Red is «it hits here», the light islands of Midnight are drawn gold in drawMidnight.
	drawWaltz(ctx, game, now, edges) {
		if (this.guard?.tick < 36) this.drawGuardWarning(ctx, this.guard, edges);
		const bands = game.lordBands, cones = game.lordCones, whirls = game.lordWhirls, darks = game.lordDarks;
		if (!bands?.length && !cones?.length && !whirls?.length && !darks?.length) return;
		if (!edges) {
			// Darkness pools of «Клещи» (#208): the pixel strip `lord_dark` from the atlas (Codex, #218) — its rim is the
			// bite's edge (r); the last 0.8 s it blinks before it dries up. Without the atlas only the edge is drawn (UI).
			const pool = darks.length && this.sprites?.ready ? this.sprites.get('lord_dark') : null;
			for (const z of darks) {
				const left = z.life - z.t;
				if (game.ruleset !== 'living' && left < 0.8 && Math.floor(left * 8) % 2) continue;
				if (pool) {
					blit(ctx, pool, Math.floor(now * pool.fps + z.x * 0.013) % pool.frames, z.x, z.y, z.r / (pool.body || z.r), false); // its rim (body art px) on r
					continue;
				}
				ctx.beginPath();
				ctx.arc(z.x, z.y, z.r, 0, TAU);
				ctx.lineWidth = 2;
				ctx.strokeStyle = 'rgba(179,136,255,0.8)';
				ctx.setLineDash([5, 7]);
				ctx.lineDashOffset = now * 20;
				ctx.stroke();
				ctx.setLineDash([]);
			}
			for (const b of bands) {
				const k = Math.min(1, b.t / b.life);
				ctx.fillStyle = `rgba(239,83,80,${(0.1 + 0.22 * k).toFixed(2)})`;
				ctx.beginPath();
				ctx.arc(b.x, b.y, b.r1, 0, TAU);
				ctx.moveTo(b.x + b.r0, b.y);
				ctx.arc(b.x, b.y, b.r0, 0, TAU, true);
				ctx.fill('evenodd');
			}
			for (const c of cones) {
				const k = Math.min(1, c.t / c.life);
				ctx.fillStyle = `rgba(239,83,80,${(0.1 + 0.22 * k).toFixed(2)})`;
				ctx.beginPath();
				ctx.moveTo(c.x, c.y);
				ctx.arc(c.x, c.y, c.r, c.a - c.half, c.a + c.half);
				ctx.closePath();
				ctx.fill();
			}
			for (const w of whirls) this.whirlPath(ctx, w), ctx.lineWidth = 16, ctx.strokeStyle = `rgba(179,136,255,${(0.1 + 0.2 * Math.min(1, w.t / w.life)).toFixed(2)})`, ctx.stroke();
			return;
		}
		const edge = (path, k) => {
			path();
			ctx.lineWidth = 4;
			ctx.strokeStyle = 'rgba(20,0,0,0.55)';
			ctx.stroke();
			ctx.lineWidth = 2;
			ctx.strokeStyle = 'rgba(255,138,128,0.95)';
			ctx.setLineDash([10, 6]);
			ctx.lineDashOffset = -now * 50;
			ctx.stroke();
			ctx.setLineDash([]);
		};
		for (const b of bands) {
			const k = Math.min(1, b.t / b.life);
			edge(() => { ctx.beginPath(); ctx.arc(b.x, b.y, b.r1, 0, TAU); ctx.moveTo(b.x + b.r0, b.y); ctx.arc(b.x, b.y, b.r0, 0, TAU); }, k);
			if (b.cast) continue;
			// The wave runs in from the outer edge to the safe middle; the safe middle's rim is bright from inside.
			ctx.beginPath();
			ctx.arc(b.x, b.y, b.r1 - (b.r1 - b.r0) * k, 0, TAU);
			ctx.lineWidth = 2;
			ctx.strokeStyle = 'rgba(255,82,82,0.9)';
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(b.x, b.y, b.r0 - 3, 0, TAU);
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(255,224,130,0.9)';
			ctx.stroke();
		}
		for (const c of cones) {
			const k = Math.min(1, c.t / c.life);
			edge(() => { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, c.r, c.a - c.half, c.a + c.half); ctx.closePath(); }, k);
			if (c.cast) continue;
			ctx.beginPath();
			ctx.arc(c.x, c.y, Math.max(1, c.r * k), c.a - c.half, c.a + c.half);
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(255,82,82,0.9)';
			ctx.stroke();
		}
		for (const w of whirls) {
			edge(() => this.whirlPath(ctx, w), 0);
			ctx.lineWidth = 2;
			ctx.strokeStyle = 'rgba(206,147,216,0.95)';
			ctx.stroke();
		}
	}

	// #208 wave 2 «Вальс на всех» around the heroes: the teeth of «Капкан» (a grey windup: not red — it catches, it does
	// not hit), the caught (the atlas trap under him, a progress ring, «A ⇄ D» and the chain icon under him — #295: over
	// him they lay on his name and, on 568×320, under the low «Капкан!» banner), «Цепь» between two heroes
	// (atlas links, cracked when too far), «Метка» (a ring of its burst around the marked one), «Рассветная метка» pips.
	drawWaltzHeroes(ctx, game, now) {
		const traps = game.lordTraps, chains = game.lordChains, marks = game.lordMarks, snap = game.latest?.();
		if (!traps?.length && !chains?.length && !marks?.length && !snap?.trap && !snap?.dawn) return;
		const sp = this.sprites?.ready ? this.sprites : null, pos = this.tmpW ??= { x: 0, y: 0 }, pos2 = this.tmpW2 ??= { x: 0, y: 0 };
		for (const t of traps ?? []) {
			const k = Math.min(1, t.t / t.life);
			ctx.beginPath();
			ctx.arc(t.x, t.y, t.r, 0, TAU);
			ctx.fillStyle = `rgba(144,164,174,${(0.12 + 0.18 * k).toFixed(2)})`;
			ctx.fill();
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(20,20,30,0.6)';
			ctx.stroke();
			ctx.lineWidth = 2;
			ctx.strokeStyle = 'rgba(207,216,220,0.95)';
			ctx.stroke();
			// The teeth close in towards the middle as the windup fills.
			ctx.beginPath();
			const inner = t.r * (1 - 0.75 * k);
			for (let i = 0; i < 12; i++) {
				const a = (i / 12) * TAU;
				ctx.moveTo(t.x + Math.cos(a) * t.r, t.y + Math.sin(a) * t.r);
				ctx.lineTo(t.x + Math.cos(a + 0.13) * inner, t.y + Math.sin(a + 0.13) * inner);
			}
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(207,216,220,0.9)';
			ctx.stroke();
		}
		for (const c of chains ?? []) {
			const a = game.playerPos(c.a, pos), b = a && game.playerPos(c.b, pos2);
			if (!a || !b) continue;
			const d = Math.hypot(b.x - a.x, b.y - a.y), far = d > c.max, ang = Math.atan2(b.y - a.y, b.x - a.x);
			const link = sp?.get('lord_chain');
			if (link) {
				const step = link.cw * 0.5, n = Math.max(1, Math.floor(d / step));
				for (let i = 0; i <= n; i++) {
					ctx.save();
					ctx.translate(a.x + (b.x - a.x) * (i / n), a.y + (b.y - a.y) * (i / n));
					ctx.rotate(ang);
					blit(ctx, link, far ? 1 : 0, 0, 0, ART, false);
					ctx.restore();
				}
			} else {
				ctx.beginPath();
				ctx.moveTo(a.x, a.y);
				ctx.lineTo(b.x, b.y);
				ctx.lineWidth = 4;
				ctx.strokeStyle = far ? 'rgba(255,138,128,0.9)' : 'rgba(176,190,197,0.9)';
				ctx.setLineDash([8, 6]);
				ctx.stroke();
				ctx.setLineDash([]);
			}
			// The countdown: a ring at each end; red while they are too far apart.
			const k = Math.min(1, c.t / c.life);
			for (const p of [a, b]) {
				ctx.beginPath();
				ctx.arc(p.x, p.y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * k);
				ctx.lineWidth = 3;
				ctx.strokeStyle = far ? 'rgba(255,82,82,0.95)' : 'rgba(207,216,220,0.95)';
				ctx.stroke();
			}
		}
		for (const m of marks ?? []) {
			const p = game.playerPos(m.pid, pos);
			if (!p) continue;
			const k = Math.min(1, m.t / m.life);
			ctx.beginPath();
			ctx.arc(p.x, p.y, m.r, 0, TAU);
			ctx.fillStyle = `rgba(239,83,80,${(0.08 + 0.17 * k).toFixed(2)})`;
			ctx.fill();
			ctx.lineWidth = 2;
			ctx.strokeStyle = 'rgba(255,82,82,0.9)';
			ctx.setLineDash([10, 6]);
			ctx.lineDashOffset = -now * 50;
			ctx.stroke();
			ctx.setLineDash([]);
			ctx.beginPath();
			ctx.arc(p.x, p.y, m.r * k, 0, TAU);
			ctx.stroke();
		}
		for (const row of snap?.trap ?? []) {
			const pid = row[0] | 0, x = +row[1], y = +row[2], t = game.trapOf(pid);
			const trap = sp?.get('lord_trap');
			if (trap) blit(ctx, trap, 3, x, y + 6, ART, false);
			const k = t && t.need ? Math.min(1, t.done / t.need) : 0;
			ctx.beginPath();
			ctx.arc(x, y, 30, 0, TAU);
			ctx.lineWidth = 5;
			ctx.strokeStyle = 'rgba(20,20,30,0.6)';
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * k);
			ctx.lineWidth = 4;
			ctx.strokeStyle = 'rgba(255,204,128,0.95)';
			ctx.stroke();
			const icon = sp?.get('lord_chain_icon'), mine = pid === game.me;
			const text = globalThis.matchMedia?.('(hover: none)')?.matches ? '◀ тапайте ▶' : 'A ⇄ D';
			if (mine) ctx.font = 'bold 16px sans-serif';
			const dy = mine ? this.trapHintShift(x, y, ctx.measureText(text)?.width ?? 0, icon) : 0;
			if (icon) blit(ctx, icon, 0, x, y + WALTZ_CHAIN_DY + dy, ART * 1.4, false);
			if (mine) {
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.lineWidth = 4;
				ctx.strokeStyle = 'rgba(0,0,0,0.75)';
				ctx.strokeText(text, x, y + WALTZ_HINT_DY + dy);
				ctx.fillStyle = '#ffe0b2';
				ctx.fillText(text, x, y + WALTZ_HINT_DY + dy);
			}
		}
		// «Рассветная метка»: 1–3 gold pips over the hero — above the name (#292: they used to sit on it).
		for (const d of snap?.dawn ?? []) {
			const p = game.playerPos(d[0] | 0, pos);
			if (!p) continue;
			for (let i = 0; i < (d[1] | 0); i++) {
				ctx.beginPath();
				ctx.arc(p.x + (i - ((d[1] | 0) - 1) / 2) * 12, p.y - 56, 4.5, 0, TAU);
				ctx.fillStyle = '#ffe082';
				ctx.fill();
				ctx.lineWidth = 1.5;
				ctx.strokeStyle = 'rgba(40,20,0,0.8)';
				ctx.stroke();
			}
		}
	}

	// #324: the tug hint and the chain icon under the caught hero (`tw` the hint's width, world units) slide down past
	// the HUD that lies over them (the support line, the left column; boxes of the arrow box, measured twice a second).
	// Their screen box is this.trapHint: the phone toasts under the hero stand below it (ui.js placeToasts). The world
	// shift is returned; with no free spot above the bottom buttons they stay where they were.
	trapHintShift(x, y, tw, icon) {
		const z = this.zoom, s = this.toScreen(x, y, this.tmpHint ??= { x: 0, y: 0 }), k = ART * 1.4;
		const hw = Math.max(tw / 2 + 2, icon ? Math.max(icon.ax, icon.cw - icon.ax) * k : 0) * z;
		const top = Math.min(WALTZ_HINT_DY - 11, icon ? WALTZ_CHAIN_DY - icon.ay * k : Infinity) * z;
		const bottom = Math.max(WALTZ_HINT_DY + 11, icon ? WALTZ_CHAIN_DY + (icon.ch - icon.ay) * k : -Infinity) * z;
		const obs = this.arrowBox?.obs ?? [];
		let shift = 0;
		for (let i = 0; i < 8; i++) {
			const t = s.y + top + shift, b = s.y + bottom + shift;
			const hit = obs.find((r) => r.left < s.x + hw && r.right > s.x - hw && r.top < b && r.bottom > t);
			if (!hit) break;
			shift = hit.bottom + 4 - s.y - top;
			if (s.y + bottom + shift > this.h - 8 || i === 7) { shift = 0; break; }
		}
		this.trapHint = { left: s.x - hw, top: s.y + top + shift, right: s.x + hw, bottom: s.y + bottom + shift };
		return shift && shift / z;
	}

	// #208 wave 2: caught on a phone — the two halves of the screen to tap in turn (a screen-space hint, no input itself).
	drawTugZones(ctx, game, now, w, h) {
		if (!game.myTrap?.() || !globalThis.matchMedia?.('(hover: none)')?.matches) return;
		const p = 0.5 + 0.5 * Math.sin(now * 10), zw = Math.round(w / 3), T = this.updateTugZones(now);
		ctx.fillStyle = `rgba(255,224,178,${(0.06 + 0.06 * p).toFixed(3)})`;
		ctx.fillRect(0, 0, zw, h);
		ctx.fillRect(w - zw, 0, zw, h);
		ctx.save();
		ctx.font = `bold ${T.size}px sans-serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = 'rgba(255,224,178,0.75)';
		ctx.fillText('◀', T.lx, T.ly);
		ctx.fillText('▶', T.rx, T.ry);
		ctx.restore();
	}

	// #268: visible boxes of the HUD and floating buttons, in CSS pixels.
	tugObstacles() {
		return this.hudRects(TUG_OBSTACLES);
	}

	// Boxes of the visible elements matching `selector`, in CSS pixels.
	hudRects(selector) {
		const out = [];
		for (const el of document.querySelectorAll(selector)) {
			if (el.hidden || el.closest?.('[hidden]')) continue;
			const r = el.getBoundingClientRect();
			if (r.width > 0 && r.height > 0) out.push(r);
		}
		return out;
	}

	// A glyph `size` px wide centred at (x, y) is on screen, overlaps no obstacle and every probe tap lands on the canvas.
	tugFree(x, y, obstacles, size = TUG_SIZES[0]) {
		const g = size / 2;
		if (x - g < 0 || y - g < 0 || x + g > this.w || y + g > this.h) return false;
		for (const r of obstacles) if (x + g > r.left && x - g < r.right && y + g > r.top && y - g < r.bottom) return false;
		if (typeof document.elementFromPoint !== 'function') return true;
		const k = g - 6;
		for (const [dx, dy] of [[0, 0], [-k, -k], [k, -k], [-k, k], [k, k]]) {
			if (document.elementFromPoint(x + dx, y + dy) !== this.canvas) return false;
		}
		return true;
	}

	// Where to draw ◀ and ▶ and how big: one height for both if there is one, else the free spot nearest each ideal point
	// in its own half (taps count by half of the screen); a smaller glyph only if the bigger one fits nowhere. Re-measured
	// twice a second, like the edge arrows.
	updateTugZones(now) {
		const T = this.tugBox, w = this.w, h = this.h;
		if (now - T.at < 0.5 && T.w === w && T.h === h) return T;
		T.at = now;
		T.w = w;
		T.h = h;
		const zw = Math.round(w / 3), lx = zw / 2, rx = w - zw / 2, mid = h / 2, obs = this.tugObstacles();
		const near = (x0, x1, ix, size) => {
			const c = [], g = size / 2;
			// The grid runs through the ideal point, so a free ideal point is kept exactly.
			for (let y = mid - Math.floor((mid - g) / 8) * 8; y <= h - g; y += 8) {
				for (let x = ix - Math.floor((ix - x0) / 8) * 8; x <= x1; x += 8) c.push([x, y, (x - ix) ** 2 + (y - mid) ** 2]);
			}
			c.sort((a, b) => a[2] - b[2]);
			return c.find(([x, y]) => this.tugFree(x, y, obs, size));
		};
		let L = null, R = null;
		for (const size of TUG_SIZES) {
			const g = size / 2;
			T.size = size;
			let best = null;
			for (let y = mid - Math.floor((mid - g) / 4) * 4; y <= h - g; y += 4) {
				const closer = best === null || Math.abs(y - mid) < Math.abs(best - mid);
				if (closer && this.tugFree(lx, y, obs, size) && this.tugFree(rx, y, obs, size)) best = y;
			}
			if (best !== null) {
				L = [lx, best];
				R = [rx, best];
				break;
			}
			L = near(g, w / 2 - g, lx, size);
			R = near(w / 2 + g, w - g, rx, size);
			if (L && R) break;
		}
		[T.lx, T.ly] = L ?? [lx, mid];
		[T.rx, T.ry] = R ?? [rx, mid];
		return T;
	}

	// «Вихрь»: where every arm's needles will be when the spout stops — an Archimedean spiral per arm (r = speed · age).
	whirlPath(ctx, w) {
		ctx.beginPath();
		const reach = w.speed * w.dur;
		for (let k = 0; k < w.arms; k++) {
			const base = w.a0 + (k / w.arms) * TAU;
			for (let i = 0; i <= 24; i++) {
				const r = 40 + ((reach - 40) * i) / 24, a = base + w.spin * (w.dur - r / w.speed);
				const x = w.x + Math.cos(a) * r, y = w.y + Math.sin(a) * r;
				if (i === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			}
		}
	}

	// #42: the finale Lord's needles fly along these spokes when the windup ends. Under the horde a tinted lane,
	// over it the edge again and a bright head that runs out to the needle's reach as the windup fills.
	drawSpokes(ctx, game, now, edges) {
		if (!game.spokes?.length) return;
		for (const s of game.spokes) {
			const k = Math.min(1, s.t / s.life);
			ctx.beginPath();
			for (let i = 0; i < s.n; i++) {
				const a = s.a0 + (i / s.n) * TAU, c = Math.cos(a), si = Math.sin(a);
				ctx.moveTo(s.x + c * 50, s.y + si * 50);
				ctx.lineTo(s.x + c * s.len, s.y + si * s.len);
			}
			if (!edges) {
				ctx.lineWidth = 14;
				ctx.strokeStyle = `rgba(179,136,255,${(0.1 + 0.2 * k).toFixed(2)})`;
				ctx.stroke();
				continue;
			}
			ctx.lineWidth = 4;
			ctx.strokeStyle = 'rgba(20,0,30,0.55)';
			ctx.stroke();
			ctx.lineWidth = 2;
			ctx.strokeStyle = 'rgba(206,147,216,0.95)';
			ctx.setLineDash([12, 8]);
			ctx.lineDashOffset = -now * 60;
			ctx.stroke();
			ctx.setLineDash([]);
			ctx.beginPath();
			const reach = 50 + (s.len - 50) * k;
			for (let i = 0; i < s.n; i++) {
				const a = s.a0 + (i / s.n) * TAU;
				ctx.moveTo(s.x + Math.cos(a) * 50, s.y + Math.sin(a) * 50);
				ctx.lineTo(s.x + Math.cos(a) * reach, s.y + Math.sin(a) * reach);
			}
			ctx.lineWidth = 4;
			ctx.strokeStyle = 'rgba(255,128,171,0.9)';
			ctx.stroke();
		}
	}

	warnEdgePaths(ctx, game) {
		ctx.beginPath();
		for (const l of game.blines) {
			const dx = l.x2 - l.x1, dy = l.y2 - l.y1, len = Math.hypot(dx, dy) || 1;
			const nx = -dy / len * l.w / 2, ny = dx / len * l.w / 2;
			// The full outline is on the floor. Start its foreground copy
			// beyond the Lord's hands so it doesn't cross the hood or grip.
			const inset = l.cast === 'hammer' ? Math.min(1, ENEMIES.boss.r / len) : 0;
			const x = l.x1 + dx * inset, y = l.y1 + dy * inset;
			ctx.moveTo(x + nx, y + ny);
			ctx.lineTo(l.x2 + nx, l.y2 + ny);
			ctx.lineTo(l.x2 - nx, l.y2 - ny);
			ctx.lineTo(x - nx, y - ny);
			if (!inset) ctx.closePath();
		}
		for (const w of game.warns) {
			ctx.moveTo(w.x + w.r, w.y);
			ctx.arc(w.x, w.y, w.r, 0, TAU);
		}
	}

	// Traps [id, x, y, kind, pid, r]: 0 snare, 1 mine, 2 mine recharging, 3 knife spike, 4 wolf pit, 5 snare that went off
	// and re-arms; Растяжка links its traps with threads. #120: Codex sheets, scaled so that `bodyRadius` art pixels (the
	// ring of teeth, of pegs, the pit's rim) are the trigger radius r — the drawn zone is the real one. The vector drawing
	// below is only the fallback without the atlas.
	drawTraps(ctx, snap, now, game) {
		const t = snap.tr;
		const sp = this.sprites.ready ? this.sprites : null;
		const seen = (this.trapSeen ??= new Map()), frame = (this.trapFrameNo = (this.trapFrameNo ?? 0) + 1);
		if (seen.size > 2048) seen.clear();
		const tripR = sp ? null : this.tripwireRadii(snap);
		for (let i = 0; i + TR_STRIDE <= t.length; i += TR_STRIDE) {
			const x = t[i + 1], y = t[i + 2], kind = t[i + 3] | 0, r = t[i + 5] || TRAP_R[kind] || 14;
			const s = sp?.get(TRAP_SHEET[kind]);
			if (s?.body) {
				if (kind === 0 || kind === 5) seen.set(x * 65536 + y, [r, frame]);
				if (x + r < this.vx0 || x - r > this.vx1 || y + r < this.vy0 || y - r > this.vy1) continue;
				blit(ctx, s, trapFrame(kind, s, now, t[i]), x, y, r / s.body, false);
				continue;
			}
			if (!this.visible(x, y)) continue;
			if (kind === 4) {
				// Wolf pit: dark hole ringed with stakes.
				ctx.fillStyle = 'rgba(33,20,12,0.85)';
				ctx.beginPath();
				ctx.ellipse(x, y, 15, 9, 0, 0, TAU);
				ctx.fill();
				ctx.strokeStyle = '#a1887f';
				ctx.lineWidth = 2;
				ctx.beginPath();
				for (let k = 0; k < 8; k++) {
					const a = (k / 8) * TAU;
					ctx.moveTo(x + Math.cos(a) * 15, y + Math.sin(a) * 9);
					ctx.lineTo(x + Math.cos(a) * 21, y + Math.sin(a) * 13 - 5);
				}
				ctx.stroke();
				continue;
			}
			if (kind === 1 || kind === 2) {
				this.drawMine(ctx, x, y, kind === 1, now, t[i]);
				continue;
			}
			if (kind === 3) {
				ctx.fillStyle = '#cfd8dc';
				ctx.strokeStyle = '#455a64';
				ctx.lineWidth = 1;
				ctx.beginPath();
				for (let k = 0; k < 3; k++) {
					const sx = x + (k - 1) * 5;
					ctx.moveTo(sx - 2.5, y + 4);
					ctx.lineTo(sx, y - 7);
					ctx.lineTo(sx + 2.5, y + 4);
					ctx.closePath();
				}
				ctx.fill();
				ctx.stroke();
				continue;
			}
			const reach = tripR?.get(t[i + 4]);
			if (reach) {
				// Растяжка: the real bite radius, so the player sees where a trap catches.
				ctx.strokeStyle = 'rgba(255,224,178,0.28)';
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.ellipse(x, y, reach, reach * 0.62, 0, 0, TAU);
				ctx.stroke();
			}
			ctx.fillStyle = 'rgba(0,0,0,0.3)';
			ctx.beginPath();
			ctx.ellipse(x, y + 3, 15, 6, 0, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = '#90a4ae';
			ctx.lineWidth = 2.5;
			ctx.beginPath();
			ctx.ellipse(x, y, 13, 8, 0, 0, TAU);
			ctx.stroke();
			ctx.fillStyle = '#cfd8dc';
			ctx.beginPath();
			for (let k = 0; k < 8; k++) {
				const a = (k / 8) * TAU;
				const cx = x + Math.cos(a) * 13, cy = y + Math.sin(a) * 8;
				ctx.moveTo(cx, cy);
				ctx.lineTo(x + Math.cos(a + 0.2) * 7, y + Math.sin(a + 0.2) * 4);
				ctx.lineTo(x + Math.cos(a - 0.2) * 7, y + Math.sin(a - 0.2) * 4);
				ctx.closePath();
			}
			ctx.fill();
			ctx.fillStyle = `rgba(255,171,64,${0.5 + 0.3 * Math.sin(now * 4 + t[i])})`;
			ctx.beginPath();
			ctx.arc(x, y, 2.5, 0, TAU);
			ctx.fill();
		}
		if (sp && game?.trapSnaps.length) this.drawTrapSnaps(ctx, game, sp, seen, frame);
	}

	// #120: a snare that went off and vanished closes its jaws where it stood (frames 1 → 2 of the sheet) at the radius it
	// had; one that stays and re-arms is already drawn sprung by its snapshot row.
	drawTrapSnaps(ctx, game, sp, seen, frame) {
		const s = sp.get('trap_jaw');
		if (!s?.body) return;
		for (const w of game.trapSnaps) {
			const known = seen.get(w.x * 65536 + w.y);
			if (!known || known[1] === frame || !this.visible(w.x, w.y)) continue;
			blit(ctx, s, w.t < w.life * 0.4 ? 1 : 2, w.x, w.y, known[0] / s.body, false);
		}
	}

	// pid -> trap bite radius for players with Растяжка (null when nobody has it).
	tripwireRadii(snap) {
		let out = null;
		for (const row of snap.p) {
			const wl = Array.isArray(row[P.w]) ? row[P.w].find((w) => Array.isArray(w) && w[0] === 'tripwire') : null;
			if (wl) (out ??= new Map()).set(row[P.pid], duoLevel('tripwire', wl[1]).radius);
		}
		return out;
	}

	// Short strikes along a line. A thread that hangs is drawn by threads.js or below, never by these.
	drawWireFlashes(ctx, game) {
		if (!game?.wireFx.length) return;
		for (const w of game.wireFx) {
			const k = 1 - w.t / w.life;
			ctx.strokeStyle = w.cut ? `rgba(255,255,255,${0.85 * k})` : `rgba(255,213,79,${0.7 * k})`;
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.moveTo(w.x1, w.y1);
			ctx.lineTo(w.x2, w.y2);
			ctx.stroke();
		}
	}

	drawWires(ctx, snap, now, game) {
		this.drawWireFlashes(ctx, game);
		const t = snap.tr;
		const owners = new Map(); // pid -> link length, for players with Растяжка
		for (const row of snap.p) {
			const wl = Array.isArray(row[P.w]) ? row[P.w].find((w) => Array.isArray(w) && w[0] === 'tripwire') : null;
			if (wl) owners.set(row[P.pid], duoLevel('tripwire', wl[1]).link);
		}
		if (!owners.size || !t.length) return;
		const segs = [];
		for (let i = 0; i + TR_STRIDE <= t.length; i += TR_STRIDE) {
			const link = owners.get(t[i + 4]);
			if (!link || !SNARE[t[i + 3]]) continue;
			for (let j = i + TR_STRIDE; j + TR_STRIDE <= t.length; j += TR_STRIDE) {
				if (t[j + 4] !== t[i + 4] || !SNARE[t[j + 3]]) continue;
				const dx = t[j + 1] - t[i + 1], dy = t[j + 2] - t[i + 2];
				if (dx * dx + dy * dy > link * link) continue;
				segs.push(t[i + 1], t[i + 2], t[j + 1], t[j + 2]);
			}
		}
		if (!segs.length) return;
		// Glow, then a bright core, then a glint running along every thread.
		for (const [w, c] of [[6, 'rgba(255,224,178,0.18)'], [2.2, `rgba(255,243,224,${0.75 + 0.2 * Math.sin(now * 8)})`]]) {
			ctx.strokeStyle = c;
			ctx.lineWidth = w;
			ctx.beginPath();
			for (let k = 0; k < segs.length; k += 4) {
				ctx.moveTo(segs[k], segs[k + 1]);
				ctx.lineTo(segs[k + 2], segs[k + 3]);
			}
			ctx.stroke();
		}
		ctx.fillStyle = '#fff8e1';
		ctx.beginPath();
		for (let k = 0; k < segs.length; k += 4) {
			const f = (now * 0.9 + k * 0.13) % 1;
			const x = segs[k] + (segs[k + 2] - segs[k]) * f, y = segs[k + 1] + (segs[k + 3] - segs[k + 1]) * f;
			ctx.moveTo(x + 2.5, y);
			ctx.arc(x, y, 2.5, 0, TAU);
		}
		ctx.fill();
	}

	drawMine(ctx, x, y, armed, now, id) {
		ctx.fillStyle = 'rgba(0,0,0,0.3)';
		ctx.beginPath();
		ctx.ellipse(x, y + 4, 13, 5, 0, 0, TAU);
		ctx.fill();
		ctx.fillStyle = armed ? '#5d4037' : '#3e2723';
		ctx.strokeStyle = armed ? '#ffab40' : '#6d4c41';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(x, y - 11);
		ctx.lineTo(x + 11, y);
		ctx.lineTo(x, y + 11);
		ctx.lineTo(x - 11, y);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		const blink = armed && Math.sin(now * 8 + id) > 0;
		ctx.fillStyle = blink ? '#ff5252' : armed ? '#b71c1c' : '#424242';
		ctx.beginPath();
		ctx.arc(x, y, 3, 0, TAU);
		ctx.fill();
	}

	drawItems(ctx, snap, now) {
		const it = snap.it;
		if (!it.length) return;
		for (let i = 0; i + 4 <= it.length; i += 4) {
			const x = it[i + 2], y = it[i + 3];
			if (!this.visible(x, y)) continue;
			if (it[i] === snap.groundCall?.id) continue;
			const ti = it[i + 1] | 0;
			if (ti >= ITEM_TYPES.length) { this.drawRelicDrop(ctx, RELIC_IDS[ti - ITEM_TYPES.length], x, y + Math.sin(now * 3 + it[i]) * 2); continue; }
			const type = ITEM_TYPES[ti];
			drawItem(ctx, type, x, y, now, Math.sin(now * 3 + it[i]) * 2, this.sprites?.get('item_' + type) ?? null, it[i], this.lite);
		}
	}

	// #151 wave 2: the swapped-out item lies for an ally — its 32 px atlas icon at 24 world units, whole pixels.
	drawRelicDrop(ctx, id, x, y) {
		// Камертон and Якорь keep their old weapon cells; wave-1 items have no cell yet (#181): their font icon on a disc.
		const cell = iconCell('item', id) >= 0 ? iconCell('item', id) : iconCell('weapon', id);
		if (cell < 0 || !iconAtlas?.complete || !iconAtlas.naturalWidth) {
			ctx.fillStyle = 'rgba(10, 12, 20, 0.7)';
			ctx.beginPath();
			ctx.arc(x, y, 13, 0, TAU);
			ctx.fill();
			ctx.font = '17px sans-serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillStyle = '#fff';
			ctx.fillText(RELICS[id]?.icon ?? '?', x, y + 1);
			return;
		}
		ctx.drawImage(iconAtlas, cell * 32, 0, 32, 32, Math.round(x) - 12, Math.round(y) - 12, 24, 24);
	}

	// Рисуем зоны пояса на земле, до тел и пролетающих снарядов.
	drawItemZones(ctx, game, now) {
		for (const { sheet, x, y, r, t, life } of game.itemFx) {
			// A strip can reach the screen well beyond visible()'s 60-unit centre margin.
			if (x + r < this.vx0 || x - r > this.vx1 || y + r < this.vy0 || y - r > this.vy1) continue;
			const smoke = sheet === 'item_smoke';
			const art = this.sprites.get(sheet);
			if (!art) {
				// Old indicators only while the sheet is missing, including during a retry.
				const rings = [];
				if (t < 0.33) rings.push({ x, y, t, life: 0.33, r0: r * 0.25, r1: r, color: smoke ? '#9ee8ff' : '#ffd47e', fill: true });
				if (smoke) rings.push({ x, y, t, life, r0: r, r1: r, color: '#b0bec5' });
				this.drawRings(ctx, game, rings);
				continue;
			}
			const frame = Math.floor(t * art.fps + 1e-9);
			// Fade the last smoke cycle without moving the boundary. The horn plays once.
			if (smoke) ctx.globalAlpha = Math.min(1, (life - t) * art.fps / art.frames);
			blit(ctx, art, smoke ? frame % art.frames : Math.min(frame, art.frames - 1), x, y, ART * r / art.body, false);
			ctx.globalAlpha = 1;
		}
		const tm = game.view.tm;
		if (game.salts.length) game.salts = game.salts.filter((z) => z.end > tm);
		if (game.camps.length) game.camps = game.camps.filter((z) => z.end > tm);
		for (const zone of game.salts) {
			const reach = zone.r * 1.24; // Включая просыпь и последние унесённые зёрна.
			if (zone.x + reach < this.vx0 || zone.x - reach > this.vx1 || zone.y + reach < this.vy0 || zone.y - reach > this.vy1) continue;
			this.drawSalt(ctx, game.view, zone);
		}
		const fire = this.sprites.ready ? this.sprites.get('campfire') : null;
		for (const z of game.camps) {
			if (!this.visible(z.x, z.y)) continue;
			if (fire) blit(ctx, fire, walkFrame(fire, now, z.x), Math.round(z.x), Math.round(z.y), 0.5, false);
		}
	}

	drawSalt(ctx, view, zone) {
		const { x, y, r, born, end } = zone;
		// При переподключении приходит уже действующая насыпь, без момента броска.
		if (born != null && view.tm < born) return;
		const poured = born == null ? 1 : Math.min(1, 0.025 + (view.tm - born) / 0.32);
		const art = this.sprites.get('salt_ring');
		// Конец и центр совпадают в событии и в ключе после переподключения.
		const seed = Math.round(end * 1000) + x * 17 + y * 31;
		const rotation = (seed * 2.3999632297) % TAU;
		const start = -Math.PI / 2, tip = start + poured * TAU;
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(rotation);
		if (poured < 1) {
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.arc(0, 0, 2 * r, start, tip);
			ctx.closePath();
			// Весь ободок уже держит врагов. Открываем сердцевину рисунка
			// по кругу, а его края и крупные кристаллы — только за рукой.
			const halfWidth = r * 2 / 130;
			ctx.moveTo(r + halfWidth, 0);
			ctx.arc(0, 0, r + halfWidth, 0, TAU);
			ctx.moveTo(r - halfWidth, 0);
			ctx.arc(0, 0, r - halfWidth, 0, -TAU, true);
			ctx.clip();
		}
		if (art) {
			const frame = Math.max(0, art.frames - Math.ceil((end - view.tm) * art.fps));
			blit(ctx, art, frame, 0, 0, r / art.body, false);
		} else if (saltPreview?.naturalWidth) {
			const half = r * 160 / 130;
			ctx.drawImage(saltPreview, -half, -half, 2 * half, 2 * half);
		}
		if (poured < 1) {
			ctx.restore();
			for (let i = 0; art && i < (this.lite ? 1 : 2); i++) {
				const flight = (poured * 3 + i * 0.5) % 1;
				const a = tip + (1 - flight) * 0.48;
				const dx = Math.cos(a) * r * flight, dy = Math.sin(a) * r * flight;
				const [sx, sy] = SALT_GRAINS[i];
				ctx.drawImage(art.img, sx, sy, 7, 7, dx, dy - (1 - flight) * 9 - 12 * Math.sin(flight * Math.PI), 7, 7);
			}
		}
		ctx.restore();
	}

	drawSaltSparks(ctx, game) {
		const art = this.sprites.get('salt_spark');
		if (!art) return;
		const tm = game.view.tm;
		let count = 0;
		for (const spark of game.saltSparks) {
			if (tm < spark.born || tm >= spark.end || !this.visible(spark.x, spark.y)) continue;
			const age = (tm - spark.born) / 0.24;
			const size = 1.2 - age * age;
			blit(ctx, art, 0, spark.x, spark.y - 5 * age, size, false);
			if (++count >= (this.lite ? 1 : 3)) break;
		}
	}

	drawLobs(ctx, game, now, brewOnly) {
		if (!game.lobs.size) return;
		const vt = game.view.tm;
		for (const l of game.lobs.values()) {
			if (brewOnly !== undefined && !!l.brew !== brewOnly) continue;
			const end = l.landAt ?? l.st + l.fuse;
			if (l.brew && vt >= end) {
				if (l.fuse === brewTiming.bottle) drawBottleBreak(ctx, this.sprites, l, vt);
				continue;
			}
			const k = (vt - l.st) / (l.landAt === undefined ? l.fuse : end - l.st);
			if (k < 0 || k > 1.05) continue;
			const kk = Math.min(1, k);
			if (l.kind >= 4 && l.kind <= 6 && drawFlask(ctx, this.sprites, l, kk)) continue;
			// Landing marker.
			ctx.strokeStyle = `rgba(255,171,64,${0.3 + 0.6 * kk})`;
			ctx.lineWidth = 2;
			ctx.setLineDash([5, 5]);
			ctx.beginPath();
			ctx.arc(l.x1, l.y1, 14 + 30 * kk, 0, TAU);
			ctx.stroke();
			ctx.setLineDash([]);
			// Body on an arc: flies in the first 60% of the fuse, then sits and sparkles.
			const f = Math.min(1, kk / 0.6);
			const x = l.x0 + (l.x1 - l.x0) * f, y = l.y0 + (l.y1 - l.y0) * f - Math.sin(f * Math.PI) * 70;
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(f < 1 ? now * 12 : 0);
			// 0 petard, 1 molotov bottle, 2 ice grenade.
			ctx.fillStyle = ['#e53935', '#7cb342', '#4fc3f7', '#ec407a'][l.kind] || '#e53935';
			ctx.fillRect(-4, -8, 8, 16);
			ctx.fillStyle = ['#ffeb3b', '#ff7043', '#e1f5fe', '#fff59d'][l.kind] || '#ffeb3b';
			ctx.fillRect(-4, -2, 8, 3);
			ctx.restore();
			ctx.fillStyle = Math.sin(now * 50) > 0 ? '#fff59d' : '#ff9800';
			ctx.beginPath();
			ctx.arc(x, y - 11, 3 + Math.random() * 2, 0, TAU);
			ctx.fill();
		}
	}

	// Enemy blobs: green drop with a ground shadow and a short trail so they are easy to dodge.
	drawHostile(ctx, game, now) {
		if (!game.hostile.size) return;
		this.drawOrbShots(ctx, game, now);
		const sh = this.sprites.ready ? dress(this.sprites.get('hostile'), 'danger') : null;
		ctx.strokeStyle='#ffe3d6';ctx.lineWidth=1;ctx.beginPath();
		for(const s of game.hostile.values()) {
			if(!s.show || s.r || !this.visible(s.x,s.y))continue;
			ctx.moveTo(s.x+HOSTILE_R,s.y);ctx.arc(s.x,s.y,HOSTILE_R,0,TAU);
		}
		ctx.stroke();
		if (sh) {
			ctx.fillStyle = 'rgba(0,0,0,0.35)';
			ctx.beginPath();
			for (const s of game.hostile.values()) {
				if (!s.show || s.r || !this.visible(s.x, s.y)) continue;
				ctx.moveTo(s.x + 7, s.y + 12);
				ctx.ellipse(s.x, s.y + 12, 7, 3, 0, 0, TAU);
			}
			ctx.fill();
			// Glow keeps enemy shots readable on the dark ground.
			const gr = 12 + Math.sin(now * 20) * 1.5;
			ctx.fillStyle = 'rgba(255,74,61,0.34)';
			ctx.beginPath();
			for (const s of game.hostile.values()) {
				if (!s.show || s.r || !this.visible(s.x, s.y)) continue;
				ctx.moveTo(s.x + gr, s.y);
				ctx.arc(s.x, s.y, gr, 0, TAU);
			}
			ctx.fill();
			for (const s of game.hostile.values()) {
				if (!s.show || s.r || !this.visible(s.x, s.y)) continue;
				this.rotBlit(ctx, sh, walkFrame(sh, now, (s.st * 997) | 0), s.x, s.y, Math.atan2(s.vy, s.vx), PROJ_ART.hostile);
			}
			this.endRot(ctx);
			return;
		}
		for (const s of game.hostile.values()) {
			if (!s.show || s.r || !this.visible(s.x, s.y)) continue;
			const v = Math.hypot(s.vx, s.vy) || 1;
			const cx = s.vx / v, cy = s.vy / v;
			ctx.fillStyle = 'rgba(0,0,0,0.35)';
			ctx.beginPath();
			ctx.ellipse(s.x, s.y + 12, 7, 3, 0, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = 'rgba(255,74,61,0.45)';
			ctx.lineWidth = 8;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(s.x - cx * 22, s.y - cy * 22);
			ctx.lineTo(s.x, s.y);
			ctx.stroke();
			ctx.lineCap = 'butt';
			ctx.fillStyle = 'rgba(255,74,61,0.3)';
			ctx.beginPath();
			ctx.arc(s.x, s.y, 12 + Math.sin(now * 20) * 1.5, 0, TAU);
			ctx.fill();
			ctx.fillStyle = '#ff4a3d';
			ctx.strokeStyle = '#3d0508';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(s.x, s.y, 7, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.fillStyle = '#ffe3d6';
			ctx.beginPath();
			ctx.arc(s.x - 2, s.y - 2.5, 2, 0, TAU);
			ctx.fill();
		}
	}

	// Sniper orbs: big slow teal balls with a dark core and a trail, readable at a glance and easy to sidestep.
	drawOrbShots(ctx, game, now) {
		for (const s of game.hostile.values()) {
			if (!s.r || !s.show || !this.visible(s.x, s.y)) continue;
			const v = Math.hypot(s.vx, s.vy) || 1, cx = s.vx / v, cy = s.vy / v, r = s.r;
			ctx.fillStyle = 'rgba(0,0,0,0.35)';
			ctx.beginPath();
			ctx.ellipse(s.x, s.y + r + 6, r, r * 0.35, 0, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = 'rgba(255,74,61,0.34)';
			ctx.lineWidth = r * 1.4;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(s.x - cx * r * 3, s.y - cy * r * 3);
			ctx.lineTo(s.x, s.y);
			ctx.stroke();
			ctx.lineCap = 'butt';
			ctx.fillStyle = `rgba(255,74,61,${0.3 + Math.sin(now * 14) * 0.08})`;
			ctx.beginPath();
			ctx.arc(s.x, s.y, r * 1.7, 0, TAU);
			ctx.fill();
			ctx.fillStyle = '#ff4a3d';
			ctx.strokeStyle = '#3d0508';
			ctx.lineWidth = 2.5;
			ctx.beginPath();
			ctx.arc(s.x, s.y, r, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.fillStyle = '#ffe3d6';
			ctx.beginPath();
			ctx.arc(s.x - r * 0.3, s.y - r * 0.35, r * 0.3, 0, TAU);
			ctx.fill();
		}
	}

	// Wave 4 events on the ground: red fog, the altar, the cursed chest and its hold ring, the star countdown.
	// #22 / #157 team marks: a pulsing ring in the author's colour and the command icon under it; the author is named on
	// the off-screen pointer and in the announcement, never as text in the world. Drawn before the attack warnings, so a
	// mark never covers a telegraph; it fades out over its last half second.
	drawMarks(ctx, game, now) {
		const list = game.liveMarks(game.view.tm);
		if (!list.length) return;
		const strip = markStrip?.complete && markStrip.naturalWidth ? markStrip : null;
		ctx.save();
		ctx.imageSmoothingEnabled = false;
		if (!strip) {
			// Until the strip loads (or when it fails): the command symbol alone.
			ctx.font = 'bold 15px system-ui, sans-serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.lineJoin = 'round';
		}
		for (const m of list) {
			const meta = game.meta(m.pid);
			if (this.lordFrame) this.scaleAt(ctx, m.x, m.y, 0.65);
			const r = MARK_R * (1 + Math.sin(now * 6) * 0.08);
			ctx.globalAlpha = Math.min(1, m.left / 0.5);
			ctx.beginPath();
			ctx.arc(m.x, m.y, r, 0, TAU);
			ctx.lineWidth = 6;
			ctx.strokeStyle = 'rgba(0,0,0,0.7)';
			ctx.stroke();
			ctx.lineWidth = 3;
			ctx.strokeStyle = meta.color;
			ctx.stroke();
			// Hung on the bottom of the ring, a little lower: the hero name and the hp bar above it stay readable.
			const cy = Math.round(m.y + MARK_R + 6);
			const cell = MARK_INDEX.get(m.def.id) ?? -1;
			if (strip && cell >= 0) {
				ctx.drawImage(strip, cell * 32, 0, 32, 32, Math.round(m.x) - MARK_ICON / 2, cy - MARK_ICON / 2, MARK_ICON, MARK_ICON);
			} else {
				ctx.lineWidth = 4;
				ctx.strokeStyle = '#000';
				ctx.strokeText(m.def.icon, m.x, cy);
				ctx.fillStyle = meta.color;
				ctx.fillText(m.def.icon, m.x, cy);
			}
			if (this.lordFrame) ctx.restore();
		}
		ctx.restore();
	}

	drawEventGround(ctx, game, now) {
		const ev = game.event();
		if (!ev) return;
		const { x, y, r } = ev;
		ctx.save();
		switch (ev.def.id) {
			case 'fog': {
				const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
				g.addColorStop(0, 'rgba(198,40,40,0.26)');
				g.addColorStop(0.8, 'rgba(183,28,28,0.2)');
				g.addColorStop(1, 'rgba(183,28,28,0)');
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(x, y, r, 0, TAU);
				ctx.fill();
				ctx.strokeStyle = 'rgba(255,82,82,0.55)';
				ctx.lineWidth = 3;
				ctx.setLineDash([18, 12]);
				ctx.lineDashOffset = now * 20;
				ctx.beginPath();
				ctx.arc(x, y, r, 0, TAU);
				ctx.stroke();
				break;
			}
			case 'altar': {
				const p = 1 + Math.sin(now * 3) * 0.08;
				ctx.fillStyle = 'rgba(123,31,162,0.25)';
				ctx.beginPath();
				ctx.arc(x, y, r * 1.8 * p, 0, TAU);
				ctx.fill();
				ctx.fillStyle = '#424242';
				ctx.strokeStyle = '#ce93d8';
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.ellipse(x, y + 4, r, r * 0.55, 0, 0, TAU);
				ctx.fill();
				ctx.stroke();
				ctx.fillStyle = '#616161';
				ctx.fillRect(x - 10, y - 22, 20, 24);
				ctx.strokeRect(x - 10, y - 22, 20, 24);
				ctx.fillStyle = `rgba(234,128,252,${0.7 + Math.sin(now * 6) * 0.3})`;
				ctx.beginPath();
				ctx.arc(x, y - 28, 6, 0, TAU);
				ctx.fill();
				this.eventLabel(ctx, x, y - 44, 'Алтарь', '#e1bee7');
				break;
			}
			case 'cursed':
				if (ev.phase === 0) {
					ctx.fillStyle = `rgba(74,20,140,${0.35 + Math.sin(now * 4) * 0.1})`;
					ctx.beginPath();
					ctx.arc(x, y, 34, 0, TAU);
					ctx.fill();
					drawItem(ctx, 'chest', x, y, now, 0, this.sprites?.get('item_chest') ?? null, 0, this.lite);
					ctx.strokeStyle = '#b388ff';
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.arc(x, y, 22, 0, TAU);
					ctx.stroke();
					this.eventLabel(ctx, x, y - 30, 'Проклятый сундук', '#d1c4e9');
				} else {
					ctx.strokeStyle = 'rgba(179,136,255,0.6)';
					ctx.lineWidth = 3;
					ctx.setLineDash([10, 10]);
					ctx.lineDashOffset = -now * 30;
					ctx.beginPath();
					ctx.arc(x, y, r, 0, TAU);
					ctx.stroke();
				}
				break;
			case 'star':
				if (ev.phase === 0) this.eventLabel(ctx, x, y, String(Math.ceil(ev.left)), '#fff59d', 28);
				break;
		}
		ctx.restore();
	}

	// The falling star: a bright head with a tail coming down onto the marked circle.
	drawEventSky(ctx, game, now) {
		const ev = game.event();
		if (!ev || ev.def.id !== 'star' || ev.phase !== 0) return;
		const scheduled = (game.view?.b ?? game.latest?.())?.slotSmall;
		const k = Math.max(0, Math.min(1, ev.left / (scheduled ? 3 : ev.def.warn)));
		const sx = ev.x + k * 260, sy = ev.y - k * 520;
		if (scheduled) {
			const star = this.sprites?.get?.('item_star');
			if (star) {
				stamp(ctx, this.sprites.get('evo_alchemist_torch'), Math.floor(now * 10) % 4, sx+13, sy-26, 76, 46, 1, -1.7);
				stamp(ctx, star, Math.floor(now * 8) % 4, sx, sy, 45);
				return;
			}
		}
		ctx.save();
		ctx.strokeStyle = 'rgba(255,241,118,0.45)';
		ctx.lineWidth = 10;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(sx + 70, sy - 140);
		ctx.lineTo(sx, sy);
		ctx.stroke();
		ctx.fillStyle = '#fffde7';
		ctx.beginPath();
		for (let i = 0; i < 10; i++) {
			const a = (i / 10) * TAU + now * 2, rr = i % 2 ? 7 : 16;
			ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
		}
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	eventLabel(ctx, x, y, text, color, size = 12) {
		ctx.font = `800 ${size}px system-ui, sans-serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.lineWidth = 3;
		ctx.strokeStyle = 'rgba(0,0,0,0.85)';
		ctx.strokeText(text, x, y);
		ctx.fillStyle = color;
		ctx.fillText(text, x, y);
	}

	// Громовой разрез: every 3rd swing a ring of lightning (the swing itself is a blade arc, drawArcs).
	drawThunder(ctx, game, now) {
		if (!game.fans.length) return;
		ctx.save();
		ctx.lineJoin = 'round';
		for (const f of game.fans) {
			const p = game.playerPos(f.pid, this.tmp);
			if (!p) continue;
			const k = f.t / 0.45;
			const r = f.r * (0.35 + 0.65 * Math.min(1, k * 1.6));
			const pts = [];
			const n = 36;
			for (let i = 0; i <= n; i++) {
				const a = (i / n) * TAU;
				const j = (Math.random() - 0.5) * 16;
				pts.push(p.x + Math.cos(a) * (r + j), p.y + Math.sin(a) * (r + j));
			}
			for (const [w, c] of [[10, `rgba(64,196,255,${0.4 * (1 - k)})`], [2.5, `rgba(255,255,255,${1 - k})`]]) {
				ctx.strokeStyle = c;
				ctx.lineWidth = w;
				ctx.beginPath();
				ctx.moveTo(pts[0], pts[1]);
				for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
				ctx.stroke();
			}
		}
		ctx.restore();
	}

	// Шаровая молния: glowing ball with flickering arcs.
	drawOrbs(ctx, game, now) {
		if (!game.orbs.size) return;
		for (const o of game.orbs.values()) {
			if (!o.show || !this.visible(o.x, o.y)) continue;
			ctx.fillStyle = 'rgba(128,216,255,0.08)';
			ctx.beginPath();
			ctx.arc(o.x, o.y, o.r, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = 'rgba(128,216,255,0.35)';
			ctx.setLineDash([4, 8]);
			ctx.lineDashOffset = -now * 40;
			ctx.lineWidth = 1.5;
			ctx.stroke();
			ctx.setLineDash([]);
			const g = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, 22);
			g.addColorStop(0, '#ffffff');
			g.addColorStop(0.4, 'rgba(179,229,252,0.9)');
			g.addColorStop(1, 'rgba(64,196,255,0)');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(o.x, o.y, 22 + Math.sin(now * 20) * 2, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = 'rgba(255,255,255,0.9)';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			for (let i = 0; i < 4; i++) {
				const a = now * 9 + i * 1.57 + Math.random() * 0.6;
				let x = o.x, y = o.y;
				ctx.moveTo(x, y);
				for (let s = 1; s <= 3; s++) {
					x = o.x + Math.cos(a) * s * 9 + (Math.random() - 0.5) * 6;
					y = o.y + Math.sin(a) * s * 9 + (Math.random() - 0.5) * 6;
					ctx.lineTo(x, y);
				}
			}
			ctx.stroke();
		}
	}

	// Полярное сияние: shimmering green-violet ring of light.
	drawAurora(ctx, x, y, r, now) {
		const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
		g.addColorStop(0, 'rgba(105,240,174,0.03)');
		g.addColorStop(0.75, `rgba(105,240,174,${0.12 + Math.sin(now * 2) * 0.04})`);
		g.addColorStop(1, 'rgba(179,136,255,0.22)');
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, TAU);
		ctx.fill();
		ctx.lineWidth = 3;
		for (let band = 0; band < 2; band++) {
			ctx.strokeStyle = band ? 'rgba(179,136,255,0.45)' : 'rgba(105,240,174,0.5)';
			ctx.beginPath();
			for (let i = 0; i <= 48; i++) {
				const a = (i / 48) * TAU;
				const rr = r * (0.92 + 0.05 * Math.sin(a * 5 + now * (band ? -2 : 2.6)));
				if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
				else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
			}
			ctx.stroke();
		}
	}

	// Мельница: long translucent blades with a motion trail.
	drawWindmill(ctx, px, py, L, count, area, tm, color) {
		const len = L.len * area, w = L.width * area;
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(tm, L.rps, i, count);
			for (let tr = 3; tr >= 0; tr--) {
				const aa = a - tr * 0.07;
				const c = Math.cos(aa), s = Math.sin(aa);
				ctx.fillStyle = tr ? `rgba(227,242,253,${0.08 * (4 - tr)})` : 'rgba(236,239,241,0.55)';
				ctx.beginPath();
				ctx.moveTo(px + c * 16 - s * w * 0.3, py + s * 16 + c * w * 0.3);
				ctx.lineTo(px + c * len - s * w * 0.5, py + s * len + c * w * 0.5);
				ctx.lineTo(px + c * (len + 10), py + s * (len + 10));
				ctx.lineTo(px + c * len + s * w * 0.5, py + s * len - c * w * 0.5);
				ctx.lineTo(px + c * 16 + s * w * 0.3, py + s * 16 - c * w * 0.3);
				ctx.closePath();
				ctx.fill();
			}
			ctx.strokeStyle = color;
			ctx.lineWidth = 1.5;
			ctx.stroke();
		}
		ctx.fillStyle = '#90a4ae';
		ctx.beginPath();
		ctx.arc(px, py, 6, 0, TAU);
		ctx.fill();
	}

	// Планетарий: sparks on an orbit; those that flew off (mask bit 0) are missing until they respawn.
	drawOrrery(ctx, px, py, L, count, area, tm, mask) {
		const R = L.radius * area;
		ctx.strokeStyle = 'rgba(206,147,216,0.25)';
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.arc(px, py, R, 0, TAU);
		ctx.stroke();
		for (let i = 0; i < count; i++) {
			if (mask >= 0 && i < 30 && !(mask & (1 << i))) continue;
			const a = orbitAngle(tm, L.rps, i, count);
			const x = px + Math.cos(a) * R, y = py + Math.sin(a) * R;
			ctx.fillStyle = 'rgba(206,147,216,0.4)';
			ctx.beginPath();
			ctx.arc(x, y, 9, 0, TAU);
			ctx.fill();
			ctx.fillStyle = '#f8eefa';
			ctx.beginPath();
			ctx.arc(x, y, 4, 0, TAU);
			ctx.fill();
		}
	}

	// Ледяной диск: spinning blue disc with frost teeth.
	drawIceDiscs(ctx, shots, now) {
		for (const s of shots) {
			if (s.kind !== ICEDISC_K) continue;
			ctx.save();
			ctx.translate(s.x, s.y);
			ctx.rotate(now * 14 + s.st * 5);
			ctx.fillStyle = 'rgba(129,212,250,0.3)';
			ctx.beginPath();
			ctx.arc(0, 0, 18, 0, TAU);
			ctx.fill();
			ctx.fillStyle = '#b3e5fc';
			ctx.strokeStyle = '#0277bd';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			for (let i = 0; i < 12; i++) {
				const a = (i / 12) * TAU, r = i % 2 ? 9 : 14;
				if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
				else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
			}
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}
	}

	drawIceTrail(ctx, game) {
		if (!game.iceTrail.length) return;
		for (const p of game.iceTrail) {
			if (!this.visible(p.x, p.y)) continue;
			const k = p.t / 2.5;
			ctx.fillStyle = `rgba(179,229,252,${0.12 * (1 - k)})`;
			ctx.beginPath();
			ctx.ellipse(p.x, p.y, 22, 15, p.seed, 0, TAU);
			ctx.fill();
			// A couple of frost glints per patch.
			ctx.fillStyle = `rgba(225,245,254,${0.6 * (1 - k)})`;
			ctx.fillRect(p.x + Math.cos(p.seed) * 9 - 1, p.y + Math.sin(p.seed) * 6 - 1, 2.5, 2.5);
			ctx.fillRect(p.x - Math.cos(p.seed) * 7 - 1, p.y - Math.sin(p.seed * 2) * 5 - 1, 2, 2);
		}
	}

	// Lantern: a warm cone of light toward the densest group.
	drawColdWaves(ctx, game) {
		for (const w of game.coldWaves) {
			const d = w.t * w.speed;
			ctx.save();
			ctx.translate(w.x + Math.cos(w.angle) * d, w.y + Math.sin(w.angle) * d); ctx.rotate(w.angle);
			ctx.globalAlpha = 0.85 * (1 - w.t / w.life * 0.6);
			ctx.strokeStyle = '#b3e5fc'; ctx.lineWidth = 5;
			ctx.beginPath(); ctx.moveTo(-16, -w.width); ctx.quadraticCurveTo(24, 0, -16, w.width); ctx.stroke();
			ctx.strokeStyle = '#64b5f6'; ctx.lineWidth = 2;
			for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-26, i * w.width / 3); ctx.lineTo(-3, i * w.width / 3); ctx.stroke(); }
			ctx.restore();
		}
	}

	drawCones(ctx, game) {
		for (const c of game.cones) {
			const p = game.playerPos(c.pid, this.tmp);
			if (!p) continue;
			const k = c.t / RELIC_LANTERN.pulse;
			ctx.globalAlpha = this.squad?.loud(c.pid) ?? 1;
			const storm = this.hasWeapon(game, c.pid, 'stormlight');
			const fire = !storm && this.hasWeapon(game, c.pid, 'glow'); // Зарево: a red-hot cone
			const g = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, c.range);
			g.addColorStop(0, storm ? `rgba(179,229,252,${0.4 * (1 - k)})` : fire ? `rgba(255,171,64,${0.4 * (1 - k)})` : `rgba(255,236,179,${0.35 * (1 - k)})`);
			g.addColorStop(1, storm ? 'rgba(128,216,255,0)' : fire ? 'rgba(244,81,30,0)' : 'rgba(255,213,79,0)');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.moveTo(p.x, p.y);
			ctx.arc(p.x, p.y, c.range, c.a - c.half, c.a + c.half);
			ctx.closePath();
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	// Each arc already has its own origin and direction, including the rear cut.
	// Keep the full reach visible from the first frame, even while the strip loads.
	drawArcs(ctx, game) {
		if (!game.arcs.length) return;
		ctx.save();
		for (const s of game.arcs) {
			ctx.globalAlpha = this.squad?.loud(s.pid) ?? 1;
			const k = s.t / s.life, fade = 1 - k * k;
			const x = s.x, y = s.y, a0 = s.a - s.half, a1 = s.a + s.half, R = s.range;
			const strip = this.lite ? null : this.sprites.get(BLADE_STRIPS[s.kind]);
			if (!strip) {
				const rim = s.kind ? '64,196,255' : '144,202,249';
				ctx.fillStyle = `rgba(${rim},${0.22 * fade})`;
				ctx.beginPath();
				ctx.moveTo(x, y);
				ctx.arc(x, y, R, a0, a1);
				ctx.closePath();
				ctx.fill();
			}
			ctx.strokeStyle = `rgba(255,255,255,${0.9 * fade})`;
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.arc(x, y, R, a0, a1);
			ctx.stroke();
			const sweep = Math.min(1, s.t / 0.1);
			if (strip) {
				// The tip leads the anchor by 24°. Leave 2° at the end and 4° at entry.
				const angle = a0 + 4 * Math.PI / 180 + (a1 - a0 - Math.PI / 6) * sweep;
				const frame = Math.min(strip.frames - 1, Math.floor(s.t * strip.fps));
				ctx.save();
				ctx.translate(x, y);
				ctx.rotate(angle);
				blit(ctx, strip, frame, R * 11 / 12, 0, R / strip.body, false);
				ctx.restore();
			} else if (sweep < 1) {
				const a = a0 + (a1 - a0) * sweep;
				ctx.strokeStyle = s.kind ? 'rgba(225,245,254,0.95)' : 'rgba(255,255,255,0.95)';
				ctx.lineWidth = 4;
				ctx.beginPath();
				ctx.moveTo(x + Math.cos(a) * R * 0.3, y + Math.sin(a) * R * 0.3);
				ctx.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R);
				ctx.stroke();
			}
		}
		ctx.restore();
	}

	hasWeapon(game, pid, id) {
		const row = game.view.b?.p.find((r) => r[P.pid] === pid);
		return !!row && Array.isArray(row[P.w]) && row[P.w].some((wl) => Array.isArray(wl) && wl[0] === id);
	}

	// Огненное колесо: burning wheels with spokes on the orbit, plus a faint fire ring.
	drawFirewheels(ctx, px, py, L, count, area, tm) {
		const R = L.radius * area;
		ctx.strokeStyle = 'rgba(255,112,67,0.18)';
		ctx.lineWidth = 10;
		ctx.beginPath();
		ctx.arc(px, py, R, 0, TAU);
		ctx.stroke();
		for (let i = 0; i < count; i++) {
			const a = orbitAngle(tm, L.rps, i, count);
			const x = px + Math.cos(a) * R, y = py + Math.sin(a) * R;
			const g = ctx.createRadialGradient(x, y, 2, x, y, 18);
			g.addColorStop(0, 'rgba(255,241,118,0.95)');
			g.addColorStop(0.5, 'rgba(255,145,0,0.75)');
			g.addColorStop(1, 'rgba(255,61,0,0)');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(x, y, 18, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = '#ffccbc';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(x, y, 9, 0, TAU);
			for (let k = 0; k < 3; k++) {
				const sa = tm * 9 + (k * TAU) / 3;
				ctx.moveTo(x, y);
				ctx.lineTo(x + Math.cos(sa) * 9, y + Math.sin(sa) * 9);
			}
			ctx.stroke();
		}
	}

	// Маяк: light beams rotating around the hero (same angle formula as the server).
	drawBeacon(ctx, px, py, L, area, tm, pid) {
		const range = L.range * area, half = (L.half * Math.PI) / 180;
		for (let b = 0; b < L.beams; b++) {
			const a = beaconAngle(tm, pid, L.rps) + (b * TAU) / L.beams;
			const g = ctx.createRadialGradient(px, py, 8, px, py, range);
			g.addColorStop(0, 'rgba(255,248,225,0.55)');
			g.addColorStop(1, 'rgba(255,213,79,0)');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.moveTo(px, py);
			ctx.arc(px, py, range, a - half, a + half);
			ctx.closePath();
			ctx.fill();
		}
		ctx.fillStyle = '#fff8e1';
		ctx.beginPath();
		ctx.arc(px, py - 26, 4, 0, TAU);
		ctx.fill();
	}

	// Steam clouds from the «Пар» reaction.
	drawSteams(ctx, game, now) {
		if (!game.steams.length) return;
		for (const c of game.steams) {
			const k = c.t / c.life;
			ctx.fillStyle = `rgba(236,239,241,${0.22 * (1 - k)})`;
			ctx.beginPath();
			for (let i = 0; i < 4; i++) {
				const a = i * 1.6 + now * 0.5, rr = c.r * (0.45 + 0.1 * Math.sin(now * 2 + i));
				const cx = c.x + Math.cos(a) * c.r * 0.35, cy = c.y + Math.sin(a) * c.r * 0.25 - k * 10;
				ctx.moveTo(cx + rr, cy);
				ctx.arc(cx, cy, rr, 0, TAU);
			}
			ctx.fill();
		}
	}

	calm() {
		return this.reducedMotion ??= !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
	}

	// #676: spring cells, brackets, dash arrows and planting arcs of the own hero. The Lord's entrance enlarges
	// the hero around his feet (drawPlayers), so the signs follow the same scale.
	drawSigns(ctx, game) {
		const pos = this.signs && game.playerPos(game.me, this.tmp);
		if (!pos) return;
		const { x, y } = pos;
		if (this.lordFrame) this.scaleAt(ctx, x, y + HERO_FOOT, ENTRANCE_HERO_ZOOM);
		drawHeroSigns(ctx, this.signs, x, y, this.calm());
		if (this.lordFrame) ctx.restore();
	}

	// Use the game's flag and knife sprites, including after a reconnect. The own flag comes from the latest
	// snapshot like the signs, so it stands up at the moment the planting arcs end.
	drawPlacedWeapons(ctx, game, now) {
		const own = this.signs?.flag;
		if (own) drawFlagLink(ctx, own);
		if (!this.sprites?.ready) return;
		const flag = this.sprites.get('outpost_flag'), knife = this.sprites.get('knife');
		for (const row of game.view.b?.p || []) {
			const state = row[P.arsenal];
			if (row[P.st] || !state) continue;
			const lodged = state[5];
			const { active, x, y } = row[P.pid] !== game.me ? { active: state[2], x: state[3], y: state[4] } : own ?? { active: 0 };
			if (active && flag && this.visible(x, y)) {
				const wave = flag.fps && !this.calm() ? Math.floor(now * flag.fps) % 3 : 0;
				ctx.globalAlpha = active === 2 ? 1 : .6;
				blit(ctx, flag, wave + (row[P.pid] === game.me ? 3 : 0), x, y, ART * .9, false);
				ctx.globalAlpha = 1;
			}
			if (!lodged || !knife) continue;
			for (const [kx, ky, a] of lodged) {
				if (this.visible(kx, ky)) this.rotBlit(ctx, knife, 0, kx, ky, a / 100, PROJ_ART.knife);
			}
			this.endRot(ctx);
		}
	}

	// Знамя: a pole with a red flag and the buff radius.
	drawBanners(ctx, game, now) {
		for (const b of game.banners) {
			const k = b.t / b.life;
			ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
			ctx.strokeStyle = 'rgba(239,83,80,0.35)';
			ctx.lineWidth = 2;
			ctx.setLineDash([10, 8]);
			ctx.lineDashOffset = -now * 20;
			ctx.beginPath();
			ctx.arc(b.x, b.y, b.r, 0, TAU);
			ctx.stroke();
			ctx.setLineDash([]);
			ctx.fillStyle = 'rgba(239,83,80,0.06)';
			ctx.fill();
			ctx.strokeStyle = '#5d4037';
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.moveTo(b.x, b.y + 6);
			ctx.lineTo(b.x, b.y - 46);
			ctx.stroke();
			const wave = Math.sin(now * 6) * 3;
			ctx.fillStyle = '#e53935';
			ctx.beginPath();
			ctx.moveTo(b.x, b.y - 46);
			ctx.quadraticCurveTo(b.x + 14, b.y - 44 + wave, b.x + 28, b.y - 40);
			ctx.lineTo(b.x + 26, b.y - 28 + wave);
			ctx.quadraticCurveTo(b.x + 12, b.y - 30 - wave, b.x, b.y - 28);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = '#ffd54f';
			ctx.beginPath();
			ctx.arc(b.x + 13, b.y - 36, 3, 0, TAU);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	// Reactions: each has its own shape and colour, plus a short caption over the spot.
	drawReactions(ctx, game) {
		for (const e of game.reacts) {
			const k = e.t / 0.5, a = 1 - k;
			const color = REACTIONS[e.kind]?.color ?? '#fff';
			ctx.globalAlpha = a;
			switch (e.kind) {
				case 'cond': {
					// Blue broken arcs across the puddle.
					ctx.strokeStyle = color;
					ctx.lineWidth = 2;
					ctx.beginPath();
					for (let i = 0; i < 5; i++) {
						const a0 = e.seed + i * 1.3, r = e.r * 0.9;
						let x = e.x + Math.cos(a0) * r * 0.2, y = e.y + Math.sin(a0) * r * 0.15;
						ctx.moveTo(x, y);
						for (let j = 1; j <= 4; j++) {
							x = e.x + Math.cos(a0 + j * 0.25) * r * (0.2 + j * 0.2) + Math.sin(e.seed * j + i) * 6;
							y = e.y + Math.sin(a0 + j * 0.25) * r * 0.8 * (0.2 + j * 0.2) + Math.cos(e.seed * j + i) * 6;
							ctx.lineTo(x, y);
						}
					}
					ctx.stroke();
					ctx.strokeStyle = 'rgba(179,229,252,0.6)';
					ctx.beginPath();
					ctx.ellipse(e.x, e.y, e.r, e.r * 0.8, 0, 0, TAU);
					ctx.stroke();
					break;
				}
				case 'flash': {
					const r = e.r * (0.4 + 0.8 * k);
					ctx.fillStyle = 'rgba(255,152,0,0.35)';
					ctx.beginPath();
					ctx.arc(e.x, e.y, r, 0, TAU);
					ctx.fill();
					ctx.strokeStyle = color;
					ctx.lineWidth = 4 * a + 1;
					ctx.stroke();
					break;
				}
				case 'shatter': {
					// Six triangular shards flying out.
					ctx.fillStyle = color;
					ctx.beginPath();
					for (let i = 0; i < 6; i++) {
						const ang = e.seed + (i * TAU) / 6, d = 6 + e.r * k;
						const x = e.x + Math.cos(ang) * d, y = e.y + Math.sin(ang) * d;
						ctx.moveTo(x + Math.cos(ang) * 7, y + Math.sin(ang) * 7);
						ctx.lineTo(x - Math.sin(ang) * 3, y + Math.cos(ang) * 3);
						ctx.lineTo(x + Math.sin(ang) * 3, y - Math.cos(ang) * 3);
						ctx.closePath();
					}
					ctx.fill();
					break;
				}
				case 'steam':
					ctx.strokeStyle = color;
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.arc(e.x, e.y, e.r * (0.3 + 0.7 * k), 0, TAU);
					ctx.stroke();
					break;
				case 'icing':
					ctx.strokeStyle = color;
					ctx.lineWidth = 3;
					ctx.beginPath();
					for (let i = 0; i < 3; i++) {
						const ang = (i * Math.PI) / 3 + e.seed;
						ctx.moveTo(e.x + Math.cos(ang) * 14, e.y + Math.sin(ang) * 14);
						ctx.lineTo(e.x - Math.cos(ang) * 14, e.y - Math.sin(ang) * 14);
					}
					ctx.stroke();
					break;
				case 'blast':
					ctx.fillStyle = 'rgba(255,112,67,0.5)';
					ctx.beginPath();
					ctx.arc(e.x, e.y, 10 + 16 * k, 0, TAU);
					ctx.fill();
					break;
			}
		}
		ctx.globalAlpha = 1;
		if (!game.labels.length) return;
		ctx.font = '800 13px system-ui, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.lineWidth = 3;
		ctx.strokeStyle = 'rgba(0,0,0,0.85)';
		for (const l of game.labels) {
			const R = REACTIONS[l.kind];
			if (!R) continue;
			const k = l.t / 0.9;
			const y = l.y - k * 18;
			ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
			const text = R.name + '!';
			ctx.strokeText(text, l.x, y);
			ctx.fillStyle = R.color;
			ctx.fillText(text, l.x, y);
		}
		ctx.globalAlpha = 1;
	}

	// Crescent: a full white-blue ring swing.
	drawCrescents(ctx, game) {
		for (const c of game.crescents) {
			const p = game.playerPos(c.pid, this.tmp);
			if (!p) continue;
			const k = c.t / 0.3;
			const r = c.r * (0.6 + 0.4 * k);
			ctx.globalAlpha = this.squad?.loud(c.pid) ?? 1;
			ctx.strokeStyle = `rgba(144,202,249,${0.7 * (1 - k)})`;
			ctx.lineWidth = 16 * (1 - k) + 2;
			ctx.beginPath();
			ctx.arc(p.x, p.y, r, 0, TAU);
			ctx.stroke();
			ctx.strokeStyle = `rgba(255,255,255,${1 - k})`;
			ctx.lineWidth = 2.5;
			ctx.beginPath();
			ctx.arc(p.x, p.y, r + 6, k * 6, k * 6 + Math.PI * 1.6);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
	}

	// Ward / Bastion: a translucent hexagon with one dot per charge.
	drawWard(ctx, x, y, charges, bastion, now) {
		if (!(charges > 0)) return;
		const r = 26;
		ctx.strokeStyle = bastion ? 'rgba(255,213,79,0.85)' : 'rgba(128,216,255,0.75)';
		ctx.fillStyle = bastion ? 'rgba(255,213,79,0.1)' : 'rgba(128,216,255,0.1)';
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (let i = 0; i < 6; i++) {
			const a = (i / 6) * TAU + now * 0.5;
			if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
			else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
		}
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		ctx.fillStyle = bastion ? '#ffe082' : '#b3e5fc';
		ctx.beginPath();
		for (let i = 0; i < charges; i++) {
			const cx = x + (i - (charges - 1) / 2) * 7, cy = y - r - 6;
			ctx.moveTo(cx + 2.5, cy);
			ctx.arc(cx, cy, 2.5, 0, TAU);
		}
		ctx.fill();
	}

	// Millstones: two rings of hammers turning opposite ways.
	drawMillstones(ctx, px, py, L, area, tm) {
		for (const [R, dir] of [[L.radius * area, 1], [L.radius2 * area, -1]]) {
			for (let i = 0; i < L.count; i++) {
				const a = dir * orbitAngle(tm, L.rps, i, L.count);
				const x = px + Math.cos(a) * R, y = py + Math.sin(a) * R;
				ctx.save();
				ctx.translate(x, y);
				ctx.rotate(a + tm * 6 * dir);
				ctx.fillStyle = '#90a4ae';
				ctx.strokeStyle = 'rgba(0,0,0,0.7)';
				ctx.lineWidth = 1.5;
				ctx.fillRect(-6, -8, 12, 16);
				ctx.strokeRect(-6, -8, 12, 16);
				ctx.fillStyle = '#eceff1';
				ctx.fillRect(4, -8, 2, 16);
				ctx.restore();
			}
		}
	}

	// Moonblade: four pale sickles circling on a wide ellipse.
	drawMoonblades(ctx, px, py, L, area, tm, now) {
		for (let i = 0; i < L.count; i++) {
			const a = orbitAngle(tm, L.rps, i, L.count);
			const x = px + Math.cos(a) * L.rx * area, y = py + Math.sin(a) * L.ry * area;
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(now * 12 + i);
			ctx.fillStyle = 'rgba(225,245,254,0.3)';
			ctx.beginPath();
			ctx.arc(0, 0, 22, 0, TAU);
			ctx.fill();
			ctx.fillStyle = '#e1f5fe';
			ctx.strokeStyle = '#81d4fa';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(0, 0, 17, -1.9, 1.9);
			ctx.arc(6, 0, 12, 1.7, -1.7, true);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}
	}

	// Blizzard: a ring of drifting snow around the hero.
	drawBlizzard(ctx, x, y, r, now) {
		ctx.fillStyle = 'rgba(179,229,252,0.08)';
		ctx.beginPath();
		ctx.arc(x, y, r, 0, TAU);
		ctx.fill();
		ctx.fillStyle = 'rgba(255,255,255,0.85)';
		ctx.beginPath();
		for (let i = 0; i < 36; i++) {
			const a = i * 2.39996 + now * (0.6 + (i % 3) * 0.2);
			const d = r * (0.25 + ((i * 37) % 75) / 100);
			const sx = x + Math.cos(a) * d, sy = y + Math.sin(a) * d * 0.9;
			ctx.moveTo(sx + 1.8, sy);
			ctx.arc(sx, sy, 1.8, 0, TAU);
		}
		ctx.fill();
	}

	drawSpears(ctx, shots) {
		ctx.lineCap = 'round';
		for (const s of shots) {
			if (s.kind !== SPEAR_K) continue;
			const v = Math.hypot(s.vx, s.vy) || 1;
			const c = s.vx / v, n = s.vy / v;
			ctx.strokeStyle = 'rgba(255,224,178,0.35)';
			ctx.lineWidth = 7;
			ctx.beginPath();
			ctx.moveTo(s.x - c * 60, s.y - n * 60);
			ctx.lineTo(s.x, s.y);
			ctx.stroke();
			ctx.strokeStyle = '#8d6e63';
			ctx.lineWidth = 3;
			ctx.beginPath();
			ctx.moveTo(s.x - c * 34, s.y - n * 34);
			ctx.lineTo(s.x + c * 6, s.y + n * 6);
			ctx.stroke();
			ctx.fillStyle = '#eceff1';
			ctx.beginPath();
			ctx.moveTo(s.x + c * 18, s.y + n * 18);
			ctx.lineTo(s.x + c * 4 - n * 5, s.y + n * 4 + c * 5);
			ctx.lineTo(s.x + c * 4 + n * 5, s.y + n * 4 - c * 5);
			ctx.closePath();
			ctx.fill();
		}
		ctx.lineCap = 'butt';
	}

	// HUD geometry in CSS pixels. Keep the glove on its chosen side as helpers move.
	drawRescue(ctx, game) {
		const state = game.rescueState?.();
		if (!state) { this.rescueSlots = null; return; }
		const z = this.zoom, d = this.dpr, f = game.finale();
		if (!f) return;
		const hand = this.sprites.get('rescue_hand');
		const targets = state.pids ?? [state.pid], occupied = [], people = [];
		for (const row of game.view.b.p) {
			const pid = row[P.pid], p = game.playerPos(pid, {});
			if (p) people.push({ pid, x: p.x, y: p.y, down: row[P.st] === 1 });
		}
		const slots = new Map(), r = 28 * z + 5.5;
		ctx.save();
		ctx.scale(1 / z, 1 / z);
		for (const pid of targets) {
			const body = people.find(p => p.pid === pid);
			if (!body || (!body.down && state.kind !== 3)) continue;
			const x = body.x * z, y = body.y * z;
			const distance = p => Math.hypot(p.x - body.x, p.y - body.y);
			const helper = people.filter(p => !p.down && p.pid !== pid).sort((a, b) => distance(a) - distance(b))[0];
			const side = helper?.x > body.x ? -1 : 1;
			const prev = this.rescueSlots?.get(pid);
			const candidates = prev ? [prev] : [];
			for (const sign of [side, -side]) for (const angle of [15, 35, 60, -15, -35]) candidates.push({ sign, angle });
			let best = Infinity, chosen;
			for (const slot of candidates) {
				const { sign, angle } = slot, a = angle * Math.PI / 180;
				const hx = (Math.round((x + sign * (r + 11) * Math.cos(a)) * d + this.ox) - this.ox) / d;
				const hy = (Math.round((y + (r + 11) * Math.sin(a)) * d + this.oy) - this.oy) / d;
				const sx = hx + this.ox / d, sy = hy + this.oy / d;
				let cost = 0;
				if (sx < 9 || sx > this.w - 9 || sy < 9 || sy > this.h - 9) cost += 100;
				if (Math.hypot(hx - f.cx * z, hy - f.cy * z) > f.r * z - 12) cost += 10;
				for (const zone of [...game.warns, ...game.lordDarks]) {
					const edge = (u, v) => Math.abs(Math.hypot(u - zone.x * z, v - zone.y * z) - zone.r * z);
					if (edge(hx, hy) < 13) cost += 20;
					if (state.kind === 2) for (let deg = -38; deg <= 62; deg += 10) {
						const t = deg * Math.PI / 180;
						if (edge(x + sign * r * Math.cos(t), y + r * Math.sin(t)) < 5) cost += 3;
					}
				}
				for (const p of people) {
					const dx = Math.abs(hx - p.x * z), dy = hy - p.y * z;
					if (dx < 20 * z + 8 && Math.abs(dy + 36 * z) < 9 * z + 8) cost += 5;
					if (p.down && dx < 17 * z + 8 && Math.abs(dy - 47 * z) < 10 * z + 8) cost += 4;
					if (p !== body && Math.hypot(dx, dy) < 19 * z + 9) cost += 6;
				}
				if (occupied.some(p => Math.abs(p.hx - hx) < 17 && Math.abs(p.hy - hy) < 17)) cost += 30;
				if (cost < best) { best = cost; chosen = { slot, hx, hy }; }
				if (!cost) break;
			}
			const { slot, hx, hy } = chosen;
			slots.set(pid, slot);
			occupied.push(chosen);
			if (state.kind === 2) {
				ctx.save();
				ctx.translate(x, y);
				ctx.scale(slot.sign, 1);
				for (const [color, width, k] of [['#151320', 5, 1], ['#80521f', 2.5, 1], ['#f5d68a', 2.5, state.progress]]) {
					ctx.strokeStyle = color;
					ctx.lineWidth = width;
					ctx.beginPath();
					ctx.arc(0, 0, r, -38 * Math.PI / 180, (100 * k - 38) * Math.PI / 180);
					ctx.stroke();
				}
				ctx.restore();
			}
			if (hand) blit(ctx, hand, state.kind - 1, hx, hy, 0.5, false);
		}
		ctx.restore();
		this.rescueSlots = slots;
	}

	drawEvolutionLights(ctx, game, now, beams = false) {
		const { view } = game;
		for (const flight of view.b.flights) {
			const [pid, start, end] = flight;
			if (view.tm < start || (end !== null && view.tm >= end)) continue;
			const pos = view.b.pMap.has(pid) && game.playerPos(pid, this.tmp);
			if (!pos) continue;
			const { x, y } = pos, motion = flightMotion(view, flight);
			if (!this.visible(x, y) && !this.visible(x, y - motion.lift, beams ? -220 : 0)) continue;
			const enlarged = this.lordFrame && pid === game.me;
			if (enlarged) this.scaleAt(ctx, x, y + HERO_FOOT, ENTRANCE_HERO_ZOOM);
			if (beams) {
				const meta = game.meta(pid);
				const sprite = this.sprites.ready && this.sprites.tinted(meta.hero, meta.color);
				this.drawAirHero(ctx, x, y, meta, sprite, motion, now, pid === game.me, pid, true);
			} else drawFlightPlume(ctx, this.sprites, x, y, motion);
			if (enlarged) ctx.restore();
		}
	}

	drawAirHero(ctx, x, y, meta, sprite, motion, now, me, pid, beams = false) {
		const { age, amount, lift } = motion;
		const air = this.sprites.tinted?.('evolution_heroes', meta.color);
		const sheet = air || sprite;
		if (!sheet) {
			if (beams) drawEyeFlares(ctx, this.sprites, x - 3, x + 3, y - lift - 3 + .8 * Math.sin(now * 8), motion);
			else drawHero(ctx, x, y - lift, meta.hero, meta.color, 0, 1, now, me);
			return;
		}
		const size = air ? (2 + amount) / 3 : 1 + .5 * amount;
		const scale = ART * size * 14 / (sheet.body || 14);
		const ox = x - sheet.ax * scale, oy = y + HERO_FOOT - lift - sheet.ay * scale;
		const [eyeX, eyeY] = PROFILE_EYE[meta.hero];
		const pose = air ? airPose(meta.hero, age) : { frame: 1, left: eyeX - 3, right: eyeX + 2, eyeY };
		if (beams) {
			drawEyeFlares(ctx, this.sprites, ox + pose.left * scale, ox + pose.right * scale, oy + pose.eyeY * scale, motion);
			return;
		}
		this.drawHeroSprite(ctx, sheet, x, y, meta.color, air ? 0 : 1, air ? 1 : 0, now, me, false, pid,
			meta, false, pose.frame, lift, size, true);
		// На переднем плане возвращаем только те пиксели луча, которые закрыл сам герой.
		// Вне его силуэта луч остаётся под красным полем, краем предупреждения и вражеским выстрелом.
		const face = this.airLight ??= makeCanvas(144, 144)?.getContext('2d');
		if (!face) return;
		face.clearRect(0, 0, 144, 144);
		face.save();
		face.scale(1 / scale, 1 / scale);
		drawEyeFlares(face, this.sprites, pose.left * scale, pose.right * scale, pose.eyeY * scale, motion);
		face.restore();
		face.globalCompositeOperation = 'destination-in';
		face.drawImage(sheet.img, pose.frame * sheet.cw, 0, sheet.cw, sheet.ch, 0, 0, sheet.cw, sheet.ch);
		face.globalCompositeOperation = 'source-over';
		ctx.drawImage(face.canvas, 0, 0, sheet.cw, sheet.ch, ox, oy, sheet.cw * scale, sheet.ch * scale);
	}

	drawPlayers(ctx, game, now, ownLayer = false) {
		const living = game.ruleset === 'living';
		const aim = living ? game.liveAim : null;
		const split = this.lordFrame || this.apart; // the own hero has a pass of his own
		const b = game.view.b;
		const a = game.view.a;
		const t = game.view.t;
		let mineDrawn = false;
		const targets = this.fallenTargets ??= [];
		// Draw lifters before the fallen without reordering the snapshot.
		const fallen = this.fallenRows ??= [];
		if (!ownLayer) {
			this.heroPanel = null;
			targets.length = fallen.length = 0;
			for (const row of b.p) if (row[P.st] === 1) fallen.push(row);
		}
		const rows = fallen.length ? b.p.filter(row => row[P.st] !== 1).concat(fallen) : b.p;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		for (const row of rows) {
			const pid = row[P.pid];
			const me = pid === game.me;
			const down = row[P.st] === 1;
			if (split && !down && me !== ownLayer) continue;
			const pos = game.playerPos(pid, this.tmp);
			if (!pos) continue;
			const x = pos.x, y = pos.y;
			const flight = flightAt(game.view, pid);
			const motion = flight && flightMotion(game.view, flight);
			const lift = motion?.lift ?? 0;
			if (!this.visible(x, y) && !(flight && this.visible(x, y - lift))) continue;
			// At the entrance the local hero has a separate, enlarged pass. A fall
			// at their feet paints after that hero, still at the original world scale.
			// The same for a companion he bends over in a squad: the fallen must not vanish under his rescuer.
			const atFeet = down && (this.lordFrame ? sameCenter(x, y, game.local)
				: this.apart && !me && this.squad.me && Math.hypot(x - this.squad.me.x, y - this.squad.me.y) < OVERLAP);
			if (ownLayer && down && !atFeet) continue;
			const meta = game.meta(pid);
			if (me) mineDrawn = true;
			if (ownLayer && me && this.lordFrame) this.scaleAt(ctx, x, y + HERO_FOOT, ENTRANCE_HERO_ZOOM);
			let fx, fy;
			if (me) {
				fx = game.local.fx;
				fy = game.local.fy;
			} else {
				const ra = a.pMap.get(pid) || row;
				fx = ra[P.fx] + (row[P.fx] - ra[P.fx]) * t;
				fy = ra[P.fy] + (row[P.fy] - ra[P.fy]) * t;
			}
			const moving = (!ownLayer || me) && this.heroMoving(pid, x, y);
			const ram = !down && !flight && ramPose(game, pid);
			const pose = ram && this.sprites.ready && this.sprites.tinted('ram_thrust', meta.color);
			const sprite = pose || (this.sprites.ready ? this.sprites.tinted(meta.hero, meta.color) : null);
			if (down) {
				if (!atFeet || ownLayer) this.drawDowned(ctx, x, y, meta, row[P.rev] || 0, now, sprite, fx, reviveHelpers(b.p, row));
			} else {
				if (!flight && !living && meta.hero === 'witch' && !row[P.arsenal]?.[8]) this.drawWitchDouble(ctx, row[P.verb], x, y, sprite, meta, fx || 1, fy || 0, now, me);
				// Aim the sprite and marker without changing movement or dash direction.
				const ux = ram ? ram.ux : me && aim ? aim.x : (living && fy ? fx : fx || 1);
				const uy = ram ? ram.uy : me && aim ? aim.y : fy || 0;
				const look = this.heroSkins?.size ? this.heroSkins.get(pid) : null;
				if (ram) drawRamSpear(ctx, this, game, ram, x, y, me);
				if (flight) {
					this.drawAirHero(ctx, x, y, meta, sprite, motion, now, me, pid);
				} else if (pose) {
					const frame = game.view.tm - ram.start > .18 ? 1 : 0;
					this.drawHeroSprite(ctx, pose, x, y, meta.color, ux, uy, now, me, moving, pid, meta, false, frame);
				} else if (look && sprite) {
					const top = y - (look.lift ?? 0), k = look.scale ?? 1;
					look.under?.(ctx, x, top, { fx: ux, fy: uy, moving });
					if (!look.hide) {
						ctx.save();
						ctx.globalAlpha *= look.alpha ?? 1;
						ctx.translate(x, top + HERO_FOOT);
						if (look.rot) ctx.rotate(look.rot);
						ctx.scale(k * (look.sx ?? 1), k * (look.sy ?? 1));
						this.drawHeroSprite(ctx, sprite, 0, -HERO_FOOT, meta.color, ux, uy, now, me, look.moving ?? moving, pid,
							look.sign === false ? { ...meta, hat: null } : meta, !living);
						ctx.restore();
					}
					look.over?.(ctx, x, top, { fx: ux, fy: uy, moving });
				} else if (sprite) this.drawHeroSprite(ctx, sprite, x, y, meta.color, ux, uy, now, me, moving, pid, meta, !living);
				else drawHero(ctx, x, y, meta.hero, meta.color, ux, uy, now, me);
				const wl = visualWeapons(row[P.w]);
				// #151 wave 2: Бастион as an item (own belt, or another hero's awakening seen as an event).
				const bastion = wl.some((w) => Array.isArray(w) && w[0] === 'bastion') || (me ? game.relics.includes('bastion') : game.awakened.get(pid) === 'bastion');
				const lineShield = row[P.arsenal]?.[1] === GUARD ? 1 : 0;
				this.drawWard(ctx, x, y, wardCharges(row, game.view.b, game.view.tm) + lineShield, bastion, lineShield && this.calm() ? 0 : now);
				const light = game.lights.get(pid);
				if (light?.beacon && light.end > game.view.tm) this.drawBeacon(ctx, x, y, EVOS.beacon.levels[0], game.areaMul(pid), game.view.tm, pid);
				if (row[P.heroShield]) {
					ctx.strokeStyle = '#a5e5ff';
					ctx.lineWidth = 1.7;
					ctx.beginPath();
					ctx.arc(x, y, 22, 0, TAU);
					ctx.stroke();
				}
			}
			// Name and hp.
			ctx.font = '600 12px system-ui, sans-serif';
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(0,0,0,0.85)';
			// Keep the normal height. Leave the halo point clear, with the name beside it.
			const look = down ? null : this.heroSkins?.get(pid); // #687 above a grown or flying hero
			let ny = sprite && !down ? y - 40 - (look?.name ?? 53 * Math.max(0, (look?.scale ?? 1) - 1)) : y - (down && this.sprites.get('down_sign') ? NAME_FALLEN : 34);
			if (flight) ny = y + HERO_FOOT - lift - (2 + motion.amount) / 3 * 135 * ART - 8;
			else if (look?.nameBelow) ny = y + (me && this.signs?.cap ? 58 : 44); // Под полосами и ячейками Пружины.
			else if (!down && fallen.length) {
				for (const other of fallen) {
					const p = game.playerPos(other[P.pid], this.tmp);
					if (p && sameCenter(x, y, p)) {
						ny = y - NAME_FALLEN - 14;
						break;
					}
				}
			}
			let nx = x;
			const g = this.guard;
			const overGuard = g && g.tick < 30 && ((Math.abs(ny - g.ay) < 24 && Math.abs(x - g.ax) < 24)
				|| (Math.abs(ny - g.by) < 24 && Math.abs(x - g.bx) < 24));
			if (sprite && meta.hat || overGuard) {
				const roomLeft = x - this.camX + this.w / (2 * this.zoom);
				const left = roomLeft > ctx.measureText(meta.name).width + 20;
				ctx.textAlign = left ? 'right' : 'left';
				nx += (left ? -1 : 1) * (overGuard ? 24 : 18);
			}
			if (flight) {
				// Длинное имя, в том числе отведённое вбок шляпой, остаётся выше верхней точки взмаха.
				const width = ctx.measureText(meta.name).width;
				const reach = Math.abs(nx - x) + width * (ctx.textAlign === 'center' ? .5 : 1);
				const scale = ART * (2 + motion.amount) / 3;
				const highestEye = y + HERO_FOOT - lift + (26 - 135) * scale;
				ny = Math.min(ny, highestEye - Math.min(reach, 192) * Math.tan(20 * Math.PI / 180) - 10);
			}
			if (!ownLayer && down && game.numbers.length && this.onScreen(this.toScreen(x, y, this.tmp))) {
				targets.push({
					x, y, scale: me && this.lordFrame ? Math.max(1, ENTRANCE_HERO_ZOOM / this.zoom) : 1,
					rev: row[P.rev], body: fallenBody(sprite, fx < -0.2, x, y),
					name: textBounds(ctx, meta.name, nx, ny),
				});
			}
			if (atFeet && !ownLayer || down && this.fallenHidden?.has(pid)) { // #695: his pointer carries the name
				ctx.textAlign = 'center';
				continue;
			}
			if (me && this.arrowBox) {
				const name = textBounds(ctx, meta.name, nx, ny);
				this.protectHero(ctx, Math.min(x - 32, name.left), Math.min(y - 32, name.top),
					Math.max(x + 32, name.right), Math.max(y + 32, name.bottom));
			}
			ctx.strokeText(meta.name, nx, ny);
			ctx.fillStyle = me ? '#ffffff' : meta.color;
			ctx.fillText(meta.name, nx, ny);
			const kit = kitAt(game.view,pid);
			if (kit && this.bossGear) {
				const name = textBounds(ctx,meta.name,nx,ny);
				let crownTop=y-27, crownX=x;
				if (kit.ids.includes('cursed-crown') && sprite) {
					const scale=ART*14/(sprite.body || 14), k=moving ? walkFrame(sprite,now,pid) : 0;
					const halo=sprite.hatHalo?.[k] ?? sprite.hatHalo?.[0];
					crownTop=y+HERO_FOOT+((sprite.tops?.[k] ?? sprite.box?.[1] ?? 0)-sprite.ay)*scale;
					if (halo) {
						crownX=x+(fx < -.2 ? -1 : 1)*(halo[0]-sprite.ax)*scale;
						const hat=meta.hat && this.sprites.get('hat_'+meta.hat);
						if (hat) {
							const k=walkFrame(hat,now,pid), age=(performance.now()-meta.hatAt)/1000;
							const drop=age<SIGN_DROP ? SIGN_DROP_H*(1-age/SIGN_DROP)**2 : 0;
							const top=y+HERO_FOOT+(halo[1]-sprite.ay)*scale+((hat.tops?.[k] ?? 0)-hat.ay)*ART-drop;
							crownTop=Math.min(crownTop,top);
						}
					}
				}
				if (kit.ids.includes('cursed-crown') && name.right > crownX-19 && name.left < crownX+19
					&& name.bottom > crownTop-29 && name.top < crownTop) crownTop=Math.min(crownTop,name.top-2);
				this.bossGear(ctx,this.sprites,kit,x,y,name.right,ny,me,game.view.tm,crownTop,crownX,fx);
			}
			ctx.textAlign = 'center';
			if (!down) {
				const hp = Math.max(0, Math.min(1, displayHealth(game, b, row) / (row[P.maxHp] || 1)));
				ctx.fillStyle = 'rgba(0,0,0,0.65)';
				ctx.fillRect(x - 16, y + 22, 32, 4);
				ctx.fillStyle = hp > 0.35 ? '#66bb6a' : '#ef5350';
				ctx.fillRect(x - 16, y + 22, 32 * hp, 4);
				if (!living) this.drawVerbBar(ctx, pid, meta.hero, row[P.verb], x, y + 29, me, now, b.mob?.find((r) => r[0] === pid), game.view.tm, !!game.forgeLevels);
				this.drawHordeHeroStatus(ctx, game, pid, x, y, now);
			}
			if (ownLayer && me && this.lordFrame) ctx.restore();
		}
		// The own hero is drawn even before the first snapshot that contains it.
		if ((!split || ownLayer) && !mineDrawn && game.me !== null && game.running && !game.isDirector() && !b.pMap.has(game.me)) {
			if (this.lordFrame) this.scaleAt(ctx, game.local.x, game.local.y + HERO_FOOT, ENTRANCE_HERO_ZOOM);
			const meta = game.meta(game.me);
			const sprite = this.sprites.ready ? this.sprites.tinted(meta.hero, meta.color) : null;
			const fx = aim?.x ?? game.local.fx, fy = aim?.y ?? game.local.fy;
			if (sprite) this.drawHeroSprite(ctx, sprite, game.local.x, game.local.y, meta.color, fx, fy, now, true, false, game.me, meta, !living);
			else drawHero(ctx, game.local.x, game.local.y, meta.hero, meta.color, fx, fy, now, true);
			if (this.lordFrame) ctx.restore();
		}
	}

	// #232/#387: the verb gauge under the hp bar, for every hero (interface layer): «Гон», жар, колокол, заряды сети,
	// лужи лаборатории, Страж — накопление стойки и «Твёрдость», Ведьма и Копейщица — готовность рывка (засада / таран,
	// с возвратами). Pixel style (pm/sprite-audit.md §3): whole world pixels, a 1 px near-black outline, opaque fills,
	// no blur — charging is the hero's colour dimmed, full is bright with a highlight and a stepped blink, firing is a
	// short stepped white frame. Allies are drawn darker, not translucent.
	// `steady` (#676): the arrows beside the gauge mark a ready dash, so a full gauge does not blink. For the alchemist
	// it is only the cap of puddles, for the bell it can wait for the dash.
	drawVerbBar(ctx, pid, hero, verb, x, y, me, now, mob = null, tm = 0, steady = false) {
		const frac = verbFrac(hero, verb, mob, tm);
		if (frac === null) return;
		const st = (this.verbBars ??= new Map()).get(pid) ?? { frac: 0, mode: 0, flashAt: -Infinity };
		this.verbBars.set(pid, st);
		// Страж switches meaning (build-up → firmness): a change of mode is not a fire.
		const mode = hero === 'knight' && Array.isArray(verb) && verb[0] ? 1 : 0;
		if (mode === st.mode && st.frac >= 0.99 && frac < 0.5) st.flashAt = now;
		st.frac = frac;
		st.mode = mode;
		const base = HEROES[hero]?.color ?? '#ffffff', dim = me ? 1 : 0.7;
		const w = 32, h = 3, x0 = Math.round(x - w / 2), y0 = Math.round(y);
		const full = frac >= 1;
		ctx.fillStyle = '#0b0d0c';
		ctx.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
		ctx.fillStyle = shade(base, 0.28 * dim);
		ctx.fillRect(x0, y0, w, h);
		const fw = full ? w : Math.round(w * frac);
		if (fw > 0) {
			ctx.fillStyle = shade(base, (full ? 1 : 0.68) * dim);
			ctx.fillRect(x0, y0, fw, h);
			ctx.fillStyle = shade(base, (full ? 1.45 : 0.9) * dim);
			ctx.fillRect(x0, y0, fw, 1); // top highlight row
		}
		if (full && !steady && Math.floor(now * 4) % 2 === 0) {
			// Full: the outline blinks in the hero's bright colour (two steps, no glow).
			ctx.fillStyle = shade(base, 1.3 * dim);
			ctx.fillRect(x0 - 1, y0 - 2, w + 2, 1);
			ctx.fillRect(x0 - 1, y0 + h + 1, w + 2, 1);
			ctx.fillRect(x0 - 2, y0 - 1, 1, h + 2);
			ctx.fillRect(x0 + w + 1, y0 - 1, 1, h + 2);
		}
		const flash = (now - st.flashAt) / 0.45;
		if (flash >= 0 && flash < 1 && !(steady && (this.lite || this.calm()))) {
			// Fired: a white 1 px frame that steps outward three times.
			const g = 2 + 2 * Math.floor(flash * 3);
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(x0 - g, y0 - g, w + 2 * g, 1);
			ctx.fillRect(x0 - g, y0 + h + g - 1, w + 2 * g, 1);
			ctx.fillRect(x0 - g, y0 - g, 1, h + 2 * g);
			ctx.fillRect(x0 + w + g - 1, y0 - g, 1, h + 2 * g);
		}
	}

	// #232: Ведьма's double — her own sprite, translucent, where she stood 1.5 s ago (snapshot p[15]).
	drawWitchDouble(ctx, verb, x, y, sprite, meta, fx, fy, now, me) {
		if (!Array.isArray(verb) || Math.hypot(verb[0] - x, verb[1] - y) < 10) return;
		ctx.save();
		ctx.globalAlpha = me ? 0.6 : 0.4;
		if (sprite) blit(ctx, sprite, 0, verb[0], verb[1] + HERO_FOOT, ART * 14 / (sprite.body || 14), fx < -0.2);
		else drawHero(ctx, verb[0], verb[1], meta.hero, meta.color, fx, fy, now, false);
		ctx.restore();
	}

	// Smoothed speed from rendered positions; works the same for the local hero and interpolated others.
	heroMoving(pid, x, y) {
		let m = this.heroMotion.get(pid);
		if (!m) {
			if (this.heroMotion.size > 32) this.heroMotion.clear();
			m = { x, y, v: 0 };
			this.heroMotion.set(pid, m);
		}
		const dt = Math.max(1e-3, this.dt || 0.016);
		const v = Math.hypot(x - m.x, y - m.y) / dt;
		m.v += (Math.min(v, 1000) - m.v) * Math.min(1, dt * 10);
		m.x = x;
		m.y = y;
		return m.v > 25;
	}

	// Объединяем нарисованные части героя в CSS-пикселях с учётом камеры, тряски и позы.
	protectHero(ctx, left, top, right, bottom) {
		const m = ctx.getTransform();
		const b = this.heroPanel ??= { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
		for (const x of [left, right]) for (const y of [top, bottom]) {
			const px = (m.a * x + m.c * y + m.e) / this.dpr, py = (m.b * x + m.d * y + m.f) / this.dpr;
			b.l = Math.min(b.l, px); b.r = Math.max(b.r, px);
			b.t = Math.min(b.t, py); b.b = Math.max(b.b, py);
		}
	}

	drawHeroSprite(ctx, s, x, y, color, fx, fy, now, me, moving, pid, meta = null, marker = true, frame = null, lift = 0, size = 1, airborne = false) {
		const r = 14;
		ctx.fillStyle = 'rgba(0,0,0,0.38)';
		ctx.beginPath();
		ctx.ellipse(x, y + r * 0.95, r * 1.05, r * 0.38, 0, 0, TAU);
		ctx.fill();
		const apart = me && this.apart;
		if (me) {
			ctx.beginPath();
			ctx.ellipse(x, y + r * 0.95, r * 1.5, r * 0.55, 0, 0, TAU);
			if (apart) {
				ctx.strokeStyle = 'rgba(24,6,10,0.5)';
				ctx.lineWidth = 4;
				ctx.stroke();
			}
			ctx.strokeStyle = apart ? 'rgba(255,244,214,0.7)' : 'rgba(255,255,255,0.25)';
			ctx.lineWidth = 2;
			ctx.stroke();
		}
		y -= lift;
		const len = Math.hypot(fx, fy) || 1;
		const ux = fx / len, uy = fy / len;
		if (marker) {
			const alpha = ctx.globalAlpha;
			ctx.fillStyle = color;
			ctx.globalAlpha = 0.85 * alpha;
			ctx.beginPath();
			ctx.moveTo(x + ux * (r + 10), y + uy * (r + 10));
			ctx.lineTo(x + ux * (r + 2) - uy * 6, y + uy * (r + 2) + ux * 6);
			ctx.lineTo(x + ux * (r + 2) + uy * 6, y + uy * (r + 2) - ux * 6);
			ctx.closePath();
			ctx.fill();
			ctx.globalAlpha = alpha;
		}
		const k = frame ?? (moving ? walkFrame(s, now, pid) : 0), scale = ART * size * r / (s.body || r);
		if (me && this.arrowBox) {
			const left = x - (ux < -0.2 ? s.cw - s.ax : s.ax) * scale, top = y + HERO_FOOT - s.ay * scale;
			this.protectHero(ctx, left, top, left + s.cw * scale, top + s.ch * scale);
		}
		if (meta?.hat) this.drawHat(ctx, s, k, x, y + HERO_FOOT, scale, ux < -0.2, meta, now, pid);
		// Воздушный лист уже несёт мягкий золотой свет по краю фигуры.
		blit(ctx, apart && !airborne ? dress(s, null, 'own') : s, k, x, y + HERO_FOOT, scale, ux < -0.2);
	}

	// #502: all signs float behind the hero. The glint lights only the strip's own pixels.
	drawHat(ctx, s, k, x, y, scale, flip, meta, now, pid) {
		const hs = this.sprites.get('hat_' + meta.hat);
		const p = s.hatHalo?.[k] ?? s.hatHalo?.[0];
		if (!hs || !p) return;
		const hx = x + (flip ? s.ax - p[0] : p[0] - s.ax) * scale;
		let hy = y + (p[1] - s.ay) * scale;
		const since = meta.hatAt == null ? Infinity : (performance.now() - meta.hatAt) / 1000;
		const frame = walkFrame(hs, now, pid);
		if (since < SIGN_DROP) hy -= SIGN_DROP_H * (1 - since / SIGN_DROP) ** 2;
		blit(ctx, hs, frame, hx, hy, ART, flip);
		if (since > SIGN_DROP - 0.15 && since < SIGN_DROP) {
			ctx.save();
			ctx.globalCompositeOperation = 'lighter';
			ctx.globalAlpha *= 0.35 * Math.sin(Math.PI * (SIGN_DROP - since) / 0.15);
			blit(ctx, hs, frame, hx, hy, ART, flip);
			ctx.restore();
		}
	}

	// #695: a hand with a red cross board over every fallen hero. It stands above the crowd, the effects and the darkness, so
	// a teammate is found at a glance. It rises when he falls, the name goes above it.
	drawFallenSigns(ctx, game, now) {
		const s = this.sprites.get('down_sign'), b = game.view.b;
		if (!s || !b) return;
		for (const row of b.p) {
			if (row[P.st] !== 1) continue;
			const pid = row[P.pid], pos = game.playerPos(pid, this.tmp);
			if (!pos || !this.visible(pos.x, pos.y) || this.fallenHidden?.has(pid)) continue; // a pointer speaks for him
			const up = Math.min(1, this.fallenFor(pid, now) / 0.25);
			const k = this.calm() ? 1 : Math.floor(now * s.fps + pid * 1.7) % s.frames;
			blit(ctx, s, k, pos.x, pos.y - 4, SIGN_SCALE * (0.4 + 0.6 * up), false);
		}
	}

	drawDowned(ctx, x, y, meta, rev, now, sprite, fx, helpers = 0) {
		ctx.fillStyle = 'rgba(0,0,0,0.35)';
		ctx.beginPath();
		ctx.ellipse(x, y + 8, 20, 7, 0, 0, TAU);
		ctx.fill();
		if (sprite) {
			if (meta.hat) this.drawHat(ctx, sprite, 0, x, y + HERO_FOOT, ART * 14 / (sprite.body || 14), fx < -0.2, meta, now, meta.pid ?? 0);
			blit(ctx, sprite, sprite.frames - 1, x, y + HERO_FOOT, ART * 14 / (sprite.body || 14), fx < -0.2);
		}
		else {
			ctx.fillStyle = '#5f6370';
			ctx.beginPath();
			ctx.ellipse(x, y + 4, 17, 9, 0, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = meta.color;
			ctx.lineWidth = 2;
			ctx.stroke();
			ctx.fillStyle = '#e8e9f3';
			ctx.font = '700 14px system-ui, sans-serif';
			ctx.fillText('✝', x, y + 3);
		}
		// Revive ring.
		const pulse = 0.5 + Math.sin(now * 5) * 0.2;
		ctx.beginPath();
		ctx.arc(x, y, REVIVE_RING, 0, TAU);
		ctx.strokeStyle = 'rgba(8,10,18,0.75)';
		ctx.lineWidth = RING_WIDTH + 3;
		ctx.stroke();
		ctx.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.6})`;
		ctx.lineWidth = RING_WIDTH;
		ctx.stroke();
		if (rev > 0) {
			ctx.strokeStyle = '#81c784';
			ctx.lineWidth = PROGRESS_WIDTH;
			ctx.beginPath();
			ctx.arc(x, y, REVIVE_RING, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, rev / 100));
			ctx.stroke();
			// #338: two or more allies lifting together lift faster; show how many hands are on him.
			if (helpers >= 2) {
				// Under the ring, between the lifters' health bars: their names cover the space above it.
				ctx.save();
				ctx.font = '800 13px system-ui, sans-serif';
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				const label = '×' + helpers, w = ctx.measureText(label).width + 10, ly = y + 47;
				ctx.fillStyle = 'rgba(8,11,18,0.8)';
				ctx.strokeStyle = '#81c784';
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.roundRect(x - w / 2, ly - 9, w, 18, 9);
				ctx.fill();
				ctx.stroke();
				ctx.fillStyle = '#a5f0a8';
				ctx.fillText(label, x, ly + 0.5);
				ctx.restore();
			}
		}
	}

	// До 90 мс «Корона» бьёт поверх тел. Обрывки рисуются в проходе земли.
	drawFirecrackers(ctx, rings, tm, front) {
		if (!rings.length) return;
		const art = this.sprites.get('forge_firecracker');
		if (!art) {
			// Кольцо группы рисуется над толпой, до красной кромки предупреждения.
			if (front) this.drawRings(ctx, this.game, rings, true);
			return;
		}
		const cores = this.firecrackerCores ??= [];
		if (front) cores.length = 0;
		const limit = front ? MAX_FIRECRACKER_CORES : MAX_FIRECRACKER_TAILS;
		let draws = 0;
		for (let i = rings.length - 1; i >= 0 && draws < limit; i--) {
			const r = rings[i];
			if (!r.blastCount || r.born > tm || r.t >= .26 || (r.t + 1e-9 < FIRECRACKER_CORE_TIME) !== front) continue;
			const reach = r.r1;
			if (r.x + reach < this.vx0 || r.x - reach > this.vx1 || r.y + reach < this.vy0 || r.y - reach > this.vy1) continue;
			const seed = hash2(Math.round(r.x) + Math.round((r.born ?? 0) * 1000), Math.round(r.y));
			const phase = (seed & 255) / 255;
			let frame, size;
			if (front) {
				// Сначала разнести яркие центры. Кончики пламени могут пересекаться.
				if (cores.some(q => (q.x - r.x) ** 2 + (q.y - r.y) ** 2 < (.70 * (q.r1 + r.r1)) ** 2)) continue;
				cores.push(r);
				const peak = .022 + .05 * phase;
				const growth = r.t < peak ? .64 + .36 * r.t / peak : 1 - .26 * (r.t - peak) / (FIRECRACKER_CORE_TIME - peak);
				frame = 0;
				// Пламя занимает около 4/5 ширины ячейки; на пике его радиус близок к серверному.
				size = reach * (2.32 + .06 * (r.blastCount - 1)) * growth;
				ctx.globalAlpha = 1;
			} else {
				frame = r.t < .126 + .035 * phase ? 1 : 2;
				size = reach * (1.90 + 1.5 * (r.t - FIRECRACKER_CORE_TIME));
				ctx.globalAlpha = Math.min(1, (.26 - r.t) / .060);
			}
			this.rotBlit(ctx, art, frame, r.x, r.y, (seed >>> 8) / 0x1000000 * TAU, size / art.cw);
			draws++;
		}
		if (draws) {
			this.endRot(ctx);
			ctx.globalAlpha = 1;
		}
	}

	drawRings(ctx, game, rings, blastGroups = false) {
		for (const r of rings) {
			if (!!r.blastCount !== blastGroups || (blastGroups && r.born > game.view.tm)) continue;
			const k = r.t / r.life;
			let x = r.x, y = r.y;
			if (r.pid !== undefined) {
				const p = game.playerPos(r.pid, this.tmp);
				if (p) { x = p.x; y = p.y; }
			}
			const loud = this.squad?.loud(r.by) ?? 1;
			ctx.globalAlpha = (1 - k) * loud;
			const rr = r.r0 + (r.r1 - r.r0) * (r.frost || r.fill ? 1 - (1 - k) * (1 - k) : k);
			if (r.fill) {
				ctx.fillStyle = r.color;
				ctx.globalAlpha = (1 - k) * 0.35 * (this.squad?.fill(r.by) ?? 1);
				ctx.beginPath();
				ctx.arc(x, y, rr, 0, TAU);
				ctx.fill();
				ctx.globalAlpha = (1 - k) * loud;
			}
			ctx.strokeStyle = r.color;
			ctx.lineWidth = r.frost ? 5 : 3;
			ctx.beginPath();
			ctx.arc(x, y, rr, 0, TAU);
			ctx.stroke();
			if (r.frost) {
				// Ice shards riding the wave.
				ctx.fillStyle = '#e1f5fe';
				ctx.beginPath();
				for (let i = 0; i < 12; i++) {
					const a = (i / 12) * TAU + r.r1 * 0.01;
					const cx = x + Math.cos(a) * rr, cy = y + Math.sin(a) * rr;
					ctx.moveTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7);
					ctx.lineTo(cx - Math.sin(a) * 3, cy + Math.cos(a) * 3);
					ctx.lineTo(cx + Math.sin(a) * 3, cy - Math.cos(a) * 3);
					ctx.closePath();
				}
				ctx.fill();
			}
		}
		ctx.globalAlpha = 1;
	}

	drawChainStorm(ctx, game) {
		const sheet = this.sprites.get('chain_storm');
		for (const z of game.zaps) {
			if (z.born === undefined) continue;
			const [x, y, tx, ty] = z.pts, length = Math.hypot(tx - x, ty - y);
			const phase = Math.min(2, Math.floor(Math.max(0, z.t - .21) * 10));
			if (z.thunder && z.t < .25) {
				const burst = this.sprites.get('path_thunder') || this.sprites.get('evo_stormcaller_foot');
				if (burst) {
					const r = z.thunder;
					ctx.save();
					ctx.globalAlpha *= z.by === game.me ? 1 : .5;
					ctx.drawImage(burst.img, Math.min(Math.floor(z.t * 12), burst.frames - 1) * burst.cw, 0, burst.cw, burst.ch,
						tx - r, ty - r, 2 * r, 2 * r);
					ctx.restore();
				}
			}
			ctx.save();
			ctx.globalAlpha = (z.by === game.me ? 1 : .5) * (z.repeat ? .7 : 1);
			ctx.translate(x, y);
			ctx.rotate(Math.atan2(ty - y, tx - x));
			const height = z.focused ? 60 : z.branch ? 17 : 42;
			if (sheet) {
				ctx.imageSmoothingEnabled = false;
				ctx.drawImage(sheet.img, (phase + (z.gold ? 3 : 0)) * sheet.cw, 0, sheet.cw, sheet.ch,
					0, -height / 2, Math.max(3, length), height);
				if (z.t < .2 && sheet.frames >= 8) {
					// Контакт сохраняет круглый блик даже между соседними телами.
					const size = 19 - 35 * z.t;
					ctx.drawImage(sheet.img, (z.gold ? 7 : 6) * sheet.cw, 0, sheet.ch, sheet.ch,
						length - size / 2, -size / 2, size, size);
				}
			} else {
				ctx.strokeStyle = z.gold ? ['#fffbde', '#fff28e', '#ffcf59'][phase] : ['#e4fbff', '#9deaff', '#67bfff'][phase];
				ctx.lineWidth = (z.focused ? 10 : z.branch ? 3 : 7) - phase * .7;
				ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(length * .45, -height * .2);
				ctx.lineTo(length * .55, height * .2); ctx.lineTo(Math.max(3, length), 0); ctx.stroke();
			}
			ctx.restore();
		}
	}

	drawEffects(ctx, game) {
		this.drawRings(ctx, game, game.rings);
		this.drawArcs(ctx, game);

		// «Уголёк»: a coal arcs from a killed enemy to its neighbour (atlas only, no vector stand-in).
		const coal = game.coals?.length && this.sprites.ready ? this.sprites.get('ember_coal') : null;
		if (coal) {
			for (const c of game.coals) {
				const k = c.t / COAL_LIFE, x = c.x1 + (c.x2 - c.x1) * k, y = c.y1 + (c.y2 - c.y1) * k - Math.sin(k * Math.PI) * 26;
				const a = Math.atan2(c.y2 - c.y1, c.x2 - c.x1);
				ctx.save();
				ctx.translate(x, y);
				ctx.rotate(a);
				blit(ctx, coal, Math.floor(c.t * coal.fps) % coal.frames, 0, 0, ART, false);
				ctx.restore();
			}
		}
		// Lightning.
		if (game.zaps.length) {
			ctx.lineJoin = 'round';
			for (const z of game.zaps) {
				if (z.born !== undefined) continue;
				const k = z.t / 0.25;
				const pts = z.pts;
				ctx.globalAlpha = (1 - k) * (this.squad?.loud(z.by) ?? 1);
				ctx.beginPath();
				ctx.moveTo(pts[0], pts[1]);
				for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
				if (!this.lite) {
					ctx.strokeStyle = z.color ?? 'rgba(129,212,250,0.45)';
					ctx.lineWidth = 9;
					ctx.stroke();
				}
				ctx.strokeStyle = '#ffffff';
				ctx.lineWidth = 2.5;
				ctx.stroke();
				if (this.lite) continue;
				ctx.fillStyle = 'rgba(179,229,252,0.5)';
				ctx.beginPath();
				ctx.arc(pts[pts.length - 2], pts[pts.length - 1], 16 * (1 - k) + 4, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
		}

		// Particles; dimmed over the finale Lord like the numbers below.
		const lords = this.ecount[BOSS_T];
		for (const p of game.particles) {
			ctx.globalAlpha = (1 - p.t / p.life) * (lords && this.overLord(p.x, p.y) ? LORD_FX_ALPHA : 1);
			ctx.fillStyle = p.color;
			ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
		}
		ctx.globalAlpha = 1;

		// Damage numbers; over the finale Lord's body they are dimmed so his figure stays readable (Issue #42).
		if (game.numbers.length) {
			// Keep stacked hits above the moving hands. Only the tides and stun use the stronger fade.
			const signal = lordGesture(game);
			const pose = signal && this.sprites.get('lord_' + signal.kind);
			const fade = pose && (signal.kind === 'ebb' || signal.kind === 'flood' || signal.kind === 'crash');
			const lordAlpha = fade ? 0.04 : LORD_FX_ALPHA;
			// The finale has a single Lord. Leave the usual 10 px gap above his silhouette.
			const top = pose && !fade && lords ? this.ey[BOSS_T][0] - LORD_MARK_R - 10 : Infinity;
			// #701: only a crit names its author. In a squad the plain numbers are smaller and paler for everybody.
			const team = !!this.squad?.on;
			this.squad?.thin(game.numbers);
			ctx.font = `800 ${team ? 12 : 14}px system-ui, sans-serif`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.lineWidth = team ? 2 : 3;
			ctx.strokeStyle = 'rgba(0,0,0,0.8)';
			for (const n of game.numbers) {
				if (n.crit || team && n.quiet) continue;
				const k = n.t / 0.8;
				const rise = k * 26;
				const over = lords && this.overLord(n.x, n.y - rise);
				const y = (over ? Math.min(n.y, top) : n.y) - rise;
				if (coversFallen(ctx, this.fallenTargets, n.v, n.x, y)) continue;
				ctx.globalAlpha = (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4) * (over ? lordAlpha : 1) * (team ? TEAM_NUMBER : 1);
				ctx.strokeText(n.v, n.x, y);
				ctx.fillStyle = n.healing ? '#f5d68a' : n.fire ? '#ff7a2f' : n.v >= 30 ? '#ffb74d' : '#ffffff';
				ctx.fillText(n.v, n.x, y);
			}
			// Crits: 40% bigger, yellow, with «!»; own ones brighter than allies'.
			ctx.font = '900 20px system-ui, sans-serif';
			ctx.lineWidth = 4;
			for (const n of game.numbers) {
				if (!n.crit || team && n.quiet) continue;
				const k = n.t / 0.8;
				const pop = k < 0.15 ? 1 + (0.15 - k) * 3 : 1;
				const rise = k * 30;
				const over = lords && this.overLord(n.x, n.y - rise);
				const y = (over ? Math.min(n.y, top) : n.y) - rise;
				const scale = pop * (team && !n.mine ? 0.75 : 1);
				if (coversFallen(ctx, this.fallenTargets, n.v + '!', n.x, y, scale)) continue;
				ctx.globalAlpha = (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4) * (n.mine ? 1 : team ? TEAM_NUMBER : 0.7)
					* (over ? lordAlpha : 1);
				ctx.save();
				ctx.translate(n.x, y);
				ctx.scale(scale, scale);
				ctx.strokeText(n.v + '!', 0, 0);
				ctx.fillStyle = n.mine ? '#ffeb3b' : '#fff59d';
				ctx.fillText(n.v + '!', 0, 0);
				ctx.restore();
			}
			ctx.globalAlpha = 1;
		}
	}

	overLord(x, y) {
		const xs = this.ex[BOSS_T], ys = this.ey[BOSS_T], rr = LORD_MARK_R * LORD_MARK_R;
		for (let k = 0; k < this.ecount[BOSS_T]; k++) {
			const dx = x - xs[k], dy = y - ys[k];
			if (dx * dx + dy * dy < rr) return true;
		}
		return false;
	}

	// Issue #42: the finale Lord's cues on top of effects and numbers, in the language of the telegraphs (thin strokes over
	// a dark under-stroke, never a fill): a windup ring while he winds up, a flat ground ring at his feet in the window
	// after his hit (it empties as the window runs out). v43: no permanent outline — in the duel the arena holds only him
	// (the owner's signal on the gold contour of #108); a «staggered» pose for the window is an asset for Codex.
	// Kept in simplified effects because it is needed to dodge and to hit in time.
	drawBossMarks(ctx, now) {
		const n = this.ecount[BOSS_T];
		if (!n) return;
		const xs = this.ex[BOSS_T], ys = this.ey[BOSS_T], st = this.est[BOSS_T], R = ENEMIES.boss.r;
		const open = Math.min(1, (this.lordOpen ?? 0) / (this.lordOpenR ? FINALE.open.bonus : FINALE.open.crash));
		if (open > 0 && this.lordOpenR > 0) {
			// #208 «Сердце открыто»: a gold ring of the bonus radius — stand inside it to hit him harder.
			ctx.beginPath();
			for (let k = 0; k < n; k++) {
				ctx.moveTo(xs[k] + this.lordOpenR, ys[k]);
				ctx.arc(xs[k], ys[k], this.lordOpenR, 0, TAU);
			}
			ctx.lineWidth = this.lordFrame ? Math.max(5, 2.6 / this.zoom) : 5;
			ctx.strokeStyle = 'rgba(10,0,0,0.5)';
			ctx.stroke();
			ctx.lineWidth = this.lordFrame ? Math.max(3, 1.55 / this.zoom) : 3;
			ctx.setLineDash([14, 8]);
			ctx.lineDashOffset = -now * 30;
			ctx.strokeStyle = `rgba(255,213,79,${(0.45 + 0.5 * open).toFixed(2)})`;
			ctx.stroke();
			ctx.setLineDash([]);
		}
		if (open > 0) {
			const fy = R * 0.85, rx = R * 1.3, ry = R * 0.42;
			ctx.beginPath();
			for (let k = 0; k < n; k++) {
				ctx.moveTo(xs[k] + rx, ys[k] + fy);
				ctx.ellipse(xs[k], ys[k] + fy, rx, ry, 0, 0, TAU * open);
			}
			ctx.lineWidth = this.lordFrame ? Math.max(4, 2.6 / this.zoom) : 4;
			ctx.strokeStyle = 'rgba(10,0,0,0.6)';
			ctx.stroke();
			ctx.lineWidth = this.lordFrame ? Math.max(2, 1.55 / this.zoom) : 2;
			ctx.strokeStyle = 'rgba(255,224,130,0.9)';
			ctx.stroke();
		}
		// Living attacks already carry their own warning and timing.
		if (this.game?.ruleset === 'living' && (this.guard || lordGesture(this.game)?.cast)) return;
		const p = 0.5 + 0.5 * Math.sin(now * 18);
		const wr = R * (1.6 + 0.12 * p);
		ctx.beginPath();
		let wind = false;
		for (let k = 0; k < n; k++) {
			if (!(st[k] & ST.windup)) continue;
			wind = true;
			ctx.moveTo(xs[k] + wr, ys[k]);
			ctx.arc(xs[k], ys[k], wr, 0, TAU);
		}
		if (!wind) return;
		ctx.lineWidth = 4;
		ctx.strokeStyle = 'rgba(20,0,0,0.55)';
		ctx.stroke();
		ctx.lineWidth = 2;
		ctx.strokeStyle = `rgba(255,138,128,${(0.6 + 0.35 * p).toFixed(2)})`;
		ctx.stroke();
	}

	// v21 finale: darkness outside the ring (one even-odd fill, no blur or gradients), its edge, the absorbed horde.
	drawFinale(ctx, game, now, x0, y0, x1, y1) {
		const a = game.absorb;
		if (a) {
			// Threads shrink towards the middle of the ring within 0.8 s.
			const k = Math.min(1, a.t / 0.8);
			ctx.strokeStyle = `rgba(74, 20, 140, ${(0.75 * (1 - k)).toFixed(2)})`;
			ctx.lineWidth = 3;
			ctx.beginPath();
			for (let i = 0; i + 2 <= a.pts.length; i += 2) {
				ctx.moveTo(a.pts[i] + (a.cx - a.pts[i]) * k, a.pts[i + 1] + (a.cy - a.pts[i + 1]) * k);
				ctx.lineTo(a.cx, a.cy);
			}
			ctx.stroke();
		}
		const f = game.finale();
		if (!f || game.dawn) return;
		// Nothing of the wall on screen: the whole view lies inside the ring.
		const far = Math.max(Math.hypot(x0 - f.cx, y0 - f.cy), Math.hypot(x1 - f.cx, y0 - f.cy), Math.hypot(x0 - f.cx, y1 - f.cy), Math.hypot(x1 - f.cx, y1 - f.cy));
		if (far < f.r - 8) return;
		ctx.fillStyle = 'rgba(6, 3, 14, 0.86)';
		ctx.beginPath();
		ctx.rect(x0 - 40, y0 - 40, x1 - x0 + 80, y1 - y0 + 80);
		ctx.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
		ctx.fill('evenodd');
		// The edge: a soft band and a running dashed line; it pulses while the ring is closing.
		const pulse = f.phase === 1 ? 0.6 + 0.4 * Math.sin(now * 10) : 1;
		ctx.lineWidth = 10;
		ctx.strokeStyle = `rgba(126, 87, 194, ${(0.35 * pulse).toFixed(2)})`;
		ctx.beginPath();
		ctx.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
		ctx.stroke();
		ctx.lineWidth = 3;
		ctx.strokeStyle = f.phase >= 3 ? `rgba(255, 138, 128, ${(0.9 * pulse).toFixed(2)})` : `rgba(209, 196, 233, ${(0.9 * pulse).toFixed(2)})`;
		ctx.setLineDash([18, 14]);
		ctx.lineDashOffset = -now * 40;
		ctx.beginPath();
		ctx.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
		ctx.stroke();
		ctx.setLineDash([]);
	}

	// #208 «Полночь»: the arena darkens as the windup fills (one even-odd fill with the islands cut out), the islands of
	// light glow gold with pips for their capacity. Drawn over the field and the heroes, so nothing hides the light.
	drawMidnight(ctx, game, now, x0, y0, x1, y1) {
		const night = game.lordNight, lights = game.lordLights;
		if (!night?.length && !lights?.length) return;
		const k = night.length ? Math.min(1, night[0].t / night[0].life) : 1;
		if (night.length) {
			const tile = this.sprites?.get('lord_night');
			if (tile && this.nightTile !== tile.img) {
				this.nightPattern = ctx.createPattern(tile.img, 'repeat');
				this.nightPattern.setTransform({ a: ART, d: ART });
				this.nightTile = tile.img;
			}
			ctx.save();
			ctx.globalAlpha = 0.25 + 0.45 * k;
			ctx.fillStyle = tile ? this.nightPattern : '#04020c';
			ctx.beginPath();
			ctx.rect(x0 - 40, y0 - 40, x1 - x0 + 80, y1 - y0 + 80);
			for (const l of lights) {
				ctx.moveTo(l.x + l.r, l.y);
				ctx.arc(l.x, l.y, l.r, 0, TAU);
			}
			ctx.fill('evenodd');
			ctx.restore();
		}
		const rim = this.sprites?.get('lord_light');
		for (const l of lights) {
			const lk = Math.min(1, l.t / l.life);
			if (rim) {
				blit(ctx, rim, midnightStep(l, rim) % rim.frames, l.x, l.y, l.r / rim.body, false);
			} else {
				// Keep the safe boundary visible while the atlas retries.
				ctx.beginPath();
				ctx.arc(l.x, l.y, l.r, 0, TAU);
				ctx.lineWidth = 3;
				ctx.strokeStyle = '#ffd54f';
				ctx.stroke();
			}
			// The fill of the windup runs round the rim; the capacity as pips over the island.
			ctx.beginPath();
			ctx.arc(l.x, l.y, l.r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * lk);
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(255,248,225,0.95)';
			ctx.stroke();
			for (let i = 0; i < l.cap; i++) {
				ctx.beginPath();
				ctx.arc(l.x + (i - (l.cap - 1) / 2) * 16, l.y - l.r - 16, 5, 0, TAU);
				ctx.fillStyle = 'rgba(255,213,79,0.95)';
				ctx.fill();
				ctx.lineWidth = 2;
				ctx.strokeStyle = 'rgba(30,15,0,0.7)';
				ctx.stroke();
			}
		}
	}

	// Edge-of-screen arrows: every ally outside the view (downed ones red and pulsing, standing ones in their colour,
	// close directions merged into one "name +N" arrow), the finale Lord, chests, star shards and the event spot.
	arrowList(game, now) {
		const out = this.arrowBuf;
		out.length = 0;
		const b = game.view.b;
		this.updateArrowBox(now);
		this.edgeTaken = []; // #311: boxes of this frame's pointers, kept clear by a pointer that has to move
		const player = game.spectate == null && !game.isDirector?.() && game.local;
		this.arrowOrigin = player ? this.toScreen(player.x, player.y, this.arrowOrigin ?? {}) : null;
		const add = (target, arrow) => {
			const placed = this.edgeArrow(target, arrow);
			if (placed) out.push(placed);
		};
		const pulse = 1 + Math.sin(now * 6) * ARROW_PULSE;
		const allies = this.allyArrows;
		allies.length = 0;
		// #695: the fallen take their places first, everybody else goes round them.
		for (const row of b.p) {
			const pid = row[P.pid];
			if (row[P.st] !== 1 || pid === game.me) continue;
			const pos = game.playerPos(pid, this.tmp);
			if (!pos) continue;
			const far = Math.round(Math.hypot(pos.x - this.camX, pos.y - this.camY) / 10) * 10;
			const s = this.toScreen(pos.x, pos.y, this.tmp);
			if (this.seesFallen(s, pid)) continue;
			const pop = 1 + 0.7 * Math.max(0, 1 - this.fallenFor(pid, now) / 1.2);
			const scale = 1.35 * pop;
			// Запас на пик пульсации удерживает подпись на месте между ударами.
			const size = Math.ceil(ARROW_RADIUS * scale * (1 + ARROW_PULSE));
			add(s, { id: 'h' + pid, pulse: pulse * scale, color: '#ff5252', size,
				name: `${shortName(game.meta(pid).name)} · ${far} ед.`, icon: '✝', kind: 'down' });
		}
		for (const row of b.p) {
			const pid = row[P.pid];
			if (row[P.st] === 1) continue;
			this.fallenSince?.delete(pid);
			this.fallenHidden?.delete(pid);
			if (pid === game.me) continue;
			const pos = game.playerPos(pid, this.tmp);
			if (!pos) continue;
			const s = this.toScreen(pos.x, pos.y, this.tmp);
			if (this.onScreen(s)) continue;
			const meta = game.meta(pid);
			const d = Math.hypot(s.x - this.w / 2, s.y - this.h / 2);
			const say = this.bubbles?.teaser(pid, meta.name, now);
			if (say) {
				// #144: an off-screen author's phrase rides on their own arrow instead of a new one.
				add(s, { id: 'h' + pid, pulse: 0.9, color: meta.color, name: say, icon: '💬', kind: 'chat' });
			} else {
				allies.push({ pid, sx: s.x, sy: s.y, d, ang: Math.atan2(s.y - this.h / 2, s.x - this.w / 2), color: meta.color, name: meta.name, n: 1 });
			}
		}
		// Each ally has an arrow of their own while there is room for all, in the same order every frame.
		const near = allies.length > ALLY_ARROWS ? mergeByAngle(allies).sort((p, q) => p.d - q.d).slice(0, ALLY_ARROWS) : allies;
		for (const c of near.sort((p, q) => p.pid - q.pid)) {
			this.tmp.x = c.sx;
			this.tmp.y = c.sy;
			add(this.tmp, { id: 'h' + c.pid, pulse: 1, color: c.color, name: shortName(c.name) + (c.n > 1 ? ` +${c.n - 1}` : ''), icon: '●', kind: 'ally' });
		}
		// v21 finale: the Lord outside the view gets a red arrow (on a phone the arena is wider than the screen).
		const fin = game.finale();
		if (fin && fin.phase >= 2) {
			const e = b.e;
			for (let i = 0; i + E_STRIDE <= e.length; i += E_STRIDE) {
				if (e[i + 1] !== BOSS_T) continue;
				const s = this.toScreen(+e[i + 2], +e[i + 3], this.tmp);
				if (!this.onScreen(s)) add(s, { id: 'lord', pulse, color: '#ff5252', name: 'Владыка', icon: '☠' });
				break;
			}
			// #208 «Полночь»: the nearest island of light off the screen gets a gold arrow (a phone sees ~530 px of the arena).
			let best = null, bd = Infinity;
			const me = game.playerPos(game.me, this.tmp2 ??= { x: 0, y: 0 });
			for (const l of game.lordLights ?? []) {
				const d = me ? Math.hypot(l.x - me.x, l.y - me.y) : 0;
				if (d < bd) [bd, best] = [d, l];
			}
			if (best) {
				const s = this.toScreen(best.x, best.y, this.tmp);
				if (!this.onScreen(s)) add(s, { id: 'light', pulse, color: '#ffd54f', name: 'Свет', icon: '☀' });
			}
		}
		// v19: chests and star shards lying off-screen get an arrow each (the nearest ITEM_ARROWS), as long as they lie.
		const items = this.itemArrows;
		items.length = 0;
		const it = b.it;
		for (let i = 0; i + 4 <= it.length; i += 4) {
			const kind = ITEM_TYPES[it[i + 1] | 0];
			if (kind !== 'chest' && kind !== 'star') continue;
			const d = Math.hypot(it[i + 2] - this.camX, it[i + 3] - this.camY);
			items.push({ x: it[i + 2], y: it[i + 3], d, kind });
		}
		items.sort((p, q) => p.d - q.d);
		for (const o of items.slice(0, ITEM_ARROWS)) {
			const s = this.toScreen(o.x, o.y, this.tmp);
			if (!this.onScreen(s)) add(s, { id: `item${o.x},${o.y}`, pulse, color: '#ffd54f', name: o.kind === 'chest' ? 'Сундук' : 'Осколок', icon: '★' });
		}
		const call = groundCallAt(game.view);
		if (call) {
			const s = this.toScreen(call.x, call.y, this.tmp);
			if (!this.onScreen(s)) add(s, { id: 'groundcall', pulse, color: '#ffc16a', icon: '◆',
				name: `Зов углей · ${Math.round(Math.hypot(call.x - this.camX, call.y - this.camY))} ед.` });
		}
		// Off-screen event spot (altar, cursed chest, golden shade) gets a gold arrow; the star shard has its item arrow.
		const ev = game.event();
		if (ev && !((ev.def.id === 'fog' && !b.slotSmall) || ev.def.id === 'streak' || (ev.def.id === 'cursed' && ev.phase === 1) || (ev.def.id === 'star' && ev.phase === 1))) {
			const s = this.toScreen(ev.x, ev.y, this.tmp);
			if (!this.onScreen(s)) add(s, { id: 'event', pulse, color: '#ffd54f', name: ev.def.arrow ?? ev.def.name, icon: '★' });
		}
		if (b.slotHunt) {
			const s = this.toScreen(b.slotHunt.x,b.slotHunt.y,this.tmp);
			if (!this.onScreen(s)) add(s,{id:'hunt', pulse, color:'#ffd54f', name:'Охота · сундук', icon:'★'});
		}
		if (b.route) for (const p of b.route.points) {
			const d=ROUTES[b.route.id], s=this.toScreen(p.x,p.y,this.tmp);
			if (!this.onScreen(s)) {
				const dist=Math.round(Math.hypot(p.x-game.local.x,p.y-game.local.y));
				add(s,{id:`route${p.x},${p.y}`,pulse,color:d.color,name:d.target+' · '+dist+' ед.',icon:'✦',kind:'route'});
			}
		}
		if (b.cv) {
			const c = b.cv, s = this.toScreen(c.x, c.y, this.tmp);
			if (!this.onScreen(s)) {
				const dist = Math.round(Math.hypot(c.x - game.local.x, c.y - game.local.y));
				add(s, { id: 'caravan', pulse: .9, color: '#ffe082', name: `Караван · ${dist} ед.`, dist, icon: '◆', kind: 'caravan' });
			}
		}
		// Keep the nearest three destinations readable; the radar always includes the whole network.
		const op = b.op;
		if (op && op.status !== 'closed') {
			const posts = op.posts.filter(p => p[5] < 2).map(p => ({ p, d: Math.hypot(p[1] - game.local.x, p[2] - game.local.y) })).sort((a, b) => a.d - b.d);
			for (const { p, d } of posts.slice(0, 3)) {
				const s = this.toScreen(p[1], p[2], this.tmp);
				if (!this.onScreen(s)) add(s, { id: 'post' + p[0], pulse: 0.9, color: p[5] === 1 ? '#ffe082' : '#ffab70',
					name: `${p[5] === 1 ? 'Сундук' : 'Аванпост'} ${p[0]} · ${Math.round(d)} ед.`, icon: '⚑', kind: 'outpost' });
			}
		}

		// #22 teammate marks off-screen: «icon command · author» in the author's colour.
		const marks = game.liveMarks(game.view.tm).filter((m) => m.pid !== game.me)
			.map((m) => ({ m, d: Math.hypot(m.x - this.camX, m.y - this.camY) })).sort((p, q) => p.d - q.d);
		for (const { m } of marks.slice(0, MARK_ARROWS)) {
			const s = this.toScreen(m.x, m.y, this.tmp);
			if (this.onScreen(s)) continue;
			const meta = game.meta(m.pid);
			add(s, { id: 'mark' + m.pid, pulse, color: meta.color, name: `${m.def.short} · ${shortName(meta.name)}`, icon: m.def.icon, kind: 'mark' });
		}

		// #676: the way back to the own flag.
		const flag = this.signs?.flag;
		if (flag) {
			const s = this.toScreen(flag.x, flag.y, this.tmp);
			if (!this.onScreen(s)) add(s, { id: 'flag', pulse: 0.8, color: '#a5f0c6', name: 'Знамя', icon: '⚑', kind: 'flag' });
		}

		// Downed allies last: drawn on top of everything else.
		out.sort((p, q) => (p.kind === 'down') - (q.kind === 'down'));
		this.glideArrows(out, now);
		return out;
	}

	glideArrows(out, now) {
		const glide = this.arrowGlide ??= new PointerGlide();
		for (const a of out) {
			Object.assign(a, glide.move(a.id, a.x, a.y, now, a.canSlide));
			// Подпись лежит на прямой через текущее место стрелки, в том числе во время скольжения.
			if (a.placed) {
				const cap = Math.atan2(a.y - (this.arrowOrigin?.y ?? this.h / 2), a.x - (this.arrowOrigin?.x ?? this.w / 2));
				if (a.captionFits?.(a.x, a.y, cap)) a.cap = cap;
				if (a.aim) a.ang = Math.atan2(a.aim.y - a.y, a.aim.x - a.x);
			}
		}
		glide.sweep(now);
	}

	// #695: is the body in sight? Not when the window edge cuts it off or a panel lies over it. A pointer that is already
	// shown waits for the body to come out by some px more, so it does not blink on the border.
	seesFallen(s, pid) {
		const hidden = this.fallenHidden ??= new Set(), more = hidden.has(pid) ? 10 : 0, m = FALLEN_EDGE + more;
		const out = s.x < m || s.x > this.w - m || s.y < m || s.y > this.h - m
			|| (this.arrowBox.panels ?? []).some((o) => s.x > o.l - 6 - more && s.x < o.r + 6 + more && s.y > o.t - 6 - more && s.y < o.b + 6 + more);
		if (out) hidden.add(pid); else hidden.delete(pid);
		return !out;
	}

	// Seconds since this client first saw the ally down.
	fallenFor(pid, now) {
		const since = this.fallenSince ??= new Map();
		if (!since.has(pid)) since.set(pid, now);
		return now - since.get(pid);
	}

	// #144 chat bubbles in screen pixels above the author's name, under the DOM HUD and the chat panel. Each bubble is
	// rendered once into its own small canvas (the only measureText calls); a frame places and blits them. Over an
	// attack warning a bubble turns into a ghost, it is never moved down onto the fight.
	drawChatBubbles(ctx, game, bubbles, now) {
		const live = bubbles.live(now);
		if (!live.length) return;
		this.updateArrowBox(now);
		const items = this.bubbleBuf ??= [];
		items.length = 0;
		const lay = bubbleLayout(this.w, this.h);
		const pos = this.bubblePos ??= { x: 0, y: 0 };
		const rows = game.view.b?.pMap;
		for (const b of live) {
			if (!game.playerPos(b.pid, pos)) continue;
			const art = this.bubbleArt(b, game.meta(b.pid).color, lay);
			if (!art) continue;
			const row = rows?.get(b.pid);
			const s = this.toScreen(pos.x, pos.y - BUBBLE.head, pos);
			// The own bubble never fades; a teammate's far from the own hero fades a little (wave 2b).
			const far = b.pid === game.me ? 0 : farness(s.x, s.y, this.w, this.h);
			items.push({ pid: b.pid, x: s.x, y: s.y, w: art.w, h: art.h, born: b.born, dotW: 22, dotH: 14, b, art, far, down: row?.[P.st] === 1 });
		}
		if (!items.length) return;
		const view = { w: this.w, h: this.h, top: Math.max(BUBBLE.margin, this.arrowBox.t - 20), panels: this.arrowBox.bubblePanels };
		const placed = placeBubbles(items, view, this.warnRects(game), lay.visible);
		const dpr = this.dpr, px = (v) => Math.round(v * dpr) / dpr;
		const calm = this.reducedMotion ??= !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
		// Oldest first, so the newest bubble ends on top.
		for (let i = placed.length - 1; i >= 0; i--) {
			const p = placed[i], b = p.b, bottom = p.top + p.h;
			ctx.globalAlpha = b.alpha * (p.ghost ? BUBBLE.ghost : 1) * (p.down ? BUBBLE.downed : 1) * (1 - BUBBLE.farFade * p.far);
			const sheet = p.art.sheet;
			if (sheet) {
				// Pixel tail from the atlas: its top rows overlap the bubble's bottom edge.
				const cell = (p.art.kind === 'chorus' && !p.dot ? BUBBLE_ART.tailGold : BUBBLE_ART.tail) * BUBBLE_ART.cell;
				ctx.drawImage(sheet.img, cell + 6, 0, 12, 8, px(p.tailX - 6), px(bottom - 4), 12, 8);
				if (p.dot) {
					const f = (BUBBLE_ART.dot + (calm ? 0 : Math.floor(now * 3) & 1)) * BUBBLE_ART.cell;
					ctx.drawImage(sheet.img, f + 1, 5, 22, 14, px(p.left), px(p.top), 22, 14);
					continue;
				}
			} else {
				const frame = p.dot ? '#8b95a5' : p.art.frame;
				// Tail from the bubble to the author's head point.
				const tip = Math.max(p.tailX - 3, Math.min(p.tailX + 3, p.x));
				const tipY = p.dot ? bottom + BUBBLE.tail : p.y;
				ctx.fillStyle = '#05060a';
				ctx.beginPath(); ctx.moveTo(p.tailX - 5.5, bottom - 2); ctx.lineTo(p.tailX + 5.5, bottom - 2); ctx.lineTo(tip, tipY + 1); ctx.closePath(); ctx.fill();
				ctx.fillStyle = frame;
				ctx.beginPath(); ctx.moveTo(p.tailX - 3, bottom - 2); ctx.lineTo(p.tailX + 3, bottom - 2); ctx.lineTo(tip, tipY - 1); ctx.closePath(); ctx.fill();
				if (p.dot) { this.drawSpeechDot(ctx, px(p.left), px(p.top), p.w, p.h, p.art.color); continue; }
			}
			const sc = calm ? 1 : b.scale;
			const dx = !calm && b.shout && b.age < BUBBLE.shake ? Math.sin(b.age * 70) * 3 * (1 - b.age / BUBBLE.shake) : 0;
			// A chorus frame shimmers: two atlas frames, 4 per second.
			const pic = p.art.canvas2 && !calm && (Math.floor(now * 4) & 1) ? p.art.canvas2 : p.art.canvas;
			if (sc < 1) ctx.drawImage(pic, p.tailX + (p.left - p.tailX) * sc, bottom + (p.top - bottom) * sc, p.w * sc, p.h * sc);
			else ctx.drawImage(pic, px(p.left + dx), px(p.top), p.w, p.h);
		}
		ctx.globalAlpha = 1;
	}

	// «…» over a hero whose bubble did not fit: said something, read it in the chat.
	drawSpeechDot(ctx, x, y, w, h, color) {
		ctx.fillStyle = '#05060a';
		ctx.fillRect(x + 2, y, w - 4, h); ctx.fillRect(x, y + 2, w, h - 4);
		ctx.fillStyle = color;
		ctx.fillRect(x + 2, y + 1, w - 4, h - 2); ctx.fillRect(x + 1, y + 2, w - 2, h - 4);
		ctx.fillStyle = '#11141d';
		ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
		ctx.fillStyle = '#f4f6fb';
		for (let k = 0; k < 3; k++) ctx.fillRect(x + w / 2 - 6 + k * 5, y + h / 2 - 1, 2, 2);
	}

	// One bubble picture: the pixel 9-slice frame from the `chat_bubble` atlas (wave 2, drawn by Codex) with its border
	// tinted in the author's colour, gold for a chorus (two shimmer frames), torn edges for a shout; one or two lines of
	// text. Without the atlas, a stepped frame drawn here. Rebuilt only when the scale, layout, colour, kind or the atlas
	// changes.
	bubbleArt(b, color, lay) {
		const dpr = this.dpr, kind = b.chorus ? 'chorus' : b.shout ? 'shout' : 'say';
		const sheet = this.sprites?.ready && this.sprites.get('chat_bubble') ? this.sprites.tinted('chat_bubble', color) : null;
		const key = dpr + '|' + lay.maxW + '|' + lay.lines + '|' + color + '|' + kind + '|' + (sheet ? 'px' : 'v');
		if (b.art?.key === key) return b.art;
		const canvas = makeCanvas(1, 1);
		const g = canvas?.getContext('2d');
		if (!g) return null;
		const size = b.shout ? (lay.phone ? BUBBLE.shoutFont - 1 : BUBBLE.shoutFont) : BUBBLE.font;
		const lineH = b.shout ? BUBBLE.shoutLineH : BUBBLE.lineH;
		const font = `${b.shout ? 800 : 600} ${size}px system-ui, sans-serif`;
		const inner = lay.maxW - BUBBLE.padX * 2;
		g.font = font;
		const lines = wrapLines((t) => g.measureText(t).width, b.text, inner, lay.lines);
		let tw = 0;
		for (const l of lines) tw = Math.max(tw, g.measureText(l).width);
		const w = Math.ceil(Math.min(lay.maxW, Math.max(30, tw + BUBBLE.padX * 2)));
		const h = BUBBLE.padY * 2 + lines.length * lineH;
		canvas.width = Math.ceil(w * dpr);
		canvas.height = Math.ceil(h * dpr);
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		const frame = b.chorus ? '#ffd54f' : color;
		const text = (gx) => {
			gx.textBaseline = 'top';
			gx.textAlign = 'left';
			gx.font = font;
			gx.fillStyle = b.chorus ? '#fff3c4' : '#f4f6fb';
			lines.forEach((l, i) => gx.fillText(l, BUBBLE.padX, BUBBLE.padY + i * lineH + 1));
		};
		if (sheet) {
			const cell = kind === 'chorus' ? BUBBLE_ART.chorus : kind === 'shout' ? BUBBLE_ART.shout : BUBBLE_ART.say;
			nineSlice(g, sheet.img, cell, w, h, kind === 'shout');
			text(g);
			let canvas2 = null;
			if (kind === 'chorus') {
				canvas2 = makeCanvas(canvas.width, canvas.height);
				const g2 = canvas2?.getContext('2d');
				if (g2) { g2.setTransform(dpr, 0, 0, dpr, 0, 0); nineSlice(g2, sheet.img, BUBBLE_ART.chorus + 1, w, h, false); text(g2); } else canvas2 = null;
			}
			b.art = { key, canvas, canvas2, sheet, w, h, color, frame, lines, kind };
			return b.art;
		}
		const step = (x, y, ww, hh, k) => { g.fillRect(x + k, y, ww - 2 * k, hh); g.fillRect(x, y + k, ww, hh - 2 * k); };
		g.fillStyle = '#05060a'; step(0, 0, w, h, 3);
		g.fillStyle = frame; step(1, 1, w - 2, h - 2, 2);
		g.fillStyle = '#11141d'; step(3, 3, w - 6, h - 6, 1);
		if (b.shout) {
			// Torn edges: notches along the top and bottom border.
			g.fillStyle = '#05060a';
			for (let x = 7; x < w - 7; x += 9) { g.fillRect(x, 0, 3, 2); g.fillRect(x + 4, h - 2, 3, 2); }
		}
		if (b.chorus) { g.fillStyle = color; g.fillRect(3, 4, 2, h - 8); }
		text(g);
		b.art = { key, canvas, canvas2: null, sheet: null, w, h, color, frame, lines, kind };
		return b.art;
	}

	// Screen boxes of the live attack warnings (circles and boss lanes) for the bubble layout.
	warnRects(game) {
		const out = this.warnRectBuf ??= [];
		out.length = 0;
		const z = this.zoom, a = this.warnA ??= { x: 0, y: 0 }, c = this.warnC ??= { x: 0, y: 0 };
		for (const w of game.warns) {
			this.toScreen(w.x, w.y, a);
			const r = w.r * z;
			out.push({ x0: a.x - r, y0: a.y - r, x1: a.x + r, y1: a.y + r, cx: a.x, cy: a.y, r });
		}
		// #208: the waltz shapes keep the bubbles off them too (their bounding circles).
		for (const w of [...(game.lordBands ?? []).map((b) => ({ x: b.x, y: b.y, r: b.r1 })), ...(game.lordCones ?? []), ...(game.lordLights ?? [])]) {
			this.toScreen(w.x, w.y, a);
			const r = w.r * z;
			out.push({ x0: a.x - r, y0: a.y - r, x1: a.x + r, y1: a.y + r, cx: a.x, cy: a.y, r });
		}
		for (const l of game.blines) {
			this.toScreen(l.x1, l.y1, a);
			this.toScreen(l.x2, l.y2, c);
			const r = l.w * z / 2;
			out.push({ x0: Math.min(a.x, c.x) - r, y0: Math.min(a.y, c.y) - r, x1: Math.max(a.x, c.x) + r, y1: Math.max(a.y, c.y) + r });
		}
		return out;
	}

	onScreen(s) {
		return s.x > 0 && s.x < this.w && s.y > 0 && s.y < this.h;
	}

	// Arrows stay below the top HUD block and out of the minimap corner; both are measured twice a second.
	updateArrowBox(now) {
		const B = this.arrowBox;
		const boss = this.hudRects('#hud-boss')[0], banner = this.hudRects('#banner')[0];
		const same = (p, q) => p?.top === q?.top && p?.bottom === q?.bottom && p?.left === q?.left && p?.right === q?.right;
		const refresh = now - B.at >= 0.5 || B.w !== this.w || B.h !== this.h || !same(boss, B.boss);
		if (!refresh && same(banner, B.banner)) return;
		B.boss = boss;
		B.banner = banner;
		B.protected = [boss, banner].filter(Boolean);
		const ltrb = o => ({ l: o.left, t: o.top, r: o.right, b: o.bottom });
		if (refresh) this.measureFixedArrowBox(B, now, ltrb);
		B.panels = [...B.fixed, ...B.protected.map(ltrb)];
		B.bubblePanels = B.panels.concat(B.passing);
	}

	measureFixedArrowBox(B, now, ltrb) {
		B.at = now;
		B.w = this.w;
		B.h = this.h;
		this.hudTopEl ??= document.querySelector('.hud-top');
		const hudBottom = this.hudTopEl ? this.hudTopEl.getBoundingClientRect().bottom : 0;
		const m = 28;
		B.l = m;
		B.r = this.w - m;
		B.b = this.h - m;
		B.t = Math.max(m, Math.min(this.h * 0.32, hudBottom + 18));
		// #676: an open hand of upgrades covers the bottom edge, pointers stay above it.
		const dock = this.game?.forgeLevels ? document.getElementById('smithy-dock')?.getBoundingClientRect() : null;
		if (dock?.height) B.b = Math.min(B.b, dock.top - 16);
		const r = this.overlay.mm.getBoundingClientRect();
		B.mmX = r.width ? r.left - 16 : Infinity;
		B.mmY = r.width ? r.top - 16 : Infinity;
		B.obs = this.hudRects(ARROW_OBSTACLES);
		B.soft = this.hudRects(ARROW_SOFT);
		B.fixed = [...B.obs, ...this.hudRects(ARROW_PANELS)].map(ltrb);
		if (r.width) B.fixed.push({ l: B.mmX, t: B.mmY, r: r.right + 16, b: r.bottom + 16 });
		B.passing = B.soft.map(ltrb);
	}

	// A place on the line to the target, clear of the panels (#695). In a window too tight for that:
	// Projects screen point `s` from the screen centre onto the arrow box; a pointer whose icon or caption would lie on the
	// left HUD moves to the nearest free spot (#311). `ang` stays the bearing of the target.
	edgeArrow(s, a) {
		const B = this.arrowBox;
		const outerSize = B.protected?.length ? null : a.kind === 'down' ? ARROW_SIZE_DOWN : a.size ?? ARROW_SIZE;
		a.size ??= Math.ceil(ARROW_RADIUS * (1 + ARROW_PULSE));
		const desktop = this.w >= 1280 && this.h >= 720;
		const spot = B.panels && turnedPointer({ w: this.w, h: this.h, origin: this.arrowOrigin, hero: this.heroPanel, target: s,
			caption: this.captionSize(a), size: a.size, hard: B.panels, soft: B.passing, taken: this.edgeTaken }, outerSize, desktop);
		if (spot) {
			this.edgeTaken?.push(...spot.boxes);
			return Object.assign(a, spot, { placed: true });
		}
		if (desktop && B.panels) return null;
		const cx = this.w / 2, cy = this.h / 2;
		const dx = s.x - cx, dy = s.y - cy;
		const kx = dx > 0 ? (B.r - cx) / dx : dx < 0 ? (B.l - cx) / dx : Infinity;
		const ky = dy > 0 ? (B.b - cy) / dy : dy < 0 ? (B.t - cy) / dy : Infinity;
		const k = Math.min(kx, ky);
		let x = cx + dx * k, y = cy + dy * k;
		if (x > B.mmX && y > B.mmY) {
			if (kx <= ky) y = B.mmY;
			else x = B.mmX;
		}
		a.ang = Math.atan2(dy, dx);
		if ((B.obs?.length || B.soft?.length || B.protected?.length) && a.kind !== 'caravan' && !this.edgeClear(x, y, a, true, false)) {
			const fit = this.edgeFit(x, y, a);
			if (fit) [x, y] = fit;
		}
		a.x = x;
		a.y = y;
		if (a.kind !== 'caravan') this.edgeTaken?.push(...this.edgeBoxes(x, y, a));
		return a;
	}

	// The pointer's icon and caption boxes at (x, y), laid out as Overlay.arrows lays them.
	edgeBoxes(x, y, a) {
		// The drawn triangle (with its stroke: 24×22 around the svg centre) turned to the target, with 2 px for its pulse; a
		// fixed box, so the spot does not breathe with it.
		const c = Math.cos(a.ang), s = Math.sin(a.ang);
		const hw = a.kind === 'down' ? a.size : 14 * Math.abs(c) + 13 * Math.abs(s);
		const hh = a.kind === 'down' ? a.size : 14 * Math.abs(s) + 13 * Math.abs(c);
		const size = this.captionSize(a);
		const left = x + (c > 0.35 ? -size.w : c < -0.35 ? 0 : -size.w / 2) - c * 20, top = y - size.h / 2 - s * 22;
		return [{ l: x - hw, t: y - hh, r: x + hw, b: y + hh }, { l: left, t: top, r: left + size.w, b: top + size.h }];
	}

	captionSize(a) {
		const text = (a.icon ?? '✝') + ' ' + a.name;
		return this.overlay?.measureArrowCaption?.(a.kind, text) ?? this.overlay?.labelSizes?.get(text) ?? { w: Math.min(220, 14 + 8 * text.length), h: 18 };
	}

	// Off the left HUD, boss bar and banner; with `soft`, also off toasts; with `taken`, also off
	// this frame's pointers placed before.
	edgeClear(x, y, a, soft = true, taken = true) {
		const B = this.arrowBox, hitRect = (b, o) => b.r > o.left && b.l < o.right && b.b > o.top && b.t < o.bottom;
		for (const b of this.edgeBoxes(x, y, a)) {
			for (const o of B.obs ?? []) if (hitRect(b, o)) return false;
			for (const o of B.protected ?? []) if (hitRect(b, o)) return false;
			if (soft) for (const o of B.soft ?? []) if (hitRect(b, o)) return false;
			if (taken) for (const o of this.edgeTaken ?? []) if (b.r > o.l && b.l < o.r && b.b > o.t && b.t < o.b) return false;
		}
		return true;
	}

	// The free spot nearest (x, y) on its own edge or the two next to it, within ARROW_SKEW of the target's bearing and out
	// of the minimap corner: off everything if there is one, else off the left HUD and the other pointers (over a toast or
	// the banner), else off the left HUD only; null if there is none (the pointer then stays where it was).
	edgeFit(x, y, a) {
		const B = this.arrowBox, cx = this.w / 2, cy = this.h / 2, eps = 0.5;
		const side = x <= B.l + eps ? 'l' : x >= B.r - eps ? 'r' : y <= B.t + eps ? 't' : 'b';
		const edges = { l: ['l', 't', 'b'], r: ['r', 't', 'b'], t: ['t', 'l', 'r'], b: ['b', 'l', 'r'] }[side];
		const spots = [];
		for (const e of edges) {
			if (e === 'l' || e === 'r') for (let py = B.t; py <= B.b; py += ARROW_STEP) spots.push([e === 'l' ? B.l : B.r, py]);
			else for (let px = B.l; px <= B.r; px += ARROW_STEP) spots.push([px, e === 't' ? B.t : B.b]);
		}
		const near = spots.filter(([px, py]) => {
			if (px > B.mmX && py > B.mmY) return false;
			const d = Math.atan2(py - cy, px - cx) - a.ang;
			return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) <= ARROW_SKEW;
		}).sort((p, q) => (p[0] - x) ** 2 + (p[1] - y) ** 2 - (q[0] - x) ** 2 - (q[1] - y) ** 2);
		for (const [soft, taken] of [[true, true], [false, true], [false, false]]) {
			const fit = near.find(([px, py]) => this.edgeClear(px, py, a, soft, taken));
			if (fit) return fit;
		}
		return null;
	}

	// Corner radar centred on the own hero: allies, the Lord, chests and the event spot; redrawn ~8 times a second.
	updateMinimap(game, now, inGame) {
		const cv = this.overlay.mm;
		const show = !!inGame;
		if (show !== this.mmShown) {
			this.mmShown = show;
			cv.style.display = show ? '' : 'none';
			this.mmAt = 0;
			if (show) this.mmSize = 0;
		}
		if (!show || now - this.mmAt < 0.125) return;
		this.mmAt = now;
		const css = cv.clientWidth;
		if (!css) return;
		const px = Math.round(css * Math.min(2, window.devicePixelRatio || 1));
		if (this.mmSize !== px) {
			this.mmSize = px;
			cv.width = cv.height = px;
		}
		const ctx = cv.getContext('2d');
		const k = px / css, c = css / 2, R = c - 5, sc = R / MM_RANGE;
		ctx.setTransform(k, 0, 0, k, 0, 0);
		ctx.clearRect(0, 0, css, css);
		ctx.save();
		ctx.beginPath();
		ctx.arc(c, c, c - 1, 0, TAU);
		ctx.fillStyle = 'rgba(8, 10, 16, 0.62)';
		ctx.fill();
		ctx.clip();
		const mx = this.camX, my = this.camY;
		if (game.arena) {
			const a = game.arena;
			ctx.strokeStyle = '#ff8a65'; ctx.lineWidth = 1;
			ctx.strokeRect(c + (a.minX - mx) * sc, c + (a.minY - my) * sc, (a.maxX - a.minX) * sc, (a.maxY - a.minY) * sc);
		}
		// View frame.
		const hw = (this.w / 2 / this.zoom) * sc, hh = (this.h / 2 / this.zoom) * sc;
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
		ctx.lineWidth = 1;
		ctx.strokeRect(c - hw, c - hh, hw * 2, hh * 2);
		const fin = game.finale();
		if (fin) {
			ctx.strokeStyle = 'rgba(255, 138, 128, 0.7)';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(c + (fin.cx - mx) * sc, c + (fin.cy - my) * sc, Math.max(2, fin.r * sc), 0, TAU);
			ctx.stroke();
		}
		ctx.restore();
		const at = (x, y, out) => {
			let dx = (x - mx) * sc, dy = (y - my) * sc;
			const d = Math.hypot(dx, dy);
			if (d > R) {
				dx *= R / d;
				dy *= R / d;
			}
			out.x = c + dx;
			out.y = c + dy;
			return out;
		};
		const p = this.tmp;
		const b = game.view.b;
		const it = b.it;
		mapRadar(ctx,game.findField,mx,my,c,sc);
		ctx.fillStyle = '#ffd54f';
		for (let i = 0; i + 4 <= it.length; i += 4) {
			const kind = ITEM_TYPES[it[i + 1] | 0];
			if (kind !== 'chest' && kind !== 'star') continue;
			at(it[i + 2], it[i + 3], p);
			ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
		}
		const call = groundCallAt(game.view);
		if (call) {
			at(call.x, call.y, p);
			const hearth = this.sprites?.get('ground_call');
			if (hearth) blit(ctx, hearth, 0, p.x, p.y + 7, .36, false);
			else {
				ctx.fillStyle = '#ffc16a';
				ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
			}
		}
		if (b.route) for (const point of b.route.points) {
			at(point.x,point.y,p);
			ctx.save();
			ctx.fillStyle=ROUTES[b.route.id].color;
			ctx.strokeStyle='#15191f';
			ctx.beginPath();
			ctx.arc(p.x,p.y,4,0,TAU);
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}
		for (const [id, x, y, killed, spawned, chest, total] of b.op?.posts ?? []) {
			at(x, y, p);
			ctx.fillStyle = chest === 3 ? '#68757e' : killed === total ? '#a5d6a7' : '#ffab70';
			ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
			ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center';
			ctx.fillText(String(id), p.x, p.y - 6);
		}

		const ev = game.event();
		if (ev && ev.def.id !== 'fog' && ev.def.id !== 'streak') {
			at(ev.x, ev.y, p);
			ctx.beginPath();
			ctx.moveTo(p.x, p.y - 4);
			ctx.lineTo(p.x + 4, p.y);
			ctx.lineTo(p.x, p.y + 4);
			ctx.lineTo(p.x - 4, p.y);
			ctx.closePath();
			ctx.fill();
		}
		const e = b.e;
		for (let i = 0; i + E_STRIDE <= e.length; i += E_STRIDE) {
			if (e[i + 1] !== BOSS_T) continue;
			at(+e[i + 2], +e[i + 3], p);
			ctx.beginPath();
			ctx.arc(p.x, p.y, 5, 0, TAU);
			ctx.fillStyle = '#ff1744';
			ctx.fill();
			ctx.strokeStyle = '#fff';
			ctx.lineWidth = 1.2;
			ctx.stroke();
		}
		// #22 team marks: a diamond in the author's colour, pinned to the radar edge when far.
		for (const m of game.liveMarks(game.view.tm)) {
			at(m.x, m.y, p);
			ctx.beginPath();
			ctx.moveTo(p.x, p.y - 5.5);
			ctx.lineTo(p.x + 5.5, p.y);
			ctx.lineTo(p.x, p.y + 5.5);
			ctx.lineTo(p.x - 5.5, p.y);
			ctx.closePath();
			ctx.fillStyle = game.meta(m.pid).color;
			ctx.fill();
			ctx.strokeStyle = '#fff';
			ctx.lineWidth = 1.5;
			ctx.stroke();
		}
		const blink = Math.sin(now * 8) > 0;
		for (const row of b.p) {
			const pid = row[P.pid];
			if (pid === game.me || !game.playerPos(pid, p)) continue;
			at(p.x, p.y, p);
			ctx.beginPath();
			ctx.arc(p.x, p.y, 3.5, 0, TAU);
			ctx.fillStyle = game.meta(pid).color;
			ctx.fill();
			ctx.lineWidth = row[P.st] === 1 ? 2 : 1;
			ctx.strokeStyle = row[P.st] === 1 ? (blink ? '#ff5252' : '#fff') : game.findField ? '#fff' : '#000';
			ctx.stroke();
			if (game.findField) {
				ctx.fillStyle = '#fff';
				ctx.fillRect(Math.round(p.x)-1,Math.round(p.y)-1,2,2);
			}
		}
		ctx.beginPath();
		ctx.arc(c, c, 3, 0, TAU);
		ctx.fillStyle = '#fff';
		ctx.fill();
		ctx.beginPath();
		ctx.arc(c, c, c - 1, 0, TAU);
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
		ctx.lineWidth = 1;
		ctx.stroke();
	}
}

// #144 wave 2: cells of the `chat_bubble` atlas (24×24, 1 art px = 1 css px) and its 9-slice corner.
const BUBBLE_ART = Object.freeze({ cell: 24, slice: 6, say: 0, shout: 1, chorus: 2, tail: 4, tailGold: 5, dot: 6, icon: 8 });

// A 9-slice frame of atlas cell `cell` over w×h css px: corners as drawn, the middle stretched by nearest neighbour;
// with `tile`, the top and bottom edges repeat (the torn shout edge keeps its teeth instead of stretching them).
function nineSlice(g, img, cell, w, h, tile) {
	const S = BUBBLE_ART.cell, c = BUBBLE_ART.slice, m = S - 2 * c, ox = cell * S;
	g.imageSmoothingEnabled = false;
	g.drawImage(img, ox + c, c, m, m, c, c, w - 2 * c, h - 2 * c);
	g.drawImage(img, ox, c, c, m, 0, c, c, h - 2 * c);
	g.drawImage(img, ox + S - c, c, c, m, w - c, c, c, h - 2 * c);
	if (tile) {
		for (let x = c; x < w - c; x += m) {
			const seg = Math.min(m, w - c - x);
			g.drawImage(img, ox + c, 0, seg, c, x, 0, seg, c);
			g.drawImage(img, ox + c, S - c, seg, c, x, h - c, seg, c);
		}
	} else {
		g.drawImage(img, ox + c, 0, m, c, c, 0, w - 2 * c, c);
		g.drawImage(img, ox + c, S - c, m, c, c, h - c, w - 2 * c, c);
	}
	g.drawImage(img, ox, 0, c, c, 0, 0, c, c);
	g.drawImage(img, ox + S - c, 0, c, c, w - c, 0, c, c);
	g.drawImage(img, ox, S - c, c, c, 0, h - c, c, c);
	g.drawImage(img, ox + S - c, S - c, c, c, w - c, h - c, c, c);
}

// #144: an offscreen canvas for a chat bubble picture; null where there is no canvas (tests without DOM).
function makeCanvas(w, h) {
	if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
	if (typeof document === 'undefined' || !document.createElement) return null;
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return c;
}

// Names on arrows are kept short so a label fits next to the screen edge on a phone.
function shortName(name) {
	const ch = Array.from(String(name || ''));
	return ch.length > 8 ? ch.slice(0, 7).join('') + '…' : ch.join('');
}

// Allies whose arrows point in nearly the same direction share one arrow (the nearest one, with a count).
function mergeByAngle(list) {
	if (list.length < 2) return list;
	list.sort((p, q) => p.ang - q.ang);
	const out = [];
	for (const a of list) {
		const last = out[out.length - 1];
		if (last && a.ang - last.ang1 < ALLY_MERGE) {
			last.ang1 = a.ang;
			last.n += a.n;
			if (a.d < last.d) Object.assign(last, { pid: a.pid, sx: a.sx, sy: a.sy, d: a.d, color: a.color, name: a.name });
		} else out.push({ ...a, ang1: a.ang });
	}
	if (out.length > 1) {
		const first = out[0], last = out[out.length - 1];
		if (first.ang + TAU - last.ang1 < ALLY_MERGE) {
			first.n += last.n;
			if (last.d < first.d) Object.assign(first, { pid: last.pid, sx: last.sx, sy: last.sy, d: last.d, color: last.color, name: last.name });
			out.pop();
		}
	}
	return out;
}


// Pixel prop (#124): feet 14 below the centre of the BREAK_R hit circle, like the vector fallback.
function drawPropSprite(ctx, s, b, broken, now) {
	const last = s.frames - 1;
	if (!broken) {
		ctx.fillStyle = 'rgba(0,0,0,0.35)';
		ctx.beginPath();
		ctx.ellipse(b.x, b.y + 14, 16, 5, 0, 0, TAU);
		ctx.fill();
	}
	// Whole: frames 0…last-1 (a lamp flickers, neighbours out of phase); broken: the last frame.
	let k = broken ? last : 0;
	if (!broken && last > 1 && s.fps) {
		const phase = Math.floor(now * s.fps + b.tx * 0.7 + b.ty * 1.3);
		k = (phase % last + last) % last;
	}
	blit(ctx, s, k, b.x, b.y + 14, ART, ((b.tx ^ b.ty) & 1) === 1);
}

function drawProp(ctx, b, now) {
	const { x, y } = b;
	ctx.fillStyle = 'rgba(0,0,0,0.35)';
	ctx.beginPath();
	ctx.ellipse(x, y + 14, 16, 5, 0, 0, TAU);
	ctx.fill();
	if (b.kind === 'tomb') {
		ctx.fillStyle = '#78909c';
		ctx.strokeStyle = '#37474f';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(x - 11, y + 14);
		ctx.lineTo(x - 11, y - 6);
		ctx.arc(x, y - 6, 11, Math.PI, 0);
		ctx.lineTo(x + 11, y + 14);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		ctx.fillStyle = '#455a64';
		ctx.fillRect(x - 1.5, y - 10, 3, 14);
		ctx.fillRect(x - 5, y - 6, 10, 3);
	} else if (b.kind === 'barrel') {
		ctx.fillStyle = '#8d6e63';
		ctx.strokeStyle = '#3e2723';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.roundRect(x - 11, y - 14, 22, 28, 6);
		ctx.fill();
		ctx.stroke();
		ctx.strokeStyle = '#bcaaa4';
		ctx.beginPath();
		ctx.moveTo(x - 11, y - 6);
		ctx.lineTo(x + 11, y - 6);
		ctx.moveTo(x - 11, y + 6);
		ctx.lineTo(x + 11, y + 6);
		ctx.stroke();
	} else {
		ctx.strokeStyle = '#455a64';
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.moveTo(x, y + 14);
		ctx.lineTo(x, y - 18);
		ctx.stroke();
		const g = 0.55 + Math.sin(now * 2.3 + x) * 0.15;
		ctx.fillStyle = `rgba(255,213,79,${g * 0.3})`;
		ctx.beginPath();
		ctx.arc(x, y - 22, 16, 0, TAU);
		ctx.fill();
		ctx.fillStyle = '#ffe082';
		ctx.strokeStyle = '#37474f';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.rect(x - 5, y - 28, 10, 11);
		ctx.fill();
		ctx.stroke();
	}
}

// Reward colour of each pickup: the light pool on the ground under a pixel sprite, the glow of the vector fallback.
const ITEM_GLOW = { dew: '128,222,234', magnet: '255,112,67', rage: '239,83,80', cracker: '255,235,59', slowtime: '179,229,252', feather: '255,255,255', chest: '255,213,79', star: '255,245,157' };

// Pickup lying at x,y (its centre; the ground is 12 below). `bob` lifts the body only, `art` is its Codex strip (#123)
// or null for the vector stand-in, `id` dephases neighbouring animations.
function drawItem(ctx, type, x, y, now, bob = 0, art = null, id = 0, lite = false) {
	const glow = ITEM_GLOW[type] || '255,255,255';
	if (type === 'chest') drawChestPillar(ctx, x, y + bob, now);
	if (art) {
		// Light pool on the ground in the reward colour (effect layer), the engine shadow, then the sprite.
		ctx.fillStyle = `rgba(${glow},${lite ? 0.3 : 0.3 + Math.sin(now * 4 + id) * 0.08})`;
		ctx.beginPath();
		ctx.ellipse(x, y + 12, 17, 6.5, 0, 0, TAU);
		ctx.fill();
		ctx.fillStyle = 'rgba(0,0,0,0.35)';
		ctx.beginPath();
		ctx.ellipse(x, y + 12, 9, 3.5, 0, 0, TAU);
		ctx.fill();
		blit(ctx, art, walkFrame(art, now, id), x, y + 12 + bob, ART, false);
		return;
	}
	y += bob;
	ctx.fillStyle = 'rgba(0,0,0,0.3)';
	ctx.beginPath();
	ctx.ellipse(x, y + 12, 10, 4, 0, 0, TAU);
	ctx.fill();
	// Soft glow so pickups stand out of the grass.
	ctx.fillStyle = `rgba(${glow},${0.18 + Math.sin(now * 4) * 0.06})`;
	ctx.beginPath();
	ctx.arc(x, y, 17, 0, TAU);
	ctx.fill();
	ctx.lineWidth = 1.5;
	ctx.strokeStyle = 'rgba(0,0,0,0.7)';
	switch (type) {
		case 'dew':
			ctx.fillStyle = '#b0bec5';
			ctx.beginPath();
			ctx.moveTo(x - 9, y - 6);
			ctx.quadraticCurveTo(x, y + 8, x + 9, y - 6);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.fillRect(x - 1.5, y + 1, 3, 7);
			ctx.fillRect(x - 5, y + 7, 10, 2.5);
			ctx.fillStyle = '#4dd0e1';
			ctx.beginPath();
			ctx.ellipse(x, y - 5, 7, 2.2, 0, 0, TAU);
			ctx.fill();
			break;
		case 'magnet':
			ctx.fillStyle = '#4e342e';
			ctx.beginPath();
			ctx.arc(x, y, 10, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.strokeStyle = '#ff7043';
			ctx.lineWidth = 2.5;
			ctx.beginPath();
			ctx.arc(x, y, 5.5, 0.6, TAU - 0.6);
			ctx.moveTo(x + 6, y);
			ctx.lineTo(x - 1, y);
			ctx.stroke();
			break;
		case 'rage':
		case 'slowtime': {
			const liquid = type === 'rage' ? '#e53935' : '#81d4fa';
			ctx.fillStyle = '#eceff1';
			ctx.fillRect(x - 2.5, y - 12, 5, 6);
			ctx.fillStyle = liquid;
			ctx.beginPath();
			ctx.arc(x, y + 2, 8, 0, TAU);
			ctx.fill();
			ctx.stroke();
			if (type === 'slowtime') {
				ctx.strokeStyle = '#0d47a1';
				ctx.beginPath();
				ctx.moveTo(x - 4, y - 2);
				ctx.lineTo(x + 4, y - 2);
				ctx.lineTo(x - 4, y + 6);
				ctx.lineTo(x + 4, y + 6);
				ctx.closePath();
				ctx.stroke();
			}
			break;
		}
		case 'cracker':
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(-0.5);
			ctx.fillStyle = '#ffeb3b';
			ctx.fillRect(-11, -5, 22, 10);
			ctx.fillStyle = '#e53935';
			for (let i = -9; i < 11; i += 6) ctx.fillRect(i, -5, 3, 10);
			ctx.strokeRect(-11, -5, 22, 10);
			ctx.restore();
			break;
		case 'feather':
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(-0.7 + Math.sin(now * 2) * 0.1);
			ctx.fillStyle = '#fafafa';
			ctx.beginPath();
			ctx.ellipse(0, 0, 4.5, 12, 0, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.strokeStyle = '#90a4ae';
			ctx.beginPath();
			ctx.moveTo(0, -11);
			ctx.lineTo(0, 15);
			ctx.stroke();
			ctx.restore();
			break;
		case 'chest': {
			ctx.fillStyle = '#6d4c41';
			ctx.beginPath();
			ctx.roundRect(x - 13, y - 9, 26, 18, 3);
			ctx.fill();
			ctx.stroke();
			ctx.fillStyle = '#ffca28';
			ctx.fillRect(x - 13, y - 3, 26, 3);
			ctx.fillRect(x - 2.5, y - 4, 5, 7);
			break;
		}
		case 'star': {
			ctx.fillStyle = '#fff59d';
			ctx.beginPath();
			for (let i = 0; i < 10; i++) {
				const a = (i / 10) * TAU - Math.PI / 2 + now * 0.8, rr = i % 2 ? 5 : 12;
				ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
			}
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			break;
		}
	}
}

// Light pillar over a chest, visible from afar (effect layer, kept with the pixel chest).
function drawChestPillar(ctx, x, y, now) {
	const g = ctx.createLinearGradient(x, y - 160, x, y);
	g.addColorStop(0, 'rgba(255,213,79,0)');
	g.addColorStop(1, `rgba(255,213,79,${0.35 + Math.sin(now * 3) * 0.1})`);
	ctx.fillStyle = g;
	ctx.fillRect(x - 10, y - 160, 20, 160);
}

// Hero figure: body in player color, hero-specific headgear in hero color.
export function drawHero(ctx, x, y, heroId, color, fx, fy, now, me) {
	const hero = HEROES[heroId] || HEROES.knight;
	const r = 14;
	ctx.fillStyle = 'rgba(0,0,0,0.38)';
	ctx.beginPath();
	ctx.ellipse(x, y + r * 0.95, r * 1.05, r * 0.38, 0, 0, TAU);
	ctx.fill();
	if (me) {
		ctx.strokeStyle = 'rgba(255,255,255,0.25)';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.ellipse(x, y + r * 0.95, r * 1.5, r * 0.55, 0, 0, TAU);
		ctx.stroke();
	}
	// Facing pointer.
	const len = Math.hypot(fx, fy) || 1;
	const ux = fx / len, uy = fy / len;
	ctx.fillStyle = color;
	ctx.globalAlpha = 0.85;
	ctx.beginPath();
	ctx.moveTo(x + ux * (r + 10), y + uy * (r + 10));
	ctx.lineTo(x + ux * (r + 2) - uy * 6, y + uy * (r + 2) + ux * 6);
	ctx.lineTo(x + ux * (r + 2) + uy * 6, y + uy * (r + 2) - ux * 6);
	ctx.closePath();
	ctx.fill();
	ctx.globalAlpha = 1;
	// Body.
	const bob = Math.sin(now * 8) * 0.8;
	ctx.fillStyle = color;
	ctx.strokeStyle = 'rgba(0,0,0,0.6)';
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.arc(x, y + bob, r, 0, TAU);
	ctx.fill();
	ctx.stroke();
	// Face.
	const lx = ux * 3;
	ctx.fillStyle = '#f5e6d3';
	ctx.beginPath();
	ctx.ellipse(x + lx, y - 2 + bob, r * 0.55, r * 0.45, 0, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#1b1b1b';
	ctx.beginPath();
	ctx.arc(x + lx - 3, y - 3 + bob, 1.6, 0, TAU);
	ctx.arc(x + lx + 3, y - 3 + bob, 1.6, 0, TAU);
	ctx.fill();
	// Headgear.
	ctx.fillStyle = hero.color;
	ctx.strokeStyle = 'rgba(0,0,0,0.55)';
	ctx.lineWidth = 1.5;
	if (heroId === 'herald') return drawHerald(ctx, x, y + bob, r, hero.color, now);
	if (heroId === 'smith') return drawSmith(ctx, x, y, r, hero.color, lx, ux, bob);
	if (heroId === 'stormcaller') return drawStormcaller(ctx, x, y, r, hero.color, now, bob);
	if (heroId === 'alchemist') return drawAlchemist(ctx, x, y, r, hero.color, lx, ux, now, bob);
	if (heroId === 'spearmaiden') return drawSpearmaiden(ctx, x, y, r, hero.color, ux, bob);
	ctx.beginPath();
	if (heroId === 'witch') {
		ctx.ellipse(x, y - r * 0.55 + bob, r * 1.1, r * 0.25, 0, 0, TAU);
		ctx.moveTo(x - r * 0.6, y - r * 0.6 + bob);
		ctx.lineTo(x + r * 0.5, y - r * 2.1 + bob);
		ctx.lineTo(x + r * 0.6, y - r * 0.6 + bob);
		ctx.closePath();
	} else if (heroId === 'ranger') {
		ctx.arc(x, y - r * 0.2 + bob, r * 0.95, Math.PI * 1.05, Math.PI * 1.95);
		ctx.lineTo(x + r * 0.4, y - r * 1.35 + bob);
		ctx.lineTo(x - r * 0.2, y - r * 1.55 + bob);
		ctx.closePath();
	} else {
		ctx.arc(x, y - r * 0.15 + bob, r * 0.95, Math.PI, 0);
		ctx.lineTo(x + r * 0.95, y - r * 0.3 + bob);
		ctx.lineTo(x - r * 0.95, y - r * 0.3 + bob);
		ctx.closePath();
		ctx.moveTo(x, y - r * 1.1 + bob);
		ctx.lineTo(x + 3, y - r * 1.6 + bob);
		ctx.lineTo(x - 3, y - r * 1.6 + bob);
		ctx.closePath();
	}
	ctx.fill();
	ctx.stroke();
}

function drawHerald(ctx, x, y, r, color, now) {
	// Tall rounded cowl.
	ctx.beginPath();
	ctx.moveTo(x - r * 1.0, y - r * 0.15);
	ctx.quadraticCurveTo(x - r * 1.05, y - r * 1.5, x, y - r * 1.95);
	ctx.quadraticCurveTo(x + r * 1.05, y - r * 1.5, x + r * 1.0, y - r * 0.15);
	ctx.lineTo(x + r * 0.7, y - r * 0.35);
	ctx.quadraticCurveTo(x, y - r * 1.05, x - r * 0.7, y - r * 0.35);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	// Swinging hand bell beside him.
	const sw = Math.sin(now * 4) * 0.35;
	const bx = x + r * 1.25, by = y - r * 0.1;
	ctx.save();
	ctx.translate(bx, by);
	ctx.rotate(sw);
	ctx.fillStyle = '#ffca28';
	ctx.beginPath();
	ctx.moveTo(-r * 0.12, -r * 0.55);
	ctx.quadraticCurveTo(-r * 0.4, -r * 0.45, -r * 0.42, r * 0.15);
	ctx.lineTo(r * 0.42, r * 0.15);
	ctx.quadraticCurveTo(r * 0.4, -r * 0.45, r * 0.12, -r * 0.55);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = '#6d4c41';
	ctx.beginPath();
	ctx.arc(0, r * 0.22, r * 0.11, 0, TAU);
	ctx.fill();
	ctx.restore();
}

// Vector fallback for «Копейщица»: crested helmet and an upright spear on the facing side.
function drawSpearmaiden(ctx, x, y, r, color, ux, bob) {
	const side = ux >= 0 ? 1 : -1;
	ctx.strokeStyle = '#8d6e63';
	ctx.lineWidth = 2.5;
	ctx.beginPath();
	ctx.moveTo(x + side * r * 1.05, y + r * 0.9 + bob);
	ctx.lineTo(x + side * r * 1.05, y - r * 1.9 + bob);
	ctx.stroke();
	ctx.fillStyle = '#cfd8dc';
	ctx.strokeStyle = 'rgba(0,0,0,0.6)';
	ctx.lineWidth = 1.2;
	ctx.beginPath();
	ctx.moveTo(x + side * r * 1.05, y - r * 2.45 + bob);
	ctx.lineTo(x + side * r * 1.05 - r * 0.28, y - r * 1.8 + bob);
	ctx.lineTo(x + side * r * 1.05 + r * 0.28, y - r * 1.8 + bob);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	// Helmet with a crest in the hero colour.
	ctx.fillStyle = '#b0bec5';
	ctx.strokeStyle = 'rgba(0,0,0,0.55)';
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.arc(x, y - r * 0.15 + bob, r * 0.95, Math.PI, 0);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.ellipse(x - side * r * 0.1, y - r * 1.15 + bob, r * 0.75, r * 0.22, -side * 0.25, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
}

function drawSmith(ctx, x, y, r, color, lx, ux, bob) {
	// Beard.
	ctx.fillStyle = '#5d4037';
	ctx.beginPath();
	ctx.moveTo(x + lx - r * 0.55, y + bob);
	ctx.quadraticCurveTo(x + lx, y + r * 0.95 + bob, x + lx + r * 0.55, y + bob);
	ctx.quadraticCurveTo(x + lx, y + r * 0.25 + bob, x + lx - r * 0.55, y + bob);
	ctx.fill();
	// Hammer over the shoulder, on the side away from the facing.
	const side = ux >= 0 ? -1 : 1;
	ctx.strokeStyle = '#6d4c41';
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.moveTo(x + side * r * 0.5, y + r * 0.4 + bob);
	ctx.lineTo(x + side * r * 1.15, y - r * 1.05 + bob);
	ctx.stroke();
	ctx.fillStyle = '#90a4ae';
	ctx.strokeStyle = 'rgba(0,0,0,0.6)';
	ctx.lineWidth = 1.5;
	ctx.save();
	ctx.translate(x + side * r * 1.15, y - r * 1.05 + bob);
	ctx.rotate(side * 0.42);
	ctx.beginPath();
	ctx.rect(-r * 0.55, -r * 0.28, r * 1.1, r * 0.56);
	ctx.fill();
	ctx.stroke();
	ctx.restore();
	// Wide flat cap with a brim.
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.rect(x - r * 1.1, y - r * 0.62 + bob, r * 2.2, r * 0.3);
	ctx.rect(x - r * 0.75, y - r * 1.12 + bob, r * 1.5, r * 0.52);
	ctx.fill();
	ctx.stroke();
}

function drawStormcaller(ctx, x, y, r, color, now, bob) {
	// Crackling crown of three bolts.
	const fl = 0.85 + Math.sin(now * 13) * 0.08;
	ctx.fillStyle = 'rgba(128,222,234,0.22)';
	ctx.beginPath();
	ctx.arc(x, y - r * 1.15 + bob, r * 1.0 * fl, 0, TAU);
	ctx.fill();
	ctx.fillStyle = color;
	ctx.beginPath();
	const w = r * 0.3;
	for (const k of [-1, 0, 1]) {
		const bx = x + k * r * 0.62, base = y - r * 0.5 + bob;
		const h = (k === 0 ? 1.6 : 1.2) * r * fl;
		const lean = k * r * 0.35;
		const pt = (u, v) => [bx + u * w + lean * v, base - v * h];
		const pts = [pt(-1, 0), pt(-0.1, 0.5), pt(-0.8, 0.5), pt(0.3, 1), pt(0.15, 0.58), pt(0.9, 0.58), pt(1, 0)];
		ctx.moveTo(pts[0][0], pts[0][1]);
		for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
		ctx.closePath();
	}
	ctx.fillStyle = '#e0f7fa';
	ctx.lineWidth = 1;
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = color;
	ctx.lineWidth = 1.5;
	// Headband.
	ctx.beginPath();
	ctx.ellipse(x, y - r * 0.55 + bob, r * 0.95, r * 0.2, 0, 0, TAU);
	ctx.fill();
	ctx.stroke();
}

function drawAlchemist(ctx, x, y, r, color, lx, ux, now, bob) {
	// Flask on the back, on the side away from the facing.
	const side = ux >= 0 ? -1 : 1;
	const fx = x + side * r * 1.05, fy = y + r * 0.1 + bob;
	ctx.fillStyle = 'rgba(220,240,255,0.55)';
	ctx.beginPath();
	ctx.arc(fx, fy, r * 0.5, 0, TAU);
	ctx.rect(fx - r * 0.13, fy - r * 0.85, r * 0.26, r * 0.45);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = '#9ccc65';
	ctx.beginPath();
	ctx.arc(fx, fy, r * 0.42, 0.15, Math.PI - 0.15);
	ctx.fill();
	ctx.fillStyle = 'rgba(220,255,180,0.8)';
	const ph = (now * 1.5) % 1;
	ctx.beginPath();
	ctx.arc(fx + r * 0.12, fy - ph * r * 0.9, r * 0.09, 0, TAU);
	ctx.fill();
	// Leather cap.
	ctx.fillStyle = '#8d6e63';
	ctx.beginPath();
	ctx.arc(x, y - r * 0.2 + bob, r * 0.92, Math.PI * 1.08, Math.PI * 1.92);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	// Goggles over the eyes.
	ctx.strokeStyle = '#4e342e';
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.moveTo(x - r * 0.95, y - r * 0.28 + bob);
	ctx.lineTo(x + r * 0.95, y - r * 0.28 + bob);
	ctx.stroke();
	ctx.fillStyle = color;
	ctx.strokeStyle = 'rgba(0,0,0,0.65)';
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.arc(x + lx - 3.5, y - 3.5 + bob, 3.6, 0, TAU);
	ctx.moveTo(x + lx + 3.5 + 3.6, y - 3.5 + bob);
	ctx.arc(x + lx + 3.5, y - 3.5 + bob, 3.6, 0, TAU);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = 'rgba(38,50,56,0.85)';
	ctx.beginPath();
	ctx.arc(x + lx - 3.5, y - 3.5 + bob, 2, 0, TAU);
	ctx.arc(x + lx + 3.5, y - 3.5 + bob, 2, 0, TAU);
	ctx.fill();
}

// Small preview canvas for hero cards.
export function drawHeroPreview(canvas, heroId, color) {
	const dpr = Math.min(2, window.devicePixelRatio || 1);
	const size = 56;
	canvas.width = size * dpr;
	canvas.height = size * dpr;
	const ctx = canvas.getContext('2d');
	ctx.setTransform(dpr * 1.3, 0, 0, dpr * 1.3, 0, 0);
	ctx.clearRect(0, 0, size, size);
	drawHero(ctx, size / 2 / 1.3, size / 2 / 1.3 + 4, heroId, color, 1, 0.3, 0, false);
}

