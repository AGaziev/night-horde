// Персональный слой. Не смешиваем пользовательские данные с текстом издания.
const prefix='night-horde.bible.v1.', types=['Заметка','Идея','Вопрос','Правка','Решение'];
const draftKey=prefix+'draft.', noteKey=prefix+'entry.';
const editor=$('#edit'), ask=$('#ask');
let notes=[], volatile=false, drafts=[], noteFilter='Все', noteQuery='', editing=null;
const uuid=()=>crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const onPage=k=>notes.filter(n=>n.target===k);
const byNote=id=>notes.find(n=>n.id===id);
const matches=(n,f)=>f==='Все'||(f==='Решённые'?n.done:f==='Открытые'?!n.done:n.type===f);
const timestamp=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'});
function clean(raw){
  const validKey=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(k);
  if(!raw||!validKey(raw.id)||!validKey(raw.target)||!types.includes(raw.type)||typeof raw.done!=='boolean'
    ||typeof raw.text!=='string'||!raw.text.trim()||raw.text.length>20000
    ||typeof raw.quote!=='string'||raw.quote.length>1200||typeof raw.title!=='string'||raw.title.length>400
    ||!Number.isSafeInteger(raw.at)||raw.at<0||raw.at>8640000000000000
    ||(raw.pin!==null&&(!Array.isArray(raw.pin)||raw.pin.length!==2||!raw.pin.every(x=>Number.isFinite(x)&&x>=0&&x<=100)))) throw Error('Неверный формат записи');
  const {id,target,title,at,type,text,done,pin,quote}=raw;
  return {id,target,title,at,type,text,done,pin,quote};
}
function loadNotes(){
  if(volatile)return;
  const items=[],pending=[];
  try {
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k?.startsWith(draftKey)){
        try{
          const d=JSON.parse(localStorage.getItem(k));
          if(k===draftKey+d.uid&&/^[a-zA-Z0-9_-]+$/.test(d.uid))
            pending.push({...clean(d),uid:d.uid,base:d.base});
        }catch{notify('Не удалось восстановить один черновик')}
      }
      if(!k?.startsWith(noteKey))continue;
      try{const item=clean(JSON.parse(localStorage.getItem(k)));if(k===noteKey+item.id)items.push(item)}catch{notify('Одна из записей повреждена. Сохраните копию доступных пометок.')}
    }
  }catch{volatile=true;return}
  drafts=pending.sort((a,b)=>b.at-a.at);
  notes=items.sort((a,b)=>b.at-a.at);
}
function writeLatest(task){
  // Сериализуем изменения разных вкладок, когда браузер поддерживает Web Locks.
  if(navigator.locks?.request&&!volatile)return navigator.locks.request(prefix+'write',task);
  return task();
}
function storeNote(item){
  if(!volatile) localStorage.setItem(noteKey+item.id,JSON.stringify(item));
  notes=[item,...notes.filter(x=>x.id!==item.id)].sort((a,b)=>b.at-a.at);
}
const storageHint=()=>volatile?'<p class="danger">Хранилище браузера недоступно. Записи останутся только до закрытия страницы. Выгрузите JSON.</p>':'';
function postit(k){
  return `<div class="postit"><div class="line spread"><h3>На полях ${countFor(k)||''}</h3>${button('new',svg('add'),'square','aria-label="Добавить пометку"')}</div>
    ${onPage(k).length?onPage(k).map(n=>noteCard(n,true)).join(''):button('new','Оставить пометку…','ghost')}
    </div>`;
}
function inlineNotes(k){
  return onPage(k).length?`<section><h3>Пометки</h3>${onPage(k).map(n=>noteCard(n,true)).join('')}</section>`:'';
}
function noteCard(n,small=false){
  const to=byId(n.target)||n.target==='board';
  const place=n.target==='general'?'Общая запись':to?link(n.target,nameOf(n.target),'plain'):esc(n.title)+' · из другого издания';
  const pin=n.pin?' · Точка '+(onPage(n.target).filter(x=>x.pin).findIndex(x=>x.id===n.id)+1):'';
  return `<article class="note ${n.done?'done':''}"><div class="line spread"><b>${n.type}${pin}</b>${n.done?'<small>Решено</small>':''}</div>
    ${small?'':place}${n.quote?'<blockquote>'+esc(n.quote)+'</blockquote>':''}<p>${esc(n.text)}</p>
    <small>${timestamp(n.at)}</small><div class="line">${small&&n.quote?button("locate","К цитате","text",`data-key="${n.id}"`):""}${button('edit','Изменить','text',`data-key="${n.id}"`)}${button('resolve',n.done?'Вернуть':'Решено','text',`data-key="${n.id}"`)}</div></article>`;
}
function notebook(){
  return `<div class="crumb">Личный блокнот</div><div class="line spread"><h1>Пометки</h1>${button('new',svg('add')+'Общая запись')}</div>
    ${storageHint()}${draftButtons()}
    <div class="tools"><input type="search" aria-label="Поиск по записям" id="noteQuery" value="${esc(noteQuery)}" placeholder="Поиск по записям и цитатам"><span id="amount"></span></div>
    <div id="mine"></div>`;
}
const noteText=n=>fold([n.text,n.title,n.quote,n.type,nameOf(n.target)].join(' '));
function filterNotes(){
  const list=notes.filter(n=>matches(n,noteFilter)&&noteText(n).includes(fold(noteQuery)));
  $('#amount').textContent=noteFilter+' · '+list.length;
  $('#mine').innerHTML=list.map(n=>noteCard(n)).join('')||`<div class="blank"><h2>${notes.length?'Здесь нет совпадений':'Первая запись'}</h2><p>${notes.length?'Смените фильтр или запрос.':'Выделите фразу в статье, щёлкните по детали кадра или оставьте общую запись здесь. Каждую пометку можно отредактировать и отметить решённой.'}</p>${link('scene-fire','Открыть кадр у костра','plain')}</div>`;
}
function confirmAction(title,text,label,fn){
  ask.innerHTML=`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="line">${button('close','Отмена')}<button class="primary" id="yes">${esc(label)}</button></div>`;
  ask.showModal();
  $('#yes').onclick=()=>{ask.close();fn()};
}
function draftButtons(target){
  return drafts.filter(n=>!target||n.target===target).map(n=>button('resume','Черновик · '+esc(n.title)+' · '+esc(n.text.slice(0,42)),'draft','data-key="'+n.uid+'"')).join(' ');
}
function openNote({id,pin=null,quote='',resume}={}){
  const exists=id?byNote(id):null;
  const d=resume?drafts.find(x=>x.uid===resume):null;
  if(id&&!exists||resume&&!d)return;
  const target=state.id==='notes'?'general':state.id;
  const n=d??exists??{id:uuid(),target,title:target==='general'?'Общая запись':nameOf(target),type:'Заметка',text:'',quote:quote.slice(0,1200),pin,done:false};
  editing={...n,prior:byNote(n.id),base:d?d.base:exists?.at??null,uid:uuid(),previous:d};
  const shot=byId(n.target);
  editor.innerHTML=`<div class="line spread"><h2 id="editTitle">${editing.prior?'Изменить пометку':'Новая пометка'}</h2>${closer()}</div>
    <div class="crumb">${esc(n.title)}</div>${storageHint()}
    ${n.pin&&shot?.scene?`<div class="tiny shot-${shot.image}"><i style="left:${n.pin[0]}%;top:${n.pin[1]}%"></i></div>`:''}
    ${n.quote?'<blockquote>'+esc(n.quote)+'</blockquote>':''}
    <label>Тип записи<select id="type">${types.map(t=>`<option ${t===n.type?'selected':''}>${t}</option>`).join('')}</select></label>
    <textarea id="memo" rows="5" aria-label="Текст пометки" placeholder="Что стоит запомнить или изменить?" maxlength="20000">${esc(n.text)}</textarea>
    <div class="hint" id="saved" role="status">⌘ / Ctrl + Enter сохраняет пометку</div>
    <div class="line spread"><div class="line">${editing.prior?button('delete','Удалить','danger'):''}${button('discard',d?'Удалить черновик':'Отменить')}</div>${button('save','Сохранить','primary')}</div>`;
  editor.showModal();
  $('#memo').focus();
  $('#memo').setSelectionRange(n.text.length,n.text.length);
  $('#memo').oninput=$('#type').onchange=saveDraft;
}
function currentNote(){
  return clean({...editing,text:$('#memo').value,type:$('#type').value,at:Date.now()});
}
function removeDraft(d){
  if(!d)return;
  // Если тот же черновик уже подхватили в другой вкладке, сохраняем её изменения.
  if(!volatile){
    const value=localStorage.getItem(draftKey+d.uid);
    if(value&&JSON.parse(value).at===d.at)localStorage.removeItem(draftKey+d.uid);
  }
  drafts=drafts.filter(x=>x.uid!==d.uid||x.at!==d.at);
}
function clearDraft(){
  try{
    removeDraft(editing.previous);
    removeDraft(editing.pending);
  }catch{notify('Не удалось очистить черновик')}
}
function saveDraft(){
  if(!$('#memo').value.trim()){$('#saved').textContent='Введите текст пометки';return}
  const d={...currentNote(),uid:editing.uid,base:editing.base};
  try{
    if(!volatile)localStorage.setItem(draftKey+d.uid,JSON.stringify(d));
    editing.pending=d;
    drafts=[d,...drafts.filter(x=>x.uid!==d.uid)];
    removeDraft(editing.previous);
    editing.previous=null;
    $('#saved').textContent=volatile?'Черновик только в памяти':'Черновик сохранён в браузере';
  }catch{$('#saved').textContent='Нет места для черновика. Скопируйте текст перед закрытием.'}
}
function submitNote(){
  const session=editing;
  return writeLatest(()=>{if(editor.open&&editing===session)saveNote()});
}
function saveNote(){
  if(!$('#memo').value.trim()){$('#saved').textContent='Введите текст пометки';$('#memo').focus();return}
  const n=currentNote();
  let conflict=false;
  try{
    loadNotes();
    if((byNote(n.id)?.at??null)!==editing.base){n.id=uuid();conflict=true}
    storeNote(n);
  }catch{$('#saved').textContent='Нет места для записи. Текст остался в редакторе. Скопируйте его.';return}
  clearDraft();
  editor.close();
  if(state.id==='notes'){noteFilter='Все';noteQuery=''}
  render(true);
  notify(volatile?'Сохранено в памяти. Выгрузите JSON.':conflict?'Исходная запись изменилась. Сохранена отдельная версия.':'Пометка сохранена');
}
function deleteNote(){
  const n=editing.prior;
  confirmAction('Удалить пометку?',n.text.slice(0,160),'Удалить',()=>writeLatest(()=>{
    try{
      loadNotes();
      if(byNote(n.id)?.at!==editing.base){
        $('#saved').textContent='Запись уже изменилась. Удаление отменено. Закройте редактор и проверьте новую версию.';
        return;
      }
      if(!volatile)localStorage.removeItem(noteKey+n.id);
    }catch{$('#saved').textContent='Не удалось удалить запись';return}
    notes=notes.filter(x=>x.id!==n.id);
    clearDraft();editor.close();render(true);notify('Пометка удалена');
  }));
}
function resolveNote(id){
  const prior=byNote(id);
  loadNotes();
  const n=byNote(id);
  if(!n||n.at!==prior?.at){render(true);notify('Запись уже изменилась. Проверьте новую версию.');return}
  try{storeNote({...n,done:!n.done,at:Date.now()});render(true)}catch{notify('Не удалось изменить запись. Проверьте хранилище браузера.')}
}
function download(format){
  loadNotes();
  let content;
  if(format==='json')content=JSON.stringify({format:'night-horde-notes/1',version:book.version,notes,drafts},null,2);
  else{
    const md=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/^/gm,'> ');
    content='# Ночная орда · Пометки · '+book.version+'\n\n'+[...notes,...drafts].map(n=>
      `## ${n.uid?'Черновик':n.type} · ${md(n.title).slice(2)}\n\n${timestamp(n.at)} · ${n.done?'решено':'открыто'} · #${n.target}${n.pin?' · x '+n.pin[0]+'%, y '+n.pin[1]+'%':''}\n\n${n.quote?'Цитата\n\n'+md(n.quote)+'\n\n':''}${md(n.text)}`).join('\n\n');
  }
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:format==='json'?'application/json':'text/markdown;charset=utf-8'}));
  a.download='night-horde-'+new Date().toISOString().slice(0,10)+'.'+format;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function importNotes(file){
  if(!file)return;
  try{
    if(file.size>16000000)throw Error();
    const data=JSON.parse(await file.text());
    if(data?.format!=='night-horde-notes/1'||!Array.isArray(data.notes))throw Error();
    const rows=data.notes.map(clean);
    if(data.drafts)rows.push(...data.drafts.map(clean));
    loadNotes();
    const key=n=>JSON.stringify([n.target,n.type,n.text,n.done,n.pin,n.quote,n.at]);
    const used=new Set(notes.map(key)),ids=new Set(notes.map(n=>n.id)),extra=[];
    for(const n of rows){
      if(used.has(key(n)))continue;
      used.add(key(n));
      if(ids.has(n.id))n.id=uuid();
      ids.add(n.id);extra.push(n);
    }
    if(!extra.length){notify('Новых пометок нет');return}
    confirmAction('Добавить пометки?',`Новых записей — ${extra.length}. Ваши пометки останутся. Разные версии сохранятся отдельно, черновик станет записью.`,'Добавить',()=>writeLatest(()=>{
      loadNotes();
      let count=0;
      try{
        const seen=new Set(notes.map(key));
        for(const n of extra){
          if(seen.has(key(n)))continue;
          if(byNote(n.id))n.id=uuid();
          storeNote(n);count++;
        }
      }catch{}
      noteFilter='Все';noteQuery='';render(true);
      notify(count===extra.length?'Добавлено пометок — '+count:'Не хватило места. Добавлено '+count+' из '+extra.length);
    }));
  }catch{notify('Не удалось прочитать файл. Выберите JSON из раздела «Пометки».')}
}
