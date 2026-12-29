// Координаты и время каждого удара нужны рисунку. Для интерполяции тела
// между двумя снимками клиенту достаточно получить его номер один раз.
export function pathContacts(msg, heroes, drops) {
	const ids = new Set();
	for (const fx of msg.fx) {
		if (fx[0] === 'zap' && fx.length >= 9) ids.add(fx[7]);
		else if (fx[0] === 'pathContact') for (const id of fx[4]) ids.add(id);
		else if (fx[0] === 'forgefx' && fx[2] === 1 && fx.length === 7) ids.add(fx[5]);
	}
	for (const fx of msg.fx) {
		if (fx[0] !== 'zap' || !Array.isArray(fx[10])) continue;
		const extra = [];
		for (const id of fx[10]) {
			if (!ids.has(id)) extra.push(id);
			ids.add(id);
		}
		if (extra.length) fx[10] = extra;
		else fx.length = 10;
	}
	if (!drops) return;
	for (const h of heroes) {
		if (h.hero !== 'herald' || !h.smithy?.paths) continue;
		for (const q of h.arsenalState?.evo?.waves ?? []) {
			if (q.gold && !q.hidden && q.hits) for (const hit of q.hits) ids.add(hit[3]);
		}
	}
	// У «Обрыва» список удержанных целей находится в предыдущем снимке.
	if (msg.fx.some(f => f[0] === 'forgefx' && f[2] === 74)) msg.stormDrops = drops;
	else for (let i = 0; i < drops.length; i += 2) {
		if (ids.has(drops[i])) (msg.stormDrops ??= []).push(drops[i], drops[i + 1]);
	}
}
