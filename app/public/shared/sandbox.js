import { evolutionPairs, evolutionCards } from './evolutions.js';

// #708. Two moves grow on an ordinary card, the rest work from the first evolution.
const NEEDS = { focus: ['teeth'], stormcallerTroika: ['special'] };

export function sandboxCards(evo, grow) {
	const pair = evolutionPairs(evolutionCards[evo][7]).find(([first]) => first === evo);
	return [...(NEEDS[evo] ?? []), ...(grow ? pair : [evo])];
}
