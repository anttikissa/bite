const alphabet='0123456789abcdefghjkmnpqrstvwxyz';
const clientId=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>alphabet[b%32]).join('');

function fmtBytes(n) {
  if(n<1024)return n+' B';
  if(n<1024*1024)return (n/1024).toFixed(1)+' KB';
  if(n<1024*1024*1024)return (n/(1024*1024)).toFixed(1)+' MB';
  return (n/(1024*1024*1024)).toFixed(2)+' GB';
}
function fmtMemKb(kb) {
  if(!kb)return '--';
  if(kb<1024)return kb+' KB';
  return (kb/1024).toFixed(1)+' MB';
}
function fmtReset(secs) {
  if(!secs)return 'Off';
  const m=Math.floor(secs/60),s=secs%60;
  return m?m+'m '+(s<10?'0':'')+s+'s':s+'s';
}

function localRoom(signal,receive) {
  const key='Sigma:'+location.pathname+':'+(new URLSearchParams(location.search).get('room')||'poster');
  const events=new BroadcastChannel(key);
  events.onmessage=e=>receive([e.data]);
  const ready=new Promise((resolve,reject)=>{
    const request=indexedDB.open(key,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('edits',{keyPath:'rev'});
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
  signal.addEventListener('abort',()=>{events.close();ready.then(db=>db.close());});
  return async(base,form)=>{
    const db=await ready;
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('edits',form?'readwrite':'readonly');
      const table=tx.objectStore('edits'),req=table.getAll(IDBKeyRange.lowerBound(base,true));
      let added;
      req.onsuccess=()=>{
        if(form&&!req.result.length) {
          added={...form,rev:base+1};table.add(added);
        }
      };
      tx.onabort=()=>reject(tx.error);
      tx.oncomplete=()=>{
        if(added)events.postMessage(added);
        resolve(added?[added]:req.result);
      };
    });
  };
}

export function connect(root,send,signal,scene,onActor) {
  const panel=root.querySelector('.Activity'),list=panel.querySelector('ol');
  const status=panel.querySelector('.connection'),stats=panel.querySelector('output');
  const statsBox=root.querySelector('.ServerStats');
  const local=document.documentElement.hasAttribute('data-preview');
  const client=clientId(),api='/api/sigma',buffer=new Map();
  const label=local?'Local preview · same browser':'Shared project';
  let rev=0, epoch=0, pending, busy=false, timer, retry, statsTimer, count=0, tick=0;
  let initial=true, needSnap=!local;
  let actor='You', changed=0, last=performance.now(), elapsed=0, paints=0;
  const entries=[];
  function log(l,old) {
    let description='';
    const frame=scene.layer(scene.ancestor(l.parent,p=>p.kind==='frame'));
    const where=l.name+' #'+l.id+(frame?' in '+frame.name:'');
    if(!old)description='Created '+where;
    else if(l.deleted!==old.deleted)description=(l.deleted?'Deleted ':'Restored ')+where;
    else if(l.text!==old.text)description='Changed "'+old.text+'" to "'+l.text+'" on '+where;
    else if(l.parent!==old.parent)description='Moved '+where+' to '+(scene.layer(l.parent)?.name||'the canvas');
    else if(l.points.length&&JSON.stringify(l.points)!==JSON.stringify(old.points))description='Edited points on '+where;
    else for(const k of Object.keys(old)) {
      if(k==='points'||old[k]===l[k])continue;
      description='Changed '+k+' from '+old[k]+' to '+l[k]+' on '+where;
      break;
    }
    if(!description)return;
    entries.push([actor,description]);
    if(entries.length>100)entries.shift();
    if(!panel.hidden)append(actor,description);
  }
  function append(who,what) {
    const follow=list.scrollHeight-list.clientHeight-list.scrollTop<2;
    const li=document.createElement('li'),author=document.createElement('strong');
    author.textContent=who;li.append(author,what);list.append(li);
    if(follow) {
      while(list.childElementCount>100)list.firstChild.remove();
      list.scrollTop=list.scrollHeight;
    }
  }
  function toggle() {
    panel.hidden=!panel.hidden;
    if(!panel.hidden) {list.replaceChildren();for(const e of entries)append(...e);}
  }
  async function json(url,body) {
    const response=await fetch(url,body?{signal,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{signal});
    if(!response.ok) {
      const err=new Error('HTTP '+response.status);
      err.status=response.status;
      throw err;
    }
    return response.json();
  }
  const exchange=local?localRoom(signal,receive):(base,form)=>form?json(api,form):json(api+'/after/'+base);
  function receive(records) {
    for(const record of records)if(record.rev>rev)buffer.set(record.rev,record);
    pump();
  }
  function syncSnapshot() {
    if(busy||signal.aborted||retry||local)return;
    busy=true;
    json(api+'/state').then(snap=>{
      needSnap=false;initial=false;
      const wasReset=epoch&&snap.epoch!==epoch;
      epoch=snap.epoch;rev=snap.rev;buffer.clear();
      status.textContent=label;
      waiting=true;
      if(wasReset) {
        entries.push(['Server','Reset studio to clean baseline']);
        if(entries.length>100)entries.shift();
        if(!panel.hidden)append('Server','Reset studio to clean baseline');
      }
      send('reset',{layers:snap.layers});
    }).catch(err=>{
      if(signal.aborted)return;
      status.textContent='Retrying: '+err.message;
      busy=false;retry=setTimeout(()=>{retry=0;pump();},1200);
    });
  }
  function pump() {
    if(busy||signal.aborted||retry)return;
    if(needSnap) {syncSnapshot();return;}
    const next=buffer.get(rev+1);
    if(next) {
      busy=true;waiting=true;buffer.delete(++rev);changed++;
      if(next.client===client)send('ack',{id:next.serial});
      else {
        actor=next.client.startsWith('Bot ')?next.client.split(':')[0]:'Editor '+next.client.slice(0,4);
        onActor?.(actor,next.changes);
        send('remote',{changes:next.changes});
      }
      return;
    }
    if(!initial&&!buffer.size&&!pending)return;
    busy=true;
    const form=!initial&&!buffer.size&&pending?{...pending,base:rev,client}:null;
    exchange(rev,form).then(records=>{
      initial=false;busy=false;status.textContent=label;receive(records);
    }).catch(err=>{
      if(signal.aborted)return;
      if(!local&&(err.status===409||err.status===410)) {
        needSnap=true;busy=false;syncSnapshot();return;
      }
      status.textContent='Retrying: '+err.message;
      busy=false;retry=setTimeout(()=>{retry=0;pump();},1200);
    });
  }
  let waiting=false;
  function outbox(batch) {
    pending=batch;
    if(waiting){waiting=false;busy=false;actor='You';}
    queueMicrotask(pump);
  }
  function setCount(n) {
    count=n;
    for(const b of panel.querySelectorAll('[data-bots]'))b.classList.toggle('active',+b.dataset.bots===n);
  }
  async function bots(n) {
    if(!local) {setCount((await json(api+'/bots',n===undefined?undefined:{count:n})).count);return;}
    clearInterval(timer);setCount(n||0);
    if(!count)return;
    timer=setInterval(()=>{
      const id=tick%count;
      actor='Bot '+(id+1);send('bot',{id,x:1+Math.floor(tick++/count)});
      queueMicrotask(()=>actor='You');
    },1000/count);
  }
  function setStatsOpen(open) {
    if(!statsBox)return;
    statsBox.classList.toggle('open',open);
    const pill=statsBox.querySelector('.pill');
    if(pill)pill.setAttribute('aria-expanded',open?'true':'false');
  }
  if(statsBox) {
    const pill=statsBox.querySelector('.pill');
    pill?.addEventListener('click',e=>{
      e.stopPropagation();
      setStatsOpen(!statsBox.classList.contains('open'));
    },{signal});
    document.addEventListener('pointerdown',e=>{
      if(statsBox.classList.contains('open')&&!statsBox.contains(e.target))setStatsOpen(false);
    },{signal});
    window.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&statsBox.classList.contains('open'))setStatsOpen(false);
    },{signal});
  }
  function updateStats(s) {
    if(!statsBox)return;
    const pill=statsBox.querySelector('.pill');
    const cpu=(s.cpu_tenths/10).toFixed(1)+'%';
    const mem=fmtMemKb(s.rss_kb);
    if(pill)pill.textContent=mem+' · '+cpu+' CPU';
    const set=(k,v)=>{const el=statsBox.querySelector('[data-stat="'+k+'"]');if(el)el.textContent=v;};
    set('mem',mem);
    set('cpu',cpu+' (1 core)');
    set('conns',String(s.active_conns)+' active');
    set('bytes',fmtBytes(s.bytes_in+s.bytes_out));
    set('rate',fmtBytes(s.bytes_per_sec)+'/s');
    set('activity',s.bots+' bots · '+s.changes_per_sec+'/s');
    set('reset',fmtReset(s.reset_in_secs));
  }
  async function pollStats() {
    if(local||signal.aborted||document.hidden)return;
    try{updateStats(await json(api+'/stats'));}catch{}
  }
  function measure() {
    const now=performance.now();
    stats.textContent='Revision '+rev+' · '+Math.round(changed*1000/(now-last))+' edits/s · '+(paints?(elapsed/paints).toFixed(1):'0')+' ms/draw';
    last=now;changed=paints=elapsed=0;
  }
  let events;
  if(!local) {
    events=new EventSource(api+'/events');
    events.onmessage=e=>{
      const msg=JSON.parse(e.data);
      if(msg&&msg.reset){needSnap=true;buffer.clear();pump();return;}
      receive([msg]);
    };
    events.onopen=()=>{if(!needSnap)initial=true;pump();};
    events.onerror=()=>status.textContent='Reconnecting...';
    statsTimer=setInterval(pollStats,2000);
    pollStats();
  } else if(statsBox) {
    statsBox.hidden=true;
  }
  signal.addEventListener('abort',()=>{clearInterval(timer);clearTimeout(retry);clearInterval(statsTimer);events?.close();});
  bots();pump();
  return {log,toggle,bots,outbox,measure,draw(ms){elapsed+=ms;paints++;}};
}
