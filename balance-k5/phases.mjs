// node phases.mjs <dir>: цена и польза стойки по фазам, до финала
import fs from 'node:fs';
const d = process.argv[2], J = fs.readdirSync(d).filter(f => /^\d+\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(d + '/' + f)).completion[0]);
const B = J.map(c => c.stance.find(x => x.pid === 1)).filter(Boolean), M = J.map(c => c.moves[0].stats), n = J.length, S = (k, p) => B.reduce((s, b) => s + (b[k]?.[p] ?? 0), 0), T = p => S('time', p) / 60, all = ['hold', 'after', 'rest'].reduce((s, p) => s + T(p), 0);
console.log(`${d}: забегов ${n}, стоек за забег ${(B.reduce((s, b) => s + b.holds, 0) / n).toFixed(0)}, забегов с приёмом ${M.filter(x => x.stormcallerHold).length}`);
console.log('фаза | доля времени | попаданий/мин | падений на 100 мин | получено/мин | нанесено/с | из них молния и обрыв | убийств/мин');
for (const p of ['hold', 'after', 'rest']) if (T(p)) console.log([p, (T(p) / all * 100).toFixed(0) + '%', (S('hits', p) / T(p)).toFixed(2), (S('downs', p) / T(p) * 100).toFixed(1), (S('lost', p) / T(p)).toFixed(1), (S('dealt', p) / T(p) / 60).toFixed(0), (S('move', p) / Math.max(1, S('dealt', p)) * 100).toFixed(0) + '%', (S('kills', p) / T(p)).toFixed(0)].join(' | '));
console.log('падений до финала:', ['hold', 'after', 'rest'].map(p => p + ' ' + S('downs', p)).join(', '), '| срабатываний за забег:', ['Hold', 'Snap', 'Pet', 'Farewell', 'Arrow', 'Third'].map(k => k + ' ' + (M.reduce((s, x) => s + (x['stormcaller' + k] ?? 0), 0) / n).toFixed(0)).join(', '));
