/* QuizE – Lernlandkarten: Wege und Plätze der Hotspots, für das Tabellen-Spiel (league-map.js) und die Gliederung (shared.js → mapAgenda).
 * Die Bilder kommen aus dem Feature-Paket „Lernlandkarten“ (features.js); ob es da ist, sagt LearnMaps.on in shared.js. */
'use strict';

const MapRoutes = (() => {
  /* Wege in Bildpunkten (1920 × 1080), an den fertigen Bildern gemessen, je Design und Landschaft. Wer ein Bild austauscht, misst den Weg neu.
     nah = 1 bis 5 Hotspots (from und to = Plätze des ersten und letzten bei fünf); weit = 6 bis 12 auf drei Reihen, [x, y, 1] = Platz bei zwölf.
     Bei jeder Anzahl bekommt jeder Hotspot ein gleich langes Stück des Weges (place).
     size: Kreis, Breite, Schrift, Figur als Anteil der Breite, dazu die Mindestgröße in px */
  const MAX = 12, NEAR = 5;
  const near = (...y) => ({ pts: [-60, 180, 410, 690, 1000, 1260, 1520, 1700].map((x, i) => [x, y[i]]), from: 170, to: 1560, size: { m: [0.088, 78], b: [0.16, 164], f: [0.0125, 13], a: [0.052, 48] } });
  /** y = Höhe der 12 Plätze in der Reihenfolge des Weges, right und left = äußerster Punkt der beiden Kehren, turns = deren Höhe */
  const far = (y, right, left, turns = [703, 436]) => { const p = [365, 760, 1160, 1545, 1545, 1160, 760, 365, 365, 760, 1160, 1555].map((x, i) => [x, y[i], 1]);
    return { far: true, pts: [...p.slice(0, 4), [right, turns[0]], ...p.slice(4, 8), [left, turns[1]], ...p.slice(8)], size: { m: [0.068, 72], b: [0.14, 150], f: [0.0115, 13], a: [0.05, 54] } }; };
  const WEIT = far([850, 835, 858, 840, 565, 585, 560, 580, 290, 305, 280, 295], 1650, 262);
  const ROUTES = {
    legende: { nah: { dorf: near(646, 640, 604, 646, 603, 637, 594, 565), wald: near(698, 690, 647, 683, 635, 669, 612, 581),
      wueste: near(657, 647, 607, 644, 592, 628, 573, 537), dschungel: near(694, 688, 647, 687, 635, 668, 609, 577) }, weit: { dorf: WEIT, wald: WEIT, wueste: WEIT, dschungel: WEIT } },
    pixel: { nah: { dorf: near(672, 662, 632, 678, 632, 676, 644, 608), wald: near(700, 692, 656, 698, 644, 696, 644, 594), wueste: near(664, 642, 608, 652, 604, 648, 594, 550), dschungel: near(690, 680, 650, 692, 648, 688, 632, 608) },
      weit: { dorf: far([898, 878, 910, 896, 600, 626, 586, 588, 312, 326, 294, 306], 1696, 274),
      wald: far([862, 852, 870, 862, 582, 602, 574, 576, 280, 302, 282, 294], 1672, 246),
      wueste: far([870, 866, 884, 872, 588, 606, 590, 591, 306, 324, 298, 304], 1698, 262),
      dschungel: far([856, 842, 860, 850, 576, 590, 562, 574, 288, 302, 278, 292], 1670, 270) } },
    comic: { nah: { dorf: near(656, 648, 620, 659, 619, 652, 618, 587), wald: near(702, 692, 666, 706, 656, 686, 650, 615), wueste: near(676, 668, 629, 666, 619, 656, 612, 570), dschungel: near(695, 690, 654, 692, 637, 674, 616, 584) },
      weit: { dorf: far([868, 851, 880, 860, 578, 595, 563, 570, 296, 314, 282, 294], 1675, 266),
      wald: far([861, 839, 860, 850, 575, 592, 568, 566, 286, 304, 281, 288], 1673, 260),
      wueste: far([850, 836, 860, 845, 564, 582, 559, 580, 294, 309, 280, 296], 1658, 266),
      dschungel: far([851, 838, 864, 853, 574, 594, 559, 578, 290, 304, 278, 294], 1660, 264) } },
    papier: { nah: { dorf: near(650, 644, 618, 654, 615, 648, 616, 582), wald: near(688, 684, 650, 696, 648, 689, 640, 601), wueste: near(668, 660, 626, 668, 620, 656, 610, 569), dschungel: near(694, 692, 660, 700, 659, 692, 637, 599) },
      weit: { dorf: far([875, 863, 894, 886, 596, 626, 587, 576, 314, 331, 307, 311], 1678, 274),
      wald: far([878, 852, 872, 868, 584, 613, 583, 578, 288, 308, 280, 296], 1669, 262),
      wueste: far([874, 858, 882, 864, 586, 610, 589, 592, 313, 328, 302, 315], 1666, 265),
      dschungel: far([860, 842, 868, 860, 584, 596, 558, 573, 305, 320, 292, 311], 1670, 259) } },
    filz: { nah: { dorf: near(638, 634, 622, 673, 651, 680, 675, 634), wald: near(704, 683, 668, 712, 658, 710, 694, 640), wueste: near(674, 671, 642, 684, 645, 682, 643, 596), dschungel: near(686, 690, 680, 714, 680, 710, 679, 638) },
      weit: { dorf: far([926, 912, 936, 916, 628, 658, 630, 606, 354, 372, 348, 346], 1712, 270, [772, 474]),
      wald: far([890, 863, 893, 886, 596, 620, 600, 586, 312, 320, 298, 315], 1688, 262, [741, 436]),
      wueste: far([920, 900, 928, 915, 643, 660, 632, 614, 342, 359, 346, 362], 1698, 260, [779, 478]),
      dschungel: far([866, 852, 880, 872, 596, 602, 568, 572, 336, 328, 311, 328], 1682, 280, [734, 436]) } },
    nacht: { nah: { dorf: near(676, 670, 645, 681, 642, 677, 647, 612), wald: near(690, 682, 653, 696, 648, 692, 648, 602), wueste: near(678, 670, 633, 682, 631, 668, 627, 604), dschungel: near(700, 694, 668, 708, 670, 704, 650, 614) },
      weit: { dorf: far([918, 902, 933, 916, 631, 656, 621, 602, 342, 354, 332, 335], 1686, 280, [774, 472]),
      wald: far([878, 846, 872, 871, 584, 602, 582, 572, 291, 308, 284, 298], 1680, 265, [728, 432]),
      wueste: far([874, 857, 886, 864, 586, 606, 596, 588, 316, 326, 302, 314], 1673, 266, [725, 452]),
      dschungel: far([862, 841, 867, 860, 585, 595, 560, 566, 294, 322, 294, 312], 1673, 237, [722, 430]) } },
    sanft: { nah: { dorf: near(654, 648, 620, 661, 622, 656, 626, 590), wald: near(690, 682, 654, 696, 650, 693, 650, 607), wueste: near(666, 660, 627, 670, 621, 658, 617, 573), dschungel: near(708, 703, 676, 714, 676, 709, 663, 626) },
      weit: { dorf: far([908, 896, 937, 922, 640, 664, 620, 602, 336, 352, 326, 330], 1688, 280, [781, 469]),
      wald: far([879, 854, 877, 872, 587, 616, 584, 576, 288, 306, 278, 296], 1676, 262, [730, 432]),
      wueste: far([874, 855, 884, 872, 590, 614, 590, 586, 319, 327, 301, 321], 1682, 270, [731, 452]),
      dschungel: far([865, 844, 868, 862, 590, 600, 556, 572, 307, 320, 294, 314], 1672, 254, [726, 440]) } },
    tafel: { nah: { dorf: near(658, 656, 635, 674, 634, 663, 644, 608), wald: near(705, 692, 666, 708, 660, 708, 682, 642), wueste: near(697, 698, 678, 722, 675, 712, 666, 612), dschungel: near(726, 732, 706, 746, 706, 746, 689, 649) },
      weit: { dorf: far([934, 915, 943, 932, 642, 676, 637, 620, 355, 370, 344, 354], 1696, 268, [787, 488]),
      wald: far([898, 877, 896, 894, 604, 629, 594, 589, 302, 316, 292, 309], 1686, 258, [749, 446]),
      wueste: far([916, 904, 930, 917, 649, 660, 642, 628, 348, 366, 344, 362], 1695, 252, [783, 488]),
      dschungel: far([876, 860, 887, 882, 604, 613, 571, 580, 318, 336, 318, 334], 1694, 261, [743, 449]) } },
    heft: { nah: { dorf: near(654, 648, 624, 658, 622, 658, 639, 603), wald: near(686, 684, 654, 695, 652, 694, 648, 602), wueste: near(677, 664, 630, 671, 626, 662, 617, 572), dschungel: near(711, 711, 680, 718, 680, 713, 658, 619) },
      weit: { dorf: far([881, 867, 901, 892, 599, 630, 590, 562, 314, 335, 310, 316], 1684, 270, [746, 438]),
      wald: far([877, 860, 879, 876, 589, 615, 584, 575, 292, 314, 288, 306], 1682, 260, [732, 434]),
      wueste: far([874, 858, 884, 866, 590, 612, 590, 586, 314, 328, 300, 314], 1664, 262, [728, 450]),
      dschungel: far([865, 846, 872, 867, 590, 600, 565, 574, 315, 331, 302, 318], 1680, 262, [728, 444]) } },
    pinnwand: { nah: { dorf: near(666, 658, 628, 669, 632, 670, 649, 618), wald: near(714, 708, 680, 735, 686, 736, 698, 640), wueste: near(686, 682, 648, 695, 647, 684, 648, 604), dschungel: near(712, 718, 694, 736, 697, 732, 690, 652) },
      weit: { dorf: far([936, 920, 949, 948, 647, 663, 620, 584, 330, 354, 333, 346], 1694, 286, [798, 457]),
      wald: far([902, 885, 918, 907, 622, 645, 604, 590, 308, 328, 304, 324], 1672, 263, [764, 449]),
      wueste: far([896, 896, 926, 912, 632, 644, 626, 604, 341, 346, 314, 342], 1689, 256, [772, 472]),
      dschungel: far([906, 881, 906, 893, 628, 635, 594, 596, 324, 344, 324, 346], 1678, 262, [760, 460]) } },
    pop: { nah: { dorf: near(663, 660, 632, 666, 631, 664, 644, 608), wald: near(689, 682, 653, 696, 649, 692, 646, 603), wueste: near(668, 660, 626, 668, 618, 656, 612, 570), dschungel: near(698, 691, 668, 704, 666, 704, 654, 610) },
      weit: { dorf: far([888, 870, 906, 901, 607, 638, 594, 576, 325, 346, 320, 326], 1685, 275, [754, 450]),
      wald: far([878, 866, 886, 878, 594, 626, 595, 572, 296, 315, 288, 303], 1682, 266, [736, 434]),
      wueste: far([874, 858, 882, 864, 586, 614, 590, 592, 312, 327, 302, 314], 1668, 262, [725, 452]),
      dschungel: far([861, 841, 868, 859, 583, 596, 557, 569, 304, 321, 293, 310], 1674, 260, [721, 436]) } },
    formen: { nah: { dorf: near(674, 672, 648, 684, 649, 682, 662, 622), wald: near(714, 704, 673, 718, 676, 716, 668, 622), wueste: near(686, 684, 650, 692, 645, 686, 644, 601), dschungel: near(708, 706, 682, 718, 683, 716, 667, 627) },
      weit: { dorf: far([916, 902, 936, 924, 633, 661, 619, 594, 344, 362, 338, 346], 1680, 272, [778, 469]),
      wald: far([882, 863, 882, 878, 592, 622, 590, 580, 297, 314, 286, 306], 1684, 264, [735, 438]),
      wueste: far([880, 864, 888, 871, 592, 613, 595, 588, 321, 330, 306, 325], 1668, 268, [732, 454]),
      dschungel: far([864, 847, 872, 868, 590, 598, 563, 574, 312, 329, 305, 318], 1677, 260, [729, 443]) } },
    magazin: { nah: { dorf: near(644, 644, 623, 654, 617, 647, 618, 588), wald: near(686, 682, 656, 697, 652, 693, 648, 604), wueste: near(668, 658, 628, 670, 623, 659, 616, 574), dschungel: near(703, 702, 671, 712, 672, 704, 650, 612) },
      weit: { dorf: far([884, 870, 903, 898, 605, 631, 591, 572, 316, 335, 310, 316], 1690, 272, [752, 444]),
      wald: far([881, 858, 878, 870, 590, 614, 586, 578, 289, 310, 282, 296], 1678, 260, [730, 434]),
      wueste: far([882, 864, 890, 872, 594, 623, 604, 604, 331, 340, 312, 327], 1674, 266, [733, 468]),
      dschungel: far([860, 842, 868, 860, 584, 596, 556, 570, 304, 321, 292, 312], 1672, 261, [722, 437]) } },
  };
  ROUTES.klar = ROUTES.magazin; // „Klar“ nutzt die Bilder von „Magazin“
  ROUTES.campus = ROUTES.formen; // „Prisma“ nutzt die Bilder von „Formen“
  ROUTES[''] = ROUTES.pop; // „Standard“ (kein Design gewählt) nutzt die Bilder von „Pop“
  /* glatte Kurve durch alle Punkte: path, at = Stelle jedes Hotspots darin, dist = Strecke bis zu jedem Punkt */
  for (const R of new Set(Object.values(ROUTES).flatMap((d) => [...Object.values(d.nah), ...Object.values(d.weit)]))) {
    const P = R.pts; R.path = []; R.full = [];
    P.forEach((b, i) => {
      if (b[2]) R.full.push(R.path.length);
      const d = P[i + 1]; if (!d) { R.path.push(b); return; }
      const a = P[i - 1] || b, e = P[i + 2] || d;
      for (let k = 0; k < 24; k++) { const t = k / 24; R.path.push([0, 1].map((j) => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t * t * t))); }
    });
    R.dist = R.path.reduce((s, p, i) => { s.push(i ? s[i - 1] + Math.hypot(p[0] - R.path[i - 1][0], p[1] - R.path[i - 1][1]) : 0); return s; }, []);
  }
  const LANDS = ['dorf', 'wald', 'wueste', 'dschungel'];
  /** Weg für m Hotspots; style = Design ('' = Standard). „schlicht“ (Gliederung, plain-maps.js) läuft wie „Dorf“ */
  const route = (style, land, m) => (ROUTES[style] || ROUTES.legende)[m <= NEAR ? 'nah' : 'weit'][land === 'schlicht' ? 'dorf' : land];
  /** Kreise sind in manchen Designs 10 % größer (style.css) */
  const wide = (style) => (/^(papier|filz|sanft|tafel|heft|pinnwand|pop|formen|magazin|klar|campus|)$/.test(style) ? 0.55 : 0.5);
  /** Kreis und Schild eines Hotspots an p, in Bildpunkten: [links, oben, rechts, unten]. Maße M: s Maßstab, m Kreis, b Breite, f Schrift, r Radius als Anteil von m, l Zeilen */
  const boxes = ([x, y], { s, m, b, f, r: k, l = 2 }) => { const r = m * k / s, c = y - m * 0.2 / s, w = b / 2 / s; return [[x - r, c - r, x + r, c + r], [x - w, c, x + w, c + (m / 2 + f * 1.18 * l + 14) / s]]; };
  const hits = (A, B) => A.some((a) => B.some((c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3]));
  /** m Hotspots so auf den Weg R setzen, dass jeder ein gleich langes Stück bekommt; alle bleiben im sichtbaren Teil. free(i) = genug Platz neben Hotspot i */
  function place(R, m, M, free = () => true) {
    const half = M.W / M.s / 2, edge = (M.b / 2 + 12) / M.s, lo = 960 - half + edge, hi = 960 + half - edge;
    const set = (at) => { R.at = at; R.spots = at.map((i) => R.path[i]); };
    const nearest = (x, a = 0, z = R.path.length - 1) => { let k = a; for (let i = a; i <= z; i++) if (Math.abs(R.path[i][0] - x) < Math.abs(R.path[k][0] - x)) k = i; return k; };
    if (!R.far) {
      const d = (R.to - R.from) / 4 * NEAR / m, x0 = R.from - (R.to - R.from) / 8, from = Math.max(x0 + d / 2, lo), to = Math.min(x0 + d * (m - 0.5), hi);
      return set(Array.from({ length: m }, (_, i) => nearest(m === 1 ? (from + to) / 2 : from + (to - from) * i / (m - 1))));
    }
    // Weit: gleiche Strecke zwischen allen, auch durch die Kehren (vor dem ersten und nach dem letzten Platz gehört noch ein halbes Zwölftel zum Weg)
    const end = R.dist[R.dist.length - 1], pad = end / (MAX - 1) / 2, d = (end + 2 * pad) / m;
    set(Array.from({ length: m }, (_, i) => R.dist.reduce((k, x, j) => (Math.abs(x - d * (i + 0.5) + pad) < Math.abs(R.dist[k] - d * (i + 0.5) + pad) ? j : k), 0)));
    const own = R.spots.map((p) => boxes(p, M)), clear = R.spots.every((p, i) => p[0] >= lo && p[0] <= hi && own.every((o, j) => j <= i || !hits(own[i], o)) && free(i));
    if (clear) return;
    // Zu eng (schmaler Bildschirm, Schilder an den Kehren): gleich viele je Reihe, jede Reihe gleichmäßig gefüllt
    const q = Math.floor(m / 3), r = m % 3, at = [], [a, z] = [Math.max(168, lo - (hi - lo) / 6), Math.min(1742, hi + (hi - lo) / 6)];
    [q + (r === 2), q + (r === 1), q + (r === 2)].forEach((n, row) => { for (let i = 0; i < n; i++) { const x = Math.min(hi, Math.max(lo, a + (z - a) * (i + 0.5) / n)); at.push(nearest(row === 1 ? 1910 - x : x, R.full[row * 4], R.full[row * 4 + 3])); } });
    set(at);
  }
  return { ROUTES, LANDS, MAX, NEAR, route, wide, boxes, hits, place };
})();
