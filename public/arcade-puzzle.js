'use strict';
// Spielfeld und Ablage teilen sich ein Koordinatensystem in CSS-Pixeln.
function playPuzzle(pad,label,g,submit) {
  const HINT='Ziehen zum Einsetzen · Tippen zum Drehen';
  pad.classList.add('puzzle-play');
  const canvas=h('canvas',{'aria-label':'Teil zum Drehen antippen und ins Feld ziehen. Auch im Feld dreht Antippen. Zum Herausnehmen wieder hinausziehen.'});
  const ctx=canvas.getContext('2d');
  const undo=h('button',{type:'button',onclick:()=>{
    if(!active() || drag) return;
    if(error){ send(); return; }
    drag=null;
    const last=history.pop();
    if(last){ selected=last.i; moves[selected]=last.move; rotations[selected]=last.r; anchors[selected]=last.anchor; loose=last.loose; }
    paint();
  }},'↶ Zurück');
  // Dreht das gewählte Teil, beim Ziehen mit einem zweiten Finger auch das gezogene (siehe pad.onpointerdown)
  const turn=h('button.turn',{type:'button',onclick:()=>{ if(active() && !drag && !error) rotate(selected); }},'↻ Drehen');
  const reset=h('button',{type:'button','aria-label':'Dieses Feld neu anfangen',onclick:()=>{ if(active() && !drag && !error) clear(); }},'⟲ Neu');
  const notice=h('small',HINT);
  const tools=h('div.puzzle-tools',undo,turn,reset);
  pad.append(h('div.puzzle-stage',canvas),notice,tools);
  const colors=['#50e5cc','#ffb749','#aa94ff','#ff759b','#55baff','#c0ee68'];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  // Kurze Bewegungen: spin (Drehen), drop (Einsetzen), born (neues Feld), cheer (Punkte fürs gelöste Feld)
  const fx={};
  let running=false;
  function play(name,ms,data={}) {
    if(reduced.matches) return;
    fx[name]={...data,ms,start:performance.now()};
    if(running) return;
    running=true;
    requestAnimationFrame(function step(){
      for(const k in fx) if(performance.now()-fx[k].start>=fx[k].ms) delete fx[k];
      if(pad.isConnected) paint();
      running=pad.isConnected && Object.keys(fx).length>0;
      if(running) requestAnimationFrame(step);
    });
  }
  const at=name=>fx[name] ? Math.min(1,(performance.now()-fx[name].start)/fx[name].ms) : 1;
  const spring=p=>1+2.7*(p-1)**3+1.7*(p-1)**2;
  /** Um (x,y) drehen und skalieren, zeichnen, zurücksetzen */
  function around(x,y,turn,zoom,paintIt) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(turn); ctx.scale(zoom,zoom); ctx.translate(-x,-y);
    paintIt();
    ctx.restore();
  }
  const spinAngle=i=>fx.spin?.i===i ? -Math.PI/2*fx.spin.dir*(1-at('spin'))**2 : 0;
  let board,moves,rotations,history,selected,drag,layout,waiting=false,error=false;
  let anchors; // Mitte jedes abgelegten Teils in Kästchen: darum dreht es sich, ohne zu wandern
  let loose;   // Teil, das auf dem Feld liegt, aber so noch nicht passt (Nummer oder null)
  const time=()=>serverTime()-g.start;
  const active=()=>pad.isConnected && !waiting && time()>=0 && time()<g.duration;
  function load(row) {
    g.row=row;
    board=row.current;
    clear();
  }
  /** Feld leeren: alle Teile zurück in die Ablage, wie am Anfang */
  function clear() {
    moves=board.pieces.map(()=>null);
    rotations=board.pieces.map(()=>0);
    anchors=board.pieces.map(()=>null);
    history=[]; selected=0; drag=loose=null; error=false;
    delete fx.spin; delete fx.drop;
    play('born',260+55*moves.length);
    paint();
  }
  pad.syncPlayer=row=>{ if(row.hits<=g.row.hits) return; play('cheer',850,{text:'+'+moves.length}); load(row); };
  function rect(x,y,w,h,r,color) {
    ctx.fillStyle=color;
    ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
  }
  function block(x,y,s,color) {
    const d=s*.055;
    rect(x+d,y+d,s-2*d,s-2*d,.17*s,color);
    rect(x+d,y+s*.68,s-2*d,s*.265,.12*s,'#090d302e');
    rect(x+s*.18,y+s*.14,s*.52,s*.085,s*.05,'#ffffff73');
  }
  const cells=i=>ArcadeRules.rotate(board.pieces[i],rotations[i]);
  function size(piece) {
    return [1+Math.max(...piece.map(p=>p[0])),1+Math.max(...piece.map(p=>p[1]))];
  }
  function owner(x,y) {
    return moves.findIndex((m,i)=>m && cells(i).some(([a,b])=>x===m[0]+a && y===m[1]+b));
  }
  const EDGE=22; // Rahmen um das Feld samt Abstand zur Ablage
  /** Beste Aufteilung für diese Fläche: Ablage daneben oder darunter, so dass Feld und Teile möglichst groß sind */
  function arrange(w,h) {
    let best=null;
    for(const wide of [false,true]) for(let cols=1;cols<=moves.length;cols++) {
      const rows=Math.ceil(moves.length/cols);
      for(let slot=Math.min(w/cols,h/rows,160);slot>=32;slot-=4) {
        const s=Math.min((w-EDGE-(wide?slot*cols:0))/board.width,(h-EDGE-(wide?0:slot*rows))/board.height,130);
        const score=Math.min(s,slot*.7)+s*.01;
        if(s>0 && (!best || score>best.score)) best={wide,cols,slot,s,score};
      }
    }
    return best || {wide:false,cols:moves.length,slot:w/moves.length,s:8};
  }
  function paint() {
    const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(devicePixelRatio,2);
    if(!w || !h) return;
    if(canvas.width!==Math.round(w*scale) || canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale); canvas.height=Math.round(h*scale);
    }
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,w,h);
    const {wide,cols,slot,s}=arrange(w,h), rows=Math.ceil(moves.length/cols);
    // Feld und Ablage stehen als Gruppe in der Mitte, direkt nebeneinander bzw. untereinander
    const fw=board.width*s+EDGE, fh=board.height*s+EDGE;
    const x0=(w-fw-(wide?slot*cols:0))/2, y0=(h-fh-(wide?0:slot*rows))/2;
    const left=x0+EDGE/2, top=y0+EDGE/2;
    const trayX=wide?x0+fw:(w-cols*slot)/2, trayY=wide?(h-rows*slot)/2:y0+fh;
    const slots=[];
    layout={left,top,s,slots,w,h};
    rect(left-10,top-10,s*board.width+20,s*board.height+20,17,'#a9b7ff'); // Rand, damit sich das Brett vom Hintergrund abhebt
    rect(left-7,top-7,s*board.width+14,s*board.height+14,14,'#080e28');
    for(let x=0;x<board.width;x++) for(let y=0;y<board.height;y++){
      rect(left+x*s+1,top+y*s+1,s-2,s-2,s*.14,'#3a4a86');
    }
    const draw=(i,x,y,unit,color)=>cells(i).forEach(([a,b])=>block(x+a*unit,y+b*unit,unit,color));
    moves.forEach((move,i)=>{
      if(move && !(drag?.moving && drag.i===i)) {
        const [a,b]=size(cells(i)), p=fx.drop?.i===i ? at('drop') : 1;
        around(left+(move[0]+a/2)*s,top+(move[1]+b/2)*s,spinAngle(i),1+.13*Math.sin(p*Math.PI)*(1-p),()=>draw(i,left+move[0]*s,top+move[1]*s,s,colors[i]));
      }
      const x=trayX+i%cols*slot;
      const y=trayY+Math.floor(i/cols)*slot;
      slots.push({x,y,slot});
      rect(x+3,y+3,slot-6,slot-6,slot*.16,i===selected&&!move?colors[i]:'#a9b7ff');
      rect(x+6,y+6,slot-12,slot-12,slot*.14,'#171e42');
      const [a,b]=size(cells(i)), unit=slot*.76/Math.max(a,b,2.7);
      const born=fx.born ? Math.max(0,Math.min(1,(performance.now()-fx.born.start-55*i)/260)) : 1;
      around(x+slot/2,y+slot/2,spinAngle(i),Math.max(.01,spring(born)),()=>{
        ctx.globalAlpha=move || loose===i || (drag?.moving && drag.i===i) ? .14 : 1;
        draw(i,x+(slot-a*unit)/2,y+(slot-b*unit)/2,unit,colors[i]);
      });
    });
    ctx.globalAlpha=1;
    if(loose!=null && !(drag?.moving && drag.i===loose)){ // liegt über dem Feld, heller Rand: passt noch nicht, Antippen dreht
      const i=loose, [a,b]=size(cells(i)), cx=left+anchors[i][0]*s, cy=top+anchors[i][1]*s;
      around(cx,cy,spinAngle(i),1,()=>{
        for(const [u,v] of cells(i)) rect(cx+(u-a/2)*s-4,cy+(v-b/2)*s-4,s+8,s+8,s*.2,'#fff');
        draw(i,cx-a*s/2,cy-b*s/2,s,colors[i]);
      });
      const badge=Math.max(13,s*.3);
      ctx.beginPath(); ctx.arc(cx,cy,badge,0,7); ctx.fillStyle='#101532'; ctx.fill();
      ctx.font='900 '+Math.round(badge*1.5)+'px system-ui'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillStyle='#ffe56b'; ctx.fillText('↻',cx,cy+1);
    }
    if(drag?.moving){
      const {i,x,y,spot}=drag,[a,b]=size(cells(i));
      const cx=spot?left+(spot[0]+a/2)*s:x, cy=spot?top+(spot[1]+b/2)*s:y;
      if(spot){
        for(const [u,v] of cells(i))
          rect(left+(spot[0]+u)*s,top+(spot[1]+v)*s,s,s,s*.16,'#cffff0');
      }
      ctx.globalAlpha=spot ? .93 : .68;
      around(cx,cy,spinAngle(i),1,()=>draw(i,cx-a*s/2,cy-b*s/2,s,spot?colors[i]:'#ff738c'));
      ctx.globalAlpha=1;
    }
    if(fx.cheer){
      const p=at('cheer'), cx=left+board.width*s/2, cy=top+board.height*s/2;
      ctx.globalAlpha=Math.min(1,(1-p)*2);
      for(let i=0;i<18;i++){
        const a=i*2.4, d=s*(.4+(1.3+i%3*.5)*Math.sqrt(p));
        around(cx+Math.cos(a)*d,cy+Math.sin(a)*d+s*p*p,a+p*8,1,()=>
          rect(cx+Math.cos(a)*d-s*.07,cy+Math.sin(a)*d+s*p*p-s*.05,s*.14,s*.1,2,colors[i%6]));
      }
      ctx.font='900 '+Math.round(s*1.15*spring(Math.min(1,p*3.5)))+'px system-ui';
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.lineWidth=s*.14; ctx.lineJoin='round'; ctx.strokeStyle='#080e28'; ctx.fillStyle='#ffe56b';
      ctx.strokeText(fx.cheer.text,cx,cy-s*.3*p); ctx.fillText(fx.cheer.text,cx,cy-s*.3*p);
      ctx.globalAlpha=1;
    }
    undo.disabled=waiting || (!history.length && !error);
    turn.disabled=reset.disabled=waiting || error;
    if(!history.length && rotations.every(r=>!r)) reset.disabled=true;
    undo.textContent=error?'Erneut senden':'↶ Zurück';
  }
  // An der nächsten freien Position einrasten, ohne die Drehung zu verändern.
  function snap(i,x,y,distance=1.65){
    const {left,top,s}=layout,[a,b]=size(cells(i));
    const u=(x-left)/s,v=(y-top)/s;
    if(u<-.25 || v<-.25 || u>board.width+.25 || v>board.height+.25) return null;
    let best=null;
    for(let j=0;j<=board.height-b;j++) for(let k=0;k<=board.width-a;k++){
      const d=Math.hypot(u-k-a/2,v-j-b/2);
      if(d>=distance || cells(i).some(([dx,dy])=>{const n=owner(k+dx,j+dy);return n!==-1 && n!==i;})) continue;
      distance=d; best=[k,j,rotations[i]];
    }
    return best;
  }
  async function send(){
    waiting=true; error=false; paint();
    const level=g.row.hits;
    try{
      const data=await submit(moves,level);
      if(!pad.isConnected) return;
      if(data.row?.hits>level) pad.syncPlayer(data.row);
      else if(g.row.hits===level) load(g.row);
    } catch {
      error=g.row.hits===level;
    } finally { waiting=false; paint(); }
  }
  function remember(i,r=rotations[i]){ history.push({i,move:moves[i],r,anchor:anchors[i],loose}); } // r = Drehung vor dem Ziehen (für „Zurück“)
  function place(i,spot,r){
    remember(i,r);
    moves[i]=spot;
    if(loose===i) loose=null;
    if(spot){ const [a,b]=size(cells(i)); anchors[i]=[spot[0]+a/2,spot[1]+b/2]; }
    if(spot) play('drop',240,{i});
    selected=spot?moves.indexOf(null):i;
    if(selected===-1) send();
    else paint();
  }
  /** Teil auf dem Feld ablegen, obwohl es so nicht passt: bleibt dort liegen und lässt sich weiterdrehen */
  function rest(i,x,y,r){
    const {left,top,s}=layout;
    remember(i,r);
    moves[i]=null; loose=selected=i;
    anchors[i]=[Math.max(.5,Math.min(board.width-.5,(x-left)/s)),Math.max(.5,Math.min(board.height-.5,(y-top)/s))];
    paint();
  }
  const onField=(x,y)=>{ const {left,top,s}=layout; return x>left-10 && y>top-10 && x<left+board.width*s+10 && y<top+board.height*s+10; };
  /** Eine Vierteldrehung. Auf dem Feld dreht sich das Teil an Ort und Stelle und rastet ein, sobald es passt */
  function rotate(i){
    if(moves[i] || loose===i){
      const {left,top,s}=layout;
      remember(i);
      rotations[i]=(rotations[i]+1)%4;
      moves[i]=null;
      const spot=snap(i,left+anchors[i][0]*s,top+anchors[i][1]*s,1.05);
      moves[i]=spot; loose=spot ? null : i; // der Drehpunkt bleibt, sonst wandert das Teil beim Weiterdrehen
      selected=spot ? moves.indexOf(null) : i;
      play('spin',165,{i,dir:1});
      if(selected===-1) return send();
    } else {
      rotations[i]=(rotations[i]+1)%4;
      play('spin',165,{i,dir:1});
    }
    paint();
  }
  function point(e){
    const r=canvas.getBoundingClientRect();
    return [e.clientX-r.left,e.clientY-r.top];
  }
  canvas.onpointerdown=e=>{
    if(!active() || drag || error || !layout || e.button!==0) return;
    const [x,y]=point(e), {slots,left,top,s}=layout;
    const slot=slots.findIndex(p=>x>=p.x && y>=p.y && x<p.x+p.slot && y<p.y+p.slot);
    const u=(x-left)/s, v=(y-top)/s;
    const onLoose=()=>{ const [a,b]=size(cells(loose)), [p,q]=anchors[loose];
      return cells(loose).some(([c,d])=>u>=p-a/2+c && u<p-a/2+c+1 && v>=q-b/2+d && v<q-b/2+d+1); };
    const i=slot>=0?slot:loose!=null && onLoose()?loose:owner(Math.floor(u),Math.floor(v));
    if(i<0){
      if(u<0 || v<0 || u>=board.width || v>=board.height) return;
      const spot=snap(selected,x,y);
      if(spot) place(selected,spot);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    selected=i;
    drag={i,id:e.pointerId,x0:x,y0:y,x,y,r:rotations[i],tray:slot>=0,lift:e.pointerType==='touch'?Math.min(46,s*.75):0};
    paint();
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return;
    let [x,y]=point(e);
    if(!drag.moving && Math.hypot(x-drag.x0,y-drag.y0)<(drag.lift?10:6)) return; // wackeliges Antippen dreht trotzdem
    y-=drag.lift; // über dem Finger statt darunter, sonst ist die Drehung nicht zu sehen
    Object.assign(drag,{moving:true,x,y,spot:snap(drag.i,x,y)});
    paint();
  };
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId || !active()) return;
    const {i,moving,r,tray,lift}=drag;
    let [x,y]=point(e);
    drag=null;
    if(!moving) return tray && (moves[i] || loose===i) ? place(i,null) : rotate(i); // in der Ablage antippen holt ein Teil zurück
    y-=lift;
    const spot=snap(i,x,y);
    if(spot) return place(i,spot,r);
    if(onField(x,y)) return rest(i,x,y,r);
    if(moves[i] || loose===i) return place(i,null,r); // vom Feld gezogen
    paint();
  };
  canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId) return;
    if(moves[drag.i] || loose===drag.i) rotations[drag.i]=drag.r;
    drag=null;
    paint();
  };
  // Am Computer: Mausrad oder R dreht, auch während des Ziehens
  const spin=()=>{ if(active() && !error) drag ? turnDragged(1) : rotate(selected); };
  let wheelAt=0;
  canvas.onwheel=e=>{ e.preventDefault(); if(performance.now()-wheelAt<140) return; wheelAt=performance.now(); spin(); };
  document.addEventListener('keydown',function key(e){
    if(!pad.isConnected) return document.removeEventListener('keydown',key);
    if(!e.repeat && !e.ctrlKey && !e.metaKey && (e.key==='r' || e.key==='R')) spin();
  });
  // Zweiter Finger beim Ziehen: irgendwo antippen dreht um 90°, beide Finger gegeneinander drehen dreht mit
  function turnDragged(steps){
    const {i,x,y}=drag;
    rotations[i]=(rotations[i]+steps+4)%4;
    Object.assign(drag,{moving:true,spot:snap(i,x,y)});
    play('spin',165,{i,dir:steps});
    paint();
  }
  const angle=e=>{ const [x,y]=point(e); return Math.atan2(y-drag.y,x-drag.x); };
  pad.onpointerdown=e=>{
    if(!drag || !active() || e.pointerId===drag.id || drag.second) return;
    e.preventDefault();
    drag.second={id:e.pointerId,angle:angle(e),turned:false};
  };
  pad.onpointermove=e=>{
    const two=drag?.second;
    if(!two || !active() || (e.pointerId!==two.id && e.pointerId!==drag.id)) return;
    if(e.pointerId===two.id) two.at=e;
    if(!two.at) return;
    let d=angle(two.at)-two.angle;
    d-=2*Math.PI*Math.round(d/(2*Math.PI));
    if(Math.abs(d)<Math.PI/4) return;
    const step=Math.sign(d);
    two.angle+=step*Math.PI/2;
    two.turned=true;
    turnDragged(step);
  };
  pad.onpointerup=pad.onpointercancel=e=>{
    const two=drag?.second;
    if(!two || e.pointerId!==two.id) return;
    drag.second=null;
    if(e.type==='pointerup' && !two.turned && active()) turnDragged(1);
  };
  let prev='';
  function tick(){
    if(!pad.isConnected) return;
    const t=time();
    const status=t<0?'Start in '+Math.ceil(-t/1000):t>=g.duration?'Zeit vorbei!':
      Math.ceil((g.duration-t)/1000)+' s · Feld '+(g.row.hits+1)+': +'+moves.length+' · ★ '+ArcadeRules.points('puzzle',g.row);
    if(prev!==status){label.textContent=status;prev=status;}
    if(t>=0 && canvas.hidden){canvas.hidden=tools.hidden=false;play('born',260+55*moves.length);paint();}
    if(t>=g.duration-10000) label.style.color='#ff997e';
    if(t>=g.duration){undo.disabled=turn.disabled=reset.disabled=true;return;}
    const hint=t<0?'Schau zur Anleitung auf dem Beamer':error?'Verbindung unterbrochen':waiting?'Fläche gefüllt!':
      drag?.moving ? (drag.spot?'Passt! Zum Einsetzen loslassen':onField(drag.x,drag.y)?'Verschieben oder drehen':'Ins Feld ziehen') :
      loose!=null?'Weißer Rand? Zum Drehen antippen':HINT;
    if(notice.textContent!==hint) notice.textContent=hint;
    if(!canvas.hidden && (layout?.w!==canvas.clientWidth || layout?.h!==canvas.clientHeight)){
      paint();
    }
    setTimeout(tick,100);
  }
  canvas.hidden=tools.hidden=time()<0;
  load(g.row); tick();
}
