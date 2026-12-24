// Painter's atlas frames in world coordinates. Canvas and alpha are restored
// for the next weapon and the enemy warning layer.
export function stamp(ctx, sheet, frame, x, y, w, h = w, opacity = 1, rot = 0) {
	if (!sheet || opacity <= 0 || !w || !h) return;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalAlpha *= Math.min(1, opacity);
	ctx.translate(x, y);
	if (rot) ctx.rotate(rot);
	const { img, cw, ch } = sheet;
	ctx.drawImage(img, frame * cw, 0, cw, ch, -w * .5, -h * .5, w, h);
	ctx.restore();
}
