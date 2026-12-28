'use strict';

// Eine Wiederholung ist eine Einblendung über dem aktuellen Schritt. Die ursprüngliche
// Antwort bleibt bis zur Auswertung intakt. Pro falscher Antwort gibt es einen Versuch.
function create({s,owner,members,index,automatic,worldRoom,id,minSec=()=>0}) {
  const manual=owner.chancePending;
  delete owner.chancePending;
  if (!s.world || s.phase==='ended' || (!manual && !automatic)) return;
  const candidates=[];
  for (const [pos,q] of s.survey.questions.entries()) {
    if (pos>index || q.type!=='quiz' || q.multi || !worldRoom(q) || q.at!=null) continue;
    const answers=s.answers.get(q.id);
    if (!answers?.size) continue;
    const eligible=members.filter(p=>{
      const a=answers.get(p.id);
      return a && !a.correct && !a.retried;
    });
    if (eligible.length) candidates.push({pos,eligible});
  }
  // Mit Abstand wiederholen, falls eine frühere Aufgabe infrage kommt.
  const earlier=candidates.filter(x=>x.pos!==index);
  const pool=earlier.length?earlier:candidates;
  if (!pool.length) return;
  const {pos,eligible}=pool[Math.floor(Math.random()*pool.length)];
  const q=s.survey.questions[pos], total=1000*Math.max(minSec(q),q.time || 30);
  const c={pos,id:'retry'+id(),eligible:eligible.map(p=>p.id),attempts:{},
    deadline:Date.now()+total,total,closed:false,delta:0};
  owner.chance=c;
  return c;
}

function record(c,q,pid,raw,perm,points) {
  if (c.closed || Date.now()>c.deadline || raw.qid!==c.id || !c.eligible.includes(pid) || c.attempts[pid])
    return 'Diese zweite Chance ist nicht mehr offen.';
  const i=Array.isArray(raw.value) && raw.value.length===1 ? raw.value[0] : null;
  if(!Number.isInteger(i) || i<0 || i>=q.options.length) return 'Bitte ein Tor wählen.';
  const v=perm?perm[i]:i;
  c.attempts[pid]={value:[v],correct:q.correct.includes(v),at:Date.now(),points:0,potential:points};
}

function settle(s,c,members,run,maxPoints) {
  if(c.closed) return;
  c.closed=true;
  const q=s.survey.questions[c.pos], answers=s.answers.get(q.id);
  const prevTeam=!run && s.coopRes[q.id];
  let changed=false;
  for(const p of members) {
    if(!c.eligible.includes(p.id)) continue;
    const a=answers?.get(p.id), vote=c.attempts[p.id];
    if(!a || a.correct || a.retried) continue;
    a.retried=true;
    if(!vote?.correct) continue;
    changed=true;
    a.value=vote.value;
    a.correct=true;
    a.at=vote.at;
    a.secs=Math.max(0,Math.round((vote.at-c.deadline+c.total)/100)/10);
    if(!run && !prevTeam) {
      vote.points=Math.max(0,vote.potential-a.points);
      p.score+=vote.points;
      a.points+=vote.points;
    }
  }
  if(!run && !prevTeam) return;
  const votes=members.map(p=>answers?.get(p.id)).filter(Boolean);
  const n=prevTeam?.n || Math.max(votes.length,...votes.map(a=>a.teamSize||0));
  const hit=votes.filter(a=>a.correct).length;
  const counts=q.options.map(()=>0);
  for(const a of votes) counts[a.value[0]]++;
  const majority=counts.findIndex(v=>2*v>n);
  const prior=prevTeam ? prevTeam.points : Math.max(0,...votes.map(a=>a.points));
  const ok=prevTeam ? hit*2>n : q.correct.includes(majority);
  const possible=prevTeam ? Math.round(maxPoints(q)*hit/Math.max(1,n)) : maxPoints(q);
  const points=changed && ok ? Math.max(prior,possible) : prior;
  c.delta=points-prior;
  c.result={ok:ok || prior>0,n,hit,majority,points:c.delta};
  if(prevTeam) Object.assign(prevTeam,{hit,ok:c.result.ok,points});
  if(run) run.score+=c.delta;
  for(const p of members) {
    const a=answers?.get(p.id);
    if(a) a.points=points;
    if(run) p.score=run.score;
    else if(a) p.score+=c.delta;
  }
}
module.exports={create,record,settle};
