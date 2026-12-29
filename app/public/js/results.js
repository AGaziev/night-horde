import { bossItemFrame } from '/shared/boss-items.js';
import { dailyLabel } from '/shared/daily.js';
import { runClock } from '/shared/run-clock.js';
import { parseGameVersion } from '/shared/game-version.js';
// v23 results screen: group numbers, awards, the finale, a tab per player with small canvas charts, events,
// plus the shareable text and PNG card. Data: `over.card` from the server (server/runlog.js, card()).
import { modeOf, PLAYER_COLORS, EVENTS, EVENT_INDEX, RELICS, HEROES, WEAPONS } from '/shared/content.js';
import { pathCard } from '/shared/weapon-paths.js';
import { SMITHY_NAMES, SMITHY_GEAR } from '/shared/smithy.js';
import { ITEM_DEFS, ITEM_STEPS, itemNeed } from '/shared/forge-items.js';
import { smithyEffect } from '/shared/smithy-weapons.js';
import { common, gearOf, ownedInfo, weaponName } from '/shared/arsenal.js';
import { pastMove } from '/shared/evolutions.js';
import { iconCell, iconCellStyle } from '/shared/icon-atlas.js';
import { sanitizeWear, shopItem } from '/shared/shop.js';
import { PALETTES, SHEETS } from '/shared/ogranka.js';
import { sprites } from './sprites.js';

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}
// Short form for tight spots of the PNG: 1,33 млн / 133 тыс.
const fmtShort = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace('.', ',')} млн` : n >= 1e5 ? `${Math.round(n / 1e3)} тыс` : fmtNum(n));
export const fmtNum = (n) => String(Math.round(n ?? 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const plural = (n, one, few, many) => {
	const a = Math.abs(n) % 100, b = a % 10;
	return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
};
const times = (n) => `${n} ${plural(n, 'раз', 'раза', 'раз')}`;
// #734: `revives` credits every helper of one lift, so the squad counts the falls that ended in a lift.
// Старые карточки без полного журнала могли пропустить падение при обрыве связи.
const teamLifts = (c) => c.players.reduce((n, p) => n + Math.min(p.lifted ?? 0, p.downs ?? 0), 0);
const STATE = { alive: 'на ногах', down: 'лежит', offline: 'вне сети' };
const TITLE = (c) => (c.grade === 2 ? 'Владыка повержен' : c.win ? 'Ночь пережита' : 'Орда победила');
const card = (c) => (c && typeof c === 'object' && Array.isArray(c.players) ? c : null);

const views = new WeakMap();

function mark(hero, color) {
	const url = hero && sprites.ready ? sprites.portrait(hero, color) : null;
	if (url) {
		const img = el('img', 'portrait portrait-sm');
		img.alt = '';
		img.src = url;
		return img;
	}
	const dot = el('span', 'res-dot');
	dot.style.background = color;
	return dot;
}

// opts (#139): wearOf(pid) — the worn shop items of a player, wearLine(nameEl, wear) draws them next to the name.
export function renderResults(root, value, me, cols, opts = {}) {
	const previous = views.get(root);
	previous?.resize.disconnect();
	views.delete(root);
	const c = card(value);
	root.replaceChildren();
	root.hidden = !c;
	if (!c) return false;

	const colorByPlayer = new Map(c.players.map((p, i) => [p.pid, cols?.get(p.pid) ?? PLAYER_COLORS[i % PLAYER_COLORS.length]]));
	const colorOf = (pid) => colorByPlayer.get(pid) ?? '#90a4ae';
	if (c.daily) {
		const note = el('div', 'daily-result');
		note.append(el('b', '', (c.win ? '✓ Испытание пройдено · ' : 'Испытание дня · ') + c.daily.day + ' UTC'),
			el('p', 'small', c.daily.name + ': ' + c.daily.description), el('p', 'res-note', 'Обычный прогресс не начисляется. Можно попробовать снова.'));
		root.append(note);
	}
	root.append(groupBlock(c), awardsBlock(c, me, colorOf));
	const fin = finaleBlock(c, colorOf);
	if (fin) root.appendChild(fin);

	const tabs = el('div', 'res-tabs');
	tabs.setAttribute('role', 'tablist');
	tabs.setAttribute('aria-label', 'Герои');
	tabs.hidden = c.players.length < 2;
	const body = el('div', 'res-player');
	root.append(tabs, body);
	const ev = eventsBlock(c);
	if (ev) root.appendChild(ev);

	let redraw;
	const resize = new ResizeObserver(() => redraw?.());
	const view = { id: c.id, pid: null, resize };
	views.set(root, view);
	resize.observe(root);
	if (opts.pngButton) {
		opts.pngButton.disabled = true;
		preparePng(c, opts.wearOf).then(() => {
			if (views.get(root) === view) opts.pngButton.disabled = false;
		});
	}

	function select(player) {
		view.pid = player.pid;
		for (const button of tabs.children) {
			const active = button.dataset.pid === String(player.pid);
			button.classList.toggle('on', active);
			button.setAttribute('aria-selected', String(active));
		}
		const color = colorOf(player.pid);
		const chart = renderPlayer(body, player, color, opts);
		redraw = chart ? () => drawChart(chart, player, color) : null;
		redraw?.();
	}

	for (const p of c.players) {
		const button = el('button', 'res-tab');
		button.type = 'button';
		button.dataset.pid = p.pid;
		button.setAttribute('role', 'tab');
		button.style.setProperty('--c', colorOf(p.pid));
		const tabName = el('span', '', p.name);
		button.append(tabName, el('span', p.downs ? 'res-tab-downs' : 'res-tab-downs zero', `✝${p.downs}`));
		const wear = opts.wearOf?.(p.pid);
		opts.wearLine?.(tabName, { sign: wear?.sign, facets: wear?.facets }, null);
		button.addEventListener('click', () => select(p));
		tabs.appendChild(button);
	}
	const selected = c.players.find((p) => previous?.id === c.id && p.pid === previous.pid)
		?? c.players.find((p) => String(p.pid) === String(me)) ?? c.players[0];
	if (selected) select(selected);
	else body.hidden = true;
	return true;
}

function sec(title) {
	const s = el('section', 'res-sec');
	if (title) s.appendChild(el('h3', 'res-h', title));
	return s;
}

function bigTile(box, v, label, cls = '') {
	const t = el('div', 'big-tile ' + cls);
	t.append(el('b', '', String(v)), el('span', '', label));
	box.appendChild(t);
}

function groupBlock(c) {
	const g = c.group ?? { downs: 0 };
	const box = el('div', 'res-group');
	bigTile(box, fmtNum(c.kills), 'убито врагов');
	bigTile(box, g.downs, c.players.length > 1 ? 'падений группы' : plural(g.downs, 'падение', 'падения', 'падений'), g.downs ? 'bad' : 'good');
	const lifts = teamLifts(c);
	if (c.players.length > 1) bigTile(box, lifts, `${plural(lifts, 'раз', 'раза', 'раз')} подняли упавших`, lifts ? 'good' : '');
	// #229: the same clock as the results header (rounded down, capped by the run length).
	const len = c.len || modeOf(c.mode).seconds;
	bigTile(box, runClock(c.time || 0, len), `из ${runClock(len)}`);
	// #156 «Хвост кометы»: how the xp came in — picked up hot, crawled in cooled, or left to the night.
	if (c.xp) {
		const [hot, cool, left] = c.xp, all = hot + cool + left;
		if (all > 0) {
			const pc = (v) => Math.round((v / all) * 100);
			const note = el('p', 'res-note res-xp', `Опыт: горячим ${pc(hot)}% · остывшим ${pc(cool)}% · остался в ночи ${pc(left)}%`);
			note.title = 'Кристалл, который 8 секунд никто не подобрал, остывает и сам ползёт к ближайшему герою. «Остался в ночи» — опыт, который лежал на земле в конце забега.';
			const wrap = el('div', 'res-group-wrap');
			wrap.append(box, note);
			return wrap;
		}
	}
	return box;
}

function awardsBlock(c, me, colorOf) {
	const s = sec('Награды');
	const list = c.awards ?? [];
	s.hidden = !list.length;
	const box = el('div', 'res-awards');
	for (const a of list) {
		const it = el('div', 'res-award' + (a.pid === me ? ' me' : ''));
		it.style.setProperty('--c', colorOf(a.pid));
		const head = el('div', 'res-award-top');
		head.append(el('span', 'res-award-icon', a.icon), el('b', '', a.title));
		it.append(head, el('span', 'res-award-who', a.name), el('span', 'res-award-text', a.text));
		box.appendChild(it);
	}
	s.appendChild(box);
	return s;
}

function finaleBlock(c, colorOf) {
	const f = c.fin;
	if (!f) return null;
	const s = sec('Финал');
	s.classList.add('res-fin');
	if (f.grade === 2) s.classList.add('gold');
	const taken = Math.max(0, Math.min(100, Math.round((1 - (f.hpLeft ?? 0)) * 100)));
	const head = f.grade === 2 ? `👑 Владыка повержен за ${Math.round(f.sec)} с` : f.grade === 1 ? `Владыка ушёл в тень — снято ${taken}% здоровья` : `${c.players.length > 1 ? 'Группа пала' : 'Вы пали'} на ${Math.round(f.sec)}-й секунде боя — снято ${taken}%`;
	s.appendChild(el('p', 'res-lead', head));
	// One bar = the Lord's health: a segment per player by damage dealt, the rest is what he kept.
	const bar = el('div', 'fin-bar');
	const players = c.players.filter((p) => p.lord > 0).sort((a, b) => b.lord - a.lord);
	const total = players.reduce((t, p) => t + p.lord, 0) || 1;
	for (const p of players) {
		const seg = el('span', 'fin-seg');
		seg.style.width = `${(p.lord / total) * taken}%`;
		seg.style.background = colorOf(p.pid);
		seg.title = `${p.name}: ${fmtNum(p.lord)}`;
		bar.appendChild(seg);
	}
	s.appendChild(bar);
	const who = players.map((p) => `${p.name} ${fmtNum(p.lord)} (${Math.round((p.lord / total) * 100)}%)`).join(' · ');
	const extra = [
		f.lastHit ? `последний удар — ${f.lastHit}` : '',
		who ? `урон по Владыке: ${who}` : '',
		f.rageAt !== null && f.rageAt !== undefined ? `ярость на ${Math.round(f.rageAt)}-й с` : '',
		f.revived ? `лучом поднято ${f.revived}` : '',
	].filter(Boolean);
	if (extra.length) s.appendChild(el('p', 'res-note', extra.join(' · ')));
	return s;
}

function eventsBlock(c) {
	const ev = c.events ?? [], bosses = c.bosses ?? [];
	// Старые журналы подставляют ноль за отсутствующий счётчик. Для настоящего
	// нуля нужны запись о тумане и версия, которая считала опыт.
	const fog = EVENTS[EVENT_INDEX.fog];
	const measuredZero = c.fogXp === 0 && parseGameVersion(c.v)?.major >= 50n
		&& ev.some(([name]) => name === fog.name);
	const showDrops = measuredZero || (Number.isFinite(c.fogXp) && c.fogXp > 0);
	if (!ev.length && !bosses.length && !showDrops) return null;
	const s = sec('Боссы и события');
	const rows = [
		...bosses.map(([name, at, secs, absorbed]) => [at, name, secs !== null ? `убит за ${Math.round(secs)} с` : absorbed ? 'поглощён Владыкой' : 'не убит', secs !== null ? true : absorbed ? null : false]),
		...ev.map(([name, at, res, ok]) => [at, name, res, ok ?? null]),
	].sort((a, b) => a[0] - b[0]);
	const ul = el('ul', 'res-list res-events');
	for (const [at, name, res, ok] of rows) {
		const li = el('li', ok === true ? 'ok' : ok === false ? 'bad' : '');
		const what = el('span', 'ev-what');
		what.append(el('b', '', name), el('span', 'muted', ` — ${res}`));
		li.append(el('span', 'ev-time', runClock(at || 0)), el('span', 'ev-icon', ok === true ? '✓' : ok === false ? '✗' : '•'), what);
		ul.appendChild(li);
	}
	s.appendChild(ul);
	// Drops include the multiplier even if the run ended mid-event or nobody collected them.
	if (showDrops) {
		s.appendChild(el('p', 'res-note res-fog', `В круге выпало ${fmtNum(c.fogXp)} опыта · ×${fog.xpMul} уже учтено`));
	}
	return s;
}

// History rows have no id. Keep the original text for unknown or ambiguous pairs.
function itemLine(items) {
	const line = el('p', 'res-note');
	for (const [i, [icon, name, uses]] of items.entries()) {
		if (i) line.append(' · ');
		const label = ` ${name}${uses ? ` ×${uses}` : ''}`;
		const matches = Object.keys(RELICS).filter((id) => RELICS[id].icon === icon && RELICS[id].name === name);
		const cell = matches.length === 1 ? iconCell('item', matches[0]) : -1;
		if (cell < 0) {
			line.append(icon + label);
			continue;
		}
		const item = el('span', 'px-inline');
		item.style.display = 'inline-block';
		const pic = el('span', 'px-atlas', icon);
		pic.setAttribute('aria-hidden', 'true'); // The adjacent name identifies the item.
		Object.assign(pic.style, iconCellStyle(cell));
		item.append(pic, label);
		line.appendChild(item);
	}
	return line;
}

// Read the rules from this player's archived build. The current lobby and
// today's server switch do not describe an earlier run.
function arsenalItems(p) {
	const ranks = gearOf(p.smithy.items);
	const steps = Object.entries(p.smithy.paths ?? {}).map(([id, n]) => {
		const card = pathCard(id + ':' + n);
		return { name: card?.title ?? id, desc: card?.line, icon: HEROES[p.hero]?.weapon };
	});
	return steps.concat(Object.entries(ranks).map(([id, n]) => {
		if (!HEROES[p.hero] || !Object.hasOwn(common, id)) return { name: id };
		const { title, body, icon } = ownedInfo(p.hero, ranks, id, p.smithy.picks);
		const past = p.smithy.moves ? null : pastMove(id);
		return { name: n > 1 && !(id === 'bandage' && p.smithy.picks) ? title + ' ×' + n : title, desc: past?.body ?? body, icon, evo: past?.evo ?? common[id][8] };
	}));
}

function smithyLines(p) {
	const b = p.smithy;
	const weapon = WEAPONS[HEROES[p.hero]?.weapon]?.name ?? 'Кузня';
	if (b.levels) {
		const names = arsenalItems(p).map(item => item.name);
		return [weaponName(p.hero) + ' · Выборов ' + (b.picks ?? b.items).length, names.join(' · ') || 'Без предметов'];
	}
	if (b.items) {
		const names = b.items.map(id => ITEM_DEFS[id]?.name).filter(Boolean);
		return [weapon + ' · Выборы ' + b.stage + '/' + ITEM_STEPS.length, names.join(' · ') || 'Без предметов'];
	}
	const pair = b.pair.map(id => SMITHY_NAMES[id]).join(' → ');
	const features = [SMITHY_NAMES[b.technique], b.temper && 'Закалка — ' + SMITHY_NAMES[b.temper], SMITHY_NAMES[b.mastery]];
	return [
		[weapon, pair, 'Ковка ' + b.stage + '/5'].filter(Boolean).join(' · '),
		features.filter(Boolean).join(' · '),
		b.gear.map(id => SMITHY_GEAR[id]?.name).filter(Boolean).join(' · '),
	];
}

function smithyBlock(p) {
	const [title, features] = smithyLines(p);
	const box = el('div', 'res-smithy');
	box.appendChild(el('b', '', title));
	const items = p.smithy.items;
	if (items) {
		const row = el('div', 'res-finds');
		const entries = p.smithy.levels ? arsenalItems(p) : items.map(id => ITEM_DEFS[id] && { ...ITEM_DEFS[id], need: itemNeed(id, items) });
		for (const item of entries) {
			if (!item) continue;
			const label = el('span', 'px-inline');
			if (item.evo != null) {
				const pic = el('span', 'smithy-icon arsenal-evolution-icon');
				pic.setAttribute('aria-hidden', 'true');
				pic.style.backgroundPositionX = -16 * item.evo + 'px';
				label.append(pic);
			} else if (item.icon) {
				const pic = el('span', 'px-atlas');
				pic.setAttribute('aria-hidden', 'true');
				Object.assign(pic.style, iconCellStyle(iconCell(WEAPONS[item.icon] ? 'weapon' : 'passive', item.icon)));
				label.append(pic);
			}
			label.title = [item.desc, item.need].filter(Boolean).join(' ');
			label.append(item.name + (item.need ? ' · ' + item.need : ''));
			row.appendChild(label);
		}
		box.appendChild(row.children.length ? row : el('span', '', features));
		return box;
	}
	const { pair, temper, mastery } = p.smithy;
	const hotPrism = temper === 'prism' || mastery === 'double';
	const orders = mastery === 'reverse' ? [pair, [...pair].reverse()] : [pair];
	const effect = orders.map(order => smithyEffect(p.hero, order, hotPrism)).filter(Boolean).join(' ↔ ');
	if (effect) box.appendChild(el('span', '', effect));
	if (features) box.appendChild(el('span', '', features));
	const gear = el('div', 'res-finds');
	for (const id of p.smithy.gear) {
		const item = SMITHY_GEAR[id];
		if (!item) continue;
		const found = el('span', 'px-inline');
		const pic = el('span', 'px-atlas');
		pic.setAttribute('aria-hidden', 'true');
		Object.assign(pic.style, iconCellStyle(iconCell('passive', item.icon)));
		found.title = item.role + ' · ' + (p.smithy.mastery && item.masteryDesc || item.desc);
		found.append(pic, item.name);
		gear.appendChild(found);
	}
	if (gear.children.length) box.appendChild(gear);
	return box;
}

function renderPlayer(box, p, color, opts = {}) {
	box.replaceChildren();
	box.style.setProperty('--c', color);
	const head = el('div', 'pl-head');
	const name = el('b', '', p.name);
	const portrait = mark(p.hero, color);
	head.append(opts.signMark?.(portrait, p.pid) ?? portrait, name, el('span', 'muted', `${p.heroName} · ур. ${p.level}${STATE[p.state] ? ` · ${STATE[p.state]}` : ''}`));
	opts.wearLine?.(name, opts.wearOf?.(p.pid), head);
	box.appendChild(head);
	// The three numbers players asked for, big.
	const big = el('div', 'pl-big');
	bigTile(big, p.downs, `${plural(p.downs, 'раз падал', 'раза падал', 'раз падал')}`, p.downs ? 'bad' : 'good');
	bigTile(big, p.lifted, `${plural(p.lifted, 'раз', 'раза', 'раз')} подняли`, p.lifted ? 'warn' : '');
	bigTile(big, p.revives, `${plural(p.revives, 'раз', 'раза', 'раз')} помог поднять`, p.revives ? 'good' : '');
	box.appendChild(big);
	const nums = el('div', 'pl-nums');
	const num = (v, label) => {
		const t = el('span');
		t.append(el('b', '', v), document.createTextNode(` ${label}`));
		nums.appendChild(t);
	};
	num(fmtNum(p.kills), 'убийств');
	num(fmtNum(p.dmg), 'урона');
	num(fmtNum(p.taken), 'принял');
	if (p.maxHp != null) num(`${p.minHp ?? '—'}/${p.maxHp}`, 'мин. здоровье');
	if (p.lord) num(fmtNum(p.lord), 'по Владыке');
	if (p.drops) num(String(p.drops), 'обрыв связи');
	box.appendChild(nums);
	if (p.bossItems?.length) {
		const belt = el('div', 'res-finds');
		for (const [cell, name] of p.bossItems) {
			const badge = el('span', 'boss-item-icon');
			badge.style.setProperty('--cell', bossItemFrame[cell]);
			const item = el('span', 'px-inline');
			item.append(badge, name);
			belt.append(item);
		}
		box.append(belt);
	}
	if (p.smithy) box.appendChild(smithyBlock(p));
	else {
		// #234: the evolutions of this hero this run, or how one is made.
		const evos = (p.fused ?? []).filter(([, , kind]) => kind === 'evo').map(([, name]) => `«${name}»`);
		box.appendChild(el('p', 'res-note res-evo', evos.length ? `★ Эволюции за забег: ${evos.join(', ')}`
			: '★ Эволюций за забег не было: оружие 5 ур. + его артефакт дают эволюцию.'));
	}

	// #232: the hero's verb in numbers.
	if (p.verb) box.appendChild(el('p', 'res-note res-verb', `★ ${p.verb}`));
	const ws = sec('Урон по оружию');
	const max = Math.max(1, ...p.weapons.map((w) => w[1]));
	p.weapons.forEach(([name, dmg, pct], i) => {
		const row = el('div', 'res-bar');
		const top = el('div', 'res-bar-top');
		top.append(el('span', 'res-bar-name', `${i === 0 ? '★ ' : ''}${name}`), el('span', 'res-bar-val', `${fmtNum(dmg)} · ${Math.round(pct)}%`));
		const tr = el('div', 'res-track');
		const fill = el('i');
		fill.style.width = `${Math.max(2, (dmg / max) * 100)}%`;
		tr.appendChild(fill);
		row.append(top, tr);
		ws.appendChild(row);
	});
	if (!p.weapons.length) ws.appendChild(el('p', 'res-note', 'Урона нет'));
	box.appendChild(ws);
	// #151: the items of this hero — what is worth showing others along with the damage.
	if (p.items?.length) {
		const is = sec('Предметы');
		is.appendChild(itemLine(p.items));
		box.appendChild(is);
	}

	let chart = null;
	if ((p.dpm?.length ?? 0) > 0) {
		const cs = sec('По минутам');
		chart = el('canvas', 'res-canvas');
		chart.setAttribute('role', 'img');
		chart.setAttribute('aria-label', `Урон в секунду по минутам: ${p.dpm.join(', ')}; минимум здоровья: ${(p.hpm ?? []).join(', ')}`);
		const leg = el('div', 'res-legend');
		leg.append(el('span', 'res-key res-key-dmg', 'урон в секунду'), el('span', 'res-key res-key-hp', 'минимум здоровья'), el('span', 'res-key res-key-down', 'падение'));
		cs.append(chart, leg);
		box.appendChild(cs);
	}

	const best = [];
	if (p.support) {
		const s=p.support;
		if(s.healing || s.blocked || s.control || s.allyDamage) box.appendChild(el('p', 'res-note', `Поддержка: лечение ${fmtNum(s.healing)} · блок ${fmtNum(s.blocked)} · контроль ${Number(s.control ?? 0).toFixed(1)} враго-с · метки союзникам +${fmtNum(s.allyDamage)} урона.`));
	}
	if (p.supportDamage > 0) box.appendChild(el('p', 'res-note', `Метки добавили всего ${fmtNum(p.supportDamage)} урона от всех источников, включая собственные атаки и вражеские взрывы. Бонус атак союзников входит в эту сумму.`));
	if (p.bestHit) best.push(['💥', `Самый сильный удар: ${fmtNum(p.bestHit[0])} (${p.bestHit[1]})`, p.bestHit[2]]);
	if (p.streak) best.push(['🔥', `Лучшая серия: ${p.streak[0]} ${plural(p.streak[0], 'убийство', 'убийства', 'убийств')} за 10 с`, p.streak[1]]);
	for (const [at, name, kind] of p.fused ?? []) best.push([kind === 'evo' ? '★' : '⚭', `${kind === 'evo' ? 'Эволюция' : 'Связка'}: ${name}`, at]);
	for (const [at, name] of p.ovr ?? []) best.push(['⚙', `Разгон: ${name}`, at]);
	for (const t of p.downsAt ?? []) best.push(['✝', 'Упал', t]);
	for (const t of p.liftedAt ?? []) best.push(['✚', 'Подняли', t]);
	if (best.length) {
		const ms = sec('Лучшие моменты и хронология');
		const ul = el('ul', 'res-list moments');
		best.sort((a, b) => (a[2] ?? 0) - (b[2] ?? 0));
		for (const [icon, text, at] of best) {
			const li = el('li', icon === '✝' ? 'bad' : '');
			li.append(el('span', 'ev-time', runClock(at || 0)), el('span', 'ev-icon', icon), el('span', '', text));
			ul.appendChild(li);
		}
		ms.appendChild(ul);
		if (p.embers) ms.appendChild(el('p', 'res-note', `Углей взято: ${p.embers}`));
		box.appendChild(ms);
	}
	if (p.takenTop?.length) {
		const ts = sec('Больше всего били');
		const ul = el('ul', 'res-list');
		for (const [name, v] of p.takenTop) {
			const li = el('li');
			const what = el('span', 'ev-what');
			what.append(el('span', '', name), el('span', 'muted', ` — ${fmtNum(v)}`));
			li.appendChild(what);
			ul.appendChild(li);
		}
		ts.appendChild(ul);
		box.appendChild(ts);
	}
	return chart;
}

export const cardText = (c) => (card(c) ? resultsText(c) : '');
export const cardImage = (c, cols) => resultsCanvas(c, (pid) => (cols instanceof Map && cols.get(pid)) || '#90a4ae');

// Damage per second as bars, the minute's lowest health as a line (share of max health), downs as red ticks.
function drawChart(cv, p, color) {
	const w = Math.max(160, Math.round(cv.clientWidth || 300)), h = 96;
	const dpr = Math.min(2, window.devicePixelRatio || 1);
	cv.width = Math.round(w * dpr);
	cv.height = Math.round(h * dpr);
	cv.style.height = `${h}px`;
	const g = cv.getContext('2d');
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	g.clearRect(0, 0, w, h);
	const dpm = p.dpm ?? [], hpm = p.hpm ?? [];
	const n = Math.max(dpm.length, hpm.length, 1);
	const top = 12, bot = h - 14, ch = bot - top, bw = w / n;
	g.strokeStyle = 'rgba(255,255,255,0.08)';
	g.beginPath();
	for (const f of [0, 0.5, 1]) { g.moveTo(0, top + ch * f + 0.5); g.lineTo(w, top + ch * f + 0.5); }
	g.stroke();
	const maxD = Math.max(1, ...dpm);
	g.fillStyle = color;
	g.globalAlpha = 0.55;
	dpm.forEach((v, i) => {
		const bh = (v / maxD) * ch;
		g.fillRect(i * bw + bw * 0.15, bot - bh, bw * 0.7, bh);
	});
	g.globalAlpha = 1;
	if (hpm.length) {
		g.strokeStyle = '#81c784';
		g.lineWidth = 2;
		g.beginPath();
		hpm.forEach((v, i) => {
			const y = bot - Math.max(0, Math.min(1, v / (p.maxHp || 1))) * ch;
			const x = i * bw + bw / 2;
			if (i) g.lineTo(x, y); else g.moveTo(x, y);
		});
		g.stroke();
	}
	g.fillStyle = '#ef5350';
	for (const t of p.downsAt ?? []) {
		const x = Math.min(w - 2, (t / 60) * bw);
		g.fillRect(x - 1, top, 2, ch);
	}
	g.fillStyle = 'rgba(232,233,243,0.6)';
	g.font = '10px system-ui, sans-serif';
	g.textBaseline = 'top';
	g.fillText(`${fmtNum(maxD)}/с`, 2, 0);
	g.textBaseline = 'bottom';
	const step = n > 10 ? 5 : n > 5 ? 2 : 1;
	for (let i = 0; i < n; i += step) g.fillText(String(i + 1), i * bw + bw / 2 - 3, h);
}

// Text for a chat message.
export function resultsText(c) {
	const out = [];
	const len = c.len || modeOf(c.mode).seconds;
	if (c.daily) out.push(`${dailyLabel(c.daily)} · ${c.daily.description} Обычный прогресс не начисляется.`);
	out.push(`🌙 Ночная орда — ${TITLE(c)} (${modeOf(c.mode).name}, ${runClock(c.time || 0, len)} из ${runClock(len)})`);
	const g = c.group ?? {};
	out.push(`Убито ${fmtNum(c.kills)} · падений ${g.downs ?? 0}${c.players.length > 1 ? ` · упавших подняли ${times(teamLifts(c))}` : ''}`);
	const f = c.fin;
	if (f) {
		const taken = Math.round((1 - (f.hpLeft ?? 0)) * 100);
		out.push(f.grade === 2 ? `👑 Бой с Владыкой — ${Math.round(f.sec)} с` : `Владыка: снято ${taken}% здоровья`);
	}
	for (const a of c.awards ?? []) out.push(`${a.icon} ${a.title}: ${a.name} — ${a.text}`);
	out.push('');
	for (const p of c.players) {
		const top = !p.smithy && p.weapons[0] ? `, лучшее — ${p.weapons[0][0]} ${Math.round(p.weapons[0][2])}%` : '';
		out.push(`${p.name} (${p.heroName}, ур. ${p.level}): убийств ${fmtNum(p.kills)}, урон ${fmtNum(p.dmg)}${top}; падал ${p.downs}, поднимали ${p.lifted}, помог поднять ${p.revives}`);
		if (p.smithy) out.push('  ' + smithyLines(p).filter(Boolean).join(' · '));
		if (p.verb) out.push(`  ${p.verb}`);
	}
	if (c.id) out.push('', `Лог #${c.id}`);
	return out.join('\n');
}

// Prepare only this finish's art before the click. No wait inside the phone's share gesture.
const pngRows = new WeakMap();
async function preparePng(c, wearOf) {
	const rows = new Map(), images = new Map();
	pngRows.set(c, rows);
	for (const { pid } of c.players) {
		const wear = sanitizeWear(wearOf?.(pid));
		const title = shopItem(wear.title), sign = shopItem(wear.sign);
		if (!title && !sign) continue;
		const accent = PALETTES.find(p => p.id === wear.facets?.title)?.tones[3];
		const row = { title, accent };
		rows.set(pid, row);
		if (!sign) continue;
		const sheet = SHEETS[sign.sheet];
		if (!images.has(sheet)) {
			const img = new Image();
			img.src = '/sprites/ogranka/' + sheet.file;
			images.set(sheet, img);
		}
		row.image = images.get(sheet);
		row.cell = sheet.cell;
		row.sheetRow = sheet.rows.indexOf(wear.facets?.sign ?? 'native');
	}
	if (!images.size) return;
	// A stalled or broken sheet must not block saving, or change a later export of this card.
	const decoded = new Set();
	let timer;
	await Promise.race([
		Promise.allSettled([...images.values()].map(async img => {
			await img.decode();
			decoded.add(img);
		})),
		new Promise(resolve => { timer = setTimeout(resolve, 1500); }),
	]);
	clearTimeout(timer);
	for (const row of rows.values()) {
		if (!decoded.has(row.image)) row.image = null;
	}
}

// The PNG card: a fixed 1080 px wide canvas, height by the number of players and awards.
export function resultsCanvas(c, colorOf) {
	const W = 1080, pad = 56;
	const awards = (c.awards ?? []).slice(0, 8);
	const rows = pngRows.get(c);
	const cv = document.createElement('canvas');
	const g = cv.getContext('2d');
	const font = (px, w = 600) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
	// A full build can have dozens of distinct names. Wrap at item boundaries
	// before sizing the canvas instead of squeezing them into a single line.
	const builds = new Map(), buildWidth = W - pad * 2 - 80;
	g.font = font(19, 500);
	for (const p of c.players) {
		if (!p.smithy) continue;
		const [title, features, finds] = smithyLines(p);
		const lines = [];
		let line = '';
		for (const item of [features, finds].filter(Boolean).join('  ·  ').split(' · ')) {
			const next = line ? line + ' · ' + item : item;
			if (p.smithy.levels && line && g.measureText(next)?.width > buildWidth) {
				lines.push(line);
				line = item;
			} else line = next;
		}
		lines.push(line);
		builds.set(p, { title, lines, height: 48 + (lines.length - 1) * 23 });
	}
	const rowHeight = p => (rows?.get(p.pid)?.title ? 104 : 90) + (builds.get(p)?.height ?? 0);
	const playersHeight = c.players.reduce((sum, p) => sum + rowHeight(p) + 14, 0);
	const H = 360 + (c.fin ? 90 : 0) + Math.ceil(awards.length / 2) * 92 + playersHeight + 90;
	cv.width = W;
	cv.height = H;
	const bg = g.createLinearGradient(0, 0, 0, H);
	bg.addColorStop(0, '#151827');
	bg.addColorStop(1, '#0b0d14');
	g.fillStyle = bg;
	g.fillRect(0, 0, W, H);
	const text = (s, x, y, px, color = '#e8e9f3', w = 600, align = 'left', maxW) => {
		g.font = font(px, w);
		g.fillStyle = color;
		g.textAlign = align;
		g.fillText(s, x, y, maxW);
	};
	g.textBaseline = 'alphabetic';
	const titleColor = c.grade === 2 ? '#ffe082' : c.win ? '#ffb74d' : '#ef5350';
	text(c.daily ? `НОЧНАЯ ОРДА · ИСПЫТАНИЕ ${c.daily.day}` : 'НОЧНАЯ ОРДА', W / 2, 70, c.daily ? 22 : 26, '#8d92ad', 700, 'center');
	if (c.grade === 2) {
		g.shadowColor = 'rgba(255,193,7,0.8)';
		g.shadowBlur = 24;
	}
	text(TITLE(c), W / 2, 140, 64, titleColor, 900, 'center');
	g.shadowBlur = 0;
	const len = c.len || modeOf(c.mode).seconds;
	text(`${modeOf(c.mode).name} · ${runClock(c.time || 0, len)} из ${runClock(len)} · игроков: ${c.players.length}`, W / 2, 186, 26, '#8d92ad', 500, 'center');
	const g2 = c.group ?? {};
	const tiles = [[fmtNum(c.kills), 'убито'], [String(g2.downs ?? 0), 'падений'], [String(teamLifts(c)), 'подъёмов']];
	const tw = (W - pad * 2 - 40) / 3;
	tiles.forEach(([v, l], i) => {
		const x = pad + i * (tw + 20);
		g.fillStyle = 'rgba(255,255,255,0.05)';
		roundRect(g, x, 216, tw, 100, 16);
		g.fill();
		text(v, x + tw / 2, 270, 46, i === 1 && (g2.downs ?? 0) > 0 ? '#ef9a9a' : '#e8e9f3', 800, 'center');
		text(l, x + tw / 2, 302, 22, '#8d92ad', 500, 'center');
	});
	let y = 360;
	if (c.fin) {
		const f = c.fin, taken = Math.max(0, Math.min(1, 1 - (f.hpLeft ?? 0)));
		text(f.grade === 2 ? `👑 Владыка повержен за ${Math.round(f.sec)} с${f.lastHit ? ` — добил ${f.lastHit}` : ''}` : `Владыка: снято ${Math.round(taken * 100)}%`, pad, y + 6, 28, f.grade === 2 ? '#ffe082' : '#e8e9f3', 700, 'left', W - pad * 2);
		g.fillStyle = 'rgba(0,0,0,0.5)';
		roundRect(g, pad, y + 26, W - pad * 2, 24, 12);
		g.fill();
		const ps = c.players.filter((p) => p.lord > 0).sort((a, b) => b.lord - a.lord);
		const tot = ps.reduce((s, p) => s + p.lord, 0) || 1;
		let x = pad;
		g.save();
		roundRect(g, pad, y + 26, W - pad * 2, 24, 12);
		g.clip();
		for (const p of ps) {
			const sw = (p.lord / tot) * taken * (W - pad * 2);
			g.fillStyle = colorOf(p.pid);
			g.fillRect(x, y + 26, sw, 24);
			x += sw;
		}
		g.restore();
		y += 90;
	}
	const aw = (W - pad * 2 - 20) / 2;
	awards.forEach((a, i) => {
		const x = pad + (i % 2) * (aw + 20), yy = y + Math.floor(i / 2) * 92;
		g.fillStyle = 'rgba(255,183,77,0.08)';
		roundRect(g, x, yy, aw, 78, 14);
		g.fill();
		g.fillStyle = colorOf(a.pid);
		g.fillRect(x, yy + 12, 5, 54);
		text(a.icon, x + 44, yy + 50, 34, '#ffe082', 400, 'center');
		text(a.title, x + 80, yy + 32, 24, '#ffb74d', 800, 'left', aw - 96);
		text(`${a.name} — ${a.text}`, x + 80, yy + 62, 20, '#c5c8dc', 500, 'left', aw - 96);
	});
	y += Math.ceil(awards.length / 2) * 92 + (awards.length ? 10 : 0);
	for (const p of c.players) {
		const row = rows?.get(p.pid), h = rowHeight(p), build = builds.get(p), mid = y + (h - (build?.height ?? 0)) / 2;
		g.fillStyle = 'rgba(255,255,255,0.04)';
		roundRect(g, pad, y, W - pad * 2, h, 14);
		g.fill();
		g.fillStyle = colorOf(p.pid);
		g.beginPath();
		g.arc(pad + 34, mid, 16, 0, Math.PI * 2);
		g.fill();
		let x = pad + 66;
		if (row?.image) {
			const [w, height] = row.cell;
			g.imageSmoothingEnabled = false;
			try {
				g.drawImage(row.image, 0, row.sheetRow * height, w, height, x + 4, mid - 16, 32, 32);
				x += 44;
			} catch { /* A missing sign must not cost the player the rest of the PNG. */ }
		}
		const width = 506 - x; // First statistic starts at 514.
		text(p.name, x, y + 38, 28, '#e8e9f3', 800, 'left', width);
		if (row?.title) {
			let name = row.title.name, offset = 0;
			if (row.accent) {
				text(name[0], x, y + 66, 24, row.accent, 800);
				offset = g.measureText(name[0]).width;
				name = name.slice(1);
			}
			text(name, x + offset, y + 66, 20, row.title.legend ? '#e8dcc0' : '#c9bfa8', 600, 'left', width - offset);
		}
		text(`${p.heroName} · ур. ${p.level}${p.weapons[0] ? ` · ${p.weapons[0][0]} ${Math.round(p.weapons[0][2])}%` : ''}`, x, row?.title ? y + 88 : y + 70, row?.title ? 17 : 20, '#8d92ad', 500, 'left', width);
		const cols = [[fmtNum(p.kills), 'убийств'], [fmtShort(p.dmg), 'урон'], [String(p.downs), 'падал'], [String(p.lifted), 'подняли'], [String(p.revives), 'помог']];
		cols.forEach(([v, l], i) => {
			const cx = 560 + i * 94;
			text(v, cx, mid - 1, 28, i === 2 && p.downs ? '#ef9a9a' : '#e8e9f3', 800, 'center', 92);
			text(l, cx, mid + 25, 17, '#8d92ad', 500, 'center', 92);
		});
		if (build) {
			const top = y + h - build.height;
			text(build.title, pad + 66, top + 6, 21, '#ffda8b', 700, 'left', buildWidth);
			build.lines.forEach((line, i) => text(line, pad + 66, top + 33 + i * 23, 19, '#dfd6c6', 500, 'left', buildWidth));
		}
		y += h + 14;
	}
	text(`Лог #${c.id ?? '—'} · ${c.v ?? ''}`, W / 2, H - 36, 20, '#5d6280', 500, 'center');
	return cv;
}

function roundRect(g, x, y, w, h, r) {
	g.beginPath();
	g.moveTo(x + r, y);
	g.arcTo(x + w, y, x + w, y + h, r);
	g.arcTo(x + w, y + h, x, y + h, r);
	g.arcTo(x, y + h, x, y, r);
	g.arcTo(x, y, x + w, y, r);
	g.closePath();
}
