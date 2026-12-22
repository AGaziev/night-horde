import { FINALE } from './content.js';

// Living only. The crest starts after the full warning. Its wake trails
// inside the advertised band, never reaching into the safe centre.
export const TIDES = {
	ebb: { start: 0, end: FINALE.atk.ebb.r, travel: .6 },
	flood: { start: FINALE.atk.flood.r1, end: FINALE.atk.flood.r0, travel: .8 },
};
export const WAKE = 16;

export function tideRadius(kind, age) {
	const { start, end, travel } = TIDES[kind];
	const k = Math.max(0, Math.min(1, (age - FINALE.atk[kind].warn) / travel));
	return start + (end - start) * k;
}
