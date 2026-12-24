import { motifIndex } from '/shared/living-enchants.js';
import { CARDS } from '/shared/living.js';
import { ICON_ATLAS_FILE, iconCell, iconCellStyle } from '/shared/icon-atlas.js';

const signs = ('might haste area lens crit ember counterweight lens ashseal vigor mail regen swift hourglass magnet luck ' +
	'frostcore ember ashseal bond spear knives magnet trail regen counterweight swift traps sickle bomb aura clover flask whip lightning frost ' +
	'knives sickle traps anchor sickle echo bolt bond orbit lens prism ward ' +
	'fanback horn phalanx crossfire windmill volley ' +
	'ember frostcore coil flask bomb flask lightning coil echo ashseal trail bond bolt prism ward hourglass').split(' ');
const icons = Object.fromEntries(Object.keys(CARDS).map((id,i)=>[id,signs[i]]));
export function icon(id, weapon = false) {
	const n = document.createElement('span');
	n.className = 'live-icon';
	n.setAttribute('aria-hidden','true');
	if (!weapon && motifIndex[id]) {
		n.style.backgroundImage='url(/sprites/living-enchants.png)';
		n.style.backgroundSize='2400% 100%';
		n.style.backgroundPosition=(motifIndex[id]-1)*100/23+'% 0';
		return n;
	}
	const key = weapon ? id : icons[id] ?? (id === 'forge' ? 'orbit' : 'vigor');
	const cell = ['weapon','passive','item','duo','affinity'].map(k=>iconCell(k,key)).find(i=>i>=0);
	Object.assign(n.style, iconCellStyle(cell), { backgroundImage:'url('+ICON_ATLAS_FILE+')' });
	return n;
}
