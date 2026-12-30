import {isStroke,path,paintShape} from './geometry.js';
import {createType} from './type.js';

export const container=l=>l?.kind==='frame'||l?.kind==='group';
export const point=(x,y)=>({x,y,ix:x,iy:y,ox:x,oy:y});
export const inside=([x,y,w,h],p)=>p.x>=x&&p.y>=y&&p.x<=x+w&&p.y<=y+h;
export const box=(x,y,w,h)=>[Math.min(x,x+w),Math.min(y,y+h),Math.abs(w),Math.abs(h)];
export function union(boxes) {
  let x=Infinity,y=x,r=-x,b=-x;
  for(const [a,d,w,h] of boxes) {x=Math.min(x,a);y=Math.min(y,d);r=Math.max(r,a+w);b=Math.max(b,d+h);}
  return boxes.length?[x,y,r-x,b-y]:[0,0,640,800];
}

export function createScene(c,invalidate) {
  const type=createType(invalidate), layers=new Map(), children=new Map(), preview=new Map();
  const layer=id=>preview.get(id)||layers.get(id);
  const kids=id=>children.get(id)||[];
  function update(l) {
    const old=layers.get(l.id);
    if(old?.parent!==l.parent) {
      if(old) children.set(old.parent,kids(old.parent).filter(id=>id!==l.id));
      if(!children.has(l.parent)) children.set(l.parent,[]);
      kids(l.parent).push(l.id);
    }
    layers.set(l.id,l);
  }
  function ancestor(id,test) {
    for(let l=layer(id);l;l=layer(l.parent)) if(test(l))return l.id;
    return 0;
  }
  const visible=id=>layer(id)&&!ancestor(id,l=>l.hidden||l.deleted);
  const unlocked=id=>visible(id)&&!ancestor(id,l=>l.locked);
  function origin(id) {
    let x=0,y=0;
    for(let l=layer(id);l;l=layer(l.parent)) {x+=l.x;y+=l.y;}
    return {x,y};
  }
  function bounds(id) {
    const l=layer(id),o=origin(id);
    if(l.kind==='text') {
      const [x,y,w,h]=type.bounds(c,l);
      return [o.x+x,o.y+y,w,h];
    }
    if(l.kind==='group') {
      const items=kids(id).filter(visible);
      if(items.length)return union(items.map(bounds));
    }
    if(l.points.length) {
      const points=l.points;
      let x=Infinity,y=x,r=-x,b=-x;
      for(const p of points) {x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y);}
      return [o.x+x,o.y+y,r-x,b-y];
    }
    return box(o.x,o.y,l.w,l.h);
  }
  function paint(ctx,l,view) {
    if(l.hidden||l.deleted)return;
    if(view&&l.kind==='frame'&&(l.x+l.w<view[0]||l.y+l.h<view[1]||l.x>view[2]||l.y>view[3]))return;
    ctx.save();ctx.translate(l.x,l.y);ctx.globalAlpha*=l.opacity/100;
    if(container(l)) {
      if(l.kind==='frame') {
        ctx.beginPath();ctx.rect(0,0,l.w,l.h);ctx.clip();ctx.fillStyle=l.fill;ctx.fill();
      }
      for(const id of kids(l.id)) paint(ctx,layer(id));
    } else if(l.kind==='text')type.paint(ctx,l);
    else paintShape(ctx,l);
    ctx.restore();
  }
  function hit(id,p,s,framesOnly) {
    const l=layer(id);
    if(l.hidden||l.deleted||l.locked)return 0;
    const q={x:p.x-l.x,y:p.y-l.y};
    if(container(l)) {
      const inFrame=l.kind==='frame'&&inside([0,0,l.w,l.h],q);
      if(l.kind==='frame'&&!inFrame) {
        if(!framesOnly&&q.x>=0&&q.x*s<=110&&q.y<0&&q.y*s>-30)return id;
        return 0;
      }
      const ids=kids(id);
      for(let i=ids.length-1;i>=0;i--) {
        const found=hit(ids[i],q,s,framesOnly);
        if(found)return !framesOnly&&l.kind==='group'?id:found;
      }
      return inFrame?id:0;
    }
    if(framesOnly)return 0;
    if(l.kind==='text')return inside(type.bounds(c,l),q)?id:0;
    c.save();c.resetTransform();c.lineWidth=Math.max(l.thickness,8/s);
    const curve=path(l),ok=(!isStroke(l)&&c.isPointInPath(curve,q.x,q.y))||c.isPointInStroke(curve,q.x,q.y);
    c.restore();return ok?id:0;
  }
  function pick(p,s,framesOnly=false) {
    const ids=kids(0);
    for(let i=ids.length-1;i>=0;i--) {
      const found=hit(ids[i],p,s,framesOnly);
      if(found)return found;
    }
    return 0;
  }
  async function download(selected) {
    const frame=ancestor(selected[0],l=>l.kind==='frame');
    const ids=(frame?[frame]:selected.length?selected:kids(0)).filter(visible);
    if(!ids.length)return;
    const out=document.createElement('canvas'),ctx=out.getContext('2d');
    for(const id of ids)paint(ctx,layer(id));
    await type.ready();
    const [x,y,w,h]=union(ids.map(bounds));
    out.width=Math.ceil(w)||1;out.height=Math.ceil(h)||1;
    for(const id of ids) {
      const o=origin(layer(id).parent);ctx.setTransform(1,0,0,1,o.x-x,o.y-y);paint(ctx,layer(id));
    }
    out.toBlob(blob=>{
      if(!blob)return;
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Kajo.png';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    });
  }
  return {layers,layer,kids,children,update,ancestor,origin,visible,unlocked,bounds,paint,pick,download,preview};
}
