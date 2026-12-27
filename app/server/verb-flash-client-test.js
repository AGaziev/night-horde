import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { HERO_VERBS } from '../public/shared/content.js';
import { Room } from './game.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

// Часть обработчика start, которая начинает забег и сбрасывает эффекты клиента.
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const handler = main.split("net.on('start', (msg) => {")[1].split('\n});')[0];
const begin = new Function('msg', 'game', 'renderer', 'live', 'ui', 'chatBubbles', 'hordeUI',
	handler.match(/game\.forgePause = null;[\s\S]*?hordeUI\.begin\(\);/)[0]);

const full = HERO_VERBS.ranger.full;

function scene(viewer = 1) {
	const game = new Game({});
	game.me = viewer;
	const renderer = Object.create(Renderer.prototype);
	const room = new Room('TEST', (pid, msg) => {
		if (pid === viewer && msg.t === 'start') begin(msg, game, renderer,
			{ begin() {} }, { clearLordHint() {}, clearMidnight() {}, clearHordeDown() {} }, { reset() {} }, { begin() {} });
	});
	assert.equal(room.addPlayer(1, 'Следопыт', 'ranger'), null);
	if (viewer !== 1) assert.equal(room.addPlayer(viewer, 'Страж', 'knight'), null);
	const whiteEdges = (charge, now) => {
		let count = 0;
		const ctx = { fillRect() { if (this.fillStyle === '#ffffff') count++; } };
		renderer.drawVerbBar(ctx, 1, game.meta(1).hero, [charge, 0], 100, 129, viewer === 1, now);
		return count;
	};
	assert.ok(room.start());
	return { room, game, whiteEdges };
}

test('Следопыт с тем же PID начинает следующий забег с пустым «Гоном» без рамки', () => {
	const s = scene();
	assert.equal(s.whiteEdges(full, 1), 0);
	s.game.stop();
	s.room.toLobby();
	assert.ok(s.room.start());
	assert.equal(s.whiteEdges(0, 5), 0);
});

test('При переподключении союзник видит вспышку, если за время обрыва «Гон» упал с полного до четверти', () => {
	const s = scene(2);
	assert.equal(s.whiteEdges(full, 1), 0);
	s.room.setOffline(2, true);
	s.room.setOffline(2, false);
	s.room.resync(2);
	assert.equal(s.whiteEdges(full / 4, 3), 4);
	assert.equal(s.whiteEdges(full / 4, 3.46), 0);
});

test('Расход полного «Гона» в одном забеге даёт белую рамку на 0,45 с', () => {
	const s = scene();
	assert.equal(s.whiteEdges(full, 1), 0);
	assert.equal(s.whiteEdges(full / 4, 2), 4);
	assert.equal(s.whiteEdges(full / 4, 2.44), 4);
	assert.equal(s.whiteEdges(full / 4, 2.46), 0);
});
