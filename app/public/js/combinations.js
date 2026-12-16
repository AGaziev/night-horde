import { WEAPONS, ITEM_ATTACKS, partDef, DUOS, DUO_BY_PAIR, duoKey, forgeRecipe, AFFINITY, affinityOf, DUO_MIN_LEVEL, FORGE_MIN_LEVEL } from '/shared/content.js';
import { CONFLUENCES } from '/shared/confluences.js';

import { atlasIcon } from './ui.js';

function resultLine(kind, id, def, suffix = '') {
  const line=node('p');
  line.append(atlasIcon(node('span',def.icon,'px-inline'),kind,id),' '+def.name+suffix);
  return line;
}

const codes = {vise:'Т',crossfire:'П',soak:'ПР',recoil:'О',drag:'В',aim:'Н'};
// #151: Камертон and Теневой якорь are items now; they stay in the matrix as duo catalysts.
const nameOf = (id) => partDef(id).name + (WEAPONS[id] ? '' : ' (предмет)');
const node = (tag, text, cls) => {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};

export function setupCombinations() {
  const dialog=document.getElementById('combination-matrix');
  const table=dialog.querySelector('table'), summary=dialog.querySelector('[data-matrix-summary]');
  const rules=dialog.querySelector('[data-matrix-rules]');
  const ids=[...Object.keys(WEAPONS),...Object.keys(ITEM_ATTACKS)], buttons=[];
  let built=false;
  const describe=(a,b) => {
    const id=DUO_BY_PAIR[duoKey(a,b)], duo=DUOS[id], affinity=AFFINITY[affinityOf(a,b)], forge=forgeRecipe(a,b);
    summary.textContent=`${nameOf(a)} + ${nameOf(b)}`;
    rules.replaceChildren();
    if(duo){
      rules.append(resultLine('duo',id,duo,CONFLUENCES[id]?' · новая связка':''),node('p',duo.desc),
        node('p',ITEM_ATTACKS[a]||ITEM_ATTACKS[b]?`Предмет в поясе — катализатор: оружию нужен ${DUO_MIN_LEVEL}-й уровень, предмет остаётся.`:`Оба оружия ${DUO_MIN_LEVEL}-го уровня или выше. Заменяет обе атаки одной особой атакой, которая объединяет их свойства. Освобождает один слот.`,'muted small'));
    } else if(affinity) rules.append(resultLine('affinity',affinityOf(a,b),affinity),node('p',affinity.desc),node('p','Сродство работает сразу, оружия остаются раздельными.','muted small'));
    if(forge) rules.append(node('p',`⚒ ${forge.name}: ${forge.desc}`),node('p',`Кузня: оба оружия ${FORGE_MIN_LEVEL}-го уровня или выше. ${nameOf(a)} сохраняется, ${nameOf(b)} поглощается. Один раз за забег на игрока.`,'muted small'));
    for(const entry of buttons)entry.button.setAttribute('aria-pressed',String(entry.a===a&&entry.b===b));
  };
  const build=()=>{
    if(built)return;built=true;
    const head=document.createElement('thead'), tr=node('tr');tr.append(node('th','Оружие ↓ / →'));
    for(const id of ids){const th=node('th');th.scope='col';th.append(node('span',nameOf(id),'matrix-column'));tr.append(th);}
    head.append(tr);const body=node('tbody');
    for(const a of ids){
      const row=node('tr'), label=node('th',nameOf(a));label.scope='row';row.append(label);
      for(const b of ids){
        const cell=node('td');
        if(a===b){cell.textContent='×';row.append(cell);continue;}
        const id=DUO_BY_PAIR[duoKey(a,b)], affinity=affinityOf(a,b), forge=forgeRecipe(a,b);
        const symbol=(id?(CONFLUENCES[id]?'★':'●'):codes[affinity]??'—')+(forge?'⚒':'');
        const button=node('button',symbol);button.type='button';button.className='matrix-cell';
        button.classList.toggle('matrix-duo',Boolean(id));button.classList.toggle('matrix-new',Boolean(CONFLUENCES[id]));
        const text=`${nameOf(a)} + ${nameOf(b)}: ${DUOS[id]?.name??AFFINITY[affinity]?.name??'нет рецепта'}${forge?'; кузня '+forge.name:''}`;
        button.setAttribute('aria-label',text);button.title=text;button.setAttribute('aria-pressed','false');
        button.addEventListener('click',()=>describe(a,b));buttons.push({button,a,b});cell.append(button);row.append(cell);
      }
      body.append(row);
    }
    table.append(head,body);describe('prism','tuning');
    dialog.querySelector('[data-matrix-count]').textContent=`${Object.keys(WEAPONS).length} оружий · ${Object.keys(ITEM_ATTACKS).length} предмета-катализатора · ${Object.keys(DUOS).length} связок · ${Object.keys(CONFLUENCES).length} новых`;
  };
  for(const button of document.querySelectorAll('[data-open-combinations]'))button.addEventListener('click',()=>{build();dialog.showModal();});
}
