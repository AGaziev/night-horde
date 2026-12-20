import { CARDS } from '/shared/living.js';
import { ICON_ATLAS_FILE, iconCell, iconCellStyle } from '/shared/icon-atlas.js';

export const moves = {
	knight:'Стойте на месте, чтобы бить за спину и прикрывать союзников',
	witch:'Рывок оставит двойника на месте. Зажмите врагов между вами',
	ranger:'Разгонитесь и сделайте рывок сквозь строй для заднего веера',
	herald:'Рывок на полном заряде лечит отряд и оглушает врагов',
	smith:'В гуще врагов молоты раскаляются и оглушают',
	stormcaller:'Рывок замыкает сеть заряженных врагов',
	alchemist:'Рывок разливает яд. Проведите врагов через лужу',
	spearmaiden:'Выстройте врагов в линию и пробейте её для быстрого рывка',
};
const signs = ('might haste area lens crit ember counterweight lens ashseal vigor mail regen swift hourglass magnet luck ' +
	'frostcore ember ashseal bond spear knives magnet trail regen counterweight swift traps sickle bomb aura clover flask whip lightning frost ' +
	'knives sickle traps anchor sickle echo bolt bond orbit lens prism ward ' +
	'ember frostcore coil flask bomb flask lightning coil echo ashseal trail bond bolt prism ward hourglass').split(' ');
const icons = Object.fromEntries(Object.keys(CARDS).map((id,i)=>[id,signs[i]]));
export function icon(id, weapon = false) {
	const n = document.createElement('span');
	n.className = 'live-icon';
	const key = weapon ? id : icons[id] ?? (id === 'forge' ? 'orbit' : 'vigor');
	const cell = ['weapon','passive','item'].map(k=>iconCell(k,key)).find(i=>i>=0);
	Object.assign(n.style, iconCellStyle(cell), { backgroundImage:'url('+ICON_ATLAS_FILE+')' });
	n.setAttribute('aria-hidden','true');
	return n;
}
