// Наблюдение за парным прогоном. Каждый удар попадает ровно в одну строку.
// Имя источника и потеря HP соответствуют журналу игры, включая смертельный удар.
export function observe(Room, hand, mobility, radius) {
	const { onPos, onDashStart, tick, hurtPlayer } = Room.prototype;
	const rows = (r, h) => {
		const s = hand(r), evo = h.arsenalState?.evo;
		const key = [r.fin?.lord ? 'lord' : 'waves', s.act?.kind ?? 'walk',
			h.dash ? 'dash' : s.stopInput ? 'stop' : 'move',
			r.time - (s.lastDash ?? -10) < 5 ? 'after' : 'outside',
			evo?.street?.until > r.time ? 'street' : '-', evo?.call ? 'call' : '-'].join('/');
		const ledger = s.ledger ??= {};
		return ledger[key] ??= { seconds: 0, by: {} };
	};
	Room.prototype.onPos = function (pid, m) {
		const h = this.heroes.get(pid);
		if (pid === 1 && h && m.epoch === (h.moveEpoch ?? 0)) {
			hand(this).stopInput = Math.hypot(m.x - h.x, m.y - h.y) < .01;
		}
		return onPos.call(this, pid, m);
	};
	Room.prototype.onDashStart = function (h) {
		if (h.pid === 1) {
			const s = hand(this), { x, y } = h.dash;
			const { before, after, crossing } = dashField(this, h, x, y, mobility, radius);
			(s.dashPaths ??= []).push({ at: this.time, street: !!h.arsenal?.heraldStreet, before, after, crossing });
			s.lastDash = this.time;
		}
		return onDashStart.call(this, h);
	};
	Room.prototype.tick = function (dt) {
		const h = this.heroes.get(1);
		if (this.state === 'play' && h?.st === 0 && !this.frozen && !this.paused) rows(this, h).seconds += dt;
		return tick.call(this, dt);
	};
	Room.prototype.hurtPlayer = function (h, damage, from = 'other', ...args) {
		const row = h.pid === 1 && rows(this, h), was = h.taken;
		const out = hurtPlayer.call(this, h, damage, from, ...args);
		if (row && h.taken > was) row.by[from] = (row.by[from] ?? 0) + (h.taken - was);
		return out;
	};
}

// Поле до рывка, с учётом края арены.
export function dashField(room, h, x, y, { DASH, clipDash, segmentDistance2 }, radius) {
	const ring = room.fin && { cx: room.fin.cx, cy: room.fin.cy, r: Math.max(0, room.fin.r - radius) };
	const end = clipDash(h.x, h.y, x, y, DASH.duration, ring);
	let crossing = 0, before = 0, after = 0;
	for (const e of room.enemies) {
		if (e.dead || e.hold?.calm) continue;
		if (Math.hypot(e.x - h.x, e.y - h.y) < 130) before++;
		if (Math.hypot(e.x - end.x, e.y - end.y) < 130) after++;
		if ((e.x - h.x) * x + (e.y - h.y) * y > 0 &&
			segmentDistance2(e.x, e.y, h.x, h.y, end.x, end.y) < (e.r + radius) ** 2) crossing++;
	}
	return { before, after, crossing, distance: Math.hypot(end.x - h.x, end.y - h.y) };
}
