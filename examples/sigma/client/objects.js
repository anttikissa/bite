import {union,container} from './scene.js';

export const field=(id,field,value)=>({id,field,value:typeof value==='object'?JSON.stringify(value):String(value)});
const newId=()=>{
  const [a,b]=crypto.getRandomValues(new Uint32Array(2));
  return (a&65535)*4294967296+b+1000;
};
export const make=(kind,parent,x,y,w,h)=>({id:newId(),kind,parent,x,y,w,h,points:[],closed:true,
  name:kind[0].toUpperCase()+kind.slice(1),fill:kind==='frame'?'#ffffff':kind==='text'?'#172b42':'#8c88ef',
  stroke:'#172b42',opacity:100,thickness:0,radius:0});
export const create=l=>field(l.id,'create',l);
export const xy=(id,x,y)=>[field(id,'x',x),field(id,'y',y)];

export function objects(scene,send,selected) {
  const {layer,kids,ancestor,origin,visible,unlocked,bounds}=scene;
  const roots=ids=>ids.filter(id=>!ancestor(layer(id).parent,p=>ids.includes(p.id)));
  const active=()=>roots(selected()).filter(unlocked);
  const commit=(changes,ids)=>{
    if(changes.length)send(ids?'create':'edit',{changes,ids});
  };
  function snapshot() {
    const result=[];
    function add(id,top) {
      const l=layer(id);
      if(l.deleted)return;
      result.push({...l,top,at:top?origin(id):undefined});
      for(const child of kids(id))add(child,false);
    }
    for(const id of active())add(id,true);
    return result;
  }
  function pasteOffset(items) {
    const frames=items.filter(l=>l.top);
    if(!frames.length||frames.some(l=>l.kind!=='frame'||l.parent))return 0;
    const [x,y,w,h]=union(frames.map(l=>[l.at.x,l.at.y,l.w,l.h]));
    let next=x+w+40;
    const row=kids(0).map(layer).filter(l=>l.kind==='frame'&&visible(l.id)&&l.y<y+h&&l.y+l.h>y);
    for(const l of row.sort((a,b)=>a.x-b.x)) {
      if(l.x>=next+w+40)break;
      next=Math.max(next,l.x+l.w+40);
    }
    return next-x;
  }
  function paste(items,dx=pasteOffset(items),dy=0) {
    const ids=[],changes=[],map=new Map();
    for(const item of items) {
      const {top,at,...l}=item;
      const original=l.id;l.id=newId();map.set(original,l.id);
      if(top) {
        if(!visible(l.parent))l.parent=0;
        const p=origin(l.parent);
        l.x=at.x-p.x+dx;l.y=at.y-p.y+dy;
        ids.push(l.id);
      } else l.parent=map.get(l.parent);
      changes.push(create(l));
    }
    commit(changes,ids);
  }
  function move(ids,dx,dy) {
    return ids.flatMap(id=>{
      const l=layer(id);
      return [...(dx?[field(id,'x',l.x+dx)]:[]),...(dy?[field(id,'y',l.y+dy)]:[])];
    });
  }
  function relocate(id,parent,base=origin(parent)) {
    const p=origin(id);
    return [field(id,'parent',parent),...xy(id,p.x-base.x,p.y-base.y)];
  }
  function reparent(id,parent) {
    if(!unlocked(id)||parent&&(!container(layer(parent))||!unlocked(parent))||ancestor(parent,l=>l.id===id))return;
    if(layer(id).parent!==parent)commit(relocate(id,parent));
  }
  function group(ids) {
    if(ids.length<2)return;
    const parent=ids.every(id=>layer(id).parent===layer(ids[0]).parent)?layer(ids[0]).parent:0;
    const [x,y,w,h]=union(ids.map(bounds)),p=origin(parent),g=make('group',parent,x-p.x,y-p.y,w,h);
    commit([create(g),...ids.flatMap(id=>relocate(id,g.id,{x,y}))],[g.id]);
  }
  function ungroup(id) {
    const l=layer(id);
    if(l?.kind!=='group')return;
    const ids=kids(id).filter(k=>!layer(k).deleted);
    commit([...ids.flatMap(k=>relocate(k,l.parent)),field(id,'deleted',true)],ids);
  }
  function align(ids,side) {
    const [x,y,w,h]=union(ids.map(bounds));
    commit(ids.flatMap(id=>{
      const [a,b,c,d]=bounds(id);
      const horizontal={left:x-a,center:x+w/2-a-c/2,right:x+w-a-c};
      const vertical={top:y-b,middle:y+h/2-b-d/2,bottom:y+h-b-d};
      return move([id],horizontal[side]||0,vertical[side]||0);
    }));
  }
  function command(name) {
    const ids=active();
    if(name==='delete')commit(ids.map(id=>field(id,'deleted',true)));
    if(name==='duplicate')paste(snapshot());
    if(name==='group')group(ids);
    if(name==='ungroup')ungroup(ids[0]);
    if(['left','center','right','top','middle','bottom'].includes(name))align(ids,name);
  }
  return {active,commit,snapshot,paste,move,command,reparent};
}
