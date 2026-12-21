let state={},toastTimer,marked='',selectedResult=0;
function notify(msg){
  clearTimeout(toastTimer);
  const el=$('#toast');el.hidden=false;el.textContent=msg;
  toastTimer=setTimeout(()=>el.hidden=true,4500);
}
const pageIndex=new Map(book.pages.map(p=>[p.id,fold([p.title,p.lead,p.meta,p.tag,p.focus,p.action,p.sound,p.id,p.act,p.time,p.sections?.map(s=>[s.title,s.text,s.rows])].join(' '))]));
const matchesText=(hay,q)=>fold(q).split(' ').every(w=>hay.includes(w));
const testText=(p,q)=>matchesText(pageIndex.get(p.id),q);
function search(){
  const q=$('#query').value;
  const score=p=>fold(p.title)===fold(q)?0:fold(p.title).startsWith(fold(q))?1:matchesText(fold(p.title+' '+(p.meta??'')),q)?2:3;
  const hits=q?book.pages.filter(x=>testText(x,q)).sort((a,b)=>score(a)-score(b)):
    ['heroes','duos','scene-fire','timeline','finale','progress','shop','about'].map(byId);
  const personal=q?notes.filter(n=>matchesText(noteText(n),q)):[];
  $('#found').innerHTML=`<h3>${q?'Совпадений · '+(hits.length+personal.length):'Быстрый переход'}</h3>`+
    personal.map(n=>button('edit','<small>Пометка · '+esc(n.title)+'</small><b>'+esc(n.text.slice(0,100))+'</b>','result',`data-key="${n.id}"`)).join('')+
    hits.map(x=>`<a class="result" href="#${x.id}"><small>${esc(x.scene?'Кадр '+ordinal(x)+' · '+x.time:x.group?nameOf(x.group):'Библия')}</small>
      <b>${esc(x.title)}${x.meta?' · '+esc(x.meta):''}</b></a>`).join('')+
    (!hits.length&&!personal.length?'<p>Ничего не найдено. Попробуйте часть названия или другое слово.</p>':'');
  selectedResult=0;
  $('#found .result')?.classList.add('current');
}
function find(){
  $('#finder').showModal();$('#query').value='';search();$('#query').focus();
}
const listStates=new Map();
function rememberList(){
  if(!state.p?.list||!$('#within'))return;
  listStates.set(state.id,[$('#within').value,$('#part')?.value,$('.filters .selected')?.dataset.value]);
}
function locateQuote(n){
  if(!n?.quote)return;
  const nodes=main.querySelectorAll('p,td,th,h1,h2,.explain,.meta,.name');
  const el=[...nodes].find(el=>!el.closest('.note')&&el.textContent.includes(n.quote.split('\n')[0]));
  if(!el){notify('Текст изменился. Исходная цитата осталась в пометке.');return}
  el.scrollIntoView({block:'center'});
  el.classList.add('located');
  setTimeout(()=>el.classList.remove('located'),4000);
}
function render(keep=false){
  const wanted=location.hash.slice(1);
  const id=byId(wanted)||['notes','board'].includes(wanted)?wanted:'home';
  const p=byId(id);
  rememberList();
  const inputs=listStates.get(id);
  const y=keep?window.scrollY:0;
  state={id,p};
  document.title=nameOf(id)+' · Ночная орда';
  $('#quote').hidden=true;
  header();sidebar();
  const view=id==='notes'?notebook():id==='board'?board():id==='home'?home(p):p.scene?scene(p):p.list?indexList(p):article(p);
  main.innerHTML=(id==='notes'?'':storageHint())+(id==='notes'?'':draftButtons(id==='home'?null:id))+view;
  if(p?.list){
    if(inputs){
      $('#within').value=inputs[0]??'';
      if($('#part'))$('#part').value=inputs[1]??'';
      if(inputs[2])document.querySelectorAll('.filters button').forEach(el=>el.classList.toggle('selected',el.dataset.value===inputs[2]));
    }
    filterList();
    $('#within').oninput=filterList;
    if($('#part'))$('#part').onchange=filterList;
  }
  if(id==='notes'){
    filterNotes();$('#noteQuery').oninput=e=>{noteQuery=e.target.value;filterNotes()};
  }
  if(!keep)main.focus({preventScroll:true});
  window.scrollTo(0,y);
}
function zoom(){
  const viewer=$('#viewer'),p=state.p;
  viewer.innerHTML=`<div class="line spread"><b>${esc(p.title)} · ${p.time}</b>${pager(p)}${closer()}</div>${photo(p)}`;
  if(!viewer.open)viewer.showModal();
}
function step(n){
  const p=scenes[scenes.indexOf(state.p)+n];
  if(p)location.hash=p.id;
}
function quote(){
  const selection=window.getSelection();
  if(!selection.rangeCount||selection.isCollapsed||!main.contains(selection.anchorNode)||!main.contains(selection.focusNode)||state.id==='notes'||$('dialog[open]'))return '';
  return selection.toString().trim().slice(0,1200);
}
function showQuote(){
  const text=quote(),btn=$('#quote');
  if(!text){btn.hidden=true;return}
  marked=text;
  const rect=window.getSelection().getRangeAt(0).getBoundingClientRect();
  btn.hidden=false;
  btn.style.left=Math.max(12,Math.min(innerWidth-btn.offsetWidth-12,rect.x))+'px';
  btn.style.top=Math.min(innerHeight-54,Math.max(74,rect.bottom+5))+'px';
}
function printBoard(){
  const idMap=new Map(scenes.map(p=>[p.id,ordinal(p)+' '+p.title]));
  const printed=document.createElement('div');
  printed.id='print';
  printed.innerHTML=`<section id="pdf-index" class="sheet intro"><div class="crumb">Ночная орда · ${book.version} · Раскадровка</div><h1>До рассвета</h1>
   <p class="lead">Когда-то Страж остался у ворот один. Сегодня он может успеть за Ведьмой.</p>
   <div class="printIndex">${scenes.map(s=>`<a href="#pdf-${s.id}"><b>${ordinal(s)}</b> ${esc(s.title)}</a>`).join('')}</div>
   <p>Постановка в локальной игре · 1280 × 720 · Несколько дублей, ускорение времени и подготовленные состояния. Звук и монтаж предложены для обсуждения. Кадры 19–22 показывают разные исходы.</p></section>`+
   scenes.map(p=>`<section class="sheet" id="pdf-${p.id}">
     <div class="line spread"><span class="crumb">Ночная орда · ${p.act}</span><b><a href="#pdf-index">К оглавлению</a>　 ${ordinal(p)} / ${scenes.length}</b></div>
     <h1>${esc(p.title)} <small>${p.time}</small></h1>
     <div class="printgrid">${thumb(p)}<div><h3>Что в кадре</h3><p>${esc(p.focus)}</p>
     <h3>Решение игрока</h3><p>${esc(p.action)}</p>
     <h3>Звук и монтаж · идея</h3><p>${esc(p.sound)}</p></div></div>
     <div class="printLinks">Переходы ${p.next.map(id=>`<a href="#pdf-${id}">${esc(idMap.get(id))}</a>`).join('')}</div>
     </section>`).join('');
  document.body.append(printed);document.body.classList.add('printing');
  window.print();
}
window.addEventListener('afterprint',()=>{$('#print')?.remove();document.body.classList.remove('printing')});
$('#query').oninput=search;
$('#upload').onchange=e=>{importNotes(e.target.files[0]);e.target.value=''};
editor.onclose=()=>{loadNotes();render(true)};
document.addEventListener('pointerdown',e=>{if(e.target.closest('[data-do="new"]'))marked=quote()});
document.addEventListener('pointerup',e=>{if(!e.target.closest('button'))setTimeout(showQuote,0)});
document.addEventListener('scroll',()=>$('#quote').hidden=true);
document.addEventListener('click',e=>{
  const a=e.target.closest('a'),btn=e.target.closest('button'),pic=e.target.closest('[data-photo]');
  if(a){
    if($('#finder').open)$('#finder').close();
    if(a.getAttribute('href')===location.hash)window.scrollTo(0,0);
    return;
  }
  if(pic&&!btn){
    const r=pic.getBoundingClientRect();
    const pin=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.max(0,Math.min(100,Math.round(v*10000)/100)));
    if($('#viewer').open)$('#viewer').close();
    openNote({pin});return;
  }
  if(!btn)return;
  const {do:act,key,value}=btn.dataset;
  switch(act){
    case 'close':btn.closest('dialog').close();break;
    case 'find':find();break;
    case 'jump':document.getElementById(key).scrollIntoView();break;
    case 'tag':document.querySelectorAll('.filters button').forEach(el=>el.classList.toggle('selected',el===btn));filterList();break;
    case 'next':step(1);break;
    case 'prev':step(-1);break;
    case 'zoom':zoom();break;
    case 'print':printBoard();break;
    case 'new':case 'quote':$('#quote').hidden=true;openNote({quote:marked||quote()});marked='';break;
    case 'resume':openNote({resume:key});break;
    case 'save':submitNote();break;
    case 'locate':locateQuote(byNote(key));break;
    case 'discard':clearDraft();editor.close();render(true);break;
    case 'delete':deleteNote();break;
    case 'edit':btn.closest('dialog')?.close();openNote({id:key});break;
    case 'resolve':writeLatest(()=>resolveNote(key));break;
    case 'filter':noteFilter=value;render(true);break;
    case 'export':download('json');break;
    case 'markdown':download('md');break;
    case 'upload':$('#upload').click();break;
  }
});
document.addEventListener('keydown',e=>{
  if(ask.open)return;
  const mod=e.ctrlKey||e.metaKey;
  if(editor.open){
    if(mod&&e.key==='Enter'){e.preventDefault();submitNote()}
    return;
  }
  if($('#finder').open){
    const hits=[...document.querySelectorAll('#found .result')];
    if(!hits.length)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();hits[selectedResult].classList.remove('current');
      selectedResult=(selectedResult+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length;
      const item=hits[selectedResult];item.classList.add('current');item.scrollIntoView({block:'nearest'});
    }else if(e.key==='Enter'&&e.target===$('#query')){e.preventDefault();hits[selectedResult].click()}
    return;
  }
  if(e.target.matches('input,textarea,select'))return;
  if((mod&&e.code==='KeyK'||e.key==='/')&&!$('#viewer').open){e.preventDefault();find()}
  if(!mod&&state.p?.scene&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}
});
window.addEventListener('hashchange',()=>{
  if(editor.open)editor.close();
  if(ask.open)ask.close();
  if($('#finder').open)$('#finder').close();
  render();
  if($('#viewer').open)state.p?.scene?zoom():$('#viewer').close();
});
window.addEventListener('storage',e=>{
  if(e.key?.startsWith(prefix)&&e.key!==prefix+'check'&&!editor.open&&!volatile){
    loadNotes();
    if(e.key.startsWith(noteKey)||state.id==='notes'&&!$('#noteQuery')?.matches(':focus'))render(true);
  }
});
loadNotes();
render();
