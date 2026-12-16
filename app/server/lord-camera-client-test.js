import assert from 'node:assert/strict';
import { LordCamera } from '../public/js/lord-camera.js';
import { FINALE, ENEMIES } from '../public/shared/content.js';

for (const radius of [440, 515, 615]) {
	const camera = new LordCamera(FINALE, ENEMIES.boss.r);
	const hero = { x: 35, y: 35 + radius - 14 };
	const f = { cx: 35, cy: 35, r1: radius, r: radius, phase: 1, duel: 1 };
	const frame = (time, warns = [], h = 720) => camera.frame(f, time, warns.map(v => ({ ...v, t: time - v.born })), hero, 1280, h, 1, () => 210);
	assert.equal(frame(-2), null);
	const enter = frame(-0.75);
	assert.ok(enter.zoom < 1);
	assert.deepEqual(frame(-0.75), enter, 'pause');
	f.phase = 2;
	const locked = frame(0, [{ r: 120, born: 0, life: 1.5 }]);
	assert.ok(locked.zoom >= 0.20 && locked.zoom < enter.zoom);
	for (const h of [720, 800]) {
		const p = frame(1.6, [], h);
		const y = h / 2 + (35 - p.y) * p.zoom;
		const extent = (radius - ENEMIES.boss.r + 211) * p.zoom;
		assert.ok(y - extent > 210 && y + extent < h);
		assert.ok(y + (radius - 14) * p.zoom <= h - 26);
	}
	hero.y = 35 - radius + 14;
	assert.deepEqual(frame(2.2), locked, 'movement, DPR and gap');
	const ebb = { r: 210, born: 2.4, life: 1.2 };
	f.open = 1;
	assert.deepEqual(frame(3.55, [ebb]), locked, 'heart overlaps windup');
	const first = frame(3.617);
	assert.ok(first.zoom > locked.zoom && first.zoom < locked.zoom + 0.002);
	hero.x += 24;
	assert.equal(frame(3.617).x, first.x + 24, 'follow immediately');
	assert.equal(frame(4.6), null);
	assert.equal(frame(12, [{ ...ebb, born: 12 }]), null, 'never reacquire');
	const restored = new LordCamera(FINALE, ENEMIES.boss.r);
	const resume = (t, warns) => restored.frame(f, t, warns.map(v => ({ ...v, t: t - v.born })), hero, 1280, 720, 1, () => 210);
	assert.equal(resume(12, [{ ...ebb, born: 12 }]), null);
	f.open = 0;
	assert.deepEqual(resume(3, [{ ...ebb, born: 3, life: 0.6 }]), locked);
	assert.ok(resume(3.7, []).zoom > locked.zoom);
}
console.log('Lord entrance, first ebb, pause, resize and handover OK');
