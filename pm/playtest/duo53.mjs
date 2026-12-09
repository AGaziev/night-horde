// v53 (#342) counters on the real Room of APP (v53 or v52): the rule-duo place and the «поздний зов».
// APP=<app dir> MODE=night N=3000 node pm/playtest/duo53.mjs → JSON
//  A. «своё место»: two older duos (Шаровая молния, Коктейль) + both parts of a rule duo at 5 → share of offers
//     with that duo card; the same with a third older pair instead (control: MAX_DUOS still holds).
//  B. «поздний зов»: one part of a rule duo at 3 (no partner), three other weapons → share of offers with the partner
//     as a new weapon, at 20% and at 50% of the run; control — an older duo part (no late pull).
//  C. after one rule duo is fused, a second rule pair at 5/5 → no card (MAX_RULE_DUOS = 1).
const APP = (process.env.APP || new URL('../../app/', import.meta.url).pathname).replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const C = await import(APP + 'public/shared/content.js');
const N = +(process.env.N || 3000), MODE = process.env.MODE || 'night';
const duoW = (id) => ({ lvl: 1, t: 0.3, parts: C.DUOS[id].parts.map((p) => ({ id: p, lvl: 5, t: 0.3 })) });
function setup(weapons, frac, fused = []) {
	const r = new Room('PT53', () => {});
	r.setMode?.(MODE);
	r.addPlayer(1, 'Тест', 'knight'); r.start();
	const h = r.heroes.get(1);
	r.time = frac * r.runLength;
	h.weapons = new Map(weapons.map(([id, l]) => [id, C.DUOS[id] ? duoW(id) : { lvl: l, t: 0.3 }]));
	for (const p of fused) h.fused.add(p);
	h.passives = new Map([['lens', 2], ['coil', 2]]); // no evolution partner of any part (an evolution card would take slot 1)
	r.recalcMods(h); r.updateCombos(h); h.hp = h.maxHp;
	return { r, h };
}
function draw(r, h, pred) {
	let hit = 0, cards = 0;
	for (let i = 0; i < N; i++) {
		h.swapPending = false; h.duoDefer = {}; h.recent?.clear?.(); h.offerNo = (h.offerNo ?? 0) + 1;
		const o = r.makeChoices(h);
		cards += o.length;
		if (o.some(pred)) hit++;
	}
	return +(hit / N).toFixed(3);
}
const out = { app: APP, mode: MODE, N, MAX_RULE_DUOS: C.MAX_RULE_DUOS ?? null, RULE_DUO_PULL_FRAC: C.RULE_DUO_PULL_FRAC ?? null };
const old2 = [['orb', 1], ['molotov', 1]], oldFused = ['bolt', 'lightning', 'bomb', 'flask'];
const rule = { thundermarks: ['spear', 'lightning'], nighthunter: ['sickle', 'traps'], icefortress: ['orbit', 'frost'], firestep: ['whip', 'trail'] };
// A. two older duos already.
for (const [duo, [a, b]] of Object.entries(rule)) {
	const fused = oldFused.filter((p) => p !== a && p !== b);
	const olds = old2.filter(([id]) => !C.DUOS[id].parts.some((p) => p === a || p === b));
	const { r, h } = setup([...olds, [a, 5], [b, 5]], 0.6, fused);
	out['A:' + duo] = { olds: olds.map(([id]) => id).join('+'), duoCard: draw(r, h, (c) => c.id === duo) };
}
{ // control: a third OLDER duo (Растяжка knives+traps) with two older duos — still blocked by MAX_DUOS.
	const { r, h } = setup([...old2, ['knives', 5], ['traps', 5]], 0.6, oldFused);
	out['A:control-tripwire'] = { duoCard: draw(r, h, (c) => c.id === 'tripwire') };
}
// B. late pull: one rule-duo part at 3, partner not owned.
const fill = ['knives', 'aura', 'bomb', 'flask', 'lantern', 'ward', 'prism', 'bolt'];
for (const [duo, [a, b]] of Object.entries(rule)) {
	const others = fill.filter((x) => x !== a && x !== b && !Object.values(rule).flat().includes(x)).slice(0, 3);
	for (const frac of [0.2, 0.5]) {
		const { r, h } = setup([[a, 3], ...others.map((x) => [x, 2])], frac);
		out[`B:${duo}:${a}→${b}@${frac}`] = { partner: draw(r, h, (c) => c.id === b && (c.kind === 'weapon')) };
	}
}
{ // control: an older pair part (Кинжалы knives:3 → Копьё for Залп) — no late pull.
	for (const frac of [0.2, 0.5]) {
		const { r, h } = setup([['knives', 3], ['aura', 2], ['bomb', 2], ['flask', 2]], frac);
		out[`B:control-volley:knives→spear@${frac}`] = { partner: draw(r, h, (c) => c.id === 'spear') };
	}
}
// C. one rule duo fused, a second rule pair ready.
{
	const { r, h } = setup([['nighthunter', 1], ['spear', 5], ['lightning', 5]], 0.6, ['sickle', 'traps']);
	out['C:second-rule'] = { duoCard: draw(r, h, (c) => c.id === 'thundermarks') };
}
// D. three duos at once: two older + one rule → the HUD can hold 3 duos and 3 other weapons.
{
	const { r, h } = setup([...old2, ['nighthunter', 1], ['knives', 5], ['aura', 5], ['ward', 5]], 0.6, [...oldFused, 'sickle', 'traps']);
	out['D:three-duos'] = { weapons: [...h.weapons.keys()].join(','), duoCount: r.duoCount(h), synergy: h.mods?.synergy ?? null };
}
console.log(JSON.stringify(out, null, 1));
