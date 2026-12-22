import { P } from './game.js';
import { draw as ranger } from './evo-ranger.js';
import { draw as witch } from './evo-witch.js';
import { draw as spearmaiden } from './evo-spearmaiden.js';
import { draw as stormcaller } from './evo-stormcaller.js';
import { draw as alchemist } from './evo-alchemist.js';
import { draw as knight } from './evo-knight.js';
import { draw as smith } from './evo-smith.js';
import { draw as herald } from './evo-herald.js';

const weapons = { knight, alchemist, stormcaller, spearmaiden, witch, ranger, smith, herald };

// Both layers use the same presentation clock as the enemies. The ground layer
// is below all warnings. The front layer never paints over the players or shots.
export function drawWeapons(ctx, renderer, game, now, layer) {
	const { a, b, t, tm } = game.view;
	if (!renderer.sprites?.ready || !b?.p) return;
	for (const row of b.p) {
		const pid = row[P.pid], gear = row[P.arsenal];
		if (!gear || row[P.st]) continue;
		const draw = weapons[game.meta(pid).hero];
		if (!draw) continue;
		const state = gear[8] || null;
		const events = game.forgeFx?.get(pid) || [];
		if (!(state || events.length)) continue;
		const pos = game.playerPos(pid, renderer.tmp);
		if (!pos) continue;
		const prev = a?.pMap?.get(pid)?.[P.arsenal]?.[8] ?? null;
		ctx.save();
		draw({ ctx, renderer, game, row, state, prev, t, tm, now, layer, events, own: pid === game.me, x: pos.x, y: pos.y });
		ctx.restore();
	}
}
