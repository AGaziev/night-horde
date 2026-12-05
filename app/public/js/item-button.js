// #227: the active item button says why it cannot be used. Its availability and the name for assistive tech come from
// one place, so the label never calls a disabled button usable. The reasons repeat the conditions of game.useRelic():
// a fallen hero first (nothing helps until the lift), then the open choice (in solo the server freezes the run for it,
// so it goes before the pause), then the pause. A cooldown that runs alongside is named after the reason.
const WHY = { down: 'пока герой не поднят', offer: 'пока открыт выбор', paused: 'пока игра на паузе' };

export function itemButtonState(name, left, { alive = true, offer = false, frozen = false } = {}, touch = false) {
	const reason = !alive ? 'down' : offer ? 'offer' : frozen ? 'paused' : null;
	const cooldown = left > 0 ? `перезарядка ${left} с` : '';
	const aria = reason ? `${name}: недоступно, ${WHY[reason]}${cooldown ? `; ${cooldown}` : ''}`
		: cooldown ? `${name}, ${cooldown}` : `${name}: можно применить${touch ? '' : ', клавиша F'}`;
	return { reason, disabled: !!reason || left > 0, aria };
}
