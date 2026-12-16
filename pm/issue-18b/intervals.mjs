import assert from 'node:assert/strict';

const z = 1.959963984540054;
const sum = a => a.reduce((x, y) => x + y, 0);

export function wilson(k, n) {
	const mid = k + z ** 2 / 2;
	const spread = z * Math.sqrt(k * (1 - k / n) + z ** 2 / 4);
	return [(mid - spread) / (n + z ** 2), (mid + spread) / (n + z ** 2)];
}

// Invert the multinomial likelihood ratio for E[B - scale*A], cells 00,01,10,11.
// With d = weight - theta, fitted p_i = (n_i/n)/(1 + lambda*d_i).
// Maximize the concave dual over all four nonnegative denominators. A zero-count
// extreme can carry mass at the boundary, so it constrains lambda even when absent.
export function profile(counts, scale = 1) {
	assert.ok(counts.length === 4 && counts.every(n => Number.isInteger(n) && n >= 0) && sum(counts) > 0);
	const weights = [0, 1, -scale, 1 - scale];
	const mean = sum(counts.map((n, i) => n * weights[i])) / sum(counts);
	function deviance(theta) {
		const d = weights.map(w => w - theta);
		let lo = -1 / Math.max(...d), hi = -1 / Math.min(...d);
		for (let i = 0; i < 60; i++) {
			const x = (lo + hi) / 2;
			const slope = sum(counts.map((n, j) => n ? n * d[j] / (1 + x * d[j]) : 0));
			if (slope > 0) lo = x;
			else hi = x;
		}
		return 2 * sum(counts.map((n, j) => n ? n * Math.log1p((lo + hi) / 2 * d[j]) : 0));
	}
	function bound(outside) {
		let inside = mean;
		for (let i = 0; i < 48; i++) {
			const x = (inside + outside) / 2;
			if (deviance(x) > z ** 2) outside = x;
			else inside = x;
		}
		return inside;
	}
	return [bound(Math.min(...weights)), bound(Math.max(...weights))];
}
