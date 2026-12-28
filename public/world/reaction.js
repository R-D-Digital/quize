import { THREE } from './gfx.js';

// Erst bei der Auflösung erzeugen. Keine zusätzliche Lichtquelle oder Physik.
export function createReaction(group, biome, hi) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(.92,1,64),
    new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;
  const count=hi?56:26;
  const sparks=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({toneMapped:false,transparent:true,depthWrite:false}),count);
  sparks.frustumCulled=false;
  sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pose=new THREE.Object3D(), tint=new THREE.Color();
  const gem=new THREE.OctahedronGeometry(.63).scale(1,1.55,1);
  const facets=[];
  for(let i=0;i<gem.attributes.position.count;i++) {
    tint.set(i%3===2?'#fff5b4':i%2?biome.accent:'#f5ab37').toArray(facets,3*i);
  }
  gem.setAttribute('color',new THREE.Float32BufferAttribute(facets,3));
  const crystal=new THREE.Mesh(gem,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  group.add(ring,sparks,crystal);
  let age=0, success=false, shared=false, origin, active=false;
  function clear() { active=ring.visible=sparks.visible=crystal.visible=false; }
  function play(target,good,team,hasPillar) {
    origin=target; age=0; success=good; shared=team && good;
    active=ring.visible=true;
    sparks.visible=good;
    crystal.visible=shared && !hasPillar;
    ring.position.set(shared?0:target.x,.17,shared?0:target.z);
    ring.material.color.set(good?'#ffdf75':biome.accent);
    for(let i=0;i<count;i++) sparks.setColorAt(i,tint.set(i%3===0?biome.accent:i%2?'#ffcc42':'#fff4ca'));
    sparks.instanceColor.needsUpdate=true;
    update(0);
  }
  function update(dt) {
    if(!active) return;
    age+=dt;
    const u=Math.min(1,age/(success?2.45:1.55));
    if(u>=1) { clear(); return; }
    const p=Math.min(1,u*1.35);
    const radius=shared?1.7+19*p*p:1.7+2.2*p;
    ring.scale.setScalar(radius);
    ring.material.opacity=.88*(1-p*p);
    if(!success) return;
    crystal.position.y=2+Math.sin(u*Math.PI)*1.1;
    crystal.scale.setScalar(Math.sin(Math.PI*u));
    crystal.rotation.y=u*6;
    sparks.material.opacity=Math.min(1,(1-u)*5);
    for(let i=0;i<count;i++) {
      const t=Math.max(0,(u-(i%7)*.034)/.79);
      const a=i*2.4+t*1.6, r=.45+(i%6)*.32+t;
      const s=.103*Math.sin(Math.PI*Math.min(1,t));
      pose.position.set(origin.x+Math.cos(a)*r,.25+t*(3+i%5),origin.z+Math.sin(a)*r);
      pose.rotation.set(t*3,a,t*2);
      pose.scale.set(s,biome.id==='frost'?s:s*2.1,s);
      pose.updateMatrix();
      sparks.setMatrixAt(i,pose.matrix);
    }
    sparks.instanceMatrix.needsUpdate=true;
  }
  return {play,update,clear,get state(){return active?(shared?'team':success?'success':'solution'):null;}};
}
