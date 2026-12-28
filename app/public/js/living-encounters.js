import { BY_BODY } from '/shared/living-encounters.js';

// Each family has one four-cel strip for the wanderer and another for
// the hunt. The elite renderer already applies the actual size multiplier.
const poses = {
	cinder: {first:0, size:54, feet:83, fps:6},
	spinner: {first:8, size:39, feet:82, fps:8},
	hatcher: {first:16, size:45, feet:76, fps:10},
};
let sheet;
export function drawWanderer(ctx, body, x, y, now, id, flip, still, wind, hunt) {
	const def = BY_BODY[body];
	if (!def) return false;
	if (!sheet && typeof Image === 'function') {
		sheet = new Image();
		sheet.src = '/sprites/living-wanderers.png';
	}
	if (sheet?.naturalWidth !== 24*96 || sheet.naturalHeight !== 96) {
		drawMantle(ctx, body, x, y, still ? 0 : now, wind);
		return false;
	}
	const {first,size,feet,fps} = poses[def.id];
	const step = Math.floor(now*fps + id*2.47) & 3;
	const pose = wind ? 3 : still ? 0 : step===3 ? 1 : step;
	const index = first + (hunt ? 4 : 0) + pose;
	ctx.save();
	ctx.translate(x,y);
	if (flip) ctx.scale(-1,1);
	if (wind) drawHuntWarning(ctx, 0, 0, def.r+10+(still ? 0 : 2*Math.sin(now*18)));
	ctx.drawImage(sheet,index*96,0,96,96,-size/2,def.r*.85-feet*size/96,size,size);
	ctx.restore();
	return true;
}

export function drawHuntWarning(ctx, x, y, r) {
	ctx.save();
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI*2);
	ctx.strokeStyle = '#21142d';
	ctx.lineWidth = 3;
	ctx.stroke();
	ctx.strokeStyle = '#fff6cc';
	ctx.lineWidth = 1.5;
	ctx.stroke();
	ctx.restore();
}

// Keep the centre clear for the atlas body. Ground warnings are drawn over
// this whole layer. Each silhouette also works without relying on colour.
function drawMantle(ctx, body, x, y, now, wind) {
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
