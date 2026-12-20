import { collapseLife } from './living-visuals.js';
import { castArt, paintFlags, SECOND_SPARK } from '../shared/living-enchants.js';
import { patterns, FIXED_ORIGIN } from '../shared/living-patterns.js';
import { geometry, fanAngle, bounce } from '../shared/living-geometry.js';

// Project one attack onto three training targets. Keep the combat clock for echoes,
// orbits and holds, separating successive contacts so the path reads at 158×41.
export function previewAttack(hero, build) {
	const g = geometry(hero, build);
	const origin = {x:build.rear || build.windmill || build.wings || build.orbit || (hero==='smith' && build.back) ? 72 : 26,y:27};
	const targets = [{x:111,y:27}, {x:146,y:16}, {x:178,y:34}];
	const events = [];
	const style = castArt(build);
	let motif = '', second = false;
	const radius = Math.min(15, 5 * g.width / g.baseWidth);
	const bundled = build.vise ? g.count : 1;
	const reach = Math.min(200-origin.x, 151 * g.range / geometry(hero).range);
	const stop = hero === 'ranger' || hero === 'witch';
	const anchor = origin;
	let duration = 1.05, mirrored = false, glass = false;
	function add(kind, a, b, at, life, r = radius, copies = 1, flags = 0, stroke = '') {
		const art=paintFlags(style,kind,stroke || (kind===g.kind || kind==='thrust' ? motif : ''));
		if(kind==='spark' && second) flags |= SECOND_SPARK;
		events.push({ev:['living',0,kind,a.x,a.y,b.x,b.y,r,life*1000,copies,0,flags | art],at,life,copies});
		duration = Math.max(duration, at + life + .18);
	}
	const along = (a, angle, d) => ({x:a.x + d*Math.cos(angle), y:a.y + d*Math.sin(angle)});
	const clampY = y => Math.max(6,Math.min(48,y));
	const trail = (build.trail || 0) + (build.rift || 0);
	function leg(kind, a, b, at, life, copies = 1, flags = 0, stroke = '') {
		add(kind,a,b,at,life,radius,copies,flags,stroke);
		if (trail) add('trail',a,b,at + life,.48 + .3*trail);
		return at + life;
	}
	function finish(points, group, at, counter = false, copies = bundled) {
		const end = points.at(-1), start = points[0];
		if (hero === 'alchemist' || build.rain) {
			add('pool',end,end,at,(hero === 'alchemist' ? 2.4 : 1.5) + .5*(build.rain || 0),radius*2.5);
		}
		if (build.thread) {
			const prev = group.previous;
			const from = prev && Math.hypot(prev.x-end.x,prev.y-end.y)>1 ? prev : start;
			add('thread',from,end,at,Math.max(g.hold,.55 + .4*build.thread));
			group.previous = end;
		}
		if (g.hold) add('barb',end,end,at,g.hold);
		for (let i=0;i<Math.min(build.back || 0,4);i++) {
			let t = at + g.hold + i*.1;
			for (let j=points.length-1;j>0;j--) {
				const to = j===1 && !counter ? anchor : points[j-1];
				const mult=copies*(1+(build.fork || 0));
				if(j===1 && hero==='smith') {
					add('collapse',points[j],to,t,collapseLife,16,mult);
				} else t = leg('return',points[j],to,t,.22,mult);
			}
		}
		if (build.counter && !counter && !group.pattern) {
			for (let i=1;i<=Math.min(build.counter+(build.echo||0),4);i++) {
				const t = leg('return',end,anchor,at+i*g.delay,.26,1,0,i<=build.counter?'rear':'echo');
				finish([end,anchor],{},t,true);
			}
		}
	}
	function cast(source, delay, attack=g.kind, echo=false) {
		motif=echo?'echo':'';
		second=hero==='witch' && source.y>origin.y;
		const group = {};
		// At miniature size merge dense fans into representative paths.
		const parts = build.vise ? 1 : Math.min(g.count,9);
		for (let i=0;i<parts;i++) for (let k=0;k<Math.min(build.crescent || 1,3);k++) {
			const points = [source];
			const angle = build.vise ? 0 : fanAngle(i,parts);
			let a = source, at = delay;
			for (let j=0;j<Math.min(build.orbit || 0,4);j++) {
				const exit = along(origin,angle,g.kind==='hammer'?22:17);
				add('orbit',origin,exit,at,.68/g.clock);
				at += .68/g.clock;
				a = exit;
			}
			if (a !== source) points.push(a);
			const guided = build.homing || build.vise || g.kind === 'spark';
			const target = targets[Math.min(build.pierce || 0,2)];
			const aimed = build.vise || ['thunder','storm','flask','hammer','arc'].includes(attack);
			const direct = stop && (guided || !angle) && !(build.pierce >= targets.length);
			const x = attack==='arc' ? origin.x+40 : aimed ? targets[0].x : direct ? target.x : origin.x + reach;
			const y = direct && !aimed ? target.y : 27+Math.sin(angle)*70;
			let end = {x,y:clampY(y)};
			const kind = attack==='storm'?'thunder':attack;
			const point = ['flask','thunder','hammer'].includes(kind);
			if (point && build.homing && !build.vise) end.y = 39;
			if (!point && (build.crescent || (build.homing && !build.vise))) {
				// For guidance the first dummy changes lanes during flight.
				const curve = build.crescent ? (k%2?-1:1)*(1+.1*k) : -1;
				if (build.homing && !build.vise) end.y = 39;
				const bend = {x:(a.x+x)/2, y:clampY((a.y+y)/2+curve*19)};
				at = leg(kind,a,bend,at,.18);
				points.push(bend);
				a = bend;
			}
			impact(kind, points, group, end, at, direct, point && build.crescent ? (k%2?-1:1) : 0);
		}
	}
	function impact(kind, points, group, end, at, direct = false, flank = 0) {
		const a = points.at(-1), copies = group.pattern ? 1 : bundled;
		const flags = group.pattern ? FIXED_ORIGIN : 0;
		if (flank) {
			const r=kind==='hammer'?16:kind==='flask'?14:radius;
			const side={x:end.x,y:clampY(end.y+flank*.8*r)};
			add('flank',end,side,at+(kind==='flask'?.33/g.clock:0),.18,r);
		}
		if(kind==='flask') {
			at=leg(kind,a,end,at,.33/g.clock,copies,flags);
			add('impact',end,end,at,.22,14);
		} else if(kind==='hammer') {
			add('hammer',a,end,at,.26,16,copies,flags);
			if(trail) add('trail',a,end,at,.48 + .3*trail,5);
			add('aftershock',end,end,at+.23/g.clock,.18,16);
		} else at = leg(kind,a,end,at,.26,copies,flags);
		points.push(end);
		if (build.shards || (build.glass && !glass)) {
			const hit=group.pattern ? end : targets[0], pieces=(build.shards ? build.shards+1 : 0)+(glass?0:build.glass||0);
			glass=true;
			const n=Math.min(7,pieces);
			for (let j=0;j<n;j++) {
				const angle=(j-(n-1)/2)*Math.min(.54,1.8/n);
				const tip=along(hit,angle+Math.atan2(end.y-a.y,end.x-a.x),42);
				add('shard',hit,{x:Math.min(197,Math.max(10,tip.x)),y:clampY(tip.y)},at,.19,4);
			}
		}
		if (build.mirror && !mirrored) {
			// The dummies do not fire, so show the opposing strike on first contact.
			mirrored = true;
			const hit = targets[0];
			add('return',{x:hit.x+44,y:hit.y},hit,at,.18,radius,1,0,'mirror');
		}
		for (let j=0;j<Math.min(build.ricochet || 0,4);j++) {
			const prev = points.at(-2);
			const dx = end.x-prev.x, dy = end.y-prev.y;
			const normal = direct && !j ? {x:-1,y:.09} : {x:dx,y:dy};
			const reflected = bounce(dx,dy,normal.x,normal.y);
			end = {x:Math.min(197,Math.max(10,end.x + reflected.x)), y:clampY(end.y+reflected.y)};
			at = leg('line',points.at(-1),end,at,.21,1,0,'ricochet');
			points.push(end);
		}
		const visited = new Set(targets.filter(p => Math.hypot(end.x-p.x,end.y-p.y)<9));
		for (let j=0;j<Math.min(build.jump || 0,5);j++) {
			const dist = p => Math.hypot(end.x-p.x,end.y-p.y);
			const next = targets.filter(p=>!visited.has(p)).sort((a,b)=>dist(a)-dist(b))[0] || points.at(-2);
			visited.add(next);
			at = leg('line',end,next,at,.2,1,0,'jump');
			end = next;
			points.push(next);
		}
		finish(points,group,at,false,copies);
	}
	for (const source of hero==='witch' ? [{x:origin.x,y:origin.y-5},{x:origin.x,y:origin.y+5}] : [origin]) {
		for(let shot=0;shot<g.burst;shot++) cast(source,shot*.1/g.clock);
		if(hero==='knight') cast(source,1/g.rate,'thrust');
		if (build.vise && g.count===1) for(let j=0;j<g.burst;j++) cast(source,.08+j*.1/g.clock);
		if (!build.counter) for(let i=1;i<=Math.min(build.echo || 0,4);i++)
			for(let j=0;j<g.burst;j++) cast(source,i*g.delay+j*.1/g.clock,g.kind,true);
	}
	// Use an oblique projection for the transverse wings to keep them
	// clear of the hero. Keep a margin for the head of each weapon.
	const project = (x,y) => ({
		x: origin.x + (motif==='wings' && y ? -43 : x * (x < 0 ? 59 : reach / (build.cascade ? 1.2 : 1))),
		y: clampY(origin.y + y * (motif==='wings' ? 14 : hero==='knight' ? 23 : 38)),
	});
	second=false;
	for (const id in patterns) {
		if (!build[id]) continue;
		motif=id;
		for (const kind of hero === 'knight' ? ['arc','thrust'] : [g.kind]) {
			const group = {pattern:true};
			for (const {x,y,fromX,fromY,delay} of patterns[id].strokes) {
				const a = project(fromX,fromY), end = project(x,y);
				impact(kind,[a],group,end,delay/g.clock + (kind==='thrust'?1/g.rate:0));
			}
		}
	}
	return {origin, targets, events, duration};
}
