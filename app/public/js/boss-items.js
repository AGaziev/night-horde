import { BOSS_ITEMS } from '/shared/boss-items.js';

export function bossIcon(id) {
	const pic = document.createElement('span');
	pic.className = 'boss-item-icon';
	pic.style.setProperty('--cell', BOSS_ITEMS[id].cell);
	pic.title = BOSS_ITEMS[id].name;
	return pic;
}

export function bossPicker(net, game) {
	const panel = document.getElementById('boss-picker'), options = panel.querySelector('div');
	const timer = panel.querySelector('time');
	let hand, end, clock;
	const pick = (i, id = hand?.id) => {
		if (!hand || hand.id !== id || !Number.isInteger(i) || !hand.options[i]) return false;
		if (net.connected) net.send({ t: 'boss-pick', id: hand.id, i });
		return true;
	};
	function show(next) {
		clearInterval(clock);
		hand = next;
		game.bossHand = next;
		panel.hidden = !next;
		if (!next) return;
		options.replaceChildren(...next.options.map((id, i) => {
			const item = BOSS_ITEMS[id], button = document.createElement('button');
			button.type = 'button';
			button.className = 'boss-card smithy-action';
			button.dataset.item = id;
			if (next.index === i) button.classList.add('automatic');
			const pic = bossIcon(id), name = document.createElement('strong');
			const line = document.createElement('span'), key = document.createElement('kbd');
			name.textContent = item.name;
			line.textContent = item.text;
			key.textContent = String(i + 1);
			button.append(pic, key, name, line);
			button.onfocus = () => {
				if (!net.connected || hand?.id !== next.id || hand.index === i) return;
				hand.index = i;
				for (const card of options.children) card.classList.toggle('automatic', card === button);
				net.send({ t:'boss-focus', id:hand.id, i });
			};
			button.onclick = () => pick(i, next.id);
			return button;
		}));
		end = performance.now() + next.left * 1000;
		const update = () => { timer.textContent = Math.max(0, Math.ceil((end - performance.now()) / 1000)) + ' с'; };
		update();
		clock = setInterval(update, 125);
	}
	return { show, pick };
}

export const bossSheets = Object.fromEntries(Object.entries({
	bi_icons: [32, 32, 22], bi_wave: [96, 96, 8], bi_aegis_pillar: [64, 160, 4], bi_actions: [64, 64, 4],
	bi_sand: [48, 48, 6], bi_anchor: [64, 64, 4], bi_blood_step: [48, 24, 4],
	bi_aegis: [48, 48, 4], bi_sand_grain: [8, 8, 1], bi_ward: [48, 48, 6], bi_ward_shard: [16, 16, 4],
}).map(([id, [w, h, frames]]) => [id, { file: id + '.png', cell: [w, h], frames, anchor: [w/2, h/2] }]));

function stamp(ctx, sprites, key, frame, x, y, w, h = w) {
	const s = sprites.get(key);
	if (!s) return false;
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
		else stamp(ctx, sprites, 'bi_icons', cell, px, py, size);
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
		const { id, x, y, start, end } = v, age = tm - start, sprites = renderer.sprites;
		if (x + 400 < renderer.vx0 || x - 400 > renderer.vx1 || y + 400 < renderer.vy0 || y - 400 > renderer.vy1) continue;
		ctx.save();
		ctx.globalAlpha *= !v.pid || v.pid === game.me ? 1 : .5;
		count[id] = (count[id] ?? 0) + 1;
		const wave = (base, diameter, frame) => {
			if (stamp(ctx, sprites, 'bi_wave', base + frame, x, y, diameter)) return;
			// Если новый лист недоступен, границу обозначает готовая лента Рога.
			const horn = sprites.get('item_horn');
			if (horn) stamp(ctx, sprites, 'item_horn', Math.min(frame, horn.frames-1), x, y, diameter * horn.cw / (2 * horn.body));
		};
		if (count[id] > 3 && BOSS_ITEMS[id]) stamp(ctx, sprites, 'bi_icons', BOSS_ITEMS[id].cell, x, y, 18);
		else if (id === 'ward' || id === 'fall' || id === 'aegis') {
			if (age < .5) {
				wave(id === 'ward' ? 0 : 4, id === 'fall' ? 800 : id === 'aegis' ? 640 : 440, Math.min(3, Math.floor(age * 8)));
				if (id === 'ward') for (let i=0; i<4; i++) {
					const angle = i * Math.PI / 2 + .3;
					stamp(ctx, sprites, 'bi_ward_shard', i, x + Math.cos(angle)*age*200, y + Math.sin(angle)*age*200, 12);
				}
			}
			if (id === 'aegis') stamp(ctx, sprites, 'bi_aegis_pillar', Math.min(3, Math.floor(age*2)), x, y-35, 44, 90);
		} else if (id === 'smoke') {
			const s = sprites.get('item_smoke');
			if (s) stamp(ctx, sprites, 'item_smoke', Math.floor(age*s.fps)%s.frames, x, y, 220*s.cw/(2*s.body));
		} else if (id === 'salt' || id === 'camp') {
			wave(id === 'salt' ? 4 : 0, id === 'salt' ? 260 : 300, end - tm < .4 ? 3 : 1);
			if (id === 'camp') {
				const s = sprites.get('campfire');
				if (s) stamp(ctx, sprites, 'campfire', Math.floor(age*s.fps)%s.frames, x, y, 34);
			} else stamp(ctx, sprites, 'salt_pile', 0, x, y, 16);
		} else {
			const frame = { anchor: 0, sand: 1, debt: 2 }[id];
			const drawn = id === 'anchor' ? stamp(ctx, sprites, 'bi_anchor', age < .3 ? Math.floor(age*10) : end-tm < .24 ? 3 : 2, x, y, 44)
				: id === 'debt' ? stamp(ctx, sprites, 'bi_blood_step', Math.min(3, Math.floor(age*12)), x, y, 40, 20)
				: id === 'sand' && stamp(ctx, sprites, 'bi_sand', Math.min(5, Math.floor(age*12)), x, y-32, 30);
			if (frame !== undefined && !drawn) stamp(ctx, sprites, 'bi_actions', frame, x, y, 32);
			if (id === 'sand') for (const shot of game.hostile.values()) {
				if (shot.show && shot.sand?.at === start && shot.sand.until > tm) stamp(ctx, sprites, 'bi_sand_grain', 0, shot.x+6, shot.y-5, 6);
			}
		}
		ctx.restore();
	}
}
