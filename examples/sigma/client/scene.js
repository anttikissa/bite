import {anchors,isStroke,path,paintShape} from './geometry.js';
import {createType} from './type.js';

export const PALETTE={"light":{"bg":"#edf1f0","surface":"#ffffff","card":"#dce9e7","text":"#112f37","muted":"#49646b","accent":"#006e61","accent_ink":"#ffffff","border":"#b6c9c7"},"dark":{"bg":"#0b1c22","surface":"#152e36","card":"#20434a","text":"#f0f7f4","muted":"#abc2c4","accent":"#70e5c4","accent_ink":"#0b302b","border":"#42636b"}};

export const container=l=>l?.kind==='frame'||l?.kind==='group';
export const point=(x,y)=>({x,y,ix:x,iy:y,ox:x,oy:y});
export const inside=([x,y,w,h],p)=>p.x>=x&&p.y>=y&&p.x<=x+w&&p.y<=y+h;
export const box=(x,y,w,h)=>[Math.min(x,x+w),Math.min(y,y+h),Math.abs(w),Math.abs(h)];
export function union(boxes) {
  let x=Infinity,y=x,r=-x,b=-x;
  for(const [a,d,w,h] of boxes) {x=Math.min(x,a);y=Math.min(y,d);r=Math.max(r,a+w);b=Math.max(b,d+h);}
  return boxes.length?[x,y,r-x,b-y]:[0,0,640,800];
}

const escXml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmt=n=>Math.round(n*100)/100;

function svgPathData(l) {
  const pts=l.points?.length?l.points:anchors(l);
  if(!pts.length)return '';
  const stride=l.kind==='node'?pts.length/21:pts.length;
  let d='';
  for(let i=0;i<pts.length;i++) {
    const a=pts[i],b=pts[(i+1)%pts.length];
    if(i%stride===0)d+=`M${fmt(a.x)} ${fmt(a.y)}`;
    if(isStroke(l)&&(i+1)%stride===0)continue;
    if(a.x===a.ox&&a.y===a.oy&&b.x===b.ix&&b.y===b.iy)d+=`L${fmt(b.x)} ${fmt(b.y)}`;
    else d+=`C${fmt(a.ox)} ${fmt(a.oy)} ${fmt(b.ix)} ${fmt(b.iy)} ${fmt(b.x)} ${fmt(b.y)}`;
  }
  if(!isStroke(l))d+='Z';
  if(l.kind==='arrow'&&pts.length>=2) {
    const a=pts.at(-2),b=pts.at(-1),incoming=b.ix!==b.x||b.iy!==b.y;
    const angle=Math.atan2(b.y-(incoming?b.iy:a.oy),b.x-(incoming?b.ix:a.ox));
    const size=Math.min(Math.hypot(b.x-pts[0].x,b.y-pts[0].y),Math.max(10,4*(l.thickness||0)));
    for(const t of [angle-.5,angle+.5]) {
      d+=`M${fmt(b.x)} ${fmt(b.y)}L${fmt(b.x-size*Math.cos(t))} ${fmt(b.y-size*Math.sin(t))}`;
    }
  }
  return d;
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
  function activeTheme(id) {
    for(let l=layer(id);l;l=layer(l.parent)) if(l.theme==='light'||l.theme==='dark')return l.theme;
    return '';
  }
  function resolve(l,theme='') {
    const mode=l.theme==='light'||l.theme==='dark'?l.theme:(theme||activeTheme(l.id));
    if(!mode||(!l.fill_var&&!l.stroke_var))return l;
    const pal=PALETTE[mode];
    if(!pal)return l;
    const fill=l.fill_var&&pal[l.fill_var]?pal[l.fill_var]:l.fill;
    const stroke=l.stroke_var&&pal[l.stroke_var]?pal[l.stroke_var]:l.stroke;
    return fill===l.fill&&stroke===l.stroke?l:{...l,fill,stroke};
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
  function framePath(ctx,l) {
    ctx.beginPath();
    if(l.radius>0&&ctx.roundRect)ctx.roundRect(0,0,l.w,l.h,Math.min(l.radius,l.w/2,l.h/2));
    else ctx.rect(0,0,l.w,l.h);
  }
  function paint(ctx,raw,view,theme='') {
    if(!raw||raw.hidden||raw.deleted)return;
    if(view&&raw.kind==='frame'&&(raw.x+raw.w<view[0]||raw.y+raw.h<view[1]||raw.x>view[2]||raw.y>view[3]))return;
    const nextTheme=raw.theme==='light'||raw.theme==='dark'?raw.theme:theme;
    const l=resolve(raw,nextTheme);
    ctx.save();ctx.translate(l.x,l.y);ctx.globalAlpha*=l.opacity/100;
    if(container(l)) {
      if(l.kind==='frame') {
        ctx.save();
        framePath(ctx,l);ctx.clip();
        if(l.fill) {ctx.fillStyle=l.fill;ctx.fill();}
        for(const id of kids(l.id)) paint(ctx,layer(id),null,nextTheme);
        ctx.restore();
        if(l.thickness>0&&l.stroke) {
          framePath(ctx,l);ctx.strokeStyle=l.stroke;ctx.lineWidth=l.thickness;ctx.stroke();
        }
      } else {
        for(const id of kids(l.id)) paint(ctx,layer(id),null,nextTheme);
      }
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
        if(!framesOnly&&q.x>=0&&q.x*s<=160&&q.y<0&&q.y*s>-30)return id;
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
    const curve=path(l),ok=(!isStroke(l)&&l.fill&&c.isPointInPath(curve,q.x,q.y))||c.isPointInStroke(curve,q.x,q.y);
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
  function exportName(ids,ext) {
    const base=(ids.length===1?layer(ids[0])?.name:'Sigma')||'Sigma';
    return base.replace(/[^a-zA-Z0-9_-]+/g,'-')+'.'+ext;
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
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=exportName(ids,'png');a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    });
  }
  function downloadSvg(selected) {
    const frame=ancestor(selected[0],l=>l.kind==='frame');
    const ids=(frame?[frame]:selected.length?selected:kids(0)).filter(visible);
    if(!ids.length)return;
    const [x,y,w,h]=union(ids.map(bounds));
    const defs=[];let clipSeq=0;
    function renderNode(raw,theme='') {
      if(!raw||raw.hidden||raw.deleted)return '';
      const nextTheme=raw.theme==='light'||raw.theme==='dark'?raw.theme:theme;
      const l=resolve(raw,nextTheme);
      const op=l.opacity<100?` opacity="${fmt(l.opacity/100)}"`:'';
      const tr=` transform="translate(${fmt(l.x)} ${fmt(l.y)})"`;
      if(container(l)) {
        const inner=kids(l.id).map(cid=>renderNode(layer(cid),nextTheme)).join('');
        if(l.kind==='frame') {
          const cid=`clip-${++clipSeq}`;
          const rx=l.radius>0?` rx="${fmt(Math.min(l.radius,l.w/2,l.h/2))}"`:'';
          defs.push(`<clipPath id="${cid}"><rect width="${fmt(l.w)}" height="${fmt(l.h)}"${rx}/></clipPath>`);
          const bg=l.fill?`<rect width="${fmt(l.w)}" height="${fmt(l.h)}"${rx} fill="${escXml(l.fill)}"/>`:'';
          const brd=l.thickness>0&&l.stroke?`<rect width="${fmt(l.w)}" height="${fmt(l.h)}"${rx} fill="none" stroke="${escXml(l.stroke)}" stroke-width="${fmt(l.thickness)}"/>`:'';
          return `<g${tr}${op}><g clip-path="url(#${cid})">${bg}${inner}</g>${brd}</g>`;
        }
        return `<g${tr}${op}>${inner}</g>`;
      }
      if(l.kind==='text') {
        const anchor=l.align==='center'?'middle':l.align==='right'?'end':'start';
        const tx=l.align==='center'?l.w/2:l.align==='right'?l.w:0;
        const lines=l.text.split('\n');
        const spans=lines.map((line,i)=>{
          const ly=l.size*(.84+i*l.leading/100);
          return `<tspan x="${fmt(tx)}" y="${fmt(ly)}">${escXml(line)}</tspan>`;
        }).join('');
        const ls=l.tracking?` letter-spacing="${fmt(l.tracking)}px"`:'';
        const dec=[l.underline?'underline':'',l.strike?'line-through':''].filter(Boolean).join(' ');
        const td=dec?` text-decoration="${dec}"`:'';
        return `<text${tr}${op} font-family="${escXml(l.face)}, sans-serif" font-size="${fmt(l.size)}" font-weight="${fmt(l.weight)}" fill="${escXml(l.fill)}" text-anchor="${anchor}"${ls}${td}>${spans}</text>`;
      }
      const d=svgPathData(l);if(!d)return '';
      const fill=isStroke(l)?'none':escXml(l.fill||'none');
      const stroke=l.thickness>0&&l.stroke?` stroke="${escXml(l.stroke)}" stroke-width="${fmt(l.thickness)}" stroke-linecap="round" stroke-linejoin="round"`:'';
      return `<path${tr}${op} d="${d}" fill="${fill}"${stroke}/>`;
    }
    const body=ids.map(id=>{
      const o=origin(layer(id).parent);
      return `<g transform="translate(${fmt(o.x-x)} ${fmt(o.y-y)})">${renderNode(layer(id),activeTheme(layer(id).parent))}</g>`;
    }).join('');
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w)||1}" height="${Math.ceil(h)||1}" viewBox="0 0 ${fmt(w)} ${fmt(h)}">${defs.length?`<defs>${defs.join('')}</defs>`:''}${body}</svg>`;
    const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=exportName(ids,'svg');a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  return {layers,layer,kids,children,update,ancestor,activeTheme,resolve,origin,visible,unlocked,bounds,paint,pick,download,downloadSvg,preview};
}
