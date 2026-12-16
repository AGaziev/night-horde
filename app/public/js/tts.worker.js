import * as ort from '/ort/ort.wasm.min.mjs';
import { profiles } from './speech.js';
import { loadModel, normalize, finish } from './speech-model.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = location.origin + '/ort/';
const steps = 4;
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

function synthesizer({ engines, config, index, styles }) {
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

try {
	const model = await loadModel(ort, progress => postMessage({ progress }));
	const speak = synthesizer(model);
	await speak('knight', 'Готов.');
	self.onmessage = async ({ data }) => {
		try {
			const pcm = await speak(data.hero, data.text);
			postMessage({ pcm }, [pcm.buffer]);
		} catch { postMessage({ error: 'ошибка синтеза' }); }
	};
	postMessage({ ready: true });
} catch (e) {
	postMessage({ error: e.name === 'QuotaExceededError' ? 'недостаточно места' : 'не удалось загрузить и проверить модель' });
}
