import assert from 'node:assert/strict';
import { profile, wilson } from './intervals.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);
const q = Math.exp(-3.841458820694124 / 120);
near(wilson(0, 60)[0], 0);
near(wilson(30, 60)[1], 0.62264975758);
// All ties: shifting mass to the absent extremes costs -2n log(1-|delta|).
const tied = profile([40, 0, 0, 20]);
near(tied[0], q - 1);
near(tied[1], 1 - q);
near(profile([0, 0, 0, 60], 0.75)[0], q - 0.75);
near(profile([0, 60, 0, 0])[1], 1);
// Equal counts on both extremes reduce to the binomial profile.
near(profile([0, 30, 30, 0])[1], Math.sqrt(1 - q ** 2));
near(profile([20, 7, 13, 20])[0], -profile([20, 13, 7, 20])[1]);
console.log('Paired profile and Wilson checks passed');
