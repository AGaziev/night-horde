import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { Room, legacySnapshot } from './game.js';
import { PROTO, SnapshotEncoder, clientProto } from './snapshot-codec.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { weaponLevel } from '../public/shared/content.js';

// Issue #120: traps in the world are Codex pixel sheets drawn at their real trigger radius. The radius rides in the
// snapshot row (`tr` [id, x, y, kind, pid, r], PROTO 42), a snare that went off and re-arms is kind 5, pages of an
// older protocol keep 5-wide rows without kind 5, and every sheet follows pm/sprite-audit.md §7.
const SPRITES = new URL('../public/sprites/', import.meta.url);
// The client module imports absolute browser paths; its row width is read from the source.
const TR_STRIDE = +fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').match(/export const TR_STRIDE = (\d+);/)[1];
const SHEETS = {
	trap_jaw: { cell: [160, 160], frames: 3, anchor: [80, 80], bodyRadius: 68 },
	trap_mine: { cell: [128, 128], frames: 3, anchor: [64, 64], bodyRadius: 56 },
	trap_spike: { cell: [64, 64], frames: 2, anchor: [32, 32], bodyRadius: 28 },
	trap_pit: { cell: [160, 160], frames: 2, anchor: [80, 80], bodyRadius: 60 },
	trap_root: { cell: [64, 64], frames: 2, anchor: [32, 40], bodyRadius: 14 },
};

function decodePng(buf) {
	assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'a PNG file');
	let width = 0, height = 0, depth = 0, type = 0, palette = null, trns = null;
	const idat = [];
	for (let off = 8; off < buf.length;) {
		const len = buf.readUInt32BE(off), kind = buf.toString('latin1', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
		if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; type = data[9]; assert.equal(data[12], 0, 'not interlaced'); }
		if (kind === 'PLTE') palette = data;
		if (kind === 'tRNS') trns = data;
		if (kind === 'IDAT') idat.push(data);
		off += 12 + len;
	}
	assert.equal(depth, 8, 'eight bits per sample');
	const channels = { 6: 4, 2: 3, 3: 1 }[type];
	assert.ok(channels, `colour type ${type} is RGBA, RGB or indexed`);
	const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels, px = Buffer.alloc(width * height * 4);
	let prev = Buffer.alloc(stride);
	for (let y = 0; y < height; y++) {
		const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
		for (let i = 0; i < stride; i++) {
			const a = i >= channels ? line[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
			const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
			line[i] = (line[i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
		}
		for (let x = 0; x < width; x++) {
			const o = (y * width + x) * 4;
			if (type === 3) { const k = line[x]; px[o] = palette[k * 3]; px[o + 1] = palette[k * 3 + 1]; px[o + 2] = palette[k * 3 + 2]; px[o + 3] = trns && k < trns.length ? trns[k] : 255; }
			else { for (let ch = 0; ch < channels; ch++) px[o + ch] = line[x * channels + ch]; if (channels === 3) px[o + 3] = 255; }
		}
		prev = line;
	}
	return { width, height, px };
}

const mkRoom = () => {
	const r = new Room('T120', () => {});
	r.addPlayer(1, 'Ловчий', 'knight');
	r.start();
	r.spawn = () => {};
	r.enemies = [];
	const h = r.heroes.get(1);
	h.x = 0; h.y = 0; h.weapons = new Map();
	return r;
};
const rows = (tr, w = TR_STRIDE) => {
	const out = [];
	for (let i = 0; i + w <= tr.length; i += w) out.push(tr.slice(i, i + w));
	return out;
};
const put = (r, type, x, y) => {
	const e = r.spawnEnemy(type, [...r.heroes.values()], 1);
	e.x = x; e.y = y; e.hp = e.maxHp = 1e6; e.speed = 0;
	return e;
};

test('protocol 42: trap rows are 6 wide on both sides', () => {
	assert.equal(PROTO, 59); // #750 the hammers and the anvil of the smith
	assert.equal(TR_STRIDE, 6);
});

test('every trap row carries its real trigger radius, area bonus included', () => {
	const r = mkRoom(), h = r.heroes.get(1);
	h.mods.areaMul = 1.3;
	const L = weaponLevel('traps', 3);
	r.layTrap(h, { x: -200, y: 0, r: L.radius * h.mods.areaMul, dmg: 0, root: 1 });
	r.layTrap(h, { kind: 1, x: -100, y: 0, r: weaponLevel('minefield', 1).trigger, dmg: 0, blastR: 80 });
	r.layTrap(h, { kind: 3, x: 0, y: 100, r: 14, dmg: 0, life: 9 });
	r.layTrap(h, { kind: 4, x: 100, y: 0, r: weaponLevel('pitfall', 1).radius, dmg: 0, blastR: 80 });
	r.time += 1;
	const got = rows(r.snapshot().tr);
	assert.equal(got.length, 4);
	assert.deepEqual(got.map((row) => row[3]), [0, 1, 3, 4]);
	assert.deepEqual(got.map((row) => row[5]), r.traps.map((t) => Math.round(t.r)));
	assert.equal(got[0][5], Math.round(L.radius * 1.3), 'the area bonus grows the drawn zone too');
	assert.equal(got[0][4], 1, 'owner pid stays at index 4');
});

test('a snare that went off and re-arms is kind 5, then open again', () => {
	const r = mkRoom(), h = r.heroes.get(1);
	r.layTrap(h, { x: 120, y: 0, r: 30, dmg: 1, root: 0.2, uses: 2, rearm: 1.8 });
	r.time += 1;
	assert.equal(rows(r.snapshot().tr)[0][3], 0, 'armed: open jaws');
	const e = put(r, 'ghoul', 120, 0);
	r.rebuildGrid();
	r.updateTraps(0.05);
	assert.equal(r.traps.length, 1, 'a two-use snare stays after the first catch');
	assert.equal(rows(r.snapshot().tr)[0][3], 5, 'sprung while it re-arms');
	e.dead = true;
	r.time += 2;
	assert.equal(rows(r.snapshot().tr)[0][3], 0, 'open again after the re-arm');
	// A mine that is not armed yet stays kind 2, as before.
	r.layTrap(h, { kind: 1, x: -120, y: 0, r: 26, dmg: 1, blastR: 80, recharge: 6 });
	assert.equal(rows(r.snapshot().tr)[1][3], 2);
	// A snare that has not gone off yet is still arming, not sprung.
	r.layTrap(h, { x: 0, y: 160, r: 30, dmg: 1 });
	assert.equal(rows(r.snapshot().tr)[2][3], 0);
});

test('pages of an older protocol get 5-wide rows without kind 5; the room only sends them that', () => {
	const msg = { t: 's', tr: [7, 10, 20, 5, 1, 34, 8, -5, 6, 1, 2, 26, 9, 0, 0, 4, 2, 30] };
	assert.deepEqual(legacySnapshot(msg).tr, [7, 10, 20, 0, 1, 8, -5, 6, 1, 2, 9, 0, 0, 4, 2]);
	assert.equal(msg.tr.length, 18, 'the shared message is not changed');
	assert.equal(legacySnapshot({ t: 's', tr: [] }).tr.length, 0);

	const sent = [];
	const r = new Room('T120L', (pid, m, json) => sent.push([pid, m.t, json]));
	r.addPlayer(1, 'Новый', 'knight');
	r.addPlayer(2, 'Старый', 'knight');
	r.start();
	clientProto.set(2, 41); // Exercise the legacy row encoder separately from the co-op start gate.
	try {
		r.spawn = () => {};
		const h = r.heroes.get(1);
		r.layTrap(h, { x: h.x + 60, y: h.y, r: 33, dmg: 0 });
		r.time += 1;
		sent.length = 0;
		r.snapshot();
		const of = (pid) => JSON.parse(sent.find(([p, t]) => p === pid && t === 's')[2]);
		const old = of(2);
		assert.equal(old.tr.length, 5, 'plain snapshot, 5 wide');
		assert.equal(old.tr[3], 0);
		const fresh = new SnapshotDecoder().decode(of(1));
		assert.ok(fresh, 'the new page decodes the key snapshot');
		assert.equal(fresh.tr.length, 6);
		assert.equal(fresh.tr[5], 33);
	} finally {
		clientProto.delete(2);
	}
});

test('#375: две ловушки в одном снимке читаются вкладками с разными версиями', (t) => {
	const versions = [40, 41, 42, 43, PROTO];
	const wire = new Map();
	const r = new Room('T375', (pid, msg, json) => {
		if (msg.t === 's') wire.set(pid, JSON.parse(json));
	});
	for (const pid of versions) r.addPlayer(pid, 'P' + pid, 'knight');
	assert.equal(r.start(), true);
	// После старта в комнату вернулись вкладки со своими версиями.
	for (const pid of versions) clientProto.set(pid, pid);
	t.after(() => { for (const pid of versions) clientProto.delete(pid); });

	const h = r.heroes.get(41);
	r.layTrap(h, { x: 10, y: 20, r: 33, dmg: 1 });
	r.layTrap(h, { x: 30, y: 40, r: 26, dmg: 1, kind: 4 });
	r.traps[0].fired = true;
	r.gems.push({ id: 3, x: 0, y: 0, xp: 1, cool: true });
	const decoder = new SnapshotDecoder();
	for (const radius of [33, 38]) {
		r.traps[0].r = radius;
		const snap = r.snapshot();
		const [first, second] = r.traps;
		const expected = [first.id, 10, 20, 5, 41, radius, second.id, 30, 40, 4, 41, 26];
		for (const version of [40, 41]) assert.deepEqual(wire.get(version).tr, [first.id, 10, 20, 0, 41, second.id, 30, 40, 4, 41]);
		for (const version of [42, 43]) assert.deepEqual(wire.get(version).tr, expected, 'PROTO' + version);
		assert.ok(snap.g[3] >= 4);
		for (const version of [40, 41, 42, 43]) assert.equal(wire.get(version).g[3], snap.g[3] & 3);
		const current = wire.get(PROTO);
		assert.equal(current.K === 1, radius === 33);
		assert.equal(typeof current.sq, 'number');
		const decoded = decoder.decode(current);
		assert.deepEqual(decoded.tr, expected);
		assert.deepEqual(decoded.g, snap.g);
	}
});

test('К19: reader 44 keeps both six-wide traps, sprung status, cooled tier and shot owner semantics', () => {
	const wire = [];
	const r = new Room('OLD44', (pid, m, json) => { if (m.t === 's') wire.push(JSON.parse(json)); });
	r.addPlayer(7, 'Гость', 'ranger', null, null, null, null, null, { weapon: 'w_knife_feather' });
	clientProto.set(7, 44);
	try {
		r.start();
		r.addProjectile(r.heroes.get(7), 'knife', 0, 300, 10, 1, 1, null);
		const tr = [7, 10, 20, 5, 1, 34, 8, -5, 6, 1, 2, 26], g = [1, 1, 2, 6];
		const snap = r.snapshot();
		r.sendSnapshot({ ...snap, tr, g });
		const decoder = new SnapshotDecoder();
		const read = wire.map(msg => decoder.decode(msg)).at(-1);
		assert.deepEqual(read.tr, tr);
		assert.deepEqual(read.g, g);
		const shot = read.fx.find(e => e[0] === 'shot');
		assert.ok(shot && !(shot.length >= 12 && shot[10] >= 0));
	} finally { clientProto.delete(7); }
});

test('the delta codec carries 6-wide trap rows and radius changes', () => {
	const enc = new SnapshotEncoder({ e: 6, g: 4, z: 4, tr: 6, it: 4 }), dec = new SnapshotDecoder();
	const base = { t: 's', tm: 1, p: [], e: [], b: [], g: [], z: [], it: [], fx: [] };
	const seq = [
		[1, 10, 10, 0, 1, 30, 2, 50, 60, 1, 1, 26],
		[1, 10, 10, 5, 1, 30, 2, 50, 60, 2, 1, 26],
		[1, 10, 10, 0, 1, 39, 3, -40, 7, 4, 1, 30],
		[],
	];
	seq.forEach((tr, i) => {
		const out = enc.encode({ ...base, tm: 1 + i / 10, tr });
		const got = dec.decode(JSON.parse(JSON.stringify(i ? out.delta : out.key())));
		assert.deepEqual(got.tr, tr, `snapshot ${i}`);
	});
});

test('trap sheets: manifest entries and strips by pm/sprite-audit.md §7', () => {
	const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', SPRITES), 'utf8'));
	for (const [id, want] of Object.entries(SHEETS)) {
		const m = manifest[id];
		assert.ok(m, `${id} in the manifest`);
		assert.equal(m.file, id + '.png');
		assert.deepEqual(m.cell, want.cell, `${id} cell`);
		assert.equal(m.frames, want.frames, `${id} frames`);
		assert.deepEqual(m.anchor, want.anchor, `${id} anchor`);
		assert.equal(m.bodyRadius, want.bodyRadius, `${id}: bodyRadius art pixels are the trigger radius (render.js scales r / bodyRadius)`);
		const { width, height, px } = decodePng(fs.readFileSync(new URL(m.file, SPRITES)));
		assert.equal(width, m.cell[0] * m.frames, `${id} strip width`);
		assert.equal(height, m.cell[1], `${id} strip height`);
		const colors = new Set();
		let opaque = 0;
		for (let i = 0; i < px.length; i += 4) {
			const a = px[i + 3];
			assert.ok(a === 0 || a === 255, `${id}: alpha only 0/255`);
			if (!a) continue;
			opaque++;
			colors.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
		}
		assert.ok(colors.size <= 24, `${id}: ${colors.size} colours, at most 24`);
		// Clean cell edges: two transparent columns at both sides of every cell (sprites.js crops edge scraps there).
		for (let f = 0; f < m.frames; f++) {
			let used = 0;
			for (let y = 0; y < height; y++) for (const cx of [0, 1, m.cell[0] - 2, m.cell[0] - 1]) used += px[(y * width + f * m.cell[0] + cx) * 4 + 3] ? 1 : 0;
			assert.equal(used, 0, `${id} frame ${f}: clean cell edges`);
		}
		assert.ok(opaque > 0, `${id} is not empty`);
	}
});
