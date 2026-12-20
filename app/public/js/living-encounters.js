import { BY_BODY } from '/shared/living-encounters.js';

// Keep the centre clear for the atlas body. Ground warnings are drawn over
// this whole layer. Each silhouette also works without relying on colour.
export function drawMantle(ctx, body, x, y, now, wind) {
	const def = BY_BODY[body];
	if (!def) return;
	ctx.save();
	ctx.translate(x, y);
	const pulse = Math.sin(now * (wind ? 18 : 6));
	const r = def.r + 3 + (wind ? 4 + pulse * 2 : 0);
	ctx.fillStyle = def.color;
	ctx.strokeStyle = '#21142d';
	ctx.lineWidth = 2;
	if (wind) {
		ctx.beginPath();
		ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
		ctx.stroke();
		ctx.strokeStyle = '#fff6cc';
		ctx.lineWidth = 1.5;
		ctx.stroke();
		ctx.strokeStyle = '#21142d';
	}
	if (def.id === 'spinner') {
		ctx.rotate(now * (wind ? 3.2 : 1.2));
		for (let i = 0; i < 4; i++) {
			ctx.rotate(Math.PI / 2);
			ctx.beginPath();
			ctx.moveTo(r + 8, 0);
			ctx.lineTo(r, -4);
			ctx.lineTo(r - 6, 0);
			ctx.lineTo(r, 4);
			ctx.closePath();
			ctx.stroke();
			ctx.fill();
		}
	} else if (def.id === 'cinder') {
		for (const side of [-1, 1]) {
			for (let i = 0; i < 3; i++) {
				const h = 8 + Math.round(3 * Math.sin(now * 10 + i * 2 + side)) * 2;
				const dx = side * (r - 7 + i * 4);
				ctx.fillStyle = def.color;
				ctx.fillRect(dx - 3, -9 - h, 6, h + 9);
				ctx.fillStyle = '#ffe587';
				ctx.fillRect(dx - 1, -6 - h / 2, 2, h / 2 + 5);
			}
		}
	} else {
		for (const side of [-1, 1]) {
			const span = r + 12;
			ctx.beginPath();
			ctx.moveTo(7 * side, 1);
			ctx.lineTo((r - 2) * side, -14);
			ctx.lineTo(span * side, -13 - pulse * 7);
			ctx.quadraticCurveTo((span - 6) * side, -8, (span - 6) * side, 1);
			ctx.quadraticCurveTo((r + 3) * side, -4, r * side, 6);
			ctx.closePath();
			ctx.stroke();
			ctx.fill();
		}
	}
	ctx.restore();
}
