import { MAP_FINDS, FIND_RANGE } from '/shared/map-finds.js';

const smallSheet = 'data:image/png;base64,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';
const smallTracks = 'data:image/png;base64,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';
const tiles = { chalk: 0, wheel: 1, boots: 2, pot: 3, stake: 4, stump: 5, rut: 7,
	spoke: 8, steam: 10, splash: 11, halo: 13 };
function artSheet(url, fallback) {
	let sheet;
	return () => {
		if (!sheet && typeof Image === 'function') {
			sheet = new Image();
			sheet.onerror = () => { sheet.onerror = null; sheet.src = fallback; };
			sheet.src = url;
		}
		return sheet?.complete && sheet.naturalWidth ? sheet : null;
	};
}
const art = artSheet('/sprites/map_finds_v2.png', smallSheet);
const trackArt = artSheet('/sprites/map_find_tracks.png', smallTracks);

// Центрированная клетка. У запасного листа та же раскладка, размер берём из файла.
function stamp(ctx, key, x, y, w, h = w) {
	const img = art();
	if (!img) return;
	const size = img.naturalWidth/4, tile = tiles[key];
	ctx.drawImage(img, tile%4*size, Math.floor(tile/4)*size, size, size, x-w/2,y-h/2,w,h);
}

function strip(ctx, key, ax, ay, x, y, width) {
	const length = Math.hypot(x-ax,y-ay);
	if (length < .1) return;
	ctx.save();
	ctx.translate(ax,ay);
	ctx.rotate(Math.atan2(y-ay,x-ax));
	stamp(ctx,key,length/2,0,length+2,width);
	ctx.restore();
}

function caption(ctx, text, x, y, color, size = 14) {
	ctx.font = 'bold ' + size + 'px system-ui';
	ctx.textAlign = 'center';
	ctx.lineJoin = 'round';
	ctx.lineWidth = 3;
	ctx.strokeStyle = '#17171c';
	ctx.strokeText(text, x, y);
	ctx.fillStyle = color;
	ctx.fillText(text, x, y);
}

export function mapRadar(ctx, field, mx, my, center, scale) {
	if (!field?.size) return;
	ctx.save();
	ctx.fillStyle = '#7efa69';
	ctx.strokeStyle = '#102515';
	ctx.lineWidth = 1.5;
	for (const [,x,y,,spent] of field.values()) {
		const dx = x-mx, dy = y-my;
		if (spent || dx*dx+dy*dy > FIND_RANGE**2) continue;
		ctx.beginPath();
		ctx.arc(center+dx*scale, center+dy*scale, 3, 0, Math.PI*2);
		ctx.fill();
		ctx.stroke();
	}
	ctx.restore();
}

function liveAt(game) {
	const { a,b,tm } = game.view;
	if (tm >= b.tm) return b.findLive;
	return a && tm >= a.tm ? a.findLive : game.findStartLive;
}

// Развёртка замкнутой черты. Участки удерживают свою часть рисунка, даже когда
// первый штрих исчез или герой продолжил путь после замыкания.
const chalkLoops = new WeakMap();
function loopEdges(event, strokes) {
	let edges = chalkLoops.get(event);
	if (edges) return edges;
	const [,at,pid,take] = event;
	edges = new Map();
	let total = 0, area = 0, origin;
	for (const [line] of strokes) {
		const [ax,ay,x,y,born,,owner] = line;
		if (owner !== pid || born < take || born > at) continue;
		origin ??= [ax,ay];
		const length = Math.hypot(x-ax,y-ay);
		if (!length) continue;
		area += (ax-origin[0])*(y-origin[1]) - (ay-origin[1])*(x-origin[0]);
		edges.set(born, { offset: total, length });
		total += length;
	}
	for (const edge of edges.values()) {
		edge.scale = 512/total;
		edge.side = Math.sign(area);
	}
	if (area) chalkLoops.set(event,edges);
	return edges;
}

// Размеры оригинала 512×112, у встроенной копии те же доли листа.
function trackCrop(ctx, img, sx, sy, sw, sh, x, y, w, h) {
	const scale = img.naturalWidth/512;
	ctx.drawImage(img,sx*scale,sy*scale,sw*scale,sh*scale,x,y,w,h);
}

// Соседние снимки используются несколькими кадрами. Сводим штрихи один раз на пару.
const chalkPairs = new WeakMap();
function chalk(ctx, renderer, game, img) {
	const { a,b,tm } = game.view;
	const lines = b.findLive?.lines, previous = a?.findLive?.lines;
	if (!img || (!lines?.length && !previous?.length)) return;
	let pair = chalkPairs.get(b);
	if (!pair || pair.a !== a) {
		const key = l => l[6]+'/'+l[4];
		const old = new Map((previous ?? []).map(l => [key(l),l]));
		const strokes = [];
		for (const l of lines ?? []) {
			const id = key(l);
			strokes.push([l,old.get(id),false]); old.delete(id);
		}
		for (const l of old.values()) strokes.push([l,l,true]);
		pair = { a,strokes }; chalkPairs.set(b,pair);
	}
	for (const [l,prior,retired] of pair.strokes) {
		if (retired && tm >= b.tm) continue;
		const [ax,ay,x,y,born,end,pid] = l;
		if (tm < born || tm >= end || !renderer.visible((ax+x)/2,(ay+y)/2)) continue;
		const last = end-10;
		const from = tm < last && prior;
		const start = from && a.tm < last ? a.tm : born;
		const u = last <= start ? 1 : Math.max(0, Math.min(1,(tm-start)/(last-start)));
		const ex = (from?.[2] ?? ax)*(1-u)+x*u, ey = (from?.[3] ?? ay)*(1-u)+y*u;
		const length = Math.hypot(ex-ax,ey-ay);
		if (!length) continue;
		ctx.save();
		ctx.translate(ax,ay);
		ctx.rotate(Math.atan2(ey-ay,ex-ax));
		const loop = game.findEffects?.find(e => e[0]==='findLoop' && e[2]===pid && born>=e[3] && born<=e[1] && tm>=e[1]);
		const edge = loop && loopEdges(loop,pair.strokes).get(born);
		if (edge?.side) {
			const width = Math.min(length,edge.length);
			ctx.scale(1,edge.side);
			trackCrop(ctx,img,edge.offset*edge.scale,20,width*edge.scale,36,0,-4,width,22);
			ctx.scale(1,edge.side);
		}
		// Берём соседние фрагменты длинного рисунка по времени рождения штриха.
		const offset = (born*64)%384;
		trackCrop(ctx,img,offset,0,Math.min(length,128),20,0,-7.5,length,15);
		ctx.restore();
	}
}

// Между двумя снимками у колеса и тела есть общая промежуточная точка касания.
export function findContactPose(hits, offset, tm, start, end, ax, ay, bx, by, out) {
	for (const hit of hits) {
		const at = hit[1];
		if (at < start || at > end) continue;
		if (at <= tm) { start = at; ax = hit[offset]; ay = hit[offset+1]; }
		else { end = at; bx = hit[offset]; by = hit[offset+1]; }
	}
	const t = end > start ? Math.min(1,Math.max(0,(tm-start)/(end-start))) : 0;
	out.x = ax+(bx-ax)*t; out.y = ay+(by-ay)*t;
	return out;
}

function rollingWheel(ctx, renderer, game, w, old) {
	const { tm, b, t } = game.view;
	const [id,bx,by,dx,dy,remaining,broken,sx,sy,at] = w;
	const birth = b.findWheelBirth?.get(id) ?? b.tm;
	if (!old && tm < birth) return;
	const start = old ?? [id,sx ?? bx,sy ?? by];
	const fraction = old ? t : b.tm > birth ? Math.min(1,(tm-birth)/(b.tm-birth)) : 1;
	let x = start[1]+(bx-start[1])*fraction, y = start[2]+(by-start[2])*fraction;
	const hits = b.findRollHits?.get(id);
	if (hits && tm < b.tm) ({x,y} = findContactPose(hits,7,tm,old ? game.view.a.tm : birth,b.tm,start[1],start[2],bx,by,{}));
	const origin = old && tm < at ? old : w;
	const ox = origin[7] ?? start[1], oy = origin[8] ?? start[2];
	const distance = Math.hypot(x-ox,y-oy);
	const tail = Math.min(distance,185);
	if (renderer.visible(x,y,220)) strip(ctx,'rut',x-origin[3]*tail,y-origin[4]*tail,x,y,15);
	if (!renderer.visible(x,y)) return;
	const age = broken ? tm-(broken-.8) : -1;
	const turn = sx === undefined ? -remaining-Math.hypot(bx-x,by-y) : distance;
	const heading = dx<0 || (!dx && dy<0) ? -1 : 1;
	(renderer.findWheelBodies ??= []).push({ x: age>=0 ? bx : x, y: age>=0 ? by : y, age, angle: heading*turn/24 });
}

// Колея под ногами, обод и спицы поверх толпы, всё ниже красных угроз.
function wheelBody(ctx, {x,y,age,angle}) {
	if (age >= 0) {
		if (age >= .8) return;
		for (let i=0;i<6;i++) {
			const angle = i*Math.PI/3 + .3;
			const fly = Math.min(1,age*2.3);
			const size = 25*(1-Math.max(0,(age-.5)/.3));
			ctx.save();
			ctx.translate(x+Math.cos(angle)*(12+32*fly),y-15+Math.sin(angle)*16*fly-24*Math.sin(Math.PI*fly));
			ctx.rotate(angle+fly*2);
			stamp(ctx,'spoke',0,0,size);
			ctx.restore();
		}
	} else {
		ctx.save();
		ctx.translate(x,y-23);
		ctx.scale(.82,1);
		ctx.rotate(angle);
		stamp(ctx,'wheel',0,0,51);
		ctx.restore();
	}
}

export function findGround(ctx, renderer, game) {
	const { a,b,tm } = game.view;
	const img = trackArt();
	chalk(ctx,renderer,game,img);
	const wakes = new Map();
	for (const e of game.findEffects ?? []) {
		if (e[0]==='findLift') {
			const idx = b.eIdx?.get(e[2]), age = tm-e[1];
			if (idx === undefined || b.e[idx+1] !== e[3] || age >= .32) continue;
			const lifts = renderer.lightningLift ??= new Map();
			lifts.set(e[2],Math.max(lifts.get(e[2]) ?? 0, 18*Math.sin(Math.PI*age/.32)));
		}
		if (e[0]!=='findDash') continue;
		const key = e[2]+'/'+e[3], path = wakes.get(key) ?? [e[4],e[5]];
		const t = Math.min(1,(tm-e[1])/Math.max(.001,e[8]));
		path[2] = e[4]+(e[6]-e[4])*t; path[3] = e[5]+(e[7]-e[5])*t;
		path[4] = tm-e[1];
		wakes.set(key,path);
	}
	for (const [ax,ay,x,y,age] of wakes.values()) if (renderer.visible(x,y,240)) {
		const u = Math.min(1,age/.55);
		const length = Math.hypot(x-ax,y-ay)*(1-u*u);
		if (!img || length <= 0) continue;
		ctx.save();
		ctx.translate(x,y);
		ctx.rotate(Math.atan2(y-ay,x-ax));
		const height = Math.min(34,length*.65)*(1-u*u);
		trackCrop(ctx,img,0,56,240,56,-length,-height/2,length,height);
		ctx.restore();
	}
	for (const [,x,y,,spent] of game.findField.values()) if (spent && renderer.visible(x,y)) stamp(ctx,'stump',x,y-8,34);
	if (renderer.findWheelBodies) renderer.findWheelBodies.length = 0;
	const wheels = b.findLive?.wheels ?? [];
	for (const w of wheels) rollingWheel(ctx,renderer,game,w,a?.findLive?.wheels?.find(p => p[0]===w[0]));
	if (tm < b.tm) for (const old of a?.findLive?.wheels ?? []) {
		if (!wheels.some(w=>w[0]===old[0]) && old[6]>tm) rollingWheel(ctx,renderer,game,old,old);
	}
}

export function findFlags(ctx, renderer, game) {
	const { tm } = game.view;
	for (const w of renderer.findWheelBodies ?? []) wheelBody(ctx,w);
	for (const [id,x,y,kind,spent] of game.findField.values()) {
		if (spent || !renderer.visible(x,y)) continue;
		const sway = Math.sin(tm*2.8+id), bob = 2*sway;
		ctx.save();
		ctx.translate(x,y);
		stamp(ctx,'halo',9,-21,86+5*sway,73+5*sway);
		ctx.rotate(sway*.028);
		stamp(ctx,'stake',-9,-28,65);
		ctx.restore();
		stamp(ctx,kind,x+13,y-18+bob,52);
		if (kind==='pot') stamp(ctx,'steam',x+13,y-49+bob,26,22+2*sway);
		if (Math.hypot(renderer.camX-x,renderer.camY-y) > 200) continue;
		const healthy = kind === 'pot' && !liveAt(game)?.hungry;
		caption(ctx,healthy ? 'Котелок · все здоровы' : MAP_FINDS[kind].name,x,y-65,'#f6f2e7');
	}
}

export function findHeroes(ctx, renderer, game) {
	const { tm } = game.view, p = {};
	for (const [pid,kind,end] of liveAt(game)?.hands ?? []) {
		if (tm >= end || !game.playerPos(pid,p) || !renderer.visible(p.x,p.y)) continue;
		stamp(ctx,kind,p.x+22,p.y-20,18);
		const left = Math.min(1,(end-tm)/MAP_FINDS[kind].duration);
		ctx.fillStyle = '#253026'; ctx.fillRect(p.x+13,p.y-10,18,3);
		ctx.fillStyle = '#a1d994'; ctx.fillRect(p.x+13,p.y-10,18*left,2);
	}
	for (const note of game.findNotices) {
		const age = tm-note.at;
		for (const [pid,n,down] of note.aid ?? []) {
			if (!game.playerPos(pid,p) || !renderer.visible(p.x,p.y)) continue;
			if (age < .75) {
				const u = age/.75;
				stamp(ctx,'splash',p.x,p.y-12-12*u,38+20*Math.sin(Math.PI*u),40*(1-u*u));
				stamp(ctx,'steam',p.x+8,p.y-31-22*u,21*(1-u),28*(1-u));
			}
			caption(ctx, down ? 'Подъём '+n+'%' : '+'+n,p.x+28,p.y-29-age*10,'#aeffb0',16);
		}
	}
	// Последнее касание получает одну строку даже при двух событиях в одном пакете.
	const shown = new Set();
	for (let i=game.findNotices.length-1;i>=0;i--) {
		const note = game.findNotices[i];
		if (shown.has(note.pid) || !game.playerPos(note.pid,p) || !renderer.visible(p.x,p.y)) continue;
		shown.add(note.pid);
		const look = renderer.heroSkins?.get(note.pid);
		const nameOffset = look?.name ?? 53*Math.max(0,(look?.scale ?? 1)-1);
		ctx.save();
		ctx.translate(p.x,p.y-52-nameOffset);
		const zoom = renderer.zoom || 1;
		ctx.scale(1/zoom,1/zoom);
		const text = note.busy ? 'Руки заняты' : MAP_FINDS[note.kind].hint;
		ctx.font = 'bold 15px system-ui';
		const width = Math.ceil(ctx.measureText(text).width)+36;
		ctx.fillStyle = '#192222';
		ctx.beginPath(); ctx.roundRect(-width/2,-32,width,26,6); ctx.fill();
		stamp(ctx,note.kind,12-width/2,-19,21);
		caption(ctx,text,10,-14,'#fff4cd',15);
		ctx.restore();
	}
}
