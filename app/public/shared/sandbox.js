import { evolutionPairs, evolutionCards, evolutionTraits } from './evolutions.js';
import { common } from './arsenal.js';
import { MOVES, evolutionBriefs } from './card-brief.js';

// #708. What the sandbox knows about an evolution comes from the shared tables only, and any of it may be missing.
const list = v => (Array.isArray(v) ? v : null);

export function sandboxCards(evo, grow) {
	const pair = evolutionPairs(evolutionCards[evo][7]).find(([first]) => first === evo);
	const needs = (list(evolutionTraits[evo]?.needs) ?? []).filter(id => Object.hasOwn(common, id));
	return [...needs, ...(grow ? pair : [evo])];
}

export const sandboxProof = id => list(evolutionTraits[id]?.proof) ?? [id];

// The movement to repeat and what it does. Without a brief: no movement and the first sentence of the card.
export function sandboxHint(id) {
	const [move, line] = list(evolutionBriefs[id]) ?? [];
	return { move: Object.hasOwn(MOVES, move ?? '') ? move : null, line: evolutionTraits[id]?.hint || line || String(evolutionCards[id][3] ?? '').split(/(?<=[.!?])\s/)[0] };
}
