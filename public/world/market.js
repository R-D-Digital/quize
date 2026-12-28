import { THREE, place, paintGeo, mixHex } from './gfx.js';
import { BOARD_LIFT } from './castle.js';
import { surf, PLASTER, WOOD, TILES, STONE, BRICK, CLOTH, PLAIN, GLASS } from './surfaces.js';

// Fassaden, Stände und Auslagen teilen sich den Geometriepuffer der Kulisse.
export function market(list, biome, plan, r) {
  const wood='#7f5534', beam='#4a3338', gold='#f5b657', cream='#fff0c1';
  const slate=mixHex('#254868',biome.accent,.22);
  const terracotta=mixHex('#ac3d29',biome.stone.stone,.14);
  const {west,front,back,corner} = plan;
  const kinds={[wood]:WOOD,[beam]:WOOD,[gold]:PLAIN,[slate]:TILES,[terracotta]:TILES,[biome.stone.stone]:BRICK,[biome.stone.light]:STONE,'#ffcb70':GLASS,'#ffd079':GLASS,'#ffe4b2':PLASTER,'#e1b580':PLASTER,'#ffe7c7':PLASTER,'#f7cc87':PLASTER,'#ffdea4':PLASTER};
  function facade(x,z,angle,stretch=1) {
    function add(geo,u,y,v,color,kind=kinds[color]??WOOD,round=false) {
      geo.translate(u,y,v).scale(stretch,1,1).rotateY(angle);
      list.push(surf(paintGeo(place(geo,x,0,z),mixHex(color,'#1c1122',kind===GLASS?.1:kind===CLOTH?.12:.36),color,r,{perFace:round?0:.03}),kind,round));
    }
    const box=(u,y,v,w,h,d,c,rot=0,tilt=0,kind)=>add(new THREE.BoxGeometry(w,h,d).rotateZ(rot).rotateX(tilt),u,y,v,c,kind);
    function house(width,base,h,roof) {
      const plaster=r.pick(['#ffe4b2','#e1b580','#ffe7c7','#f7cc87']);
      const half=width/2, rise=width*.32, top=base+h;
      // Auf der Rückseite reicht der Sockel unter das Gelände.
      box(0,(base-1)/2,-5.1,width,base+1.1,3.8,biome.stone.stone);
      box(0,base+h/2,-3.45,width,h,7,plaster);
      const triangle=new THREE.Shape();
      triangle.moveTo(-half,0); triangle.lineTo(0,rise); triangle.lineTo(half,0);
      add(new THREE.ExtrudeGeometry(triangle,{depth:7,bevelEnabled:false}),0,top,-6.95,plaster);
      for (const sign of [-1,1]) {
        const slope=-sign*Math.atan(rise/half);
        const run=Math.hypot(half,rise)+.58;
        box(sign*half/2,top+rise/2,-3.3,run,.4,8.85,roof,slope);
        box(sign*half/2,top+rise/2,1.15,run,.34,.28,wood,slope);
        box(sign*half/2,top+rise/2+.18,1.19,run,.075,.29,gold,slope);
        box(sign*(half-.19),base+h/2,.12,.34,h,.36,wood);
        box(sign*half*.39,top+rise*.39,.12,.78*Math.hypot(half,rise),.22,.25,wood,slope);
        for(let i=1;i<=4;i++) {
          const f=i/5;
          box(sign*half*f,top+rise*(1-f)+.21,-3.3,.14,.12,8.85,mixHex(roof,beam,.28),slope);
        }
      }
      box(0,top+rise/2,.14,.29,rise,.3,wood);
      box(0,top+rise*.39,.37,1.08,1.08,.22,wood,Math.PI/4);
      box(0,top+rise*.39,.51,.73,.73,.12,gold,Math.PI/4);
      box(0,top+rise,-3.3,.52,.45,9,roof);
      for (const y of [base,top-3.85,top]) box(0,y,.13,width,.36,.48,wood);
      const bays=Math.max(2,Math.round(width/4.6)), span=width/bays;
      for(let i=0;i<bays;i++) {
        const u=(i+.5)*span-half, y=top-1.95;
        if(i) box(u-span/2,base+h/2,.12,.28,h,.34,wood);
        box(u,y,.19,1.68,2.4,.22,beam);
        box(u,y,.32,1.28,1.96,.08,'#ffcb70');
        box(u,y,.4,.12,2.15,.12,wood);
        box(u,y+.19,.4,1.46,.13,.15,wood);
        box(u,y-1.22,.46,2.12,.24,.63,wood);
        for(const sign of [-1,1]) box(u+sign*1.12,y,.26,.45,2.1,.18,roof,0,0,WOOD);
      }
      if(width>10) {
        box(half*.58,top+rise*.72,-4,1.1,4.1,1.12,biome.stone.stone);
        box(half*.58,top+rise*.72+2,-4,1.38,.48,1.38,biome.stone.light);
      }
    }
    function stall(color,fruit) {
      box(0,1.55,-1.67,6.6,3.1,.32,wood);
      box(0,.68,-.34,6.45,1.35,1.25,wood);
      for(const sign of [-1,1]) {
        box(sign*3,1.98,.12,.23,3.96,.23,wood);
        box(sign*3,3.65,.12,.35,.32,.35,gold);
      }
      for(let i=-4;i<=4;i++) {
        const c=i%2 ? cream : color;
        // Die Markise hängt in weichen Bahnen durch; am Saum sitzen runde Lappen.
        const sail=new THREE.BoxGeometry(.81,.09,3.44,1,1,6), sp=sail.attributes.position;
        for(let q=0;q<sp.count;q++) { const f=sp.getZ(q)/1.72; sp.setY(q,sp.getY(q)-.2*(1-f*f)); }
        sail.computeVertexNormals();
        add(sail.rotateX(.32),i*.8,4.08,-.54,c,CLOTH,true);
        const flap=new THREE.Shape(); flap.moveTo(-.4,.32); flap.lineTo(.4,.32); flap.lineTo(.4,-.06); flap.absarc(0,-.06,.4,0,-Math.PI,true); flap.closePath();
        add(new THREE.ExtrudeGeometry(flap,{depth:.05,bevelEnabled:false,curveSegments:6}),i*.8,3.2,1.06,c,CLOTH);
        box(i*.8,.62,.32,.74,1.1,.1,i%2?wood:'#a8743f');
      }
      for(let i=-1;i<=1;i++) {
        box(1.86*i,1.42,-.22,1.79,.25,1.39,'#c48544');
        for(let j=0;j<7;j++) add(new THREE.IcosahedronGeometry(.27,1),1.86*i+(j%3-1)*.49,1.72+(j===6?.34:0),-.4+Math.floor(j/3)*.4,j%3?fruit[i+1]:mixHex(fruit[i+1],'#ffe08a',.22),PLAIN,true);
      }
    }
    return {house,stall,box};
  }
  for(const s of [-1,1]) facade(13.9*s,-front,0).house(14.5,8.1,4.5, s<0?terracotta:slate);
  facade(0,-21,0).house(13.6,10+BOARD_LIFT,5.1,terracotta);
  for(const z of [-11.5,0,12.5]) facade(-west+(z===0?.07:0),z,Math.PI/2).house(12.6,z===0?8.2:8.16,4.5,z===0?terracotta:slate);
  const eastWidth=(front+corner.z+3.4)/2;
  for(let i=0;i<2;i++) facade(west,-front+(i+.5)*eastWidth,-Math.PI/2)
    .house(eastWidth,plan.gates[2]?8.1:4,5,i?terracotta:slate);
  for(const x of [-13,1.35]) facade(x,back,Math.PI).house(14.4,4,4.6,x<0?terracotta:slate);
  // Das Eckhaus füllt die ausgesparte Fläche. Beide Verkaufstheken und
  // die hintere Kante der Markisen sind in der Fachwerkfassade verankert.
  const fruit=['#e64527','#ffb524','#a9ca38'];
  const a=corner.x+1, b=corner.z+1;
  const x0=a+1.68, z0=b+1.68, width=west+1-x0, depth=back+1-z0;
  const cx=x0+width/2, cz=z0+depth/2, h=9.35;
  const house=facade(cx,cz,0);
  house.box(0,(h-.5)/2,0,width,h+.5,depth,'#ffdea4');
  house.box(0,.52,0,width+.14,1.14,depth+.14,biome.stone.stone);
  for(const y of [1.12,4.62,5.08,h]) house.box(0,y,0,width+.42,.29,depth+.42,wood);
  function shopfront(face,len) {
    const n=Math.round(len/4.5), w=len/n;
    for(let i=0;i<=n;i++) {
      const u=i*w-len/2;
      face.box(u,h/2,.08,.32,h,.34,wood);
      if(i===n) break;
      const x=u+w/2;
      face.box(x,7.24,.15,1.76,2.52,.25,beam);
      face.box(x,7.24,.29,1.42,2.12,.11,'#ffd079');
      face.box(x,7.24,.38,.12,2.19,.13,wood);
      face.box(x,7.48,.38,1.52,.14,.16,wood);
      face.box(x,5.95,.36,2.18,.21,.56,wood);
      for(const sign of [-1,1]) {
        face.box(x+sign*1.14,7.24,.22,.46,2.24,.18,slate,0,0,WOOD);
        face.box(x+sign*(w/2-.48),8.83,.17,1.32,.19,.25,wood,sign*.84);
      }
    }
  }
  shopfront(facade(cx,z0,Math.PI),width);
  shopfront(facade(x0,cz,-Math.PI/2),depth);
  // Ein durchgehendes Walmdach vermeidet Überschneidungen an der Ecke.
  const roof=new THREE.CylinderGeometry(.13,1,4.5,4).rotateY(Math.PI/4)
    .scale((width+1.3)*Math.SQRT1_2,1,(depth+1.3)*Math.SQRT1_2);
  list.push(surf(paintGeo(roof.translate(cx,h+2.25,cz),mixHex(slate,beam,.4),slate,r),TILES));
  house.box(0,h+4.57,0,width*.15,.22,depth*.15,wood);
  house.box(0,h+4.75,0,width*.13,.16,depth*.13,gold);
  house.box(3,h+2,1,1.16,4.9,1.16,biome.stone.stone);
  house.box(3,h+4.5,1,1.45,.42,1.45,biome.stone.light);
  for(let i=0;i<2;i++) {
    const f=(i+.5)/2;
    facade(x0+width*f,b,Math.PI,width/14.42).stall(i?'#ce3929':'#218d82',fruit);
    facade(a,z0+depth*f,-Math.PI/2,depth/14.42).stall(i?'#3468ad':'#d78327',fruit);
  }
  if (!plan.image) facade(-20,-9,Math.PI/2).stall('#ae3645',fruit);
  facade(-9,19,Math.PI).stall('#228778',fruit);
  return {x:cx+3,y:h+4.71,z:cz+1};
}
