import { FINALE } from './content.js';

// A pose may continue beyond its warning. Never use this for danger or FX.
export function motionEnd({ kind, duration, paired }, ev) {
	if (kind === 'trap' && paired) return FINALE.atk.fan.warn + FINALE.atk.fan.again;
	if (kind === 'whirl') return duration + ev[6];
	if (kind === 'steps') return duration + Math.hypot(ev[3] - ev[1], ev[4] - ev[2]) / FINALE.atk.steps.speed;
	return duration;
}

export function poseLife(cast, ev) {
	const { kind } = cast;
	if (kind === 'double' || kind === 'contact' || (kind === 'hammer' && ev[0] !== 'warn')) return 0;
	return motionEnd(cast, ev) + FINALE.waltz.step + .2;
}
