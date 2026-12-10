// Verifier v54 P1: own-weapon cards per hero on the real Room.makeChoices of tag v54. node native.mjs
const T = new URL('../../app/server/', import.meta.url).pathname;
const { Room } = await import(T + 'game.js');
const { HEROES } = await import(T + '../public/shared/content.js');
const N = +(process.env.N || 400), out = {};
for (const hero of Object.keys(HEROES)) {
	let nat = 0, cards = 0, newNat = 0, ids = {};
	for (let i = 0; i < N; i++) {
		const r = new Room('N' + i, () => {}); r.addPlayer(1, 'P', hero); r.start(); r.spawn = () => {};
		const h = r.heroes.get(1); r.time = 60;
		for (const c of r.makeChoices(h)) if (c.kind === 'weapon') { cards++; if (c.native) { nat++; if (c.id !== h.startWeapon) { newNat++; ids[c.id] = (ids[c.id] ?? 0) + 1; } } }
	}
	out[hero] = { start: [...r0(hero)], weaponCards: cards, native: nat, newNative: newNat, ids: JSON.stringify(ids) };
}
function r0(hero) { const r = new Room('x', () => {}); r.addPlayer(1, 'P', hero); r.start(); return [...r.heroes.get(1).weapons.keys()]; }
console.table(out);
