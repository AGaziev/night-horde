import { CARDS } from '/shared/living.js';
import { ICON_ATLAS_FILE, iconCell, iconCellStyle } from '/shared/icon-atlas.js';

export const arsenal = {
	knight:['Двойной клинок','Чередует широкий взмах и длинный выпад.'],
	witch:['Парные искры','Вы и двойник стреляете в выбранную сторону. Искры доворачивают к цели.'],
	ranger:['Три ножа','Бросает три ножа подряд. Вся очередь летит в сторону первого броска.'],
	herald:['Луч рассвета','Луч мгновенно пробивает весь ряд врагов.'],
	smith:['Громобой','Через 0,23 с молот бьёт по тому же месту ещё раз с силой 55%.'],
	stormcaller:['Гроза','Молния бьёт случайного врага в секторе 80° и задевает соседей.'],
	alchemist:['Едкая колба','Перелетает через толпу к дальнему врагу в секторе и оставляет лужу яда.'],
	spearmaiden:['Разгон','Пробивает строй. Каждая следующая цель получает всё больше урона.'],
};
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
