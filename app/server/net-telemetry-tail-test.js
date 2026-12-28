import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';

function setup() {
	const room = new Room('NET', () => {});
	room.addPlayer(1, 'Герой', 'witch');
	room.start();
	room.runLog.clock = () => Math.round(room.time * 1000);
	return room;
}

for (const seconds of [0, 3, 4.99, 5, 6]) {
	test(`телеметрия падения через ${seconds} с после минутного среза`, () => {
		const room = setup();
		const hero = room.heroes.get(1);
		room.time = 60;
		room.netHeard(1, { t: 'pos' });
		room.netHeard(1, { t: 'ping', rtt: 80, late: 1 });
		room.runLog.tick(room);

		room.time += seconds;
		room.netHeard(1, { t: 'ping', rtt: 480, late: 3 });
		room.hurtPlayer(hero, 10 * hero.maxHp, 'elite');
		room.checkAllDown();
		const log = room.lastLog;
		const player = log.team[0];
		const pauses = seconds > 1 ? 1 : 0;
		const gapMax = Math.round(seconds * 10) / 10;
		assert.equal(player.deaths[0].rtt, 480);
		assert.equal(player.deaths[0].sinceIn, seconds);
		assert.deepEqual(player.net, { rttMed: 80, rttMax: 480, late: 3, pauses, gapMax });
		const lines = log.summary.filter(line => line.startsWith('Связь: '));
		assert.equal(lines.length, pauses);
		if (pauses) assert.ok(lines[0].includes(`макс 480 мс, паузы ввода 1 (макс ${gapMax} с), без ответа сервера до 3 пингов подряд`));

		const netRows = [[80, 80, 1, 0, 0]];
		const hpRows = [[hero.maxHp, hero.maxHp, hero.maxHp]];
		if (seconds >= 5) {
			netRows.push([480, 480, 3, gapMax, pauses]);
			hpRows.push([0, 0, hero.maxHp]);
		}
		assert.equal(log.minutes.length, netRows.length);
		assert.deepEqual(player.netByMin, netRows);
		assert.deepEqual(player.hpByMin, hpRows);
		assert.deepEqual(player.dpsByMin, hpRows.map(() => ({})));
	});
}

test('короткий забег сохраняет медиану RTT без первой минутной строки', () => {
	const room = setup();
	room.time = 2;
	for (const rtt of [230, 120, 310]) room.netHeard(1, { t: 'ping', rtt });
	room.finish(true);
	const { minutes, team: [player] } = room.lastLog;
	assert.deepEqual(player.net, { rttMed: 230, rttMax: 310, late: 0, pauses: 0, gapMax: 0 });
	assert.deepEqual([minutes, player.netByMin, player.hpByMin, player.dpsByMin], [[], [], [], []]);
});
