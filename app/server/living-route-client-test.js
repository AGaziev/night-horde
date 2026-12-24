import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { SnapshotEncoder } from './snapshot-codec.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { ROUTES } from '../public/shared/living-routes.js';
const hooks=registerHooks({
	resolve(id,context,next) {
		return next(id.startsWith('/shared/')?new URL('../public'+id,import.meta.url).href:id,context);
	}
});
const { Game }=await import('../public/js/game.js');
hooks.deregister();
const r=new Room('VIEW',()=>{});
r.setRuleset('living');
r.addPlayer(1,'Hero','ranger');
r.start();
r.time=29.99;
r.routes.bag=['seals'];
r.tick(1/30);
const msg=r.snapshot();
const enc=new SnapshotEncoder({});
const dec=new SnapshotDecoder();
const events=[];
function read(ruleset,snap) {
	const g=new Game({send(){}});
	g.begin({...r.startMsg(),ruleset});
	g.onEvent=(key,def)=>{if(key.startsWith('route')) events.push([key,def.name]);};
	g.onSnapshot(snap);
	g.view.tm=snap.tm;
	g.applyEffects();
	return g;
}
const key=dec.decode(enc.encode(msg).key());
assert(!read('pve',key).latest().route);
const g=read('living',key);
assert.equal(g.latest().route.points.length,2);
assert.deepEqual(events,[['routeStart',ROUTES.seals.name]]);
const h=r.heroes.get(1);
for(const [i,p] of msg.route.points.entries()) {
	Object.assign(h,p);
	// Capture the snapshot once, including effects on the regular broadcast tick.
	let captured;
	const snapshot=r.snapshot.bind(r);
	r.snapshot=()=>captured=snapshot();
	r.tick(1/30);
	const wire=enc.encode(captured ?? r.snapshot());
	r.snapshot=snapshot;
	const next=dec.decode(wire.delta);
	g.onSnapshot(next);
	g.view.tm=next.tm;
	g.applyEffects();
	if(!i) {
		const late=read('living',new SnapshotDecoder().decode(wire.key()));
		assert.deepEqual(late.latest().route.points,[msg.route.points[1]]);
		assert.equal(late.latest().route.done,1);
	} else assert(!g.latest().route);
}
assert.deepEqual(events.at(-1),['routeEnd',ROUTES.seals.name]);
console.log('PASS client keys, deltas, rejoin, completion and classic isolation');
