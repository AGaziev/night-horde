import { holdsBossSeat } from './boss-items.js';
import { startVoices } from './voice-service.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Hub, sanitizeName } from './game.js';
import { createFixedStep } from './fixed-step.js';
import { runStore, logText } from './runlog.js';
import { readFeedback, saveFeedback } from './feedback.js';
import { createLobbyInvites, inviteCapacity, inviteDelivery } from './lobby-invites.js';
import { LIVING_PROTOCOL } from '../public/js/snapshot-codec.js';
import { plainItemClients } from './boss-item-snapshot.js';
import { PROTO, EVENT_RESUME_PROTO, clientProto } from './snapshot-codec.js';
import { TICK_HZ, GAME_VERSION, MAX_PLAYERS, smithyEnabled, forgeItemsEnabled, forgeLevelsEnabled } from '../public/shared/content.js';
import { ProgressStore, vibeBackend, bitrixUid, progressMsg, progressJson, unlockedOf, isoWeek, hatMsg } from './storage.js';
import { shopError, utcDay, OG_DAY_CAP } from '../public/shared/shop.js';
import { campFiles } from './camp-assets.js';
import { runOgarki } from './wallet.js';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const MAX_BODY = 64 * 1024;
const DISCONNECT_GRACE_MS = 20_000;
// v19: during a run a dropped player is kept this long (the hero lies down at once, allies can lift it).
const PLAY_GRACE_MS = 120_000;
const UNUSED_SESSION_MS = 60_000;
const SSE_HEARTBEAT_MS = 10_000;
const WS_PING_MS = 20_000;
const MAX_BUFFERED = 1 << 20;
const MSG_RATE_PER_SEC = 120;
const SID_RE = /^(?<sid>[A-Za-z0-9_-]{8,64})(?:\.(?<tab>[1-9]\d{0,15}))?$/;
const TEMP_RUNS_DIR = '/tmp/horde-runs';
const persistentRuns = process.env.NODE_ENV === 'production' && !process.env.HORDE_RUNS_DIR;
const RUNS_DIR = process.env.HORDE_RUNS_DIR || (persistentRuns ? '/opt/data/runs' : TEMP_RUNS_DIR);

runStore.persist(RUNS_DIR, persistentRuns ? TEMP_RUNS_DIR : null);

const FEEDBACK_FILE = path.join(RUNS_DIR, 'feedback.json');
const MAX_FORM_BYTES = 8 * 1024;
const FEEDBACK_MAX_COMMENT = 1000;
const FEEDBACK_INTERVAL_MS = 10_000;
const FEEDBACK_RATINGS = new Set(['easy', 'right', 'hard']);

// v22: player progress in the Vibecode app storage; without the key everything stays in the browser.
const STORAGE_TICK_MS = 2_000;
const APP_KEY = process.env.VIBE_APP_KEY || '';
const lobbyInvites = createLobbyInvites({
	key: APP_KEY, serverId: process.env.HORDE_VIBE_SERVER_ID, origin: process.env.HORDE_APP_ORIGIN,
});
const inviteTimes = new Map();
const INVITE_COOLDOWN = 15_000;
const START_DELAYS = new Set([1, 3, 5, 10, 15, 30]);
// Only for local test runs: a key prefix such as «selftest/» (letters, digits, - _ /), empty on production.
const STORAGE_PREFIX = /^[A-Za-z0-9_-]+\/$/.test(process.env.HORDE_STORAGE_PREFIX ?? '') ? process.env.HORDE_STORAGE_PREFIX : '';
const progressBackend = APP_KEY ? vibeBackend(APP_KEY, { prefix: STORAGE_PREFIX }) : null;
const store = new ProgressStore({
	backend: progressBackend,
	onLoaded: uid => sendProgress(uid),
	onVowSave: uid => sendProgress(uid, true),
	onCosSave: uid => sendProgress(uid, true),
});
console.log(`storage: ${store.enabled ? `on${STORAGE_PREFIX ? `, prefix ${STORAGE_PREFIX}` : ''}` : 'off (no VIBE_APP_KEY)'}`);

const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.wasm': 'application/wasm',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.mp4': 'video/mp4',
	'.ico': 'image/x-icon',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8',
	'.map': 'application/json; charset=utf-8',
};

// --- sessions ---

const sessions = new Map(); // sid -> session
const byPid = new Map(); // pid -> session
let nextPid = 1;
let guestNo = 0;

const hub = new Hub((pid, msg, json) => {
	const s = byPid.get(pid);
	if (s?.conn) {
		const room = hub.players.get(pid)?.room;
		if (room?.daily && (clientProto.get(pid) ?? 0) < PROTO && !['welcome', 'err'].includes(msg.t)) return;
		if (msg.t === 'welcome') msg = { ...msg, voiceKey: s.conn.voiceKey };
		s.conn.send(json ?? JSON.stringify(msg), msg.t === 's');
	}
}, { smithy: smithyEnabled(process.env.HORDE_SMITHY), forgeItems: forgeItemsEnabled(process.env.HORDE_FORGE_ITEMS),
	forgeLevels: forgeLevelsEnabled(process.env.HORDE_FORGE_LEVELS) });
const voices = startVoices(hub, byPid);
hub.isConnected = (pid) => !!byPid.get(pid)?.conn;
// #724: the closed tab took its sid along. The same portal user gets it back and reconnects as after a drop.
hub.onReturn = (pid, seat) => {
	const s = byPid.get(pid), kept = byPid.get(seat);
	if (!s?.uid || !s.conn || s.uid !== kept?.uid) return;
	const tab = ++kept.issuedTab;
	// Старый клиент при возврате сохраняет только sid. Передаём в нём номер именно этой вкладки.
	const sid = s.conn.numbered ? kept.sid : `${kept.sid}.${tab}`;
	s.conn.send(JSON.stringify({ t: 'resume', sid, tab }), false);
};

function headerName(req) {
	const raw = req.headers['x-vibe-user-name-encoded'];
	if (typeof raw !== 'string' || !raw) return '';
	try {
		return sanitizeName(decodeURIComponent(raw));
	} catch {
		return '';
	}
}

function createSession(req) {
	const sid = crypto.randomBytes(16).toString('base64url');
	const pid = nextPid++;
	const portalName = headerName(req);
	const name = portalName || `Игрок ${++guestNo}`;
	// Only a numeric X-Vibe-User-Id is a portal user; guests and prefixed ids keep progress in the browser.
	const uid = bitrixUid(req.headers['x-vibe-user-id']);
	const s = { sid, pid, uid, portalName, issuedTab: 0, activeTab: 0, migSent: false, conn: null, timer: null, tokens: MSG_RATE_PER_SEC, tokensAt: Date.now() };
	sessions.set(sid, s);
	byPid.set(pid, s);
	hub.addPlayer(pid, name, uid);
	scheduleRemoval(s, UNUSED_SESSION_MS);
	if (uid && store.enabled) {
		store.retain(uid).then((rec) => rec && sendProgress(uid));
	}
	return s;
}

function sendProgress(uid, lookOnly = false) {
	const rec = store.record(uid);
	const progress = progressMsg(store, rec);
	const changed = new Set();
	for (const s of sessions.values()) {
		if (s.uid !== uid) continue;
		s.conn?.send(progressJson(progress, clientProto.get(s.pid)), false);
		// Install the preference before syncUnlocked broadcasts the lobby. A running hero
		// keeps its own copy. A look-only response must not reassign heroes or signs.
		const room = hub.players.get(s.pid)?.room;
		const member = room?.members.get(s.pid);
		if (!member || !rec) continue;
		if (member.cos !== rec.cos) {
			member.cos = rec.cos;
			if (lookOnly && room.state === 'lobby') changed.add(room);
		}
		if (lookOnly) continue;
		syncUnlocked(s);
		syncHat(s);
		if (room.state === 'play') member.nextWear = rec.wear;
		else {
			delete member.nextWear;
			if (JSON.stringify(member.wear) !== JSON.stringify(rec.wear)) hub.handle(s.pid, { t: 'wear', wear: rec.wear });
		}
	}
	for (const room of changed) room.sendLobby();
}

// Totals and weekly records at the end of a run (called by the room, synchronously, before `over`).
hub.onRunEnd = (info) => {
	const tot = new Map();
	payOgarki(info);
	if (!store.enabled || info.daily) return tot;
	for (const st of info.stats) {
		const s = byPid.get(st.pid);
		// #9: a catch-up hero (ach: null) gets neither run totals nor a weekly record for this run.
		if (!s?.uid || !st.ach) continue;
		const t = store.addRun(s.uid, { ach: st.ach, duos: info.duos.get(st.pid) });
		if (t) tot.set(st.pid, t);
		store.addResult(s.uid, {
			name: s.portalName || st.name, hero: st.hero, win: info.win, lord: info.grade === 2, time: info.time, kills: st.kills,
			mode: info.mode, players: info.players, at: Date.now(), wear: st.wear,
		});
	}
	return tot;
};

// #139/#432: a portal user's огарки join the wallet the server keeps (once per runId) up to the daily cap; the run also
// moves today's weekday board. `og.bal` is the balance after it, `bud` the board's result for the results screen.
// The daily challenge pays the first finished attempt of a UTC day: a second one is shown as already paid.
function payOgarki(info) {
	if (!store.enabled) return;
	const day = utcDay();
	const paid = new Set();
	for (const st of info.stats) {
		const s = byPid.get(st.pid);
		const rec = s?.uid && store.record(s.uid);
		if (!s?.uid || !st.og) continue;
		if (info.daily && rec && rec.dly === day) st.og = runOgarki({ daily: true, dailyPaid: true });
		const r = store.payRun(s.uid, { runId: info.runId, n: st.og.n, daily: !!info.daily, day, bf: st.bf ?? null });
		if (!r) {
			if (rec) st.og.bal = rec.og;
			continue;
		}
		if (r.cut > 0) {
			st.og.lines.push({ k: 'dayCap', label: `Больше ${OG_DAY_CAP} 🕯 за день Свечник не берёт — отдыхай`, v: -r.cut });
			st.og.n -= r.cut;
		}
		st.og.bal = r.bal;
		if (r.bud) st.bud = budView(store.record(s.uid), r.bud);
		paid.add(s.uid);
	}
	// The `prog` after the run carries the new balance, bundles and board to the menu, the lobby and the shop.
	queueMicrotask(() => { for (const uid of paid) sendProgress(uid); });
}

// #432: what the results show of the board after a run: the closed tasks, seals and bundles.
function budView(rec, r) {
	return { ...r, slots: rec?.bud?.slots ?? [], seals: rec?.seals ?? 0, hist: rec?.hist ?? [] };
}

// #432 «Круг у костра»: the bank of bundles for a room's circle. A portal user's bundles are the server record's; a
// guest's state comes with `put`, and what happens to it goes back to that browser as `bundle` messages.
function reserved(uid) {
	for (const session of sessions.values()) {
		if (session.uid === uid && hub.players.get(session.pid)?.room?.circle?.laid.has(session.pid)) return true;
	}
	return false;
}
const bundleBank = {
	verifyGuest: true,
	portal: m => !!m.uid && store.enabled,
	busy(m) {
		return this.portal(m) ? reserved(m.uid) || !!store.record(m.uid)?.pendingBundle
			: !!byPid.get(m.pid)?.bundleQueue?.length;
	},
	cases(m, guest) {
		if (m.uid && store.enabled) return store.record(m.uid)?.cases ?? 0;
		return guest?.cases ?? 0;
	},
	state(m, guest) {
		if (m.uid && store.enabled) return store.bundleState(m.uid);
		return guest ? { own: guest.own, vow: guest.vow, fac: guest.fac, pity: guest.pity, cases: guest.cases } : null;
	},
	opened(m, content, day, id) {
		if (m.uid && store.enabled) {
			if (!store.bundleOpened(m.uid, content, day, id)) return false;
			queueMicrotask(() => sendProgress(m.uid));
		} else toGuest(m.pid, { t: 'bundle', op: 'opened', id, content, day });
	},
	receive(m, content, day, by, id) {
		if (m.uid && store.enabled) {
			store.bundleReceive(m.uid, content, day, by, id);
			queueMicrotask(() => sendProgress(m.uid));
		} else toGuest(m.pid, { t: 'bundle', op: 'got', id, content, day, by });
	},
};
// A guest's bundle lives in their browser: what the circle did to it waits in the session while the connection is
// down and is sent once when the same session comes back (attach), in order.
function toGuest(pid, msg) {
	const s = byPid.get(pid);
	if (!s) return;
	// One outstanding opening per session. A socket write is not a storage acknowledgement.
	(s.bundleQueue ??= []).push(msg);
	if (clientProto.get(pid) === PROTO) s.conn?.send(JSON.stringify(msg), false);
}
hub.bundles = bundleBank;

function scheduleRemoval(s, ms) {
	clearTimeout(s.timer);
	s.timer = setTimeout(() => {
		if (s.conn) return;
		if (holdsBossSeat(hub.players.get(s.pid)?.room, s.pid)) return scheduleRemoval(s, PLAY_GRACE_MS);
		sessions.delete(s.sid);
		byPid.delete(s.pid);
		if (s.uid) store.release(s.uid);
		clientProto.delete(s.pid);
		plainItemClients.delete(s.pid);
		hub.removePlayer(s.pid);
	}, ms);
}

// Clients announce their protocol as ?v=; a tab opened before an update has none and keeps getting plain snapshots.
function protoOf(url) {
	const v = Number(url.searchParams.get('v'));
	return Number.isInteger(v) && v > 0 ? v : 10;
}

function tabOf(url) {
	return Number(url.searchParams.get('tab') ?? SID_RE.exec(url.searchParams.get('sid')).groups.tab ?? 0);
}

function attach(s, conn, url) {
	// Номер выдаётся при открытии страницы. После обрыва вкладка приходит со своим прежним номером.
	conn.numbered = url.searchParams.has('tab');
	const tab = tabOf(url);
	if (!Number.isSafeInteger(tab) || tab < s.activeTab || tab > s.issuedTab) {
		conn.close('replaced');
		return;
	}
	const proto = protoOf(url);
	const p = hub.players.get(s.pid);
	const room = p?.room;
	const resumeEvents = room?.canResumeEvents(s.pid, proto);
	// В классическом бою старая открытая вкладка может переключить транспорт с WS на SSE.
	const classicTransportSwitch = s.conn && s.conn.sse !== conn.sse && tab === s.activeTab
		&& !room?.eventSlots && clientProto.get(s.pid) === proto;
	const tooOldForRun = room?.state === 'play' && !room.daily && proto < EVENT_RESUME_PROTO && !classicTransportSwitch;
	conn.living = url.searchParams.get('living') === LIVING_PROTOCOL && proto === PROTO;
	if (tooOldForRun || (room?.isLiving && !conn.living) || (proto !== PROTO && !resumeEvents && (room?.isHorde || room?.smithyClock || room?.requiresGuardProtocol()))) {
		// An incompatible reconnect must not take over a compatible session or receive unsupported battle state.
		conn.send(JSON.stringify({ t: 'welcome', v: PROTO, pid: s.pid, name: p.name, room: p.room.code }), false);
		conn.send(JSON.stringify({ t: 'err', msg: 'Игра обновилась — обновите страницу (F5), чтобы играть дальше' }), false);
		conn.close();
		return;
	}
	if (room?.daily && proto < PROTO) {
		// Same as above: deny before the live connection is replaced and its protocol overwritten.
		conn.send(JSON.stringify({ t: 'welcome', pid: s.pid, name: p.name, room: room.code, v: PROTO }), false);
		conn.send(JSON.stringify({ t: 'err', msg: 'Обновите страницу, чтобы участвовать в испытании дня' }), false);
		conn.close();
		return;
	}
	const old = s.conn;
	s.activeTab = tab;
	conn.voiceKey = crypto.randomUUID();
	s.conn = conn;
	clearTimeout(s.timer);
	s.timer = null;
	if (old) old.close('replaced');
	const protocolChanged = clientProto.get(s.pid) !== proto;
	clientProto.set(s.pid, proto);
	if (url.searchParams.get('kit') === '1') plainItemClients.delete(s.pid);
	else plainItemClients.add(s.pid);
	hub.setOffline(s.pid, false);
	hub.welcome(s.pid, protocolChanged);
	conn.send(progressJson(progressMsg(store, s.uid ? store.record(s.uid) : null), proto), false);
	if (proto === PROTO) for (const msg of s.bundleQueue ?? []) conn.send(JSON.stringify(msg), false);
	if (proto !== PROTO && !resumeEvents) conn.send(JSON.stringify({ t: 'err', msg: 'Игра обновилась — обновите страницу (F5), чтобы играть дальше' }), false);
}

function detach(s, conn) {
	if (s.conn !== conn) return;
	s.conn = null;
	if (sessions.get(s.sid) !== s) return;
	const inRun = hub.inRun(s.pid);
	scheduleRemoval(s, inRun ? PLAY_GRACE_MS : DISCONNECT_GRACE_MS);
	hub.setOffline(s.pid, true); // #708: a sandbox of the lobby waits too
}

function allowMessage(s) {
	const now = Date.now();
	s.tokens = Math.min(MSG_RATE_PER_SEC, s.tokens + ((now - s.tokensAt) / 1000) * MSG_RATE_PER_SEC);
	s.tokensAt = now;
	if (s.tokens < 1) return false;
	s.tokens--;
	return true;
}

// v22 messages that need the session's portal user: the browser's progress handed over once, the weekly top.
function handleProgress(s, msg) {
	// Read back an uncertain shop write on this connection only. Never accept a client uid.
	if (msg.t === 'shopSync') {
		if (s.uid && Number.isSafeInteger(msg.seq)) {
			const prog = progressMsg(store, store.record(s.uid));
			s.conn?.send(progressJson({ ...prog, shopSync: msg.seq }, clientProto.get(s.pid)), false);
		}
		return true;
	}
	// v59 also receives prog, but cannot display the transition. Only a capable client claims it.
	if (msg.t === 'signNotice') {
		if (s.uid && s.conn) {
			const text = store.takeSignNotice(s.uid);
			if (text) s.conn.send(JSON.stringify({ t: 'signNotice', text }), false);
		}
		return true;
	}
	if (msg.t === 'mig') {
		const rec = s.uid && store.record(s.uid);
		if (!rec || s.migSent) return true;
		s.migSent = true;
		store.migrate(s.uid, msg);
		sendProgress(s.uid);
		return true;
	}
	if (msg.t === 'top') {
		const week = isoWeek();
		const rows = store.enabled ? store.top(week, s.uid) : null;
		s.conn?.send(JSON.stringify({ t: 'top', week, rows, off: !store.enabled }), false);
		// Not read yet: the answer follows the read; a failed read says «unavailable» instead of loading forever.
		if (store.enabled && !rows) store.loadBoard(week).then((r) => s.conn?.send(JSON.stringify({ t: 'top', week, rows: r ? store.top(week, s.uid) : null, off: !r }), false));
		return true;
	}
	return false;
}

// For a portal user with a read object the server, not the browser, says which heroes are open.
function serverUnlocked(s) {
	const rec = s.uid && store.record(s.uid);
	return rec ? unlockedOf(rec) : null;
}
function syncUnlocked(s) {
	const list = serverUnlocked(s);
	if (list && hub.players.get(s.pid)?.room) hub.handle(s.pid, { t: 'heroes', heroes: list });
}

// Guests use the old room command. A portal read failure never grants guest privileges.
function serverCos(s, msg) {
	if (!s.uid || !store.enabled) return msg;
	if (msg.t !== 'cos') return { ...msg, cos: store.record(s.uid)?.cos ?? null };
	const error = store.chooseCos(s.uid, msg, hub.players.get(s.pid)?.room, s.pid);
	sendProgress(s.uid, true);
	if (error) s.conn?.send(JSON.stringify({ t: 'err', cos: true, msg: error }), false);
	return null;
}

// #139: «Лавка Свечника» of a portal user with a read object: the server checks the price and the wallet and keeps them.
// A guest's wallet is in the browser: the server passes the worn items on, like the guest's hero list.
const SHOP_MSGS = new Set(['vow', 'wear', 'open', 'buyCase', 'swap']);
function serverWallet(s, msg) {
	const rec = s.uid && store.record(s.uid);
	if (SHOP_MSGS.has(msg.t)) {
		if (!rec && !(s.uid && store.enabled)) return msg.t === 'wear' && !hub.inRun(s.pid) ? msg : null;
		const r = !rec ? { code: 'wait' } : hub.inRun(s.pid) ? { code: 'run' }
			: msg.t === 'open' && reserved(s.uid) ? { code: 'circle' }
			: store.shop(s.uid, msg);
		if (!r.ok) {
			s.conn?.send(JSON.stringify({ t: 'err', msg: shopError(r.code, r.need), shop: r.code, shopAction: msg.t }), false);
			sendProgress(s.uid);
			return null;
		}
		// The roll is the server's: the client plays the opening of exactly this content.
		if (msg.t === 'open') s.conn?.send(JSON.stringify({ t: 'opened', content: r.content }), false);
		sendProgress(s.uid);
		if (msg.t === 'vow') s.conn?.send(JSON.stringify({ t: 'vowed' }), false);
		if (msg.t === 'wear') {
			s.conn?.send(JSON.stringify({ t: 'worn' }), false);
		}
		return null;
	}
	return s.uid && store.enabled ? { ...msg, wear: rec?.wear ?? null } : msg;
}

// #138: the hat, like the look (rules in storage.js hatMsg); a room also gets the totals of mid-run hat openings.
function serverHat(s, msg) {
	const r = hatMsg(store, s.uid, msg);
	if (r.err) {
		s.conn?.send(JSON.stringify({ t: 'err', msg: r.err }), false);
		return null;
	}
	if (r.changed) sendProgress(s.uid);
	return r.msg;
}
function syncHat(s) {
	const rec = store.record(s.uid);
	if (rec) hub.players.get(s.pid)?.room?.setHatBase?.(s.pid, rec.hat, rec.ach);
}

function dispatch(s, conn, msg) {
	if (!conn || s.conn !== conn) return;
	if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
	if (!allowMessage(s)) return;
	try {
		const current = hub.players.get(s.pid)?.room;
		const joining = msg.t === 'join' && typeof msg.code === 'string' ? hub.rooms.get(msg.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)) : null;
		if ((joining?.isLiving || (msg.t === 'create' && msg.ruleset === 'living')) && !s.conn?.living) {
			s.conn?.send(JSON.stringify({ t:'err', msg:'Обновите страницу для игры в Орду 2.0' }), false);
			return;
		}
		if ((clientProto.get(s.pid) ?? 0) < PROTO && ((current?.daily && msg.t !== 'leave') || joining?.dailySelected || joining?.daily)) {
			s.conn?.send(JSON.stringify({ t: 'err', msg: 'Обновите страницу, чтобы участвовать в испытании дня' }), false);
			return;
		}
		if (SHOP_MSGS.has(msg.t) || msg.t === 'circle' || msg.t === 'bundleAck') {
			if (clientProto.get(s.pid) !== PROTO) {
				s.conn?.send(JSON.stringify({ t: 'err', shop: 'version', msg: 'Обновите страницу для доступа к Лавке' }), false);
				return;
			}
			if (msg.t === 'bundleAck') {
				s.bundleQueue = s.bundleQueue?.filter(m => m.id !== msg.id || m.op !== msg.op);
				return;
			}
		}
		if (msg.t === 'voice') return voices.handle(s, msg);
		if (handleProgress(s, msg)) return;
		if (msg.t === 'heroes' || msg.t === 'create' || msg.t === 'join') {
			const list = serverUnlocked(s);
			if (list) msg = { ...msg, heroes: list };
		}
		if (msg.t === 'cos' || msg.t === 'create' || msg.t === 'join') {
			msg = serverCos(s, msg);
			if (!msg) return;
		}
		if (msg.t === 'hat' || msg.t === 'create' || msg.t === 'join') {
			msg = serverHat(s, msg);
			if (!msg) return;
		}
		if (SHOP_MSGS.has(msg.t) || msg.t === 'create' || msg.t === 'join') {
			msg = serverWallet(s, msg);
			if (!msg) return;
		}
		hub.handle(s.pid, msg);
	} catch (e) {
		console.error('handle error', e);
	}
}

function parseJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

function getSession(sid) {
	const key = typeof sid === 'string' && SID_RE.exec(sid);
	if (!key) return null;
	const session = sessions.get(key.groups.sid);
	if (!session || (key.groups.tab && Number(key.groups.tab) > session.issuedTab)) return null;
	return session;
}

// --- HTTP ---

function sendText(res, code, text, type = 'text/plain; charset=utf-8') {
	res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
	res.end(text);
}

function sendJson(res, code, obj) {
	sendText(res, code, JSON.stringify(obj), 'application/json; charset=utf-8');
}

let camp;
try {
	camp = campFiles(PUBLIC_DIR);
} catch {
	console.warn('Camp assets unavailable, serving original files');
}

function serveStatic(req, res, pathname) {
	if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'method not allowed');
	let rel;
	try {
		rel = decodeURIComponent(pathname);
	} catch {
		return sendText(res, 400, 'bad request');
	}
	if (rel.includes('\0')) return sendText(res, 400, 'bad request');
	if (rel.endsWith('/')) rel += 'index.html';
	const body = camp?.get(rel);
	if (body) {
		res.writeHead(200, { 'Content-Type': MIME[path.extname(rel)], 'Content-Length': body.length, 'Cache-Control': 'no-cache' });
		return res.end(req.method === 'HEAD' ? undefined : body);
	}
	const file = path.resolve(PUBLIC_DIR, '.' + path.posix.normalize('/' + rel));
	if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return sendText(res, 403, 'forbidden');
	function sendFile(file, legacy = false) {
		fs.stat(file, (err, st) => {
			// В уже открытой вкладке мог остаться манифест с прежним именем листа.
			if (legacy && err?.code === 'ENOENT') return sendFile(file.slice(0, -4) + '.webp');
			if (err || !st.isFile()) return sendText(res, 404, 'not found');
			const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
			res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
			if (req.method === 'HEAD') return res.end();
			fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
		});
	}
	sendFile(file, /^\/sprites\/(?:[\w-]+\/)*[\w-]+\.png$/.test(rel));
}

function handleSession(req, res, url) {
	const existing = getSession(url.searchParams.get('sid'));
	const s = existing ?? createSession(req);
	sendJson(res, 200, { sid: s.sid, tab: ++s.issuedTab, name: hub.players.get(s.pid)?.name ?? '', invites: !!lobbyInvites, portal: !!s.uid });
}

function handleEvents(req, res, url) {
	const s = getSession(url.searchParams.get('sid'));
	if (!s) return sendJson(res, 404, { err: 'unknown sid' });
	req.socket.setNoDelay(true);
	req.socket.setTimeout(0);
	res.writeHead(200, {
		'Content-Type': 'text/event-stream; charset=utf-8',
		'Cache-Control': 'no-cache, no-transform',
		'Connection': 'keep-alive',
		'X-Accel-Buffering': 'no',
	});
	// Padding pushes the first bytes through proxies that buffer small responses.
	res.write(`: ${' '.repeat(2048)}\n\n`);
	const hb = setInterval(() => res.write(': hb\n\n'), SSE_HEARTBEAT_MS);
	let closed = false;
	const conn = {
		sse: true,
		stream: url.searchParams.get('stream'),
		send(json, droppable) {
			if (closed || (droppable && res.writableLength > MAX_BUFFERED)) return false;
			res.write(`data: ${json}\n\n`);
		},
		close(reason) {
			if (closed) return;
			closed = true;
			clearInterval(hb);
			res.end(reason === 'replaced' ? 'event: replaced\ndata: {}\n\n' : undefined);
		},
	};
	res.on('close', () => {
		closed = true;
		clearInterval(hb);
		detach(s, conn);
	});
	attach(s, conn, url);
}

function handleSend(req, res, url) {
	if (req.method !== 'POST') return sendText(res, 405, 'method not allowed');
	const s = getSession(url.searchParams.get('sid'));
	if (!s) {
		req.resume();
		return sendJson(res, 404, { err: 'unknown sid' });
	}
	// Запоминаем получателя до чтения тела. dispatch ещё раз проверит соединение перед командой.
	const conn = s.conn;
	const sender = conn?.sse && tabOf(url) === s.activeTab && url.searchParams.get('stream') === conn.stream ? conn : null;
	const chunks = [];
	let size = 0;
	let tooBig = false;
	req.on('data', (c) => {
		if (tooBig) return;
		size += c.length;
		if (size > MAX_BODY) {
			tooBig = true;
			sendText(res, 413, 'too large');
			req.destroy();
			return;
		}
		chunks.push(c);
	});
	req.on('end', () => {
		if (tooBig) return;
		res.writeHead(204, { 'Cache-Control': 'no-store' });
		res.end();
		const data = parseJson(Buffer.concat(chunks).toString('utf8'));
		if (Array.isArray(data)) for (const m of data.slice(0, 64)) dispatch(s, sender, m);
		else dispatch(s, sender, data);
	});
}

async function readSmallJson(req, res) {
	if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
		req.resume();
		return sendJson(res, 415, { err: 'expected JSON' });
	}
	let size = 0;
	const chunks = [];
	for await (const chunk of req.iterator({ destroyOnReturn: false })) {
		size += chunk.length;
		if (size > MAX_FORM_BYTES) {
			req.resume();
			return sendJson(res, 413, { err: 'body too large' });
		}
		chunks.push(chunk);
	}
	return parseJson(Buffer.concat(chunks).toString('utf8'));
}

async function handleFeedback(req, res) {
	try {
		if (req.method === 'GET') {
			const portalSession = /^Bearer vibe_session_[A-Za-z0-9_-]+$/.test(req.headers['x-vibe-authorization'] ?? '');
			if (!portalSession || req.headers['x-vibe-user-role'] !== 'ADMIN' || !bitrixUid(req.headers['x-vibe-user-id'])) {
				return sendJson(res, 403, { err: 'forbidden' });
			}
			return sendJson(res, 200, { feedback: readFeedback(FEEDBACK_FILE).map(({ uid, ...row }) => row).reverse() });
		}
		if (req.method !== 'POST') return sendText(res, 405, 'method not allowed');
		const data = await readSmallJson(req, res);
		if (res.writableEnded) return;
		if (!data || typeof data !== 'object' || Array.isArray(data)) return sendJson(res, 400, { err: 'invalid feedback' });
		const session = getSession(data.sid);
		if (!session) return sendJson(res, 401, { err: 'unknown sid' });
		const rating = data.rating ?? null;
		const rawComment = data.comment ?? '';
		if (typeof rawComment !== 'string' || rawComment.length > FEEDBACK_MAX_COMMENT || (rating !== null && !FEEDBACK_RATINGS.has(rating))) {
			return sendJson(res, 400, { err: 'invalid feedback' });
		}
		const comment = rawComment.trim();
		if (!rating && !comment) return sendJson(res, 400, { err: 'empty feedback' });
		// Difficulty ratings feed balance: only a portal participant rates an archived run, once per run.
		const record = typeof data.runId === 'string' ? runStore.getRecord(data.runId) : null;
		const uid = bitrixUid(req.headers['x-vibe-user-id']);
		if (rating && !record) return sendJson(res, 400, { err: 'run required' });
		if (record && !(uid && uid === session.uid && record.uids.includes(uid))) {
			return sendJson(res, 403, { err: 'not a participant' });
		}
		const now = Date.now();
		if (now - (session.feedbackAt ?? 0) < FEEDBACK_INTERVAL_MS) {
			res.setHeader('Retry-After', String(Math.ceil((FEEDBACK_INTERVAL_MS - (now - session.feedbackAt)) / 1000)));
			return sendJson(res, 429, { err: 'too many requests' });
		}
		const runId = record?.log.id ?? null;
		saveFeedback(FEEDBACK_FILE, { at: new Date(now).toISOString(), v: GAME_VERSION, runId, rating, comment, ...(rating ? { uid } : {}) });
		session.feedbackAt = now;
		return sendJson(res, 201, { ok: true });
	} catch (e) {
		if (res.destroyed) return;
		console.error('feedback:', e.code ?? e.name);
		return sendJson(res, 503, { err: 'feedback unavailable' });
	}
}

async function handleLobbyInvites(req, res, url) {
	if (req.method !== 'GET' && req.method !== 'POST') return sendText(res, 405, 'method not allowed');
	const reject = (status, error) => { req.resume(); return sendJson(res, status, { error }); };
	if (!lobbyInvites) return reject(503, 'Приглашения недоступны.');
	const session = getSession(url.searchParams.get('sid'));
	const uid = bitrixUid(req.headers['x-vibe-user-id']);
	const authorization = req.headers['x-vibe-authorization'] ?? '';
	if (!session?.conn || !uid || uid !== session.uid || !/^Bearer vibe_session_[A-Za-z0-9_-]+$/.test(authorization)) {
		return reject(401, 'Откройте игру из Битрикс24, чтобы приглашать сотрудников.');
	}
	const code = url.searchParams.get('room');
	const room = hub.hostLobby(session.pid, code);
	if (!room) return reject(403, 'Приглашать сотрудников может только хост комнаты.');

	try {
		if (req.method === 'GET') {
			const employees = await lobbyInvites.list();
			if (hub.hostLobby(session.pid, code) !== room) return reject(409, 'Комната изменилась. Откройте форму ещё раз.');
			const members = new Set([...room.members.values()].map((member) => member.uid));
			const batch = room.inviteBatch?.startsAt === room.startsAt ? room.inviteBatch : null;
			return sendJson(res, 200, { employees: employees.filter(({ id }) => !members.has(id)), slots: inviteCapacity(room, MAX_PLAYERS),
				warning: lobbyInvites.warning, delivery: batch?.result ?? null, startsAt: room.startsAt,
				batchId: room.inviteBatch?.id ?? null, revision: room.inviteRevision, serverNow: Date.now() });
		}
		const input = await readSmallJson(req, res);
		if (res.writableEnded) return;
		if (!START_DELAYS.has(input?.minutes) || !Array.isArray(input?.ids) || input.ids.length > (room.maxMembers ?? MAX_PLAYERS) - 1
			|| input.ids.some((id) => !bitrixUid(id))) {
			return reject(400, 'Проверьте время старта и список сотрудников.');
		}
		const ids = [...new Set(input.ids)];
		const batch = room.inviteBatch;
		const requestedRetry = input.startsAt != null || input.batchId != null;
		if (requestedRetry && (typeof input.batchId !== 'string' || !input.batchId)) {
			return reject(409, 'Обновите страницу игры, чтобы повторить недоставленные приглашения.');
		}
		const retry = requestedRetry && room.startsAt !== null && batch?.startsAt === room.startsAt
			&& typeof input.batchId === 'string' && input.batchId === batch.id && input.startsAt === batch.startsAt;
		if (requestedRetry && !retry) return reject(409, 'Эта рассылка уже отменена или изменена. Откройте форму ещё раз.');
		if (room.startsAt !== null && !retry) return reject(409, 'Отсчёт уже идёт.');
		if (retry && (batch.sending || ids.some((id) => !batch.ids.includes(id)))) return reject(409, 'Дождитесь результата текущей отправки.');
		const employees = await lobbyInvites.list(true);
		// Access lookup can outlive a WS cancel/restart, host change, or room start.
		// A retry belongs only to the exact batch/deadline captured before the await.
		if (!session.conn || hub.hostLobby(session.pid, code) !== room
			|| (retry && (room.inviteBatch !== batch || input.batchId !== batch.id || room.startsAt !== batch.startsAt))) {
			return reject(409, 'Отсчёт или комната изменились. Откройте форму ещё раз.');
		}
		const allowed = new Set(employees.map(({ id }) => id));
		if (ids.some((id) => !allowed.has(id))) return reject(409, 'Список доступа изменился. Откройте форму ещё раз.');
		const members = new Set([...room.members.values()].map((member) => member.uid));
		if (ids.includes(uid) || ids.filter((id) => !members.has(id)).length > inviteCapacity(room, MAX_PLAYERS)) {
			return reject(409, 'В комнате изменилось число свободных мест. Откройте форму ещё раз.');
		}
		const now = Date.now();
		if (!retry && ids.length && (inviteTimes.get(uid) ?? 0) > now) return reject(429, 'Подождите несколько секунд перед новой отправкой.');
		const startsAt = retry ? batch.startsAt : now + input.minutes * 60_000;
		const delivery = retry ? batch : { id: crypto.randomUUID(), startsAt, minutes: input.minutes, ids, result: null };
		if (!session.conn || (retry ? hub.hostLobby(session.pid, code) !== room : !hub.scheduleStart(room, session.pid, startsAt, delivery))) {
			return reject(409, 'Комната изменилась или отсчёт уже идёт.');
		}
		// Set synchronously before awaiting the platform: concurrent retries cannot send duplicates.
		if (delivery.sending) return reject(409, 'Дождитесь результата текущей отправки.');
		delivery.sending = true;
		room.inviteBatch = delivery;
		if (ids.length && !retry) {
			for (const [id, until] of inviteTimes) if (until <= now) inviteTimes.delete(id);
			inviteTimes.set(uid, now + INVITE_COOLDOWN);
		}
		try {
			const membersNow = new Set([...room.members.values()].map((member) => member.uid));
			const recipients = (retry ? ids : delivery.ids).filter((id) => !membersNow.has(id));
			const result = await lobbyInvites.send(recipients, authorization, {
				code, startsAt, ruleset: room.ruleset, batchId: delivery.id, minutes: delivery.minutes, host: session.portalName || 'Хост',
			}, delivery.result?.recipients);
			const outcomes = new Map((delivery.result?.recipients ?? []).map((r) => [r.id, r]));
			for (const recipient of result.recipients) outcomes.set(recipient.id, recipient);
			delivery.result = inviteDelivery([...outcomes.values()]);
		} finally { delivery.sending = false; }
		// A complete, confirmed rejection should not leave a scheduled empty lobby behind.
		if (delivery.result.failed > 0 && delivery.result.sent === 0 && delivery.result.unknown === 0) {
			if (room.inviteBatch === delivery && room.cancelStart(startsAt) && room.size === 0) hub.rooms.delete(room.code);
		}
		return sendJson(res, 200, { active: room.inviteBatch === delivery && room.startsAt === startsAt, startsAt,
			batchId: delivery.id, revision: room.inviteBatch === delivery ? room.inviteRevision : delivery.revision, serverNow: Date.now(), ...delivery.result });
	} catch {
		if (!res.destroyed) return reject(503, 'Не удалось получить доступ к Битрикс24. Попробуйте ещё раз.');
	}
}

// Only the release runner can ask the deployed process to check its data paths.
async function handleDeployStatus(req, res) {
	const sha = process.env.HORDE_DEPLOY_SHA;
	if (!persistentRuns || !progressBackend || !/^[a-f0-9]{40}$/.test(sha ?? '')) return sendText(res, 404, 'not found');
	if (req.method !== 'POST') return sendText(res, 405, 'method not allowed');
	try {
		const body = await readSmallJson(req, res);
		if (res.writableEnded) return;
		const { nonce, signature } = body ?? {};
		if (typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce)
			|| typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return sendText(res, 403, 'forbidden');
		const expected = crypto.createHmac('sha256', APP_KEY).update(`${sha}:${nonce}`).digest();
		if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), expected)) return sendText(res, 403, 'forbidden');
		const probe = 'deploy/probe.json';
		if (await progressBackend.get(probe) !== JSON.stringify(nonce)) return sendText(res, 409, 'probe unavailable');

		const directory = fs.mkdtempSync(path.join(RUNS_DIR, '.deploy-check-'));
		try {
			const file = path.join(directory, 'probe');
			fs.writeFileSync(file, nonce, { flush: true, mode: 0o600 });
			if (fs.readFileSync(file, 'utf8') !== nonce) throw new Error('archive probe');
		} finally {
			fs.rmSync(directory, { recursive: true, force: true });
		}
		await progressBackend.put(probe, JSON.stringify(`ok:${nonce}`));
		return sendJson(res, 200, { sha, archive: true, progress: true });
	} catch {
		return sendText(res, 503, 'data verification failed');
	}
}

// GET /api/runs — recent runs; /api/runs/:id — full log (JSON), /api/runs/:id.txt — summary + JSON.
function handleRuns(req, res, p) {
	if (req.method !== 'GET') return sendText(res, 405, 'method not allowed');
	if (p === '/api/runs' || p === '/api/runs/') return sendJson(res, 200, { runs: runStore.list() });
	if (p === '/api/runs/history') return sendJson(res, 200, runStore.history(bitrixUid(req.headers['x-vibe-user-id'])));
	const m = /^\/api\/runs\/([A-Za-z0-9]{6})(\.txt|\.json|\.summary|\.card)?$/.exec(p);
	if (!m) return sendText(res, 404, 'not found');
	const id = m[1].toUpperCase();
	if (m[2] === '.card') {
		const card = runStore.getCard(id);
		return card ? sendJson(res, 200, card) : sendText(res, 404, 'not found');
	}
	const log = runStore.get(id);
	if (!log) return sendText(res, 404, 'not found');
	if (m[2] === '.summary') return sendText(res, 200, log.summary.join('\n'));
	if (m[2] === '.txt') return sendText(res, 200, logText(log));
	sendJson(res, 200, log);
}

const server = http.createServer((req, res) => {
	let url;
	try {
		url = new URL(req.url, 'http://localhost');
	} catch {
		return sendText(res, 400, 'bad request');
	}
	const p = url.pathname;
	if (p === '/api/deploy-status') return handleDeployStatus(req, res);
	if (p === '/health') return sendText(res, 200, 'ok');
	if (p === '/api/session') return handleSession(req, res, url);
	if (p === '/api/events') return handleEvents(req, res, url);
	if (p === '/api/send') return handleSend(req, res, url);
	if (p === '/api/feedback') return handleFeedback(req, res);
	if (p === '/api/lobby/invites') return handleLobbyInvites(req, res, url);
	if (p === '/api/runs' || p.startsWith('/api/runs/')) return handleRuns(req, res, p);
	if (p === '/api/busy') return sendJson(res, 200, { ...hub.busy(), v: GAME_VERSION, storage: store.enabled });
	if (p.startsWith('/api/')) return sendText(res, 404, 'not found');
	serveStatic(req, res, p);
});

// --- WebSocket ---

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY, perMessageDeflate: false });

server.on('upgrade', (req, socket, head) => {
	let url;
	try {
		url = new URL(req.url, 'http://localhost');
	} catch {
		return socket.destroy();
	}
	if (url.pathname !== '/ws') return socket.destroy();
	const s = getSession(url.searchParams.get('sid'));
	wss.handleUpgrade(req, socket, head, (ws) => {
		if (!s) return ws.close(4001, 'unknown sid');
		socket.setNoDelay(true);
		let alive = true;
		const conn = {
			send(json, droppable) {
				if (ws.readyState !== ws.OPEN || (droppable && ws.bufferedAmount > MAX_BUFFERED)) return false;
				ws.send(json);
			},
			close(reason) {
				if (reason === 'replaced') ws.close(4000, reason);
				else ws.close();
			},
		};
		ws.on('pong', () => {
			alive = true;
		});
		const ping = setInterval(() => {
			if (!alive) return ws.terminate();
			alive = false;
			ws.ping();
		}, WS_PING_MS);
		ws.on('message', (data, isBinary) => {
			if (!isBinary) dispatch(s, conn, parseJson(data.toString('utf8')));
		});
		ws.on('close', () => {
			clearInterval(ping);
			detach(s, conn);
		});
		ws.on('error', () => {});
		attach(s, conn, url);
	});
});

// --- game loop: one interval for all rooms ---

// Fixed steps with catch-up (see fixed-step.js): short event-loop stalls are caught up, longer ones are dropped.
const ticker = createFixedStep({ hz: TICK_HZ, start: performance.now() });
setInterval(() => {
	const steps = ticker.advance(performance.now());
	try {
		for (let i = 0; i < steps; i++) hub.tick(ticker.dt);
	} catch (e) {
		ticker.reset();
		console.error('tick error', e);
	}
}, 1000 / TICK_HZ);

if (store.enabled) {
	setInterval(() => store.tick(), STORAGE_TICK_MS).unref();
	store.loadBoard(isoWeek());
}

// A deploy stops the process: what is still in the cache goes to the storage first (up to 5 s).
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
	process.on(sig, async () => {
		if (stopping) return;
		stopping = true;
		voices.stop();
		hub.finishCircles(); // #432: a bundle opened in the circle is written with its result, not only with its cost
		await store.flush(5_000);
		process.exit(0);
	});
}

server.listen(PORT, () => console.log(`Ночная орда: http://localhost:${PORT}`));
