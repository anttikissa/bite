import {createScene,union,inside,box,point,container} from './scene.js';
import {anchors,path,split,isStroke,paintShape} from './geometry.js';
import {objects,make,create,field} from './objects.js';
import {connect} from './room.js';

const stages=new WeakMap(),decode=new TextDecoder();
const textTarget=el=>el.matches('input,textarea,select,[contenteditable=true]');
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const round=n=>Math.round(n*100)/100;
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const corners=([x,y,w,h])=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const handles=show=>show?['','i','o']:[''];
const shortcuts={v:'select',a:'node',h:'hand',f:'frame',r:'rectangle',o:'ellipse',l:'line',p:'pen',t:'text',i:'eyedropper',z:'zoom'};
const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};

function stage({el,emit,signal}) {
  const root=el.closest('.Workspace'),c=el.getContext('2d');
  const fitButton=root.querySelector('.zoom [data-command=fit]');
  const listen=(target,type,fn,opts={})=>target.addEventListener(type,fn,{...opts,signal});
  let focused;
  function send(kind,data) {
    if(kind==='remote'&&!composing) {
      const t=document.activeElement;
      if(t?.matches('textarea')&&root.contains(t)) {
        const id=typing?.id||selected[0];
        if(data.changes.some(op=>op.id===id&&op.field==='text')) {
          focused={t,top:t.scrollTop,direction:t.selectionDirection};
          data.cursor={id,start:t.selectionStart,end:t.selectionEnd};
        }
      }
    }
    emit(JSON.stringify({kind,...data}));
  }
  const scene=createScene(c,schedule);
  const {layer,kids,origin,visible,unlocked,bounds,pick,preview}=scene;
  let selected=[],mode='select',s=1,tx=0,ty=0,w=0,h=0,drag,frameId,typing,auto=true;
  let room,space=false,alt=false,hoverWorld=null,pen,node=-1,dropId,composing=false;
  const cursors=new Map();
  const CURSOR_COLORS=['#ff562d','#2b7cff','#10b981','#a855f7','#f59e0b','#ec4899','#06b6d4','#ef4444','#84cc16','#6366f1'];
  function cursorColor(name) {
    let h=0;for(let i=0;i<name.length;i++)h=(h*31+name.charCodeAt(i))|0;
    return CURSOR_COLORS[Math.abs(h)%CURSOR_COLORS.length];
  }
  function onActor(who,changes) {
    if(!changes?.length)return;
    const id=changes[0].id;
    if(!visible(id))return;
    const [bx,by,bw,bh]=bounds(id);
    let h=0;for(let i=0;i<who.length;i++)h=(h*33+who.charCodeAt(i))|0;
    const rx=((Math.abs(h)%7)-3)*8,ry=(((Math.abs(h)>>3)%7)-3)*8;
    const x=bx+Math.min(bw,120)*0.55+rx,y=by+Math.min(bh,80)*0.45+ry;
    const prev=cursors.get(who);
    cursors.delete(who);
    cursors.set(who,{x:prev?prev.x+(x-prev.x)*0.45:x,y:prev?prev.y+(y-prev.y)*0.45:y,color:cursorColor(who),seen:performance.now()});
    while(cursors.size>12)cursors.delete(cursors.keys().next().value);
    schedule();
  }
  function drawCursors(now) {
    let active=false;
    c.save();
    c.font='600 11px Inter';
    c.letterSpacing='0px';
    c.textAlign='left';
    c.textBaseline='middle';
    for(const [name,cur] of cursors) {
      const age=now-cur.seen;
      if(age>1500){cursors.delete(name);continue;}
      active=true;
      const alpha=age>1000?Math.max(0,(1500-age)/500):1;
      const sx=tx+cur.x*s,sy=ty+cur.y*s;
      if(sx<-80||sy<-40||sx>w+80||sy>h+40)continue;
      c.globalAlpha=alpha;
      // Sleek Figma-style pointer arrow
      c.beginPath();
      c.moveTo(sx,sy);
      c.lineTo(sx+11,sy+8);
      c.lineTo(sx+5.5,sy+9.2);
      c.lineTo(sx+2.8,sy+14.5);
      c.closePath();
      c.fillStyle=cur.color;c.fill();
      c.lineWidth=1.2;c.strokeStyle='#ffffff';c.stroke();
      // Rounded name tag
      const tw=c.measureText(name).width+12,th=18,px=sx+10,py=sy+11;
      c.beginPath();
      if(c.roundRect)c.roundRect(px,py,tw,th,5);else c.rect(px,py,tw,th);
      c.fillStyle=cur.color;c.fill();
      c.fillStyle='#ffffff';
      c.fillText(name,px+6,py+th/2+0.5);
    }
    c.restore();
    return active;
  }
  const obj=objects(scene,send,()=>selected);
  const world=e=>({x:(e.offsetX-tx)/s,y:(e.offsetY-ty)/s});
  function select(ids) {
    selected=ids;node=-1;send('select',{ids});schedule();
  }
  function choose(id,multi) {
    if(!multi)return select(id?[id]:[]);
    if(id)select(selected.includes(id)?selected.filter(x=>x!==id):[...selected,id]);
  }
  function device([x,y,bw,bh]) {return [tx+x*s,ty+y*s,bw*s,bh*s];}
  function mark(x,y,active=false) {
    c.fillStyle=active?'#1272ed':'white';c.fillRect(x-4,y-4,8,8);c.strokeRect(x-4,y-4,8,8);
  }
  function editable(l) {return l&&!container(l)&&l.kind!=='text'&&unlocked(l.id);}
  function showPoints(l) {
    const o=origin(l.id),pts=anchors(l);
    c.save();c.translate(tx+o.x*s,ty+o.y*s);c.scale(s,s);c.lineWidth=1.5/s;c.stroke(path(l));c.restore();
    for(const [i,p] of pts.entries()) {
      const x=tx+(o.x+p.x)*s,y=ty+(o.y+p.y)*s;
      if(i===node)for(const h of ['i','o']) {
        const a=tx+(o.x+p[h+'x'])*s,b=ty+(o.y+p[h+'y'])*s;
        c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();
        c.beginPath();c.arc(a,b,3,0,Math.PI*2);c.fillStyle='white';c.fill();c.stroke();
      }
      mark(x,y,node===i);
    }
  }
  function measureBadge(x,y,val) {
    const label=String(Math.round(val));
    c.font='600 11px Inter';const tw=c.measureText(label).width+10,th=18;
    c.fillStyle='#ff3b5c';c.beginPath();c.roundRect(x-tw/2,y-th/2,tw,th,4);c.fill();
    c.fillStyle='#ffffff';c.textAlign='center';c.textBaseline='middle';c.fillText(label,x,y+.5);
    c.textAlign='left';c.textBaseline='bottom';
  }
  function drawGuide(x1,y1,x2,y2,val) {
    if(val<0.5)return;
    const ax=tx+x1*s,ay=ty+y1*s,bx=tx+x2*s,by=ty+y2*s;
    c.strokeStyle='#ff3b5c';c.lineWidth=1;c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);c.stroke();
    if(Math.abs(ax-bx)>Math.abs(ay-by)) {
      c.beginPath();c.moveTo(ax,ay-4);c.lineTo(ax,ay+4);c.moveTo(bx,by-4);c.lineTo(bx,by+4);c.stroke();
    } else {
      c.beginPath();c.moveTo(ax-4,ay);c.lineTo(ax+4,ay);c.moveTo(bx-4,by);c.lineTo(bx+4,by);c.stroke();
    }
    measureBadge((ax+bx)/2,(ay+by)/2,val);
  }
  function drawMeasure(items) {
    if(!alt||!items.length||drag||!hoverWorld)return;
    const a=union(items.map(bounds));
    let targetId=pick(hoverWorld,s);
    if(!targetId||items.includes(targetId))targetId=layer(items[0])?.parent||0;
    if(!targetId||!visible(targetId))return;
    const b=bounds(targetId);
    const [ax,ay,aw,ah]=a,[bx,by,bw,bh]=b;
    const ar=ax+aw,ab=ay+ah,br=bx+bw,bb=by+bh;
    const acx=ax+aw/2,acy=ay+ah/2;
    c.save();
    c.strokeStyle='#ff3b5c';c.lineWidth=1;c.setLineDash([3,3]);c.strokeRect(...device(b));c.setLineDash([]);
    const insideB=ax>=bx-0.5&&ay>=by-0.5&&ar<=br+0.5&&ab<=bb+0.5;
    if(insideB) {
      drawGuide(bx,acy,ax,acy,ax-bx);
      drawGuide(ar,acy,br,acy,br-ar);
      drawGuide(acx,by,acx,ay,ay-by);
      drawGuide(acx,ab,acx,bb,bb-ab);
    } else {
      if(ar<bx)drawGuide(ar,acy,bx,acy,bx-ar);
      else if(br<ax)drawGuide(br,acy,ax,acy,ax-br);
      if(ab<by)drawGuide(acx,ab,acx,by,by-ab);
      else if(bb<ay)drawGuide(acx,bb,acx,ay,ay-bb);
    }
    c.restore();
  }
  function draw() {
    frameId=0;
    if(!room)return;
    const start=performance.now(),d=devicePixelRatio;
    const width=Math.round(w*d),height=Math.round(h*d);
    if(el.width!==width||el.height!==height){el.width=width;el.height=height;}
    if(drag?.kind==='move')send('drag',{x:drag.dx,y:drag.dy});
    c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
    const view=[-tx/s,-ty/s,(w-tx)/s,(h-ty)/s];
    c.save();c.translate(tx,ty);c.scale(s,s);
    for(const id of kids(0))scene.paint(c,layer(id),view);
    const draft=pen||drag?.draft;
    if(draft) {
      const parent=origin(draft.parent);
      c.save();c.translate(parent.x+draft.x,parent.y+draft.y);paintShape(c,draft);c.restore();
    }
    c.restore();
    c.font='500 13px Inter';c.letterSpacing='0px';c.textBaseline='bottom';
    c.fillStyle=getComputedStyle(root).getPropertyValue('--muted');
    for(const id of kids(0)) {
      const l=layer(id);
      if(!visible(id)||l.kind!=='frame')continue;
      const maxW=Math.max(24,l.w*s-4);
      let label=l.name;
      if(c.measureText(label).width>maxW) {
        while(label.length>1&&c.measureText(label+'…').width>maxW)label=label.slice(0,-1);
        label+='…';
      }
      c.fillText(label,tx+l.x*s,ty+l.y*s-8);
    }
    c.strokeStyle='#1574ef';c.lineWidth=1.5;
    const items=selected.filter(visible);
    for(const id of items) {
      const l=layer(id);
      if(mode==='node'&&editable(l))showPoints(l);
      else {
        const r=device(bounds(id));c.strokeRect(...r);
        if(items.length===1&&unlocked(id)&&l.kind!=='group'&&mode==='select')for(const [x,y] of corners(r))mark(x,y);
      }
    }
    if(pen) {
      const p=origin(pen.parent);
      for(const q of pen.points)mark(tx+(p.x+pen.x+q.x)*s,ty+(p.y+pen.y+q.y)*s);
    }
    if(drag?.area) {
      c.fillStyle='#1574ef22';c.fillRect(...device(drag.area));c.strokeRect(...device(drag.area));
    }
    drawMeasure(items);
    const hasCursors=drawCursors(start);
    if(typing)placeText();
    fitButton.textContent=round(100*s)+'%';room.draw(performance.now()-start);
    if(hasCursors)schedule();
  }
  function schedule(){if(!frameId)frameId=requestAnimationFrame(draw);}
  function fit(selection=false) {
    const ids=(selection?selected:kids(0)).filter(visible);
    const [x,y,bw,bh]=union(ids.map(bounds));
    s=clamp(Math.min((w-52)/Math.max(1,bw),(h-172)/Math.max(1,bh)),.001,128);
    tx=(w-bw*s)/2-x*s;ty=(h-24-bh*s)/2-y*s;auto=!selection;schedule();
  }
  function zoom(factor,x=w/2,y=h/2) {
    const next=clamp(s*factor,.001,128);
    tx=x-(x-tx)*next/s;ty=y-(y-ty)*next/s;s=next;auto=false;schedule();
  }
  function resize(){
    w=el.clientWidth;h=el.clientHeight;
    if(auto)fit();else schedule();
  }
  function placeText() {
    const l=layer(typing.id);
    const [x,y,bw,bh]=l?device(bounds(typing.id)):typing.box;
    const t=typing.el;
    const width=Math.min(w-24,Math.max(220,bw+36));
    const maxH=window.visualViewport?Math.min(h,Math.max(120,window.visualViewport.height-68)):h;
    t.style.width=width+'px';t.style.left=clamp(x,12,w-width-12)+'px';
    t.style.top=clamp(y>t.offsetHeight+22?y-t.offsetHeight-10:y+bh+10,8,Math.max(8,maxH-t.offsetHeight-8))+'px';
  }
  function editText(id,draft) {
    const l=layer(id)||draft;if(l?.kind!=='text'||(layer(id)&&!unlocked(id)))return;
    typing?.el.blur();
    const o=draft?origin(draft.parent):{x:0,y:0};
    const fallbackBox=draft?[tx+(o.x+draft.x)*s,ty+(o.y+draft.y)*s,120,40]:[12,12,120,40];
    const t=document.createElement('textarea');typing={id,el:t,box:fallbackBox};
    const text=l.text||'';
    t.className='edit';t.value=text;t.rows=Math.min(5,text.split('\n').length);t.setAttribute('aria-label','Edit '+(l.name||'Text'));
    el.parentElement.append(t);placeText();t.focus({preventScroll:true});t.setSelectionRange(t.value.length,t.value.length);
    t.oninput=()=>{t.rows=Math.min(5,t.value.split('\n').length);send('text',{id,text:t.value});};
    t.onkeydown=e=>{if(!e.isComposing&&(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey)) {e.preventDefault();t.blur();}};
    t.onblur=()=>{t.remove();typing=null;};
  }
  function tool(name) {
    mode=name;node=-1;pen=null;
    el.style.cursor=mode==='hand'?'grab':mode==='select'?'default':mode==='text'?'text':'crosshair';
    for(const b of root.querySelectorAll('[data-tool]')) {
      const active=b.dataset.tool===name;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);
    }
    schedule();
  }
  function add(l,syncText=false) {
    obj.commit([create(l)],[l.id]);tool('select');
    if(l.kind==='text') {
      if(syncText)editText(l.id,l);
      else queueMicrotask(()=>editText(l.id,l));
    }
  }
  function finishPen(closed=false) {
    if(!pen||pen.points.length<2){tool('select');return;}
    pen.closed=closed;
    const [x,y,bw,bh]=union(pen.points.map(p=>[p.x,p.y,0,0]));
    pen.w=bw;pen.h=bh;pen.x+=x;pen.y+=y;
    for(const p of pen.points)translatePoint(p,-x,-y);
    add(pen);
  }
  function translatePoint(p,dx,dy) {
    for(const prefix of ['','i','o']) {p[prefix+'x']+=dx;p[prefix+'y']+=dy;}
  }
  function hitHandle(l,p) {
    const o=origin(l.id),pts=anchors(l);
    for(let i=0;i<pts.length;i++)for(const prefix of handles(i===node)) {
      const a=pts[i];
      if(Math.hypot(o.x+a[prefix+'x']-p.x,o.y+a[prefix+'y']-p.y)*s<8)return {kind:'point',id:l.id,pts,i,prefix};
    }
  }
  function draftAt(p,kind) {
    const parent=kind==='frame'?0:pick(p,s,true),base=origin(parent);
    const l=make(kind,parent,p.x-base.x,p.y-base.y,0,0);
    if(['line','arrow','pen','pencil'].includes(kind)) {l.closed=false;l.thickness=3;}
    return l;
  }
  function gesture(e,p) {
    const touch=e.pointerType==='touch';
    if(space||mode==='hand'||e.button===1)return {kind:'pan',tx,ty};
    if(mode==='zoom'){zoom(e.altKey?.5:2,e.offsetX,e.offsetY);return;}
    if(mode==='eyedropper') {
      const rgb=c.getImageData(e.offsetX*devicePixelRatio,e.offsetY*devicePixelRatio,1,1).data;
      const hex='#'+[...rgb.slice(0,3)].map(v=>v.toString(16).padStart(2,'0')).join('');
      if(rgb[3])obj.commit(obj.active().map(id=>field(id,isStroke(layer(id))?'stroke':'fill',hex)));
      tool('select');return;
    }
    const l=layer(selected[0]);
    if(mode==='node'&&editable(l)) {
      const hit=hitHandle(l,p);
      if(hit){node=hit.i;schedule();return hit;}
      const o=origin(l.id);
      c.save();c.resetTransform();c.lineWidth=Math.max(l.thickness,12/s);
      const onPath=c.isPointInStroke(path(l),p.x-o.x,p.y-o.y);c.restore();
      if(onPath) {
        const pts=split(l,p.x-o.x,p.y-o.y);obj.commit([field(l.id,'points',pts)]);
        node=pts.findIndex(q=>distance(q,{x:p.x-o.x,y:p.y-o.y})*s<8);return;
      }
    }
    if(mode==='select'&&selected.length===1&&unlocked(l.id)&&l.kind!=='group') {
      const b=bounds(l.id),cs=corners(b),i=cs.findIndex(([a,d])=>Math.hypot(p.x-a,p.y-d)*s<(touch?18:9));
      if(i>=0)return {kind:'resize',id:l.id,b,fixed:cs[(i+2)%4]};
    }
    if(mode==='pen') {
      pen??=draftAt(p,'pen');
      const o=origin(pen.parent),q=point(p.x-pen.x-o.x,p.y-pen.y-o.y);
      if(pen.points.length>2&&distance(q,pen.points[0])*s<9){finishPen(true);return;}
      if(pen.points.length&&distance(q,pen.points.at(-1))*s<3){finishPen();return;}
      pen.points.push(q);schedule();return {kind:'pen'};
    }
    if(mode==='text') {
      const id=pick(p,s);
      if(layer(id)?.kind==='text'){select([id]);editText(id);tool('select');}
      else add(draftAt(p,'text'));
      return;
    }
    if(mode!=='select'&&mode!=='node') {
      const draft=draftAt(p,mode);
      if(mode==='pencil')draft.points.push(point(0,0));
      return {kind:'draw',draft,x:draft.x,y:draft.y};
    }
    const id=pick(p,s);
    if(touch) {
      if(!e.moved){choose(id,false);return;}
      if(mode==='select'&&id&&selected.includes(id))return {kind:'move',ids:obj.active(),copy:null};
      return {kind:'pan',tx,ty};
    }
    if(!id||layer(id).kind==='frame'&&p.y>=origin(id).y&&!selected.includes(id)) {
      return {kind:'marquee',id,base:e.shiftKey?selected:[]};
    }
    if(!selected.includes(id)||e.shiftKey)choose(id,e.shiftKey);
    if(!selected.includes(id)||mode==='node')return;
    return {kind:'move',ids:obj.active(),copy:e.altKey?obj.snapshot():null};
  }
  const fingers=new Map();
  let pending,tap=null,lastTap=null,pendingTouchEdit=null;
  function runTouchEdit(e) {
    if(!pendingTouchEdit)return;
    const action=pendingTouchEdit;pendingTouchEdit=null;
    e.preventDefault();
    if(action.kind==='edit') {
      select([action.id]);editText(action.id);
    } else if(action.kind==='text-tool') {
      const id=pick(action.p,s);
      if(layer(id)?.kind==='text'){select([id]);editText(id);tool('select');}
      else add(draftAt(action.p,'text'),true);
    }
  }
  function begin(e) {
    const p=world(e),g=gesture(e,p);if(!g)return;
    drag={...g,p,pid:e.pointerId,dx:0,dy:0};
  }
  listen(el,'pointerdown',e=>{
    if(!room||e.button>1)return;
    if(root.dataset.open){delete root.dataset.open;return;}
    if(e.pointerType==='touch') {
      fingers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
      if(fingers.size===1) {
        pending={pointerId:e.pointerId,offsetX:e.offsetX,offsetY:e.offsetY,pointerType:'touch',moved:false};
        tap={max:1,t:Date.now(),moved:false,starts:new Map([[e.pointerId,{x:e.offsetX,y:e.offsetY}]]),view:{tx,ty,s,auto}};
      } else {
        if(tap) {
          tap.max=Math.max(tap.max,fingers.size);
          tap.starts.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
        }
        pending=null;lastTap=null;
        if(drag?.kind==='pen')pen.points.pop();
        if(drag)discardDrag();
      }
    } else if(!drag&&!fingers.size) {
      if(mode==='text')e.preventDefault();
      begin(e);if(drag)el.setPointerCapture(e.pointerId);
    }
  });
  function touchMove(e) {
    const finger=fingers.get(e.pointerId);if(!finger)return;
    const x=e.offsetX,y=e.offsetY;
    if(tap) {
      const originPt=tap.starts.get(e.pointerId);
      if(originPt&&Math.hypot(x-originPt.x,y-originPt.y)>14)tap.moved=true;
    }
    if(fingers.size===2) {
      const [a,b]=fingers.values(),span=distance(a,b),cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
      finger.x=x;finger.y=y;
      if(span)zoom(distance(a,b)/span,cx,cy);
      tx+=(a.x+b.x)/2-cx;ty+=(a.y+b.y)/2-cy;
    } else {
      finger.x=x;finger.y=y;
      if(pending&&Math.hypot(x-pending.offsetX,y-pending.offsetY)>=4){pending.moved=true;begin(pending);pending=null;}
    }
  }
  function updateDrag(e) {
    const d=drag;if(d?.pid!==e.pointerId)return;
    const p=world(e);
    let dx=round(p.x-d.p.x),dy=round(p.y-d.p.y);
    if(d.kind==='pan'){tx=d.tx+e.offsetX-(d.tx+d.p.x*s);ty=d.ty+e.offsetY-(d.ty+d.p.y*s);auto=false;}
    if(d.kind==='marquee')d.area=box(d.p.x,d.p.y,dx,dy);
    if(d.kind==='move') {
      if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
      for(const id of d.ids) {
        const l=scene.layers.get(id);preview.set(id,{...l,x:l.x+dx,y:l.y+dy});
      }
    }
    if(d.kind==='point') {
      const pts=d.pts.map(q=>({...q})),q=pts[d.i];
      if(d.prefix||e.altKey) {
        const k=d.prefix||'o';q[k+'x']+=dx;q[k+'y']+=dy;
        if(!d.prefix){q.ix-=dx;q.iy-=dy;}
      } else translatePoint(q,dx,dy);
      preview.set(d.id,{...layer(d.id),points:pts});
    }
    if(d.kind==='resize') {
      const [a,b]=d.fixed,[x,y,bw,bh]=d.b,l=scene.layers.get(d.id);
      let sx=Math.max(.001,Math.abs(p.x-a)/(bw||1)),sy=Math.max(.001,Math.abs(p.y-b)/(bh||1));
      if(e.shiftKey||l.kind==='text')sx=sy=Math.max(sx,sy);
      const dest={...l,x:l.x+(x-a)*(sx-1),y:l.y+(y-b)*(sy-1),w:l.w*sx,h:l.h*sy};
      if(l.kind==='text')dest.size=Math.max(1,l.size*sy);
      if(l.points.length)dest.points=l.points.map(q=>({x:q.x*sx,y:q.y*sy,ix:q.ix*sx,iy:q.iy*sy,ox:q.ox*sx,oy:q.oy*sy}));
      preview.set(l.id,dest);
    }
    if(d.kind==='pen') {
      const q=pen.points.at(-1);q.ox=q.x+dx;q.oy=q.y+dy;q.ix=q.x-dx;q.iy=q.y-dy;
    }
    if(d.kind==='draw') {
      const l=d.draft;
      if(l.kind==='pencil') {
        const q=point(dx,dy);if(distance(q,l.points.at(-1))*s>=2)l.points.push(q);
      } else if(isStroke(l)) {
        if(e.shiftKey) {
          const angle=Math.round(Math.atan2(dy,dx)*4/Math.PI)*Math.PI/4,length=Math.hypot(dx,dy);
          dx=round(length*Math.cos(angle));dy=round(length*Math.sin(angle));
        }
        l.w=dx;l.h=dy;
      } else {
        if(e.shiftKey) {const side=Math.max(Math.abs(dx),Math.abs(dy));dx=dx<0?-side:side;dy=dy<0?-side:side;}
        [l.x,l.y,l.w,l.h]=box(d.x,d.y,dx,dy);
      }
    }
    d.dx=dx;d.dy=dy;schedule();
  }
  listen(el,'pointermove',e=>{
    touchMove(e);
    hoverWorld=world(e);
    if(alt&&selected.length&&!drag)schedule();
    updateDrag(e);
  });
  function finish(e) {
    if(drag?.pid!==e.pointerId)return;
    updateDrag(e);
    const d=drag,l=preview.get(d.id);drag=null;preview.clear();schedule();
    if(d.kind==='move') {
      if(d.copy)obj.paste(d.copy,d.dx,d.dy);
      else obj.commit(obj.move(d.ids,d.dx,d.dy));
      send('drag',{x:0,y:0});
    }
    if(d.kind==='resize'&&l) {
      const before=layer(d.id);
      obj.commit(['x','y','w','h','size','points'].filter(k=>l[k]!==before[k]).map(k=>field(l.id,k,l[k])));
    }
    if(d.kind==='point'&&l&&(d.dx||d.dy))obj.commit([field(l.id,'points',l.points)]);
    if(d.kind==='marquee') {
      if(Math.hypot(d.dx,d.dy)*s<3){choose(d.id,e.shiftKey);return;}
      const [x,y,bw,bh]=d.area,ids=new Set(d.base);
      for(const id of kids(d.id)) {
        if(!unlocked(id))continue;
        const [a,b,r,t]=bounds(id);
        if(a<x+bw&&b<y+bh&&a+r>x&&b+t>y)ids.add(id);
      }
      select([...ids]);
    }
    if(d.kind==='draw') {
      const l=d.draft;
      if(l.kind==='pencil') {pen=l;finishPen();return;}
      if(Math.hypot(l.w,l.h)*s<3){l.w=120;l.h=isStroke(l)?0:100;}
      if(!isStroke(l)){l.w=Math.max(1,l.w);l.h=Math.max(1,l.h);}
      add(l);
    }
  }
  listen(el,'pointerup',e=>{
    fingers.delete(e.pointerId);
    if(pending?.pointerId===e.pointerId) {
      const pTap=pending;pending=null;
      if(mode==='text') {
        pendingTouchEdit={kind:'text-tool',p:world(pTap)};
        lastTap=null;
      } else if(mode==='select') {
        const now=Date.now(),p=world(pTap),id=pick(p,s),l=layer(id);
        const isDouble=lastTap&&now-lastTap.t<400&&Math.hypot(pTap.offsetX-lastTap.x,pTap.offsetY-lastTap.y)<36;
        if(isDouble&&l?.kind==='text'&&unlocked(id)) {
          pendingTouchEdit={kind:'edit',id};
          lastTap=null;
        } else if(isDouble&&editable(l)) {
          select([id]);tool('node');
          lastTap=null;
        } else {
          begin(pTap);
          lastTap={t:now,x:pTap.offsetX,y:pTap.offsetY,id};
        }
      } else {
        lastTap=null;
        begin(pTap);
      }
    }
    finish(e);
    if(e.pointerType==='touch'&&!fingers.size&&tap) {
      const done=tap;tap=null;
      if(!done.moved&&Date.now()-done.t<320&&(done.max===2||done.max===3)) {
        if(done.view){tx=done.view.tx;ty=done.view.ty;s=done.view.s;auto=done.view.auto;schedule();}
        send(done.max===2?'undo':'redo');
      }
    }
  });
  listen(el,'touchend',runTouchEdit,{passive:false});
  listen(el,'click',runTouchEdit);
  function discardDrag(){drag=null;preview.clear();send('drag',{x:0,y:0});schedule();}
  function cancel(){discardDrag();tool('select');}
  listen(el,'pointercancel',e=>{
    fingers.delete(e.pointerId);
    tap=null;pendingTouchEdit=null;
    if(pending?.pointerId===e.pointerId)pending=null;
    if(drag?.pid===e.pointerId)cancel();
  });
  listen(el,'dblclick',e=>{
    if(mode!=='select')return;
    const id=pick(world(e),s),l=layer(id);if(!l)return;
    select([id]);if(l.kind==='text')editText(id);else if(editable(l))tool('node');
  });
  listen(el,'wheel',e=>{
    e.preventDefault();
    if(e.ctrlKey)zoom(Math.exp(-e.deltaY*.012),e.offsetX,e.offsetY);
    else {tx-=e.deltaX;ty-=e.deltaY;auto=false;schedule();}
  },{passive:false});
  listen(root,'dragstart',e=>{const row=e.target.closest('.Row');if(row){dropId=+row.dataset.id;e.dataTransfer.setData('text/plain',row.innerText);}});
  listen(root,'dragover',e=>{if(dropId&&e.target.closest('.Layers,.Stage'))e.preventDefault();});
  listen(root,'dragend',()=>dropId=null);
  listen(root,'drop',e=>{
    if(!dropId)return;e.preventDefault();const row=e.target.closest('.Row');
    const target=row?layer(+row.dataset.id):null;
    obj.reparent(dropId,target?(container(target)?target.id:target.parent):0);dropId=null;
  });
  listen(root,'click',e=>{
    const b=e.target.closest('button');if(!b)return;
    const {command,panel,tool:name,bots}=b.dataset;
    if(panel)root.dataset.open=root.dataset.open===panel?'':panel;
    if(b.closest('.Row')&&b.classList.contains('label')) {
      choose(+b.closest('.Row').dataset.id,e.shiftKey||e.metaKey||e.ctrlKey);delete root.dataset.open;
    }
    if(name)tool(name);
    if(command==='fit')fit();
    if(command==='minus'||command==='plus')zoom(command==='plus'?1.25:.8);
    if(command==='export')scene.download(selected);
    if(command==='export-svg')scene.downloadSvg(selected);
    if(command==='activity')room.toggle();
    if(bots!==undefined)room.bots(+bots);
    if(command)obj.command(command);
  });
  for(const kind of ['copy','cut'])listen(window,kind,e=>{
    if(textTarget(e.target)||!selected.length)return;
    const items=obj.snapshot();if(!items.length)return;
    e.preventDefault();e.clipboardData.setData('text/plain','Sigma/1 '+JSON.stringify(items));
    if(kind==='cut')obj.command('delete');
  });
  listen(window,'paste',e=>{
    if(textTarget(e.target))return;
    const text=e.clipboardData.getData('text/plain');if(!text)return;
    e.preventDefault();
    if(text.startsWith('Sigma/1 ')) {
      try{obj.paste(JSON.parse(text.slice(8)));}catch{}return;
    }
    if(text.startsWith('Kajo/1 ')) {
      try{obj.paste(JSON.parse(text.slice(7)));}catch{}return;
    }
    const l=draftAt({x:(w/2-tx)/s,y:(h/2-ty)/s},'text');
    l.text=text;obj.commit([create(l)],[l.id]);
  });
  listen(window,'keydown',e=>{
    if(!room||e.isComposing)return;
    const key=e.key.toLowerCase(),cmd=e.metaKey||e.ctrlKey;
    if(cmd&&['+','=','-','0'].includes(key)) {e.preventDefault();zoom(key==='0'?1/s:key==='-'?.8:1.25);return;}
    if(textTarget(e.target))return;
    if(cmd) {
      if(!['z','a','d','g'].includes(key))return;
      e.preventDefault();
      if(key==='z')send(e.shiftKey?'redo':'undo');
      if(key==='d')obj.command('duplicate');
      if(key==='g')obj.command(e.shiftKey?'ungroup':'group');
      if(key==='a')select(kids(layer(selected[0])?.parent||0).filter(unlocked));
      return;
    }
    if(e.key==='Alt'){if(!alt){alt=true;if(selected.length)schedule();}return;}
    if(key==='escape') {
      delete root.dataset.open;
      if(!root.querySelector('.Activity').hidden)room.toggle();
      else if(drag||mode!=='select')cancel();else select([]);
      return;
    }
    if(drag)return;
    if(key===' '){e.preventDefault();space=true;el.style.cursor='grab';return;}
    if(e.shiftKey&&['Digit1','Digit2'].includes(e.code)){e.preventDefault();fit(e.code==='Digit2');return;}
    if(shortcuts[key]){tool(e.shiftKey&&key==='l'?'arrow':e.shiftKey&&key==='p'?'pencil':shortcuts[key]);return;}
    const l=layer(selected[0]);
    if(key==='enter') {
      e.preventDefault();if(pen)finishPen();else if(l?.kind==='text')editText(l.id);else if(editable(l))tool(mode==='node'?'select':'node');return;
    }
    const delta=directions[e.key],remove=['backspace','delete'].includes(key);
    if(!delta&&!remove)return;e.preventDefault();
    const n=e.shiftKey?10:1,dx=(delta?.[0]||0)*n,dy=(delta?.[1]||0)*n;
    if(mode==='node'&&node>=0&&editable(l)) {
      const pts=anchors(l);
      if(remove){if(pts.length<3||l.kind==='node')return;pts.splice(node,1);node=-1;}
      else translatePoint(pts[node],dx,dy);
      obj.commit([field(l.id,'points',pts)]);
    } else if(remove)obj.command('delete');else obj.commit(obj.move(obj.active(),dx,dy));
  });
  listen(window,'keyup',e=>{
    if(e.key===' '){space=false;el.style.cursor=mode==='hand'?'grab':'default';}
    if(e.key==='Alt'){alt=false;schedule();}
  });
  listen(window,'blur',()=>{space=false;alt=false;schedule();});
  listen(root,'compositionstart',()=>composing=true);
  listen(root,'compositionend',()=>composing=false);
  const isField=t=>t instanceof HTMLElement&&t.matches('input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=reset],[type=file],[type=color]),textarea,[contenteditable=""],[contenteditable="true"]');
  const clearIosUndo=()=>{
    if(isField(document.activeElement))return;
    const f=document.createElement('iframe');
    f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.src='about:blank';
    f.style.cssText='position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(f);void f.contentDocument;f.remove();
  };
  listen(document,'focusout',e=>{if(!isField(e.target))return;setTimeout(clearIosUndo,0);setTimeout(clearIosUndo,350);});
  listen(document,'close',e=>{if(e.target instanceof HTMLDialogElement)clearIosUndo();},true);
  listen(document,'visibilitychange',()=>{
    const ae=document.activeElement;
    if(document.hidden&&isField(ae)&&!(ae.value??ae.textContent))ae.blur();
    clearIosUndo();
  });
  listen(window,'pageshow',clearIosUndo);
  const observer=new ResizeObserver(resize);observer.observe(el);
  if(window.visualViewport)listen(window.visualViewport,'resize',()=>{if(typing)placeText();});
  listen(matchMedia('(prefers-color-scheme: dark)'),'change',schedule);
  function patch(data) {
    const old=data.layers.map(l=>scene.layers.get(l.id));
    for(const l of data.layers)scene.update(l);
    for(const stack of data.stacks)scene.children.set(stack.parent,stack.ids);
    for(const [i,l] of data.layers.entries()) {
      room?.log(l,old[i]);
      if(typing?.id===l.id&&!composing&&typing.el.value!==l.text)typing.el.value=l.text;
    }
    if(focused&&data.cursor.id) {
      const {t,top,direction}=focused;focused=null;
      if(document.activeElement===t) {
        t.setSelectionRange(data.cursor.start,data.cursor.end,direction);t.scrollTop=top;
      }
    }
    selected=data.selected;
    if(typing&&!visible(typing.id))typing.el.blur();
    schedule();
  }
  function resetScene(data) {
    scene.layers.clear();
    scene.children.clear();
    cursors.clear();
    for(const l of data.layers)scene.update(l);
    selected=data.selected;
    if(typing&&!visible(typing.id))typing.el.blur();
    schedule();
  }
  stages.set(el,{
    scene(data){
      patch(data);room=connect(root,send,signal,scene,onActor);resize();
      const clock=setInterval(()=>{
        if(el.width!==Math.round(w*devicePixelRatio))schedule();
        room.measure();
      },1000);
      signal.addEventListener('abort',()=>clearInterval(clock));
    },reset:resetScene,patch,
    outbox(data){room.outbox(data);}
  });
  send('ready');
  return ()=>{observer.disconnect();cancelAnimationFrame(frameId);stages.delete(el);typing?.el.remove();};
}

const deliver=key=>({el,data})=>stages.get(el)[key](JSON.parse(decode.decode(data)));
export const bridge={stage,scene:deliver('scene'),reset:deliver('reset'),patch:deliver('patch'),outbox:deliver('outbox')};
