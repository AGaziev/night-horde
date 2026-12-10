// Team marks (#22): quick commands without typing. A command puts a mark at the author's hero for `life`
// seconds; one per player per `cooldown` seconds. The order of `list` is the index on the wire (`mk`), append only.
export const MARKS = {
	life: 4,
	cooldown: 4,
	list: [
		{ id: 'here', icon: '➤', label: 'Сюда', short: 'Сюда', key: 'Z', code: 'KeyZ', reply: 'Иду!' },
		{ id: 'help', icon: '✚', label: 'Нужна помощь', short: 'Помощь', key: 'C', code: 'KeyC', reply: 'Держись!' },
		{ id: 'gather', icon: '◎', label: 'Собираемся', short: 'Сбор', key: 'V', code: 'KeyV', reply: 'Иду!' },
	],
};
// #144 wave 2b: a one-tap answer to a teammate's fresh mark goes out as a chat message (so it pops as a bubble and two
// equal answers sing as a chorus); `reply` above is its text. The key is free while the run is on (X skips only offers).
export const MARK_REPLY = Object.freeze({ key: 'X', code: 'KeyX' });
// #157: the command icons, one 32×32 cell per entry of `list`, in its order (here, help, gather).
export const MARK_STRIP_FILE = '/sprites/marks.png';
export const MARK_INDEX = new Map(MARKS.list.map((m, i) => [m.id, i]));
export const MARK_BY_CODE = new Map(MARKS.list.map((m) => [m.code, m.id]));
