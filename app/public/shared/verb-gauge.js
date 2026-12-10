// #387: the verb gauge under the hp bar — one number 0..1 for every hero, so no hero runs with an empty slot.
// verb is the snapshot's p[15] (server/hero-verbs.js verbRow), mob the hero's row of snapshot `mob`
// ([pid, epoch, dashReadyAt, dashLeft, dashCooldown]), tm the snapshot clock.
import { HEROES, HERO_VERBS as V } from './content.js';
import { DASH } from './mobility.js';

const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

// Dash readiness: 0 right after the dash, 1 when it is ready. A refund moves readyAt and cooldown together, so the
// start (readyAt − cooldown) stays put and the shorter cooldown jumps the gauge forward.
export function dashFrac(mob, tm) {
	if (!Array.isArray(mob)) return 1;
	const readyAt = mob[2] ?? 0, cooldown = mob[4] ?? DASH.cooldown;
	if (!(cooldown > 0) || readyAt <= tm) return 1;
	return clamp01((tm - (readyAt - cooldown)) / cooldown);
}

// Fill of the gauge for a hero, or null for an unknown hero. Knight: firmness in the stance (full — the next own hit
// strikes «Удар у ворот»), out of it the stand-still build-up to the stance (verb[2]).
export function verbFrac(hero, verb, mob, tm) {
	if (!HEROES[hero]) return null;
	const [a = 0, b = 0, c = 0] = Array.isArray(verb) ? verb : [];
	switch (hero) {
		case 'knight': return clamp01(a ? b / (V.knight.firm - 1) : c);
		case 'witch': case 'spearmaiden': return dashFrac(mob, tm);
		case 'ranger': return clamp01(a / V.ranger.full);
		case 'smith': return clamp01(a / V.smith.full);
		case 'herald': return clamp01(a / V.herald.max);
		case 'stormcaller': return clamp01(a / V.stormcaller.max);
		case 'alchemist': return clamp01(a / V.alchemist.cap);
		default: return 0; // a new hero still gets an (empty) gauge
	}
}
