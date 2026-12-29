// Координаты в единицах поля. Ширина последнего фрагмента задаёт обрезку в атласе.
export function chainLayout(start, end, state, repeat) {
    const [x, y] = start, dx = end[0] - x, dy = end[1] - y;
    const distance = Math.hypot(dx, dy);
    if (!distance) return [];
    const axis = Math.atan2(dy, dx);
    const sag = state === 0 ? Math.min(13, distance * .07) * dx / distance : 0;
    const arc = 4 * Math.atan2(2 * sag, distance);
    const radius = arc ? distance / (2 * Math.sin(arc / 2)) : 0;
    const total = arc ? radius * arc : distance;
    const pitch = repeat.width * repeat.scale;
    const tiles = [];
    for (let pos = 0; pos < total - 1e-8; pos += pitch) {
        const length = Math.min(pitch, total - pos);
        const phase = arc * (pos / total - .5);
        const along = arc ? distance / 2 + radius * Math.sin(phase) : pos;
        const down = arc ? radius * (Math.cos(phase) - Math.cos(arc / 2)) : 0;
        tiles.push({
            x: x + (along * dx - down * dy) / distance,
            y: y + (along * dy + down * dx) / distance,
            angle: axis - phase - arc * length / (2 * total),
            width: length / repeat.scale,
        });
    }
    return tiles;
}

export function wristSpan(a,b) {
	const side=a.x<=b.x ? 1 : -1;
	return [[a.x+side*6,a.y-6],[b.x-side*6,b.y-6]];
}
export const chainRepeat = {width:30,scale:.5};
