// Номера клеток постоянны, поэтому годятся для коротких строк состояния предметов.
import { BOSS_ITEMS } from './boss-items.js';
const byCell = Object.fromEntries(Object.entries(BOSS_ITEMS).map(([id,v]) => [v.cell,id]));
const keys = ['ids','ready','runes','spent','riseAt','picked','partner','partnerAt','chainLit','pack','packAt',
	'tugAt','glove','releaseAt','flames','flameAt','hide'];
const timeKeys = new Set(['riseAt','picked','partnerAt','chainLit','packAt','tugAt','releaseAt','flameAt']);
const ms = t => Math.round(t * 1000);

// Целые миллисекунды пишем смещением, дробное время такта сохраняем точно:
// попадание и число урона должны открыться в одном кадре.
const packTime = (t, tm) => ms(t)/1000 === t ? ms(t)-ms(tm) : t;
const unpackTime = (v, tm) => Number.isInteger(v) ? (ms(tm)+v)/1000 : v;

export function packKit(pid, patch, tm) {
	const row = [+pid];
	for (const [k,v] of Object.entries(patch ?? {})) {
		if (v === undefined) continue;
		const index = keys.indexOf(k);
		let value = v;
		if (k === 'ids') value = v.map(id => BOSS_ITEMS[id].cell);
		if (k === 'ready') value = Object.entries(v).flatMap(([id,t]) => [BOSS_ITEMS[id].cell,packTime(t,tm)]);
		// Метки состояния HUD хранятся в миллисекундах. Время самого удара идёт отдельно.
		if (timeKeys.has(k) && typeof v === 'number') value = ms(v)-ms(tm);
		row.push(index < 0 ? k : index, value);
	}
	return row;
}

export function unpackKit([pid,...pairs], tm) {
	const patch = {};
	for (let i=0; i<pairs.length; i+=2) {
		const k = keys[pairs[i]] ?? pairs[i];
		let v = pairs[i+1];
		if (k === 'ids') v = v.map(cell => byCell[cell]);
		if (k === 'ready') {
			const times = {};
			for (let j=0; j<v.length; j+=2) times[byCell[v[j]]] = unpackTime(v[j+1],tm);
			v = times;
		}
		if (timeKeys.has(k) && typeof v === 'number') v = unpackTime(v,tm);
		patch[k] = v;
	}
	return [pid, pairs.length ? patch : null];
}

const actionProps = {
	lamp:['angle','reach'], 'strange-hide':['kind','toX','toY'], 'coffin-nail':['target','r'],
	'catcher-glove':['target','toX','toY','fan','arrival','impact'],
};

// Геометрия рисунка точнее экранного пикселя. Сервер считает попадание с полной точностью.
const scale = {x:16,y:16,r:16,reach:16,toX:16,toY:16,angle:10000};
const packValue = (k, v) => scale[k] ? Math.round(v * scale[k]) : v;
const unpackValue = (k, v) => scale[k] ? v / scale[k] : v;

export function packAction(f, tm) {
	const row = [BOSS_ITEMS[f.id].cell,f.key,f.pid,packValue('x',f.x),packValue('y',f.y),packTime(f.start,tm),packTime(f.end,tm)];
	for (const k of actionProps[f.id] ?? []) {
		if (f[k] === undefined) break;
		if (k === 'arrival' || k === 'impact') row.push(packTime(f[k],tm));
		else row.push(packValue(k,f[k]));
	}
	return row;
}

export function unpackAction([cell,key,pid,x,y,start,end,...values], tm) {
	const id = byCell[cell], f = {id,key,pid,x:unpackValue('x',x),y:unpackValue('y',y),start:unpackTime(start,tm),end:unpackTime(end,tm)};
	values.forEach((v,i) => {
		const k = actionProps[id][i];
		if (k === 'arrival' || k === 'impact') f[k] = unpackTime(v,tm);
		else f[k] = unpackValue(k,v);
	});
	return f;
}

const actionKeys = ['x','y','start','end','target','r','toX','toY','fan','arrival','impact','kind','angle','reach'];

// У летящей перчатки за такт меняется только конец траектории.
export function actionPatch(old, field) {
	const row = [field.key];
	for (const [i,k] of actionKeys.entries()) if (old[k] !== field[k]) row.push(i,packValue(k,field[k]));
	return row.length > 1 ? row : null;
}

export function applyActionPatch(field, row) {
	const next = {...field};
	for (let i = 1; i < row.length; i += 2) next[actionKeys[row[i]]] = unpackValue(actionKeys[row[i]],row[i+1]);
	return next;
}
