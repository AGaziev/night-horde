// Fixed simulation steps with a bounded catch-up. Game time (snapshot tm) keeps pace with the wall clock after short
// event-loop stalls; whatever is late by more than `maxCatchUp` seconds is dropped, so a long stall never turns into
// a burst of ticks. A dropped stall does not lengthen the run's game time; it only delays the end in wall time.
export const MAX_CATCH_UP = 0.25;

export function createFixedStep({ hz, maxCatchUp = MAX_CATCH_UP, start }) {
	const dt = 1 / hz;
	let last = start, acc = 0, dropped = 0;
	return {
		dt,
		// Seconds of wall time that were never simulated (the part of a stall beyond maxCatchUp).
		get dropped() { return dropped; },
		// Feeds the wall clock (ms) and returns how many fixed steps are due now.
		advance(now) {
			const due = acc + Math.max(0, (now - last) / 1000);
			last = now;
			acc = Math.min(maxCatchUp, due);
			dropped += due - acc;
			let steps = 0;
			while (acc >= dt) { acc -= dt; steps++; }
			return steps;
		},
		reset() { acc = 0; },
	};
}
