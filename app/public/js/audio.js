// Procedural sound: synthesized effects and adaptive music on the Web Audio API. No audio files.
import { ENEMIES, ENEMY_TYPES, PROJECTILE_KINDS, breakableAt, EVENT_INDEX } from '/shared/content.js';

const STORE_KEY = 'nh.audio';
const DEFAULTS = { muted: false, music: 0.55, sfx: 0.8 };

// Hearing range around the own hero: full volume up to HEAR_FULL, silent beyond HEAR_MAX.
const HEAR_FULL = 380;
const HEAR_MAX = 1050;
const PAN_SPAN = 650;
const MIN_AUDIBLE = 0.05;
const MAX_VOICES = 32;
const LOOKAHEAD = 0.3;
const MAX_SHOT_DELAY = 0.35;

// Rate limits per sound: at most `max` starts within `win` seconds.
const LIMITS = {
	hit: [0.05, 2], crit: [0.06, 2], die: [0.05, 3], bigdie: [0.12, 2],
	bolt: [0.05, 2], knife: [0.05, 2], sickle: [0.08, 2], icedisc: [0.08, 2], spear: [0.08, 2],
	slash: [0.06, 1], tslash: [0.1, 1], zap: [0.07, 2], thunder: [0.25, 1],
	boom: [0.06, 3], lob: [0.08, 2], orb: [0.2, 2], eshot: [0.08, 2], warn: [0.1, 2],
	frost: [0.2, 2], shard: [0.05, 2], snap: [0.08, 2], wire: [0.2, 1], wirecut: [0.12, 1], brk: [0.08, 2], blink: [0.1, 2],
	gem: [0.045, 1], puddle: [0.12, 2], hurt: [0.14, 1], chat: [0.4, 1], chorus: [10, 1], default: [0.05, 2],
};
// Sounds that must play even when the voice pool is full.
const PRIORITY = new Set(['hurt', 'down', 'up', 'lvl', 'pick', 'boss', 'chest', 'duo', 'inv', 'item', 'open', 'elite', 'ui', 'sting', 'bigdie', 'peakw', 'peak', 'dawn', 'legend', 'evt', 'evte', 'altar', 'finw', 'absorb', 'finph', 'lorddie', 'lcue', 'lcrash', 'ltrapped']);

// #715: speech steps back to HUSH_LEVEL for this many seconds under an event the player must not miss.
// Bound to events, not to sound keys: weapons borrow the same sounds.
const HUSH = { down: 1.1, lcue: 0.9, ltrapped: 0.5, boss: 1.4, finw: 1.4, peakw: 1.4, evt: 0.9 };
const HUSH_LEVEL = 0.5;

const PENTA = [0, 3, 5, 7, 10]; // minor pentatonic steps
const MAX_PARTIAL = 20000; // Hz: the top of hearing, below Nyquist at 44.1 and 48 kHz
const GOLD_EVENT = EVENT_INDEX.gold;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);

// 8-bar loop in D minor: Dm | Bb | Gm | A | Dm | F | Gm | A.
const BARS = [
	{ root: 38, pad: [50, 53, 57] },
	{ root: 34, pad: [50, 53, 58] },
	{ root: 31, pad: [50, 55, 58] },
	{ root: 33, pad: [49, 52, 57] },
	{ root: 38, pad: [50, 53, 57] },
	{ root: 41, pad: [48, 53, 57] },
	{ root: 31, pad: [50, 55, 58] },
	{ root: 33, pad: [49, 52, 57] },
];
// Melody per bar: [step (16ths), midi, length in steps].
const MELODY = [
	[[0, 69, 4], [4, 72, 2], [6, 74, 2], [8, 77, 6], [14, 76, 2]],
	[[0, 74, 6], [6, 72, 2], [8, 70, 4], [12, 69, 4]],
	[[0, 67, 4], [4, 70, 4], [8, 74, 4], [12, 72, 2], [14, 70, 2]],
	[[0, 69, 8], [8, 73, 4], [12, 76, 4]],
	[[0, 77, 4], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 74, 4]],
	[[0, 72, 4], [4, 69, 4], [8, 72, 4], [12, 77, 4]],
	[[0, 79, 4], [4, 77, 2], [6, 74, 2], [8, 70, 4], [12, 74, 4]],
	[[0, 73, 6], [6, 76, 2], [8, 74, 8]],
];
const BPM = 84;
const STEP = 60 / BPM / 4;

function loadSettings() {
	try {
		const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
		if (v && typeof v === 'object') {
			return {
				muted: !!v.muted,
				music: clamp(Number.isFinite(+v.music) ? +v.music : DEFAULTS.music, 0, 1),
				sfx: clamp(Number.isFinite(+v.sfx) ? +v.sfx : DEFAULTS.sfx, 0, 1),
			};
		}
	} catch { /* storage blocked or corrupt */ }
	return { ...DEFAULTS };
}

export class Sound {
	constructor() {
		this.ctx = null;
		this.settings = loadSettings();
		this.onChange = () => {};
		this.voiceEnds = [];
		this.rate = new Map();
		this.stats = { sfx: 0, music: 0, dropped: 0, limited: 0 };
		this.mode = 'menu';
		this.intensity = 0.1;
		this.target = 0.1;
		this.gemStreak = 0;
		this.gemLast = 0;
		this.prevSnap = null;
		this.failed = 0;
		this.tmp = { x: 0, y: 0 };
		const unlock = () => this.unlock();
		for (const t of ['pointerdown', 'touchend', 'keydown', 'click']) addEventListener(t, unlock, { capture: true, passive: true });
		document.addEventListener('visibilitychange', () => {
			if (!this.ctx) return;
			if (document.hidden) this.ctx.suspend().catch(() => {});
			else this.ctx.resume().catch(() => {});
		});
	}

	// --- Setup ---

	unlock() {
		if (!this.ctx) {
			const AC = window.AudioContext || window.webkitAudioContext;
			if (!AC) return;
			try {
				this.ctx = new AC({ latencyHint: 'interactive' });
			} catch {
				return;
			}
			this.build();
		}
		if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
	}

	build() {
		const c = this.ctx;
		this.master = c.createGain();
		this.master.gain.value = this.settings.muted ? 0 : 1;
		const comp = c.createDynamicsCompressor();
		comp.threshold.value = -16;
		comp.knee.value = 10;
		comp.ratio.value = 5;
		comp.attack.value = 0.004;
		comp.release.value = 0.2;
		const limit = c.createDynamicsCompressor();
		limit.threshold.value = -3;
		limit.knee.value = 0;
		limit.ratio.value = 20;
		limit.attack.value = 0.001;
		limit.release.value = 0.08;
		this.out = c.createGain();
		this.out.gain.value = 0.92;
		this.analyser = c.createAnalyser();
		this.analyser.fftSize = 2048;
		this.master.connect(comp).connect(limit).connect(this.out);
		this.out.connect(this.analyser);
		this.out.connect(c.destination);

		this.sfxBus = c.createGain();
		this.musicBus = c.createGain();
		this.sfxBus.connect(this.master);
		this.musicBus.connect(this.master);
		this.applyVolumes();

		// One shared reverb tail for music and the big moments.
		this.verb = c.createConvolver();
		this.verb.buffer = this.impulse(2.4);
		this.verbOut = c.createGain();
		this.verbOut.gain.value = 0.55;
		this.verb.connect(this.verbOut).connect(this.master);
		this.musicVerb = c.createGain();
		this.musicVerb.gain.value = 0.4;
		this.musicVerb.connect(this.verb);
		this.sfxVerb = c.createGain();
		this.sfxVerb.gain.value = 0.35;
		this.sfxVerb.connect(this.verb);
		// Music verb send is scaled by the music volume, sfx send by the effects volume.
		this.musicVerbVol = c.createGain();
		this.sfxVerbVol = c.createGain();
		this.musicVerbVol.connect(this.musicVerb);
		this.sfxVerbVol.connect(this.sfxVerb);
		this.applyVolumes();

		this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
		const d = this.noise.getChannelData(0);
		for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

		this.music = new Music(this);
		this.music.setMode(this.mode);
		this.timer = setInterval(() => this.music.schedule(), 50);
	}

	impulse(sec) {
		const c = this.ctx;
		const n = Math.floor(c.sampleRate * sec);
		const b = c.createBuffer(2, n, c.sampleRate);
		for (let ch = 0; ch < 2; ch++) {
			const d = b.getChannelData(ch);
			for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
		}
		return b;
	}

	// --- Settings ---

	applyVolumes() {
		if (!this.ctx) return;
		const t = this.ctx.currentTime;
		const s = this.settings;
		this.master.gain.setTargetAtTime(s.muted ? 0 : 1, t, 0.04);
		this.sfxBus.gain.setTargetAtTime(s.sfx * 0.9, t, 0.05);
		this.musicBus.gain.setTargetAtTime(s.music * 0.7, t, 0.15);
		if (this.musicVerbVol) {
			this.musicVerbVol.gain.setTargetAtTime(s.music * 0.7, t, 0.15);
			this.sfxVerbVol.gain.setTargetAtTime(s.sfx * 0.9, t, 0.05);
		}
	}

	save() {
		try { localStorage.setItem(STORE_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
		this.onChange(this.settings);
	}

	setMuted(v) {
		this.settings.muted = !!v;
		this.applyVolumes();
		this.save();
	}

	toggleMute() {
		this.unlock();
		this.setMuted(!this.settings.muted);
		if (!this.settings.muted) this.ui();
	}

	setVolume(kind, v) {
		if (kind !== 'music' && kind !== 'sfx') return;
		this.settings[kind] = clamp(+v || 0, 0, 1);
		if (this.settings[kind] > 0 && this.settings.muted) this.settings.muted = false;
		this.applyVolumes();
		this.save();
	}

	ready() {
		return this.ctx && this.ctx.state === 'running' && !this.settings.muted;
	}

	// Speech has no reverb tail and does not compete with warning effects for voices.
	playSpeech(pcm, pos, end, delay = 0) {
		const c = this.ctx;
		const sources = new Set(), gain = c.createGain(), pan = c.createStereoPanner();
		// Position updates and the warning envelope must never overwrite one another.
		const duck = c.createGain(), hush = c.createGain();
		gain.connect(duck).connect(hush).connect(pan).connect(this.master);
		gain.gain.value = pos.vol * .65;
		pan.pan.value = pos.pan;
		const start = c.currentTime + delay;
		const speech = this.speech = { start, until: start, level: gain.gain, duck: duck.gain, hush: hush.gain };
		if (this.hushUntil > start) {
			hush.gain.value = HUSH_LEVEL;
			hush.gain.setTargetAtTime(1, this.hushUntil, .08);
		}
		const release = () => {
			if (this.speech === speech) this.speech = null;
			if (speech.cue && c.currentTime < speech.cue.until) {
				const { gain, base } = speech.cue;
				const now = c.currentTime;
				const current = gain.value;
				gain.cancelScheduledValues(now);
				gain.setValueAtTime(current, now);
				gain.linearRampToValueAtTime(base, now + .012);
			}
		};
		// Schedule adjacent PCM on one clock and one spatial/ducking path. The
		// event loop may deliver onended long after the next block has started.
		const append = samples => {
			const source = c.createBufferSource();
			const buffer = c.createBuffer(1, samples.length, 44100);
			buffer.copyToChannel(samples, 0);
			source.buffer = buffer;
			source.connect(gain);
			sources.add(source);
			source.onended = () => {
				sources.delete(source);
				if (!sources.size) { release(); end(); }
			};
			const at = Math.max(speech.until, c.currentTime);
			source.start(at);
			speech.until = at + buffer.duration;
		};
		append(pcm);
		return {
			append,
			update(p) {
				gain.gain.setTargetAtTime(p.vol * .65, c.currentTime, .012);
				pan.pan.setTargetAtTime(p.pan, c.currentTime, .012);
			},
			stop() {
				for (const source of sources) {
					source.onended = null;
					source.stop();
				}
				sources.clear();
				release();
				pan.disconnect();
			},
		};
	}

	// Apart from the warning envelope: both may run at once. Overlapping cues hold speech down until the last one ends.
	hushSpeech(event, t) {
		this.hushUntil = Math.max(this.hushUntil || 0, t + HUSH[event]);
		const hush = this.speech?.hush;
		if (!hush) return;
		hush.cancelScheduledValues(t);
		hush.setTargetAtTime(HUSH_LEVEL, t, .02);
		hush.setTargetAtTime(1, this.hushUntil, .08);
	}

	// Called only after spatial attenuation, mute, SFX and voice limits accepted this warn.
	mixWarning({ t, out }) {
		const speech = this.speech;
		if (!speech || t < speech.start || t >= speech.until) return;
		const depth = Math.min(1, speech.level.value / .65, this.settings.sfx / .8);
		if (depth <= 0) return;

		// One envelope per burst. Leave simultaneous effects at their usual volume.
		if (speech.cue && t < speech.cue.until) return;
		const duck = speech.duck;
		duck.setValueAtTime(1, t);
		duck.linearRampToValueAtTime(1 - .66 * depth, t + .009);
		duck.linearRampToValueAtTime(1 - .66 * depth, t + .075);
		duck.linearRampToValueAtTime(1, t + .21);

		const gain = out.gain, base = gain.value;
		const peak = base * (1 + 4 * depth);
		gain.setValueAtTime(base, t);
		gain.linearRampToValueAtTime(peak, t + .005);
		gain.linearRampToValueAtTime(peak, t + .075);
		gain.linearRampToValueAtTime(base, t + .16);
		speech.cue = { gain, base, until: t + .21 };
		return depth;
	}

	// --- Voice management ---

	activeVoices(now) {
		const a = this.voiceEnds;
		let j = 0;
		for (let i = 0; i < a.length; i++) if (a[i] > now) a[j++] = a[i];
		a.length = j;
		return j;
	}

	// Returns {t, out} to build a voice into, or null when the sound is skipped.
	voice(key, vol, pan, delay, dur) {
		if (!this.ready() || this.settings.sfx <= 0) return null;
		if (vol < MIN_AUDIBLE) return null;
		const c = this.ctx;
		const now = c.currentTime;
		const [win, max] = LIMITS[key] || LIMITS.default;
		let r = this.rate.get(key);
		if (!r) this.rate.set(key, (r = { start: -1, n: 0 }));
		if (now - r.start > win) {
			r.start = now;
			r.n = 0;
		}
		if (r.n >= max) {
			this.stats.limited++;
			return null;
		}
		if (!PRIORITY.has(key) && this.activeVoices(now) >= MAX_VOICES) {
			this.stats.dropped++;
			return null;
		}
		r.n++;
		const t = now + 0.005 + (delay > 0 ? delay : 0);
		this.voiceEnds.push(t + dur);
		this.stats.sfx++;
		const g = c.createGain();
		g.gain.value = vol;
		if (pan) {
			const p = c.createStereoPanner();
			p.pan.value = pan;
			g.connect(p).connect(this.sfxBus);
		} else {
			g.connect(this.sfxBus);
		}
		return { t, out: g };
	}

	// Volume and pan of a world position relative to the own hero. `max` — where the sound fades out.
	spatial(game, x, y, max = HEAR_MAX) {
		const lx = game?.local?.x ?? x, ly = game?.local?.y ?? y;
		const dx = x - lx, d = Math.hypot(dx, y - ly);
		const k = d <= HEAR_FULL ? 1 : d >= max ? 0 : 1 - (d - HEAR_FULL) / (max - HEAR_FULL);
		this.sp = this.sp || { vol: 0, pan: 0 };
		this.sp.vol = k * k;
		this.sp.pan = clamp(dx / PAN_SPAN, -0.8, 0.8);
		return this.sp;
	}

	at(key, game, x, y, vol, delay, dur) {
		const s = this.spatial(game, x, y);
		return this.voice(key, vol * s.vol, s.pan, delay, dur);
	}

	atPlayer(key, game, pid, vol, dur, otherVol = 0.45) {
		if (pid === game.me) return this.voice(key, vol, 0, 0, dur);
		const pt = game.playerPos(pid, this.tmp);
		if (!pt) return null;
		return this.at(key, game, pt.x, pt.y, vol * otherVol, 0, dur);
	}

	// --- Synth primitives (all scheduled at absolute time t into dest) ---

	tone(dest, t, type, f0, f1, dur, vol, attack = 0.004, hold = 0) {
		const c = this.ctx;
		const o = c.createOscillator();
		o.type = type;
		o.frequency.setValueAtTime(f0, t);
		if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
		const g = c.createGain();
		g.gain.setValueAtTime(0.0001, t);
		g.gain.linearRampToValueAtTime(vol, t + attack);
		if (hold) g.gain.setValueAtTime(vol, t + attack + hold);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		o.connect(g).connect(dest);
		o.start(t);
		o.stop(t + dur + 0.03);
		return o;
	}

	hiss(dest, t, filter, f0, f1, q, dur, vol, attack = 0.003) {
		const c = this.ctx;
		const s = c.createBufferSource();
		s.buffer = this.noise;
		const f = c.createBiquadFilter();
		f.type = filter;
		f.Q.value = q;
		f.frequency.setValueAtTime(f0, t);
		if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
		const g = c.createGain();
		g.gain.setValueAtTime(0.0001, t);
		g.gain.linearRampToValueAtTime(vol, t + attack);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		s.connect(f).connect(g).connect(dest);
		s.start(t, Math.random() * 1.5, dur + 0.05);
	}

	bell(dest, t, midi, dur, vol) {
		const f = mtof(midi);
		this.tone(dest, t, 'sine', f, 0, dur, vol, 0.003);
		// #198: overtones above MAX_PARTIAL are dropped — inaudible, and past Nyquist the browser warns on every run
		// (the gold gem streak reaches note 120: its third partial was 25 199,8 Hz).
		if (f * 2 <= MAX_PARTIAL) this.tone(dest, t, 'triangle', f * 2, 0, dur * 0.45, vol * 0.35, 0.002);
		if (f * 3.01 <= MAX_PARTIAL) this.tone(dest, t, 'sine', f * 3.01, 0, dur * 0.25, vol * 0.12, 0.002);
	}

	thump(dest, t, f0, f1, dur, vol) {
		this.tone(dest, t, 'sine', f0, f1, dur, vol, 0.003);
	}

	send(v, amount) {
		const s = this.ctx.createGain();
		s.gain.value = amount;
		v.out.connect(s).connect(this.sfxVerbVol);
	}

	// --- Game hooks (a sound failure must never break the frame) ---

	shot(ev, game) {
		if (!this.ready()) return;
		try { this.playShot(ev, game); } catch (err) { this.fail(err); }
	}

	fx(ev, game) {
		if (!this.ready()) return;
		try { this.playFx(ev, game); } catch (err) { this.fail(err); }
	}

	snapshot(game) {
		try { this.readSnapshot(game); } catch (err) { this.fail(err); }
	}

	fail(err) {
		if (this.failed++ < 3) console.warn('sound:', err);
	}


	// Projectile-like events arrive ahead of the render clock: schedule them for when they appear.
	playShot(ev, game) {
		const vt = game.view?.tm || 0;
		const lead = (st) => (vt > 0 ? clamp(st - vt, 0, MAX_SHOT_DELAY) : 0);
		let v;
		switch (ev[0]) {
			case 'shot': {
				const kind = PROJECTILE_KINDS[ev[2] | 0] || 'bolt';
				const x = +ev[3], y = +ev[4], d = lead(+ev[9] || 0);
				if (kind === 'bolt') {
					if (!(v = this.at('bolt', game, x, y, 0.16, d, 0.14))) return;
					const p = rnd(-80, 80);
					this.tone(v.out, v.t, 'sine', 1500 + p, 620 + p, 0.11, 0.7);
					this.tone(v.out, v.t, 'triangle', 2600 + p, 1300, 0.05, 0.25);
				} else if (kind === 'knife') {
					if (!(v = this.at('knife', game, x, y, 0.2, d, 0.09))) return;
					this.hiss(v.out, v.t, 'bandpass', 3800, 7000, 1.4, 0.07, 0.9);
					this.tone(v.out, v.t, 'square', 1100, 500, 0.02, 0.08);
				} else if (kind === 'sickle') {
					if (!(v = this.at('sickle', game, x, y, 0.2, d, 0.32))) return;
					this.hiss(v.out, v.t, 'bandpass', 700, 2400, 3, 0.3, 0.9, 0.04);
					this.tone(v.out, v.t, 'triangle', 420, 640, 0.25, 0.12, 0.05);
				} else if (kind === 'spear') {
					if (!(v = this.at('spear', game, x, y, 0.2, d, 0.16))) return;
					this.hiss(v.out, v.t, 'bandpass', 1600, 700, 2, 0.12, 0.9, 0.006);
					this.tone(v.out, v.t, 'triangle', 240, 120, 0.1, 0.35);
				} else {
					if (!(v = this.at('icedisc', game, x, y, 0.13, d, 0.35))) return;
					this.tone(v.out, v.t, 'sine', 2350, 2200, 0.3, 0.5);
					this.tone(v.out, v.t, 'sine', 3520, 3400, 0.2, 0.25);
					this.hiss(v.out, v.t, 'highpass', 6000, 6000, 0.7, 0.12, 0.25);
				}
				break;
			}
			case 'eshot':
				if (!(v = this.at('eshot', game, +ev[2], +ev[3], 0.13, lead(+ev[7] || 0), 0.12))) return;
				this.hiss(v.out, v.t, 'bandpass', 1300, 600, 2, 0.08, 0.6);
				this.tone(v.out, v.t, 'sine', 320, 180, 0.1, 0.4);
				break;
			case 'lob':
				if (!(v = this.at('lob', game, +ev[2], +ev[3], 0.12, lead(+ev[7] || 0), 0.12))) return;
				this.tone(v.out, v.t, 'triangle', 260, 520, 0.1, 0.6);
				this.hiss(v.out, v.t, 'bandpass', 1500, 2500, 1.5, 0.08, 0.3);
				break;
			case 'orb':
				if (!(v = this.at('orb', game, +ev[2], +ev[3], 0.16, lead(+ev[8] || 0), 0.6))) return;
				this.tone(v.out, v.t, 'sawtooth', 110, 165, 0.55, 0.12, 0.08);
				this.tone(v.out, v.t, 'sine', 330, 495, 0.55, 0.4, 0.08);
				this.hiss(v.out, v.t, 'highpass', 4000, 4000, 0.7, 0.3, 0.3);
				break;
		}
	}

	// #751. What the storm caller's cloud, long lightning and thunder stone sound like. The big blows come as `boom`.
	storm(ev, game) {
		const [, pid, kind, x, y, power = 0] = ev;
		let v;
		if (kind === 26 || kind === 71) return this.playFx(['zap', x, y, ev[6], ev[7]], game);
		if (kind === 70) { // the cloud is off: a growl that goes up
			if (!(v = this.atPlayer('cloud', game, pid, .3, .5))) return;
			this.hiss(v.out, v.t, 'lowpass', 300, 1500, .8, .42, .9, .05);
			this.tone(v.out, v.t, 'sawtooth', 70, 190, .38, .3, .04);
		} else if (kind === 78) { // the current goes on humming
			if (!(v = this.atPlayer('hum', game, pid, .16, .5))) return;
			this.tone(v.out, v.t, 'sawtooth', 100, 125, .45, .35, .03);
			this.hiss(v.out, v.t, 'highpass', 2600, 4200, .8, .4, .45, .02);
		} else if (kind === 74) { // and tears, the louder the longer it was held
			if (!(v = this.atPlayer('snap', game, pid, .2 + .1 * Math.min(1.6, power / 100), .45))) return;
			this.hiss(v.out, v.t, 'highpass', 1800, 5200, .7, .22, 1);
			this.thump(v.out, v.t, 170, 50, .26, .8);
			this.tone(v.out, v.t, 'square', 900, 110, .12, .2);
		} else if (kind === 75) { // the stone is in the ground
			if (!(v = this.at('stone', game, x, y, .16, 0, .3))) return;
			this.thump(v.out, v.t, 190, 70, .16, .7);
			this.tone(v.out, v.t + .03, 'sine', 1500, 1180, .24, .3);
		} else if (kind === 76) { // touched: it rings upwards, higher with every next one
			if (!(v = this.at('touch', game, x, y, .2, 0, .7))) return;
			const f = 520 * (1 + .25 * (power - 1));
			this.tone(v.out, v.t, 'triangle', f, f * 2.1, .5, .6, .02);
			this.hiss(v.out, v.t + .1, 'highpass', 2500, 6000, .8, .55, .35, .3);
		}
	}

	playFx(ev, game) {
		let v;
		switch (ev[0]) {
			case 'living': {
				if (game.ruleset !== 'living' || ev[1] !== game.me || (ev[11] & 1)) return;
				const kind = ev[2];
				const start = {wave:580, storm:960, spark:830, flask:380, hammer:165, blast:110, arc:280,
					line:690, return:425, thrust:540, knife:1100, beam:790, thunder:145, impact:260, aftershock:85}[kind];
				if (!start) return;
				if (!(v = this.at('living', game, ev[3], ev[4], .095, 0, .13))) return;
				this.tone(v.out,v.t,'triangle',start,kind === 'return' ? 940 : start * .46,kind === 'beam' ? .19 : .115,.72);
				if (['arc','blast','thunder','impact'].includes(kind)) this.hiss(v.out,v.t,'highpass',2100,1400,.65,.08,.28);
				return;
			}
			case 'campfire':
				if (!(v = this.at('campfire', game, ev[1], ev[2], .12, 0, .8))) return;
				for (const offset of [0, .08, .23]) this.hiss(v.out, v.t + offset, 'highpass', 2400, 0, 2, .045, .25);
				return;
			case 'hit': {
				const crit = ev[4] === 1;
				if (crit) {
					const mine = ev[5] === game.me;
					if (!(v = this.at('crit', game, +ev[1], +ev[2], mine ? 0.16 : 0.08, 0, 0.12))) return;
					this.tone(v.out, v.t, 'sine', 1250, 950, 0.1, 0.8);
					this.tone(v.out, v.t, 'triangle', 2500, 1900, 0.05, 0.3);
				} else {
					if (!(v = this.at('hit', game, +ev[1], +ev[2], 0.1, 0, 0.06))) return;
					this.tone(v.out, v.t, 'triangle', rnd(420, 520), 230, 0.045, 0.8);
					this.hiss(v.out, v.t, 'highpass', 2500, 2500, 0.7, 0.025, 0.4);
				}
				break;
			}
			case 'die': {
				const def = ENEMIES[ENEMY_TYPES[ev[3]]] || ENEMIES.bat;
				const r = def.r || 12;
				if (def.boss) {
					if (!(v = this.voice('bigdie', 0.5, 0, 0, 2.5))) return;
					this.thump(v.out, v.t, 120, 32, 1.4, 0.9);
					this.hiss(v.out, v.t, 'lowpass', 1800, 120, 0.8, 1.6, 0.6);
					this.bell(v.out, v.t + 0.25, 62, 2.2, 0.3);
					this.bell(v.out, v.t + 0.25, 69, 2.2, 0.2);
					this.send(v, 0.6);
					return;
				}
				if (!(v = this.at('die', game, +ev[1], +ev[2], r > 15 ? 0.17 : 0.12, 0, 0.18))) return;
				const f = clamp(520 * (12 / r), 140, 700) * rnd(0.92, 1.08);
				this.tone(v.out, v.t, 'sine', f, f * 0.45, 0.13, 0.7);
				this.hiss(v.out, v.t, 'bandpass', f * 2.5, f, 1.2, 0.1, 0.4);
				break;
			}
			case 'forgefx': // #699: the storm cloud strikes instead of the staff, the sound is the same
				if (game.meta(ev[1])?.hero === 'stormcaller') this.storm(ev, game);
				break;
			case 'zap':
				if (!(v = this.at('zap', game, +ev[3], +ev[4], 0.15, 0, 0.14))) return;
				this.hiss(v.out, v.t, 'highpass', 2200, 3500, 0.8, 0.08, 0.8);
				this.tone(v.out, v.t, 'square', 140, 60, 0.12, 0.12);
				this.tone(v.out, v.t, 'sawtooth', 1900, 700, 0.04, 0.1);
				break;
			case 'arc': // blade arc (#149): steel swing, or the thunder one of Громовой разрез (kind 1, 2 — the 3rd swing)
				if ((ev[7] | 0) === 0) {
					if (!(v = this.atPlayer('slash', game, ev[1], 0.2, 0.2, 0.55))) return;
					this.hiss(v.out, v.t, 'bandpass', 2000, 450, 1.3, 0.17, 0.9, 0.01);
					this.tone(v.out, v.t, 'triangle', 330, 140, 0.09, 0.15);
					break;
				}
				if (!(v = this.atPlayer('tslash', game, ev[1], 0.22, 0.35, 0.55))) return;
				this.hiss(v.out, v.t, 'bandpass', 2200, 400, 1.2, 0.2, 0.8, 0.01);
				this.hiss(v.out, v.t + 0.05, 'highpass', 3000, 5000, 0.7, 0.12, 0.5);
				if (ev[7] === 2) this.thump(v.out, v.t, 90, 40, 0.3, 0.6);
				break;
			case 'tfan':
				if (!(v = this.atPlayer('thunder', game, ev[1], 0.3, 1, 0.5))) return;
				this.hiss(v.out, v.t, 'lowpass', 1400, 120, 0.7, 0.9, 0.8, 0.01);
				this.hiss(v.out, v.t, 'highpass', 3000, 3000, 0.7, 0.15, 0.5);
				this.thump(v.out, v.t, 70, 35, 0.6, 0.6);
				this.send(v, 0.3);
				break;
			case 'boom': {
				const kind = ev[4] | 0, x = +ev[1], y = +ev[2];
				if (!(v = this.at('boom', game, x, y, kind === 0 ? 0.24 : 0.3, 0, 0.7))) return;
				const o = v.out, t = v.t;
				if (kind === 1) { // bloater: wet burst
					this.thump(o, t, 200, 55, 0.3, 0.8);
					this.hiss(o, t, 'bandpass', 500, 250, 2, 0.25, 0.6);
				} else if (kind === 3) { // ball lightning
					this.thump(o, t, 130, 45, 0.35, 0.7);
					this.hiss(o, t, 'highpass', 2500, 5000, 0.7, 0.3, 0.6);
				} else if (kind === 4) { // ice grenade
					this.thump(o, t, 110, 50, 0.25, 0.5);
					for (let i = 0; i < 3; i++) this.tone(o, t + i * 0.03, 'sine', rnd(2400, 3800), 0, 0.25, 0.25);
				} else if (kind === 6) { // molotov
					this.hiss(o, t, 'bandpass', 500, 1600, 0.9, 0.55, 0.7, 0.03);
					this.thump(o, t, 120, 50, 0.25, 0.5);
				} else { // petard, volatile elite, mine
					const big = kind !== 0;
					this.thump(o, t, big ? 130 : 160, 42, big ? 0.4 : 0.28, 0.9);
					this.hiss(o, t, 'lowpass', 2600, 180, 0.7, big ? 0.5 : 0.35, 0.8);
				}
				break;
			}
			case 'warn': {
				if (!(v = this.at('warn', game, +ev[1], +ev[2], 0.08, 0, 0.35))) return;
				const depth = this.mixWarning(v) ?? 0;
				this.hiss(v.out, v.t, 'highpass', 5000, 5000, 0.7, 0.3, 0.5, 0.05);
				// Sustain the pitch through consonants without raising the noise or the entire mix.
				this.tone(v.out, v.t, 'square', 1400, 1400, .03 + .065 * depth, .15 + .125 * depth, .004, .044 * depth);
				break;
			}
			case 'frost':
				if (!(v = this.atPlayer('frost', game, ev[1], 0.16, 0.6, 0.5))) return;
				this.hiss(v.out, v.t, 'highpass', 5000, 8000, 0.7, 0.45, 0.5, 0.03);
				this.tone(v.out, v.t, 'sine', 1760, 1660, 0.5, 0.35);
				this.tone(v.out, v.t + 0.04, 'sine', 2637, 2500, 0.4, 0.25);
				break;
			case 'shard':
				if (!(v = this.at('shard', game, +ev[1], +ev[2], 0.08, 0, 0.12))) return;
				this.tone(v.out, v.t, 'sine', rnd(2800, 3600), 0, 0.1, 0.6);
				break;
			// #231 wave 1: no bass — phones have none.
			case 'hook': // chain clank, then the drag
				if (!(v = this.atPlayer('hook', game, ev[1], 0.16, 0.6, 0.5))) return;
				this.tone(v.out, v.t, 'square', 900, 600, 0.06, 0.25);
				this.hiss(v.out, v.t + 0.02, 'bandpass', 3200, 2400, 2, 0.12, 0.5);
				this.hiss(v.out, v.t + (+ev[3] || 0.3), 'bandpass', 900, 500, 1.2, 0.35, 0.4);
				break;
			case 'statue': // crystallisation: a high ring and crackle, 150 ms
				if (!(v = this.voice('statue', 0.07, 0, 0, 0.18))) return;
				this.tone(v.out, v.t, 'sine', rnd(2600, 3100), 2200, 0.15, 0.5);
				this.hiss(v.out, v.t, 'highpass', 4000, 4000, 0.8, 0.06, 0.4);
				break;
			case 'icesh':
				if (!(v = this.at('icesh', game, +ev[1], +ev[2], 0.1, 0, 0.2))) return;
				this.tone(v.out, v.t, 'triangle', rnd(1800, 2200), 900, 0.12, 0.6);
				this.hiss(v.out, v.t, 'highpass', 3000, 5000, 0.8, 0.1, 0.6);
				break;
			case 'dashcut': // a whoosh and flare, then a heavy swing
				if (!(v = this.atPlayer('dashcut', game, ev[1], 0.22, 0.4, 0.5))) return;
				this.hiss(v.out, v.t, 'bandpass', 600, 2400, 1.1, 0.25, 0.9, 0.01);
				this.tone(v.out, v.t + 0.12, 'triangle', 320, 140, 0.15, 0.3);
				break;
			case 'rodin': // the arc tightens: a short buzz, 300–600 Hz
				if (!(v = this.at('rodin', game, +ev[1], +ev[2], 0.08, 0, 0.22))) return;
				this.tone(v.out, v.t, 'sawtooth', 300, 600, 0.2, 0.2);
				break;
			case 'rodnet': // the net strike: Гроза's crackle two semitones higher
				if (!(v = this.atPlayer('rodnet', game, ev[1], 0.14, 0.2, 0.5))) return;
				this.hiss(v.out, v.t, 'highpass', 2470, 3930, 0.8, 0.08, 0.8);
				this.tone(v.out, v.t, 'sawtooth', 2130, 790, 0.04, 0.1);
				break;
			case 'anvil': { // #750: hammer on iron. Every hotter blow is a third higher and longer
				const n = ev[3] | 0;
				if (!(v = this.at('anvil', game, +ev[1], +ev[2], 0.26, 0, 0.7))) return;
				this.hiss(v.out, v.t, 'highpass', 3600, 5200, 0.8, 0.05, 0.6);
				this.thump(v.out, v.t, 150, 55, 0.18, 0.5);
				for (const [m, vol] of [[74, 0.5], [81, 0.3], [86.4, 0.22]]) this.bell(v.out, v.t, m + n * 2, 0.7 + n * 0.12, vol);
				break;
			}
			case 'react':
				// Reaction: a short bright two-note chime (higher for shock reactions).
				if (!(v = this.at('react', game, +ev[2], +ev[3], 0.1, 0, 0.18))) return;
				this.tone(v.out, v.t, 'triangle', ev[1] <= 1 ? 1568 : 1046, 0, 0.12, 0.35);
				this.tone(v.out, v.t + 0.05, 'sine', ev[1] <= 1 ? 2349 : 1568, 0, 0.14, 0.25);
				break;
			case 'thread': // #710: a cord or the string of the flag, already at one point
			case 'wire': {
				// Растяжка: a taut twang when a pair is strung across a pack, a thin zing when the thread cuts.
				const one = ev[0] === 'thread';
				const x = one ? +ev[1] : (+ev[1] + +ev[3]) / 2, y = one ? +ev[2] : (+ev[2] + +ev[4]) / 2;
				if (ev[one ? 3 : 5] === 1) {
					if (!(v = this.at('wirecut', game, x, y, 0.07, 0, 0.08))) return;
					this.tone(v.out, v.t, 'sawtooth', 3200, 2200, 0.05, 0.25);
				} else {
					if (!(v = this.at('wire', game, x, y, 0.12, 0, 0.2))) return;
					this.tone(v.out, v.t, 'triangle', 880, 1320, 0.16, 0.4);
					this.hiss(v.out, v.t, 'bandpass', 4200, 2500, 6, 0.08, 0.4);
				}
				break;
			}
			case 'snap':
				if (!(v = this.at('snap', game, +ev[1], +ev[2], 0.14, 0, 0.1))) return;
				this.tone(v.out, v.t, 'square', 1300, 700, 0.02, 0.3);
				this.hiss(v.out, v.t, 'bandpass', 2500, 1500, 3, 0.06, 0.6);
				break;
			case 'brk': {
				const b = breakableAt(ev[1] | 0, ev[2] | 0);
				if (!b || !(v = this.at('brk', game, b.x, b.y, 0.14, 0, 0.18))) return;
				this.hiss(v.out, v.t, 'bandpass', 900, 500, 2.5, 0.14, 0.8);
				this.tone(v.out, v.t, 'triangle', 190, 90, 0.1, 0.4);
				break;
			}
			case 'blink':
				if (!(v = this.at('blink', game, +ev[1], +ev[2], 0.1, 0, 0.2))) return;
				this.hiss(v.out, v.t, 'bandpass', 3200, 600, 4, 0.16, 0.7);
				break;
			case 'hurt':
				if (ev[1] !== game.me || !(v = this.voice('hurt', 0.32, 0, 0, 0.25))) return;
				this.thump(v.out, v.t, 170, 65, 0.2, 0.9);
				this.hiss(v.out, v.t, 'lowpass', 900, 300, 0.7, 0.12, 0.5);
				break;
			case 'down': {
				if (!(v = this.atPlayer('down', game, ev[1], 0.28, 1.4, 0.6))) return;
				this.hushSpeech('down', v.t);
				const notes = [74, 70, 67, 62];
				notes.forEach((m, i) => this.tone(v.out, v.t + i * 0.16, 'triangle', mtof(m), mtof(m) * 0.98, 0.5, 0.35));
				this.thump(v.out, v.t, 110, 40, 0.5, 0.5);
				this.send(v, 0.5);
				break;
			}
			case 'up': {
				if (!(v = this.atPlayer('up', game, ev[1], 0.24, 1, 0.6))) return;
				[62, 66, 69, 74].forEach((m, i) => this.bell(v.out, v.t + i * 0.09, m, 0.6, 0.35));
				this.send(v, 0.5);
				break;
			}
			case 'lvl': {
				if (game.smithy) return; // shared XP, one short cue from the local reward
				if (ev[1] !== game.me) {
					if (!(v = this.atPlayer('lvl', game, ev[1], 0.1, 0.5, 1))) return;
					this.bell(v.out, v.t, 81, 0.5, 0.5);
					return;
				}
				if (!(v = this.voice('lvl', 0.2, 0, 0, 1.2))) return;
				[62, 65, 69, 74, 77].forEach((m, i) => this.bell(v.out, v.t + i * 0.065, m, 0.7, 0.45));
				this.send(v, 0.5);
				break;
			}
			case 'boss': {
				if (!(v = this.voice('boss', 0.4, 0, 0, 4))) return;
				this.hushSpeech('boss', v.t);
				const o = v.out, t = v.t;
				this.tone(o, t, 'sawtooth', 36.7, 36.7, 3.5, 0.35, 1.2);
				this.tone(o, t, 'sawtooth', 37.2, 36.9, 3.5, 0.3, 1.2);
				this.tone(o, t, 'sine', 73.4, 73.4, 3.2, 0.5, 0.8);
				this.hiss(o, t, 'lowpass', 300, 1200, 0.8, 3, 0.5, 1.5);
				this.thump(o, t + 0.05, 80, 30, 1.5, 0.9);
				this.bell(o, t + 0.05, 50, 3, 0.35);
				this.bell(o, t + 0.05, 56, 3, 0.25); // tritone for menace
				this.send(v, 0.7);
				this.music?.accent(1);
				break;
			}
			case 'chest':
				if (!(v = this.voice('chest', 0.22, 0, 0, 1.6))) return;
				for (let i = 0; i < 9; i++) this.bell(v.out, v.t + i * 0.06, 74 + PENTA[i % 5] + 12 * Math.floor(i / 5), 0.8, 0.35);
				this.send(v, 0.6);
				break;
			case 'open':
				if (!(v = this.at('open', game, +ev[2], +ev[3], 0.2, 0, 1))) return;
				[69, 74, 77, 81].forEach((m, i) => this.bell(v.out, v.t + i * 0.06, m, 0.6, 0.4));
				this.send(v, 0.4);
				break;
			case 'item':
				if (!(v = this.atPlayer('item', game, ev[1], 0.18, 0.6, 0.6))) return;
				this.bell(v.out, v.t, 81, 0.4, 0.5);
				this.bell(v.out, v.t + 0.08, 86, 0.5, 0.45);
				break;
			case 'duo': {
				if (!(v = this.atPlayer('duo', game, ev[1], 0.3, 3, 0.55))) return;
				const c = this.ctx, o = v.out, t = v.t;
				const f = c.createBiquadFilter();
				f.type = 'lowpass';
				f.Q.value = 4;
				f.frequency.setValueAtTime(300, t);
				f.frequency.exponentialRampToValueAtTime(3500, t + 1.2);
				f.frequency.exponentialRampToValueAtTime(900, t + 2.6);
				f.connect(o);
				for (const m of [50, 57, 62, 65, 69, 76]) {
					this.tone(f, t, 'sawtooth', mtof(m), 0, 2.6, 0.13, 0.5);
					this.tone(f, t, 'sawtooth', mtof(m) * 1.004, 0, 2.6, 0.1, 0.5);
				}
				for (let i = 0; i < 8; i++) this.bell(o, t + 0.35 + i * 0.07, 74 + PENTA[i % 5] + 12 * Math.floor(i / 5), 1, 0.25);
				this.hiss(o, t, 'highpass', 6000, 9000, 0.7, 1.5, 0.15, 0.6);
				this.send(v, 0.8);
				this.music?.accent(0.6);
				break;
			}
			case 'inv': {
				if (ev[1] !== game.me || !(v = this.voice('inv', 0.36, 0, 0, 2.2))) return;
				const o = v.out, t = v.t;
				for (let i = 0; i < 4; i++) this.thump(o, t + i * 0.19, 95 - i * 6, 45, 0.35, i === 3 ? 1 : 0.75);
				for (const m of [38, 39, 45]) this.tone(o, t, 'sawtooth', mtof(m), mtof(m + 12), 1.8, 0.12, 1.4);
				this.hiss(o, t, 'bandpass', 300, 2500, 1, 1.8, 0.4, 1.5);
				this.send(v, 0.5);
				this.music?.accent(0.8);
				break;
			}
			// #208 «Полночный вальс»: every strike has its own windup sound (heard before the shape is read).
			case 'lcue': {
				if (!(v = this.at('lcue', game, +ev[2], +ev[3], 0.26, 0, 1.6))) return;
				this.hushSpeech('lcue', v.t);
				const o = v.out, t = v.t, k = ev[1];
				if (k === 'guards') {
					this.tone(o, t, 'sawtooth', mtof(43), mtof(50), 0.32, 0.22, 0.035);
					this.tone(o, t + 0.12, 'triangle', mtof(55), mtof(62), 0.48, 0.32);
				} else if (k === 'shut') {
					this.thump(o, t, 135, 47, 0.19, 0.65);
					this.hiss(o, t, 'bandpass', 3100, 750, 3, 0.16, 0.45, 0.01);
				} else if (k === 'ebb') for (const m of [50, 55, 62]) this.tone(o, t, 'sawtooth', mtof(m), mtof(m + 5), 1.1, 0.06, 0.4); // a rising choir: out
				else if (k === 'flood') for (const m of [62, 57, 50]) this.tone(o, t, 'sawtooth', mtof(m), mtof(m - 7), 1.3, 0.06, 0.5); // a falling breath: in
				else if (k === 'bow') this.hiss(o, t, 'bandpass', 900, 4200, 3, 0.7, 0.35, 0.3); // a blade's whistle
				else if (k === 'slap') { this.thump(o, t, 70, 32, 0.5, 0.5); this.hiss(o, t + 0.05, 'lowpass', 900, 160, 1, 0.6, 0.4, 0.15); } // a heavy swing of the arm
				else if (k === 'fan') { this.hiss(o, t, 'bandpass', 2600, 1400, 5, 0.22, 0.3, 0.01); this.hiss(o, t + 0.14, 'bandpass', 2600, 1400, 5, 0.22, 0.3, 0.01); } // two dry flicks: two fans
				else if (k === 'whirl') { this.hiss(o, t, 'bandpass', 500, 3200, 4, 1.3, 0.25, 0.8); this.tone(o, t, 'triangle', mtof(43), mtof(55), 1.3, 0.1, 0.6); } // a rising spiral
				else if (k === 'pincer') { this.tone(o, t, 'square', 1600, 900, 0.04, 0.2); this.tone(o, t + 0.12, 'square', 1600, 900, 0.04, 0.2); } // a click
				else if (k === 'steps') for (let i = 0; i < 3; i++) this.thump(o, t + i * 0.32, 90, 40, 0.25, 0.7); // three heartbeats
				else if (k === 'midnight') { this.bell(o, t, 45, 2.4, 0.6); this.bell(o, t + 0.05, 52, 2.2, 0.35); this.music?.accent(1); }
				this.send(v, 0.4);
				break;
			}
			case 'rhold':
				if (!(v = this.atPlayer('rhold', game, ev[1], 0.14, 0.17, 0.65))) return;
				this.tone(v.out, v.t, 'triangle', mtof(55), mtof(62), 0.17, 0.32);
				break;
			case 'lopen': // the heart opens: a short bright note
				if (!(v = this.at('lopen', game, +ev[1], +ev[2], 0.22, 0, 1))) return;
				this.bell(v.out, v.t, 79, 0.7, 0.45);
				this.bell(v.out, v.t + 0.07, 86, 0.6, 0.3);
				break;
			case 'ltrapped': // #208 wave 2: the teeth shut — a heavy clank
				if (!(v = this.atPlayer('ltrapped', game, ev[1], 0.3, 1, 0.7))) return;
				if (ev[2]) this.hushSpeech('ltrapped', v.t); // the spearmaiden's palisade has no chain to break
				this.thump(v.out, v.t, 120, 50, 0.3, 0.9);
				this.tone(v.out, v.t, 'square', 1200, 500, 0.08, 0.2);
				break;
			case 'ltrapx': // the chain breaks
				if (!(v = this.atPlayer('ltrapx', game, ev[1], 0.24, 0.8, 0.6))) return;
				this.tone(v.out, v.t, 'square', 1800, 900, 0.06, 0.2);
				this.bell(v.out, v.t + 0.05, 84, 0.4, 0.3);
				break;
			case 'lcrash': // into the wall: a dull gong
				if (!(v = this.at('lcrash', game, +ev[1], +ev[2], 0.32, 0, 2))) return;
				this.thump(v.out, v.t, 70, 30, 1, 1);
				this.bell(v.out, v.t, 40, 1.6, 0.4);
				this.send(v, 0.5);
				break;
			case 'finw': // v21: the finale is announced with the same toll as a peak
			case 'peakw': {
				// Warning toll: three low bells over a rising drone, so the group has time to regroup.
				if (!(v = this.voice(ev[0], 0.32, 0, 0, 3.6))) return;
				this.hushSpeech(ev[0], v.t);
				const o = v.out, t = v.t;
				for (let i = 0; i < 3; i++) this.bell(o, t + i * 0.9, 45, 1.6, 0.5);
				this.tone(o, t, 'sawtooth', mtof(33), mtof(40), 3.4, 0.08, 2.5);
				this.hiss(o, t, 'lowpass', 200, 900, 0.7, 3.2, 0.2, 2.5);
				this.send(v, 0.7);
				break;
			}
			case 'evt': {
				// Event call: two rising bells, lighter than a peak warning.
				if (!(v = this.voice('evt', 0.26, 0, 0, 2))) return;
				this.hushSpeech('evt', v.t);
				this.bell(v.out, v.t, 69, 1.2, 0.45);
				this.bell(v.out, v.t + 0.22, 76, 1.4, 0.45);
				// Golden shade: a quick high sparkle run on top, so it is heard even when the banner is missed.
				if (ev[1] === GOLD_EVENT) for (let i = 0; i < 6; i++) this.bell(v.out, v.t + 0.35 + i * 0.05, 84 + PENTA[i % 5], 0.5, 0.3);
				this.send(v, 0.6);
				break;
			}
			case 'evte':
			case 'altar': {
				if (!(v = this.voice(ev[0], 0.2, 0, 0, 1.4))) return;
				const ok = ev[0] === 'altar' || ev[2] === 1;
				(ok ? [74, 78, 81, 86] : [69, 65]).forEach((m, i) => this.bell(v.out, v.t + i * 0.07, m, 0.7, 0.35));
				this.send(v, 0.4);
				break;
			}
			case 'lorddie': {
				// The Lord falls: a deep drum, then a bright rising run.
				if (!(v = this.voice('lorddie', 0.42, 0, 0, 3))) return;
				this.thump(v.out, v.t, 110, 28, 1.6, 1);
				[72, 76, 79, 84, 88, 91].forEach((m, i) => this.bell(v.out, v.t + 0.5 + i * 0.07, m, 2.2, 0.35));
				this.send(v, 0.9);
				this.music?.accent(1);
				break;
			}
			case 'absorb': // v21: the Lord absorbs the horde — the same heavy hit as a peak start
			case 'finph': // #42: the Lord roars into the next phase of the duel
			case 'peak': {
				if (!(v = this.voice(ev[0], 0.38, 0, 0, 2.6))) return;
				const o = v.out, t = v.t;
				this.thump(o, t, 70, 28, 1.2, 1);
				for (const m of [38, 41, 44]) this.tone(o, t, 'sawtooth', mtof(m + 12), mtof(m), 2.2, 0.1, 0.05);
				this.hiss(o, t, 'bandpass', 2500, 300, 1.2, 1.6, 0.35, 0.02);
				this.send(v, 0.6);
				this.music?.accent(1);
				break;
			}
			case 'dawn': {
				// Sunrise: a whoosh of fire and a bright major chord.
				if (!(v = this.voice('dawn', 0.4, 0, 0, 4))) return;
				const o = v.out, t = v.t;
				this.hiss(o, t, 'highpass', 400, 6000, 0.6, 1.4, 0.5, 0.05);
				this.thump(o, t, 90, 35, 1, 0.8);
				[60, 64, 67, 72, 76, 79].forEach((m, i) => this.bell(o, t + 0.2 + i * 0.08, m, 2.8, 0.35));
				this.send(v, 0.9);
				this.music?.accent(1);
				break;
			}
			case 'elite':
				if (!(v = this.voice('elite', 0.12, 0, 0, 1))) return;
				this.tone(v.out, v.t, 'sine', 659, 640, 0.9, 0.5, 0.15);
				this.tone(v.out, v.t, 'sine', 698, 690, 0.9, 0.5, 0.15);
				this.send(v, 0.5);
				break;
		}
	}

	// #662: a quick pair of bells for shared XP. Only a major change gets
	// the strike and the open chord, so a streak cannot drown out warnings.
	smithy(kind) {
		if (kind === 'pick' || kind === 'auto' || kind === 'skip') return this.card(kind === 'skip' ? 'skip' : 'pick');
		const forge = kind === 'forge', level = kind === 'level';
		const v = this.voice(forge ? 'legend' : 'lvl', forge ? 0.21 : 0.14, 0, 0, forge ? 0.84 : 0.45);
		if (!v) return;
		if (forge) {
			this.thump(v.out, v.t, 225, 85, 0.11, 0.6);
			this.hiss(v.out, v.t, 'bandpass', 2400, 1200, 2, 0.095, 0.28);
		}
		const notes = forge ? [62, 69, 74, 81] : level ? [74, 81] : [69, 74, 81];
		notes.forEach((note, i) => this.bell(v.out, v.t + i * (forge ? 0.074 : 0.048), note, forge ? 0.56 : 0.27, 0.46));
		this.send(v, forge ? 0.45 : 0.2);
	}

	// Level-up card picked / rerolled / skipped.
	card(kind) {
		if (!this.ready()) return;
		const v = this.voice('pick', 0.18, 0, 0, 0.8);
		if (!v) return;
		if (kind === 'reroll') {
			this.hiss(v.out, v.t, 'bandpass', 1200, 3500, 2, 0.18, 0.5);
			this.bell(v.out, v.t + 0.1, 77, 0.3, 0.3);
		} else if (kind === 'skip') {
			this.bell(v.out, v.t, 69, 0.35, 0.4);
			this.bell(v.out, v.t + 0.08, 62, 0.4, 0.35);
		} else if (kind === 'open') {
			this.bell(v.out, v.t, 88, 0.3, 0.3); // the closed hand with an evolution takes keys again
		} else {
			this.bell(v.out, v.t, 81, 0.4, 0.45);
			this.bell(v.out, v.t + 0.07, 86, 0.6, 0.5);
			this.send(v, 0.4);
		}
	}

	// A legendary card in the offer: rising bell arpeggio with a shimmer on top.
	legendary() {
		if (!this.ready()) return;
		const v = this.voice('legend', 0.22, 0, 0, 1.6);
		if (!v) return;
		[76, 79, 83, 88, 91].forEach((m, i) => this.bell(v.out, v.t + i * 0.07, m, 0.9 - i * 0.08, 0.5));
		this.hiss(v.out, v.t + 0.2, 'highpass', 6000, 9000, 1, 1.1, 0.12, 0.3);
		this.tone(v.out, v.t + 0.35, 'triangle', 1568, 1568, 1.0, 0.18, 0.02);
		this.send(v, 0.7);
	}

	// #138: a hat opened — a low bell under a short rising chorus (1.2 s); someone else's hat — one quiet bell.
	hatOpen(own = true) {
		if (!this.ready()) return;
		const v = this.voice('hat', own ? 0.24 : 0.1, 0, 0, own ? 1.4 : 0.8);
		if (!v) return;
		if (own) {
			this.bell(v.out, v.t, 43, 1.2, 0.55);
			[67, 71, 74, 79].forEach((m, i) => this.tone(v.out, v.t + 0.12 + i * 0.09, 'triangle', mtof(m), mtof(m), 0.7 - i * 0.08, 0.12, 0.04));
		} else this.bell(v.out, v.t, 84, 0.6, 0.35);
		this.send(v, 0.6);
	}

	// #144 chat bubbles: a soft two-note blip for a teammate's message (panned to the author, pitch by player), a low
	// «hop» for a shout and a major chord for a chorus. The own message is silent.
	chat(kind, game, pid) {
		if (!this.ready()) return;
		if (kind === 'chorus') {
			const v = this.voice('chorus', 0.16, 0, 0, 1.2);
			if (!v) return;
			[62, 66, 69, 74].forEach((m, i) => this.bell(v.out, v.t + i * 0.05, m, 0.9, 0.4));
			this.send(v, 0.5);
			return;
		}
		const v = this.atPlayer('chat', game, pid, kind === 'shout' ? 0.16 : 0.1, 0.3, 0.8);
		if (!v) return;
		if (kind === 'shout') {
			this.thump(v.out, v.t, 180, 90, 0.12, 0.5);
			this.bell(v.out, v.t + 0.05, 69, 0.2, 0.35);
			return;
		}
		const base = 74 + PENTA[Math.abs(pid | 0) % PENTA.length];
		this.bell(v.out, v.t, base, 0.12, 0.35);
		this.bell(v.out, v.t + 0.07, base + 5, 0.14, 0.3);
	}

	ui() {
		if (!this.ready()) return;
		const v = this.voice('ui', 0.1, 0, 0, 0.3);
		if (v) this.bell(v.out, v.t, 74, 0.25, 0.5);
	}

	// #139 «Лавка Свечника»: a short «тинь» per earned line (half a tone higher each), a warm two-overtone bell for the
	// total, a struck match and a low chord for a purchase, a dull wooden knock when огарков is not enough.
	ogLine(i) {
		if (!this.ready()) return;
		const v = this.voice('og', 0.08, 0, 0, 0.2);
		if (v) this.tone(v.out, v.t, 'sine', 1320 * 2 ** (i / 12), 1320 * 2 ** (i / 12), 0.04, 0.5);
	}

	ogTotal() {
		if (!this.ready()) return;
		const v = this.voice('og-total', 0.14, 0, 0, 0.8);
		if (!v) return;
		this.tone(v.out, v.t, 'sine', 660, 660, 0.6, 0.45, 0.005);
		this.tone(v.out, v.t, 'sine', 990, 990, 0.5, 0.25, 0.005);
		this.send(v, 0.4);
	}

	ogBuy() {
		if (!this.ready()) return;
		const v = this.voice('og-buy', 0.18, 0, 0, 1);
		if (!v) return;
		this.hiss(v.out, v.t, 'highpass', 3000, 6000, 1, 0.08, 0.6);
		[55, 59, 62].forEach((m) => this.bell(v.out, v.t + 0.1, m, 0.7, 0.35));
		this.send(v, 0.5);
	}

	ogDeny() {
		if (!this.ready()) return;
		const v = this.voice('og-deny', 0.14, 0, 0, 0.3);
		if (v) this.thump(v.out, v.t, 220, 120, 0.09, 0.6);
	}

	// #432 свёртки (design #139 §4.1, §13): a seal pressed on a closed weekday task, a bundle laid at the fire, and the
	// opening — the twine burns (thump + band hiss), the wax melts with one bell per rarity, Звезда plays the legendary.
	budSeal() {
		if (!this.ready()) return;
		const v = this.voice('bud', 0.14, 0, 0, 0.8);
		if (!v) return;
		this.bell(v.out, v.t, 77, 0.6, 0.45);
		this.thump(v.out, v.t + 0.02, 160, 90, 0.1, 0.4);
		this.send(v, 0.3);
	}

	bundlePut() {
		if (!this.ready()) return;
		const v = this.voice('bundle-put', 0.08, 0, 0, 0.3);
		if (v) this.hiss(v.out, v.t, 'lowpass', 400, 400, 1, 0.15, 0.4);
	}

	bundleOpen(rarities = ['soot']) {
		if (!this.ready()) return;
		const v = this.voice('bundle', 0.22, 0, 0, 2.2);
		if (!v) return;
		this.thump(v.out, v.t, 140, 70, 0.14, 0.5);
		this.hiss(v.out, v.t, 'bandpass', 1200, 3500, 2, 0.7, 0.25);
		const midi = { soot: 69, candle: 77, flame: 84, star: 91 };
		[...new Set(rarities)].forEach((r, i) => this.bell(v.out, v.t + 0.3 + i * 0.08, midi[r] ?? 69, 0.8, 0.4));
		this.thump(v.out, v.t + 1.0, 200, 120, 0.08, 0.3);
		this.send(v, 0.5);
		if (rarities.includes('star')) setTimeout(() => this.legendary(), 1600);
	}

	// Per-snapshot hook: crystal pickups, new puddles and music intensity.
	readSnapshot(game) {
		const snap = game.latest();
		if (!snap || snap === this.prevSnap) return;
		const prev = this.prevSnap;
		this.prevSnap = snap;
		const lx = game.local.x, ly = game.local.y;

		// Music intensity: run time plus how crowded it is around the hero.
		const e = snap.e;
		let near = 0;
		for (let i = 0; i + 6 <= e.length; i += 6) {
			const dx = e[i + 2] - lx, dy = e[i + 3] - ly;
			if (dx * dx + dy * dy < 450 * 450) near++;
		}
		const minute = snap.tm / 60;
		// v21: the finale's rage and «Светает» push the music one step further each.
		const finStep = snap.fin ? (snap.fin[0] >= 4 ? 0.3 : snap.fin[0] >= 3 ? 0.15 : 0) : 0;
		this.target = clamp(0.12 + minute * 0.035 + near / 90 + (snap.boss ? 0.25 : 0) + finStep, 0.08, 1);
		this.near = near;

		if (!prev || !this.ready()) return;
		if (!game.hasGroundPicks) {
			// Старый сервер и классика: звук исчезнувшего рядом кристалла.
			const pg = prev.g, gi = snap.gIdx;
			let picked = 0, gold = false, cooled = 0;
			for (let i = 0; i + 4 <= pg.length; i += 4) {
				if (gi.has(pg[i])) continue;
				const dx = pg[i + 1] - lx, dy = pg[i + 2] - ly;
				if (dx * dx + dy * dy < 140 * 140) {
					picked++;
					if ((pg[i + 3] & 3) === 3) gold = true;
					if (pg[i + 3] >= 4) cooled++; // #156: tier + 4 — a cooled gem
				}
			}
			if (picked) this.gem(picked, gold, cooled === picked);
		}

		const pz = prev.z, z = snap.z;
		if (z.length) {
			const old = (this.oldPuddles ??= new Set());
			old.clear();
			for (let i = 0; i + 4 <= pz.length; i += 4) old.add(pz[i]);
			for (let i = 0; i + 4 <= z.length; i += 4) {
				if (old.has(z[i])) continue;
				const v = this.at('puddle', game, z[i + 1], z[i + 2], 0.1, 0, 0.3);
				if (!v) break;
				this.hiss(v.out, v.t, 'bandpass', 900, 400, 3, 0.2, 0.6);
				this.tone(v.out, v.t, 'sine', 500, 900, 0.12, 0.3);
				break;
			}
		}
	}

	// #156: a pick of cooled gems only rings a semitone lower with a short ember crackle.
	gem(n, gold, cooled = false) {
		const now = this.ctx.currentTime;
		this.gemStreak = now - this.gemLast < 0.7 ? this.gemStreak + n : 0;
		this.gemLast = now;
		const v = this.voice('gem', gold ? 0.16 : 0.07, 0, 0, 0.3);
		if (!v) return;
		const s = Math.min(this.gemStreak, 14);
		const m = 74 + PENTA[s % 5] + 12 * Math.floor(s / 5) - (cooled ? 1 : 0);
		this.bell(v.out, v.t, m, gold ? 0.5 : 0.18, 0.6);
		if (cooled && now - (this.crackleLast ?? 0) > 0.15) {
			this.crackleLast = now;
			this.hiss(v.out, v.t, 'highpass', 2400, 0, 2, 0.05, 0.25);
		}
		if (gold) {
			this.bell(v.out, v.t + 0.07, m + 7, 0.5, 0.5);
			this.bell(v.out, v.t + 0.14, m + 12, 0.6, 0.5);
		}
	}

	// menu | lobby | game | over
	setMode(mode, win, gold = false) {
		const prev = this.mode;
		this.mode = mode;
		if (mode === 'game' && prev !== 'game') {
			this.intensity = this.target = 0.12;
			this.prevSnap = null;
		}
		if (!this.music) return;
		this.music.setMode(mode);
		if (mode === 'over' && prev === 'game') this.music.sting(!!win, gold);
	}

	// Peak absolute sample on the master output right now (for diagnostics).
	peak() {
		if (!this.analyser) return 0;
		const b = (this.peakBuf ??= new Float32Array(this.analyser.fftSize));
		this.analyser.getFloatTimeDomainData(b);
		let m = 0;
		for (let i = 0; i < b.length; i++) {
			const a = b[i] < 0 ? -b[i] : b[i];
			if (a > m) m = a;
		}
		return m;
	}
}

// Procedural music: an 8-bar minor loop with layers faded in by intensity, a quiet menu theme and stingers.
class Music {
	constructor(snd) {
		this.snd = snd;
		const c = (this.ctx = snd.ctx);
		this.bus = { menu: c.createGain(), game: c.createGain(), sting: c.createGain() };
		for (const b of Object.values(this.bus)) {
			b.gain.value = 0;
			b.connect(snd.musicBus);
			b.connect(snd.musicVerbVol);
		}
		this.bus.sting.gain.value = 1;
		this.layers = {};
		for (const name of ['pad', 'bass', 'drums', 'mel', 'arp']) {
			const g = c.createGain();
			g.gain.value = 0;
			g.connect(this.bus.game);
			this.layers[name] = { g, on: 0 };
		}
		this.padFilter = c.createBiquadFilter();
		this.padFilter.type = 'lowpass';
		this.padFilter.frequency.value = 800;
		this.padFilter.Q.value = 0.7;
		this.padFilter.connect(this.layers.pad.g);
		this.arpFilter = c.createBiquadFilter();
		this.arpFilter.type = 'lowpass';
		this.arpFilter.frequency.value = 1200;
		this.arpFilter.Q.value = 3;
		this.arpFilter.connect(this.layers.arp.g);
		this.menuFilter = c.createBiquadFilter();
		this.menuFilter.type = 'lowpass';
		this.menuFilter.frequency.value = 650;
		this.menuFilter.connect(this.bus.menu);
		this.step = 0;
		this.nextT = 0;
		this.mode = null;
		this.accentT = 0;
		this.lastUpd = 0;
		this.variant = 0;
	}

	setMode(mode) {
		if (mode === this.mode) return;
		this.mode = mode;
		const t = this.ctx.currentTime;
		const game = mode === 'game';
		const menu = mode === 'menu' || mode === 'lobby';
		this.bus.game.gain.cancelScheduledValues(t);
		this.bus.menu.gain.cancelScheduledValues(t);
		this.bus.game.gain.setTargetAtTime(game ? 1 : 0, t, game ? 1.2 : 0.7);
		this.bus.menu.gain.setTargetAtTime(menu ? 0.8 : 0, t, menu ? 2 : 0.8);
		if (mode === 'over') {
			// The menu theme comes back softly after the stinger.
			this.bus.menu.gain.setTargetAtTime(0.6, t + 5, 3);
		}
	}

	accent(a) {
		this.snd.intensity = Math.min(1, Math.max(this.snd.intensity, this.snd.intensity + a * 0.25));
		this.accentT = this.ctx.currentTime;
	}

	updateLayers(t) {
		const s = this.snd;
		const dt = Math.min(1, t - (this.lastUpd || t));
		this.lastUpd = t;
		// Slow follow so layers never pop in or out.
		s.intensity += (s.target - s.intensity) * Math.min(1, dt * 0.18);
		const I = s.intensity;
		const lv = (from, full) => clamp((I - from) / (full - from), 0, 1);
		const want = { pad: 0.9 - lv(0.6, 1) * 0.3, bass: lv(0.12, 0.3), drums: lv(0.22, 0.45), mel: lv(0.3, 0.5) * 0.85, arp: lv(0.6, 0.85) * 0.7 };
		for (const [name, l] of Object.entries(this.layers)) {
			l.on = want[name];
			l.g.gain.setTargetAtTime(want[name], t, 1.5);
		}
		this.padFilter.frequency.setTargetAtTime(600 + I * 1400, t, 1.5);
		this.arpFilter.frequency.setTargetAtTime(900 + I * 2600, t, 1.5);
	}

	schedule() {
		const c = this.ctx;
		const snd = this.snd;
		if (c.state !== 'running' || snd.settings.muted || snd.settings.music <= 0) {
			this.nextT = 0;
			return;
		}
		const now = c.currentTime;
		this.updateLayers(now);
		if (this.nextT < now - 0.2) this.nextT = now + 0.05;
		const playGame = this.mode === 'game' || this.bus.game.gain.value > 0.01;
		const playMenu = this.mode !== 'game' || this.bus.menu.gain.value > 0.01;
		while (this.nextT < now + LOOKAHEAD) {
			const t = this.nextT;
			const bar = Math.floor(this.step / 16) % 8;
			const st = this.step % 16;
			if (st === 0 && bar === 0) this.variant = Math.random() < 0.5 ? 0 : 1;
			if (playGame) this.gameStep(t, bar, st);
			if (playMenu) this.menuStep(t, bar, st);
			this.step++;
			this.nextT += STEP;
		}
	}

	note(dest, t, type, midi, dur, vol, attack, detune = 0) {
		const c = this.ctx;
		const o = c.createOscillator();
		o.type = type;
		o.frequency.value = mtof(midi);
		if (detune) o.detune.value = detune;
		const g = c.createGain();
		g.gain.setValueAtTime(0.0001, t);
		g.gain.linearRampToValueAtTime(vol, t + attack);
		g.gain.setTargetAtTime(0.0001, t + Math.max(attack, dur * 0.6), dur * 0.25);
		o.connect(g).connect(dest);
		o.start(t);
		o.stop(t + dur * 1.6 + 0.1);
		this.snd.stats.music++;
	}

	noiseHit(dest, t, type, freq, q, dur, vol) {
		const c = this.ctx;
		const s = c.createBufferSource();
		s.buffer = this.snd.noise;
		const f = c.createBiquadFilter();
		f.type = type;
		f.frequency.value = freq;
		f.Q.value = q;
		const g = c.createGain();
		g.gain.setValueAtTime(vol, t);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		s.connect(f).connect(g).connect(dest);
		s.start(t, Math.random() * 1.5, dur + 0.02);
		this.snd.stats.music++;
	}

	kick(dest, t, vol) {
		const c = this.ctx;
		const o = c.createOscillator();
		o.frequency.setValueAtTime(110, t);
		o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
		const g = c.createGain();
		g.gain.setValueAtTime(vol, t);
		g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
		o.connect(g).connect(dest);
		o.start(t);
		o.stop(t + 0.32);
		this.snd.stats.music++;
	}

	gameStep(t, bar, st) {
		const L = this.layers, I = this.snd.intensity;
		const chord = BARS[bar];
		const barLen = STEP * 16;
		if (st === 0 && L.pad.on > 0.01) {
			for (const m of chord.pad) {
				this.note(this.padFilter, t, 'sawtooth', m, barLen * 0.95, 0.05, 0.6, -6);
				this.note(this.padFilter, t, 'sawtooth', m, barLen * 0.95, 0.05, 0.6, 7);
			}
			this.note(this.padFilter, t, 'triangle', chord.root + 12, barLen * 0.95, 0.08, 0.4);
		}
		if (L.bass.on > 0.01) {
			const busy = I > 0.55;
			const hitBass = busy ? st % 2 === 0 : st === 0 || st === 8 || (I > 0.35 && (st === 6 || st === 14));
			if (hitBass) {
				const oct = busy && (st === 6 || st === 14) ? 12 : 0;
				const len = busy ? STEP * 1.8 : STEP * 5;
				this.note(L.bass.g, t, 'triangle', chord.root + oct, len, 0.32, 0.01);
				this.note(L.bass.g, t, 'sine', chord.root + oct - 12, len, 0.22, 0.01);
			}
		}
		if (L.drums.on > 0.01) {
			const d = L.drums.g;
			if (st === 0 || st === 8 || (I > 0.7 && st === 10)) this.kick(d, t, 0.55);
			if (I > 0.45 && (st === 4 || st === 12)) this.noiseHit(d, t, 'bandpass', 1400, 0.8, 0.16, 0.22);
			const hat = I > 0.8 ? true : I > 0.32 ? st % 2 === 0 : st % 4 === 2;
			if (hat) this.noiseHit(d, t, 'highpass', 7000, 0.7, st % 4 === 2 ? 0.07 : 0.035, st % 4 === 2 ? 0.07 : 0.04);
			if (I > 0.75 && bar % 2 === 1 && (st === 12 || st === 14 || st === 15)) {
				this.note(d, t, 'sine', 45 + (15 - st) * 2, STEP * 1.5, 0.35, 0.003);
			}
		}
		if (L.mel.on > 0.01) {
			const phrase = MELODY[bar];
			for (const [s, m, len] of phrase) {
				if (s !== st) continue;
				// Second pass of the loop answers an octave lower on half the bars.
				const mm = this.variant === 1 && bar % 2 === 1 ? m - 12 : m;
				this.note(L.mel.g, t, 'triangle', mm, STEP * len * 1.1, 0.13, 0.008);
				this.note(L.mel.g, t, 'sine', mm + 12, STEP * len * 0.5, 0.04, 0.005);
			}
		}
		if (L.arp.on > 0.01) {
			const notes = chord.pad;
			const m = notes[st % 3] + 12 + (st % 6 >= 3 ? 12 : 0);
			this.note(this.arpFilter, t, 'sawtooth', m, STEP * 0.9, 0.06, 0.004);
		}
	}

	menuStep(t, bar, st) {
		// Half-speed: one chord per two bars, sparse music-box notes.
		const chord = BARS[Math.floor(bar / 2) * 2];
		const barLen = STEP * 16;
		if (st === 0 && bar % 2 === 0) {
			for (const m of chord.pad) this.note(this.menuFilter, t, 'triangle', m, barLen * 1.9, 0.06, 1.5);
			this.note(this.menuFilter, t, 'sine', chord.root, barLen * 1.9, 0.12, 1.5);
		}
		if (st % 4 === 0 && Math.random() < 0.55) {
			const pool = chord.pad;
			const m = pool[Math.floor(Math.random() * pool.length)] + 24;
			this.note(this.bus.menu, t, 'sine', m, STEP * 6, 0.045, 0.004);
			this.note(this.bus.menu, t, 'triangle', m + 12, STEP * 2, 0.012, 0.003);
		}
	}

	// gold: the Lord was slain — the win run an octave higher with a drum.
	sting(win, gold = false) {
		const t = this.ctx.currentTime + 0.05;
		const d = this.bus.sting;
		const seq = (win ? [62, 66, 69, 74, 78, 81] : [74, 70, 67, 65, 62]).map((m) => m + (win && gold ? 12 : 0));
		if (win && gold) this.kick(d, t, 0.6);
		seq.forEach((m, i) => {
			this.note(d, t + i * 0.14, 'triangle', m, 0.9, 0.12, 0.01);
			this.note(d, t + i * 0.14, 'sine', m + 12, 0.5, 0.04, 0.005);
		});
		const end = t + seq.length * 0.14;
		const chord = win ? [50, 54, 57, 62, 66] : [38, 50, 53, 56];
		for (const m of chord) {
			this.note(d, end, 'sawtooth', m, 3, 0.04, 0.3, -5);
			this.note(d, end, 'sawtooth', m, 3, 0.04, 0.3, 5);
		}
		if (!win) this.kick(d, end, 0.6);
	}
}
