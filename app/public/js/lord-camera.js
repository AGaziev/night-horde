// #195. One fixed composition from the end of the prelude through the first Ebb.
// Times (including restored warnings) are on the telegraph clock, in seconds.
function smooth(t) {
	const u = Math.max(0, Math.min(1, t));
	return u * u * (3 - 2 * u);
}

export class LordCamera {
	constructor(finale, bossRadius) {
		this.ebb = finale.atk.ebb;
		this.bossRadius = bossRadius;
		this.spawnLife = finale.lordSpawnWarn;
		this.shrink = finale.ring.shrink;
	}

	frame(f, time, warns, hero, w, h, base, measureTop) {
		if (this.done || time <= -1.52 || f.duel !== 1) return null;
		// A reconnect can identify the first disc in the opening beat. Never infer
		// a fresh entrance from a later Ebb. An uninterrupted approach may take
		// longer if the Lord has no target in range.
		const ebb = warns.find(v => v.r === this.ebb.r);
		if (!this.started && time > this.spawnLife + 0.8 + this.ebb.warn + 0.2) return null;
		if (!this.started && time > this.spawnLife && !ebb) return null;
		this.started = true;
		if (ebb) this.end ??= time + ebb.life - ebb.t;
		if (this.end == null && f.open > 0) this.end = time; // missed the whole warning
		const returning = time >= this.end;
		const weight = returning ? 1 - smooth((time - this.end) / 0.96) : smooth(1 + time / 1.52);
		if (!weight) {
			this.done = true;
			return null;
		}

		// Reserve the moving hero, the wall and the full disc even if the Lord
		// walks all the way to the wall. Only a CSS resize changes this frame.
		if (w !== this.w || h !== this.h) {
			this.w = w;
			this.h = h;
			const top = measureTop();
			const q = Math.min(w / 2 - 320, (h - top - 10) / 2);
			this.dy = (top - 10) / 2;
			this.radius ??= Math.max(f.r1, f.r + Math.min(time, 0) * this.shrink);
			this.scale = Math.max(0.20, Math.min(base, (q - 4) / (this.radius - this.bossRadius + this.ebb.r),
				(q - 38) / (this.radius - 14)));
		}
		// Freeze only the residual offset at impact. From that frame on every
		// change in the hero's position feeds straight into the camera.
		if (weight === 1) return { x: f.cx, y: f.cy - this.dy / this.scale, zoom: this.scale };
		if (returning) this.release ??= { x: hero.x, y: hero.y };
		const from = this.release ?? hero;
		const zoom = base + (this.scale - base) * weight;
		return {
			x: hero.x + (f.cx - from.x) * this.scale * weight / zoom,
			y: hero.y + ((f.cy - from.y) * this.scale - this.dy) * weight / zoom,
			zoom,
		};
	}
}
