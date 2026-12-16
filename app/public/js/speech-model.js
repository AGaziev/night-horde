import { files, revision } from './speech-manifest.js';

const base = 'https://huggingface.co/Supertone/supertonic-3/resolve/' + revision + '/';
const block = 8 * 1024 * 1024;

async function verified(bytes, size, hash) {
	if (bytes.byteLength !== size) return false;
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return Array.from(digest, x => x.toString(16).padStart(2, '0')).join('') === hash;
}

// Range requests bound transfer size and give byte progress even on CDNs without Content-Length.
export async function loadFile(cache, url, size, hash, progress, request = fetch) {
	const cached = await cache.match(url);
	if (cached) {
		const bytes = await cached.arrayBuffer();
		if (await verified(bytes, size, hash)) {
			progress(size);
			return bytes;
		}
	}
	const bytes = new Uint8Array(size);
	let cursor = 0;
	async function download() {
		while (cursor < size) {
			const start = cursor, end = Math.min(size, start + block);
			cursor = end;
			const headers = size > block ? { Range: 'bytes=' + start + '-' + (end - 1) } : {};
			const res = await request(url, {
				headers, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
				signal: AbortSignal.timeout(120000),
			});
			if (res.status !== (size > block ? 206 : 200)) throw Error('download');
			const part = new Uint8Array(await res.arrayBuffer());
			if (part.length !== end - start) throw Error('size');
			bytes.set(part, start);
			progress(part.length);
		}
	}
	await Promise.all(Array.from({ length: 4 }, download));
	if (!await verified(bytes, size, hash)) throw Error('checksum');
	await cache.put(url, new Response(bytes));
	return bytes.buffer;
}

export async function loadModel(ort, progress) {
	const cache = await caches.open('nh-supertonic-' + revision);
	const total = Object.values(files).reduce((sum, [size]) => sum + size, 0);
	let loaded = 0;
	const engines = {}, styles = {};
	let index, config;
	for (const [path, [size, hash]] of Object.entries(files)) {
		const bytes = await loadFile(cache, base + path, size, hash, n => progress(Math.floor((loaded += n) / total * 100)));
		const name = path.split('/')[1].split('.')[0];
		if (path.endsWith('.onnx')) {
			engines[name] = await ort.InferenceSession.create(new Uint8Array(bytes));
		} else {
			const value = JSON.parse(new TextDecoder().decode(bytes));
			if (name === 'unicode_indexer') index = value;
			else if (name === 'tts') config = value;
			else styles[name] = value;
		}
	}
	return { engines, styles, index, config };
}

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
