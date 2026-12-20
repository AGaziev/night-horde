import { ROUTES, ROUTE_RADIUS } from '/shared/living-routes.js';

const TAU=Math.PI*2;
function polygon(ctx,c,points) {
	ctx.fillStyle=c;
	ctx.beginPath();
	for(const [x,y] of points) ctx.lineTo(x,y);
	ctx.closePath();
	ctx.fill();
}

function beacon(ctx,color,now) {
	// Stepped brass plinth, split stone pillar, crystal flame.
	ctx.fillStyle='#192632';
	ctx.fillRect(-18,-5,36,13);
	ctx.fillRect(-10,-34,20,30);
	ctx.fillStyle='#746044';
	ctx.fillRect(-15,-3,30,7);
	ctx.fillStyle='#d5b470';
	ctx.fillRect(-15,-3,30,2);
	ctx.fillRect(-8,-32,4,27);
	ctx.fillRect(4,-32,4,27);
	ctx.fillStyle=color;
	ctx.fillRect(-1,-30,2,20);
	polygon(ctx,'#825934',[[-18,-38],[18,-38],[10,-28],[-10,-28]]);
	ctx.fillStyle='#ffdc96';
	ctx.fillRect(-18,-38,36,3);
	const flame=Math.sin(6*now)*4;
	polygon(ctx,color,[[-10,-45],[-8,-59],[-4,-52],[flame,-70],[8,-54],[11,-47],[5,-38],[-6,-38]]);
	polygon(ctx,'#f2fffc',[[-5,-45],[2,-56],[6,-46],[2,-39],[-2,-39]]);
}
function seal(ctx,color,now) {
	ctx.rotate(now*.55);
	for(let i=0;i<8;i++) {
		ctx.rotate(TAU/8);
		polygon(ctx,'#40274e',[[-11,-26],[0,-40],[11,-26],[0,-12]]);
		polygon(ctx,color,[[-7,-26],[0,-37],[7,-26],[0,-18]]);
		polygon(ctx,'#481c66',[[-4,-26],[0,-32],[4,-26],[0,-21]]);
	}
	polygon(ctx,'#fff4ff',[[-10,0],[0,-14],[10,0],[0,14]]);
	polygon(ctx,'#a24ddf',[[-5,0],[0,-9],[5,0],[0,9]]);
}
function wisp(ctx,color,now) {
	ctx.translate(0,-12+5*Math.sin(now*6));
	for(const sign of [-1,1]) {
		ctx.save();
		ctx.scale(sign,1);
		ctx.rotate(Math.sin(now*12)*.28);
		polygon(ctx,color,[[7,-2],[30,-18],[25,-5],[12,3],[21,5],[16,10],[6,7]]);
		ctx.restore();
	}
	polygon(ctx,'#eb792c',[[-13,0],[-10,-12],[4,-32],[2,-18],[11,-9],[14,2],[5,14],[-7,12]]);
	polygon(ctx,'#ffec99',[[-10,2],[-1,-13],[9,-1],[7,10],[-5,11]]);
	ctx.fillStyle='#5e382c';
	ctx.fillRect(-5,0,3,5);
	ctx.fillRect(3,0,3,5);
}

// The outer ring shows the actual contact distance. Paint below warnings.
export function drawRoute(ctx,route,now) {
	const {color}=ROUTES[route.id];
	for(const p of route.points) {
		ctx.save();
		ctx.translate(p.x,p.y);
		const glow=ctx.createRadialGradient(0,-10,5,0,-10,68);
		glow.addColorStop(0,color+'66');
		glow.addColorStop(1,color+'00');
		ctx.fillStyle=glow;
		ctx.fillRect(-68,-78,136,136);
		ctx.strokeStyle=color;
		ctx.lineWidth=2;
		ctx.setLineDash([12,6]);
		ctx.lineDashOffset=-now*20;
		ctx.beginPath();
		ctx.arc(0,0,ROUTE_RADIUS,0,TAU);
		ctx.stroke();
		for(let i=0;i<6;i++) {
			const phase=(now*.72+i/6)%1;
			ctx.globalAlpha=Math.sin(phase*Math.PI);
			ctx.fillStyle=color;
			ctx.fillRect(32*Math.sin(i*15+phase),20-76*phase,3,3);
		}
		ctx.globalAlpha=1;
		if(route.id==='beacons') beacon(ctx,color,now);
		else if(route.id==='seals') seal(ctx,color,now);
		else wisp(ctx,color,now);
		ctx.restore();
	}
}
