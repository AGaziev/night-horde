// Проверка готового HTML. Тестовые записи живут только во временном профиле.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { atlas } from './atlas.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const path=resolve(process.argv[2]??join(import.meta.dirname,'index.html'));
const url=pathToFileURL(path).href;
const options={channel:'chrome',args:['--mute-audio'],headless:true,viewport:{width:1280,height:720}};
const dir=mkdtempSync(join(tmpdir(),'horde-bible-'));
const errors=[];
let ctx;
async function launch(profile){
  ctx=await chromium.launchPersistentContext(join(dir,profile),options);
  const p=ctx.pages()[0];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Внешний запрос')});
  p.setDefaultTimeout(4500);
  await p.goto(url);
  return p;
}
try{
  let page=await launch('local');
  const click=sel=>page.locator(sel).first().click();
  const act=async k=>{
    await click('[data-do="'+k+'"]');
    if(k==='resolve'||k==='save')await page.evaluate(()=>navigator.locks.request(prefix+'write',()=>{}));
  };
  const visit=async id=>{
    await page.goto(url+'#'+id);
    await page.waitForFunction(k=>document.title===nameOf(k)+' · Ночная орда',id);
  };
  const n=()=>page.evaluate(()=>notes.length);
  const save=async text=>{
    await page.fill('#memo',text);
    await page.keyboard.press('Control+Enter');
    await page.waitForSelector('#edit',{state:'hidden'});
  };
  const download=async action=>{
    const d=page.waitForEvent('download');
    await act(action);
    const target=join(dir,action);
    await (await d).saveAs(target);
    return readFileSync(target,'utf8');
  };
  const upload=async content=>page.setInputFiles('#upload',{name:'notes.json',mimeType:'application/json',buffer:Buffer.from(content)});
  assert.equal(await n(),0);
  await page.keyboard.press('Control+k');
  await page.fill('#query','засека');
  await page.keyboard.press('Enter');
  await page.waitForURL(/#duo-abatis$/);
  await visit('duos');
  await page.selectOption('#part','weapon-whip');
  const expected=atlas.pages.filter(p=>p.parts?.includes('weapon-whip'));
  assert.equal(await page.locator('#records a').count(),expected.length);
  await page.fill('#within','засека');
  assert.equal(await page.locator('#records a').count(),1);
  await visit('hero-knight');
  await visit('duos');
  assert.equal(await page.inputValue('#within'),'засека');
  assert.equal(await page.inputValue('#part'),'weapon-whip');
  await visit('hero-knight');
  const quote=page.locator('#sec1 p').first();
  await quote.scrollIntoViewIfNeeded();
  await quote.click({clickCount:3});
  await click('#quote');
  await page.selectOption('#type','Вопрос');
  await save('Проверить «Рубеж»\nСледующая строка');
  assert.match(await page.locator('.note blockquote').textContent(),/ворот/);
  await act('locate');assert.equal(await page.locator('#sec1 .located').count(),1);
  await visit('scene-fire');
  await act('zoom');
  await page.locator('#viewer .canvas').click({position:{x:350,y:180}});
  await save('Подсветить союзника');
  assert.equal(await page.locator('.pin').count(),1);
  await click('.pin');
  await save('Два героя <img src=x> & огонь');
  assert.equal(await page.locator('.note img').count(),0);
  await page.keyboard.press('ArrowRight');
  await page.waitForURL(/#scene-oath$/);
  await act('new');await page.fill('#memo','Незаконченная мысль');
  await ctx.close();
  page=await launch('local');
  assert.equal(await n(),2);
  await act('resume');assert.equal(await page.inputValue('#memo'),'Незаконченная мысль');
  await act('save');
  await visit('notes');
  await act('resolve');await click('[data-value="Решённые"]');
  assert.equal(await page.locator('#mine .note').count(),1);
  await click('[data-value="Все"]');
  await page.fill('#noteQuery','два героя');
  assert.equal(await page.locator('#mine .note').count(),1);
  const copy=await download('export'),md=await download('markdown');
  assert.equal(JSON.parse(copy).notes.length,3);assert.match(md,/Рубеж/);
  await ctx.close();
  page=await launch('import');
  await visit('notes');
  await upload(copy);await click('#yes');await page.evaluate(()=>navigator.locks.request(prefix+'write',()=>{}));
  assert.equal(await n(),3);
  await upload(copy);await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Новых пометок нет');
  assert.equal(await n(),3);
  const other=JSON.parse(copy);
  other.notes[0].text='Ещё одна версия';
  await upload(JSON.stringify(other));await click('#yes');await page.evaluate(()=>navigator.locks.request(prefix+'write',()=>{}));assert.equal(await n(),4);
  await upload('[]');await page.waitForFunction(()=>document.querySelector('#toast').textContent.startsWith('Не удалось'));
  assert.equal(await n(),4);
  await act('edit');await act('delete');await click('#yes');await page.evaluate(()=>navigator.locks.request(prefix+'write',()=>{}));assert.equal(await n(),3);
  await visit('scene-fire');assert.equal(await page.locator('.pin').count(),1);
  // Две вкладки могут вести независимые черновики и редактировать одну запись.
  const second=await ctx.newPage();
  second.on('pageerror',e=>errors.push(e.message));
  second.setDefaultTimeout(4500);
  await second.goto(url+'#notes');
  await act('new');await page.fill('#memo','На полях кадра');
  await second.click('#top [data-do="new"]');await second.fill('#memo','Из другой вкладки');
  await page.keyboard.press('Escape');
  await second.click('#edit [data-do="discard"]');
  await page.reload();
  await act('resume');assert.equal(await page.inputValue('#memo'),'На полях кадра');await act('discard');
  await visit('notes');
  await page.fill('#noteQuery','два героя');
  await act('edit');await page.fill('#memo','Версия А');
  await second.fill('#noteQuery','два героя');
  await second.click('#mine [data-do="edit"]');
  await second.fill('#memo','Версия Б');
  await second.click('#edit [data-do="save"]');await second.waitForSelector('#edit',{state:'hidden'});
  await page.click('#edit [data-do="save"]');
  await page.waitForFunction(()=>['Версия А','Версия Б'].every(t=>notes.some(n=>n.text===t)));
  await second.close();
  await page.fill('#noteQuery','Версия А');
  await act('edit');await page.fill('#memo','Третий текст');
  await page.keyboard.press('Escape');
  await act('resolve');await act('resume');await act('save');
  await page.waitForFunction(()=>notes.some(n=>n.text==='Третий текст')&&notes.some(n=>n.text==='Версия А'&&n.done));
  await page.evaluate(()=>document.fonts.ready);
  for(const [width,height] of [[1280,720],[1600,900]]){
    await page.setViewportSize({width,height});
    const result=await page.evaluate(()=>{
      const broken=[];
      for(const id of [...book.pages.map(p=>p.id),'board','notes']){
        history.replaceState(null,'','#'+id);render();
        if(!document.querySelector('main h1')||document.documentElement.scrollWidth>innerWidth||/undefined|NaN|\[object Object\]/.test(main.innerText))broken.push(id);
        for(const a of document.querySelectorAll('a[href^="#"]'))if(!pages.has(a.hash.slice(1))&&!['#board','#notes'].includes(a.hash))broken.push([id,a.hash]);
      }
      return {broken,count:book.pages.length};
    });
    assert.equal(result.count,atlas.pages.length);
    assert.deepEqual(result.broken,[]);
    console.log(width+'×'+height,result.count+2,'страниц');
  }
  await visit('board');
  await page.evaluate(()=>{window.print=()=>{}});
  await act('print');
  await page.emulateMedia({media:'print'});
  const print=await page.evaluate(async()=>{
    await document.fonts.ready;
    const sheets=[...document.querySelectorAll('#print .sheet')];
    const overflows=sheets.slice(1).filter(s=>s.querySelector('.printgrid').getBoundingClientRect().bottom>s.querySelector('.printLinks').getBoundingClientRect().top);
    const wrongLinks=[...document.querySelectorAll('#print a')].filter(a=>!document.getElementById(a.hash.slice(1)));
    return {
      count:sheets.length,
      overflows:overflows.map(s=>s.id),
      wrongLinks:wrongLinks.map(a=>a.hash),
      privateNotes:notes.some(n=>document.querySelector('#print').textContent.includes(n.text)),
      readerHidden:getComputedStyle(document.querySelector('#layout')).display==='none'
    };
  });
  assert.deepEqual(print,{count:1+atlas.pages.filter(p=>p.scene).length,overflows:[],wrongLinks:[],privateNotes:false,readerHidden:true});
  assert.deepEqual(errors,[]);
  if(process.argv[3]){
    const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true,tagged:true});
    writeFileSync(resolve(process.argv[3]),pdf,{flag:'wx'});
    console.log('Раскадровка',print.count,'стр.',pdf.length,'байт');
  }
  console.log('Поиск, фильтрация, цитаты, точки, редактирование, черновик, перезапуск, импорт, экспорт и удаление проверены.');
}finally{
  await ctx?.close();
  rmSync(dir,{recursive:true,force:true});
}
