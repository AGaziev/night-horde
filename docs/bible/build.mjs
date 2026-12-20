// Node 24, без пакетов. Снимки, исходники и шрифт упакованы внутрь HTML.
import { readFileSync as read, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { atlas } from './atlas.mjs';

const dir = import.meta.dirname;
const root = resolve(dir,'../..');
const file = path => read(join(dir,path),'utf8');
const uri = (name,mime='image/png')=>'data:'+mime+';base64,'+read(join(dir,name)).toString('base64');
const sprites = '../../app/public/sprites/';
const manifest = JSON.parse(file(sprites+'manifest.json'));
const pages = atlas.pages;
const keys = new Set(pages.map(p=>p.id));
const scenes = pages.filter(p=>p.scene);
assert.equal(keys.size,pages.length,'Неуникальные адреса');
assert.equal(atlas.version,'v91.1','Сверьте статьи и снимки с новой версией');
atlas.sha='4c021bcfd4b58ea6710c82c6e7d8e787f683b385';
const menu = atlas.tabs.flatMap(([,items])=>items);
assert.deepEqual(new Set(menu),new Set(pages.filter(p=>!p.group&&!p.scene).map(p=>p.id)));
for(const p of pages){
  assert.match(p.id,/^[a-zA-Z0-9_-]+$/);
  assert(p.title&&p.lead,p.id);
  for(const k of [...p.refs,...p.back,...(p.next??[]),...(p.group?[p.group]:[])]) assert(keys.has(k),p.id+' → '+k);
  for(const s of p.sources??[]) assert(existsSync(join(root,s)),s);
  for(const s of p.sections??[]) for(const row of s.rows??[]) {
    assert.equal(row.length,s.heads?.length??2,p.id);
    assert(row.every(cell=>cell!=null&&String(cell).trim()),p.id);
  }
  if(p.list) assert(pages.some(x=>x.group===p.id));
}
assert.deepEqual([...new Set(scenes.map(p=>p.act))],atlas.acts);
for(const p of scenes) assert(p.next.length&&p.next.every(k=>scenes.some(x=>x.id===k)),p.id);
const visited = new Set();
function visit(id){
  if(visited.has(id)) return;
  visited.add(id);
  scenes.find(s=>s.id===id).next.forEach(visit);
}
visit(scenes[0].id);
assert.equal(visited.size,scenes.length,'Недоступный кадр');
const assets = new Set(['campfire','ground','icons','knight_sit','witch_sit',...pages.map(p=>p.sprite).filter(Boolean)]);
let css='';
for(const id of assets){
  const frames = manifest[id]?.frames ?? (id.endsWith('_sit')?4:1);
  css+=`.art-${id}{background-image:url(${uri(sprites+id+'.png')});background-size:${frames*100}% 100%}`;
}
for(const alphabet of ['cyrillic','latin']){
  const name='../../app/public/fonts/alegreya-sc-700-'+alphabet+'.woff2';
  css+=`@font-face{font-family:Camp;src:url(${uri(name,'font/woff2')});font-weight:700;unicode-range:${alphabet==='cyrillic'?'U+0400-052F':'U+0000-024F'}}`;
}
for(const f of scenes) css+=`.shot-${f.image}{background-image:url(${uri('frames/'+f.image+'.webp','image/webp')})}`;
const output=resolve(process.argv[2]??join(dir,'index.html'));
const js=['reader.js','notes.js','navigation.js'].map(file).join('\n');
const data=JSON.stringify(atlas).replaceAll('<','\\u003c');
const html=file('template.html')
 .replace('/*STYLES*/',()=>css+file('reader.css'))
 .replace('/*SCRIPT*/',()=>`'use strict';\nconst book=${data};\n${js}`)
 .replace('<!--LICENSE-->',()=> '<!--\n'+file('../../app/public/fonts/OFL.txt')+'\n-->');
assert(!existsSync(output)||read(output,'utf8').startsWith('<!doctype html>\n<!-- Ночная орда · Библия игры -->'),'Выберите новый путь для библии');
writeFileSync(output,html);
console.log(output,Buffer.byteLength(html),'байт',pages.length,'страниц',scenes.length,'кадров');
