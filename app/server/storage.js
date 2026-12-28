// v22: player progress and the weekly records on the server, in the Vibecode app storage (/v1/storage, S3).
// One object per portal user `players/<bitrixUserId>.json`, one per ISO week `leaderboard/week-<YYYY-Www>.json`.
// The server is the only writer: everything lives in a memory cache, writes go out in batches with a per-object
// minimum interval and never two at once for the same object. Without a key or while the storage fails the game
// keeps the old behaviour: progress stays in the browser (localStorage).
import { HEROES, DUOS, MODES, ACH_STATS, mergeAchStats, unlockAgg, unlockedHeroes } from '../public/shared/content.js';
import { sanitizeCosmetic, cosmeticOwned } from '../public/shared/cosmetics.js';
import { sanitizeHat, hatOwned, signNotice } from '../public/shared/hats.js';
import { collection, emptyWear, sanitizeWear, wearItem, utcDay, payDay, sanitizeOgDay } from '../public/shared/shop.js';
import { changeVow, vowFields, sanitizePity, sanitizeJournal, openBundle, buyBundle, receive, CASES_MAX } from '../public/shared/bundles.js';
import { applyRun, boardForDay, ensureBoard, swapToday, sanitizeBudState, emptyBud } from '../public/shared/budniki.js';
import { veteranGift } from './wallet.js';

// Player objects. 2 (#138): hat counters and the chosen hat. 3 (#139/#432): the wallet and the Candler's bundles. A server
// of an older schema drops unknown fields when it saves, so it must not write these objects: it reads a newer schema as
// read-only (see load) and leaves the player in the browser.
export const SCHEMA = 5; // #428: prevent older servers from discarding vows
export const PAID_KEEP = 32; // last paid runIds: one run pays once, also from the queue after a failed read
// Optional record wear is backwards readable. Older writers drop it on rewrite.
export const BOARD_SCHEMA = 1;
export const BASE_URL = 'https://vibecode.bitrix24.tech/v1';
const REQ_TIMEOUT_MS = 10_000;

// Only a plain numeric X-Vibe-User-Id is a portal user; `net_…`, `share:…`, `vibe:…` and a missing header stay in the browser.
export const bitrixUid = (v) => (typeof v === 'string' && /^[1-9][0-9]{0,11}$/.test(v) ? v : null);

// Upper bounds for stored stats: well above any honest total, they only stop absurd values from a migrated browser.
const MAX_RUN_SEC = Math.max(...Object.values(MODES).map((m) => m.seconds));
export const ACH_LIMITS = {
	wins: 100_000, knightBest: MAX_RUN_SEC, revives: 1_000_000, knifeKills: 100_000_000, bosses: 1_000_000, lords: 100_000,
	// #138
	lordHeroes: 2 ** Object.keys(HEROES).length - 1, lordDmg: 1_000_000_000, cleanNight: 1000, packFlawless: 100_000, kills: 1_000_000_000,
};
const MAX_DUOS = Object.keys(DUOS).length;

const intIn = (v, max) => {
	const n = Math.floor(Number(v));
	return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

export function sanitizeAch(raw) {
	const out = {};
	for (const k of ACH_STATS) out[k] = intIn(raw?.[k], ACH_LIMITS[k] ?? 0);
	// Every Lord slain is a win.
	out.lords = Math.min(out.lords, out.wins);
	// #138: a mask keeps only known hero bits (clamping would turn a too big number into «every hero»).
	const n = Math.floor(Number(raw?.lordHeroes));
	out.lordHeroes = Number.isFinite(n) && n > 0 ? (n & ACH_LIMITS.lordHeroes) >>> 0 : 0;
	return out;
}

export function sanitizeDuos(raw) {
	if (!Array.isArray(raw)) return [];
	const set = new Set();
	for (const id of raw.slice(0, MAX_DUOS * 2)) if (typeof id === 'string' && Object.hasOwn(DUOS, id)) set.add(id);
	return [...set];
}

// Bigger progress wins: opened stays opened, every counter takes the maximum.
export function mergeProgress(a, b) {
	const x = sanitizeAch(a?.ach), y = sanitizeAch(b?.ach);
	const ach = {};
	// #138: the hero mask joins by OR — the browser and the server may each know heroes the other does not.
	for (const k of ACH_STATS) ach[k] = unlockAgg(k) === 'or' ? (x[k] | y[k]) >>> 0 : Math.max(x[k], y[k]);
	return { ach, duos: sanitizeDuos([...(a?.duos ?? []), ...(b?.duos ?? [])]) };
}

// #432: the bundles (cases, pity, journal) and the weekday board (bud, rest, last, hist, past, seals) live next to the
// wallet; ogDay is the daily cap of огарки. All of it is additive inside schema 3.
const emptyBag = () => ({ vow: null, vowRev: 0, cases: 0, pity: sanitizePity(null), jr: [], ogDay: null, ...emptyBud() });
const emptyWallet = () => ({ og: 0, own: [], fac: {}, pick: {}, wear: emptyWear(), paid: [], dly: null, gift: null, ...emptyBag() });
// The seed of a portal user's personal tasks.
export const budSeed = (uid) => `u:${uid}`;
export const emptyRecord = (uid) => ({ schema: SCHEMA, uid, ach: sanitizeAch({}), duos: [], migrated: false, runs: 0, updatedAt: 0, cos: null, hat: null, signsSeen: false, ...emptyWallet(), gift: 0 });
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const runIdOf = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null);

// Reads a stored player object of any known schema; null for garbage.
export function parseRecord(text, uid) {
	let raw;
	try {
		raw = JSON.parse(text);
	} catch {
		return null;
	}
	if (!raw || typeof raw !== 'object' || !(raw.schema >= 1)) return null;
	return {
		schema: raw.schema, uid, ach: sanitizeAch(raw.ach), duos: sanitizeDuos(raw.duos),
		migrated: raw.migrated === true, runs: intIn(raw.runs, 1e9), updatedAt: intIn(raw.updatedAt, 1e15),
		// #19: additive field, records written before it open with no look.
		cos: sanitizeCosmetic(raw.cos),
		// #138: additive too; a hat that is no longer opened by the totals is dropped.
		hat: hatOwned(sanitizeAch(raw.ach), raw.hat) ? sanitizeHat(raw.hat) : null,
		signsSeen: raw.signsSeen === true,
		...(raw.beforeSignRun && raw.signsSeen !== true ? { beforeSignRun: sanitizeAch(raw.beforeSignRun) } : {}),
		...parseWallet(raw),
	};
}

// #139: a record of schema 1 or 2 has no wallet: gift null means «the veteran gift is still due» (load()).
function parseWallet(raw) {
	if (raw.schema < 3 || typeof raw.og !== 'number') return emptyWallet();
	const items = collection(raw.schema >= 4 ? raw : { own: raw.own, wear: raw.wear });
	return {
		og: intIn(raw.og, 1e9), ...items, ...vowFields(items, raw),
		pendingBundle: raw.schema >= 4 && typeof raw.pendingBundle?.id === 'string' && DAY_RE.test(raw.pendingBundle.day) && raw.pendingBundle.content
			? raw.pendingBundle : undefined,
		paid: (Array.isArray(raw.paid) ? raw.paid : []).map(runIdOf).filter(Boolean).slice(-PAID_KEEP),
		dly: typeof raw.dly === 'string' && DAY_RE.test(raw.dly) ? raw.dly : null, gift: intIn(raw.gift, 1e6),
		cases: intIn(raw.cases, CASES_MAX), pity: sanitizePity(raw.pity), jr: sanitizeJournal(raw.jr), ogDay: sanitizeOgDay(raw.ogDay),
		...sanitizeBudState(raw),
	};
}

export const recordJson = (rec) => JSON.stringify({
	schema: SCHEMA, uid: rec.uid, ach: rec.ach, duos: rec.duos, migrated: rec.migrated, runs: rec.runs, updatedAt: rec.updatedAt, cos: rec.cos ?? null, hat: rec.hat ?? null,
	vow: rec.vow, vowRev: rec.vowRev,
	pendingBundle: rec.pendingBundle, signsSeen: rec.signsSeen === true, beforeSignRun: rec.beforeSignRun,
	og: rec.og ?? 0, own: rec.own ?? [], fac: rec.fac ?? {}, pick: rec.pick ?? {}, wear: rec.wear ?? emptyWear(), paid: (rec.paid ?? []).slice(-PAID_KEEP), dly: rec.dly ?? null, gift: rec.gift ?? 0,
	cases: rec.cases ?? 0, pity: rec.pity ?? sanitizePity(null), jr: rec.jr ?? [], ogDay: rec.ogDay ?? null,
	bud: rec.bud ?? null, rest: rec.rest ?? 0, last: rec.last ?? null, hist: rec.hist ?? [], past: rec.past ?? [], seals: rec.seals ?? 0,
});
export const unlockedOf = (rec) => unlockedHeroes(rec.ach);

// ISO 8601 week of a date (UTC): «2026-W46».
export function isoWeek(date = new Date()) {
	const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
	const day = d.getUTCDay() || 7;
	d.setUTCDate(d.getUTCDate() + 4 - day);
	const year = d.getUTCFullYear();
	const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
	return `${year}-W${String(week).padStart(2, '0')}`;
}

export const playerKey = (uid) => `players/${uid}.json`;
export const boardKey = (week) => `leaderboard/week-${week}.json`;

// Only the two public slots shown beside the name. Validate both new results and stored rows.
function recordWear(raw) {
	if (!raw) return null;
	const w = sanitizeWear(raw);
	if (!w.sign && !w.title) return null;
	const wear = {};
	for (const slot of ['sign', 'title']) {
		if (!w[slot]) continue;
		wear[slot] = w[slot];
		if (w.facets?.[slot]) (wear.facets ??= {})[slot] = w.facets[slot];
	}
	return wear;
}

// A weekly record: «Владыка повержен» > win > fall, then longer, then more kills.
export function sanitizeEntry(e) {
	if (!e || typeof e !== 'object') return null;
	const hero = typeof e.hero === 'string' && Object.hasOwn(HEROES, e.hero) ? e.hero : null;
	if (!hero) return null;
	const name = typeof e.name === 'string' ? e.name.replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').trim().slice(0, 20) : '';
	const lord = e.lord === true;
	const wear = recordWear(e.wear);
	return {
		name: name || 'Игрок', hero, win: e.win === true || lord, lord, time: intIn(e.time, MAX_RUN_SEC), kills: intIn(e.kills, 1e7),
		mode: typeof e.mode === 'string' && Object.hasOwn(MODES, e.mode) ? e.mode : 'night', players: Math.max(1, intIn(e.players, 8)), at: intIn(e.at, 1e15),
		...(wear && { wear }),
	};
}
const rank = (e) => (e.lord ? 2 : e.win ? 1 : 0);
export const betterEntry = (a, b) => rank(a) - rank(b) || a.time - b.time || a.kills - b.kills;

function parseBoard(text) {
	let raw;
	try {
		raw = JSON.parse(text);
	} catch {
		return null;
	}
	if (!raw || typeof raw !== 'object' || !raw.rows || typeof raw.rows !== 'object') return null;
	const rows = new Map();
	for (const [uid, e] of Object.entries(raw.rows)) {
		const s = bitrixUid(uid) && sanitizeEntry(e);
		if (s) rows.set(uid, s);
	}
	return rows;
}

class StorageError extends Error {
	constructor(op, status, code) {
		super(`${op} ${status}${code ? ' ' + code : ''}`);
		this.status = status;
		this.code = code;
	}
}

async function errorCode(res) {
	try {
		return (await res.json())?.error?.code ?? '';
	} catch {
		return '';
	}
}

// The Vibecode app storage. get() resolves to the text or null (no object / deleted), put() to nothing; both throw on failure.
// prefix keeps a local test run apart from the live objects («selftest/players/…»).
export function vibeBackend(apiKey, { base = BASE_URL, fetchImpl = fetch, prefix = '' } = {}) {
	const headers = { 'X-Api-Key': apiKey };
	return {
		async get(key) {
			key = prefix + key;
			const res = await fetchImpl(`${base}/storage/objects/${encodeURIComponent(key)}`, { headers, redirect: 'manual', signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
			if (res.status === 404 || res.status === 410) return null;
			const loc = res.headers.get('location');
			if (res.status !== 302 || !loc) throw new StorageError('get', res.status, await errorCode(res));
			// The presigned URL carries its own signature: the API key is not sent there.
			const obj = await fetchImpl(loc, { signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
			if (!obj.ok) throw new StorageError('get-object', obj.status, '');
			return obj.text();
		},
		async put(key, text) {
			key = prefix + key;
			const form = new FormData();
			form.append('key', key);
			form.append('visibility', 'PRIVATE');
			form.append('file', new Blob([text], { type: 'application/json' }), key.split('/').pop());
			const res = await fetchImpl(`${base}/storage/objects/upload`, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
			if (!res.ok) throw new StorageError('put', res.status, await errorCode(res));
			await res.arrayBuffer().catch(() => {});
		},
	};
}

export const PLAYER_MIN_INTERVAL_MS = 15_000;
export const BOARD_MIN_INTERVAL_MS = 30_000;
const WRITES_PER_TICK = 8;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
const TOP_N = 10;

export class ProgressStore {
	// backend: {get, put} or null (storage off). onLoaded(uid, rec) — a player's object came in (or was retried in).
	constructor({ backend = null, log = console, now = () => Date.now(), onLoaded = null, onVowSave = null, onCosSave = null } = {}) {
		this.backend = backend;
		this.log = log;
		this.now = now;
		this.onLoaded = onLoaded;
		this.onVowSave = onVowSave;
		this.onCosSave = onCosSave;
		this.players = new Map(); // uid -> {rec|null, refs, loading, failN, retryAt, pending: [runs]}
		this.boards = new Map(); // week -> {rows|null, loading, failN, retryAt, pending: [[uid, entry]]}
		this.objects = new Map(); // storage key -> {dirty, inflight, lastWrite, failN, retryAt}
		this.errors = { read: 0, write: 0 };
	}

	get enabled() {
		return !!this.backend;
	}

	// --- players ---

	slot(uid) {
		let p = this.players.get(uid);
		if (!p) {
			p = { rec: null, refs: 0, loading: null, failN: 0, retryAt: 0, pending: [] };
			this.players.set(uid, p);
		}
		return p;
	}

	// A session of this user opened: keep its object cached and read it if needed. Resolves to the record or null.
	retain(uid) {
		if (!this.enabled || !bitrixUid(uid)) return Promise.resolve(null);
		const p = this.slot(uid);
		p.refs++;
		return this.load(uid);
	}

	release(uid) {
		const p = this.players.get(uid);
		if (p) p.refs = Math.max(0, p.refs - 1);
	}

	record(uid) {
		return this.players.get(uid)?.rec ?? null;
	}

	// #138: the object of a portal user is still being read; until then nothing the browser says about it is trusted.
	reading(uid) {
		return this.enabled && !!bitrixUid(uid) && !!this.players.get(uid)?.loading;
	}

	load(uid) {
		const p = this.slot(uid);
		if (p.rec) return Promise.resolve(p.rec);
		if (p.loading) return p.loading;
		// After a failure the next read waits for its retry time (tick() retries for players with a session).
		if (p.failN && this.now() < p.retryAt) return Promise.resolve(null);
		p.loading = (async () => {
			try {
				const text = await this.backend.get(playerKey(uid));
				let rec = text === null ? emptyRecord(uid) : parseRecord(text, uid);
				if (!rec) {
					// Unreadable object: start over rather than lock the player out, keep the event in the log.
					this.log.warn?.(`[storage] players/${uid}.json unreadable, starting empty`);
					rec = emptyRecord(uid);
				}
				if (rec.schema > SCHEMA) {
					// Written by a newer server: do not downgrade it, this server leaves the player in the browser.
					this.log.warn?.(`[storage] players/${uid}.json has schema ${rec.schema} > ${SCHEMA}, read-only`);
					p.loading = null;
					return null;
				}
				p.rec = rec;
				this.obj(playerKey(uid)).vowRev = rec.vowRev;
				// Debit and result share one stored snapshot. After a restart there is no live circle timer.
				if (rec.pendingBundle) {
					const { content, day, id } = rec.pendingBundle;
					this.bundleReceive(uid, content, day, null, id);
				}
				p.failN = 0;
				// #139: the first read without a wallet: what the old nights saved up, once (gift stays as the amount).
				if (rec.gift === null) {
					rec.gift = veteranGift(rec.runs, rec.ach.wins, rec.ach.lords);
					rec.og += rec.gift;
					rec.giftNew = rec.gift > 0;
					this.touch(rec, playerKey(uid));
				}
				for (const run of p.pending.splice(0)) this.applyRun(uid, run);
				for (const pay of p.pays?.splice(0) ?? []) this.applyPay(uid, pay);
				return rec;
			} catch (e) {
				this.fail('read', playerKey(uid), e, p);
				return null;
			} finally {
				p.loading = null;
			}
		})();
		return p.loading;
	}

	// First visit with the server: the browser hands over its localStorage once, bigger progress wins.
	migrate(uid, local) {
		const rec = this.record(uid);
		if (!rec || rec.migrated) return rec;
		const m = mergeProgress(rec, { ach: local?.ach, duos: local?.duos });
		rec.ach = m.ach;
		rec.duos = m.duos;
		// Import the old choice with the totals, before the first post-migration broadcast.
		if (!rec.hat && hatOwned(rec.ach, local?.hat)) rec.hat = local.hat;
		if (rec.beforeSignRun) rec.beforeSignRun = mergeProgress({ ach: rec.beforeSignRun }, { ach: local?.beforeRun ?? local?.ach }).ach;
		rec.migrated = true;
		this.touch(rec, playerKey(uid));
		return rec;
	}

	// Validate the observed value and change it synchronously. An old tab cannot distinguish an
	// intentional selection from automatic replay of its local cache after a reset.
	chooseCos(uid, msg, room, pid) {
		const member = room?.members.get(pid);
		if (room?.state !== 'lobby' || member?.uid !== uid || member.role !== 'hero') return 'Выберите героя у костра, чтобы сменить облик';
		const rec = this.record(uid);
		if (!rec) return 'Ждём данные об обликах. Можно начать игру';
		if (msg.id === rec.cos) return null;
		if (!Object.hasOwn(msg, 'from')) return 'Чтобы сменить облик, обновите страницу';
		if (msg.from !== rec.cos) return 'Облик изменился в другой вкладке. Выберите заново';
		if (!this.setCos(uid, msg.id)) return 'Этот облик ещё не открыт';
		return null;
	}

	// #19: the chosen look (null = none). Only a look opened by the stored totals; false leaves the record as it was.
	setCos(uid, id) {
		const rec = this.record(uid);
		const cos = sanitizeCosmetic(id);
		if (!rec || (id !== null && (!cos || !cosmeticOwned(rec.ach, cos)))) return false;
		if (rec.cos !== cos) {
			rec.cos = cos;
			// Acknowledgement in the room and persistence of the batched record are separate.
			this.obj(playerKey(uid)).cosChange = { uid };
			this.touch(rec, playerKey(uid));
		}
		return true;
	}

	// #502: claim on a connected session, after migration. An empty first visit counts too:
	// a sign earned later is not an old hat.
	takeSignNotice(uid) {
		const rec = this.record(uid);
		if (!rec?.migrated || rec.signsSeen) return null;
		rec.signsSeen = true;
		this.touch(rec, playerKey(uid));
		const notice = signNotice(rec.beforeSignRun ?? rec.ach, rec.hat);
		delete rec.beforeSignRun;
		return notice;
	}

	// #138: the chosen hat, same rules as the look.
	setHat(uid, id) {
		const rec = this.record(uid);
		const hat = sanitizeHat(id);
		if (!rec || (id !== null && (!hat || !hatOwned(rec.ach, hat)))) return false;
		if (rec.hat !== hat) {
			rec.hat = hat;
			this.touch(rec, playerKey(uid));
		}
		return true;
	}

	// #139/#432: the shop of a portal user on the stored record, by the rules of shared/ (the same as a guest's browser):
	// wear | open (one bundle alone) | buyCase (a bundle for огарки) | swap (the free swap of a task). {ok, …} or {code}.
	shop(uid, msg, now = this.now()) {
		const rec = this.record(uid);
		if (!rec) return { code: 'wait' };
		const day = utcDay(now);
		let r;
		if (msg.t === 'vow') r = changeVow(rec, msg.vow, msg.rev);
		else if (msg.t === 'wear') r = wearItem(rec, msg.slot, msg.id, msg.facet, msg.equip, msg.expectedId);
		else if (msg.t === 'open') r = rec.pendingBundle ? { code: 'circle' } : openBundle(rec, day);
		else if (msg.t === 'buyCase') r = buyBundle(rec);
		else if (msg.t === 'swap') r = swapToday(rec, msg.i, day, budSeed(uid));
		else r = { code: 'item' };
		if (r.ok) {
			if (rec.bud?.day === day) ensureBoard(rec, day, budSeed(uid));
			this.touch(rec, playerKey(uid));
		}
		return r;
	}

	// #432 «Круг у костра»: the bank of a portal user's bundles (server/circle.js).
	bundleState(uid) {
		const rec = this.record(uid);
		return rec && !rec.pendingBundle ? { vow: rec.vow, own: [...rec.own], fac: { ...rec.fac }, pity: { ...rec.pity }, cases: rec.cases } : null;
	}
	bundleOpened(uid, content, day, id) {
		const rec = this.record(uid);
		if (!rec || rec.pendingBundle || !(rec.cases > 0)) return false;
		if (id) rec.pendingBundle = { id, day, content };
		rec.cases -= 1;
		this.touch(rec, playerKey(uid));
		return true;
	}
	// What the circle gave survives a record that is not in memory now (the player left, a failed read): it waits in the
	// same queue as огарки of a run, keeps the slot alive and is applied once after the read.
	bundleReceive(uid, content, day, by = null, id = null) {
		if (!this.enabled || !bitrixUid(uid)) return false;
		const rec = this.record(uid);
		if (!rec) {
			const p = this.slot(uid);
			p.pays ??= [];
			if (p.pays.length < 50) p.pays.push({ bundle: { content, day, by, id } });
			if (!p.loading && !p.failN) this.load(uid).then((r) => r && this.onLoaded?.(uid, r));
			return null;
		}
		if (id || rec.pendingBundle) {
			if (!id || id !== rec.pendingBundle?.id) return false;
			({ content, day } = rec.pendingBundle);
		}
		if (!receive(rec, content, day, by)) return false;
		delete rec.pendingBundle;
		this.touch(rec, playerKey(uid));
		return true;
	}

	// #139: огарки of one finished run: { runId, n, daily, day }. A runId is paid once (also from the queue after a failed
	// read); a run without an id pays nothing. The daily challenge pays the first finished attempt of a UTC day.
	// Returns the balance after the run, or null (not read yet — applied when it comes in; or not paid).
	payRun(uid, pay) {
		if (!this.enabled || !bitrixUid(uid)) return null;
		const p = this.slot(uid);
		if (!p.rec) {
			p.pays ??= [];
			if (p.pays.length < 50) p.pays.push(pay);
			return null;
		}
		return this.applyPay(uid, pay);
	}

	// One run: огарки up to the daily cap (60 🕯 a UTC day, the daily challenge's seal included), then the weekday board.
	// Returns {bal, cut, bud} — the balance after the run, how much the cap held back, the board's result (budniki.js
	// applyRun) — or null (a run without an id, or one already paid).
	applyPay(uid, pay) {
		const rec = this.record(uid);
		if (pay?.bundle) {
			const { content, day, by, id } = pay.bundle;
			this.bundleReceive(uid, content, day, by, id);
			return null;
		}
		const id = runIdOf(pay?.runId);
		if (!id) {
			this.log.warn?.(`[storage] run without id: no огарки for players/${uid}.json`);
			return null;
		}
		if (rec.paid.includes(id)) return null;
		rec.paid = [...rec.paid, id].slice(-PAID_KEEP);
		const day = typeof pay.day === 'string' && DAY_RE.test(pay.day) ? pay.day : utcDay(this.now());
		const n = pay.daily && rec.dly === day ? 0 : intIn(pay.n, 1000);
		const paid = payDay(rec, n, day);
		rec.og = Math.min(1e9, rec.og + paid);
		if (pay.daily && n > 0) rec.dly = day;
		const bud = pay.bf ? applyRun(rec, pay.bf, day, budSeed(uid)) : null;
		this.touch(rec, playerKey(uid));
		return { bal: rec.og, cut: n - paid, bud };
	}

	// A run ended for this user: the server's own counts (runAchievements) join the totals. Returns the totals or null.
	addRun(uid, run) {
		if (!this.enabled || !bitrixUid(uid)) return null;
		const p = this.slot(uid);
		if (!p.rec) {
			// Not read yet (or the read failed): applied once the object comes in.
			if (p.pending.length < 50) p.pending.push(run);
			return null;
		}
		return this.applyRun(uid, run);
	}

	applyRun(uid, run) {
		const rec = this.record(uid);
		// A queued run or a v59 tab can finish before the first capable client asks.
		// Keep the pre-run totals until that request, even across a restart.
		if (!rec.signsSeen) rec.beforeSignRun ??= rec.ach;
		rec.ach = sanitizeAch(mergeAchStats(rec.ach, sanitizeAch(run.ach)));
		rec.duos = sanitizeDuos([...rec.duos, ...(run.duos ?? [])]);
		rec.runs++;
		this.touch(rec, playerKey(uid));
		return rec.ach;
	}

	touch(rec, key) {
		rec.updatedAt = this.now();
		const obj = this.obj(key);
		obj.dirty = true;
		if (rec.vowRev !== (obj.vowRev ?? 0)) {
			obj.vowRev = rec.vowRev;
			obj.vowChange = { uid: rec.uid };
		}
	}

	// --- weekly records ---

	board(week) {
		let b = this.boards.get(week);
		if (!b) {
			b = { rows: null, loading: null, failN: 0, retryAt: 0, pending: [] };
			this.boards.set(week, b);
		}
		return b;
	}

	loadBoard(week) {
		const b = this.board(week);
		if (!this.enabled || b.rows) return Promise.resolve(b.rows);
		if (b.loading) return b.loading;
		if (b.failN && this.now() < b.retryAt) return Promise.resolve(null);
		b.loading = (async () => {
			try {
				const text = await this.backend.get(boardKey(week));
				b.rows = (text === null ? null : parseBoard(text)) ?? new Map();
				b.failN = 0;
				for (const [uid, e] of b.pending.splice(0)) this.applyEntry(week, uid, e);
				return b.rows;
			} catch (e) {
				this.fail('read', boardKey(week), e, b);
				return null;
			} finally {
				b.loading = null;
			}
		})();
		return b.loading;
	}

	// Keeps the user's best result of the week; the object is written only after the week was read.
	addResult(uid, entry, date = new Date(this.now())) {
		if (!this.enabled || !bitrixUid(uid)) return;
		const e = sanitizeEntry(entry);
		if (!e) return;
		const week = isoWeek(date);
		const b = this.board(week);
		if (!b.rows) {
			if (b.pending.length < 500) b.pending.push([uid, e]);
			this.loadBoard(week);
			return;
		}
		this.applyEntry(week, uid, e);
	}

	applyEntry(week, uid, e) {
		const rows = this.boards.get(week).rows;
		const old = rows.get(uid);
		if (old && betterEntry(e, old) <= 0) {
			// Same or worse result; a fresh display name still goes in.
			if (old.name === e.name) return;
			old.name = e.name;
		} else rows.set(uid, e);
		this.obj(boardKey(week)).dirty = true;
	}

	// Top of the week for the lobby; `me` marks the asking user's row. Null while the week is not read.
	top(week, askUid = null, n = TOP_N) {
		const rows = this.boards.get(week)?.rows;
		if (!rows) return null;
		return [...rows.entries()]
			.sort((a, b) => betterEntry(b[1], a[1]) || a[1].at - b[1].at)
			.slice(0, n)
			.map(([uid, e]) => ({
				name: e.name, hero: e.hero, win: e.win, lord: e.lord, time: e.time, kills: e.kills,
				mode: e.mode, players: e.players, me: uid === askUid, ...(e.wear && { wear: e.wear }),
			}));
	}

	// --- writing ---

	obj(key) {
		let o = this.objects.get(key);
		if (!o) {
			o = { dirty: false, inflight: null, lastWrite: 0, failN: 0, retryAt: 0 };
			this.objects.set(key, o);
		}
		return o;
	}

	serialize(key) {
		if (key.startsWith('players/')) {
			const rec = this.record(key.slice(8, -5));
			return rec ? recordJson(rec) : null;
		}
		const week = key.slice('leaderboard/week-'.length, -5);
		const rows = this.boards.get(week)?.rows;
		return rows ? JSON.stringify({ schema: BOARD_SCHEMA, week, rows: Object.fromEntries(rows) }) : null;
	}

	write(key) {
		const o = this.obj(key);
		const text = this.serialize(key);
		if (text === null) {
			o.dirty = false;
			return Promise.resolve();
		}
		o.dirty = false;
		o.lastWrite = this.now();
		const change = o.cosChange, vow = o.vowChange;
		o.inflight = this.backend.put(key, text).then(
			() => {
				o.failN = 0;
				o.retryAt = 0;
			},
			(e) => {
				// The newer state is still in the cache: mark dirty again, retry later.
				o.dirty = true;
				this.fail('write', key, e, o);
			},
		).finally(() => {
			o.inflight = null;
			if (vow && vow === o.vowChange) {
				if (!o.failN) delete o.vowChange;
				this.onVowSave?.(vow.uid);
			}
			if (change && change === o.cosChange) {
				if (!o.failN) delete o.cosChange;
				this.onCosSave?.(change.uid);
			}
		});
		return o.inflight;
	}

	// Called every couple of seconds: writes due objects, retries failed reads, drops idle cached players.
	tick() {
		if (!this.enabled) return [];
		const now = this.now();
		const started = [];
		for (const [key, o] of this.objects) {
			if (started.length >= WRITES_PER_TICK) break;
			if (!o.dirty || o.inflight || now < o.retryAt) continue;
			const min = key.startsWith('players/') ? PLAYER_MIN_INTERVAL_MS : BOARD_MIN_INTERVAL_MS;
			if (now - o.lastWrite < min) continue;
			started.push(this.write(key));
		}
		for (const [uid, p] of this.players) {
			// #139: queued runs and огарки keep the slot and its retries after the last session left (no loss on release).
			const queued = p.pending.length > 0 || p.pays?.length > 0;
			if (!p.rec && !p.loading && (p.refs > 0 || queued) && p.failN && now >= p.retryAt) {
				this.load(uid).then((rec) => rec && this.onLoaded?.(uid, rec));
			}
			const o = this.objects.get(playerKey(uid));
			if (p.refs === 0 && !p.loading && !queued && !(o && (o.dirty || o.inflight))) {
				this.players.delete(uid);
				this.objects.delete(playerKey(uid));
			}
		}
		const week = isoWeek(new Date(now));
		for (const [w, b] of this.boards) {
			if (!b.rows && !b.loading && now >= b.retryAt && (w === week || b.pending.length)) this.loadBoard(w);
			const o = this.objects.get(boardKey(w));
			if (w !== week && b.rows && !(o && (o.dirty || o.inflight))) {
				this.boards.delete(w);
				this.objects.delete(boardKey(w));
			}
		}
		return started;
	}

	// Shutdown: everything dirty goes out now, ignoring the intervals.
	async flush(timeoutMs = 5_000) {
		if (!this.enabled) return;
		const jobs = [];
		for (const [key, o] of this.objects) {
			if (o.inflight) jobs.push(o.inflight.then(() => o.dirty && this.write(key)));
			else if (o.dirty) jobs.push(this.write(key));
		}
		await Promise.race([Promise.allSettled(jobs), new Promise((r) => setTimeout(r, timeoutMs).unref?.())]);
	}

	fail(kind, key, e, state) {
		this.errors[kind]++;
		state.failN = (state.failN ?? 0) + 1;
		state.retryAt = this.now() + Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** (state.failN - 1));
		const why = e?.name === 'TimeoutError' ? 'timeout' : e?.message ?? String(e);
		this.log.warn?.(`[storage] ${kind} ${key} failed: ${why} (errors: read ${this.errors.read}, write ${this.errors.write})`);
	}
}

// #138: what a session's hat message (`hat`, or the hat fields of `create`/`join`) turns into: {msg}, {err} or {msg, changed}.
// A portal user's hat and totals come from the server object, a guest's from the browser (the same trust as the guest's
// look). Until a portal user's object is read successfully (still reading, or the read failed) the browser is not trusted
// either: no hat and no totals until it comes in (server.js syncHat then hands them to the room).
export function hatMsg(store, uid, msg) {
	const rec = uid ? store.record(uid) : null;
	const waiting = !rec && store.enabled && !!bitrixUid(uid);
	if (msg.t === 'hat') {
		if (waiting) return { err: 'Прогресс ещё загружается, знак можно будет надеть после загрузки' };
		if (!rec) return { msg };
		if (!store.setHat(uid, msg.id ?? null)) return { err: 'Этот знак ещё не открыт' };
		return { msg: { ...msg, id: rec.hat }, changed: true };
	}
	if (waiting) return { msg: { ...msg, hat: null, hatBase: null } };
	return { msg: rec ? { ...msg, hat: rec.hat, hatBase: rec.ach } : { ...msg, hatBase: sanitizeAch(msg.ach) } };
}

// `prog` to a client: whether the weekly board is on and, for a portal user whose object is read, the server totals.
// #139: the wallet goes with it: balance, bought, worn, goal, today's deal; `gift` once, right after the veteran gift.
// #432: при отправке прогресса показываем доску, даже если игрок только вошёл.
function bagMsg(rec, day) {
	const { bud } = boardForDay(rec, day, budSeed(rec.uid));
	return {
		vow: rec.vow, vowRev: rec.vowRev, cases: rec.cases ?? 0, seals: rec.seals ?? 0, pity: rec.pity, jr: rec.jr ?? [], ogDay: rec.ogDay ?? null,
		bud, rest: rec.rest ?? 0, last: rec.last ?? null, hist: rec.hist ?? [],
	};
}

// Первая версия страницы, которая понимает h_cards и gain.
const NEW_BUDNIKI_MIN_PROTO = 65;

// До обновления страницы старая Лавка пропускает prog без числового баланса.
// Остальной прогресс портала остаётся доступен и при отложенной перезагрузке.
export function progressJson(msg, proto) {
	if (proto < NEW_BUDNIKI_MIN_PROTO && msg.bud?.slots.some(s => s.k === 'h_cards' || s.k === 'gain')) {
		return JSON.stringify({ ...msg, og: undefined, bud: undefined });
	}
	return JSON.stringify(msg);
}

export function progressMsg(store, rec, now = Date.now()) {
	const day = utcDay(now);
	const msg = {
		t: 'prog', board: store.enabled, srv: !!rec,
		...(rec ? { ach: rec.ach, duos: rec.duos, mig: rec.migrated, cos: rec.cos ?? null, hat: rec.hat ?? null, og: rec.og ?? 0, own: rec.own ?? [], fac: rec.fac ?? {}, pick: rec.pick ?? {}, wear: rec.wear ?? emptyWear(), dly: rec.dly ?? null, day, ...bagMsg(rec, day), ...(rec.pendingBundle ? { bundlePending: true } : {}) } : {}),
	};
	const pending = rec && store.objects?.get(playerKey(rec.uid));
	if (pending?.vowChange) msg.vowSave = pending.failN ? 'retry' : 'pending';
	if (pending?.cosChange) msg.cosSave = pending.failN ? 'retry' : 'pending';
	if (rec?.migrated && !rec.signsSeen) msg.signsPending = true;
	if (rec?.giftNew) {
		msg.gift = { n: rec.gift, runs: rec.runs };
		rec.giftNew = false;
	}
	return msg;
}

