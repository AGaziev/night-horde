import { disableEvents } from './test-support/events.js';
// Shared scene of the client finale tests: a solo knight on the real server just before the finale, played until the
// Lord is out and past his entrance immunity. Level-up offers are not granted: an open offer stops the solo clock (by
// design), and with an unseeded Math.random about 1 run in 16 levelled up before the Lord and never saw him
// (CI failures of hud-boss-dawn-phase and banner-dawn on main and on branches alike).
export function soloRoomWithLord(Room, { name = 'DAWN', hero = 'knight', secs = 60 } = {}) {
	const r = new Room(name, () => {});
	r.addPlayer(1, 'Анна', hero);
	r.start();
	r.time = r.finPlan.pre - 1;
	r.bossIdx = r.bossAt.length - 1;
	disableEvents(r);
	r.hurtPlayer = () => {};
	r.grantOffer = () => {};
	for (let i = 0; i < secs * 20 && !(r.fin?.lord && r.time >= r.fin.lord.immuneT); i++) r.tick(1 / 20);
	return r;
}
