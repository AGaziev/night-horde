import { cel } from './living-weapon-art.js';
import { stamp } from './evo-sprites.js';

// В обычном бою знаки лежат под вражескими предупреждениями.
// Тот же атлас содержит крылатый огонь и четыре стихийных печати.
export function drawShortRoute(ctx, route, tm, sprites) {
	for (const {x,y} of route.points) {
		const phase = tm * 4 + x * .01;
		if (route.id === 'beacons') {
			const lamp = sprites?.get?.('prop_lamp');
			if (lamp) {
				stamp(ctx,lamp,Math.floor(tm*6)%3,x,y-37,54,81);
				continue;
			}
		}
		const seal = route.id === 'seals';
		if (cel(ctx,seal ? 7 : 15,x,y-(seal ? 0 : 19+4*Math.sin(phase)),seal ? 100 : 61,seal ? .1*Math.sin(phase) : 0)) continue;
		const backup = sprites?.get?.(seal ? 'item_star' : 'ember_flame');
		if (backup) stamp(ctx,backup,Math.floor(tm*6)%backup.frames,x,y-12,54);
	}
}

export function drawSealLink(ctx, link, tm, sprites) {
	if (tm < link.at || tm >= link.end) return;
	const [a,b] = link.points, dx = b.x-a.x, dy = b.y-a.y;
	const vein = sprites?.get?.('evo_stormcaller_vein');
	if (vein) {
		const left = link.end-tm;
		const frame = left >= .45 ? 0 : Math.min(3,1+Math.floor((.45-left)/.15));
		stamp(ctx,vein,frame,(a.x+b.x)/2,(a.y+b.y)/2,Math.hypot(dx,dy),60,1,Math.atan2(dy,dx));
	}
}

export function drawStepFlashes(ctx, flashes, tm, sprites) {
	for (const f of flashes) {
		const age = tm - f.at;
		if (age < 0 || age >= .4) continue;
		const frame = Math.min(3, Math.floor(age * 10));
		stamp(ctx,sprites?.get?.('evo_stormcaller_star'),frame,f.x,f.y,110 + age*90);
	}
}
