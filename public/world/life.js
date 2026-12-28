import { THREE } from './gfx.js';

// Ein gemeinsamer Zeichenaufruf pro Ort. Die Dekoration hat keine Kollisionen.
export function addLife(group, plan, biome, chimney, hi) {
  const flag=plan.name==='castle';
  const geometry=flag?new THREE.PlaneGeometry(2,2):new THREE.IcosahedronGeometry(1,hi?2:1); // runde Körper
  const mesh = new THREE.InstancedMesh(geometry,
    new THREE.MeshLambertMaterial({side:flag?THREE.DoubleSide:THREE.FrontSide}),64);
  mesh.name='ambient-'+plan.name;
  mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  // Rauch braucht eine durchscheinende Oberfläche, die Tiere bleiben opak.
  const smoke=chimney && new THREE.InstancedMesh(mesh.geometry,
    new THREE.MeshBasicMaterial({color:'#fff3df',transparent:true,opacity:.26,depthWrite:false}),8);
  if(smoke) { smoke.frustumCulled=false; group.add(smoke); }
  const pose=new THREE.Object3D(), tint=new THREE.Color();
  const {sin,cos,PI}=Math;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dark='#342437', ivory='#fff1d2', gold='#ffa336';
  let i, first=true, last=-1;
  function part(c,x,y,z,w,h,d,angle=0,yaw=0) {
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.rotation.set(0,yaw,angle,'YXZ');
    pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);
    if(first) mesh.setColorAt(i,tint.set(c));
    i++;
  }
  function hen(x,z,t,c) {
    const peck=Math.pow(Math.max(0,sin(t*3)),4);
    const y=.97-.61*peck, u=x+.29+.26*peck;
    for(const s of [-1,1]) {
      part(gold,x+s*.1,.17,z+s*.09,.046,.2,.04);
      part(c,x-.08,.5,z+s*.22,.31,.2,.11,.3);
      part(dark,u+.08,y+.03,z+s*.182,.044,.048,.045);
    }
    part(c,x,.51,z,.49,.39,.33);
    part(dark,x-.4,.74,z,.15,.31,.18,.6);
    part(c,u,y,z,.256,.27,.23);
    part('#e53a27',u-.05,y+.25,z,.17,.13,.076);
    part(gold,u+.23,y-.05,z,.157,.082,.08,-peck);
  }
  function cat(x,z,t) {
    const coat=biome.id==='frost'?ivory:'#ed8834';
    part(coat,x,.48,z,.43,.58,.35);
    part(ivory,x,.44,z-.24,.26,.45,.16);
    const a=sin(t*1.3)*.14;
    part(coat,x+a,1.08,z,.51,.44,.44);
    for(const s of [-1,1]) {
      part(coat,x+a+s*.29,1.41,z,.15,.27,.14,-s*.28);
      part(dark,x+a+s*.177,1.13,z-.363,.061,.092,.057);
      part(ivory,x+a+s*.09,.97,z-.38,.14,.12,.08);
      part(ivory,x+s*.18,.12,z-.19,.146,.11,.17);
    }
    part(dark,x+a,.999,z-.466,.05,.04,.04);
    let u=x+.26,y=.17;
    for(let k=0;k<6;k++) {
      const r=.14*k+.55*sin(t*2)*k/5;
      u+=cos(r)*.138; y+=sin(r)*.138;
      part(k===5?ivory:k%2?coat:'#aa512d',u,y,z+.13,.14,.11,.11,r);
    }
  }
  function draw(dt,t) {
    if(!first && (still || (t>=last && t-last<1/(hi?30:18)))) return;
    last=t; i=0;
    if(plan.name==='market') {
      cat(plan.court.corner.x-.08,plan.court.corner.z-.25,t);
      for(let k=0;k<smoke.count;k++) {
        const f=(t*.16+k/smoke.count)%1, size=.02+1.05*sin(PI*f);
        pose.position.set(chimney.x+f*f*3,chimney.y+f*6,chimney.z+.35*sin(f*6));
        pose.rotation.set(0,f*3,0);
        pose.scale.set(size,size*.85,size);
        pose.updateMatrix();
        smoke.setMatrixAt(k,pose.matrix);
      }
      smoke.instanceMatrix.needsUpdate=true;
    } else if(plan.name==='village') {
      const x=plan.sides.length ? (plan.court.image?12:-12) : -8.6;
      const z=plan.sides.length ? -5.9 : 6.8;
      hen(x,z,t,ivory);
      hen(x+1.3,z+.75,t+.65,'#bf6128');
      if(hi) hen(x-1.1,z+1.1,t*1.2,gold);
    } else if(plan.name==='temple') {
      for(const s of [-1,1]) for(let k=0;k<6;k++) {
        const a=t*.66+k*PI/3;
        part(k%2?biome.accent:'#ffe695',s*6.4+cos(a)*1.3,3.8+1.6*sin(a*2)+.32*sin(t),-13+sin(a),.12,.28,.12,.32*sin(a),a);
      }
    } else if(plan.name==='castle') {
      // Stoffbahnen an den vier Turmspitzen.
      for(const s of [-1,1]) for(const front of [true,false]) {
        const x=s*(front?7.6:18), z=front?-23.5:18, y=front?19.6:17;
        for(let k=0;k<10;k++) {
          const a=t*3-k*.73, dir=front?1:-1;
          const z0=.027*k*cos(a), z1=.027*(k+1)*cos(a-.73);
          part(k===2?'#ffcd56':'#cb3543',x+dir*(.12+.24*k),
            y+.01*k*sin(a),z+(z0+z1)/2,Math.hypot(.24,z1-z0)*.51,
            .58-.022*k,1,0,-dir*Math.atan2(z1-z0,.24));
        }
      }
    } else {
      for(let k=0;k<(hi?5:3);k++) {
        const a=t*.29+k*.55, x=16*cos(a), z=13*sin(a), y=12+k*.86+.46*sin(t+k);
        part(dark,x,y,z,.17,.13,.54,0,-a);
        for(const s of [-1,1]) {
          const f=.24+.36*sin(5*t+k);
          part(dark,x+s*.61*cos(a),y+f*.62,z+s*.61*sin(a),.76,.08,.28,s*f,-a);
        }
      }
    }
    mesh.count=i; mesh.instanceMatrix.needsUpdate=true;
    first=false;
  }
  draw(0,0);
  return draw;
}
