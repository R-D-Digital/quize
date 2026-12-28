import { THREE, solidColor, merge, place, rng, flameMaterial, FLAME_W, FLAME_H } from './gfx.js';
import { surf, surfaceUV, ROCK, WOOD, STONE, BRICK, CLOTH, PLAIN } from './surfaces.js';

// Die Rückwand lässt vor dem Beamerpodest Platz für dessen Kamerafahrt.
export function finishHall(group,kind,host,material) {
  const glitter=kind==='grotto', royal=kind==='throne';
  const base=glitter?'#5a4e9c':'#8d7274', trim=glitter?'#65eceb':'#f6bd56';
  const cloth=royal?'#9a213d':glitter?'#176777':'#872827';
  const rock=glitter?'#7c7cc0':'#c39a7e', dark='#4a3048', wall1=glitter?'#4a4088':'#77626e';
  const parts=[], light=[], r=rng(391);
  const add=(g,c,x,y,z,rz=0,lit=false,k=c===trim?PLAIN:STONE,round=false)=>{ const o=solidColor(place(g,x,y,z,0,0,rz),c); if(lit) light.push(o); else parts.push(surf(o,k,round)); };
  const box=(x,y,z,w,h,d,c,k)=>add(new THREE.BoxGeometry(w,h,d),c,x,y,z,0,false,k);
  const disc=(x,y,z,w,h,c)=>add(new THREE.CylinderGeometry(w,w*1.04,h,24),c,x,y,z,0,false,undefined,true);
  const wall=host?-13:-8;
  box(0,.01,0,39,.14,32,base,BRICK);
  box(0,8,wall,39,17,1,dark,BRICK);
  box(0,15,wall+.65,39,.65,1.5,trim);
  for(let i=-5;i<=5;i++) {
    const x=i*3.5;
    box(x,7,wall+.58,3.33,14,.32,wall1,BRICK);
    if(i%2===0) {
      box(x,9,wall+.89,2.4,8,.12,cloth,CLOTH);
      box(x,5,wall+1,2.4,.15,.22,trim);
      add(new THREE.OctahedronGeometry(1).scale(.7,1.4,.4),trim,x,8,wall+1.15,0,true);
    }
  }
  for(const s of [-1,1]) {
    for(let i=0;i<4;i++) {
      const x=s*((host?10:5.7)+i*2.8), z=wall+2+i*3;
      disc(x,6,z,.74,12,rock);
      for(const y of [.5,1.35,10.7,11.8]) {
        disc(x,y,z,1.18,.66,base);
        disc(x,y+.32,z,1.2,.12,trim);
      }
      add(new THREE.OctahedronGeometry(.52).scale(.78,1.7,.78),trim,x,4.7,z+.8,0,true);
    }
    const x=s*(host?10.3:3.85), z=host?-3:-2.6;
    if(glitter) {
      for(let j=0;j<14;j++) {
        const h=r.range(1,4.8);
        add(new THREE.OctahedronGeometry(1).scale(.58,h,.6),r.pick(['#a66fff','#1877ba','#45e0d9','#7099ff']),
          x+s*r.range(-.35,3.4),h*.34,z+r.range(-1,1.6),r.range(-.55,.55),false,ROCK);
      }
    } else {
      box(x,.88,z,3.22,1.6,1.87,'#a35a30',WOOD);
      box(x,2.16,z-.95,3.22,1.6,.33,'#a35a30',WOOD);
      for(const dx of [-1.34,1.34]) {
        box(x+dx,.9,z,.24,1.69,1.98,trim);
        box(x+dx,2.22,z-.95,.23,1.72,.47,trim);
      }
      box(x,1.68,z,3.45,.18,2,trim);
      box(x,1.18,z+1,.57,.63,.1,trim);
      box(x,1.18,z+1.08,.12,.28,.09,dark);
      for(let j=0;j<48;j++) {
        const u=r.range(-1.39,1.39);
        add(new THREE.CylinderGeometry(.235,.235,.12,7),r.pick(['#ffd35b','#fff49a','#ef9f16']),
          x+u,1.89+.44*(1-Math.abs(u)/1.4)*r(),z+r.range(-.72,.74),r.range(-.7,.7),true);
      }
    }
  }
  if(!host) {
    box(0,.1,1,5,.06,16,cloth,PLAIN);
    for(const s of [-1,1]) box(s*2.36,.14,1,.09,.04,16,trim);
    disc(0,.23,0,2.32,.22,trim);disc(0,.4,0,2.18,.2,base);
    for(let i=0;i<3;i++) {
      disc(0,.5+i*.74,wall+3,2-i*.47,.78,rock);
      disc(0,.9+i*.74,wall+3,2.03-i*.47,.12,trim);
    }
  }
  const main=new THREE.Mesh(surfaceUV(merge(parts)),material);
  main.name='finish-'+kind;
  const gems=new THREE.Mesh(merge(light),new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  group.add(main,gems);
  const fill=new THREE.DirectionalLight(glitter?'#daeaff':'#ffedcd',1.85);
  fill.position.set(3,6,9);
  group.add(fill);
  // Feuerschalen vor den Säulen: warmes, flackerndes Licht
  const bowls=[], fm=glitter?flameMaterial('#3a7bff','#a8fff4'):flameMaterial('#ff5a12','#ffe38a');
  for(const s of [-1,1]) {
    const x=s*(host?7.6:6.4), z=host?-7:-4.6;
    const f=new THREE.Mesh(new THREE.PlaneGeometry(FLAME_W,FLAME_H),fm);
    f.position.set(x,2.7,z);f.scale.set(1.3,1.15,1);f.renderOrder=4;group.add(f);
    const l=new THREE.PointLight(glitter?'#7fd0ff':'#ffb469',30,17,1.7);l.position.set(x,3.4,z+.6);group.add(l);bowls.push(l);
    const L=[surf(solidColor(place(new THREE.CylinderGeometry(.75,.4,.5,12),x,1.75,z),dark),STONE,true),
      surf(solidColor(place(new THREE.CylinderGeometry(.8,.8,.12,12),x,2,z),trim),PLAIN,true),
      surf(solidColor(place(new THREE.CylinderGeometry(.24,.5,1.5,8),x,.75,z),rock),STONE,true)];
    group.add(new THREE.Mesh(surfaceUV(merge(L)),material));
  }
  // Lichtstrahlen drehen sich langsam hinter dem Preis
  const rays=new THREE.Mesh(new THREE.PlaneGeometry(13,13),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{t:{value:0},c:{value:new THREE.Color(trim)}},
    vertexShader:'varying vec2 v; void main(){ v=position.xy/6.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:`varying vec2 v; uniform float t; uniform vec3 c; void main(){ float r=length(v), a=atan(v.y,v.x);
      float s=smoothstep(.1,.9,.5+.5*sin(a*9.+t*.35))*.7+smoothstep(.2,1.,.5+.5*sin(a*5.-t*.22))*.5;
      gl_FragColor=vec4(c*s*pow(max(0.,1.-r),1.6)*.75,1.); }`}));
  rays.position.set(0,host?14:4.4,wall+1.45);group.add(rays);
  const prize=new THREE.Mesh(new THREE.OctahedronGeometry(1).scale(.82,1.18,.82),
    new THREE.MeshStandardMaterial({color:trim,flatShading:true,emissive:trim,emissiveIntensity:.3}));
  prize.position.set(0,host?14:4,wall+3);
  group.add(prize);
  return (dt,t)=>{rays.material.uniforms.t.value=t;bowls.forEach((l,i)=>{l.intensity=30+4*Math.sin(t*9+i*2)+3*Math.sin(t*5.3+i);});prize.rotation.y=t;prize.position.y=(host?14:4)+.24*Math.sin(t*2);};
}
