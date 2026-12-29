import { chainLayout, wristSpan, chainRepeat } from '/shared/boss-chain.js';
import { bossPreview } from './boss-item-previews.js';
import { BOSS_ITEMS, bossItemFrame } from '/shared/boss-items.js';

export function bossIcon(id) {
	const pic = document.createElement('span');
	pic.className = 'boss-item-icon';
	pic.style.setProperty('--cell', bossItemFrame[BOSS_ITEMS[id].cell]);
	pic.title = BOSS_ITEMS[id].name;
	return pic;
}

export function bossPicker(net, game) {
	const panel = document.getElementById('boss-picker'), options = panel.querySelector('div');
	const timer = panel.querySelector('time');
	let hand, clock;
	const pick = (i, id = hand?.id) => {
		if (game.menuPause) return false;
		if (!hand || hand.id !== id || !Number.isInteger(i) || !hand.options[i]) return false;
		if (net.connected) net.send({ t: 'boss-pick', id: hand.id, i });
		return true;
	};
	const menu = () => { panel.inert = !!game.menuPause; };
	function show(next) {
		clearInterval(clock);
		hand = next;
		game.bossHand = next;
		panel.hidden = !next;
		menu();
		if (!next) return;
		options.replaceChildren(...next.options.map((id, i) => {
			const item = BOSS_ITEMS[id], button = document.createElement('button');
			button.type = 'button';
			button.className = 'boss-card smithy-action';
			button.dataset.item = id;
			if (next.index === i) button.classList.add('automatic');
			const pic = bossIcon(id), name = document.createElement('strong');
			pic.ariaHidden = 'true';
			const line = document.createElement('span'), key = document.createElement('kbd');
			name.textContent = item.name;
			line.textContent = id === 'cursed-crown' && next.danger ? item.text + ' Опасно.' : item.text;
			key.textContent = String(i + 1);
			button.append(pic, key, name, line);
			button.onfocus = () => {
				if (game.menuPause || !net.connected || hand?.id !== next.id || hand.index === i) return;
				hand.index = i;
				for (const card of options.children) card.classList.toggle('automatic', card === button);
				net.send({ t:'boss-focus', id:hand.id, i });
			};
			button.onclick = () => pick(i, next.id);
			return button;
		}));
		let left = next.left, seen = performance.now();
		const update = () => {
			const now = performance.now();
			if (!game.frozen) left -= (now - seen) / 1000; // пауза в меню держит и отсчёт на сервере
			seen = now;
			timer.textContent = Math.max(0, Math.ceil(left)) + ' с';
		};
		update();
		clock = setInterval(update, 125);
	}
	return { show, pick, menu };
}

export const bossSheets = Object.fromEntries(Object.entries({
	bi_icons: [32, 32, 22], bi_wave: [96, 96, 4],
	bi_sand: [48, 48, 4], bi_anchor: [64, 64, 4], bi_blood_step: [48, 24, 4],
	bi_aegis: [48, 48, 4], bi_sand_grain: [8, 8, 1], bi_ward: [48, 48, 5],
	bi_fx_ward: [60, 60, 4], bi_fx_aegis: [72, 76, 4], bi_fx_sand: [40, 42, 4],
	bi_fx_salt: [260, 260, 3], bi_fx_anchor: [70, 66, 4], bi_fx_smoke: [218, 218, 4],
	bi_fx_debt: [50, 46, 4], bi_fx_camp: [60, 58, 4], bi_fx_light: [300, 300, 3],
	bi_fx_rune: [24, 26, 8], bi_fx_brass: [24, 26, 8],
}).map(([id, [w, h, frames]]) => [id, { file: id + '.png', cell: [w, h], frames, anchor: [w/2, h/2] }]));

function stamp(ctx, sprites, key, frame, x, y, w, h) {
	const s = sprites.get(key) || bossPreview(key);
	if (!s) return false;
	h ??= w ?? s.ch;
	w ??= s.cw;
	ctx.drawImage(s.img, frame * s.cw, 0, s.cw, s.ch, Math.round(x - w/2), Math.round(y - h/2), w, h);
	return true;
}

const pelts = ['fast', 'leech', 'armored', 'blink', 'volatile'];

// Следы и наплечники привязаны к одной позе носителя.
function drawPelt(ctx, sprites, hide, x, y, tm, facing) {
	const phase = ((tm - hide.start) * 1.6) % 1;
	const side = facing < 0 ? -1 : 1;
	ctx.save();
	ctx.translate(x, y - 4);
	if (side < 0) ctx.scale(-1, 1);
	switch (hide.kind) {
		case 'fast':
			stamp(ctx,sprites,'bi_pelt_trail',1,-27-phase*4,6,44,23);
			break;
		case 'leech':
			stamp(ctx,sprites,'bi_pelt_trail',0,-36+phase*14,4-phase*4,40,24);
			break;
		case 'blink':
			stamp(ctx,sprites,'bi_pelt_trail',3,-8-4*Math.sin(phase*Math.PI),-3,59,36);
			break;
		case 'volatile':
			stamp(ctx,sprites,'bi_pelt_trail',2,21+phase*5,-4-phase*13,27,23);
			break;
	}
	stamp(ctx,sprites,'bi_pelt',pelts.indexOf(hide.kind),0,0,60,36);
	ctx.restore();
}

const gear = { horns:['bi_horns',0,-26,35,22], lantern:['bi_soul_lantern',-14,1,17],
	candle:['bi_vigil',12,4,14], pipes:['bi_pipes',-10,-11,23], rope:['bi_rope_hook',15,-7,16], face:['bi_mask',-12,-15,12] };

export function drawBossGear(ctx, sprites, kit, x, y, nameRight, nameY, own, tm, crownTop = y-27, crownX = x, facing = 1) {
	if (!kit?.ids.length) return;
	ctx.save();
	for (const [i, id] of kit.ids.entries()) {
		const cell = BOSS_ITEMS[id]?.cell;
		if (cell === undefined) continue;
		const picked = id === kit.ids.at(-1) && tm - kit.picked < .5;
		ctx.globalAlpha = kit.ready[id] > tm || (id === 'aegis' && kit.spent) ? .55 : 1;
		const size = picked ? 24 : own ? 13 : 11;
		const px = picked ? x : own ? x + (i - (kit.ids.length - 1)/2) * 13 : nameRight + 8 + i * 11;
		const py = picked ? nameY - 16 : own ? y + 12 : nameY - 5;
		if (id === 'duo-chain' || id === 'cursed-crown') {
			ctx.globalAlpha = own ? 1 : .5;
			if (id === 'cursed-crown') {
				const n=kit.pack || 0, frame=n>=25?3:n>=15?2:n>=5?1:0;
				stamp(ctx,sprites,'bi_crown',frame,crownX,crownTop-14,38,29);
			} else if (!kit.partner) stamp(ctx,sprites,'bi_cuff',0,x+6,y-6,9,9);
			if (picked || !own) stamp(ctx,sprites,'bi_icons',bossItemFrame[cell],px,py,size);
		} else if (id === 'pin-doll' || id === 'catcher-glove') {
			ctx.globalAlpha = own ? 1 : .5;
			if (id === 'pin-doll') stamp(ctx,sprites,'bi_doll',Number(tm-kit.tugAt < .25),x-12,y+4,16,16);
			else {
				const g = kit.glove, active = g && g.at <= tm && !(kit.releaseAt >= g.at && kit.releaseAt <= tm);
				const releasing = tm >= kit.releaseAt && tm-kit.releaseAt < .16;
				const caught = active && g.times?.some(at => at <= tm);
				const frame = active ? Number(!!caught) : releasing ? 3 : 2;
				const reach = active || releasing ? 24 : 14;
				ctx.save();
				ctx.translate(x+(g ? g.dx : 1)*reach, y-9+(g ? g.dy : 0)*reach);
				ctx.rotate(g ? Math.atan2(g.dy,g.dx)+Math.PI/2 : .35);
				stamp(ctx,sprites,'bi_glove',frame,0,0,active || releasing ? 38 : 20);
				ctx.restore();
			}
			if (picked || !own) stamp(ctx,sprites,'bi_icons',bossItemFrame[cell],px,py,size);
		} else if (id === 'lamp' || id === 'strange-hide' && kit.hide?.end > tm || id === 'coffin-nail' && !(kit.ready[id] > tm)) {
			ctx.globalAlpha = own ? 1 : .5;
			if (id === 'lamp') stamp(ctx,sprites,'bi_lamp',2*(kit.flames || 0)+Math.floor(tm*8)%2,x-14,y-6,16,24);
			if (id === 'strange-hide') drawPelt(ctx,sprites,kit.hide,x,y,tm,facing);
			if (id === 'coffin-nail' && !stamp(ctx,sprites,'bi_icons',bossItemFrame[cell],x+12,y+3,15)) {
				ctx.save(); ctx.translate(x+12,y+3); ctx.rotate(.55);
				stamp(ctx,sprites,'bi_nail',0,0,0,9,18); ctx.restore();
			}
			if (picked || !own) stamp(ctx,sprites,'bi_icons',bossItemFrame[cell],px,py,size);
		} else if (own && !picked && gear[id]) {
			const [sheet, ox, oy, w, height] = gear[id];
			const frame = id === 'lantern' ? Math.min(3,Math.floor((kit.souls || 0)/10)) :
				id === 'pipes' ? (kit.pipes || 0) : id === 'rope' ? Number(!!kit.aim) : 0;
			if (!stamp(ctx,sprites,sheet,frame,x+ox,y+oy,w,height) && !stamp(ctx,sprites,'bi_icons',bossItemFrame[cell],x+ox,y+oy,16)) haze(ctx,x+ox,y+oy,9,'223,201,158');
		} else if (id === 'ward' && own && !picked) stamp(ctx, sprites, 'bi_ward', kit.runes, x - 16, y - 9, 22);
		else if (id === 'aegis' && own && !picked) stamp(ctx, sprites, 'bi_aegis', kit.spent ? 3 : Math.floor(tm*6)%3, x + 16, y - 10, 23);
		else if (id === 'aegis' && kit.spent) stamp(ctx, sprites, 'bi_aegis', 3, px, py, size);
		else stamp(ctx, sprites, 'bi_icons', bossItemFrame[cell], px, py, size);
		if (own && kit.ready[id] > tm) {
			ctx.globalAlpha = 1;
			ctx.font = 'bold 9px system-ui';
			ctx.textAlign = 'center';
			ctx.fillStyle = '#f6f2e7';
			const left = String(Math.ceil(kit.ready[id] - tm));
			ctx.strokeText(left, px, py + 4);
			ctx.fillText(left, px, py + 4);
		}
	}
	ctx.restore();
}

// У общих запасных лент радиус тела указан в пикселях исходного рисунка.
function fieldFallback(ctx, sprites, key, frame, x, y, radius, tint) {
	const s = sprites.get(key);
	if (s) stamp(ctx, sprites, key, Math.min(frame, s.frames - 1), x, y, radius * s.cw / s.body);
	else {
		// Запасной лист принадлежит другой вещи и едет, только когда отказал основной.
		const group = sprites.manifest?.[key]?.load;
		if (group) sprites.warm(group);
		haze(ctx, x, y, radius, tint);
	}
}

// Рисунков ещё нет: мягкая дымка держит край действия на настоящем радиусе.
const tints = { ward:'255,206,112', aegis:'255,206,112', salt:'226,238,244', smoke:'176,188,190',
	camp:'255,178,92', anchor:'132,206,186', sand:'240,208,128', debt:'255,184,96' };
function haze(ctx, x, y, radius, tint) {
	for (let i = 0; i < 14; i++) {
		const angle = i * Math.PI / 7 + .2 * Math.sin(i * 5), size = radius * (.27 + .05 * Math.sin(i * 3));
		const px = x + Math.cos(angle) * (radius - size), py = y + Math.sin(angle) * (radius - size);
		const cloud = ctx.createRadialGradient(px, py, 0, px, py, size);
		cloud.addColorStop(0, `rgba(${tint},.5)`);
		cloud.addColorStop(.6, `rgba(${tint},.22)`);
		cloud.addColorStop(1, `rgba(${tint},0)`);
		ctx.fillStyle = cloud;
		ctx.fillRect(px - size, py - size, size * 2, size * 2);
	}
}

// В третьей ячейке лежат средний вал 512², вспышка 160×100 и три частицы 24².
const fallPartsX = 2 * 800;
const fallRadius = t => 16 + 384 * (1 - (1 - Math.min(1, t / .26)) ** 2);

// Вид, направление, время отрыва от гребня, время в воздухе, дальность полёта.
const fallLitter = [
	[0, 2.63, .043, .14, 34], [2, -.76, .055, .13, 28], [1, .45, .08, .17, 40],
	[2, -2.13, .101, .14, 24], [0, -.39, .122, .23, 31], [1, 1.65, .137, .21, 35],
	[0, -2.68, .151, .25, 32], [2, 2.02, .158, .18, 22], [0, .90, .164, .28, 27],
	[1, -1.83, .17, .29, 26], [2, .11, .187, .21, 14], [0, 2.92, .191, .28, 18],
	[2, -.95, .199, .23, 16], [1, 2.22, .212, .28, 13],
];

function drawFallLitter(ctx, img, x, y, age, light) {
	for (const [kind, angle, start, life, distance] of fallLitter) {
		const t = (age - start) / life;
		if (t < 0 || t >= 1) continue;
		const radius = fallRadius(start) - 16 + distance * t * (2 - t);
		const px = x + Math.cos(angle) * radius;
		const py = y + Math.sin(angle) * radius - 44 * t * (1 - t);
		const width = Math.round(24 * (.5 + .5 * Math.abs(Math.cos(t * Math.PI * 1.4))));
		ctx.globalAlpha = light * Math.min(1, (1 - t) * 3);
		ctx.drawImage(img, fallPartsX + 512 + kind * 24, 112, 24, 24,
			Math.round(px - width / 2), Math.round(py - 12), width, 24);
	}
}

// Сервер отталкивает толпу сразу. На дальнем краю вздрагивает трава,
// затем от тела до неё добегает свет. Время берём из того же снимка, что и поле.
function drawFall(ctx, sprites, x, y, age) {
	const travel = Math.min(1, age / .26);
	const radius = fallRadius(age);
	const cooling = Math.min(1, Math.max(0, (age - .26) / .24));
	const light = ctx.globalAlpha;
	ctx.globalCompositeOperation = 'lighter';
	const fall = sprites.get('bi_fx_fall');
	if (fall) {
		if (travel < 1) {
			ctx.globalAlpha = light * .55 * (1 - travel);
			stamp(ctx, sprites, 'bi_fx_fall', 1, x, y);
		}
		if (age < .14) {
			const w = 32 + 128 * Math.min(1, age / .047);
			const h = w * 100 / 160;
			ctx.globalAlpha = light * Math.min(1, (.14 - age) / .08);
			ctx.drawImage(fall.img, fallPartsX + 512, 0, 160, 100,
				Math.round(x - w/2), Math.round(y - h/2), w, h);
		}
		// Пока движется свет, передаём его со среднего вала на дальний при том же радиусе.
		const outer = Math.min(1, Math.max(0, (radius - 220) / 32));
		if (age > 0 && outer < 1) {
			ctx.globalAlpha = light * (1 - outer) * Math.min(1, age / .022);
			ctx.drawImage(fall.img, fallPartsX, 0, 512, 512,
				Math.round(x - radius), Math.round(y - radius), 2 * radius, 2 * radius);
		}
		if (outer > 0) {
			// За золотой кромкой тянется нарисованный хвост из пыли и полёгшей травы.
			ctx.globalAlpha = light * outer * (1 - cooling) ** 2;
			stamp(ctx, sprites, 'bi_fx_fall', 3, x, y, radius * 2);
			stamp(ctx, sprites, 'bi_fx_fall', 0, x, y, radius * 2);
		}
		if (cooling > 0) {
			ctx.globalAlpha = light * 4 * cooling * (1 - cooling);
			stamp(ctx, sprites, 'bi_fx_fall', 1, x, y);
		}
		drawFallLitter(ctx, fall.img, x, y, age, light);
		return;
	}

	// У Рога гребень второй позы занимает 1098 исходных пикселей.
	// Даже на полном радиусе этот рисунок только уменьшается.
	const horn = sprites.get('item_horn');
	if (!horn) {
		if (sprites.manifest?.item_horn?.load) sprites.warm(sprites.manifest.item_horn.load);
		ctx.globalAlpha = light * .65 * (1 - cooling);
		haze(ctx, x, y, 400, '255,180,68');
		return;
	}
	const full = 800 * horn.cw / 1098;
	if (travel < 1) {
		ctx.globalAlpha = light * .22 * (1 - travel);
		stamp(ctx, sprites, 'item_horn', 1, x, y, full);
	}
	ctx.globalAlpha = light * (1 - cooling) ** 2;
	stamp(ctx, sprites, 'item_horn', 1, x, y, full * radius / 400);
}

function shatter(ctx, sprites, field, age) {
	const { id, x, y } = field, ward = id === 'ward';
	const key = ward ? 'bi_fx_rune' : 'bi_fx_brass';
	const radius = ward ? 220 : 320;
	// Руны разлетаются от пятого удара. У щита сначала раскрываются створки,
	// затем с них дугами осыпаются пластины. Край начального толчка виден сразу.
	const flight = ward ? age / .5 : (age - .25) / 1.05;
	if (flight < 1 && sprites.get(key)) {
		for (let i = 0; i < 8; i++) {
			const outer = i % 2 === 0;
			if ((!outer && flight < 0) || flight > .7 + .04 * (i % 7)) continue;
			const t = Math.max(0, flight);
			const angle = i * Math.PI / 4 + (ward ? .19 : -.31);
			const reach = outer ? .96 - t * .06 : .15 + .72 * t;
			const height = ward ? 0 : 55 * Math.sin(Math.PI * t);
			stamp(ctx, sprites, key, i, x + Math.cos(angle) * radius * reach,
				y + Math.sin(angle) * radius * reach - height);
		}
	} else if (age < .5 && !sprites.get(key)) {
		fieldFallback(ctx, sprites, 'item_horn', Math.floor(age * 8), x, y, radius, tints[id]);
	}
	if (ward && age < .2) {
		// Осколок касается тела в точке серверного попадания, даже если цель уже исчезла.
		for (const hit of field.contacts ?? []) stamp(ctx, sprites, key, 3, hit[1], hit[2]);
	}
	const frame = ward ? Math.min(3, Math.floor(age * 9)) : age < .16 ? 0 : age < .34 ? 1 : age < .95 ? 2 : 3;
	if (!stamp(ctx, sprites, 'bi_fx_' + id, frame, x, y - (ward ? 18 : 28))) {
		stamp(ctx, sprites, ward ? 'bi_ward' : 'bi_aegis', frame, x, y - 18, 40);
	}
}

function drawAction(ctx, sprites, game, field, tm) {
	const { id, x, y, start, end } = field, age = tm - start, left = end - tm;
	switch (id) {
		case 'pin-doll':
		case 'catcher-glove': {
			const dx=field.toX-x, dy=field.toY-y, len=Math.hypot(dx,dy);
			const t=Math.min(1,age/Math.max(.001,field.arrival-start));
			if (t===1 && !field.impact) break;
			if (id==='pin-doll') {
				const sag = Math.min(12,len*.06)*(1-t), kick = 4*(1-t);
				const py = y+dy*t+cordDrop(t,sag,kick,t);
				ctx.translate(x+dx*t,py);
				if (field.impact != null && tm >= field.impact) {
					stamp(ctx,sprites,'bi_thread_knot',3,0,-10,48,48);
				} else {
					ctx.rotate(Math.atan2(dy,dx));
					stamp(ctx,sprites,'bi_thread_knot',2,0,0,25,19);
				}
			} else {
				const bend=(field.fan || 0)*8;
				ctx.translate(x,y); ctx.rotate(Math.atan2(dy,dx));
				ctx.translate(t*len,Math.sin(t*Math.PI)*bend);
				ctx.rotate(Math.atan2(Math.PI*bend*Math.cos(Math.PI*t),len));
				stamp(ctx,sprites,'bi_shot_back',Math.min(3,Math.floor(age*12)), -15,0,32,23);
			}
			break;
		}
		case 'lamp': {
			ctx.translate(x,y);
			ctx.rotate(field.angle);
			stamp(ctx,sprites,'bi_lamp_arc',Math.min(2,Math.floor(age*14)),field.reach/2,0,field.reach,Math.max(12,field.reach*.45));
			break;
		}
		case 'strange-hide': {
			const to = game.playerPos?.(field.pid,{}) || {x:field.toX,y:field.toY};
			const t = age/(end-start);
			stamp(ctx,sprites,'bi_pelt',pelts.indexOf(field.kind),x+(to.x-x)*t,y+(to.y-y)*t-4,60,36);
			break;
		}
		case 'coffin-nail': {
			const frame = age < .07 ? 0 : age < .15 ? 1 : left < .45 ? 3 : 2;
			ctx.translate(x+field.r*.3,y+field.r*.65);
			if (left < .55) ctx.rotate(.045*Math.sin(left*36));
			stamp(ctx,sprites,'bi_nail',frame,0,-31,122,100);
			break;
		}
		case 'soul': {
			const t = Math.min(1,age/.35);
			const px=x+(field.toX-x)*t, py=y+(field.toY-y)*t-12*Math.sin(Math.PI*t);
			stamp(ctx,sprites,'bi_souls',Math.floor(age*12)%6,px,py,14) || haze(ctx,px,py,8,'195,169,221');
			break;
		}
		case 'lantern': {
			const front = Math.min(420, age * 420), width = 90 + front * 90 / 420;
			const count = Math.min(9, 5 + Math.floor(((field.souls ?? 10) - 10) / 5));
			ctx.translate(x, y);
			ctx.rotate(Math.atan2(field.dy, field.dx));
			if (field.dx < 0) ctx.scale(1, -1);
			for (let i = 0; i < count; i++) {
				const lane = (i + .5) / count - .5;
				const stride = (i * 5 % 9) / 8;
				const along = front - stride * (53 + 8 * Math.sin(age * 5 + i));
				const side = width * lane + 3 * Math.sin(age * 6 + 2 * i);
				const frame = (Math.floor(age * 8) + i) % 3 + (i % 2) * 3;
				if (!stamp(ctx, sprites, 'bi_souls', frame, along, side, 42, 32))
					haze(ctx, along, side, 15, '207,181,233');
			}
			break;
		}
		case 'rope': {
			const t=Math.max(0,age/(end-start));
			drawRope(ctx,sprites,x+(field.toX-x)*t,y+(field.toY-y)*t,field.toX,field.toY);
			break;
		}
		case 'horns': {
			const hero = game.playerPos?.(field.pid,{});
			const px=hero?.x ?? x, py=hero?.y ?? y;
			stamp(ctx,sprites,'bi_horns_dust',Math.floor(age*14)%4,px+field.dx*18,py+field.dy*18,50,28) || haze(ctx,px,py,22,'209,179,135');
			stamp(ctx,sprites,'bi_horns',1,px,py-21,35,23);
			break;
		}
		case 'pipes':
		case 'face': {
			const melee=['orbit','whip','aura'].includes(field.weapon);
			const radial = id === 'pipes' || field.weapon === 'aura';
			const frame=radial ? 2 : field.weapon==='orbit' ? 1 : 0;
			const size=radial ? 2*field.range*(id==='face'?1:field.weapon==='aura'?1.5:1.3) : field.range;
			if (melee) {
				ctx.translate(x,y); ctx.rotate(radial ? 0 : field.a);
				const px=radial ? 0 : size*.5;
				stamp(ctx,sprites,'bi_echoes',frame,px,0,size,radial?size:size*.55) || haze(ctx,px,0,size/2,'204,185,220');
			} else stamp(ctx,sprites,id==='pipes'?'bi_pipes':'bi_mask',id==='pipes'?6:1,x,y-20,26) || haze(ctx,x,y-20,14,'234,209,162');
			break;
		}
		case 'fall': {
			drawFall(ctx, sprites, x, y, age);
			break;
		}
		case 'ward':
		case 'aegis':
			shatter(ctx, sprites, field, age);
			break;
		case 'salt': {
			const frame = left < .24 ? 2 : left < .6 ? 1 : 0;
			if (!stamp(ctx, sprites, 'bi_fx_salt', frame, x, y)) fieldFallback(ctx, sprites, 'salt_ring', 5, x, y, 130, tints.salt);
			break;
		}
		case 'camp': {
			const flicker = Math.floor(age * 7);
			if (!stamp(ctx, sprites, 'bi_fx_light', left < .45 ? 2 : flicker % 2, x, y)) {
				fieldFallback(ctx, sprites, 'item_horn', 1, x, y, 150, tints.camp);
			}
			if (!stamp(ctx, sprites, 'bi_fx_camp', left < .4 ? 3 : flicker % 3, x, y - 13)) {
				stamp(ctx, sprites, 'campfire', flicker % 4, x, y - 12, 44);
			}
			break;
		}
		case 'smoke': {
			const frame = left < .35 ? 3 : [0, 1, 2, 1][Math.floor(age * 5) % 4];
			if (!stamp(ctx, sprites, 'bi_fx_smoke', frame, x, y)) fieldFallback(ctx, sprites, 'item_smoke', frame, x, y, 110, tints.smoke);
			break;
		}
		case 'anchor': {
			const frame = age < .14 ? 0 : age < .25 ? 1 : left < .25 ? 3 : 2;
			const lift = Math.max(0, 1 - age / .14) * 25;
			if (!stamp(ctx, sprites, 'bi_fx_anchor', frame, x, y - 9 - lift)) stamp(ctx, sprites, 'bi_anchor', frame, x, y, 48) || haze(ctx, x, y, 34, tints.anchor);
			break;
		}
		case 'sand': {
			const frame = age < .18 ? 0 : left < .36 ? 3 : 1 + Math.floor(age * 6) % 2;
			if (!stamp(ctx, sprites, 'bi_fx_sand', frame, x, y - 36)) stamp(ctx, sprites, 'bi_sand', frame, x, y - 36) || haze(ctx, x, y - 36, 26, tints.sand);
			for (const shot of game.hostile.values()) {
				if (shot.show && shot.sand?.at === start && shot.sand.until > tm) stamp(ctx, sprites, 'bi_sand_grain', 0, shot.x + 6, shot.y - 5, 6);
			}
			break;
		}
		case 'debt': {
			const frame = Math.min(3, Math.floor(age * 12));
			if (!stamp(ctx, sprites, 'bi_fx_debt', frame, x, y)) stamp(ctx, sprites, 'bi_blood_step', frame, x, y) || haze(ctx, x, y, 26, tints.debt);
			break;
		}
	}
}

function drawRope(ctx,sprites,x,y,tx,ty) {
	const length=Math.hypot(tx-x,ty-y);
	if (length < 1) return;
	ctx.save(); ctx.translate(x,y-8); ctx.rotate(Math.atan2(ty-y,tx-x));
	// Один рисунок целого каната: петля на конце остаётся у цели.
	if (!stamp(ctx,sprites,'bi_rope',0,length/2,0,length,8)) {
		ctx.strokeStyle='#d5bc91'; ctx.lineWidth=3;
		ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(length,0); ctx.stroke();
	}
	ctx.restore();
}

function cordDrop(u,sag,kick,progress) {
	return 4*u*(1-u)*(sag+kick*Math.sin((u-progress)*Math.PI*3));
}

// Соседние участки одной косицы чуть перекрываются на сгибе.
function thread(ctx,sprites,x,y,tx,ty,sag,kick=0,progress=0) {
	const sheet = sprites.get('bi_thread') || bossPreview('bi_thread');
	const dx=tx-x, dy=ty-y, distance=Math.hypot(dx,dy);
	const steps=Math.ceil(distance/16);
	let offset=0;
	let px=x, py=y;
	for (let i=1; i<=steps; i++) {
		const u=i/steps, nx=x+dx*u, ny=y+dy*u+cordDrop(u,sag,kick,progress);
		const length=Math.hypot(nx-px,ny-py);
		ctx.save();
		ctx.translate(px,py); ctx.rotate(Math.atan2(ny-py,nx-px));
		// Берём последовательные срезы косы в масштабе поля, в том числе на провисе.
		const span = length + (i < steps ? .65 : 0);
		for (let drawn=0; drawn<span;) {
			const start=(offset+drawn)%64, width=Math.min(64-start,span-drawn);
			ctx.drawImage(sheet.img,start*sheet.cw/64,0,width*sheet.cw/64,sheet.ch,drawn,-4.5,width,9);
			drawn+=width;
		}
		offset+=length;
		ctx.restore();
		px=nx; py=ny;
	}
}

// Правый снимок может содержать смену предмета внутри интервала отрисовки.
export function kitAt(view,pid) {
	const {a,b,tm}=view, right=b?.bossItems?.[pid], left=a?.bossItems?.[pid];
	if (!b || tm>=b.tm) return right;
	if (!right) return left;
	const kit=right.picked > (a?.tm ?? -Infinity) && right.picked <= tm ? right : left;
	if (!kit || kit===right) return kit;
	// Журнал правого снимка содержит время каждой пойманной пули.
	let result=right.glove && right.glove.at <= tm ? {...kit,glove:right.glove} : kit;
	for (const [key,at] of [['flames',right.flameAt],['hide',right.hide?.start],['pack',right.packAt],
		['partner',right.partnerAt],['chainLit',right.chainLit],['tugAt',right.tugAt],['releaseAt',right.releaseAt]]) {
		if (at > a.tm && at <= tm) {
			if (result===kit) result={...kit};
			result[key]=right[key];
		}
	}
	return result;
}

const shownDollCords = new WeakMap();

function selectDollCords(game, cords) {
	const selected = [];
	function separation(cord) {
		let gap = Math.PI;
		for (const other of selected) {
			const angle = Math.abs(cord.angle - other.angle);
			gap = Math.min(gap, angle, 2*Math.PI-angle);
		}
		return gap;
	}
	// Оставляем прежние направления. Зазор для новой нити шире, чтобы две
	// близкие цели не сменяли друг друга при дрожании угла между снимками.
	for (const previous of shownDollCords.get(game) ?? []) {
		const cord = cords.find(c => c.id === previous.id && c.target === previous.target);
		if (cord && separation(cord) >= Math.PI/6) selected.push(cord);
	}
	while (selected.length < 4) {
		let best, widest = Math.PI/4;
		for (const cord of cords) {
			const gap = separation(cord);
			if (gap > widest || (gap === widest && (!best || cord.id < best.id))) {
				best = cord;
				widest = gap;
			}
		}
		if (!best) break;
		selected.push(best);
	}
	shownDollCords.set(game, selected);
	return selected;
}

function drawDollLinks(ctx, sprites, game, fields, front) {
	const kit = kitAt(game.view, game.me);
	const flights = fields.filter(f => f.id === 'pin-doll' && f.pid === game.me);
	if (!kit?.threads?.length && !flights.length) {
		shownDollCords.delete(game);
		return;
	}
	const cords = [];
	for (const [id,x,y,r,target,tx,ty] of kit?.threads ?? []) {
		if (flights.some(f => f.source === id)) continue;
		const from = game.enemyPos ? game.enemyPos(id,{}) : {x,y};
		const to = game.enemyPos ? game.enemyPos(target,{}) : {x:tx,y:ty};
		if (!from || !to) continue;
		const dx = from.x-to.x, dy = from.y-to.y, length = Math.hypot(dx,dy);
		if (length <= r) {
			if (front) stamp(ctx,sprites,'bi_thread_knot',0,from.x,from.y,12,12);
			continue;
		}
		const sx = from.x-dx*r/length, sy = from.y-dy*r/length;
		if (front) stamp(ctx,sprites,'bi_thread_knot',0,sx,sy,12,12);
		else cords.push({id,target,x:sx,y:sy,tx:to.x,ty:to.y,
			angle:Math.atan2(dy,dx),sag:Math.min(12,length*.06)});
	}
	if (front) return;
	for (const f of flights) {
		const tm = game.view.tm;
		if (tm >= f.arrival || tm >= f.end) continue;
		const dx = f.x-f.toX, dy = f.y-f.toY;
		const t = Math.min(1,(tm-f.start)/Math.max(.001,f.arrival-f.start));
		cords.push({id:f.source,target:f.target,x:f.x,y:f.y,tx:f.toX,ty:f.toY,
			angle:Math.atan2(dy,dx),sag:Math.min(12,Math.hypot(dx,dy)*.06)*(1-t),kick:4*(1-t),t});
	}
	for (const c of selectDollCords(game,cords)) {
		thread(ctx,sprites,c.x,c.y,c.tx,c.ty,c.sag,c.kick,c.t);
	}
}

function drawLinks(ctx,sprites,game) {
	const {a,b,tm}=game.view;
	const kits = b?.bossItems || a?.bossItems;
	if (!kits) return;
	let otherChains=0;
	for (const key of Object.keys(kits)) {
		const pid=Number(key), kit=kitAt(game.view,pid);
		if (!kit) continue;
		if (kit.partner && (pid===game.me || kit.partner===game.me || ++otherChains<=3)) {
			const from=game.playerPos(pid,{}), to=game.playerPos(kit.partner,{});
			if (from && to && Math.hypot(to.x-from.x,to.y-from.y)<=350) {
				const own=pid===game.me || kit.partner===game.me;
				const tight=Math.hypot(to.x-from.x,to.y-from.y)>=250;
				const frame=own && tm>=kit.chainLit && tm-kit.chainLit<.12 ? 2 : Number(tight);
				const [start,end]=wristSpan(from,to);
				const s=sprites.get('bi_link') || bossPreview('bi_link');
				ctx.save(); ctx.globalAlpha *= own ? 1 : .5;
				for (const tile of chainLayout(start,end,Number(tight),chainRepeat)) {
					ctx.save(); ctx.translate(tile.x,tile.y); ctx.rotate(tile.angle);
					ctx.drawImage(s.img,frame*s.cw+1,0,tile.width+2,s.ch,-.5,-11,tile.width*.5+1,22);
					ctx.restore();
				}
				for (const p of [start,end]) stamp(ctx,sprites,'bi_cuff',0,...p,9,9);
				ctx.restore();
			}
		}
	}
}

function drawRopeGear(ctx,sprites,game) {
	const {a,b,tm}=game.view;
	const kits=(tm < b?.tm ? a : b)?.bossItems;
	if (!kits) return;
	for (const [key,kit] of Object.entries(kits)) {
		const pid=Number(key), pos={};
		if (!(kit.aim || kit.shieldUntil > tm)) continue;
		if (!game.playerPos(pid,pos)) continue;
		ctx.save(); ctx.globalAlpha *= pid===game.me ? 1 : .5;
		const {x,y}=pos;
		if (kit.shieldUntil > tm) stamp(ctx,sprites,'bi_rope_hook',1,x+17,y-17,19) || haze(ctx,x+17,y-17,10,'223,201,158');
		if (kit.aim && pid===game.me && (kit.ready.rope ?? 0)<=tm) {
			const target=game.playerPos(kit.aim,{});
			if (target) {
				ctx.save(); ctx.globalAlpha *= .45;
				const dest=kits[kit.aim]?.spirit ?? target;
				drawRope(ctx,sprites,x,y,dest.x,dest.y); ctx.restore();
			}
		}
		ctx.restore();
	}
}

export function drawBossCompanions(ctx,{sprites},game) {
	const {a,b,tm,t} = game.view;
	const kits = (tm < b?.tm ? a : b)?.bossItems;
	for (const [key,kit] of Object.entries(kits ?? {})) {
		const pid = Number(key), right = b?.bossItems?.[pid];
		if (!(kit.spirit || kit.shade || right?.spirit?.start <= tm)) continue;
		const pos = game.playerPos(pid,{});
		if (!pos) continue;
		const {x,y} = pos;
		ctx.save();
		ctx.globalAlpha *= pid === game.me ? 1 : .5;
		for (const kind of ['spirit','shade']) {
			const q=kit[kind] ?? (kind==='spirit' && right?.spirit?.start <= tm ? right.spirit : null);
			if (!q) continue;
			const next=b?.bossItems?.[pid]?.[kind], u=next && kit!==b.bossItems[pid] && (kind==='shade' || next.start===q.start) ? t : 0;
			if (kind === 'spirit' && tm >= q.start + 12) continue;
			const px=q.x+((next?.x ?? q.x)-q.x)*u, py=q.y+((next?.y ?? q.y)-q.y)*u;
			const spirit=kind==='spirit';
			if (spirit) {
				stamp(ctx,sprites,'bi_vigil',Math.min(5,Math.floor(Math.max(0,tm-q.start)/2)),x+18,y-3,24,34) || haze(ctx,x+18,y-3,13,'251,220,163');
			}
			const meta = game.meta(pid), body = sprites.tinted?.(meta.hero, meta.color) ?? sprites.get(meta.hero);
			const left = spirit ? right?.spirit?.x < a?.bossItems?.[pid]?.spirit?.x : q.fx < 0;
			ctx.save();
			ctx.translate(px, py);
			if (left) ctx.scale(-1, 1);
			if (spirit) stamp(ctx, sprites, 'bi_spirit_tail', Math.floor((tm-q.start)*8)%4, -13, 3, 38, 24);
			ctx.filter = spirit ? 'grayscale(.92) brightness(1.65)' : 'grayscale(.65) sepia(.3) brightness(.84)';
			ctx.globalAlpha *= spirit ? .84 : .9;
			if (body) {
				const frame = Math.floor(tm * 8) % (body.walk || 1);
				ctx.drawImage(body.img, frame * body.cw, 0, body.cw, body.ch,
					-body.ax / 2, 13 - body.ay / 2, body.cw / 2, body.ch / 2);
			} else haze(ctx, 0, -10, 15, '217,199,233');
			ctx.restore();
			if (!spirit) stamp(ctx,sprites,'bi_mask',0,px+(left?-4:4),py-14,13);
		}
		ctx.restore();
	}
}

// Полёт начинается по серверным часам перехвата. Два соседних снимка
// могут содержать один перехват, поэтому берём журнал целиком из последнего.
export function drawBossSwarm(ctx, {sprites}, game) {
	const {a, b, tm} = game.view;
	const kits = (tm < b?.tm ? a : b)?.bossItems;
	if (!kits) return;
	for (const [key, kit] of Object.entries(kits)) {
		if (kit.bats == null) continue;
		const pid = Number(key), pos = game.playerPos(pid, {});
		if (!pos) continue;
		const changes = b?.bossItems?.[pid]?.batChanges ?? kit.batChanges ?? [];
		const bats = tm < b.tm ? changes.findLast(([at]) => at > a.tm && at <= tm)?.[1] ?? kit.bats : kit.bats;
		ctx.save();
		ctx.globalAlpha *= pid === game.me ? 1 : .5;
		for (let i = 0; i < 5; i++) {
			const spent = i < 5 - bats;
			const flight = spent && changes.findLast(([at, left, x]) =>
				left === 4 - i && x != null && tm >= at && tm - at < .22);
			if (spent && !flight) continue;
			const angle = (flight ? flight[0] : tm) * 3 + i * Math.PI * 2 / 5;
			let x = pos.x + Math.cos(angle) * 44, y = pos.y - 13 + Math.sin(angle) * 36;
			if (flight) {
				const t = Math.min(1, (tm - flight[0]) / .18);
				x += (flight[2] - x) * t;
				y += (flight[3] - y) * t - 10 * Math.sin(Math.PI * t);
			}
			if (!stamp(ctx, sprites, 'bi_swarm', (Math.floor(tm * 12) + i) % 4, x, y, 36, 35))
				haze(ctx, x, y, 12, '240,226,187');
		}
		ctx.restore();
	}
}

const frontFields = new Set(['lantern','face','pin-doll','catcher-glove','coffin-nail','strange-hide','duo-chain']);
function aboveCrowd(id) { return frontFields.has(id); }

export function drawBossFields(ctx, renderer, game, front) {
	const { a, b, tm } = game.view;
	if (!front) drawRopeGear(ctx,renderer.sprites,game);
	// Точка касается ровно того места, где сервер уже снял здоровье. Уход тела из кадра её не переносит.
	for (const snap of (a === b ? [b] : [a,b])) for (const hit of snap?.bossTouches ?? []) {
		if (front !== undefined && aboveCrowd(hit[7]) !== front) continue;
		const age=tm-hit[6];
		if (age < 0 || age >= .14) continue;
		ctx.save();
		ctx.globalAlpha *= hit[5] === game.me ? 1 : .5;
		const sheet=hit[7] === 'duo-chain' ? 'bi_link' : hit[7] === 'horns' ? 'bi_horns_dust' : 'bi_spirit_tail';
		if (hit[7] === 'duo-chain' && hit[5] !== game.me) { ctx.restore(); continue; }
		stamp(ctx,renderer.sprites,sheet,hit[7] === 'duo-chain' ? 2 : 0,hit[1],hit[2],19,14) || haze(ctx,hit[1],hit[2],9,'210,184,202');
		ctx.restore();
	}
	// Снимок справа уже знает о начале внутри интервала, левый помнит конец.
	const fields = new Map();
	for (const list of [a?.bossFields, b?.bossFields]) for (const ev of list || []) {
		const layer = ev.id === 'coffin-nail' ? 'nail' : aboveCrowd(ev.id);
		const dollGround = front === false && ev.id === 'pin-doll' && ev.pid === game.me;
		if ((front === undefined || layer === front || dollGround) && ev.start <= tm) fields.set(ev.key, ev);
	}
	const count = {};
	const events = [...fields.values()];
	if (!front) drawDollLinks(ctx,renderer.sprites,game,events,false);
	const ordered = events.filter(f=>tm < f.end && !(front === false && f.id === 'pin-doll'))
		.sort((x,y) => Number(y.pid === game.me) - Number(x.pid === game.me));
	if (front === true || front === undefined) {
		drawLinks(ctx,renderer.sprites,game);
		drawDollLinks(ctx,renderer.sprites,game,events,true);
	}
	for (const v of ordered) {
		const { id, x, y } = v;
		const reach = id === 'fall' ? 400 : 650;
		if (x + reach < renderer.vx0 || x - reach > renderer.vx1 || y + reach < renderer.vy0 || y - reach > renderer.vy1) continue;
		ctx.save();
		ctx.globalAlpha *= !v.pid || v.pid === game.me ? 1 : .5;
		count[id] = (count[id] ?? 0) + 1;
		if (count[id] > 3 && BOSS_ITEMS[id] && id !== 'pin-doll' && id !== 'catcher-glove' && id !== 'coffin-nail') stamp(ctx, renderer.sprites, 'bi_icons', bossItemFrame[BOSS_ITEMS[id].cell], x, y, 18);
		else drawAction(ctx, renderer.sprites, game, v, tm);
		ctx.restore();
	}
}
