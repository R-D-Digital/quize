import { THREE, solidColor, merge, place, mixHex } from './gfx.js';
import { BIOMES } from './biomes.js';

// Die Silhouetten stehen außerhalb der bespielbaren Fläche. Pro Raum ein
// statisches Mesh, ohne zusätzliche Lichtquellen, Schatten oder Kollisionen.
export function addLandmarks(group,stop,sky) {
  const parts=[];
  for(const [sign,neighbor] of [[-1,stop.prev],[1,stop.next]]) {
    if(!neighbor) continue;
    const b=BIOMES.find(v=>v.id===neighbor.biome);
    if(!b) continue;
    const rock=b.rock.base, turf=b.rock.top, wall=b.stone.light;
    const roof=b.id==='frost'?'#d5e8ff':b.id==='glut'?'#713645':'#a34731';
    const timber='#63433a', gold='#ffbe56';
    const add=(g,c,x,y,z,ry=0,rz=0)=>parts.push(solidColor(
      place(g,sign*29+x*.83,9.7+y*.8,-54+z*.83,0,ry,rz,.83,.8,.83),mixHex(c,sky,sign<0?.13:.07)));
    const block=(x,y,z,w,h,d,c,ry=0,rz=0)=>add(new THREE.BoxGeometry(w,h,d),c,x,y,z,ry,rz);
    const drum=(x,y,z,top,base,h,c,sides=7)=>add(new THREE.CylinderGeometry(top,base,h,sides,1,top===0 || y<0),c,x,y,z);
    // Felsrücken mit bewachsener Kante und seitlichen Ausläufern.
    drum(0,-10,0,8,24,19,rock,10);
    for(const [x,z,r,h] of [[-6,5,7,5],[1,6,6,3],[7,4,5,4]]) {
      drum(x,-h-1,z,r*.48,r*1.6,h*2,rock,6);
      drum(x,-1,z,0,r*.64,2.7,turf,6);
    }
    drum(0,-.55,0,7.6,8.5,1.3,turf,10);
    for(const k of [-1,1]) {
      drum(k*8,-9,-2,2,11,15,b.rock.dark);
      drum(k*8,-1.7,-2,0,3,3,turf);
      for(let j=0;j<3;j++) {
        const x=k*(5+j*.72), z=2-j*2;
        drum(x,1.35,z,0,1.37,3.8+j*.8,b.leaf[j%2],5);
      }
    }
    function house(x,z,h,w) {
      block(x,h/2,z,w,h,w,wall);
      drum(x,h+1.5,z,.15,w*.9,3.3,roof,4);
      block(x,h*.58,z+w*.51,.75,1.4,.15,timber);
      block(x,h*.58,z+w*.54,.4,.94,.1,gold);
    }
    switch(neighbor.place) {
      case 'castle':
        block(0,2,0,9,4,4,b.stone.stone);
        for(const x of [-4,0,4]) {
          const h=x===0?9:5.7;
          drum(x,h/2,0,1.85,2,h,wall);
          drum(x,h,0,2.2,2,.75,b.stone.stone);
          drum(x,h+2,0,0,2.45,4.2,'#34567a');
          block(x,h-1.6,1.78,.53,1.6,.18,timber);
        }
        block(0,13,0,.14,3,.14,timber);
        block(1.13,14,0,2.2,1.15,.16,'#bd3c2b');
        break;
      case 'village':
        house(-3,1,3.4,4); house(3,-1,4,3);
        drum(0,3.2,0,1.45,2.35,6.4,wall);
        drum(0,7.55,0,.15,2.2,2.5,roof);
        for(const angle of [.64,.64+Math.PI/2]) {
          block(0,5.9,2.35,.42,9.4,.4,timber,0,angle);
          for(const k of [-3,3]) block(-k*Math.sin(angle),5.9+k*Math.cos(angle),2.6,.89,2.85,.13,'#f3d9a1',0,angle);
        }
        block(0,5.9,2.8,.95,.95,.4,timber);
        break;
      case 'market':
        house(-3,-1,4,4); house(2,-2,5.6,4.5);
        for(const k of [-1,1]) {
          for(const j of [-2,2]) block(k*2.7+j,1.5,3,.25,3,.25,timber);
          for(let j=-2;j<=2;j++) block(k*2.7+j,3,3,1,.75,3,j%2?'#fff1c0':'#b63426');
        }
        break;
      case 'temple':
        for(let i=0;i<3;i++) block(0,i*.7,0,13-i*1.35,.78,7-i*.9,b.stone.stone);
        for(const x of [-4,-1.4,1.4,4]) drum(x,4.6,0,.72,.83,6,wall,6);
        block(0,7.7,0,11,1,4,wall);
        block(0,8.1,2.1,11,.33,.2,gold);
        block(0,9,1,1.35,1.35,1,gold,0,.785);
        for(const k of [-1,1]) block(k*2.66,9,0,6,.86,4,roof,0,-k*.39);
        break;
      case 'canyon':
        for(const k of [-1,1]) for(let i=0;i<3;i++)
          drum(k*4,1.45+3*i,0,2.3-i*.36,3.2-i*.47,3.3,i%2?b.rock.dark:rock,6);
        block(0,5,0,7,.6,1.4,timber);
        break;
      default:
        for(const x of [-3,3]) {
          drum(x,3,0,0,2.9,7,b.leaf[0],6);
          drum(x,5,0,0,2,6,b.leaf[1],6);
        }
        block(0,2,1,.45,4.3,.45,timber);
        block(.6,3.5,1,3.3,.85,.35,gold);
    }
  }
  if(!parts.length) return;
  const mesh=new THREE.Mesh(merge(parts),new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true}));
  mesh.name='route-horizon';
  group.add(mesh);
}
