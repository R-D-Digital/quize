import { THREE, place, paintGeo, merge, mixHex } from './gfx.js';
import { surf, STONE, BRICK, TILES, PLAIN, GLASS } from './surfaces.js';

/** So viel höher hängt die Fragetafel, damit Figuren, Brunnen und Schilder davor sie nicht verdecken */
export const BOARD_LIFT = 2.2;
// Lokale x-Achse entlang der Wand. Die IDs bleiben für Antworten stabil.
export function courtyardPlan(name,sides,image) {
  const market = name==='market', temple = name==='temple', canyon = name==='canyon';
  const village = name==='village';
  const west = 20, front = 17, back = 15.5, inset = 6.65;
  const gates = {
    6:{side:6,x:-west,z:5.25},
    7:{side:0,x:-10.8,z:-front,left:true},
    1:{side:0,x:10.8,z:-front},
    2:{side:2,x:west,z:5.25,left:true}
  };
  if (temple || canyon || village) {
    Object.assign(gates[6],{z:.8,left:true});
    Object.assign(gates[2],{z:.8,left:false});
    gates[3]={side:4,x:5.5,z:20,left:true};
    gates[5]={side:4,x:-5.5,z:20};
  }
  for (const k of Object.keys(gates)) if (!sides.includes(+k)) delete gates[k];
  if (market && gates[2]) Object.assign(gates[2],{z:-9.6,left:false});
  // Die Enden von Rangbogen und Schätzsteg benötigen auch im Osten Platz.
  const corner = market ? {x:5,z:sides.length ? -2 : 4} : null;
  const wing = temple ? {left:sides.length>=6?-15:-12,right:sides.length>=5?15:9,z:11} : null;
  const corners = corner ? [{...corner,sign:1}] : wing ? [
    {x:wing.left+1,z:wing.z-1,sign:-1},{x:wing.right-1,z:wing.z-1,sign:1}
  ] : [];
  const taper = canyon || village ? {start:10,end:20,half:sides.length>=5?15:village?11:7} : null;
  return {west,front,back:wing||taper?20:market?19:back,inset,gates,corner,corners,wing,taper,image,village};
}

const steps = [10.5,11.25,12,12.75];
export function galleryHeight(x,z) {
  if (Math.abs(x)>11) return 0;
  for (let i=steps.length-1;i>=0;i--) if (z>=steps[i]) return .3*(i+1);
  return 0;
}

export function castleWalls(group, trim, stoneMat, b, plan, random) {
  const blocks = [];
  const {dark,stone,light} = b.stone;
  const roof = mixHex('#203352', b.accent, .16);
  const brass = '#efbd63';
  const kinds = {[brass]:PLAIN,[roof]:TILES,[mixHex(roof,light,.4)]:TILES,'#ffcf74':GLASS,'#201c2b':PLAIN};
  const {west,front,back,inset,gates,corner,wing} = plan;
  for (const k of [0,2,4,6]) {
    const radius = k===0 ? front : k===4 ? back : west;
    // Local +z faces into the courtyard. Reuse the gate stone texture.
    function add(geo,x,y,z,lo,hi,masonry=false) {
      if (masonry) {
        const uv=geo.attributes.uv, p=geo.attributes.position, n=geo.attributes.normal;
        for (let i=0;i<p.count;i++) {
          uv.setXY(i,(Math.abs(n.getX(i))>.9?p.getZ(i):p.getX(i))*.44,
            (Math.abs(n.getY(i))>.9?p.getZ(i):p.getY(i))*.44);
        }
      }
      const painted = paintGeo(geo,lo,hi,random,{perFace:.025});
      if (!masonry) surf(painted,kinds[hi]??(geo.type==='CylinderGeometry'&&hi===light?BRICK:STONE));
      (masonry?blocks:trim).push(place(painted,x,y,z-radius).rotateY(-k*Math.PI/4));
    }
    const block=(x,y,z,w,h,d)=>add(new THREE.BoxGeometry(w,h,d),x,y,z,'#928883','#fff9ec',true);
    const band=(x,y,z,w,h,d,c=light)=>add(new THREE.BoxGeometry(w,h,d),x,y,z,dark,c);
    function wall(start,end,h,gate=null,z=0) {
      const w=end-start, mid=(start+end)/2;
      if (k===2 || k===6) h+=.04; // an den Ecken laufen zwei Mauern ineinander: Oberkanten nie auf gleicher Höhe
      if (gate) {
        const u=k===0 ? gate.x : k===4 ? -gate.x : k===2 ? gate.z : -gate.z;
        // Durchgehendes Mauerwerk mit einer geschlossenen, 3 m tiefen
        // Nische für ausschwingende Türen und die farbige Auflösung.
        for (const [a,b] of [[start,u-2.16],[u+2.16,end]]) {
          block((a+b)/2,h/2,-1.82,b-a,h,3.38);
        }
        // Sturz und Rückwand überdecken die Fugen an den Pfeilern.
        block(u,(h+5.56)/2,-1.80,4.46,h-5.56,3.38);
        block(u,2.86,-3.22,4.46,5.76,.65);
        block(u,-.05,-1.68,4.4,.16,3.4); // knapp über der Wiese, sonst flimmern beide Flächen
      } else block(mid,h/2,z-1.2,w,h,2.2);
      band(mid,h-.22,z-1.2,w-.03,.35,2.66);
      band(mid,h+.04,z-1.2,w-.02,.22,2.85);
      if (corner || wing || plan.taper) return;
      const n=Math.round(w/2.1);
      for(let i=0;i<n;i++) block(start+(i+.5)*w/n,h+.65,z-1.2,1.18,1,1.5);
    }
    if(k===0) {
      const height=plan.village && !gates[7]?1.45:8.2;
      wall(-west-1,-inset,height,gates[7]);
      wall(inset,west+1,height,gates[1]);
      wall(-inset-1,inset+1,10+BOARD_LIFT,null,front-21);
      for (const sign of [-1,1]) {
        block(sign*(inset+.69),4.1,-3,1.45,8.2,5.4);
        band(sign*(inset+.69),8.2,-3,1.8,.34,5.4);
      }
    } else if (plan.taper) {
      const {half,start}=plan.taper;
      if(k===4) {
        wall(-half-1,0,gates[3]?7.6:2,gates[3]);
        wall(0,half+1,gates[5]?7.6:2,gates[5]);
      } else {
        const h=gates[k]?7.35:1.75;
        if(k===2) wall(-4,start+.5,h,gates[k]);
        else wall(-start-.5,4,h,gates[k]);
      }
    } else if (wing && k===4) {
      // Im südlichen Hof bleiben die Durchgänge zu den hinteren Toren frei.
      wall(-wing.right-1,0,gates[3]?7.6:3.4,gates[3]);
      wall(0,-wing.left+1,gates[5]?7.6:3.4,gates[5]);
      for (const edge of [wing.left,wing.right]) {
        const s=Math.sign(edge), span=west-Math.abs(edge)+1;
        block(-edge-s*.8,1.55,(back-wing.z)/2,1.6,3.1,back-wing.z+1);
        block(-edge-s*span/2,1.55,back-wing.z-.8,span,3.1,1.6);
        band(-edge-s*.8,3.18,(back-wing.z)/2,1.85,.3,back-wing.z+1);
        band(-edge-s*span/2,3.18,back-wing.z-.8,span,.3,1.85);
      }
    } else if (wing) {
      // Niedrige Brüstung zwischen den Säulen, geschlossene Wand am Tor.
      if (k===2) {
        wall(-front-1,-4,2.1);
        wall(-4,wing.z+1,gates[k]?7.6:3.8,gates[k]);
      } else {
        wall(-wing.z-1,4,gates[k]?7.6:3.8,gates[k]);
        wall(4,front+1,plan.image?7.6:2.1);
      }
    } else if (corner && k===2) {
      wall(-front-1,corner.z+3.4,gates[2]?8.2:4.1,gates[2]);
    } else if (corner && k===4) {
      wall(-corner.x-3.5,west+1,4.1);
    } else if (k===4) {
      wall(-west-1,west+1,5.8);
      steps.forEach((start,i)=>{
        const len=back+.5-start;
        block(0,.15+i*.3,len/2-.5,22,.3,len);
      });
      for(const x of [-10,-5,0,5,10]) {
        block(x,3,-.6,1,6,1.4);
        band(x,5.7,-.6,1.4,.5,1.8);
      }
    } else wall(k===2?-front-1:-back-1,k===2?back+1:front+1,8.2,gates[k]);
    function tower(x,h,offset=0) {
      const ring=(y,top,base,dy,c1,c2)=>add(new THREE.CylinderGeometry(top,base,dy,8).rotateY(Math.PI/8),x,y,-2.5+offset,c1,c2);
      ring(h/2,2.18,2.46,h,dark,light);
      ring(h*.42,2.43,2.46,.38,dark,stone);
      ring(h*.42+.21,2.43,2.43,.09,dark,brass);
      ring(h-3.1,2.4,2.27,.36,dark,stone);
      ring(h-.45,2.65,2.16,.85,dark,light);
      ring(h,2.67,2.67,.22,dark,brass);
      for (const dx of [-.74,.74]) {
        band(x+dx,h-1.83,offset-.37,.58,1.86,.18,'#201c2b');
        band(x+dx,h-1.78,offset-.24,.24,1.36,.08,'#ffcf74');
      }
      ring(h+.8,1.85,3.05,1.5,'#182033',roof);
      ring(h+3.42,.08,2.09,4,roof,mixHex(roof,light,.4));
      ring(h+5.4,.09,.34,.72,dark,brass);
      ring(h+6.32,.055,.07,1.6,dark,brass);
      // Die Fahnen werden gemeinsam in life.js animiert.
    }
    if (corner || wing || plan.taper) continue;
    if (k===0) { tower(-7.6,13,-4); tower(7.6,13,-4); }
    if (k===4) { tower(-18,10.4); tower(18,10.4); }
  }
  const walls = new THREE.Mesh(merge(blocks),stoneMat);
  walls.name = 'castle-masonry';
  group.add(walls);
}
