// node arms.mjs <a> <b> ... : сводка веток по папкам; парные разницы с первой
import fs from 'node:fs';
const load = d => new Map(fs.readdirSync(d).filter(f => /^\d+\.json$/.test(f)).map(f => [+f.split('.')[0], JSON.parse(fs.readFileSync(d + '/' + f))]));
const pid = 1, sum = (o, ks) => ks.reduce((s, k) => s + (o?.[k] ?? 0), 0), PH = ['hold', 'after', 'rest'];
const metr = j => { const l = j.logs[0], c = j.completion[0], b = (c.stance ?? []).find(x => x.pid === pid) ?? { time: {}, hits: {}, lost: {}, holds: 0 };
  const p = l.players?.[pid - 1] ?? l.team?.[pid - 1] ?? {};
  return { win: +l.win, time: l.time, kills: l.kills, holds: b.holds, b, lost: sum(b.lost, PH), min: sum(b.time, PH) / 60, hits: sum(b.hits, PH), downs: l.minutes.reduce((s, q) => s + q.downs, 0), early: +(!l.win && !(b.time.fin > 0)), dps: l.minutes.slice(4, 14).reduce((s, q) => s + q.dps, 0) / Math.min(10, Math.max(1, l.minutes.length - 4)) }; };
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const ci = (f, n, B = 2000) => { let s = 12345; const rnd = () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296), r = []; for (let i = 0; i < B; i++) r.push(f(Array.from({ length: n }, () => Math.floor(rnd() * n)))); r.sort((a, b) => a - b); return [r[B * .025 | 0], r[B * .975 | 0]]; };
const dirs = process.argv.slice(2), all = dirs.map(d => new Map([...load(d)].map(([k, j]) => [k, metr(j)])));
const f2 = x => x.toFixed(2);
dirs.forEach((d, i) => { const a = [...all[i].values()], T = Object.fromEntries(PH.map(p => [p, a.reduce((s, x) => s + (x.b.time[p] ?? 0), 0)])), L = Object.fromEntries(PH.map(p => [p, a.reduce((s, x) => s + (x.b.lost[p] ?? 0), 0)])), H = Object.fromEntries(PH.map(p => [p, a.reduce((s, x) => s + (x.b.hits[p] ?? 0), 0)]));
  console.log(`${d}: n ${a.length} побед ${(mean(a.map(x => x.win)) * 100).toFixed(1)}% до Владыки пало ${(mean(a.map(x => x.early)) * 100).toFixed(1)}% падений ${f2(mean(a.map(x => x.downs)))} стоек ${mean(a.map(x => x.holds)).toFixed(0)} урон получен/мин до финала ${f2(a.reduce((s, x) => s + x.lost, 0) / a.reduce((s, x) => s + x.min, 0))} убийств ${mean(a.map(x => x.kills)).toFixed(0)} урон/с 5–14 мин ${mean(a.map(x => x.dps)).toFixed(0)}`);
  console.log('   по фазам, доля времени | попаданий/мин | урон/мин: ' + PH.map(p => T[p] ? `${p} ${(T[p] / (T.hold + T.after + T.rest) * 100).toFixed(0)}% | ${f2(H[p] / T[p] * 60)} | ${f2(L[p] / T[p] * 60)}` : p + ' —').join('  ·  ')); });
for (let i = 1; i < dirs.length; i++) { const ks = [...all[0].keys()].filter(k => all[i].has(k)), A = ks.map(k => all[0].get(k)), B = ks.map(k => all[i].get(k)), n = ks.length;
  const diff = (fn, m = 1) => { const g = ix => mean(ix.map(q => fn(B[q]) - fn(A[q]))) * m, id = [...ks.keys()], [l, h] = ci(g, n); return `${f2(g(id))} [${f2(l)}; ${f2(h)}]`; };
  const ratio = (u, v) => { const g = ix => (ix.reduce((s, q) => s + u(B[q]), 0) / ix.reduce((s, q) => s + v(B[q]), 0)) / (ix.reduce((s, q) => s + u(A[q]), 0) / ix.reduce((s, q) => s + v(A[q]), 0)), id = [...ks.keys()], [l, h] = ci(g, n); return `×${f2(g(id))} [${f2(l)}; ${f2(h)}]`; };
  console.log(`${dirs[i]} против ${dirs[0]}, пар ${n}: победы п.п. ${diff(x => x.win, 100)} | пало до Владыки п.п. ${diff(x => x.early, 100)} | падений ${diff(x => x.downs)} | урон получен/мин ${ratio(x => x.lost, x => x.min)} | наносимый урон ${ratio(x => x.dps, () => 1)}`); }
