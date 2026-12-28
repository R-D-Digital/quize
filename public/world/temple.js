import { THREE, paintGeo, mixHex } from './gfx.js';
import { BOARD_LIFT as UP } from './castle.js';
import { surf, ROCK, STONE, LEAF, PLAIN } from './surfaces.js';

// Säulen, Gesimse und Bewuchs gehen in das gemeinsame Kulissen-Mesh ein.
export function addTemple(list,b,plan,r) {
  const {wing,back,west,front,gates}=plan;
  const {stone,light,dark}=b.stone;
  const ivory=mixHex(light,'#ffe7ba',.4), gold='#efb64f';
  const jade=mixHex('#116968',b.accent,.27);
  const moss=mixHex(b.ground.base,'#528346',.44);
  function add(geo,x,y,z,c,lo=dark,kind=c===gold||c===b.accent?PLAIN:STONE,round=false) {
    list.push(surf(paintGeo(geo.translate(x,y,z),lo,c,r,{perFace:.035}),kind,round));
  }
  function slab(x,y,z,w,h,d,c,angle=0) {
    add(new THREE.BoxGeometry(w,h,d).rotateZ(angle),x,y,z,c);
  }
  function vines(x,y,z,width,count) {
    for(let i=0;i<count;i++) {
      const u=x+r.range(-.45,.45)*width, n=r.pick([2,3,4,6]);
      for(let j=0;j<n;j++) {
        const f=1-j/n;
        add(new THREE.OctahedronGeometry(.42).scale(f,.95,.48).rotateZ(r.range(-.5,.5)),
          u+.14*Math.sin(j),y-.42*j,z,r.pick([moss,b.leaf[1]]),mixHex(moss,b.leaf[0],.6),LEAF);
      }
    }
  }
  function column(x,z,h,intact=true) {
    slab(x,.4,z,2.4,.8,2.4,stone);
    slab(x,.93,z,2.1,.29,2.1,ivory);
    const n=Math.max(1,Math.round((h-1)/2.1)), dy=(h-1)/n;
    for(let i=0;i<n;i++) {
      const rad=1-.18*i/n;
      add(new THREE.CylinderGeometry(rad-.18/n,rad,dy-.03,14),x,1+(i+.5)*dy,z,ivory,stone,STONE,true);
    }
    for(const y of [1.32,h-.32]) {
      add(new THREE.CylinderGeometry(1.02,1.02,.37,10),x,y,z,jade);
      add(new THREE.CylinderGeometry(1.05,1.05,.11,10),x,y+.2,z,gold);
    }
    if(intact) {
      slab(x,h+.18,z,2.18,.45,2.18,ivory);
      slab(x,h+.54,z,2.54,.34,2.54,stone);
      slab(x,h-.63,z+.99,.84,.84,.22,gold,Math.PI/4);
      slab(x,h-.63,z+1.14,.52,.52,.15,b.accent,Math.PI/4);
      vines(x,h+.64,z+1.32,2.4,3);
    } else {
      slab(x,h+.05,z,1.48,.36,1.5,stone,.15);
    }
  }
  // Gestufter Schrein und Sonnenscheibe über der Fragetafel.
  for(let i=0;i<5;i++) {
    slab(0,UP+10.47+i*.88,-23,18-i*2.7,.92,4.2, i%2?stone:ivory);
    slab(0,UP+10.94+i*.88,-23,18.3-i*2.7,.17,4.47,i%2?gold:jade);
  }
  for(let j=0;j<12;j++) {
    const a=j*Math.PI/6;
    slab(2.18*Math.sin(a),UP+13.57+2.18*Math.cos(a),-20.39,.53,.53,.34,gold,Math.PI/4-a);
  }
  add(new THREE.CylinderGeometry(1.97,1.97,.56,16).rotateX(Math.PI/2),0,UP+13.57,-20.3,jade);
  add(new THREE.TorusGeometry(1.68,.17,5,16),0,UP+13.57,-19.94,gold);
  slab(0,UP+13.57,-19.91,1.71,1.71,.28,gold,Math.PI/4);
  add(new THREE.OctahedronGeometry(1.05),0,UP+13.57,-19.64,b.accent,jade);
  for(const s of [-1,1]) {
    column(s*7.42,-20.5,11.38+UP);
    column(s*19.98,-17.35,9.3);
    slab(s*13.47,8.94,-front-1,13.9,1.1,2.42,ivory);
    slab(s*13.47,9.54,-front-1,14.2,.23,2.59,jade);
    slab(s*13.47,9.73,-front-1,14.3,.14,2.64,gold);
    vines(s*13.47,9.8,-front+.4,12,10);
    // Abgebrochene Säulenreihen neben den Seitengängen.
    const edge=s<0?wing.left:wing.right;
    if (s>0 || !plan.image) {
      for (const z of [-12.7,-8.4,-4.4]) column(s*(west+.24),z,8.6);
      slab(s*(west+.24),9.64,-10.65,2.36,.74,14.4,ivory);
      slab(s*(west+.24),10.09,-10.65,2.48,.21,14.5,jade);
      slab(s*(west+.24),10.24,-10.65,2.6,.12,14.6,gold);
      for(const z of [-14.7,-10.6,-6.6]) {
        for(let i=0;i<5;i++) {
          const y=9.96-i*.38;
          add(new THREE.OctahedronGeometry(.47).scale(.7,1,.9),s*(west-1.08),y,z+.15*Math.sin(i),moss,mixHex(moss,b.leaf[0],.6),LEAF);
        }
      }
    }
    column(s*(west+.55),10.8,9.5);
    column(edge+s*1.1,wing.z+.93,7.65);
    column(edge+s*1.1,back,6.43,false);
    const span=west-Math.abs(edge);
    slab((edge+s*west)/2,1.05,15.8,span,2.12,8.6,stone);
    for(let j=0;j<12;j++) {
      const x=edge+s*r.range(1,span),z=r.range(12,19);
      add(new THREE.IcosahedronGeometry(r.range(.6,1.4),1),x,2.45,z,r.pick([moss,stone,light]),dark,ROCK);
    }
  }
  if (!gates[3]) {
    for(const x of [-8,-3,2,7]) column(x,back+1.1,x===7?4.7:7.95,x!==7);
    slab(-3,9,back+1.1,12.6,.9,2.4,ivory);
    slab(-3,9.55,back+1.1,12.9,.26,2.56,jade);
  }
}
