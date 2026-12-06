// #229: the one clock of a run for every screen — the HUD, the results header, the time tile, the chat text and the
// PNG card. Seconds round down: «продержались» is never more than was really held, and the HUD never shows the dawn
// before it comes. `len` caps the value, so a run that ends a tick past its length still reads «15:00 из 15:00».
export function runClock(sec, len = Infinity) {
	const s = Math.max(0, Math.floor(Math.min(sec, Number.isFinite(len) ? len : Infinity)));
	return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
