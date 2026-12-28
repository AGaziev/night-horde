// Расстояние до первого касания диска на пути движущейся точки.
export function circleContact(dx, dy, ux, uy, distance, radius) {
	const along = dx*ux + dy*uy, side = dx*uy - dy*ux;
	if (Math.abs(side) > radius) return Infinity;
	const chord = Math.sqrt(Math.max(0, radius*radius-side*side));
	const entry = Math.max(0, along-chord);
	return along+chord >= 0 && entry <= distance ? entry : Infinity;
}

// Геометрия мелка или круга даёт ближайшее разрешённое положение.
// Граница касается только тел. Лучи и снаряды живут своим ходом.
export function fieldBarrier(room, enemy, owner, x, y, slow, seconds) {
	if (enemy.dead) return;
	if (enemy.boss) room.slowEnemy(enemy, slow, seconds, owner);
	else {
		enemy.x = x;
		enemy.y = y;
	}
}

// Капсула вокруг штриха. Учитываем и оба круглых конца при косом рывке врага.
export function chalkContact(line, x0, y0, x1, y1, radius) {
	const dx = line.x-line.ax, dy = line.y-line.ay, length = Math.hypot(dx,dy);
	if (!length) return null;
	const ux = dx/length, uy = dy/length;
	const s0 = (x0-line.ax)*uy - (y0-line.ay)*ux;
	const s1 = (x1-line.ax)*uy - (y1-line.ay)*ux;
	const t = Math.max(0,Math.min(length,(x1-line.ax)*ux+(y1-line.ay)*uy));
	const px = line.ax+t*ux, py = line.ay+t*uy;
	const gap = Math.hypot(x1-px,y1-py);
	if (s0*s1 >= 0 && gap < radius) {
		const nx = gap ? (x1-px)/gap : (Math.sign(s0)||1)*uy;
		const ny = gap ? (y1-py)/gap : -(Math.sign(s0)||1)*ux;
		return [px+radius*nx,py+radius*ny];
	}
	if (s0*s1 < 0) {
		const fraction = s0/(s0-s1);
		const cross = ((x0-line.ax)+(x1-x0)*fraction)*ux+((y0-line.ay)+(y1-y0)*fraction)*uy;
		if (cross >= 0 && cross <= length) {
			return [line.ax+cross*ux+Math.sign(s0)*radius*uy,line.ay+cross*uy-Math.sign(s0)*radius*ux];
		}
	}
	const travel = Math.hypot(x1-x0,y1-y0);
	if (!travel) return null;
	const mx = (x1-x0)/travel, my = (y1-y0)/travel;
	let first = Infinity;
	for (const [cx,cy] of [[line.ax,line.ay],[line.x,line.y]]) {
		// Вышедшего из торца наружу не возвращаем назад.
		if ((cx-x0)*mx+(cy-y0)*my <= 0) continue;
		first = Math.min(first,circleContact(cx-x0,cy-y0,mx,my,travel,radius));
	}
	return Number.isFinite(first) ? [x0+first*mx,y0+first*my] : null;
}
