// Relative circle sweep: two moving circles are one segment against the origin.
// Returns first strict impact fraction [0,1), or null. Tangent contact follows the existing strict boundary.
export function movingCircleImpact(ax, ay, bx, by, cx, cy, dx, dy, radius) {
 const x=ax-cx,y=ay-cy,vx=(bx-ax)-(dx-cx),vy=(by-ay)-(dy-cy);
 const c=x*x+y*y-radius*radius;
 if(c<0)return 0;
 const a=vx*vx+vy*vy;if(a===0)return null;
 const b=2*(x*vx+y*vy),disc=b*b-4*a*c;
 if(disc<=0)return null;
 const t=(-b-Math.sqrt(disc))/(2*a);
 return t>=0&&t<1?t:null;
}
export const slashBounds=(x,y,dir,range,width)=>({ x:dir>0?x:x-range,y:y-width/2,width:range,height:width });

// Circle against the visible rectangle: the Minkowski corners are rounded.
export function circleOverlapsRect(x, y, radius, rect) {
 const dx=Math.max(rect.x-x,0,x-(rect.x+rect.width));
 const dy=Math.max(rect.y-y,0,y-(rect.y+rect.height));
 return dx*dx+dy*dy<=radius*radius;
}

// Circle against the blade arc (#149): a sector of radius `range` from (ox, oy) toward `ang`, `half` to each side.
// Exactly what the client draws: inside the angle and the radius, or touching one of the two straight edges.
export function circleOverlapsArc(x, y, radius, ox, oy, ang, half, range) {
 const dx=x-ox,dy=y-oy,d=Math.hypot(dx,dy);
 if(d-radius>range)return false;
 if(d<=radius||half>=Math.PI)return true;
 let da=Math.abs(Math.atan2(dy,dx)-ang)%(Math.PI*2);
 if(da>Math.PI)da=Math.PI*2-da;
 if(da<=half)return true;
 for(const s of [-1,1]){
  const bx=Math.cos(ang+s*half),by=Math.sin(ang+s*half);
  const t=Math.max(0,Math.min(range,dx*bx+dy*by));
  if((dx-bx*t)**2+(dy-by*t)**2<=radius*radius)return true;
 }
 return false;
}
