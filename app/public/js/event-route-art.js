import { cel } from './living-weapon-art.js';
import { stamp } from './evo-sprites.js';

// Индексы в рисованном листе event_journey.
const huntFrame = { furnace: 5, loom: 6, swarmkeeper: 7 };
const sheet = sprites => sprites?.get?.('event_journey');
const samePoint = (a, b) => Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y);

function pointArt(ctx, id, p, tm, sprites, active) {
	const art = sheet(sprites), wave = Math.sin(tm * 8 + p.x * .01);
	if (id === 'seals' && !active && cel(ctx, 7, p.x, p.y, 100, .06 * wave)) return;
	if (art) {
		if (id === 'beacons') {
			const age = tm - p.at;
			const flare = active ? 8 * wave + 32 * Math.max(0, 1-age/.42) : 0;
			// Чаша и подножие неподвижны. Меняется только огонь над чашей.
			const height = 146, top = p.y-height, split = 45;
			ctx.drawImage(art.img, active ? 128 : 0, split, 128, 128-split,
				p.x-height/2, top+height*split/128, height, height*(128-split)/128);
			ctx.drawImage(art.img, active ? 128 : 0, 0, 128, split,
				p.x-height/2, top-flare, height, height*split/128+flare);
		} else if (id === 'wisp') {
			stamp(ctx, art, 2, p.x, p.y-27+4*wave, 92, 92+4*wave, 1, p.heading ?? 0);
		} else stamp(ctx, art, 3, p.x, p.y-12, 108+3*wave);
		return;
	}
	const seal = id === 'seals', lamp = id === 'beacons' && !active && sprites?.get?.('prop_lamp');
	if (lamp) return stamp(ctx,lamp,Math.floor(tm*6)%3,p.x,p.y-52,66,110);
	if (cel(ctx,seal ? 7 : 15,p.x,p.y-(seal ? 0 : 22),seal ? 100 : 73)) return;
	const backup = sprites?.get?.(seal ? 'item_star' : 'ember_flame');
	if (backup) stamp(ctx,backup,Math.floor(tm*6)%backup.frames,p.x,p.y-16,66);
}

export function drawShortRoute(ctx, route, tm, sprites, lit = []) {
	for (const point of route.points) {
		if (!lit.some(p => p.at <= tm && samePoint(p, point))) pointArt(ctx,route.id,point,tm,sprites,false);
	}
}

function comet(ctx, sprites, frame, a, b, t, size, arc) {
	const x = a.x + (b.x-a.x)*t, y = a.y + (b.y-a.y)*t - arc*4*t*(1-t);
	const angle = Math.atan2(b.y-a.y-4*arc*(1-2*t), b.x-a.x);
	const art = sheet(sprites);
	if (art) stamp(ctx,art,frame,x,y,size,size,1,angle);
	else stamp(ctx,sprites?.get?.('item_star'),0,x,y,size*.65);
}

function sealLink(ctx, link, tm, sprites) {
	if (tm < link.at || tm >= link.end) return;
	const [a,b] = link.points, dx = b.x-a.x, dy = b.y-a.y;
	const art = sheet(sprites), width = Math.hypot(dx,dy);
	const size = (60+4*Math.sin((tm-link.at)*14))*Math.min(1,(link.end-tm)/.25);
	stamp(ctx,art ?? sprites?.get?.('evo_stormcaller_vein'),art ? 4 : 0,
		(a.x+b.x)/2,(a.y+b.y)/2,width,size,1,Math.atan2(dy,dx));
	for (const p of link.points) pointArt(ctx,'seals',p,tm,sprites,true);
}

export function drawRouteScene(ctx, game, sprites) {
	const {a,b,tm} = game.view;
	const state = b.routeArt ?? (a?.routeArt?.won ? a.routeArt : null);
	const lit = state?.lit ?? [];
	const change = b.route?.changed ?? state?.at ?? b.tm;
	let route = tm < change ? a?.route : b.route;
	if (route?.id === 'wisp' && a?.route?.id === 'wisp') {
		const from = a.route.points[0], to = b.route?.points[0] ?? lit.at(-1);
		if (from && to) {
			const until = b.route ? b.tm : state.at;
			const t = until > a.tm ? Math.min(1, Math.max(0, (tm-a.tm)/(until-a.tm))) : 1;
			route = {...route, points:[{x:from.x+(to.x-from.x)*t, y:from.y+(to.y-from.y)*t,
				heading: Math.atan2(to.y-from.y,to.x-from.x)}]};
		}
	}
	if (route && tm >= route.changed && tm < route.end) drawShortRoute(ctx,route,tm,sprites,lit);

	const link = b.sealLink ?? a?.sealLink;
	if (link) sealLink(ctx,link,tm,sprites);
	const gift = b.huntGift ?? a?.huntGift;
	if (gift) drawReward(ctx,game,sprites,gift,tm-gift.at);
	if (!state || state.at !== null && !state.won && tm >= state.at) return;
	const age = tm - state.at;
	const last = lit.at(-1);
	for (const p of lit) {
		if (tm < p.at || state.at !== null && age >= .52) continue;
		if (state.id === 'beacons' || state.id === 'seals' && !(link && tm >= link.at))
			pointArt(ctx,state.id,p,tm,sprites,true);
		const flashAge = tm - (state.won && age >= 0 ? state.at : p.at);
		if (flashAge < 0 || flashAge >= .44) continue;
		const art = sheet(sprites), size = 120 * (1-flashAge/.44);
		stamp(ctx,art ?? sprites?.get?.('evo_stormcaller_star'),art ? 9 : Math.floor(flashAge*8),
			p.x,p.y-(state.id==='beacons' ? 108 : 16),size);
	}
	if (!last) return;
	if (state.id === 'beacons' && route?.points.length && tm >= last.at && tm < last.at+1.1) {
		const dest = route.points[0];
		comet(ctx,sprites,9,{x:last.x,y:last.y-105},{x:dest.x,y:dest.y-98},(tm-last.at)/1.1,34,42);
	}
	if (state.won) drawReward(ctx, game, sprites, last, age);
}

function drawReward(ctx, game, sprites, from, age) {
	if (age < 0 || age >= 1.2) return;
	for (const row of game.view.b.p) {
		const hero = game.playerPos(row[0], {});
		if (hero) comet(ctx,sprites,8,{x:from.x,y:from.y-26},hero,age/1.2,45,80);
	}
}

export function drawHuntBody(ctx, el, hunt, tm, sprites, winding) {
	const art = sheet(sprites);
	const rise = Math.min(1, Math.max(0, (tm-hunt.at)/.46));
	// Трещины открываются вместе с землёй. При замахе их цвет предупреждает о броске.
	if (rise < 1 || winding) {
		const earth = sprites?.get?.('hunt_earth');
		const frame = earth ? huntFrame[hunt.id] - 5 : 0;
		const width = rise < 1 ? 104 + 24*rise : 122 + 6*Math.cos((tm-hunt.at)*14);
		stamp(ctx, earth ?? sprites?.get?.('evo_smith_crack'), frame, el.x, el.y+10, width, width*48/128);
	}
	if (!art) return false;
	const height = 101 + 2*Math.sin(tm*7+el.id), foot = el.y+10;
	ctx.save();
	ctx.fillStyle = 'rgba(15,9,21,.63)';
	ctx.beginPath();
	ctx.ellipse(el.x,foot-2,34,9,0,0,Math.PI*2);
	ctx.fill();
	ctx.beginPath();
	ctx.rect(el.x-62,foot-height,124,height);
	ctx.clip();
	stamp(ctx,art,huntFrame[hunt.id],el.x,foot-height/2+(1-rise)*height*.83,height);
	ctx.restore();
	const y = foot-height*rise-8;
	ctx.fillStyle = '#201915'; ctx.fillRect(el.x-29,y,58,7);
	ctx.fillStyle = '#ffcf68'; ctx.fillRect(el.x-27,y+2,54*el.h/100,3);
	return true;
}
