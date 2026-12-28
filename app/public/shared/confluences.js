// Each duo runs only this signature; consumed weapons supply lineage levels.
const levels = (first, second, third) => [first, { ...first, ...second }, { ...first, ...third }];
const duo = (name, icon, parts, tags, effect, desc, stats) => ({ name, icon, parts, tags, effect, desc, levels: stats });
export const CONFLUENCES = {
  spectral: duo('Спектральный резонатор', '♬', ['prism','tuning'], ['proj','phys'], 'resonanceBeam',
    'Расходящиеся лучи оставляют резонанс, следующее попадание взрывает метку; главную цель луч бьёт в 2,5 раза сильнее',
    levels({dmg:52,focusMul:2.5,castCd:2.1,range:320,radius:90,width:24,dur:3}, {dmg:70,range:360,width:28}, {dmg:94,castCd:1.7,range:410,width:34})),
  singularity: duo('Сингулярная линза', '◈', ['prism','anchor'], ['proj','aoe'], 'lensWell',
    'Стягивает группу в фокус и прошивает её лучами из центра',
    levels({dmg:60,castCd:3.8,range:320,radius:120,width:24,count:3}, {dmg:82,radius:145,count:4}, {dmg:110,castCd:3,range:380,radius:170,count:5})),
  gravitybell: duo('Гравитационный звон', '◉', ['tuning','anchor'], ['phys','aoe'], 'resonanceWell',
    'Воронка собирает врагов; пульсирующий резонанс бьёт внутри и готовит цепь физических ударов',
    levels({dmg:64,castCd:3.8,range:300,radius:120,dur:3,tick:0.6}, {dmg:82,radius:140}, {dmg:88,castCd:3,range:360,radius:150,dur:3.5})),
  sunprism: duo('Солнечная призма', '☀', ['prism','lantern'], ['proj','aoe'], 'markBeam',
    'Веер лучей прожигает строй и оставляет долгую усиленную метку; главную цель бьёт сильнее',
    levels({dmg:54,focusMul:1.4,castCd:2.2,range:340,radius:90,width:24,mark:0.42,dur:4}, {dmg:72,range:390,mark:0.47}, {dmg:96,castCd:1.7,range:450,width:34,mark:0.52})),
  arclaser: duo('Дуговой лазер', 'ϟ', ['prism','lightning'], ['proj','shock'], 'shockBeam',
    'Разветвлённый лазер прожигает центральную цель и пересылает молнии из поражённых целей',
    levels({dmg:52,focusMul:4,castCd:2.2,range:330,radius:90,width:24,chain:1}, {dmg:72,range:370,chain:2}, {dmg:96,castCd:1.7,range:420,width:34,chain:3})),
  resonantshield: duo('Звонкий бастион', '⛉', ['tuning','ward'], ['phys','aoe'], 'sonicShield',
    'Резонансная волна сильнее бьёт одного босса в кольце, а без босса — ближайшую цель. Каждый блок щита выпускает усиленную волну.',
    levels({dmg:30,focusMul:2.8,castCd:2.6,radius:135,dur:3,charges:2,cd:10,burstDmg:25,burstR:130,kb:65}, {dmg:42,focusMul:2.5,radius:155,cd:8}, {dmg:58,focusMul:2.2,castCd:2,radius:180,charges:3,cd:7,burstDmg:40})),
  crystalchoir: duo('Хрустальный хор', '❄', ['tuning','frost'], ['cold','phys','aoe'], 'choirWave',
    'Широкая ледяная волна замораживает и оставляет резонанс; главную цель бьёт сильнее',
    levels({dmg:36,focusMul:1.5,castCd:2.5,range:330,radius:80,dur:3,freeze:0.5}, {dmg:48,focusMul:1.75,range:370,radius:95,freeze:0.65}, {dmg:66,focusMul:1.5,castCd:1.9,range:420,radius:110,freeze:0.8})),
  blacksnare: duo('Чёрная западня', '⊓', ['anchor','traps'], ['phys','trap','aoe'], 'trapWell',
    'Стягивает врагов в многоразовую западню, которая удерживает и режет всю группу',
    levels({dmg:60,castCd:4,range:300,radius:120,dur:3,root:1.2}, {dmg:82,radius:145,root:1.4}, {dmg:112,castCd:3.2,range:370,radius:170,root:1.6})),
  inferno: duo('Пекло', '🔥', ['anchor','trail'], ['fire','aoe'], 'fireWell',
    'Собирает врагов в огненную воронку; жжёт даже на месте и оставляет долгий поджог',
    levels({dmg:18,castCd:3.8,range:310,radius:115,dur:3,tick:0.35,burn:10}, {dmg:26,radius:140,burn:15}, {dmg:38,castCd:3,range:370,radius:165,dur:3.6,burn:22})),
};


// Crowd signatures spend part of their power budget on control/resonance/marking.
CONFLUENCES.spectral.signaturePower = 0.5;
CONFLUENCES.gravitybell.signaturePower = 0.35;
CONFLUENCES.arclaser.signaturePower = 0.45;
CONFLUENCES.resonantshield.signaturePower = 0.35;
CONFLUENCES.crystalchoir.signaturePower = 0.5;
CONFLUENCES.inferno.signaturePower = 0.6;
CONFLUENCES.blacksnare.signaturePower = 0.8;
