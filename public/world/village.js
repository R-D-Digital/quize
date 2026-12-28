import { BOARD_LIFT as UP } from './castle.js';
import { THREE, paintGeo, merge, mixHex } from './gfx.js';
import { surf, surfaceUV, PLASTER, WOOD, STRAW, TILES, STONE, BRICK, CLOTH, PLAIN, GLASS } from './surfaces.js';

// Mühlendorf. Nur das Windrad ist beweglich und hat einen eigenen Zeichenaufruf. grow(x, z, s) pflanzt einen Obstbaum.
export function addVillage(group, scenery, material, b, plan, r, grow) {
  const oak='#8d5f3a', straw=mixHex('#d29844',b.rock.top,.19);
  const linen='#ffedbb', red='#a03222', shadow='#352135';
  const {west,back,taper,gates}=plan;
  const kinds={[oak]:WOOD,[shadow]:WOOD,[straw]:STRAW,[red]:TILES,[linen]:PLASTER,[b.stone.stone]:BRICK,[b.stone.light]:STONE,'#ffc251':GLASS,'#ecc459':PLAIN,[b.accent]:PLAIN};
  const batch=(geo,color,kind=kinds[color]??PLASTER,round=false)=>surf(paintGeo(geo,mixHex(color,shadow,kind===GLASS?.12:.4),color,r,{perFace:round?0:.035}),kind,round);
  function local(x,z,a=0) {
    function add(geo,u,y,v,c,kind,round) {
      scenery.push(batch(geo.translate(u,y,v).rotateY(a).translate(x,0,z),c,kind,round));
    }
    const box=(u,y,v,w,h,d,c,rot=0)=>add(new THREE.BoxGeometry(w,h,d).rotateZ(rot),u,y,v,c);
    return {box,add};
  }
  function cottage(x,z,a,w,roof) {
    const {box,add}=local(x,z,a);
    const wall=r.pick(['#ffe2a5','#ffc178','#fff3ce']);
    box(0,2.1,-3.4,w,5.3,6.8,wall);
    box(0,.35,-3.36,w+.24,1,7,b.stone.stone);
    for (let s of [-1,1]) {
      box(s*(w/2-.16),2.6,.1,.36,4.6,.44,oak);
      const u=s*w*.29;
      box(u,2.67,.16,1.66,1.98,.2,shadow);
      box(u,2.67,.3,1.32,1.66,.14,'#ffc251');
      box(u,2.67,.41,.13,1.82,.14,oak);
      box(u,2.88,.41,1.46,.13,.17,oak);
      box(u,1.63,.43,2.03,.22,.71,oak);
      for (let j=-1;j<=1;j++) add(new THREE.IcosahedronGeometry(.22,1),u+j*.49,1.91,.54,j?'#e0405a':'#ffc42b',PLAIN,true);
    }
    box(0,1.8,.14,1.94,3.8,.24,shadow);
    for(let i=-2;i<=2;i++) box(i*.34,1.69,.29,.315,3.38,.13,oak);
    box(.49,1.58,.44,.2,.2,.22,'#ecc459');
    box(0,4.42,.15,w,.38,.48,oak);
    for (let j=0;j<3;j++) {
      const f=1-j*.26;
      const tier=new THREE.CylinderGeometry(f-.32,f,1.48,4).rotateY(Math.PI/4)
        .scale((w+1.65)*Math.SQRT1_2,1,8.94*Math.SQRT1_2);
      add(tier,0,5.18+j*1.17,-3.4,roof);
    }
    // Trauf- und Giebelbretter fassen das Dach ein
    for (const s of [-1,1]) box(0,4.52,-3.4+s*(8.94/2+.02),w+1.7,.2,.16,oak);
    for (const s of [-1,1]) box(s*(w+1.67)/2,4.52,-3.4,.16,.2,8.94,oak);
    box(0,8.27,-3.4,(w+2)*.17,.72,1.56,oak);
    box(w*.32,7,-4.8,1,4,1.16,b.stone.stone);
    box(w*.32,9,-4.8,1.26,.41,1.42,b.stone.light);
  }
  for (const s of [-1,1]) {
    const edge=local(s*west,0,-s*Math.PI/2);
    if(s>0 || !plan.image) cottage(s*(west+.75),-10.4,-s*Math.PI/2,10.6,s<0?straw:red);
    else edge.box(9,3.7,-1,14,7.6,2,b.stone.stone);
    if(!gates[4-2*s]) cottage(s*(west+1),2,-s*Math.PI/2,11,straw);
    if(!gates[7]) cottage(s*13.8,-18.5,0,12,straw);
    grow(s*23,-17,1.24);
    grow(s*24,9,1.31);
    // Ein niedriger Lattenzaun folgt dem begehbaren Wiesenrand.
    const dx=west-taper.half, len=Math.hypot(dx,back-taper.start);
    const fence=local(s*(west+taper.half)/2,(back+taper.start)/2,-s*Math.atan2(dx,back-taper.start));
    for (const y of [.65,1.47]) fence.box(0,y,0,.2,.32,len+.65,oak);
    for(let j=0;j<=7;j++) fence.box(0,1,(j/7-.5)*len,.4,2.14,.42,oak);
    for(let j=0;j<4;j++) grow(s*(west+3-j*dx/4),11.7+j*2.7,r.range(.7,1.06));
    if(!gates[s>0?3:5]) cottage(s*5.45,back+1,Math.PI,10,s<0?red:straw);
    grow(s*7.7,-23,1.46);
  }
  // Tafel unter dem überstehenden Dach des Gemeindehauses.
  const hall=local(0,-20);
  for(const s of [-1,1]) {
    hall.box(s*5.24,4.75+UP/2,.2,.87,9.5+UP,1.1,oak);
    hall.box(s*5.24,.72,.2,1.37,1.52,1.6,b.stone.light);
    hall.box(s*3.13,UP+10.31,-1,7.53,.69,6.2,red,-s*.43);
    hall.box(s*3.13,UP+10.13,2.1,7.53,.43,.45,oak,-s*.43);
  }
  hall.box(0,UP+8.84,.5,13.4,.62,1.92,oak);
  hall.box(0,UP+10.16,1.2,2.18,2.18,.7,oak,Math.PI/4);
  hall.box(0,UP+10.16,1.65,1.56,1.56,.35,b.accent,Math.PI/4);
  const mill=local(-14.6,-25);
  mill.add(new THREE.CylinderGeometry(3,4.92,15,16),0,7.1,0,linen,PLASTER,true);
  mill.add(new THREE.CylinderGeometry(4.86,5.1,2.6,16),0,1.2,0,b.stone.stone,BRICK,true);
  for(const y of [10.5,14.4]) mill.add(new THREE.CylinderGeometry(3.83,3.87,.43,12),0,y,0,oak);
  mill.add(new THREE.ConeGeometry(4.44,5.5,12),0,17.33,0,red);
  const blades=[];
  for (let k=0;k<4;k++) {
    const arm=(x,y,w,h,d,z,c)=>blades.push(batch(new THREE.BoxGeometry(w,h,d).translate(x,y,z).rotateZ(k*Math.PI/2),c));
    arm(0,3.69,.26,7.38,.36,0,oak);
    blades.push(batch(new THREE.BoxGeometry(1.57,4.9,.12).translate(.88,4.9,.02).rotateZ(k*Math.PI/2),linen,CLOTH));
    for(let i=0;i<5;i++) arm(.82,2.51+i*1.19,1.84,.095,.15,.13,oak);
  }
  blades.push(batch(new THREE.CylinderGeometry(.69,.85,.82,8).rotateX(Math.PI/2),oak));
  const rotor=new THREE.Mesh(surfaceUV(merge(blades)),material);
  rotor.position.set(-14.6,13.6,-21.03);
  rotor.name='village-mill';
  group.add(rotor);
  return (dt,t)=>{rotor.rotation.z=.51+t*.32;};
}
