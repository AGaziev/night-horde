// Перехватываем только вывод спрайтов. Выбор строк и переход к ленте падения — игровые.
export function enemyFrame(Renderer, game, previous, snap, time) {
	const standing = new Set(), images = [];
	const t = (time - previous.tm) / (snap.tm - previous.tm);
	Object.assign(game.view, { a:previous, b:snap, tm:time, t, et:t });
	game.applyEffects();
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		ecount:new Uint16Array(64), tmp:{}, elites:[], visible:() => true, facing:() => 1,
		drawWindupWarnings() {}, drawStates() {},
		drawType(ctx, type, count) {
			for (const id of this.eid[type].subarray(0,count)) standing.add(id);
		},
		sprites:{get:id => ({img:id, flip:id, cw:32, ch:32, ax:16, ay:24, frames:4})},
	});
	for (const name of ['ex','ey','eh','eid','edx','est'])
		renderer[name] = Array.from({length:64}, () => new Float64Array(16));
	const ctx = {beginPath(){}, moveTo(){}, ellipse(){}, fill(){}, stroke(){}, rect(){},
		drawImage(img) { images.push(img); }};
	renderer.drawEnemies(ctx, game.view, time);
	renderer.drawEnemyFalls(ctx, game, time);
	return {standing, images};
}
