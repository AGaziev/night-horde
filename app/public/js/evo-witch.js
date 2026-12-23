import { copyPosition } from '/shared/sabbath.js';
import { stamp } from './evo-sprites.js';
import { pranks } from './evo-witch-pranks.js';

export { skins, status } from './evo-witch-pranks.js';

// The four paintings have slightly different outlines. Keep their waists
// aligned as the double enters the casting and detonation poses.
const pivot = [[61, 111], [51, 113], [62, 111], [48, 112]];
function ghost(ctx, art, pose, x, y, scale, flip, alpha) {
	if (!art) return;
	const [left, top] = pivot[pose];
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(flip ? -scale : scale, scale);
	ctx.globalAlpha *= alpha;
	ctx.drawImage(art.img, pose * art.cw, 0, art.cw, art.ch, -left, -top, art.cw, art.ch);
	ctx.restore();
}

export function draw(view) {
	view.ctx.save();
	pranks(view);
	view.ctx.restore();
	sabbath(view);
}

function sabbath({ ctx, renderer, state, events, own, layer, tm }) {
	const art = renderer.sprites.get('evo_sabbath'), flare = renderer.sprites.get('evo_cackle');
	const alpha = own ? .95 : .58;
	if (layer === 'ground') {
		for (const { data, age } of events) {
			if (data[0] !== 1 || age >= .53) continue;
			const [, x, y, r] = data, frame = Math.min(5, Math.floor(age * 11.4));
			const side = r * (frame === 0 ? 2.54 : 2.25);
			stamp(ctx, flare, frame, x, y, side, side, alpha);
		}
		return;
	}
	if (!state) return;
	const [x, y, end, blast, pulling] = state;
	const left = end / 100 - tm;
	if (left <= 0) return;
	const pose = blast && left < .62 ? (left < .32 ? 3 : 2) : pulling ? 1 : 0;
	ghost(ctx, art, pose, x, y + 15, .64, false, alpha);
	for (let i = 5; i < state.length; i++) {
		const [born, cast] = state[i], age = tm - born / 100;
		if (age < 0) continue;
		const q = copyPosition(x, y, i - 5, age);
		const casting = cast > 0 && tm >= cast / 100 && tm - cast / 100 < .24;
		ghost(ctx, art, casting ? 1 : 0, q.x, q.y + 12, .49 * Math.min(1, .6 + age * 1.4),
			q.x > x, alpha * Math.min(1, left * 7));
	}
}
