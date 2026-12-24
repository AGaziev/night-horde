import { P } from './game.js';
import * as ranger from './evo-ranger.js';
import * as witch from './evo-witch.js';
import * as spearmaiden from './evo-spearmaiden.js';
import * as stormcaller from './evo-stormcaller.js';
import * as alchemist from './evo-alchemist.js';
import * as knight from './evo-knight.js';
import * as smith from './evo-smith.js';
import * as herald from './evo-herald.js';
import { drawGallop, gallopSkins } from './gallop.js';

// #701. A companion's move is quieter than the own one. Most modules fade theirs themselves, these do not or do it too little.
const ALLY_FADE = { knight: .7, spearmaiden: .55, witch: .7, ranger: .8 };
const weapons = { knight, alchemist, stormcaller, spearmaiden, witch, ranger, smith, herald };

// One or two words beside the badge of an equipped move. Each hero reads the
// rows it draws, so a status can never describe something the field does not show.
export function weaponStatus(hero, id, view) {
	return weapons[hero]?.status?.(id, view) ?? '';
}

// #687. A move may change how a led enemy or its own hero looks. Every module exports
//   skins(view, enemy(id, skin), hero(pid, skin))   with the same view as draw()
// skin: { lift, scale, sx, sy, rot, flipY, alpha, hide, calm, sheet, frame, under(ctx,x,y,info), over(ctx,x,y,info) }
//   lift   pixels above the ground     sx, sy  squash     sheet  another strip instead of the usual one
//   calm   no health bar, no stars     info    { w, h, foot, flip } of the drawn body
//   at     {x,y} instead of the place in the snapshot     name    how far a hero's name goes up
//   sign   false: the move draws the player's own sign itself
export function collectSkins(renderer, game, now = 0) {
	const { skins, heroSkins } = renderer;
	if (!skins) return;
	skins.clear();
	heroSkins.clear();
	// The looks of the last run must not survive into a mode without the forge.
	if (!game.forgeLevels) return;
	each(renderer, game, (module, view) => module.skins?.(view, (id, skin) => skins.set(id, skin), (pid, skin) => heroSkins.set(pid, skin)));
	// After the weapon moves: whoever already leads a body or a hero keeps its look.
	each(renderer, game, (module, view) => gallopSkins(view, now, skins, heroSkins));
}

function each(renderer, game, visit) {
	const { a, b, t, tm } = game.view;
	if (!renderer.sprites?.ready || !b?.p) return;
	for (const row of b.p) {
		const pid = row[P.pid], gear = row[P.arsenal];
		if (!gear || row[P.st]) continue;
		const module = weapons[game.meta(pid).hero];
		if (!module) continue;
		const state = gear[8] || null, extra = gear[9] || null;
		const events = game.forgeFx?.get(pid) || [];
		if (!(state || extra || events.length || gear[10] || renderer.gallops?.has(pid))) continue;
		const pos = game.playerPos(pid, renderer.tmp);
		if (!pos) continue;
		const before = a?.pMap?.get(pid)?.[P.arsenal];
		const prev = before?.[8] || null, prevExtra = before?.[9] || null;
		visit(module, { renderer, game, row, state, prev, extra, prevExtra, t, tm, events, own: pid === game.me, x: pos.x, y: pos.y });
	}
}

// Both layers use the same presentation clock as the enemies. The ground layer
// is below all warnings. The front layer never paints over the players or shots.
export function drawWeapons(ctx, renderer, game, now, layer) {
	each(renderer, game, (module, view) => {
		if (layer === 'ground') drawGallop({ ctx, ...view });
		ctx.save();
		if (!view.own) ctx.globalAlpha *= ALLY_FADE[game.meta(view.row[P.pid]).hero] ?? 1;
		module.draw({ ctx, now, layer, ...view });
		ctx.restore();
	});
}
