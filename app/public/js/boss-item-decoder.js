import { unpackKit, unpackAction, applyActionPatch } from '../shared/boss-item-wire.js';
import { ENEMIES, ENEMY_TYPES } from '../shared/content.js';

// Храним только сетевое состояние. Предыдущие снимки продолжают рисоваться
// в очереди интерполяции и не должны меняться при приёме следующего пакета.
export class BossItemDecoder {
	constructor() {
		this.kits = {};
		this.fields = new Map();
	}

	apply(s) {
		for (const row of s.kit ?? []) {
			const [pid,patch] = unpackKit(row,s.tm);
			if (patch) {
				const {unset, ...changes} = patch;
				this.kits[pid] = {...this.kits[pid], ...changes};
				for (const k of unset ?? []) delete this.kits[pid][k];
			}
			else delete this.kits[pid];
		}
		const kits = {...s.bossItems, ...this.kits};
		const bodies = new Map();
		if (s.cords) this.cords = s.cords;
		if (this.cords || s.pins || this.fields.size)
			for (let i = 0; i < s.e.length; i += 6) bodies.set(s.e[i], i);
		if (this.cords && kits[this.cords[0]]) {
			const [pid, target, ...linked] = this.cords, to = bodies.get(target);
			const threads = [];
			if (to !== undefined) for (const id of linked) {
				const i = bodies.get(id);
				if (i !== undefined) threads.push([id,s.e[i+2],s.e[i+3],ENEMIES[ENEMY_TYPES[s.e[i+1]]].r,target,s.e[to+2],s.e[to+3]]);
			}
			kits[pid] = {...kits[pid], threads};
		}
		s.bossItems = kits;
		for (const row of s.actions ?? []) {
			const f = unpackAction(row,s.tm);
			this.fields.set(f.key, f);
		}
		for (const row of s.actionUpdates ?? []) {
			const f = this.fields.get(row[0]);
			if (f) this.fields.set(f.key, applyActionPatch(f,row));
		}
		for (const [key,pid,source,target,x,y,radius,start,arrival,end=arrival+.14] of s.pins ?? []) {
			this.fields.set(key, {id:'pin-doll',key,pid,source,target,x:x/16,y:y/16,radius,start,arrival,end});
		}
		for (const [key,end,toX,toY] of s.pinStops ?? []) {
			const f = this.fields.get(key);
			if (f) this.fields.set(key, {...f,end,toX,toY,stopped:true});
		}
		for (const [key,pid,target,toX,toY,impact] of s.pinHits ?? []) {
			const f = this.fields.get(key) ?? {id:'pin-doll',key,pid,target,x:toX,y:toY,start:impact};
			this.fields.set(key, {...f,toX,toY,arrival:impact,impact,end:impact+.14});
		}
		const fields = [...s.bossFields ?? []];
		for (const [key,f] of this.fields) {
			if (f.end < s.tm - .25) { this.fields.delete(key); continue; }
			if (f.id !== 'pin-doll' || f.impact != null || f.stopped) { fields.push(f); continue; }
			const i = bodies.get(f.target);
			if (i === undefined) {
				if (f.toX != null) fields.push({...f,end:Math.min(f.end,s.tm)});
				continue;
			}
			const x = s.e[i+2], y = s.e[i+3], a = Math.atan2(y-f.y,x-f.x);
			const flight = {...f,toX:x-Math.cos(a)*f.radius,toY:y-Math.sin(a)*f.radius};
			this.fields.set(key,flight);
			fields.push(flight);
		}
		s.bossFields = fields;
	}
}
