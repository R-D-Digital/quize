import { THREE, canvas, texFrom, rng, hashStr, mixHex, dab } from './gfx.js';

// Streifen für je eine Seite des Achtecks. Zwischen den Feldern bleibt
// Platz für die Texturfilterung bei kleiner Darstellung am Handy.
const rows = { step:[4,78], crown:[86,284], shaft:[292,428], rim:[436,472], edge:[480,508] };

function atlas(b) {
  const c = canvas(512), ctx = c.getContext('2d');
  const r = rng(hashStr('altar-' + b.id));
  const lava = b.id==='glut';
  const cap = b.sign.cap, pal=b.stone;
  const stone = lava ? mixHex(pal.stone,'#414057',.65) : pal.stone;
  const slate = lava ? mixHex(pal.dark,'#19182d',.72) : mixHex(pal.stone,pal.dark,.58);
  const ink = lava ? '#221728' : mixHex(pal.dark,b.rock.dark,.25);
  const trim = lava ? '#cb8841' : mixHex(pal.stone,pal.light,.38);
  const shine = lava ? '#ffe199' : pal.light;
  const gem = b.accent;
  const path = pts => {
    ctx.beginPath();
    for (const [x,y] of pts) ctx.lineTo(x,y);
  };
  function line(pts, color, w) {
    path(pts); ctx.lineWidth=w; ctx.strokeStyle=color; ctx.stroke();
  }
  function inlay(pts, w) {
    line(pts,ink,w+7); line(pts,trim,w);
    ctx.save(); ctx.translate(0,-w*.25); line(pts,shine,w*.28); ctx.restore();
  }
  function diamond(x,y,w,h) {
    const top=[x,y-h], right=[x+w,y], bottom=[x,y+h], left=[x-w,y], p=[x-w*.2,y-h*.18];
    inlay([top,right,bottom,left,top],9);
    const corners=[top,right,bottom,left];
    const colors=[gem,mixHex(ink,gem,.38),mixHex(ink,gem,.15),mixHex(gem,'#fff',.65)];
    for (let i=0;i<4;i++) {
      path([p,corners[i],corners[(i+1)%4]]);
      ctx.fillStyle=colors[i]; ctx.fill();
    }
  }
  ctx.fillStyle=ink; ctx.fillRect(0,0,512,512);
  ctx.lineJoin='round';
  for (const [name,[y0,y1]] of Object.entries(rows)) {
    const h=y1-y0, mid=h/2, edge=name==='edge';
    const base=edge ? trim : name==='crown' ? stone : slate;
    ctx.save(); ctx.translate(0,y0);
    ctx.beginPath(); ctx.rect(0,-2,512,h+4); ctx.clip();
    const gr=ctx.createLinearGradient(0,0,0,h);
    gr.addColorStop(0,ink);
    gr.addColorStop(.24,edge && lava ? '#914725' : mixHex(base,ink,lava ? .45 : .28));
    gr.addColorStop(.7,base);
    gr.addColorStop(.93,edge ? shine : mixHex(base,b.stone.light,.3));
    gr.addColorStop(1,ink);
    ctx.fillStyle=gr; ctx.fillRect(0,-2,512,h+4);
    for (let i=0;i<h*3;i++) {
      dab(ctx,r()*512,r()*h,r.range(2,34),r.range(.7,6),r.range(-.55,.55),
        r.pick([ink,base,edge ? shine : b.stone.light]),r.range(.04,.18));
    }
    if (!edge) {
      for (let j=0;j<12;j++) {
        const x=r()*512, s=j%2 ? 1 : -1, y=s===1 ? 0 : h, d=r.range(4,h*.3);
        const chip=[[x,y],[x+5,y+s*d*.6],[x+2,y+s*d],[x+11,y+s*d*1.3]];
        line(chip,'rgba(255,230,191,.32)',4);
        ctx.save(); ctx.translate(-1.6,0); line(chip,lava ? 'rgba(22,16,30,.78)' : ink,3); ctx.restore();
      }
    }
    if (!lava) {
      // Lokaler Werkstein, mit schmaler Fase und einer Gravur je Segment.
      const facet = name==='crown';
      const weather = b.sign.capColor || pal.moss;
      if (facet || name==='step') {
        for(const sign of [-1,1]) {
          ctx.save(); ctx.translate(256,0); ctx.scale(sign,1);
          const x = facet ? 135 : 202;
          line([[x,0],[244,h]],ink,11);
          line([[x-8,0],[236,h]],shine,4);
          if (cap==='snow' || cap==='moss' || cap==='leaves') {
            for(let i=0;i<60;i++) {
              const y=r()*h, edgeX=x+(244-x)*y/h;
              dab(ctx,edgeX-r.range(7,29),y,r.range(3,18),r.range(2,8),r()*3,weather,r.range(.12,.6));
            }
          }
          ctx.restore();
        }
      }
      if (facet) {
        ctx.save(); ctx.translate(256,mid);
        const etch = pts => {
          ctx.save(); ctx.translate(0,4); line(pts,shine,9); ctx.restore();
          line(pts,ink,10); line(pts,cap==='moss' ? pal.moss : slate,5);
        };
        // Eisblume, Wellen, Blätter, Kristallschliff und Sandsteinfries.
        if (cap==='snow') {
          for(let j=0;j<6;j++) {
            etch([[0,0],[0,-65]]); etch([[-19,-46],[0,-28],[19,-46]]);
            ctx.rotate(Math.PI/3);
          }
        } else if (cap==='shells') {
          for (const y of [-20,12]) {
            const wave=[];
            for(let x=-114;x<=114;x+=6) wave.push([x,y+18*Math.sin(x*.051)]);
            etch(wave);
          }
        } else if (cap==='moss' || cap==='leaves') {
          for (const sign of [-1,1]) {
            ctx.save(); ctx.scale(sign,1);
            etch([[0,25],[42,-15],[112,-32],[76,12],[0,25]]);
            etch([[9,20],[70,-10]]);
            ctx.restore();
          }
          etch([[0,-56],[0,58]]);
        } else if (cap==='crystals') {
          for (const x of [-66,0,66]) {
            const size=x ? 35 : 62;
            etch([[x,-size],[x+26,0],[x,size],[x-26,0],[x,-size]]);
          }
        } else {
          etch([[-129,30],[-78,30],[-78,-12],[-42,-12],[-42,-48],[42,-48],[42,-12],[78,-12],[78,30],[129,30]]);
          etch([[-40,38],[0,-8],[40,38]]);
        }
        ctx.restore();
      } else if (name==='shaft') {
        for (const x of [65,447]) {
          line([[x,0],[x,h]],ink,12);
          line([[x+7,0],[x+7,h]],trim,6);
        }
        diamond(256,mid,32,41);
      }
    } else if (name==='crown') {
      // Fugen und Fasen folgen der Verjüngung der radialen Werksteine.
      for(const sign of [-1,1]) {
        ctx.save(); ctx.translate(256,0); ctx.scale(sign,1);
        line([[132,0],[245,h]],ink,17);
        line([[122,0],[235,h]],'#b7a89c',5);
        inlay([[0,40],[100,40],[174,171],[78,171],[0,62]],9);
        line([[0,123],[34,171],[0,171]],slate,8);
        ctx.restore();
      }
      diamond(256,111,25,35);
    } else if (name==='step' || name==='shaft') {
      for(const sign of [-1,1]) {
        ctx.save(); ctx.translate(256,0); ctx.scale(sign,1);
        line([[196,0],[246,h]],ink,13);
        line([[186,0],[236,h]],'#a59a89',5);
        inlay([[0,h*.22],[136,h*.22],[167,mid],[144,h*.78],[0,h*.78]],6);
        line([[52,mid],[127,mid]],trim,4);
        ctx.restore();
      }
      diamond(256,mid,32,h*.35);
    } else if (name==='rim') {
      line([[0,8],[512,8]],'#896039',4);
      line([[0,27],[512,27]],ink,6);
    }
    ctx.restore();
  }
  const texture=texFrom(c);
  texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
  return texture;
}

export function pedestal(b) {
  // Profil von unten nach oben. Waagrechte Stufen und senkrechte Flächen
  // haben eigene UVs und harte Kanten. Innenliegende Deckel entfallen.
  const profile = [
    [2.59,0],[2.59,.18,'rim'],[2.48,.33,'edge'],[2.05,.33,'step'],
    [2.05,.54,'rim'],[1.96,.68,'edge'],[1.09,.68,'crown'],
    [1.09,.91,'rim'],[.93,1.08,'edge'],[.89,1.46,'shaft'],
    [.86,1.68,'rim'],[.77,2.61,'shaft'],[.92,2.75,'edge'],
    [1.12,3.04,'rim'],[1.12,3.21,'edge'],[.46,3.21,'crown'],
    [0,3.21,'rim']
  ];
  return new THREE.Mesh(profileGeometry(profile),new THREE.MeshLambertMaterial({map:atlas(b),vertexColors:true}));
}

// Eine gemeinsame Geometrie für die ganze Reihe. Die Zahlen bleiben
// separat, damit sich beim Ordnen nur die jeweilige Beschriftung ändert.
export function votingBases(targets, material, height) {
  const radius = Math.min(1.15, targets[0].r * .84);
  const profile = [
    [radius,0],[radius,height*.6,'rim'],[radius*.94,height,'edge'],
    [radius*.57,height,'crown'],[0,height,'rim']
  ];
  const mesh = new THREE.Mesh(profileGeometry(profile,targets),material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'votingBases';
  return mesh;
}

function profileGeometry(profile, centers=[{x:0,z:0}]) {
  const pos=[], uv=[], rgb=[];
  const half=Math.PI/8, r=rng(391);
  for(const {x,z} of centers) for(let k=0;k<8;k++) {
    const a=k*Math.PI/4;
    for(let i=1;i<profile.length;i++) {
      const [r0,y0]=profile[i-1], [r1,y1,band]=profile[i];
      const [top,bottom]=rows[band];
      const tint=r.range(.82,1);
      function vertex(sign,upper) {
        const radius=upper?r1:r0, angle=a+sign*half;
        pos.push(x+Math.sin(angle)*radius,upper?y1:y0,z+Math.cos(angle)*radius);
        uv.push(.5+sign*.477*radius/Math.max(r0,r1),1-(upper?top:bottom)/512);
        rgb.push(tint,tint,tint);
      }
      vertex(-1,false); vertex(1,false); vertex(1,true);
      if(r1) { vertex(-1,false); vertex(1,true); vertex(-1,true); }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  return geo;
}
