import * as C from '../../app/public/shared/content.js';
import * as H from '../../app/public/shared/horde-content.js';
import { HATS } from '../../app/public/shared/hats.js';
import { COSMETICS } from '../../app/public/shared/cosmetics.js';
import { DAILY_VERSION, DAILY_RULES, dailyInMode } from '../../app/public/shared/daily.js';
import { RARITY } from '../../app/public/shared/bundles.js';
import { TEMPLATES } from '../../app/public/shared/budniki.js';
import { SLOT_NAMES, SHOP_ITEMS } from '../../app/public/shared/shop.js';
import { PALETTES } from '../../app/public/shared/ogranka.js';
import { ICON_ORDER } from '../../app/public/shared/icon-atlas.js';
import { world, portraits } from './world.mjs';
import { combat, tactics } from './combat.mjs';
import { player } from './player.mjs';
import { editorial } from './editorial.mjs';
import { scenes, acts } from './scenes.mjs';

const entries = Object.entries;
const nums = x => String(x).replace('.', ',');
const time = t => Math.floor(t/60) + ':' + String(Math.round(t%60)).padStart(2,'0');
const src = 'app/public/shared/', content = src+'content.js', game = 'app/server/game.js';
const part = id => (C.WEAPONS[id] ? 'weapon-' : 'item-') + id;
const named = id => (C.WEAPONS[id] ?? C.RELICS[id]).name;
const section = (title, rows, ...text) => ({title, text, rows});
const unlock = u => u ? u.text + (u.need > 1 && !u.time ? ' · цель ' + u.need : '') : 'Доступен с начала игры';
const collection = {
  heroes:['Герои','У каждого своя причина выйти к рассвету. Выберите героя, чтобы увидеть его историю, приём и родное оружие.'],
  weapons:['Оружие','Основные атаки, параметры пяти уровней и варианты усиления. Откройте оружие для перехода к подходящим рецептам.'],
  passive:['Артефакты','У одних бонус зависит от редкости карты, у других от уровня. В списке показана обычная карта или эффект с фиксированным ростом.'],
  items:['Предметы и находки','На поясе помещаются два предмета, активным может быть один. Находки на земле действуют сразу.'],
  duos:['Связки','Выберите часть, чтобы найти все пары с ней. Предмет-катализатор остаётся на поясе. Два катализатора требуют свободного места для оружия.'],
  changes:['Эволюции и кузня','В эволюции оружие меняет форму. В кузне важно, кто оставляет отпечаток. Варианты усиления одного оружия собраны здесь же.'],
  effects:['Взаимодействия','Реакции на состояния врагов, сочетания ролей оружия, артефакты и бонусы после заполнения сборки.'],
  bestiary:['Бестиарий','Основные противники, особые враги и боссы. Параметры даны до поправок на время, режим и состав отряда.'],
  events:['События и испытания','Случайные встречи меняют маршрут, натиски следуют часам, а особые условия дня выбирает сервер.'],
  horde:['Армия полководца','Отряды, общее оружие, артефакты и сочетания для стороны Орды. Это отдельный набор от улучшений героев.'],
  wardrobe:['Коллекция','За достижения открываются знаки и облики. Вещи Лавки и их огранки выпадают из свёртков. Ничто из этого не увеличивает силу.']
};
const pages=[...world,...combat,...player,...editorial];
const tabs = [
  ['Замысел',['home','world','heroes','direction','arcs']],
  ['Партия',['camp','modes','controls','coop','timeline','pressure','field','finale','progress','shop']],
  ['Сборка',['build','recipes','weapons','passive','items','duos','changes','effects']],
  ['Справочник',['bestiary','events','horde','wardrobe','glossary','chronicle','engineering','about']]
];
for (const [id,[title,lead]] of entries(collection)) pages.push({id,title,lead,list:true});
function add(group, kind, key, tag, title, lead, sections=[], refs=[], sources=[content,game], extra={}) {
  const icon = ICON_ORDER.indexOf(kind+':'+key);
  pages.push({group,id:kind+'-'+key,tag,title,lead,sections,refs:[...new Set(refs)],sources,icon,...extra});
}
const parameters = {dmg:'Урон',cd:'Перезарядка, с',count:'Количество',speed:'Скорость',pierce:'Пробитие',range:'Дальность',arc:'Дуга, °',back:'За спину, °',spread:'Разброс',radius:'Радиус',rps:'Оборотов/с',hitCd:'Между ударами, с',tick:'Период, с',strikes:'Удары',chain:'Цепь',duration:'Действие, с',fuse:'Задержка, с',width:'Ширина',slow:'Замедление, доля',dur:'Действие, с',freeze:'Заморозка, с',max:'Предел',root:'Удержание, с',splash:'Радиус побочного удара',every:'Интервал, с',burn:'Горение',kb:'Отбрасывание',castCd:'Между атаками, с'};
function stats(o) {
  const levels = o.levels;
  const rows = entries(parameters).filter(([k])=>levels.some(l=>l[k]!=null))
    .map(([k,label])=>[label,...levels.map(l=>l[k]==null?'—':nums(l[k]))]);
  if(!rows.length) return [];
  return [{ title:'Базовые параметры', heads:['Уровень',...levels.map((_,i)=>['I','II','III','IV','V'][i])], rows,
    text:['Значения из таблицы атаки до модификаторов. Урон отдельного попадания и суммарный урон в секунду различаются.'] }];
}
const routes={
  knight:['abatis','В плотной группе попробуйте удержать перед собой полосу корней. Если заходят со спины, круговой удар Полумесяца позволит не выбирать сторону.'],
  witch:['orrery','Заманите преследователей туда, где кружат Искры. Если хочется перехватывать врагов до сближения, сохраните Искру для Роя светляков.'],
  ranger:['tripwire','Ведите хвост преследователей поперёк нити. Если вокруг уже нет безопасной дорожки, сравните с круговой атакой Ливня лезвий.'],
  herald:['aurora','Волна холода даёт время подойти к упавшему. Если отряду чаще нужно лечение, оставьте Ореол для Набата.'],
  smith:['firewheel','Пройдите краем толпы, чтобы огонь остался на её пути. Против окружения попробуйте вместо этого два встречных кольца Жерновов.'],
  stormcaller:['orb','В плотной толпе у шара больше соседних целей. Для цепочки от критического попадания сохраните Грозу и ищите Остроту.'],
  alchemist:['pitch','Протяните горящую дорожку через узкий проход. Если нужно замедлить несколько групп сразу, оставьте Зелье для Трясины.'],
  spearmaiden:['thundermarks','Расположите союзников по разные стороны цели. В соло пригодятся дуги между вами и вешками. Для Знамени нужны «Узы», доступные в группе.']
};
for (const [id,hero] of entries(C.HEROES)) {
  const [duo,advice]=routes[id],d=C.DUOS[duo],evo=C.EVO_BY_WEAPON[hero.weapon],e=C.EVOS[evo];
  if(!d.parts.includes(hero.weapon))throw Error('Проверьте начальное оружие '+id);
  const v=C.HERO_VERBS[id], p=portraits[id], u=C.UNLOCKS[id];
  add('heroes','hero',id,u?'Открываемые':'Стартовые',hero.name,v.line,[
    section('Перед выходом',[['Здоровье',hero.hp],['Скорость',hero.speed],['Первое оружие',named(hero.weapon)],['Как открыть',unlock(u)]]),
    section('История у костра',null,...C.HERO_STORIES[id]),
    section(v.name,[['Родное оружие',v.family.map(named).join(' · ')],...(v.items?.length?[['Родные предметы',v.items.map(named).join(' · ')]]:[])],v.desc,...(hero.traitDesc?[hero.traitDesc]:[])),
    section('Два пути сборки',[[d.name,d.parts.map(named).join(' + ')+' · обе части от III. '+d.desc],[e.name,named(hero.weapon)+' V + '+C.PASSIVES[e.requires].name+'. '+e.desc]],advice,'Это альтернативы для стартового оружия. Состав предложений зависит от забега.'),
    section('Режиссёрская проба',[['Голос',p.voice],['Сцена',p.beat]],'Вариант для обсуждения. В игре есть история героя, эта сцена придумана для библии.')
  ],['duo-'+duo,'evo-'+evo,...v.family.map(part),...(v.items??[]).map(part),'arcs','progress'],[content,'app/server/hero-verbs.js','app/public/js/hero-stories.js'],{sprite:id,meta:v.name+' · '+named(hero.weapon)});
}
for (const [id,w] of entries(C.WEAPONS)) {
  add('weapons','weapon',id,C.ROLES[w.role].name,w.name,w.desc,stats(w),['build','recipes'],[content,game],{meta:C.ROLES[w.role].name});
  for(const opt of C.OVERCLOCKS[id]) add('changes','mod',id+'-'+opt.id,'Разгоны',opt.name,opt.desc,
    [section('Оружие V',C.OVERCLOCKS[id].map(o=>[o.name,o.desc]))],[part(id),'recipes'],[content,game],{meta:w.name,icon:ICON_ORDER.indexOf('weapon:'+id)});
}
for(const [id,p] of entries(C.PASSIVES)){
  const rows = p.noRarity ? [['Значения I–V',p.values.join(' · ')]] : C.RARITIES.map((r,i)=>[r.name,C.passiveDesc(id,C.passiveStep(id,i))]);
  add('passive','passive',id,p.coop?'Кооператив':p.noRarity?'По уровню':'По редкости',p.name,
    p.noRarity?p.desc:rows[0][1],[section(p.noRarity?'Рост по уровням':'Что даёт одна карта',rows,...(p.coop?['Выпадает в группе от двух героев.']:[]))],['build']);
}
for(const [id,r] of entries(C.RELICS)){
  add('items','item',id,r.awakened?'Пробуждённые':r.type==='active'?'Активные':'Пассивные',r.name,r.desc.split(" Катализатор связок с")[0],
    [section('На поясе',[['Применение',r.type==='active'?'Клавиша F':'Автоматически'],...(r.cd?[['Откат',r.cd+' с']]:[]),['Катализатор',C.ITEM_ATTACKS[id]?'Да, считается частью III уровня':'Нет'],...(C.ITEM_ATTACKS[id]?[["С чем соединяется",Object.values(C.DUOS).filter(d=>d.parts.includes(id)).map(d=>named(d.parts.find(k=>k!==id))).join(' · ')]]:[])])],['build','recipes']);
}
const pickupText={
  star:'Всем по 30% от цены следующего уровня. Живым ещё по 20 здоровья.',
  cracker:'В радиусе 650 убивает обычных врагов. По боссам, элите и особым врагам базовый урон равен 10% максимального здоровья.',
  slowtime:'В радиусе 650 на 6 секунд замедляет врагов на 70%. Для боссов предел замедления — 40%.',
  rage:'Живые союзники в радиусе 300 и сам герой наносят на 50% больше урона в течение 10 секунд.'
};
for(const [id,r] of entries(C.ITEMS)) add('items','pickup',id,'На земле',r.name,pickupText[id]??r.desc,[],['field'],[content,game,'app/server/events.js'],{sprite:'item_'+id});
for(const [id,d] of entries(C.DUOS)){
  const catalysts=d.parts.filter(k=>C.ITEM_ATTACKS[k]);
  add('duos','duo',id,C.isRuleDuo(id)?'Связки-правила':catalysts.length?'С предметом':'Два оружия',d.name,d.desc,
    [section('Слияние',d.parts.map(k=>[named(k),C.ITEM_ATTACKS[k]?'Предмет на поясе · считается III':'Оружие III или выше']),
      catalysts.length===2?'Оба предмета остаются. Нужен свободный слот оружия.':catalysts.length?'Предмет остаётся. Связка встаёт на место оружия.':'Связка занимает один слот. Второй освобождается.',
      'Сумма уровней 6–7 даёт I, 8–9 даёт II, 10 даёт III.'),...stats(d)],
    [...d.parts.map(part),'recipes'],[content,game,src+'confluences.js'],{meta:d.parts.map(named).join(' + '),parts:d.parts.map(part)});
}
for(const [id,e] of entries(C.EVOS)){
  const item=!!C.RELIC_AWAKEN[e.from], r=item?C.RELICS[id]:e;
  add('changes','evo',id,item?'Пробуждения':'Эволюции',r.name,r.desc,
    [section('Условия',[[named(e.from),item?'На поясе':'Оружие V'],[C.PASSIVES[e.requires].name,item?'Артефакт V':'Артефакт любого уровня']],...(id==='bastion'?['Пока за щит отвечает связка с Оберегом, пробуждение недоступно.']:[])),...(item?[]:stats(e))],
    [part(e.from),'passive-'+e.requires,...(item?['item-'+id]:[]),'recipes'],[content,game],
    {meta:named(e.from)+' + '+C.PASSIVES[e.requires].name,icon:ICON_ORDER.indexOf((item?'item:':'evo:')+id)});
}
for(const pair of Object.values(C.FORGE_RECIPES)) for(const [id,r] of entries(pair)){
  const donor=Object.keys(pair).find(k=>k!==id);
  add('changes','imprint',id,'Кузня',r.name,r.desc,[section('Оба оружия от III уровня',[['Остаётся',named(id)],['Отдаёт отпечаток',named(donor)]])],
    [part(id),part(donor),'recipes'],[content,game],{meta:named(id)+' ← '+named(donor)});
}
for(const [id,v] of entries(C.REACTIONS)) add('effects','reaction',id,'Реакции',v.name,v.desc,[],['recipes']);
for(const [id,v] of entries(C.AFFINITY)) add('effects','affinity',id,'Роли',v.name,v.desc,[],['recipes',...C.WEAPON_IDS.filter(k=>v.roles.includes(C.WEAPONS[k].role)).map(part)],
  [content,game],{meta:v.roles.map(k=>C.ROLES[k].name).join(' + ')});
for (const s of C.SYNERGIES) {
  const id = s.relic ?? s.weapon;
  add('effects','combo',id+'-'+s.passive,'Сочетания',named(id)+' + '+C.PASSIVES[s.passive].name,s.desc,[],[part(id),'passive-'+s.passive,'recipes']);
}
for (const [id,v] of entries(C.EMBERS)) add('effects','ember',id,'Угли',v.name,v.desc,[],['build']);
for (const [id,e] of entries(C.ENEMIES)){
  const boss=e.boss, tag=boss?'Боссы':C.SPECIALS[id]||id==='goldshade'?'Особые':'Орда';
  add('bestiary','enemy',id,tag,e.name+(id==='twinhalf'?' · половина':''),tactics[id],
    [section('До масштабирования',[['Здоровье',id==='twinhalf'?'Зависит от разделения Двуликого':e.hp],['Скорость',id==='boss'?'В финале по фазам — '+C.FINALE.waltz.speed.join(' / '):e.speed],['Урон при касании',e.dmg],['Опыт',e.xp],['Радиус',e.r],...(e.blastDmg?[['Взрыв',e.blastDmg+' урона по героям · радиус '+e.blastR+' · задержка '+nums(e.fuse)+' с']]:[]),...(e.shotDmg?[['Снаряд',e.shotDmg+' урона']]:[])])],
    [id==='boss'?'finale':'pressure','timeline',...(id==='twinhalf'?['enemy-twin']:[])],[content,game],{sprite:id});
}
for(const e of C.EVENTS) add('events','event',e.id,'Встречи',e.name,e.id==='streak'?'За 20 с набрать указанное в задании число убийств. Успех даёт +30% урона на 12 с и притягивает кристаллы.':e.hint,
  e.id==='altar'?[section('Варианты сделки',C.ALTAR_DEALS.map(d=>[d.name,d.desc]))]:[],['field'],[content,'app/server/events.js']);
for(const e of C.PEAKS) add('events','peak',e.id,'Натиски',e.name,e.hint,[],['timeline','pressure']);
for(const d of DAILY_RULES){
  const rows=Object.values(C.MODES).map(m=>[m.name,dailyInMode({...d,version:DAILY_VERSION},m.id).description]);
  add('events','daily',d.id,'Испытания',d.name,'В «Полной ночи» действует следующее правило. '+rows[0][1],[section('По длительности',rows)],['modes'],[src+'daily.js']);
}

const armySources=[src+'horde-content.js','app/server/horde-mode.js','app/server/horde-combat.js'];
for(const [id,p] of entries(H.HORDE_PACKS)){
  const units = [...new Set(p.units)];
  add('horde','pack',id,'Отряды',p.name,p.desc,[
    section('Отряд',[['Базовая цена',p.cost],['Доступен с',time(p.at)],['Бойцов',p.units.length]]),
    section('Состав',units.map(k=>[C.ENEMIES[k].name,p.units.filter(u=>u===k).length]))
  ],['modes',...units.map(k=>'enemy-'+k)],armySources,{sprite:units[0],meta:p.cost+' ресурса · '+p.units.length+' бойцов'});
}
for(const [id,w] of entries(H.HORDE_WEAPONS)) add('horde','army',id,'Оружие',w.name,w.desc,[
  section('Начальный уровень',[['Урон',w.damage],['Дальность',w.range],['Перезарядка',nums(w.cooldown)+' с']])
],['modes'],armySources);
for(const [id,a] of entries(H.HORDE_ARTIFACTS)) add('horde','trinket',id,'Артефакты',a.name,a.desc,[],['modes'],armySources);
for(const r of H.HORDE_SYNERGIES) {
  const withItems=[...(r.weapons??[]).map(k=>'army-'+k),...(r.artifacts??[]).map(k=>'trinket-'+k)];
  add('horde','union',r.id,'Сочетания',r.name,r.desc,[],withItems,armySources,{meta:withItems.map(i=>pages.find(p=>p.id===i).title).join(' + ')});
}
for(const [id,h] of entries(HATS)) add('wardrobe','hat',id,'Знаки достижений',h.name,h.text,[],['progress'],[src+'hats.js','app/server/hats-run.js']);
for(const [id,h] of entries(COSMETICS)) add('wardrobe','look',id,'Облики героев',h.name,unlock(h),[],['progress'],[src+'cosmetics.js']);
for (const it of SHOP_ITEMS) {
  const r=RARITY[it.rarity];
  add('wardrobe','shop',it.id,SLOT_NAMES[it.slot],it.name,it.text,[
    section('Лавка', [['Место',SLOT_NAMES[it.slot]],['Редкость',r.name],['Огранки',it.facets.map(f=>PALETTES.find(p=>p.id===f).name).join(' · ') || 'Нет']])
  ],['shop'],[src+'shop.js',src+'ogranka.js',src+'bundles.js'],{meta:r.name});
}
const find = id => pages.find(p=>p.id===id);
find('shop').sections.push({title:'Задания будников',heads:['Обед','Полная ночь'],
  rows:TEMPLATES.map(t=>['lunch','night'].map(m=>t.text(t.thr[m]))),text:['Шаблоны заданий. На личной доске игра подставляет имя героя и название его оружия.']});
const clocks = [C.MODES.lunch.seconds,C.MODES.night.seconds];
const times = fn=>clocks.map(s=>time(fn(s)));
const peaks = C.PEAKS.map((p,i)=>[p.name,...times(s=>C.peakSchedule(s,C.bossTimes(s))[i].at)]);
const gates = [
  ['Первый выход элиты',...times(s=>C.ELITE_START/C.timeScale(s))],
  ['Первое вторжение · от двух героев',...times(s=>C.INVASION.from/C.timeScale(s))],
  ...C.BOSS_SCHEDULE.map((_,i)=>['Босс '+(i+1),...times(s=>C.bossTimes(s)[i])]),
  ...peaks,
  ['Караван · начало окна',...times(s=>s*.35)],['Караван уходит',...times(s=>s*.55)],
  ['Аванпосты · конец позднего входа',...times(s=>s*2/3)],
  ['Предупреждение о финале',...times(s=>s-C.finaleFight(s)-C.FINALE.prelude-C.FINALE.warn)],
  ['Поле сжимается',...times(s=>s-C.finaleFight(s)-C.FINALE.prelude)],
  ['Владыка ночи',...times(s=>s-C.finaleFight(s))],
  ['Рассвет',...times(s=>s)]
];
const seconds = v=>v.split(':').reduce((n,t)=>n*60+Number(t),0);
find('timeline').sections.unshift(
  {title:'Расписание обычной партии',heads:['Событие','Обед','Полная ночь'],rows:gates.sort((a,b)=>seconds(a[2])-seconds(b[2])),
   text:['Время от старта. Таблица упорядочена по полной ночи. У обычных боссов фиксированы выходы, но не порядок имён.']},
  {title:'Состав волн',heads:['Обед','Ночь','Темп','Виды и относительные веса'],rows:C.WAVES.map(w=>[...times(s=>w.at/C.timeScale(s)),nums(w.rate),entries(w.types).map(([k,v])=>C.ENEMIES[k].name+' ×'+nums(v)).join(' · ')]),
   text:['Темп — базовое значение таблицы волны в секунду до модификаторов. Веса задают относительную частоту, а не размер группы. Например, в начале на три Тени в среднем приходится один Упырь.']}
);
const related = {
  home:['world','camp','scene-fire','timeline','about'],world:['arcs','direction','scene-oath'],arcs:['world','heroes','scene-hand'],
  direction:['scene-fire','scene-waltz','scene-heart'],camp:['heroes','modes','scene-fire'],modes:['horde','events','timeline','scene-army','scene-solo'],
  controls:['scene-choice','coop','build'],coop:['scene-hand','hero-herald','progress'],build:['weapons','passive','items','recipes','scene-choice'],
  recipes:['duos','changes','effects','scene-fusion'],pressure:['timeline','bestiary','scene-ring'],timeline:['pressure','field','finale','events'],
  field:['events','items','scene-route','scene-post'],finale:['enemy-boss','scene-heart','scene-kill','scene-survive','scene-fall'],
  progress:['wardrobe','shop','scene-log'],shop:['wardrobe','scene-wax'],chronicle:['progress','direction','engineering'],engineering:['about','glossary'],about:['home','engineering']
};
for(const [k,refs] of entries(related)) find(k).refs=refs;
for(const scene of scenes) pages.push({...scene,lead:scene.focus,scene:true});
for(const p of pages){
  p.refs??=[];
  p.back=pages.filter(x=>x.refs?.includes(p.id)&&!p.refs.includes(x.id)).map(x=>x.id);
}
export const atlas={pages,acts,tabs,version:C.GAME_VERSION,icons:ICON_ORDER.length};
