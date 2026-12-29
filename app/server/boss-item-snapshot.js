import { packKit, packAction, actionPatch } from '../public/shared/boss-item-wire.js';
// Дополнение к общему снимку комнаты. Длительные действия живут на клиенте
// до серверного end. Ключ самодостаточен, дельта приносит только изменения.
export const compactItems = new Set(['lamp','strange-hide','coffin-nail','pin-doll','catcher-glove','duo-chain','cursed-crown']);
export const plainItemClients = new Set();

function changed(a, b) {
	return a !== b && (typeof a !== 'object' || JSON.stringify(a) !== JSON.stringify(b));
}

export class BossItemSnapshot {
	constructor() {
		this.kits = {};
		this.cords = {};
		this.fields = new Map();
	}

	prepare(msg) {
		const kits = {}, patches = {}, cords = {}, ordinary = {};
		for (const [pid, kit] of Object.entries(msg.bossItems ?? {})) {
			if (!kit.ids.some(id => compactItems.has(id))) {
				ordinary[pid] = kit;
				continue;
			}
			const { threads, ...shared } = kit;
			kits[pid] = shared;
			if (threads) {
				// При движении меняется порядок по расстоянию, а состав нитей может быть прежним.
				const ids = threads.map(row => row[0]).sort((a,b) => a-b);
				cords[pid] = ids.length ? [threads[0][4], ...ids] : [];
			}
			const old = this.kits[pid];
			if (!old) patches[pid] = shared;
			else {
				for (const k of new Set([...Object.keys(old), ...Object.keys(shared)])) {
					if (!changed(shared[k], old[k])) continue;
					const patch = patches[pid] ??= {};
					if (shared[k] === undefined) (patch.unset ??= []).push(k);
					else patch[k] = shared[k];
				}
			}
		}
		for (const pid in this.kits) if (!kits[pid]) patches[pid] = null;
		const previousCords = this.cords;
		this.cords = cords;
		this.kits = kits;
		const fields = new Map(), full = [], delta = [], actionUpdates = [], launches = new Map(), hits = [], newHits = [], stops = new Map();
		const ordinaryFields = [];
		for (const f of msg.bossFields ?? []) {
			if (!compactItems.has(f.id)) { ordinaryFields.push(f); continue; }
			const old = this.fields.get(f.key);
			fields.set(f.key, f);
			if (f.id !== 'pin-doll') {
				const row = packAction(f, msg.tm);
				full.push(row);
				if (!old) delta.push(row);
				else {
					const patch = actionPatch(old, f);
					if (patch) actionUpdates.push(patch);
				}
				continue;
			}
			if (f.impact != null) {
				const hit = [f.key,f.pid,f.target,f.toX,f.toY,f.impact];
				hits.push(hit);
				if (old?.impact == null) newHits.push(hit);
			}
			if (f.stopped || (f.impact == null && f.end <= f.arrival)) {
				if (!stops.has(f.pid)) stops.set(f.pid, []);
				stops.get(f.pid).push({row:[f.key,f.end,f.toX,f.toY], fresh:!old || old.end !== f.end || old.stopped !== f.stopped});
			}
			// Даже полёт, который начался и завершился между снимками, попадает в очередь владельца.
			if (!launches.has(f.pid)) launches.set(f.pid, []);
			launches.get(f.pid).push({ f, fresh: !old });
		}
		this.fields = fields;
		const common = (key) => {
			const packet = {}, updates = key ? kits : patches, events = key ? full : delta;
			if (Object.keys(ordinary).length) packet.bossItems = ordinary;
			if (Object.keys(updates).length) packet.kit = Object.entries(updates).map(([pid, patch]) => packKit(pid,patch,msg.tm));
			if (ordinaryFields.length) packet.bossFields = ordinaryFields;
			if (events.length) packet.actions = events;
			if (!key && actionUpdates.length) packet.actionUpdates = actionUpdates;
			const impacts = key ? hits : newHits;
			if (impacts.length) packet.pinHits = impacts;
			return packet;
		};
		const keyFields = common(true), deltaFields = common(false);
		return (pid, key, classic) => {
			if (classic) {
				const shown = {};
				for (const [owner, kit] of Object.entries(msg.bossItems ?? {})) {
					const {threads, ...publicKit} = kit;
					if (Number(owner) === pid && threads)
						publicKit.threads = threads.map(([id,,,r,target]) => [id,0,0,r,target]);
					shown[owner] = publicKit;
				}
				// Старая вкладка умеет показать подтверждённый удар тем же рисунком.
				const impacts = new Set((key ? hits : newHits).map(hit => hit[0]));
				const bossFields = (msg.bossFields ?? []).filter(f => f.id !== 'pin-doll' || impacts.has(f.key));
				return {bossItems:shown,bossFields};
			}
			const packet = { ...(key ? keyFields : deltaFields) };
			if ((key && cords[pid]) || changed(cords[pid], previousCords[pid])) packet.cords = [pid, ...(cords[pid] ?? [])];
			for (const {f, fresh} of launches.get(pid) ?? []) {
				if (key || fresh) {
					const flight = [f.key,pid,f.source,f.target,Math.round(f.x*16),Math.round(f.y*16),f.radius,f.start,f.arrival];
					if (f.end !== f.arrival + .14) flight.push(f.end);
					(packet.pins ??= []).push(flight);
				}
			}
			for (const {row, fresh} of stops.get(pid) ?? []) {
				if (key || fresh) (packet.pinStops ??= []).push(row);
			}
			return packet;
		};
	}
}
