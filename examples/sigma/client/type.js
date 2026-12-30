export function createType(invalidate) {
  const fonts=new Map();

  function family(l) {
    const tags=l.face==='Fraunces'?['liga']:['dlig','calt'];
    const name='Sigma'+l.face+tags.map(t=>Number(l[t])).join('');
    if(!fonts.has(name)) {
      const src=l.face==='Fraunces'?'fraunces.ttf':'inter.ttf';
      const featureSettings=tags.map(t=>`"${t}" ${Number(l[t])}`).join(', ');
      const face=new FontFace(name,`url(${src})`,{weight:'100 900',featureSettings});
      fonts.set(name,face.load().then(()=>{
        document.fonts.add(face);
        invalidate();
      }));
    }
    return name+', '+l.face;
  }

  function layout(c,l,draw) {
    c.font=`${l.weight} ${l.size}px ${family(l)}`;
    c.letterSpacing=l.tracking+'px';
    c.textBaseline='alphabetic';
    c.textAlign='left';
    if(draw) c.fillStyle=l.fill;
    const lines=l.text.split('\n');
    const metrics=lines.map(line=>c.measureText(line||' '));
    const width=l.w||metrics.reduce((w,m)=>Math.max(w,m.width),0);
    const align=l.align==='right'?1:l.align==='center'?.5:0;
    const thickness=l.size*.055;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(let i=0;i<lines.length;i++) {
      const m=metrics[i], x=(width-m.width)*align, y=l.size*(.84+i*l.leading/100);
      if(draw) c.fillText(lines[i],x,y);
      left=Math.min(left,x-m.actualBoundingBoxLeft);
      right=Math.max(right,x+m.actualBoundingBoxRight);
      top=Math.min(top,y-m.actualBoundingBoxAscent);
      bottom=Math.max(bottom,y+m.actualBoundingBoxDescent);
      if(!lines[i]) continue;
      function rule(at) {
        if(draw) c.fillRect(x,at,m.width,thickness);
        left=Math.min(left,x);
        right=Math.max(right,x+m.width);
        top=Math.min(top,at);
        bottom=Math.max(bottom,at+thickness);
      }
      if(l.underline) rule(y+l.size*.1);
      if(l.strike) rule(y-l.size*.32);
    }
    return [left-4,top-4,right-left+8,bottom-top+8];
  }

  return {
    bounds:(c,l)=>layout(c,l,false),
    paint:(c,l)=>layout(c,l,true),
    ready:()=>Promise.all(fonts.values())
  };
}
