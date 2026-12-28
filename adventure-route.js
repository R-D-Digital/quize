'use strict';
const { randomInt } = require('node:crypto');

// Nachbarschaften gelten in beiden Richtungen. Die Reihenfolge der Fragen bleibt unangetastet.
const borders = {
  wald: ['herbst','moor','kueste','frost'],
  herbst: ['wald','moor','frost','kristall'],
  frost: ['wald','herbst','kristall'],
  kristall: ['frost','herbst','glut','moor','wueste'],
  glut: ['kristall','wueste','kueste'],
  wueste: ['glut','kristall','kueste'],
  kueste: ['wald','moor','wueste','glut'],
  moor: ['kueste','wald','herbst','kristall']
};
const places = ['village','market','castle','canyon','temple','trail'];
const neighbors = {
  village:['market','castle','trail'], market:['castle','village','trail'],
  castle:['market','canyon','village','temple'], canyon:['temple','castle','trail'],
  temple:['canyon','trail','castle'], trail:['village','market','canyon','temple']
};

function planRoute(questions, playable, roll=randomInt) {
  const pick=list=>list[roll(list.length)];
  const stops=[];
  const path=[];
  let biome=pick(Object.keys(borders)), remaining=0;
  for (const [index,q] of questions.entries()) {
    if (!playable(q)) continue;
    if (!remaining) {
      if (path.length) {
        const adjacent=borders[biome];
        const fresh=adjacent.filter(id=>!path.slice(-4).includes(id));
        biome=pick(fresh.length ? fresh : adjacent.filter(id=>id!==path.at(-2)));
      }
      path.push(biome);
      remaining=2+roll(2);
    }
    remaining--;
    const wide=['choice','quiz'].includes(q.type) && q.options.length>4;
    const prev=stops.at(-1)?.place;
    const allowed=places.filter(p=>p!==prev && !(wide && ['castle','market'].includes(p)));
    const nearby=allowed.filter(p=>neighbors[prev]?.includes(p));
    const varied=nearby.filter(p=>p!==stops.at(-2)?.place);
    const place=pick(varied.length ? varied : nearby.length ? nearby : allowed);
    stops.push({index,biome,place});
  }
  // Keine Texte, Antworten oder Fragen-IDs an Nachbarräume weitergeben.
  const brief=s=>s && {biome:s.biome,place:s.place};
  const route={};
  stops.forEach((s,i)=>{
    route[s.index]={...brief(s),step:i+1,total:stops.length,prev:brief(stops[i-1]),next:brief(stops[i+1])};
  });
  return route;
}
module.exports={planRoute,borders};
