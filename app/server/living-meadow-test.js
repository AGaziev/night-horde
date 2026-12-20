import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { BREAK_TILE, breakableAt } from '../public/shared/content.js';
import { mapSpeedAt } from '../public/shared/maps.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();
const renderer = Object.create(Renderer.prototype);
renderer.sprites = {get: () => null};
const game = renderer.game = {running: true, ruleset: 'classic', map: 'field'};
const frames = [];
let loads = 0;
globalThis.Image = class {
	set src(path) {
		assert.equal(path, '/sprites/living-meadow.png');
		this.naturalWidth=1024;
		this.naturalHeight=64;
		loads++;
	}
};
function draw(offset=0) {
	const calls=[];
	const ctx={save(){}, restore(){}, globalAlpha:1, drawImage(img,sx,sy,w,h,x,y,d){
		calls.push([sx/64,x+d/2,y+d/2]);
	}};
	renderer.drawDecor(ctx,-640+offset,-360,640+offset,360);
	return calls.filter(([,x,y])=>Math.abs(x)<600 && Math.abs(y)<340);
}
assert.equal(draw().length,0);
assert.equal(loads,0);
game.ruleset='living';
const field=draw();
assert(field.length>25 && field.length<100);
assert.deepEqual(draw(35),field);
assert.equal(loads,1);
for (let offset=-3000;offset<=3000;offset+=450) {
	const ctx={save(){},restore(){},globalAlpha:1,drawImage(img,sx,sy,w,h,x,y,d){
		x+=d/2; y+=d/2;
		frames.push(sx/64);
		const prop=breakableAt(Math.floor(x/BREAK_TILE),Math.floor(y/BREAK_TILE));
		assert(!prop || Math.hypot(prop.x-x,prop.y-y)>=50);
		assert.equal(mapSpeedAt('mire',x,y),1);
	}};
	game.map='mire';
	renderer.drawDecor(ctx,offset,-360,offset+1280,360);
}
assert.equal(new Set(frames).size,16);
game.running=false;
assert.deepEqual(draw(),[]);
console.log('PASS stable scenery, prop clearance, mire and classic isolation');
