import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, parse } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { files, revision } from '../public/js/speech-manifest.js';
import { profiles } from '../public/js/speech.js';
import { normalize, finish } from '../public/js/speech-model.js';
import * as ort from 'onnxruntime-node';

export async function ensureFile(path, size, hash, download) {
	async function valid() {
		if ((await stat(path).catch(() => null))?.size !== size) return false;
		const digest = createHash('sha256');
		for await (const chunk of createReadStream(path)) digest.update(chunk);
		return digest.digest('hex') === hash;
	}
	if (await valid()) return;
	if (!download) throw Error('missing weights');
	await mkdir(dirname(path), { recursive: true });
	const temp = path + '.part';
	try {
		const response = await download();
		if (!response.ok) throw Error('download');
		const digest = createHash('sha256');
		let bytes = 0;
		await pipeline(response.body, async function* (stream) {
			for await (const chunk of stream) {
				bytes += chunk.length;
				if (bytes > size) throw Error('size');
				digest.update(chunk);
				yield chunk;
			}
		}, createWriteStream(temp));
		if (bytes !== size || digest.digest('hex') !== hash) throw Error('checksum');
		await rename(temp, path);
	} finally { await rm(temp, { force: true }); }
}

export async function prepare(dir, download) {
	const model = { engines: {}, styles: {} };
	const base = 'https://huggingface.co/Supertone/supertonic-3/resolve/' + revision + '/';
	for (const [name, [size, hash]] of Object.entries(files)) {
		await ensureFile(join(dir, name), size, hash, download && (() =>
			fetch(base + name, { signal: AbortSignal.timeout(240000) })));
	}
	for (const name of Object.keys(files)) {
		const path = join(dir, name);
		const { ext, name: key } = parse(name);
		if (ext === '.onnx') {
			model.engines[key] = await ort.InferenceSession.create(path, {
				executionProviders: ['cpu'], executionMode: 'sequential', intraOpNumThreads: 1, interOpNumThreads: 1,
			});
		} else {
			const data = JSON.parse(await readFile(path, 'utf8'));
			if (key === 'tts') model.config = data;
			else if (key === 'unicode_indexer') model.index = data;
			else model.styles[key] = data;
		}
	}
	const speak = synthesizer(model);
	await speak('knight', 'Готов.');
	return speak;
}

export const steps = 4;

const scalar = n => new ort.Tensor('float32', Float32Array.of(n), [1]);
const mask = n => new ort.Tensor('float32', new Float32Array(n).fill(1), [1, 1, n]);
const style = v => new ort.Tensor('float32', Float32Array.from(v.data.flat(Infinity)), v.dims);

function noise(dim, count) {
	const data = new Float32Array(dim * count);
	// A fixed Gaussian seed makes short takes repeatable without retaining chat or PCM.
	let seed = 81;
	const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 1) / 4294967297;
	for (let i = 0; i < data.length; i++) data[i] = Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
	return new ort.Tensor('float32', data, [1, dim, count]);
}

export function synthesizer({ engines, config, index, styles }) {
	const infer = async (engine, feeds) => (await engine.run(feeds))[engine.outputNames[0]];
	const { ae, ttl } = config;
	const f = ttl.chunk_compress_factor;
	for (const voice of Object.values(styles)) {
		voice.style_dp = style(voice.style_dp);
		voice.style_ttl = style(voice.style_ttl);
	}
	return async (hero, text) => {
		const [id, speed] = profiles[hero];
		const { style_dp, style_ttl } = styles[id];
		const chars = Array.from(normalize(text), ch => {
			const code = index[ch.codePointAt(0)];
			return BigInt(code >= 0 ? code : index[32]);
		});
		const text_ids = new ort.Tensor('int64', BigInt64Array.from(chars), [1, chars.length]);
		const text_mask = mask(chars.length);
		const duration = await infer(engines.duration_predictor, { text_ids, text_mask, style_dp });
		const length = Math.floor(ae.sample_rate * duration.data[0] / speed);
		if (!(length > 0 && length <= ae.sample_rate * 30)) throw Error('duration');
		const text_emb = await infer(engines.text_encoder, { text_ids, text_mask, style_ttl });
		const chunks = Math.ceil(length / (f * ae.base_chunk_size));
		let latent = noise(f * ttl.latent_dim, chunks);
		const inputs = { text_emb, text_mask, style_ttl, latent_mask: mask(chunks), total_step: scalar(steps) };
		for (let i = 0; i < steps; i++) {
			latent = await infer(engines.vector_estimator, { ...inputs, noisy_latent: latent, current_step: scalar(i) });
		}
		const output = await infer(engines.vocoder, { latent });
		return finish(output.data.subarray(0, length), id);
	};
}
