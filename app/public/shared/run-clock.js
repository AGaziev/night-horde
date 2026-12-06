// #229: the one clock of a run for every screen — the HUD, the results header, the time tile, the chat text and the
// PNG card. Seconds round down: «продержались» is never more than was really held, and the HUD never shows the dawn
// before it comes. `len` caps the value, so a run that ends a tick past its length still reads «15:00 из 15:00».
export function runClock(sec, len = Infinity) {
	const s = runSeconds(sec, len);
	return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// The whole seconds runClock shows.
export function runSeconds(sec, len = Infinity) {
	return Math.max(0, Math.floor(Math.min(sec, Number.isFinite(len) ? len : Infinity)));
}

// #294: how many seconds before the end of the run it ended — the run's length minus what the clock shows, so the tile
// and «на … раньше срока» add up to the length (880.7 s of 900: «14:40» and «00:20», not «00:19»).
export function runEarly(sec, len) {
	return Math.max(0, Math.floor(len) - runSeconds(sec, len));
}
