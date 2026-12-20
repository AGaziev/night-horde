const $=q=>document.querySelector(q);
const pages=new Map(book.pages.map(p=>[p.id,p]));
const byId=id=>pages.get(id);
const scenes=book.pages.filter(p=>p.scene);
const group=id=>book.pages.filter(p=>p.group===id);
const main=$('#main'), nav=$('#chapters');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold=s=>String(s).toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]+/g,' ').trim();
const num=i=>String(i).padStart(2,'0');
const ordinal=p=>num(scenes.indexOf(p)+1);
const nameOf=id=>byId(id)?.title??({board:'Раскадровка',notes:'Пометки',general:'Общая запись'}[id]??id);
const link=(id,text=nameOf(id),cls='')=>`<a href="#${esc(id)}" class="${cls}">${esc(text)}</a>`;
const chip=id=>link(id,nameOf(id),'chip');
const symbols={
  pen:'M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4',search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  notes:'M4 3h16v13l-5 5H4z M14 21v-6h6 M8 8h8 M8 12h4',
  book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  board:'M3 4h18v16H3z M3 9h18 M3 15h18 M9 4v5 M15 4v5 M9 15v5 M15 15v5',
  close:'M6 6l12 12M6 18L18 6',expand:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  left:'M14 5l-7 7 7 7',right:'M10 5l7 7-7 7',pin:'M12 22v-8 M8 4h8L15 10l4 4H5l4-4Z',
  add:'M5 12h14 M12 5v14',check:'M4 13l5 5L20 6'
};
const svg=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[k]}"/></svg>`;
const button=(act,txt,cls='',attrs='')=>`<button data-do="${act}" class="${cls}" ${attrs}>${txt}</button>`;
const closer=()=>button('close',svg('close'),'square','aria-label="Закрыть"');
const makeNote=(text='Пометка')=>button('new',svg('pen')+text,'primary');
const sprite=(id,cls='')=>`<i aria-hidden="true" class="sprite art-${id} ${cls}"></i>`;
const visual=(p,cls='')=>p.sprite?sprite(p.sprite,cls):p.icon>=0?
  `<i class="art-icons symbol ${cls}" style="background-size:${book.icons*100}% 100%;background-position:${100*p.icon/(book.icons-1)}% 0" aria-hidden="true"></i>`:'';
const thumb=p=>`<div role="img" aria-label="${esc(p.title)}" class="photo shot-${p.image}"></div>`;
const navNames={home:'Об игре',arcs:'Сюжетные линии',controls:'Управление',coop:'Кооператив',pressure:'Волны и боссы',field:'Цели на карте',finale:'Финал',build:'Рост героя',recipes:'Правила сочетаний',engineering:'Карта проекта',about:'О библии'};
const localName=id=>navNames[id]??nameOf(id);
function header(){
  const tabs=[['home','book','Библия'],['board','board','Раскадровка'],['notes','notes','Пометки']];
  const active=state.id==='notes'?'notes':state.id==='board'||state.p?.scene?'board':'home';
  $('#top').innerHTML=`<a href="#home" class="logo">${sprite('campfire')}Ночная орда</a><nav aria-label="Издание">${
    tabs.map(([id,key,label])=>`<a href="#${id}" ${id===active?'aria-current="page"':''}>${svg(key)}${label}${id==='notes'?'<small>'+notes.length+'</small>':''}</a>`).join('')
  }</nav>${button('find',svg('search')+'Поиск по библии <kbd>⌘ / Ctrl K</kbd>','search')}${makeNote('Пометка')}`;
}
const countFor=k=>notes.filter(n=>n.target===k).length;
const flag=k=>countFor(k)?`<span class="flag" title="Пометок">${svg('pen')}${countFor(k)}</span>`:'';
function sidebar(){
  const {p,id}=state;
  const old=nav.scrollTop;
  const category=p?.scene||id==='board'?'scenes':id==='notes'?'notes':'book';
  const reset=nav.dataset.category!==category;
  nav.dataset.category=category;
  if(category==='scenes'){
    nav.innerHTML=link('board','Все кадры · '+scenes.length,'tocTop'+(id==='board'?' active':''))+
      book.acts.map(act=>`<h3>${act}</h3>${scenes.filter(x=>x.act===act).map(x=>`<a href="#${x.id}" class="${x===p?'active':''}"><span class="index">${ordinal(x)}</span>${esc(x.title)}${flag(x.id)}</a>`).join('')}`).join('');
  }else if(category==='notes'){
    nav.innerHTML=`<h3>Блокнот</h3>${['Все','Открытые','Решённые',...types].map(filter=>button('filter',filter+'<small>'+notes.filter(n=>matches(n,filter)).length+'</small>',filter===noteFilter?'active':'',`data-value="${filter}"`)).join('')}
    <h3>Резервная копия</h3>${button('export','Сохранить JSON')+button('upload','Импорт JSON')+button('markdown','Выгрузить Markdown')}
    <p class="asideText">Записи хранятся в этом браузере. Для переноса на другой компьютер сохраните JSON.</p>${link('about','О хранении пометок','plain')}`;
  }else{
    nav.innerHTML=book.tabs.map(([label,ids])=>`<h3>${label}</h3>${ids.map(k=>`<a href="#${k}" class="${k===(p?.group??id)?'active':''}">${esc(localName(k))}${flag(k)}${byId(k).list?'<small>'+group(k).length+'</small>':''}</a>`).join('')}`).join('')+`<p class="asideText">Издание ${book.version}<br>20 декабря 2026</p>`;
  }
  nav.scrollTop=reset?0:old;
  const el=nav.querySelector('.active');
  if(el&&(el.getBoundingClientRect().bottom>innerHeight-12||el.getBoundingClientRect().top<80)) nav.scrollTop+=el.getBoundingClientRect().top-innerHeight/2;
}
const row=(p)=>`<a class="record" href="#${p.id}">${visual(p)}<div><div class="name">${esc(p.title)} ${flag(p.id)}</div>${p.meta?`<div class="meta">${esc(p.meta)}</div>`:''}<div class="explain">${esc(p.lead)}</div></div>${svg('right')}</a>`;
const table=s=>`<div class="wrap"><table>${s.heads?'<thead><tr>'+s.heads.map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr></thead>':''}<tbody>${s.rows.map(r=>'<tr>'+r.map((v,i)=>i===0?'<th scope="row">'+esc(v)+'</th>':'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
const badge=p=>p.group?link(p.group)+' <span> / </span> '+esc(p.tag):p.id==='arcs'?'Авторские эскизы':p.list?'Справочник · '+group(p.id).length:book.tabs.find(t=>t[1].includes(p.id))?.[0]+' · '+book.version;
const heading=p=>`<div class="pageHeading"><div><div class="crumb">${badge(p)}</div><h1>${esc(p.title)}</h1>${p.meta?`<div class="meta">${esc(p.meta)}</div>`:''}<p class="lead">${esc(p.lead)}</p></div>${visual(p,'large')}</div>`;
function indexList(p){
  const all=group(p.id), tags=[...new Set(all.map(x=>x.tag))];
  const options=p.id==='duos'?`<label>Часть рецепта <select id="part"><option value="">Любая</option>${[...new Set(all.flatMap(x=>x.parts))].sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'ru')).map(k=>`<option value="${k}">${esc(nameOf(k))}</option>`).join('')}</select></label>`:'';
  return `${heading(p)}${inlineNotes(p.id)}
    <div class="tools">${options}<input type="search" id="within" aria-label="Поиск в разделе" placeholder="Найти в разделе"><span id="amount"></span></div>
    <div class="filters">${['Все',...tags].map(t=>button('tag',esc(t),t==='Все'?'selected':'',`data-value="${esc(t)}"`)).join('')}</div>
    <div id="records"></div>`;
}
function filterList(){
  const p=state.p,tag=$('.filters .selected').dataset.value,part=$('#part')?.value;
  const list=group(p.id).filter(x=>(tag==='Все'||x.tag===tag)&&(!part||x.parts.includes(part))&&testText(x,$('#within').value));
  $('#amount').textContent='Найдено '+list.length;
  $('#records').className=p.id==='heroes'||p.id==='bestiary'?'figures':'';
  $('#records').innerHTML=list.map(row).join('')||'<p>Совпадений нет. Измените запрос или выберите другую категорию.</p>';
}
const storyTile=s=>`<a class="tile" href="#${s.id}">${thumb(s)}<div class="line"><small>${ordinal(s)} · ${esc(s.time)}</small>${flag(s.id)}</div><b>${esc(s.title)}</b></a>`;
function margin(p){
  const ref=[...p.refs,...p.back].map(byId);
  const frames=ref.filter(r=>r.scene),other=ref.filter(r=>!r.scene);
  return `<aside>
    ${postit(p.id)}
    ${frames.length?`<h3>В раскадровке</h3>${frames.map(storyTile).join('')}`:''}
    ${other.length?`<h3>По теме</h3><div class="chips">${other.map(x=>chip(x.id)).join('')}</div>`:''}
  </aside>`;
}
function sources(p){
  return p.sources?.length?`<details><summary>Источники · ${p.sources.length}</summary><p>${book.version} · ${book.sha.slice(0,7)} · GitHub</p>${p.sources.map(s=>`<a target="_blank" rel="noreferrer" href="https://github.com/AGaziev/night-horde/blob/${book.sha}/${encodeURI(s)}">${esc(s)}</a>`).join('')}</details>`:'';
}
function article(p){
  const sections=p.sections??[];
  return `<div class="reading"><article>${heading(p)}
    ${sections.length>2?`<div class="jump">${sections.map((s,i)=>button('jump',esc(s.title),'',`data-key="sec${i}"`)).join('')}</div>`:''}
    ${sections.map((s,i)=>`<section id="sec${i}"><h2>${esc(s.title)}</h2>${(s.text??[]).map(t=>'<p>'+esc(t)+'</p>').join('')}${s.rows?.length?table(s):''}</section>`).join('')}
    ${p.group&&p.back.some(id=>byId(id).group)?`<section><h2>Где встречается</h2>${p.back.map(byId).filter(x=>x.group).map(row).join('')}</section>`:''}
    ${sources(p)}
    </article>${margin(p)}</div>`;
}
function home(p){
  return `<div class="cover art-ground"><div class="coverCopy"><div class="crumb">Издание ${book.version} · 20 декабря 2026</div>
    <h1>Библия игры</h1><p>${esc(p.lead)}</p>
    <div class="line">${link('board','Смотреть раскадровку','primary')}${link('world','Мир и конфликт','plain')}</div></div>
    <div class="campArt" aria-hidden="true">${sprite('knight_sit')}${sprite('campfire')}${sprite('witch_sit')}</div></div>
    <div class="heroRow">${group('heroes').map(x=>`<a href="#${x.id}">${visual(x)}${esc(x.title)}</a>`).join('')}</div>
    <div class="reading"><article><h2>${p.sections[0].title}</h2>${p.sections[0].text.map(t=>'<p>'+esc(t)+'</p>').join('')}
    <section><h2>От костра до рассвета</h2><div class="montage">${['fire','hand','heart'].map(k=>storyTile(byId('scene-'+k))).join('')}</div></section>
    <section><h2>${p.sections[1].title}</h2><p>${p.sections[1].text[0]}</p>${table(p.sections[1])}</section>${sources(p)}</article>
    <aside>${postit(p.id)}<h3>Быстрый переход</h3>${['timeline','duos','bestiary','shop','arcs','about'].map(k=>link(k,nameOf(k),'quick')).join('')}</aside></div>`;
}
function board(){
  return `<div class="crumb">Раскадровка · ${scenes.length} кадров</div>
    <h1>До рассвета</h1><p class="lead">У ворот Страж остался один. В эту ночь рядом с ним Ведьма. Что изменится, если он вернётся за ней?</p>
    <div class="line">${link(scenes[0].id,'Начать с первого кадра','primary')}${button('print','Печать / PDF')}${link('about','О постановке','plain')}</div>
    <p class="hint">Постановка в локальной игре · 1280 × 720 · Несколько дублей, три исхода. Звук и монтаж предложены для обсуждения.</p>${inlineNotes('board')}
    ${book.acts.map(act=>`<section><h2>${act}</h2><div class="montage">${scenes.filter(s=>s.act===act).map(storyTile).join('')}</div></section>`).join('')}`;
}
function photo(s){
  const pins=onPage(s.id).filter(n=>n.pin);
  return `<div class="canvas shot-${s.image}" data-photo="${s.id}" aria-label="${esc(s.focus)}" title="Нажмите на деталь для пометки">
    ${pins.map((n,i)=>button('edit',i+1,'pin',`style="left:${n.pin[0]}%;top:${n.pin[1]}%" data-key="${n.id}" title="${esc(n.text.slice(0,100))}" aria-label="Пометка ${i+1}"`)).join('')}</div>`;
}
function pager(p){
  const i=scenes.indexOf(p);
  return `<div class="line pager">${button('prev',svg('left'),'square','aria-label="Предыдущий кадр"'+(i?'':' disabled'))}${ordinal(p)} / ${scenes.length}${button('next',svg('right'),'square','aria-label="Следующий кадр"'+(i===scenes.length-1?' disabled':''))}</div>`;
}
function scene(p){
  return `<div class="line spread"><div class="crumb">${link('board','Раскадровка')} / ${p.act}</div>${pager(p)}</div>
   <div class="sceneLayout"><div><h1>${esc(p.title)}</h1>${photo(p)}
   <div class="line spread caption"><span>${svg('pin')}Щелчок по кадру добавит пометку</span>${button('zoom',svg('expand')+'Увеличить')}</div>
   <h3>${p.next.length>1?'Варианты перехода':'Переход'}</h3><div class="chips">${p.next.map(k=>link(k,ordinal(byId(k))+' · '+nameOf(k),'chip')).join('')}</div>
   ${inlineNotes(p.id)}</div>
   <aside><div class="time">${esc(p.time)}</div><h3>Что в кадре</h3><p>${esc(p.focus)}</p><h3>Решение игрока</h3><p>${esc(p.action)}</p>
   <h3>Звук и монтаж · идея</h3><p>${esc(p.sound)}</p>
   <div class="chips">${p.refs.map(chip).join('')}</div></aside></div>
   <p class="hint">Локальная постановка · ${book.version} · Стрелки ← → листают кадры по порядку.</p>`;
}
