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
			line.textContent = item.text;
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
	bi_icons: [32, 32, 8],
	bi_sand: [48, 48, 4], bi_anchor: [64, 64, 4], bi_blood_step: [48, 24, 4],
	bi_aegis: [48, 48, 4], bi_sand_grain: [8, 8, 1], bi_ward: [48, 48, 5],
	bi_fx_ward: [60, 60, 4], bi_fx_aegis: [72, 76, 4], bi_fx_sand: [40, 42, 4],
	bi_fx_salt: [260, 260, 3], bi_fx_anchor: [70, 66, 4], bi_fx_smoke: [218, 218, 4],
	bi_fx_debt: [50, 46, 4], bi_fx_camp: [60, 58, 4], bi_fx_light: [300, 300, 3],
	bi_fx_rune: [24, 26, 8], bi_fx_brass: [24, 26, 8],
}).map(([id, [w, h, frames]]) => [id, { file: id + '.png', cell: [w, h], frames, anchor: [w/2, h/2] }]));

function stamp(ctx, sprites, key, frame, x, y, w, h) {
	const s = sprites.get(key);
	if (!s) return false;
	h ??= w ?? s.ch;
	w ??= s.cw;
	ctx.drawImage(s.img, frame * s.cw, 0, s.cw, s.ch, Math.round(x - w/2), Math.round(y - h/2), w, h);
	return true;
}

export function drawBossGear(ctx, sprites, kit, x, y, nameRight, nameY, own, tm) {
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
		if (id === 'ward' && own && !picked) stamp(ctx, sprites, 'bi_ward', kit.runes, x - 16, y - 9, 22);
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

export function drawBossFields(ctx, renderer, game) {
	const { a, b, tm } = game.view;
	// Снимок справа уже знает о начале внутри интервала, левый помнит конец.
	const fields = new Map();
	for (const list of [a?.bossFields, b?.bossFields]) for (const ev of list || []) {
		if (ev.start <= tm && tm < ev.end) fields.set(ev.key, ev);
	}
	const count = {};
	const ordered = [...fields.values()].sort((x,y) => Number(y.pid === game.me) - Number(x.pid === game.me));
	for (const v of ordered) {
		const { id, x, y } = v;
		if (x + 400 < renderer.vx0 || x - 400 > renderer.vx1 || y + 400 < renderer.vy0 || y - 400 > renderer.vy1) continue;
		ctx.save();
		ctx.globalAlpha *= !v.pid || v.pid === game.me ? 1 : .72;
		count[id] = (count[id] ?? 0) + 1;
		if (count[id] > 3 && BOSS_ITEMS[id]) stamp(ctx, renderer.sprites, 'bi_icons', bossItemFrame[BOSS_ITEMS[id].cell], x, y, 18);
		else drawAction(ctx, renderer.sprites, game, v, tm);
		ctx.restore();
	}
}
