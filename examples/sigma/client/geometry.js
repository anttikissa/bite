const point=(x,y,ix=x,iy=y,ox=x,oy=y)=>({x,y,ix,iy,ox,oy});
const k=4*(Math.SQRT2-1)/3;
const waves=21;
const landscape={
  Horizon:[.37,-.28,.47,.53,.09],
  Headland:[.31,.58,.66,-.21,.17],
  Sea:[.34,.49,.56,-.28,.16]
};

export function anchors(l) {
  if(l.points?.length) return l.points.map(p=>({...p}));
  const {w,h,kind}=l;
  if(kind==='line'||kind==='arrow') return [point(0,0),point(w,h)];
  if(kind==='node') {
    const pts=[];
    for(let i=0;i<waves;i++) {
      const t=i/(waves-1),y=h*(.12+t*.86);
      pts.push(point(0,y,0,y,.32*w,h*(.72+t*.36)),point(w,h*(.24+t*.74),.5*w,h*(-.48+t*1.1)));
    }
    return pts;
  }
  if(kind==='pen'&&Object.hasOwn(landscape,l.name)) {
    const [a,b,c,d,e]=landscape[l.name];
    return [point(0,h),point(0,.14*h,0,.14*h,a*w,b*h),point(w,e*h,c*w,d*h),point(w,h)];
  }
  if(kind==='ellipse') {
    const x=w/2,y=h/2;
    return [point(x,0,x-k*x,0,x+k*x,0),point(w,y,w,y-k*y,w,y+k*y),
      point(x,h,x+k*x,h,x-k*x,h),point(0,y,0,y+k*y,0,y-k*y)];
  }
  if(kind==='rectangle'||kind==='frame') {
    const r=Math.min(l.radius,w/2,h/2),d=r*(1-k);
    if(!r) return [point(0,0),point(w,0),point(w,h),point(0,h)];
    return [point(r,0,d,0),point(w-r,0,w-r,0,w-d,0),point(w,r,w,d),point(w,h-r,w,h-r,w,h-d),
      point(w-r,h,w-d,h),point(r,h,r,h,d,h),point(0,h-r,0,h-d),point(0,r,0,r,0,d)];
  }
  if(kind==='polygon'||kind==='star') {
    const n=kind==='star'?10:6;
    const pts=Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n,r=kind==='star'&&i%2?.45:1;
      return {x:r*Math.sin(a),y:-r*Math.cos(a)};
    });
    const right=Math.max(...pts.map(p=>p.x)),bottom=Math.max(...pts.map(p=>p.y));
    return pts.map(p=>point(w*(1+p.x/right)/2,h*(1+p.y)/(1+bottom)));
  }
  return [];
}

export function isStroke(l) {
  return l.closed===false||l.kind==='line'||l.kind==='arrow'||l.kind==='node';
}

function straight(a,b) {
  return a.x===a.ox&&a.y===a.oy&&b.x===b.ix&&b.y===b.iy;
}

function arrow(p,pts,thickness=0) {
  const a=pts.at(-2),b=pts.at(-1),incoming=b.ix!==b.x||b.iy!==b.y;
  const angle=Math.atan2(b.y-(incoming?b.iy:a.oy),b.x-(incoming?b.ix:a.ox));
  const size=Math.min(Math.hypot(b.x-pts[0].x,b.y-pts[0].y),Math.max(10,4*thickness));
  for(const t of [angle-.5,angle+.5]) {
    p.moveTo(b.x,b.y);
    p.lineTo(b.x-size*Math.cos(t),b.y-size*Math.sin(t));
  }
}

export function path(l) {
  const p=new Path2D(),pts=l.points?.length?l.points:anchors(l);
  if(!pts.length) return p;
  const stride=l.kind==='node'?pts.length/waves:pts.length;
  for(let i=0;i<pts.length;i++) {
    const a=pts[i],b=pts[(i+1)%pts.length];
    if(i%stride===0) p.moveTo(a.x,a.y);
    if(isStroke(l)&&(i+1)%stride===0) continue;
    if(straight(a,b)) p.lineTo(b.x,b.y);
    else p.bezierCurveTo(a.ox,a.oy,b.ix,b.iy,b.x,b.y);
  }
  if(!isStroke(l)) p.closePath();
  if(l.kind==='arrow'&&pts.length>=2) arrow(p,pts,l.thickness);
  return p;
}

export function paintShape(c,l) {
  const p=path(l);
  if(!isStroke(l)&&l.fill) {
    c.fillStyle=l.fill;
    c.fill(p);
  }
  if(l.thickness>0||isStroke(l)) {
    c.strokeStyle=l.thickness?l.stroke:l.fill;
    c.lineWidth=l.thickness||(l.kind==='node'?1.6:1);
    c.lineCap=c.lineJoin='round';
    c.stroke(p);
  }
}

function nearest(a,b,x,y) {
  if(straight(a,b)) {
    const dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
    return {t,d:(a.x+t*dx-x)**2+(a.y+t*dy-y)**2};
  }
  function distance(t) {
    const u=1-t;
    const dx=u**3*a.x+3*u*u*t*a.ox+3*u*t*t*b.ix+t**3*b.x-x;
    const dy=u**3*a.y+3*u*u*t*a.oy+3*u*t*t*b.iy+t**3*b.y-y;
    return dx*dx+dy*dy;
  }
  let t=0,d=distance(0);
  for(let i=1;i<=32;i++) {
    const next=distance(i/32);
    if(next<d) {t=i/32;d=next;}
  }
  for(let step=1/64;step>1e-10;step/=2) {
    for(const s of [t-step,t+step]) {
      if(s<0||s>1) continue;
      const next=distance(s);
      if(next<d) {t=s;d=next;}
    }
  }
  return {t,d};
}

function divide(a,b,t) {
  const mix=(x,y)=>x+(y-x)*t;
  if(straight(a,b)) return point(mix(a.x,b.x),mix(a.y,b.y));
  const x=mix(a.ox,b.ix),y=mix(a.oy,b.iy);
  a.ox=mix(a.x,a.ox);a.oy=mix(a.y,a.oy);
  b.ix=mix(b.ix,b.x);b.iy=mix(b.iy,b.y);
  const ix=mix(a.ox,x),iy=mix(a.oy,y),ox=mix(x,b.ix),oy=mix(y,b.iy);
  return point(mix(ix,ox),mix(iy,oy),ix,iy,ox,oy);
}

export function split(l,x,y) {
  const pts=anchors(l),stride=l.kind==='node'?pts.length/waves:pts.length;
  let best=Infinity,index,t;
  for(let i=0;i<pts.length;i++) {
    if(isStroke(l)&&(i+1)%stride===0) continue;
    const hit=nearest(pts[i],pts[(i+1)%pts.length],x,y);
    if(hit.d<best) {best=hit.d;index=i;t=hit.t;}
  }
  if(!(t>0&&t<1)) return pts;
  for(let i=pts.length-stride+index%stride;i>=0;i-=stride) {
    pts.splice(i+1,0,divide(pts[i],pts[(i+1)%pts.length],t));
  }
  return pts;
}
