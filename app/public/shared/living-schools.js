// Count copies, including the two granted by the forge. No character starts
// with an affinity, and reaching a threshold never disables a different one.
export const schools = {
	fire: { name:'Огонь', ids:['heat','furnace'], color:'#ffa76e' },
	cold: { name:'Холод', ids:['frost','permafrost'], color:'#84e6ff' },
	shock: { name:'Молния', ids:['static','winding','conductor','galvanism'], color:'#dbb0ff' },
	poison: { name:'Яд', ids:['poison','vitriol','contagion'], color:'#a3ec82' },
};
export const schoolOf = Object.fromEntries(Object.entries(schools).flatMap(([key,s])=>s.ids.map(id=>[id,key])));
export const points = (b, key) => schools[key].ids.reduce((sum,id)=>sum+(b[id]||0),0);
export const tier = count => Math.min(3, Math.floor(count / 2));

export function mastery(b) {
	return {
		fire:tier(points(b,'fire')), cold:tier(points(b,'cold')),
		shock:tier(points(b,'shock')), poison:tier(points(b,'poison')),
	};
}

// Percentages in the book and in combat come from the same table.
export const burnHit = [0,40,100,140];
export const burnSplash = [0,0,60,90];
export const fracture = [0,60,130,200];
export const freeze = [0,0,.4,.7];
export const lightning = [0,35,85,115];
export const staticCharge = n => 15 + 3 * (n - 1);
export const venom = [0,20,30,50];
export const instantTicks = [0,0,2,4];
