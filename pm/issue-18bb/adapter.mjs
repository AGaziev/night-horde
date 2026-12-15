// Adapt only pm/run-sim.mjs in the child process. Fail if a source anchor drifts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

export const runner = new URL('../run-sim.mjs', import.meta.url);
export function adaptedSource() {
	let source = readFileSync(runner, 'utf8');
	function replace(anchor, replacement) {
		assert.equal(source.split(anchor).length, 2, anchor);
		source = source.replace(anchor, replacement);
	}
	replace('r.start();', 'start(r);');
	replace(`if (TICKS) {
			const t0 = performance.now();
			r.tick(dt);
			if (r.time > SECS * 0.6) TICKS.push(performance.now() - t0);
		} else r.tick(dt);`, 'measuredTick(r, dt, TICKS);');
	replace('drainOffers(r, pending, choose, chooseBan);',
		'drainOffers(r, pending, (h, cards) => target(h, cards, choose), chooseBan); afterChoices(r);');
	replace('logs, completion, tick }', 'logs, completion, tick, trace, resources: process.resourceUsage() }');
	// run-sim already has a local "tick" summary.
	return `import { target } from './issue-18bb/policy.mjs';
import { start, tick as measuredTick, afterChoices, trace } from './issue-18bb/observe.mjs';
` + source;
}

if (process.env.ARM) {
	registerHooks({
		load(url, context, nextLoad) {
			if (url !== runner.href) return nextLoad(url, context);
			return { format: 'module', source: adaptedSource(), shortCircuit: true };
		},
	});
}
