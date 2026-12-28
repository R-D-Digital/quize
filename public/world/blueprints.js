// Dieselben Koordinaten für Beamer und Handys. Alle Maße in Welteinheiten.
// 0 = Norden, 4 = Eingang. Biome ändern nur die Materialien.
export function courtyardType(desc) {
  if (desc.layout !== 'adventure') return null;
  const n = desc.options?.length || 0;
  // Fallback für Vorschauräume und ältere Sitzungen. Markt bleibt wie
  // bei der serverseitigen Schildverteilung an Position 1 modulo 3.
  const cycle = [null,'market','castle','temple','market','canyon','temple','market','village'];
  const place=desc.stop?.place;
  const type = place==='trail' ? null : place || cycle[(desc.index || 0) % cycle.length];
  if (n) return n >= 2 && n <= (type==='temple' || type==='canyon' || type==='village' ? 6 : 4) ? type : null;
  return desc.scale || desc.rank || desc.carry || desc.est || desc.well ? type : null;
}

export function blueprint(desc, standard, radius, seed) {
  const limits = Array(8).fill(radius);
  const n = standard.length;
  const adventure = desc.layout === 'adventure' && !!(n || desc.scale || desc.est || desc.rank || desc.carry || desc.well);
  const cooperative = adventure && !!desc.cooperative;
  if (!adventure) return { adventure, limits, sides: standard, qSide: 1, name: 'arena' };
  let name = 'court', sides = standard, qSide = 0;
  // Kurze Seiten am Eingang schaffen einen schmaleren Zugang. An den
  // Längsseiten bleibt Platz für Bilder und die Nischen rechts der Tore.
  const inset = (ks, depth) => ks.forEach(k => { limits[k] -= depth; });
  const depth = 2 + (seed >>> 3) % 4 * .5;
  const court = courtyardType(desc);
  if (court) {
    sides = n>=3 ? [6,7,1,2,3,5].slice(0,n) : n===2 ? [7,1] : [];
    return { adventure, name:court, limits, sides, qSide, cooperative, seed };
  }
  if (n === 2 && !desc.image) {
    name = 'fork'; sides = [7, 1];
    inset([3, 5], depth);
    inset([6], 2.5);
  } else if (n === 4 && !desc.image) {
    name = 'crossroads'; sides = [7,1,3,5];
  } else if (n === 3 && !desc.image && (seed & 1)) {
    name = 'fan'; sides = [7, 0, 1]; qSide = 2;
    inset([3, 5], depth);
  } else if (n) {
    qSide = n === 2 ? 0 : 1;
    if (!sides.includes(5)) inset([5], depth);
    if (!sides.includes(3)) inset([3], 2);
  } else {
    name = desc.scale ? 'avenue' : desc.rank || desc.carry ? 'forum' : desc.est ? 'terrace' : 'spring';
    inset([3, 5], depth);
    inset([2, 6], desc.well && !desc.image ? 6 : 2);
    if (!desc.image) inset([1, 7], 1.5);
  }
  // Freie Kanten für Schilder, Gänge und Tafeln garantieren.
  for (const k of sides) {
    limits[(k+1)%8] = radius;
    limits[(k+7)%8] = Math.max(limits[(k+7)%8], radius-2.5);
  }
  for (const k of desc.image ? [qSide, 7] : [qSide]) {
    for (const j of [(k+1)%8, (k+7)%8]) limits[j] = Math.max(limits[j], radius-1.5);
  }
  for (const k of [3, 5]) limits[k] = Math.max(limits[k], radius-3.5);
  return { adventure, name, limits, sides, qSide, cooperative, seed };
}

// Koordinaten der Abstimmung und des Holzbodens aus derselben Quelle.
export const AVENUE_Z = -7, AVENUE_HALF = 12;
const HALF_DEPTH = 2.45;
/** Bogen der Felder im Trage-Raum: nur so weit wie nötig, damit möglichst alle vom Start aus zu sehen sind */
export const carrySpan = (n) => Math.min(Math.PI * .82, (n-1) * Math.PI * .22);
export function votingDeck(radius, straight, span = Math.PI) {
  const half = straight ? AVENUE_HALF + 2.1 : span * radius / 2 + 2.1;
  // u läuft längs des Stegs, v quer. Im Bogen teilen sich benachbarte
  // Bohlen die gleiche radiale Kante, auch an der Innenseite.
  function point(u,v) {
    if (straight) return [u, AVENUE_Z + v];
    const a = u/radius;
    return [(radius-v)*Math.sin(a), -(radius-v)*Math.cos(a)];
  }
  function contains(x,z,margin) {
    if (straight) return Math.abs(x)<half+margin && Math.abs(z-AVENUE_Z)<HALF_DEPTH+margin;
    return Math.abs(Math.hypot(x,z)-radius)<HALF_DEPTH+margin &&
      Math.abs(Math.atan2(x,-z))*radius < half+margin;
  }
  return { half, point, contains };
}

// Holz, Maserung und Beschläge direkt in die Bodenkarte malen.
// Dadurch bleibt die Spielfläche eben und braucht keine zusätzlichen Meshes.
export function paintDeck(ctx, deck, rand, biome) {
  const { half, point } = deck;
  const wood = biome === 'frost' ? ['#936453','#b78564','#ae795d','#ca916b'] :
    biome === 'glut' ? ['#80443a','#8e5039','#a25d40','#955035'] :
    ['#ac6436','#ba7944','#a96238','#c68349','#b9723d'];
  const n = Math.round(2*half/.78), step = 2*half/n;
  function strip(u0,u1,v0,v1,fill) {
    ctx.fillStyle=fill;
    ctx.beginPath();
    ctx.moveTo(...point(u0,v0)); ctx.lineTo(...point(u1,v0));
    ctx.lineTo(...point(u1,v1)); ctx.lineTo(...point(u0,v1));
    ctx.closePath(); ctx.fill();
  }
  function dot(u,v,size,color) {
    ctx.fillStyle=color;
    ctx.beginPath(); ctx.arc(...point(u,v),size,0,Math.PI*2); ctx.fill();
  }
  ctx.save();
  for (let i=0;i<n;i++) {
    const a = i*step-half, b = a+step, mid = (a+b)/2;
    const back = -HALF_DEPTH + rand()*.105, front = HALF_DEPTH - rand()*.105;
    strip(a-.025,b+.025,back-.08,front+.17,'rgba(39,20,20,.6)');
    strip(a-.01,b+.01,back,front+.085,'#41232a');
    strip(a+.03,b-.025,back,front,rand.pick(wood));
    strip(a+.035,a+.085,back,front,'#f1b675');
    strip(b-.11,b-.02,back,front,'rgba(65,26,23,.4)');
    strip(a+.04,b-.035,back,back+.06,'#ffd191');
    strip(a+.04,b-.035,front-.1,front,'#733927');
    for(let j=0;j<12;j++) {
      const u = a + rand.range(.11,step-.12);
      const v = rand.range(-2.2,1.3), len = Math.min(2.2-v,rand.range(.55,3.8));
      ctx.strokeStyle = j%3 ? 'rgba(58,21,19,.31)' : 'rgba(255,214,129,.45)';
      ctx.lineWidth = rand.range(.018,.048);
      ctx.beginPath(); ctx.moveTo(...point(u,v));
      ctx.bezierCurveTo(...point(u+.1,v+len*.35),...point(u-.1,v+len*.7),...point(u,v+len));
      ctx.stroke();
    }
    for(const side of [-1,1]) {
      const v = side*1.98;
      strip(a-.01,b+.01,v-.13,v+.14,'#48262a');
      strip(a,b,v-.08,v+.06,'#93634a');
      strip(a,b,v-.095,v-.048,'#edb573');
      dot(mid,v,.109,'#412533');
      dot(mid,v-.026,.068,'#f6c97b');
    }
  }
  ctx.restore();
}
