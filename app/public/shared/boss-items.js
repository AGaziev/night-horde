// Номера в итогах уже сыгранных забегов сохраняются между версиями.
export const BOSS_ITEMS = {
	ward: { cell: 0, group: 'personal', name: 'Оберег', text: 'Копит полученные удары. На пятом взрывается.' },
	aegis: { cell: 1, group: 'personal', name: 'Аегис', text: 'Один раз возвращает к жизни. Поднимает упавших рядом.' },
	sand: { cell: 2, group: 'personal', name: 'Песочные часы', text: 'Почти погиб — враги и выстрелы замирают на 3 с.' },
	salt: { cell: 5, group: 'personal', name: 'Соляной круг', text: 'Остановись — ляжет соль. Рядовые внутрь не войдут.' },
	anchor: { cell: 8, group: 'dash', name: 'Теневой якорь', text: 'Рывок бросает якорь. Погоню стягивает в кучу.' },
	smoke: { cell: 9, group: 'dash', name: 'Дымный плащ', text: 'Рывок оставляет дым. Выстрелы в нём гаснут.' },
	debt: { cell: 12, group: 'dash', name: 'Кровавый долг', text: 'Рывок не готов? Рвись за здоровье. Убей десятерых — вернёшь.' },
	camp: { cell: 16, group: 'party', name: 'Костёр привала', text: 'Поднимай друга у костра. Враги не войдут в свет.' },
};

// В листах лежат только восемь доступных рисунков, в порядке каталога.
export const bossItemFrame = Object.fromEntries(Object.values(BOSS_ITEMS).map(({ cell }, frame) => [cell, frame]));
