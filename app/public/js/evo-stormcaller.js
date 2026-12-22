import { stamp } from './evo-sprites.js';

// Only the owner sees the pickup forecast. The aim mark follows the enemy
// through the same snapshot interpolation as its body.
function ball(ctx, renderer, game, state, tm, own, x, y) {
	const orb = renderer.sprites.get('evo_stormcaller_orb');
	if (state[0]) {
		stamp(ctx, orb, 1, x + 17, y - 25, 27, 27, own ? .95 : .35);
		return;
	}
	const [, born, bx, by, ox, oy, target, radius] = state;
	const age = Math.max(0, tm - born / 100);
	const u = Math.min(1, age / .21);
	const size = 34 + 20 * u;
	const frame = age < .64 ? 0 : age < 1.28 ? 1 : 2;
	stamp(ctx, orb, frame, ox + (bx - ox) * u, oy + (by - oy) * u - 68 * u * (1 - u),
		size, size, (own ? 1 : .38) * Math.min(1, (5.25 - age) * 4));
	if (!own || !target) return;
	const enemy = game.enemyPos(target, {});
	if (enemy) stamp(ctx, renderer.sprites.get('evo_stormcaller_aim'), 0,
		enemy.x, enemy.y - radius - 19, 24, 30, .96);
}

function bolt(ctx, sheet, frame, x, y, tx, ty, alpha) {
	const dx = tx - x, dy = ty - y;
	const length = Math.hypot(dx, dy);
	if (length < 5) return;
	stamp(ctx, sheet, frame, (x + tx) / 2, (y + ty) / 2, length * 1.06,
		Math.min(length * .6, frame === 2 ? 43 : 36), alpha, Math.atan2(dy, dx));
}

export function draw({ ctx, renderer, game, state, tm, layer, events, own, x, y }) {
	if (layer !== 'front') return;
	if (state) ball(ctx, renderer, game, state, tm, own, x, y);
	for (const { data, age } of events) {
		if (age >= .32) continue;
		const opacity = (own ? 1 : .36) * Math.min(1, (.32 - age) / .18);
		if (data[0] === 3) {
			const [, bx, by, hx, hy] = data;
			const u = Math.min(1, age / .12);
			stamp(ctx, renderer.sprites.get('evo_stormcaller_orb'), 1,
				bx + (hx - bx) * u, by + (hy - by) * u, 42 * (1 - u), 42 * (1 - u), opacity);
			continue;
		}
		const [kind, arc, n, sx, sy] = data;
		const sheet = renderer.sprites.get('evo_stormcaller_bolt');
		const hit = renderer.sprites.get('evo_stormcaller_hit');
		if (kind === 2) stamp(ctx, renderer.sprites.get('evo_stormcaller_orb'), 2, sx, sy, 40, 40, opacity);
		// All contacts already happened in one server tick. The last pairs
		// are intercepted bodies, never an extension of the lightning path.
		for (let i = 5; i < data.length; i += 2) {
			const direct = i < 5 + 2 * n;
			if (direct) bolt(ctx, sheet, arc ? 2 : age < .09 ? 1 : 0,
				data[i - 2], data[i - 1], data[i], data[i + 1], opacity);
			const side = (direct ? kind === 1 ? 46 : 26 : 34) * (1 + age);
			stamp(ctx, hit, direct ? 0 : 1, data[i], data[i + 1], side, side, opacity);
		}
	}
}
