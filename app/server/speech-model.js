export function normalize(text) {
	let value = text.trim().normalize('NFKD').replace(/[<>]/g, ' ').trim();
	if (!/[.!?…]$/u.test(value)) value = value.replace(/[,;:]$/, '') + '.';
	return '<ru>' + value + '</ru>';
}

// Remove DC, match the audition's peak/RMS limits, trim in 10 ms windows and fade the edges.
export function finish(samples, style) {
	const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
	let peak = 0, power = 0;
	for (let i = 0; i < samples.length; i++) {
		samples[i] -= mean;
		peak = Math.max(peak, Math.abs(samples[i]));
		power += samples[i] ** 2;
	}
	if (!Number.isFinite(peak) || !peak) throw Error('invalid PCM');
	const rms = Math.sqrt(power / samples.length);
	const gain = Math.min(.87 / peak, 10 ** ((style === 'M3' ? -23 : -21) / 20) / rms);
	let first = -1, last = -1;
	for (let i = 0; i < samples.length; i += 441) {
		let sum = 0;
		for (let j = i; j < Math.min(samples.length, i + 441); j++) {
			samples[j] *= gain;
			sum += samples[j] ** 2;
		}
		if (sum / 441 > (65 / 32767) ** 2) {
			if (first < 0) first = i;
			last = i;
		}
	}
	if (first < 0) throw Error('silent PCM');
	const pcm = samples.slice(Math.max(0, first - 882), last + 441 * 8);
	for (let i = 0; i < 264; i++) {
		pcm[i] *= i / 263;
		pcm[pcm.length - i - 1] *= i / 263;
	}
	return pcm;
}
