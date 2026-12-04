// Team marks (#22): quick commands without typing. A command puts a mark at the author's hero for `life`
// seconds; one per player per `cooldown` seconds. The order of `list` is the index on the wire (`mk`), append only.
export const MARKS = {
	life: 4,
	cooldown: 4,
	list: [
		{ id: 'here', icon: '➤', label: 'Сюда', short: 'Сюда', key: 'Z', code: 'KeyZ' },
		{ id: 'help', icon: '✚', label: 'Нужна помощь', short: 'Помощь', key: 'C', code: 'KeyC' },
		{ id: 'gather', icon: '◎', label: 'Собираемся', short: 'Сбор', key: 'V', code: 'KeyV' },
	],
};
export const MARK_INDEX = new Map(MARKS.list.map((m, i) => [m.id, i]));
export const MARK_BY_CODE = new Map(MARKS.list.map((m) => [m.code, m.id]));
