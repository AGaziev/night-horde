// Поле замаха у выбранного героя. В перезарядку оставляем запас по узкой стороне
// поля, чтобы небольшой шаг героя не заставлял стрелка снова догонять границу.
const HALF_WIDTH = 540;
const HALF_HEIGHT = 280;
const REST_HEIGHT = HALF_HEIGHT - 80;

export function outsideFiringField(e, target) {
	return Math.abs(e.x - target.x) > HALF_WIDTH || Math.abs(e.y - target.y) > HALF_HEIGHT;
}

export function firingPositionStep(e, target) {
	const x = e.x - target.x, y = e.y - target.y;
	const [near, far] = e.def.keep;
	const dist = Math.hypot(x, y);
	// Ближайшая точка в круге обычной дистанции и внутри полосы отдыха.
	const scale = dist > far ? far / dist : 1;
	const goalY = Math.sign(y) * Math.min(Math.abs(y) * scale, REST_HEIGHT);
	let goalX = x * scale;
	if (Math.abs(y) * scale > REST_HEIGHT) {
		const limitX = Math.sqrt(far * far - goalY * goalY);
		goalX = Math.sign(x) * Math.min(Math.abs(x), limitX);
	}
	// Сначала пересечь видимую границу. Внутри можно отойти вбок, не выходя за неё.
	if (Math.abs(y) <= HALF_HEIGHT && Math.hypot(goalX, goalY) < near) {
		const retreat = dist ? near / dist : 1;
		const retreatY = Math.sign(y) * Math.min(Math.abs(y) * retreat, REST_HEIGHT);
		const side = Math.sign(x) || (e.id % 2 ? 1 : -1);
		goalX = side * Math.sqrt(Math.max(0, near * near - retreatY * retreatY));
		return toward(goalX - x, retreatY - y);
	}
	return toward(goalX - x, goalY - y);
}

function toward(x, y) {
	const distance = Math.hypot(x, y);
	return distance ? [x / distance, y / distance, distance] : [0, 0, 0];
}
