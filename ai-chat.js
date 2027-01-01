'use strict';
const provider = require('./public/ai-provider');
const crypto = require('node:crypto');
const web = { 'http:': require('node:http'), 'https:': require('node:https') };
/** Wie fetch, aber ohne dessen feste Grenze von 5 Minuten bis zur Antwort. Weiterleitungen gelten als Fehler. */
const patient = (url, { headers, body, signal }) => new Promise((resolve, reject) => {
  const u = new URL(url), req = web[u.protocol].request(u, { method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, signal }, res =>
    resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, body: Object.assign(res, { cancel: () => res.destroy() }) }));
  req.on('error', reject);
  req.end(body);
});

module.exports = function chat({ DATA, mail, isHttps, parseCookies, rotation = localRotation(), orgs, route, auth, send, limited, konten, config, teachers,
  vault = require('./ai-vault')(DATA), run = provider.run, prompt = null }) {
  const running = new Map();
  // Lange Aufträge laufen im Hintergrund, ein Webserver davor trennt sonst nach 60 Sekunden. Ergebnis nur im Arbeitsspeicher, bis es abgeholt ist.
  const jobs = new Map(); // Konto → { id, result, timer }
  const forget = tid => { clearTimeout(jobs.get(tid)?.timer); jobs.delete(tid); };
  // Invalidate in-flight responses on key change, including jobs started before the admin reloads the UI.
  const watcher = setInterval(() => {
    if (!running.size) return;
    const generation = vault.generation();
    for (const job of running.values()) if (job.generation !== generation) job.controller.abort();
  }, 1000);
  watcher.unref();
  const oauth = require('./ai-oauth')(config);
  if (process.env.QUIZE_AI_KEY_DIR && vault.status() !== 'ready')
    console.warn('[QuizE] KI-Hauptschlüssel prüfen. Bisherige Server-KI-Zugänge sind gesperrt.');
  const fail = (status, error) => { throw Object.assign(new Error(error), { codeAI: status }); };
  const enabled = ['openai', 'claude'];
  if (config.aiEndpoint) enabled.push('compatible');
  if (config.aiGeminiApproved === true) enabled.push('gemini');
  // Unauthenticated LAN gateways must not be reachable through a private connection.
  const providers = o => enabled.filter(p => p !== 'compatible' || o || config.aiPersonalEndpoint === true);
  const personal = t => 'personal/' + t.id;
  const orgOwner = o => 'orgs/' + o.id;
  const ownerOf = (t, o) => o ? orgOwner(o) : personal(t);
  const member = (o, id) => o.aiMembership?.[id] || id;
  const month = () => new Date().toISOString().slice(0, 7);
  const allowed = (s, c, o, tid) => c.active && (!o || (Object.hasOwn(o.members, tid) &&
    !s.blocked.includes(member(o, tid)) && (c.grants[member(o, tid)] ?? c.standard ?? s.enabled)));
  const profile = c => ({ provider: c.provider, model: c.model, key: c.key, endpoint: c.endpoint });
  const usageFor = (c,o,id) => ({
    tokens:c.month === month() ? c.tokens?.[id] || 0 : 0,
    estimated:c.month === month() && !!c.estimated?.[id],
    tokenLimit:o ? c.tokenLimits?.[member(o,id)] ?? c.tokenLimit ?? null : null
  });
  const visible = c => ({ id: c.id, label: c.label, provider: c.provider, model: c.model,
    oauth: !!c.issuer, active: c.active, endpoint: c.endpoint, standard: c.standard, limit: c.limit, perUser: c.perUser,
    used: c.month === month() ? c.count : 0 });
  const current = (c,o) => (o || c.issuer || providers(o).includes(c.provider)) && (!c.issuer || c.issuer === oauth?.issuer) && enabled.includes(c.provider) && (c.provider !== 'compatible' || c.endpoint === config.aiEndpoint);
  const orgFor = (id, t, manage) => {
    const o = orgs.get(id);
    if (!o || !o.members || !(manage ? t.admin || o.members[t.id] === 'lead' : Object.hasOwn(o.members,t.id))) fail(403, 'Keine Freigabe.');
    return o;
  };
  function register(method, path, handler) {
    route(method, path, auth(async (req, res, ctx) => {
      try {
        const t = ctx.teacher;
        if (t.ephemeral || t.pupil || !t.id || !teachers()[t.id]) fail(403, 'Lehrkraftkonto erforderlich.');
        const result = await handler(t, ctx.body || {}, ctx.params, res, req);
        if (!res.destroyed) send(res, 200, result);
      } catch (e) {
        if (!res.destroyed) send(res, e.codeAI || 503, { error: e.codeAI ? e.message : 'KI-Speicher nicht verfügbar. Serververwaltung benachrichtigen.' });
      }
    }), { limit: 128 * 1024 });
  }
  const challenges = new Map();
  let rotating = false;
  function adminSession(t,req) {
    if (!t.admin || !teachers()[t.id]?.admin || !isHttps(req) || !parseCookies(req).ms_auth)
      fail(403,'Eine Admin-Sitzung über HTTPS ist erforderlich.');
    if (!rotation.available()) fail(503,'Schlüsselwechsel auf dem Server nicht freigeschaltet.');
    if (!mail?.works() || !mail.validEmail(t.email)) fail(503,'E-Mail-Versand und Admin-Adresse prüfen.');
    return crypto.createHash('sha256').update(parseCookies(req).ms_auth).digest('hex');
  }
  const audit = (t,text) => { konten.note(t.name,'KI-Hauptschlüssel · ' + text,{tid:t.id}); konten.flush(); };
  register('POST','/api/ai/rotation/code', async (t,b,p,res,req) => {
    const session = adminSession(t,req);
    if (rotating || limited('ai-rotate:'+t.id,1,60000) || limited('ai-rotate-hour:'+t.id,6,3600000))
      fail(429,'Bitte warten. Maximal ein Code pro Minute und sechs pro Stunde.');
    const code = String(crypto.randomInt(10000000,100000000));
    const c = { session, email:t.email, generation:vault.generation(), code, tries:5, expires:Date.now()+300000 };
    challenges.set(t.id,c);
    setTimeout(() => { if (challenges.get(t.id) === c) challenges.delete(t.id); },300000).unref();
    try {
      await mail.send({to:c.email, subject:'QuizE – Wechsel des KI-Hauptschlüssels', title:'Alle Server-KI-Zugänge trennen',
        text:'Dieser Code erlaubt einen neuen Hauptschlüssel für die gesamte Installation. Alle bisherigen Server-KI-Zugänge werden unbrauchbar.',
        code, note:'Fünf Minuten gültig. Niemals weitergeben.',footer:'Nicht angefordert? Bitte sofort die Serververwaltung informieren.'});
    } catch {
      if (challenges.get(t.id) === c) challenges.delete(t.id);
      fail(503,'Code konnte nicht zugestellt werden.');
    }
    audit(t,'Code angefordert');
    return {ok:true};
  });
  register('POST','/api/ai/rotation/confirm', async (t,b,p,res,req) => {
    const session = adminSession(t,req), c = challenges.get(t.id);
    if (rotating || !c || c.session !== session || c.email !== t.email || c.expires <= Date.now() ||
        c.generation !== vault.generation()) fail(403,'Bitte einen neuen Code anfordern.');
    if (--c.tries <= 0) challenges.delete(t.id);
    if (b.confirm !== 'ZURÜCKSETZEN' || typeof b.code !== 'string' || !/^[0-9]{8}$/.test(b.code) ||
        !crypto.timingSafeEqual(Buffer.from(c.code),Buffer.from(b.code))) {
      audit(t,'Bestätigung fehlgeschlagen');
      fail(403,c.tries ? 'Code oder Bestätigung falsch.' : 'Bitte einen neuen Code anfordern.');
    }
    challenges.clear();
    rotating = true;
    try {
      audit(t,'Wechsel gestartet');
      await rotation.run();
      const next = vault.generation();
      if (!next || next === c.generation) throw Error();
    } catch {
      audit(t,'Wechsel nicht bestätigt');
      fail(503,'Wechsel nicht bestätigt. Vor erneutem Versuch den Schlüsselstatus prüfen.');
    } finally { rotating = false; }
    audit(t,'Alle Server-KI-Zugänge getrennt');
    const notified = await mail.send({to:c.email,subject:'QuizE – KI-Hauptschlüssel gewechselt',title:'Neuer KI-Hauptschlüssel',
      text:'Alle bisherigen Server-KI-Zugänge wurden getrennt. Bitte alte Schlüssel und OAuth-Freigaben beim Anbieter widerrufen und Zugänge neu einrichten.'})
      .then(() => true,() => false);
    return {ok:true,notified};
  });
  register('GET','/api/ai/status', t => {
    if (!t.admin) fail(403, 'Nur für Admins.');
    return { rotation: rotation.available(), mailReady: !!mail?.works(), status: vault.status(), generation: vault.generation()?.slice(0,16) };
  });
  register('POST','/api/ai/acknowledge', (t, body) => {
    const gen = vault.generation();
    if (!t.admin || !gen || body.generation !== gen.slice(0,16)) fail(403, 'Keine Freigabe.');
    vault.acknowledge(gen);
    return { ok: true };
  });
  register('GET','/api/ai/connections', t => {
    const list = [];
    let disconnected = false;
    for (const o of [null, ...orgs.of(t.id).map(x => orgs.get(x.id))]) {
      const owner = ownerOf(t,o);
      if (!vault.exists(owner)) continue;
      vault.access(owner, false, s => {
        if (s.disconnected) disconnected = true;
        for (const c of s.connections) if (allowed(s,c,o,t.id) && current(c,o))
          list.push({ ...usageFor(c,o,t.id), id:c.id, label:c.label, model:c.model, provider:c.provider, endpoint:c.endpoint, orgId:o?.id, orgName:o?.name });
      });
    }
    return { list, disconnected };
  });

  function stop(owner, tid) {
    for (const job of running.values()) if ((!owner || job.owner === owner) && (!tid || job.tid === tid)) job.controller.abort();
  }
  if (oauth) {
    register('POST','/api/ai/oauth/start',(t,b) => {
      if (limited('ai-oauth:' + t.id,8,60000)) fail(429,'Bitte kurz warten.');
      const o = b.orgId ? orgFor(b.orgId,t,true) : null, owner = ownerOf(t,o);
      const rev = vault.access(owner,false,s => s.rev);
      return {url:oauth.start(t.id,owner,vault.generation(),rev)};
    });
    route('GET','/api/ai/oauth/callback',auth(async (req,res,{teacher:t,query}) => {
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Cache-Control','no-store');
      try {
        if (t.ephemeral || t.pupil || !teachers()[t.id]) throw Error();
        const result = await oauth.finish(t.id,vault.generation(),query);
        const live = teachers()[t.id];
        if (!live || result.generation !== vault.generation()) throw Error();
        const o = result.owner === personal(live) ? null : orgFor(result.owner.split('/')[1],live,true);
        vault.access(ownerOf(live,o),true,s => {
          if (result.rev !== s.rev || s.connections.length >= 20) throw Error();
          result.item.active = !o;
          s.connections.push(result.item);
        });
        konten.note(live.name,'KI · OAuth',o ? {oid:o.id} : {tid:live.id});
        konten.flush();
        res.writeHead(303,{Location:'/teacher#/'});
        res.end();
      } catch { send(res,403,{error:'Keine Freigabe.'}); }
    }));
  }
  function manage(path, isOrg) {
    register('GET',path,(t,_,p) => {
      const o = isOrg ? orgFor(p.id,t,true) : null;
      return vault.access(ownerOf(t,o),false,s => {
        const ids = o ? Object.keys(o.members) : [];
        return { oauth:oauth ? {origin:oauth.origin,model:oauth.model} : null, rev:s.rev, enabled:s.enabled, disconnected:s.disconnected, providers:providers(o), endpoint:o || oauth || config.aiPersonalEndpoint === true ? config.aiEndpoint : undefined,
          blocked:ids.filter(i => s.blocked.includes(member(o,i))),
          connections:s.connections.map(c => ({ ...visible(c),
            tokens:c.month === month() ? Object.values(c.tokens || {}).reduce((a,b)=>a+b,0) : 0,
            estimated:c.month === month() && Object.values(c.estimated || {}).some(Boolean),
            tokenLimit:c.tokenLimit ?? null,
            usage:Object.fromEntries(ids.map(i => [i,{ ...usageFor(c,o,i), override:c.tokenLimits?.[member(o,i)] ?? null }])), unavailable:!current(c,o),
            grants:Object.fromEntries(ids.map(i => [i,c.grants[member(o,i)] ?? null])) })) };
      });
    });
    register('PUT',path,(t,b,p) => {
      const o = isOrg ? orgFor(p.id,t,true) : null, owner = ownerOf(t,o);
      vault.access(owner,true,s => {
        if (s.rev !== b.rev) fail(409,'Einstellungen geändert. Bitte neu öffnen.');
        const c = s.connections.find(x => x.id === b.id);
        const invalid = () => fail(400,'Eingaben oder Mitgliedschaft prüfen.');
        const members = ids => ids.map(i => {
          if (!o || typeof i !== 'string' || !Object.hasOwn(o.members,i)) invalid();
          return member(o,i);
        });
        if (b.action === 'policy' && o && typeof b.enabled === 'boolean' && Array.isArray(b.blocked)) {
          s.enabled = b.enabled;
          s.blocked = members(b.blocked);
        } else if (b.action === 'add') {
          if (s.connections.length >= 20 || !providers(o).includes(b.provider) || typeof b.model !== 'string' ||
              !/^[\w.:-]{1,120}$/.test(b.model) || typeof b.label !== 'string' || !b.label.trim() || b.label.length > 64) invalid();
          const item = { id: crypto.randomUUID(), label:b.label.trim(), provider:b.provider, model:b.model,
            endpoint:b.provider === 'compatible' ? config.aiEndpoint : undefined, key:b.key,
            active: !o, standard:null, grants:{}, limit:100, perUser:20 };
          if (!validKey(item) || (!o && !item.key)) invalid();
          provider.request(item,'');
          s.connections.push(item);
        } else if (!c) invalid();
        else if (b.action === 'delete') s.connections.splice(s.connections.indexOf(c),1);
        else if (b.action === 'replace') {
          if (c.issuer || (!o && !b.key) || !validKey({ ...c, key:b.key })) invalid();
          c.key = b.key;
          c.active = !o;
          c.id = crypto.randomUUID();
        } else if (b.action === 'settings') {
          if (typeof b.active !== 'boolean' || ![true,false,null].includes(b.standard) ||
              ![b.limit,b.perUser].every(n => Number.isSafeInteger(n) && n > 0 && n <= 100000)) invalid();
          if (o && Object.hasOwn(b,'tokenLimit')) {
            const valid = n => Number.isSafeInteger(n) && n > 0 && n <= 1000000000;
            if (b.tokenLimit !== null && !valid(b.tokenLimit)) invalid();
            c.tokenLimit = b.tokenLimit;
            c.tokenLimits = {};
            for (const [id,n] of Object.entries(b.tokenLimits || {})) {
              if (!valid(n)) invalid();
              c.tokenLimits[members([id])[0]] = n;
            }
          }
          const grants = {};
          for (const [i,v] of Object.entries(b.grants || {})) {
            if (v !== true && v !== false) invalid();
            grants[members([i])[0]] = v;
          }
          Object.assign(c,{ active:b.active, standard:b.standard, limit:b.limit, perUser:b.perUser, grants });
        } else invalid();
      });
      stop(owner);
      konten.note(t.name, 'KI-Zugang · ' + b.action, o ? { oid:o.id } : { tid:t.id });
      konten.flush();
      return { ok:true };
    });
  }
  function validKey(c) {
    return typeof c.key === 'string' && (/^[!-~]{8,2048}$/.test(c.key) || (c.provider === 'compatible' && !c.key));
  }
  manage('/api/orgs/:id/ai',true);
  manage('/api/ai/personal',false);

  register('POST','/api/ai/chat',async (t,b,_,res) => {
    if (b.confirmed !== true || !provider.safeInput(b.input) || typeof b.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(b.requestId)) fail(400,'Freigabe oder anonymisierte Nachricht fehlt.');
    let input = b.input;
    const task = b.task != null;
    if (task) {
      const p = b.task, goals = Array.isArray(p.kompetenzen) ? p.kompetenzen : [];
      const texts = [p.staat,p.sprache,p.fach,p.thema,p.oberthema,p.hinweise,p.zielgruppe,p.land,...goals.flatMap(g => [g?.text,g?.note])].filter(Boolean);
      if (!prompt || typeof p !== 'object' || Array.isArray(p) || input.length > 6000 || !texts.every(provider.safeInput)) fail(400,'Freigabe oder anonymisierte Nachricht fehlt.');
      const video = p.art === 'video' ? provider.publicVideo(p.video) : '';
      if (p.art === 'video' && !video) fail(400,'Ungültige Angabe.');
      const create = p.intent === 'create';
      input = prompt({ ...p, region:'', kontext:create && p.context === true ? input : '', video, diagnose:create ? '' : input }, t);
    }
    if (limited('ai-chat:' + t.id,12,60000) || running.has(t.id)) fail(429,'Bitte kurz warten.');
    const o = b.orgId ? orgFor(b.orgId,t,false) : null, owner = ownerOf(t,o);
    const generation = vault.generation();
    if (!generation) fail(503,'KI-Speicher nicht verfügbar. Serververwaltung benachrichtigen.');
    const expired = vault.access(owner,false,s => {
      const c = s.connections.find(x => x.id === b.id);
      if (c?.issuer && current(c,o) && allowed(s,c,o,t.id) && c.expires < Date.now()+30000) return c;
    });
    if (expired) {
      try {
        await oauth.refresh(expired, tokens => vault.access(owner,'usage',s => {
          const c = s.connections.find(x => x.id === expired.id);
          if (!c || !c.active || c.issuer !== expired.issuer || c.refresh !== expired.refresh ||
              generation !== vault.generation()) throw Error();
          Object.assign(c,tokens);
        }));
      } catch { fail(403,'Freigabe abgelaufen.'); }
      if (!teachers()[t.id] || running.has(t.id) || res.destroyed || (o && orgs.get(o.id) !== o)) fail(403,'Freigabe abgelaufen.');
    }
    const target = vault.access(owner,'usage',s => {
      const c = s.connections.find(x => x.id === b.id);
      if (!c || !current(c,o) || !allowed(s,c,o,t.id)) fail(403,'Keine Freigabe für diese KI.');
      if (c.month !== month()) Object.assign(c,{ month:month(), count:0, users:{}, tokens:{}, estimated:{}, requests:[] });
      if (c.requests.includes(b.requestId)) fail(409,'Anfrage schon bearbeitet.');
      if (c.count >= c.limit || (c.users[t.id] || 0) >= c.perUser) fail(429,'Monatliches Anfragelimit erreicht.');
      const {tokens,tokenLimit} = usageFor(c,o,t.id);
      if (tokenLimit != null && tokens >= tokenLimit) fail(429,'Monatliches Tokenlimit erreicht.');
      c.count++;
      c.users[t.id] = (c.users[t.id] || 0) + 1;
      c.requests.push(b.requestId);
      return { profile:profile(c), month:c.month, remaining:tokenLimit == null ? null : tokenLimit - tokens };

    });
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (!task) res.once('close',cancel);
    running.set(t.id,{ tid:t.id, owner, controller, generation });
    const work = async () => { try {
      const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(task ? 9*60000 : 90000)]);
      const meter = {
        remaining:() => target.remaining,
        record({tokens,estimated}) {
          if (target.remaining != null) target.remaining -= tokens;
          if (generation !== vault.generation() || !vault.exists(owner)) return;
          vault.access(owner,'usage',s => {
            const c = s.connections.find(x => x.id === b.id);
            if (!c || c.month !== target.month) return;
            c.tokens ||= {};
            c.tokens[t.id] = (c.tokens[t.id] || 0) + tokens;
            if (estimated) (c.estimated ||= {})[t.id] = true;
          });
        }
      };
      const text = await run(target.profile,input,signal,{ meter, ...(task ? { task:true, send:patient } : {}) });
      if (signal.aborted || generation !== vault.generation() || !teachers()[t.id] ||
          (o && !orgs.get(o.id)?.members[t.id])) fail(403,'Freigabe abgelaufen.');
      if (target.profile.key && text.includes(target.profile.key)) fail(502,'Keine verwertbare Antwort.');
      return { text };
    } catch (e) {
      if (e.codeAI) throw e;
      if (e.tokenLimit) fail(429,'Das verbleibende Tokenlimit reicht für diesen Auftrag nicht aus.');
      fail(502, controller.signal.aborted ? 'Anfrage abgebrochen.' : e.cut ? 'Die Antwort war zu lang und ist unvollständig. Bitte weniger Elemente wählen.' : e.status === 429 ? 'Anbieterlimit erreicht.' :
        [401,403].includes(e.status) ? 'Anbieter hat den Zugang abgelehnt.' : 'Keine Antwort. Zugang und Modell prüfen.');
    } finally { running.delete(t.id); res.off('close',cancel); } };
    if (!task) return work();
    forget(t.id);
    const job = { id:b.requestId, result:null };
    jobs.set(t.id,job);
    work().then(r => r, e => ({ error:e.codeAI ? e.message : 'Keine Antwort. Zugang und Modell prüfen.', status:e.codeAI || 502 })).then(r => {
      job.result = r;
      job.timer = setTimeout(() => { if (jobs.get(t.id) === job) jobs.delete(t.id); }, 15*60000);
      job.timer.unref();
    });
    return { pending:true };
  });
  register('GET','/api/ai/chat/:id',(t,_,p) => {
    const job = jobs.get(t.id);
    if (!job || job.id !== p.id) fail(404,'Der Auftrag ist nicht mehr vorhanden. Bitte neu starten.');
    if (!job.result) return { pending:true };
    forget(t.id);
    if (job.result.error) fail(job.result.status,job.result.error);
    return job.result;
  });
  register('DELETE','/api/ai/chat/:id',(t,_,p) => {
    if (jobs.get(t.id)?.id === p.id) { running.get(t.id)?.controller.abort(); forget(t.id); }
    return { ok:true };
  });
  return { removeUser(tid) { stop(null,tid); forget(tid); vault.forget('personal/' + tid); },
    removeOrg(oid) { stop('orgs/' + oid); vault.forget('orgs/' + oid); },
    leave(oid,tid) { stop('orgs/' + oid,tid); } };
};

// The root-owned socket accepts one fixed request, never a command or a path.
function localRotation() {
  const dir = process.env.QUIZE_AI_KEY_DIR, path = dir + '/rotate.sock';
  return {
    available() {
      if (process.platform !== 'linux' || !/^\/etc\/quize-ai\/[a-f0-9]{16}$/.test(dir)) return false;
      try {
        const s = require('node:fs').lstatSync(path);
        return s.isSocket() && s.uid === 0 && (s.mode & 0o777) === 0o660;
      } catch { return false; }
    },
    run() {
      return new Promise((resolve,reject) => {
        const socket = require('node:net').createConnection(path);
        let reply = '';
        socket.setTimeout(10000,() => socket.destroy(Error()));
        socket.on('error',reject).on('connect',() => socket.write('DISCONNECT-ALL\n'))
          .on('data',data => { reply += data; })
          .on('close',() => reply === 'OK\n' ? resolve() : reject(Error()));
      });
    }
  };
}
