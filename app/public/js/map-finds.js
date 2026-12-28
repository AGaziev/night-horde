import { MAP_FINDS, FIND_RANGE } from '/shared/map-finds.js';

let sheet, sourceScale = 1;
const smallSheet = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAADYCAMAAABLLJQqAAAASFBMVEUAAAAVEyAwJitHKilkRjaFWUabc1S1kWzVroD28ufFvKmJkptUV2Y0Mz0kTjQvhUh2vnRXHCOULSfTO03JlkP11orRnnxwY1RMksLlAAAAAXRSTlMAQObYZgAABOJJREFUeNrtW4ty2zgMJB6kTHlkWZ5p8P9/ektb1suO0la4SztHzMTJmhFEkBSWBKAQ/h3Rg3gr1B7EW31JDuKNQhFf3Cu74tBfL5f7KNBlja/9fvt8/Vrh9ULU49rrtaefxviLxhteL5tJkdJ46a/9+A8jxo37nfb7N/TEK0llCKCgD5cVpnE9vG0H7Mcbps0QUnwMEI0L6om/aO8va7zooPjiEDW64kAqrhizxL44bBf6UeyvMIovLoPaO+K2NSbzw8Fa5av54WDGbNy74RB4482O4r9F6CB+IXo5hl+Jno7hjb62lYN4ywEjzYyGPLHcht32xfWbhRRpGCjQbaAZ3ygq7bSX+4035C2pqDD+Q1WHBRZ8wzvtw02fN9Sth40gtEGHgZZ4INpt52EYeMYvtEV6u9EK67Q03rdP8JX27l8Mk0UPLKLPHrxt3+LX3d5wH+kZYxaGvXaMMr/dLYJXeey9/CIe3rYX63izfzyG3Tew7qwXNk/SYeyukEhIyRHDGTGzGwavggdbc8MBpCr4ccPos23G9CCu4rp7yJ7acmpzbtzUxaQSU3v68FGX2pYTSKlN5mNtztAYRcxHX2ihr2UuXsNpclszIxa3+YU+hQMSp1VDyYp7xFZBoutCVLhd9hjEPP7gk536JtXrVKnyTZJjTObna9gIjga04sXHjRA8TaTo4244YRufi0o6u5BKcdiZcNbI1Hp0kYUkkQi23ok9FGZoyWUXir66UIAJF4MpgU5dJqUwaGaMo5iLxXdqkhIosc5n1YA9y/oj7bzIKhuGz5zsHc8FZ2NHfeW0xvWoUaXK94SxhZMjzT+OUeT2QAuYmROx32EK8VHWFJObC9MorKZ+TiybGpmjUyy7m6jqdwKSJPxBTiyQqewOsWheQqm/G3DgjO0Xk0anHoqqlUn+iE6zjNgAODSdTNST+9BPYVf3wJWaq1T5hvMyu4aIM/1ECvqXHJizvd3kvJ16eQ+YsluMOJzUfpxOdjIv061rGjs1P1TZa45xNlM9d167L+0eYWe34x70naESpOdlcteZdlrI3m8Dexe3Z6UEqoo+twcmLz6rVKnyt4o668vIArdNu/nM7VG9j8yyNTZ9/ikWV6lSpUqVKn+68FktJXPTd044VIiSW16vY4QPxSsZgLSyiGfw0Droe/SOPfYROIjq8/0ll1G0Z81panwMl9JBDGT0CureE60k9xqHGPxiQfTmlayjT0vjHWHi6oKqVPmvxZJ1S59WKmNXtGO6LoH5IhzalLIvWpacEi9IFaliXZZcpZJn29OY8KpAQ+cJR45IOi8q6yNc5VxZj2Ae8ts7VWImOOXK7F5xqTSL16hTyWYv4ucRNBl0p4tw/hZDmvxrKn1IPNmIrC5SndTNGX3Fi0KfxxsxIGqg0qeCDhVWSL7i99RhBX9NJpOgzxI+L9IpFiOgy93Eg+VthNlEi7BY5mxxKtFQ2ak6M2m4E54GudyAKE6MgK4VA+d2pGdxt88Xjt5nTCaTMMfINs8mmtwHzGQxZxiRJJ/XOZdhn1P0+AvTMl2PMVbMw6JoASZrCMaf75awYOw8t1upLJuvx1uhzep6PDW6W2iHx2ypD0uMVjUFKNUOy/w4liUenJ0nhbrzOiyeoJ9WhRXrOjNUMXxRxLBt3S6JlzVH1Z9W+V/JP1GWL8nS+VyTAAAAAElFTkSuQmCC';
function art() {
	if (!sheet && typeof Image === 'function') {
		sheet = new Image();
		sheet.onerror = () => {
			sheet.onerror = null;
			sourceScale = .25;
			sheet.src = smallSheet;
		};
		sheet.src = '/sprites/map_finds.png';
	}
	return sheet?.complete && sheet.naturalWidth ? sheet : null;
}

function stamp(ctx, row, x, y, frame = 0, scale = .5) {
	const img = art();
	if (!img) return;
	const stake = row < 2, h = stake ? 96 : 64;
	ctx.drawImage(img, frame*64*sourceScale, row*96*sourceScale, 64*sourceScale, h*sourceScale, x-(stake ? 18 : 32)*scale, y-(stake ? 92 : 60)*scale, 64*scale, h*scale);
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
	ctx.fillStyle = '#2fd66b';
	ctx.strokeStyle = '#151320';
	ctx.lineWidth = 1;
	for (const [,x,y,,spent] of field.values()) {
		const dx = x-mx, dy = y-my;
		if (spent || dx*dx+dy*dy > FIND_RANGE**2) continue;
		ctx.beginPath();
		ctx.arc(center+dx*scale, center+dy*scale, 2, 0, Math.PI*2);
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

export function findGround(ctx, renderer, game) {
	const { a, b, tm, t } = game.view;
	const live = liveAt(game);
	const img = art();
	if (img) for (const [ax,ay,x,y,born,end] of b.findLive?.lines ?? live?.lines ?? []) {
		if (tm < born || tm >= end || !renderer.visible((ax+x)/2,(ay+y)/2)) continue;
		// Сервер продлевал штрих до последней точки ещё несколько тактов.
		const last = end-10;
		const from = tm < last && a?.findLive?.lines.find(l => l[0]===ax && l[1]===ay && l[4]===born);
		const start = from && a.tm < last ? a.tm : born;
		const u = last <= start ? 1 : Math.max(0, Math.min(1, (tm-start)/(last-start)));
		const ex = (from?.[2] ?? ax)*(1-u)+x*u, ey = (from?.[3] ?? ay)*(1-u)+y*u;
		const length = Math.hypot(ex-ax,ey-ay);
		if (!length) continue;
		const variant = Math.abs(ax+ay)%3;
		ctx.save();
		ctx.translate(ax,ay);
		ctx.rotate(Math.atan2(ey-ay,ex-ax));
		ctx.drawImage(img, variant*32*sourceScale, 6*96*sourceScale,32*sourceScale,32*sourceScale, -1,-8, length+2,16);
		ctx.restore();
	}
	for (const [,x,y,kind,spent] of game.findField.values()) {
		if (!renderer.visible(x,y)) continue;
		if (spent) stamp(ctx,0,x,y,4);
		else stamp(ctx,MAP_FINDS[kind].row,x+13,y+4);
	}
	for (const w of b.findLive?.wheels ?? []) {
		const [id,bx,by,,,remaining,broken] = w;
		const old = a?.findLive?.wheels.find(p => p[0] === id);
		if (!old && tm < (b.findWheelBirth?.get(id) ?? b.tm)) continue;
		const x = old ? old[1]+(bx-old[1])*t : bx, y = old ? old[2]+(by-old[2])*t : by;
		if (!renderer.visible(x,y)) continue;
		const debris = broken && tm >= broken-.8;
		stamp(ctx,debris ? 7 : remaining ? 8 : 3,x,y,debris || !remaining ? 0 : Math.floor(tm*12)%4);
	}
}

export function findFlags(ctx, renderer, game) {
	const { tm } = game.view, live = liveAt(game);
	const hands = live?.hands ?? [], busy = hands.some(([pid]) => pid === (game.spectate ?? game.me));
	for (const [,x,y,kind,spent] of game.findField.values()) {
		if (spent || !renderer.visible(x,y)) continue;
		stamp(ctx,0,x,y,Math.floor(tm*6)%4);
		if (Math.hypot(renderer.camX-x,renderer.camY-y) > 200) continue;
		const reason = busy ? 'Руки заняты' : kind === 'pot' && !live?.hungry ? 'Все здоровы' : '';
		caption(ctx,MAP_FINDS[kind].name,x,y-48,'#f6f2e7');
		if (reason) caption(ctx,reason,x,y-63,'#e1c89b',12);
	}
}

export function findHeroes(ctx, renderer, game) {
	const { tm } = game.view, live = liveAt(game);
	const p = {};
	for (const [pid,kind,end] of live?.hands ?? []) {
		if (!game.playerPos(pid,p) || !renderer.visible(p.x,p.y)) continue;
		const x = p.x+23,y = p.y-29;
		stamp(ctx,MAP_FINDS[kind].row,x,y+9,0,.32);
		const fraction = Math.min(1,Math.max(0,(end-tm)/MAP_FINDS[kind].duration));
		ctx.beginPath();
		ctx.arc(x,y,12,-Math.PI/2, -Math.PI/2 + Math.PI*2*fraction);
		ctx.strokeStyle = '#a1d994'; ctx.lineWidth = 2; ctx.stroke();
	}
	for (const note of game.findNotices) {
		if (game.playerPos(note.pid,p) && renderer.visible(p.x,p.y)) {
			const f = MAP_FINDS[note.kind];
			caption(ctx,f.name + ' · ' + f.hint,p.x,p.y-53,'#eef5d6');
		}
		for (const [pid,n,down] of note.aid ?? []) {
			if (!game.playerPos(pid,p) || !renderer.visible(p.x,p.y)) continue;
			const rise = (tm-note.at)*9;
			const puff = renderer.sprites?.get('evo_spearmaiden_puff');
			if (puff) ctx.drawImage(puff.img,0,0,puff.cw,puff.ch,p.x-13,p.y-34-rise,26,19);
			caption(ctx, down ? 'Подъём '+n+'%' : '+'+n,p.x,p.y-30-rise,'#91e69b',18);
		}
	}
}
