// The client moves its hero, the server checks the steps. Both agree on this turn.
// `dir` is the present heading, `want` the keys (0,0 when released).
export function rideHeading(dir, want, turn, dt) {
	const l = Math.hypot(want.x, want.y);
	if (l < .01) return dir;
	const a = Math.atan2(dir.y, dir.x), b = Math.atan2(want.y, want.x);
	const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)), step = turn * Math.PI / 180 * dt;
	const c = a + Math.max(-step, Math.min(step, d));
	return { x: Math.cos(c), y: Math.sin(c) };
}
