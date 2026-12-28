import { BOARD_LIFT as UP } from './castle.js';
import { THREE, paintGeo, mixHex, jitter } from './gfx.js';
import { surf, ROCK, WOOD, CLOTH } from './surfaces.js';

// Dieselbe Kontur für Felswand, Bewuchs, Kamera und Laufgrenze.
export function canyonWidth(plan,z) {
  const {start,end,half}=plan.taper;
  return plan.west-(plan.west-half)*THREE.MathUtils.clamp((z-start)/(end-start),0,1);
}

export function addCanyon(list,b,plan,r,board) {
  const {rock,ground}=b;
  const wood='#94602f', rope='#deb059';
  const shade=mixHex(rock.dark,'#281727',.34);
  const add=(g,x,y,z,lo,hi,kind=ROCK)=>list.push(surf(paintGeo(g.translate(x,y,z),lo,hi,r,{perFace:.05}),kind));
  function crag(x,z,rx,rz,h) {
    const tilt=r.range(-.13,.13), yaw=r.range(-.26,.26), seed=r()*40;
    const layer=(start,finish,base,top,lo,hi)=>{
      // Gebrochene Kanten statt glatter Säulen: Punkte an derselben Stelle wandern gemeinsam, es bleibt dicht.
      const tall=finish-start>1.5;
      const g=new THREE.CylinderGeometry(top,base,finish-start,tall?11:9,tall?4:1).rotateY(yaw).scale(rx,1,rz);
      jitter(g,tall?Math.min(1.5,rx*.42):.5,seed);
      const pos=g.attributes.position;
      for(let j=0;j<pos.count;j++) pos.setY(j,pos.getY(j)+tilt*pos.getX(j));
      g.computeVertexNormals();
      add(g,x,(start+finish)/2,z,lo,hi);
    };
    const seam=h*r.range(.38,.66);
    layer(-1,seam,1,.87,shade,rock.base);
    if(h>8) {
      layer(seam*.57,seam*.57+.17,.94,.935,shade,rock.dark);
      layer(seam+.24*(h-seam),seam+.24*(h-seam)+.16,.88,.875,shade,rock.base);
    }
    layer(seam-.06,seam+.21,.88,.89,rock.dark,rock.base);
    layer(seam+.19,h,.91,.72,rock.dark,mixHex(rock.base,b.stone.light,.26));
    layer(h-.06,h+.35,.77,.68,ground.dark,rock.top);
  }
  function beam(x,y,z,w,h,d,c,angle=0) {
    add(new THREE.BoxGeometry(w,h,d).rotateZ(angle),x,y,z,mixHex(c,'#3b2020',.45),c,WOOD);
  }
  for(const s of [-1,1]) {
    // Die Felsen liegen hinter den geschlossenen Tornischen.
    for(let i=0;i<6;i++) {
      const x=6.9+i*3.4;
      crag(s*x,-22.6,3.8,4.2,r.range(8.7,12.4)+i*.96);
      crag(s*(x+1.3),-29,5.2,5.2,r.range(13,19)+i*.92);
    }
    for(let i=0;i<8;i++) {
      const z=-16+i*3.6;
      const near=z<-5 && !(s<0 && plan.image);
      crag(s*(near?23.6:26.3),z,near?3.9:4.7,4.4,r.range(9.4,16)-i*.34);
      if (near) crag(s*21.35,z,1.8,2.1,r.range(2,4.7));
    }
    if(s<0 && plan.image) crag(-24,-10,3.9,8,11);
    for(let i=0;i<=6;i++) {
      const z=10+i*1.72;
      crag(s*(canyonWidth(plan,z)+2.4),z,2.65,2.2,r.range(4.5,8));
    }
    for(let x=1;x<plan.taper.half+5;x+=3.8) crag(s*x,25,4,3.8,r.range(7,11));
    crag(s*16,-21,3.2,3.4,14.4);
    // Verankerte Brückenköpfe auf beiden Felsplateaus.
    for(const z of [-19.8,-22.2]) {
      beam(s*15.65,14.82,z,.52,3.9,.52,wood);
      for(const y of [15.15,16.45]) beam(s*15.65,y,z,.61,.22,.61,rope);
    }
    beam(s*15.65,16.84,-21,.64,.41,3.36,wood);
    const {start,end,half}=plan.taper;
    const slope=Math.atan2(s*(half-plan.west),end-start);
    add(new THREE.BoxGeometry(1.7,3.8,Math.hypot(end-start,plan.west-half)+1)
      .rotateY(slope),s*((half+plan.west)/2+1.6),1.6,(start+end)/2,shade,rock.base);
    if(board) {
      beam(s*5.25,4.55+UP/2,-19.94,.76,9.1+UP,.81,wood);
      beam(s*4.52,UP+7.44,-19.89,2.65,.42,.55,wood,s*Math.PI/4);
      for (const y of [1.5,UP+7.78,UP+8.5]) beam(s*5.25,y,-19.94,.89,.24,.92,rope);
    }
  }
  if(board) beam(0,UP+8.62,-19.9,12.4,.58,.9,wood);

  // Eine durchhängende Hängebrücke hinter der Fragetafel. Der Laufweg
  // bleibt auf dem Talboden, Brücke und Seile teilen den Fels-Puffer.
  const height=x=>13.85+.0054*x*x; // hängt über dem Tafelbalken, Enden an den Brückenköpfen
  for(let i=-16;i<=16;i++) {
    const y=height(i), slope=Math.atan(.0108*i);
    beam(i,y,-21,.95,.27,2.65,r.pick([wood,'#bf7943','#834123']),slope);
    for(const z of [-19.8,-22.2]) {
      if(i%2===0) beam(i,y+.7,z,.14,1.95,.14,wood);
      for(const dy of [.13,1.48]) beam(i,y+dy,z,1.13,.105,.1,rope,slope);
    }
    if(i%4===0) {
      const c=i%8 ? '#ae3233' : mixHex(b.accent,'#138b91',.52);
      add(new THREE.CylinderGeometry(.61,.02,1.45,4),i,y-.82,-19.8,mixHex(c,shade,.3),c,CLOTH);
    }
  }
}
