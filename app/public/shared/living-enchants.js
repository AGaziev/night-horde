import { schoolOf, points, tier } from './living-schools.js';

// Low five bits remain motion flags. A cast carries its own appearance,
// including delayed paths fired after another card or a reconnect.
// The first 18 cells of the atlas are in this exact order.
export const motifs = [
	'', 'fork','back','barb','vise','crescent','echo','jump','thread','orbit','homing','ricochet','mirror',
	'rear','wings','phalanx','scissors','windmill','cascade',
];
export const jewels = ['', 'detonator','contagion','galvanism','repeat','cross','glass','bloodshield','time'];
export const elements = ['', 'fire','cold','shock','poison'];
export const MOTION = 31;
// Paired sparks converge on the same enemy. Keep the second hand distinct
// even after both guided paths occupy the same screen cell.
export const SECOND_SPARK = 1 << 19;
export const motifIndex = Object.fromEntries(motifs.map((key,i)=>[key,i]));
const secondary = {return:'back', collapse:'back', flank:'crescent', orbit:'orbit', thread:'thread', barb:'barb'};
const other = {counter:13, trail:11, fuse:1, shards:12, bleed:3};
const weapon = new Set(['knife','spark','thrust','arc','line','flask','beam','hammer','thunder','shard']);

// Resolve ties by the latest distinct upgrade. Inventory order affects
// artwork only. Formations have their own graphic on each actual stroke.
export function castArt(b) {
	let form=0, jewel=0, element=0, high=0, accent=0;
	for(const id of Object.keys(b)) {
		if(!b[id]) continue;
		if (motifIndex[id] && motifIndex[id]<=12) form=motifIndex[id];
		if (other[id]) accent=other[id];
		const gem=jewels.indexOf(id);
		if(gem>0) jewel=gem;
		const key=schoolOf[id];
		if(key) {
			const n=points(b,key);
			if(n>=high) { high=n; element=elements.indexOf(key); }
		}
	}
	// [5..9] motif, [10..12] element, [13..14] mastery, [15..18] legendary.
	return ((form||accent)<<5) | (element<<10) | (tier(high)<<13) | (jewel<<15);
}

export function paintFlags(art, kind, stroke='') {
	const code = motifIndex[stroke] || motifIndex[secondary[kind]];
	if(code) return (art & ~(31<<5)) | (code<<5);
	if(weapon.has(kind)) return art;
	// Avoid repeating winglets on every ground patch and status tick.
	return art & ~(31<<5);
}
