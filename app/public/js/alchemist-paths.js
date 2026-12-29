import { stamp } from './evo-sprites.js';
import { ST } from '/shared/content.js';
import { brewTiming } from '/shared/weapon-paths.js';

const layers = new WeakMap();

function liquid(ctx, art, frame, x, y, w, h, opacity) {
	const sheet = art.get('path_alchemist');
	stamp(ctx, sheet || art.get('evo_tide'), sheet ? frame : 3, x, y, w, h, opacity);
}

// Смешиваем цвет жидкости на прозрачной поверхности. Трава просвечивает через
// весь разлив одинаково, в том числе там, где пересеклись несколько бросков.
function poolLayer(ctx) {
	const { width, height } = ctx.canvas;
	let layer = layers.get(ctx);
	if (!layer) {
		layer = new OffscreenCanvas(width, height).getContext('2d');
		layers.set(ctx, layer);
	}
	if (layer.canvas.width !== width) layer.canvas.width = width;
	if (layer.canvas.height !== height) layer.canvas.height = height;
	layer.resetTransform();
	layer.clearRect(0, 0, width, height);
	layer.setTransform(ctx.getTransform());
	layer.globalCompositeOperation = 'lighten';
	return layer;
}

export function brewGround(ctx, art, snap, time) {
	const sites = snap.brewSites ?? [];
	const mix = sites.length > 1 && typeof OffscreenCanvas === 'function' ? poolLayer(ctx) : null;
	const ground = mix || ctx;
	for (const site of sites) {
		let active, warm = 0, end = 0;
		for (const row of site) {
			if (time < row[4] || time >= row[5]) continue;
			active = row;
			end = Math.max(end, row[5]);
			if (row[6]) warm = Math.max(warm, 1 - (row[5] - time) / .40);
		}
		if (!active) continue;
		const [, x, y, r] = active;
		const dry = warm ? 1 : Math.min(1, (end - time) / .34);
		const width = 2*r*Math.sqrt(dry);
		const swell = warm * (.5 + .5*Math.sin(time*29));
		liquid(ground, art, warm ? 1 : 0, x, y - 2*swell, width, width + 4*swell,
			(mix ? 1 : .50) * (.55 + .45*dry));
	}
	if (mix) {
		ctx.save();
		ctx.resetTransform();
		ctx.globalAlpha *= .50;
		ctx.drawImage(mix.canvas, 0, 0);
		ctx.restore();
	}
	for (const [, x, y, r, , , , born] of snap.brewBursts ?? []) {
		const age = time - born;
		if (age < 0 || age >= .32) continue;
		const left = 1 - age/.32;
		liquid(ctx, art, 0, x, y, 2*r*Math.sqrt(left), 2*r*Math.sqrt(left), .55*left);
	}
}

export function drawBottleBreak(ctx, art, bottle, time) {
	const left = 1 - (time - (bottle.landAt ?? bottle.st + bottle.fuse)) / brewTiming.drop;
	if (left <= 0) return;
	liquid(ctx, art, 2, bottle.x1, bottle.y1-10*left, 38*Math.sqrt(left), 32*left, .94);
}

// Над телами, под героем и полосами атак. С первого активного кадра выброс
// достаёт до радиуса удара, затем оседает в оставшуюся на земле жидкость.
export function brewSplashes(ctx, art, snap, time) {
	for (const site of snap.brewSites ?? []) {
		const row = site.findLast(z => time >= z[4] && time < z[5] && time-z[4] < .19);
		if (!row) continue;
		const [, x, y, r, born] = row, u = (time-born)/.19;
		const h = Math.sqrt(1-u)*r;
		liquid(ctx, art, 2, x, y-h*.36, (1.15+.35*u)*h, h, .92-.38*u);
	}
	for (const [, x, y, r, , , , born] of snap.brewBursts ?? []) {
		const age = time - born;
		if (age < 0 || age >= .22) continue;
		const left = 1 - age/.22;
		const size = 2*r*Math.sqrt(left), height = size*(.60+.40*left);
		const burst = art.get('path_alchemist_burst');
		if (burst) stamp(ctx, burst, 0, x, y, size, height, .60+.36*left);
		else liquid(ctx, art, 2, x, y, size, height, .60+.36*left);
	}
}

export function brewTouches(ctx, art, snap, time, game) {
	const painted = new Set(), pos = {};
	for (let j = (snap.brewTouches?.length ?? 0)-1; j >= 0; j--) {
		const [, , , ms, ids, points] = snap.brewTouches[j];
		const age = time - ms/1000;
		if (age < 0 || age >= brewTiming.stain) continue;
		for (let i=0; i<ids.length; i++) {
			if (painted.has(ids[i])) continue;
			painted.add(ids[i]);
			if (age < .095) {
				liquid(ctx, art, 4, points[2*i], points[2*i+1]-65*age, 20, 19, .94);
			} else if (game?.enemyPos(ids[i], pos)) {
				const state = snap.e[snap.eIdx.get(ids[i])+5];
				if (state & (ST.glass | ST.gold | ST.statue)) continue;
				const left = (brewTiming.stain-age)/(brewTiming.stain-.095);
				liquid(ctx, art, 4, pos.x, pos.y-7+4*(1-left), 15*left, 11*left, .72);
			}
		}
	}
}
