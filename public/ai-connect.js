'use strict';
const QuizAI = (() => {
  const names = { openai:'OpenAI API', claude:'Claude API', gemini:'Gemini API', compatible:'Chat Completions' };
  const button = (text, onclick, primary = false) => h('button.btn' + (primary ? '.primary' : ''), { type:'button', onclick }, text);
  const field = (label, el) => h('label.qai-field', h('span',label), el);
  const input = (placeholder, type = 'text') => h('input.input', { placeholder, type, autocomplete:'off', spellcheck:false });
  const check = checked => h('input', { type:'checkbox', checked });
  const option = (v, name) => h('option', { value:v }, name);
  const tri = v => {
    const sel = h('select.input', option('','Standard'), option('yes','Freigeben'), option('no','Sperren'));
    sel.value = v == null ? '' : v ? 'yes' : 'no';
    return sel;
  };
  const value = sel => sel.value ? sel.value === 'yes' : null;
  const secure = () => window.isSecureContext || location.protocol === 'capacitor:';
  // Im Menü nur tatsächlich nutzbare Zugänge anbieten. Keine Schlüssel zwischenspeichern.
  let accessFor = null, version = 0;
  const hasAccess = () => !!user && accessFor === user && (!!window.LocalWork || !window.lessonStore?.offline());
  async function refreshAccess() {
    if (typeof user === 'undefined') return; // separater Gerätechat ohne Plattformkonto
    const who = user, mine = ++version;
    let available = false;
    try {
      if (window.LocalWork) {
        const plugins = window.Capacitor?.Plugins;
        available = !!plugins?.CapacitorHttp && (await plugins.SecureStoragePlugin.keys()).value.includes('quize-ai-device-v1');
      } else if (who?.id && !who.pupil && !who.ephemeral && !window.lessonStore?.offline()) {
        available = !!(await api('/api/ai/connections')).list.length;
      }
    } catch { /* Ohne erreichbaren Zugang bleibt die Einrichtung im Kontomenü. */ }
    if (version === mine) accessFor = available ? who : null;
  }
  const usageText = c => {
    if (!c) return '';
    const n = value => value.toLocaleString();
    return 'Tokens im Monat (UTC)' + ' · ' + (c.estimated ? '≈ ' : '') + n(c.tokens || 0) +
      (c.tokenLimit == null ? '' : ' / ' + n(c.tokenLimit));
  };
  const tokenInput = (value, hint) => {
    const el = input(hint,'number');
    el.min = 1; el.max = 1000000000; el.step = 1;
    el.value = value ?? '';
    return el;
  };
  async function updateUsage(c, el, selected) {
    try {
      const row = (await api('/api/ai/connections')).list.find(x => x.id === c.id);
      if (row) {
        Object.assign(c,row);
        if (selected() === c) el.textContent = usageText(c);
      }
    } catch { /* Bei der nächsten Auswahl erneut laden. */ }
  }
  async function notice(el, showReady = false) {
    try {
      const r = await api('/api/ai/status');
      el.replaceChildren();
      if (r.status === 'ready') {
        if (showReady) el.append(h('div.ld-status', {role:'status'}, icon('check'),
          h('span', h('b','Geprüft'), ' · Kennung ' + r.generation)));
      } else {
        const changed = r.status === 'changed';
        el.append(h('div.adm-warn.dash-warn', {role:'alert'}, changed ?
          'KI-Hauptschlüssel gewechselt. Alle bisherigen Server-KI-Zugänge wurden getrennt. Alte Schlüssel beim Anbieter widerrufen und Zugänge neu einrichten.' :
          'KI-Speicher gesperrt. Zuerst Serverinstallation und Leserechte prüfen. ' +
          (r.rotation ? 'Ersatz in der Verwaltung möglich.' : 'Für Ersatz oder Freischaltung ist ein lokaler Root-Befehl erforderlich.'),
          changed ? button('Verstanden', async () => {
            try { await api('/api/ai/acknowledge',{body:{ generation:r.generation }}); await notice(el,showReady); }
            catch { toast('Status erneut prüfen.','error'); }
          }) : null));
      }
      if (!showReady || !r.rotation) return;
      if (!r.mailReady || location.protocol !== 'https:') {
        el.append(h('p.muted','Für den Schlüsselwechsel sind HTTPS und ein geprüfter E-Mail-Versand erforderlich.'));
        return;
      }
      const trigger = h('button.btn', { type:'button', 'aria-haspopup':'dialog',
        onclick:() => rotationDialog(el,trigger) }, icon('lock'), ' KI-Hauptschlüssel neu erzeugen');
      el.append(h('div.adm-acts', trigger));
    } catch { if (showReady) el.replaceChildren(h('p.ai-err','KI-Schlüsselstatus nicht verfügbar.')); }
  }

  function rotationDialog(el,trigger) {
    let closed = false, saving = false;
    modal(close => {
      const step = h('p.muted',{role:'status'},'Schritt 1 von 2 · Auswirkungen prüfen');
      const warning = h('div',
        h('p',h('strong','Alle bisherigen Server-KI-Zugänge werden getrennt.')),
        h('p.muted','Das betrifft persönliche Zugänge und alle Organisationen. Freigaben und Zähler werden zurückgesetzt. Präsentationen bleiben erhalten.'),
        h('p.muted','Nach dem Wechsel musst du alte Zugangsdaten beim Anbieter widerrufen und die Zugänge in QuizE neu einrichten.'));
      const code = h('input.input.code-input.wide',{size:8,inputmode:'numeric',autocomplete:'one-time-code',placeholder:'12345678',maxlength:12});
      const word = h('input.input',{size:12,autocomplete:'off',spellcheck:false});
      const resend = h('button.btn.small.ghost',{type:'button',onclick:() => submit(true)},'Neuen Code senden');
      const fields = h('div',{hidden:true},
        h('p.muted','Wir haben den achtstelligen Code an deine Admin-Adresse gesendet. Er gilt fünf Minuten.'),
        h('label.field',h('span','Code aus der E-Mail'),code),
        h('label.field',h('span','Zur Bestätigung ZURÜCKSETZEN eingeben'),word),resend);
      const error = h('div',{role:'alert'});
      const cancel = button('Abbrechen',close);
      const ok = h('button.btn.primary',{type:'submit',autofocus:true},'Code per E-Mail senden');
      const form = h('form',{novalidate:true,onsubmit:e => { e.preventDefault(); submit(fields.hidden); }},
        step,warning,fields,error,h('div.insp-actions',cancel,ok));
      async function submit(request) {
        if (closed || ok.disabled) return;
        error.textContent = ''; error.className = '';
        const digits = code.value.replace(/\s/g,'');
        if (!request && !/^[0-9]{8}$/.test(digits)) {
          error.className = 'error-msg'; error.textContent = 'Bitte gib die acht Ziffern aus der E-Mail ein.';
          code.focus(); return;
        }
        if (!request && word.value !== 'ZURÜCKSETZEN') {
          error.className = 'error-msg'; error.textContent = 'Bitte gib ZURÜCKSETZEN in Großbuchstaben ein.';
          word.focus(); return;
        }
        saving = !request;
        if (saving) trigger.disabled = true;
        ok.disabled = resend.disabled = true;
        cancel.disabled = saving;
        ok.textContent = request ? 'Code wird gesendet …' : 'Schlüssel wird erzeugt …';
        try {
          if (request) {
            await api('/api/ai/rotation/code',{body:{}});
            if (closed) return;
            step.textContent = fields.hidden ? 'Schritt 2 von 2 · Wechsel bestätigen' : 'Schritt 2 von 2 · Neuer Code gesendet';
            warning.hidden = true;
            fields.hidden = false;
            ok.className = 'btn danger';
            code.value = word.value = '';
            code.focus();
          } else {
            const result = await api('/api/ai/rotation/confirm',{body:{code:digits,confirm:word.value}});
            close();
            if (el.isConnected) await notice(el,true);
            toast(result.notified ? 'Neuer KI-Hauptschlüssel erstellt. Bestätigung per E-Mail versendet.' :
              'Neuer KI-Hauptschlüssel erstellt. Bestätigungsmail konnte nicht versendet werden.',result.notified ? 'ok' : 'error');
          }
        } catch(e) {
          if (!closed) { error.className = 'error-msg'; error.textContent = e.message; }
          else if (saving) toast(e.message,'error');
        } finally {
          if (saving) trigger.disabled = false;
          saving = false;
          ok.disabled = resend.disabled = cancel.disabled = false;
          ok.textContent = fields.hidden ? 'Code per E-Mail senden' : 'Schlüssel zurücksetzen';
        }
      }
      return [h('h2',icon('lock'),' KI-Schlüssel wechseln'),form];
    },{x:true,onClose:() => { closed = true; if (!saving) trigger.focus(); }});
  }
  function setup(providers, endpoint, add, device = false) {
    const type = h('select.input', providers.map(p => option(p,names[p])));
    const label = input('Bezeichnung'), model = input('Modellkennung'), key = input('API-Schlüssel','password');
    const address = input('https://…/v1/chat/completions','url');
    const target = h('div');
    type.onchange = () => {
      target.replaceChildren();
      if (type.value === 'compatible') target.append(device ? field('Eigener HTTPS-Endpunkt',address) : h('p.muted',endpoint));
    };
    type.onchange();
    const save = button('Verbindung hinzufügen', async () => {
      const c = { label:label.value.trim() || names[type.value], model:model.value.trim(), key:key.value.trim(), provider:type.value };
      if (device && c.provider === 'compatible') c.endpoint = address.value.trim();
      if (!secure() || !c.label || !c.model || (!c.key && c.provider !== 'compatible')) return toast('Sichere Verbindung, Bezeichnung, Modell und Schlüssel prüfen.', 'error');
      save.disabled = true;
      try { await add(c); key.value = ''; }
      catch { toast('Verbindung konnte nicht eingerichtet werden. Bitte Eingaben prüfen.', 'error'); }
      finally { save.disabled = false; }
    },true);
    return h('section.qai-card', h('h3','Neue Verbindung'), field('Anbieter',type), target, field('Name (optional)',label), field('Modell',model),
      field('Schlüssel',key), h('small',device ? 'Nur bis zum Schließen, außer du speicherst den Zugang ausdrücklich mit Passwort.' :
        'Dieser QuizE-Server verarbeitet den Schlüssel und speichert ihn verschlüsselt. Danach ist er nicht mehr einsehbar.'),save);
  }

  function manage(o, refresh, inline) {
    const path = o ? '/api/orgs/' + o.id + '/ai' : '/api/ai/personal';
    const panel = h('div.qai'), err = h('p.ai-err',{role:'alert'});
    let busy = false;
    async function load() {
      try {
        const s = await api(path);
        const members = o?.members || [];
        async function put(body) {
          if (busy) return;
          busy = true;
          err.textContent = '';
          try {
            await api(path,{ method:'PUT',body:{...body,rev:s.rev} });
            await load();
            await refreshAccess();
            if (inline) await refresh();
            toast('KI-Einstellungen gespeichert.','ok');
          } catch (e) { err.textContent = e.message; toast(e.message,'error'); }
          finally { busy = false; }
        }
        panel.replaceChildren();
        if (s.oauth && !window.lessonStore) panel.append(h('section.qai-card',
          h('h3','OAuth · ' + s.oauth.model), h('small',s.oauth.origin + ' → ' + s.endpoint),
          button('OAuth · ' + names.compatible, async () => {
            try {
              if (!secure() || !await confirmBox(s.oauth.origin + ' → ' + s.endpoint + ' · ' + (o?.name || 'Privat'), 'OAuth')) return;
              const result = await api('/api/ai/oauth/start',{body:{orgId:o?.id}});
              if (new URL(result.url).origin !== s.oauth.origin) throw Error();
              location.assign(result.url);
            } catch { toast('Keine Freigabe.','error'); }
          },true)));
        if (s.disconnected) panel.append(h('p.adm-warn','Schlüsselwechsel. Alte Zugänge sind ungültig. Bitte neu einrichten.'));
        if (o) {
          const enabled = check(s.enabled), blocked = members.map(m => [m,check(s.blocked.includes(m.id))]);
          panel.append(h('section.qai-card',h('label',enabled,' Mitglieder standardmäßig freischalten'),
            h('small','Gilt auch für neue Mitglieder. Ausnahmen bleiben bestehen.'),
            h('details', h('summary','Für alle KI-Zugänge dieser Organisation sperren'),blocked.map(([m,box]) => h('label.qai-row',m.name,box))),
            button('Standard und Sperren speichern',async () => {
              const ids = blocked.filter(x => x[1].checked).map(x => x[0].id);
              if (await confirmBox('Standard für ' + members.length + ' Mitglieder auf „' + (enabled.checked ? 'Ein' : 'Aus') + '“ setzen? Vollständig gesperrt: ' + ids.length + '.', 'Speichern'))
                await put({action:'policy',enabled:enabled.checked,blocked:ids});
            })));
        }
        for (const c of s.connections) {
          const active = check(c.active), standard = tri(c.standard), limit = input('Anfragen','number'), per = input('Anfragen','number');
          limit.value = c.limit;
          per.value = c.perUser;
          const tokens = tokenInput(c.tokenLimit,'Unbegrenzt');
          const overrides = members.map(m => [m,tri(c.grants[m.id]),tokenInput(c.usage?.[m.id]?.override,'Standard')]);
          const replace = input('Neuer API-Schlüssel','password');
          panel.append(h('details.qai-card',h('summary', c.label + ' · ' + (c.unavailable ? 'Nicht verfügbar' : c.active ? 'Aktiv' : 'Inaktiv')),
            h('p',names[c.provider] + ' · ' + c.model), c.endpoint ? h('small',c.endpoint) : null,
            h('label',active,' Zugang aktiv'), o ? field('Standard für diesen Zugang',standard) : null,
            h('small','Anfragen diesen Monat (UTC), einschließlich Fehlversuchen: ' + c.used + '. Das Limit ist keine Kostengrenze.'),
            field('Anfragen pro Monat',limit),field('Davon je Person',per),
            h('strong',{'data-ai-usage':c.id},usageText(c)),
            o ? field('Tokenlimit je Person und Monat',tokens) : null,
            o ? h('small','Leer bedeutet unbegrenzt. Individuelle Limits ersetzen den Standard. ≈ kennzeichnet geschätzten Verbrauch.') : null,
            overrides.map(([m,sel,cap]) => h('div.qai-card',
              field(m.name + (s.blocked.includes(m.id) ? ' · gesperrt' : ''),sel),
              h('small',usageText(c.usage?.[m.id])),field('Individuelles Tokenlimit',cap))),
            button('Einstellungen speichern', async () => {
              if (o && ![tokens,...overrides.map(x=>x[2])].every(el=>el.reportValidity())) return;
              const limits = o ? { tokenLimit:tokens.value ? Number(tokens.value) : null,
                tokenLimits:Object.fromEntries(overrides.filter(x=>x[2].value).map(([m,,el])=>[m.id,Number(el.value)])) } : {};
              const grants = Object.fromEntries(overrides.filter(x => x[1].value).map(([m,sel]) => [m.id,value(sel)]));
              const count = overrides.filter(([m]) => !s.blocked.includes(m.id) && (grants[m.id] ?? value(standard) ?? s.enabled)).length;
              if (o && active.checked && !await confirmBox('Zugang für ' + count + ' Mitglieder aktivieren?', 'Speichern')) return;
              await put({action:'settings',id:c.id,active:active.checked,standard:value(standard),limit:Number(limit.value),perUser:Number(per.value),...limits,grants});
            },true),c.oauth ? null : field('Neuer Schlüssel',replace),
            c.oauth ? null : button('Schlüssel ersetzen',async () => {
              if (replace.value && secure() && await confirmBox('Bisherigen Schlüssel ersetzen? Organisationszugänge danach neu aktivieren.', 'Ersetzen'))
                await put({action:'replace',id:c.id,key:replace.value.trim()});
            }),button('Verbindung löschen',async () => {
              if (await confirmBox('Verbindung entfernen? Den Schlüssel auch beim Anbieter widerrufen.')) await put({action:'delete',id:c.id});
            })));
        }
        panel.append(setup(s.providers,s.endpoint,c => put({...c,action:'add'})),
          h('small','Die Anmeldung bei ChatGPT, Claude oder Google allein gibt keinen API-Zugang frei. Noch nicht freigegebene OAuth-Verfahren bleiben ausgeblendet.'));
      } catch (e) { err.textContent = e.message; }
    }
    if (inline) inline.replaceChildren(err,panel);
    else modal(() => [h('h2',o ? 'KI-Zugänge · ' + o.name : 'Meine KI-Zugänge'),err,panel],{ x:true,onClose:refresh });
    load();
  }

  // Never import a provider object wholesale. Keep only the supported text fields.
  function proposals(text) {
    const parsed = parseAiJson(text);
    const clean = (s,max) => typeof s === 'string' && s.trim() && s.length <= max ? s.trim() : null;
    const items = [];
    for (const q of parsed.items.slice(0,30)) {
      const title = clean(q?.title,300);
      if (!title) continue;
      if (q.type === 'content' && clean(q.text,2500)) items.push({type:'content',title,text:q.text.trim()});
      if (q.type === 'quiz' && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 6 &&
        q.options.every(x => clean(x,300)) && Array.isArray(q.correct) && q.correct.length &&
        q.correct.every(i => Number.isInteger(i) && i >= 0 && i < q.options.length))
        items.push({type:'quiz',title,options:q.options,correct:[...new Set(q.correct)],time:30,readTime:5});
    }
    if (!items.length) throw Error();
    return { title:clean(parsed.data.title,120) || 'KI-Entwurf',items };
  }
  function preview(text, context, before, close) {
    let deck;
    try { deck = proposals(text); } catch { return h('div.qai-text',text); }
    const rows = deck.items.map(q => [q,check(true)]);
    const apply = mode => button(mode === 'device' ? 'Zum Editor' : mode === 'replace' ? 'Aktuelles Element ersetzen' : mode === 'append' ? 'Auswahl ergänzen' : 'Als neue Präsentation speichern',async e => {
      const selected = rows.filter(x => x[1].checked).map(x => structuredClone(x[0]));
      if (!selected.length || (mode === 'replace' && selected.length !== 1)) return toast('Bitte passende Anzahl auswählen.','error');
      if ((mode === 'append' || mode === 'replace') && (before !== JSON.stringify(context.read()) || context.selected() !== context.index)) return toast('Präsentation wurde geändert. Bitte neu prüfen.','error');
      for (const b of box.querySelectorAll('button')) b.disabled = true;
      try {
        if (mode === 'device') {
          if (!await confirmBox('Nur die ausgewählten Elemente und den Titel an den Editor zurückgeben? ' + context.origin, 'Zum Editor')) return;
          context.deliver({title:deck.title, questions:selected});
        }
        else if (mode === 'append') await context.append(selected);
        else if (mode === 'replace') context.replace(selected[0]);
        else {
          const s = await api('/api/surveys',{body:{title:deck.title,questions:selected,dir:lastDir}});
          close();
          go('#/edit/' + s.id);
          return;
        }
        close();
      } catch (err) { toast(err.message,'error'); }
      finally { for (const b of box.querySelectorAll('button')) b.disabled = false; }
    },true);
    const box = h('section.qai-card',h('h3',deck.title),rows.map(([q,box]) => h('label.qai-item',box,h('span',h('b',q.title),
      q.type === 'content' ? h('p',q.text) : q.options.map((v,i) => h('div',(q.correct.includes(i) ? '✓ ' : '– ') + v))))),
      h('details',h('summary','Vollständige Antwort'),h('div.qai-text',text)),
      h('div.qai-actions',context.deliver ? apply('device') : [context.append ? [apply('append'),apply('replace')] : null,apply('new')]));
    return box;
  }

  // The local editor can be used on shared devices. The OS vault alone does not distinguish users.
  async function deviceVault(host, getList, update) {
    const storage = window.Capacitor?.Plugins?.SecureStoragePlugin;
    if (!storage || !crypto.subtle || !['android','ios'].includes((await storage.getPlatform()).value)) return;
    const key = 'quize-ai-device-v1', enc = new TextEncoder();
    const pass = input('Passwort (mindestens 12 Zeichen)','password');
    pass.autocomplete = 'new-password';
    const b64 = a => btoa(Array.from(new Uint8Array(a),v=>String.fromCharCode(v)).join(''));
    const bytes = s => Uint8Array.from(atob(s),x=>x.charCodeAt(0));
    const derive = async (pw,salt) => {
      const base = await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveKey']);
      return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    };
    const algorithm = iv => ({name:'AES-GCM',iv,additionalData:enc.encode(key)});
    let busy = false;
    async function act(mode) {
      if (busy) return;
      busy = true;
      const pw = pass.value;
      pass.value = '';
      try {
        const exists = (await storage.keys()).value.includes(key);
        if (mode === 'delete') {
          if (exists && await confirmBox('Alle auf diesem Gerät gespeicherten KI-Zugänge löschen?')) {
            await storage.remove({key});
            update([]);
            refreshAccess();
            toast('Gelöscht.','ok');
          }
          return;
        }
        if (pw.length < 12) throw Error();
        let previous = [];
        if (exists) {
          const obj = JSON.parse((await storage.get({key})).value);
          const raw = await crypto.subtle.decrypt(algorithm(bytes(obj.iv)),await derive(pw,bytes(obj.salt)),bytes(obj.data));
          previous = JSON.parse(new TextDecoder().decode(raw));
          if (!Array.isArray(previous)) throw Error();
        }
        const merged = [...new Map([...previous,...getList()].map(c=>[c.id,c])).values()];
        if (mode === 'save') {
          if (!getList().length || !await confirmBox('Alle Verbindungen dieses Dialogs mit diesem Passwort auf dem Gerät speichern?', 'Speichern')) return;
          const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
          const cipher = await crypto.subtle.encrypt(algorithm(iv),await derive(pw,salt),enc.encode(JSON.stringify(merged)));
          const result = await storage.set({key,value:JSON.stringify({salt:b64(salt),iv:b64(iv),data:b64(cipher)})});
          if (!result.value) throw Error();
          refreshAccess();
          toast('KI-Einstellungen gespeichert.','ok');
        } else if (!exists) throw Error();
        update(merged);
      } catch { toast('Gerätespeicher und Passwort prüfen.','error'); }
      finally { busy = false; }
    }
    host.prepend(h('details.qai-card',h('summary','Geschützte Zugänge auf diesem Gerät'),
      field('Passwort (mindestens 12 Zeichen)',pass),
      h('div.qai-actions',button('Entsperren',()=>act('open')),button('Auf Gerät speichern',()=>act('save')),button('Alle löschen',()=>act('delete')))));
  }

  // Gerätezugänge senden nie Verbrauchsdaten an die Plattform.
  const deviceKey = c => 'ai-usage:' + c.id;
  function deviceUsage(c) {
    const month = new Date().toISOString().slice(0,7);
    const saved = store.get(deviceKey(c));
    return saved?.month === month ? saved : {month,tokens:0,estimated:false};
  }
  async function direct(c, input, signal, task = false) {
    const {url,headers,body} = QuizAIProvider.request(c,input);
    const http = window.Capacitor?.Plugins?.CapacitorHttp;
    if (!http || !url.startsWith('https://')) throw Error();
    const meter = { record({tokens,estimated}) {
      const current = deviceUsage(c);
      store.set(deviceKey(c),{month:current.month,tokens:current.tokens+tokens,estimated:current.estimated || estimated});
    } };
    if (task) {
      const send = async (target, opts) => {
        if (signal.aborted || target !== url) throw Error();
        const r = await http.request({method:'POST',url,headers:opts.headers,data:JSON.parse(opts.body),disableRedirects:true,connectTimeout:10000,readTimeout:300000,responseType:'json'});
        if (signal.aborted) throw Error();
        return new Response(JSON.stringify(r.data), {status:r.status});
      };
      const result = await QuizAIProvider.run(c,input,signal,{task:true,send,meter});
      if (c.key && result.includes(c.key)) throw Error();
      return result;
    }
    const res = await http.request({method:'POST',url,headers,data:body,disableRedirects:true,connectTimeout:10000,readTimeout:90000,responseType:'json'});
    if (res.status !== 200 || signal.aborted) throw Error();
    meter.record(QuizAIProvider.usage(res.data,QuizAIProvider.estimate(body)));
    const answer = QuizAIProvider.answer(c.provider,res.data);
    if (c.key && answer.includes(c.key)) throw Error();
    return answer;
  }

  const preference = () => 'ai-default:' + location.origin + ':' + user?.id + (user?.workOrgId ? ':' + user.workOrgId : '');
  function preferredAccess(list, pref) {
    const saved = store.get(pref);
    // An empty selection explicitly asks to choose again. A removed connection needs a new choice too.
    if (saved != null) return list.find(c => c.id === saved);
    const mine = list.filter(c => c.orgId && c.orgId === user.workOrgId);
    return mine.length === 1 ? mine[0] : list.length === 1 ? list[0] : null;
  }
  function open(ctx = {}) {
    const host = !!ctx.deliver;
    const guided = !host && !!window.LocalWork && !!window.QuizELocalGuide && !!ctx.onTask;
    const local = host || !!window.LocalWork;
    const origin = host ? ctx.origin : '';
    const bridge = !local && IN_APP && /\bQuizEDeviceAI\/1\b/.test(navigator.userAgent);
    if (!local && (!user?.id || user.pupil || user.ephemeral)) return;
    const device = local && window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.CapacitorHttp;
    if (host && !device) throw Error();
    const choices = h('select.input',{'aria-label':'KI-Zugang'});
    const output = h('div.qai',{'aria-live':'polite'}), prompt = h('textarea.input',{rows:4,placeholder:'Nachricht ohne personenbezogene Angaben',maxLength:24000});
    const usage = h('strong'), note = h('p.muted'), err = h('p.ai-err',{role:'alert'}), context = h('div.qai');
    let list = [], controller, last = '', closed = false, finish;
    const pref = local ? '' : preference();
    const scope = origin || 'local';
    const scopes = h('div.qai');
    let waiting = null;
    const permitted = c => origin ? (c.sites?.[origin] ?? !!c.future) : c.local !== false;
    function devicePermissions() {
      if (!device) return;
      scopes.replaceChildren(...list.map(c => {
        const row = (name, checked, apply) => {
          const el = check(checked);
          el.onchange = () => { apply(el.checked); draw(choices.value); };
          return h('label.qai-item',el,name);
        };
        c.sites ||= {};
        const sites = new Set([origin,...Object.keys(c.sites)].filter(Boolean));
        return h('details.qai-card',{open:!permitted(c)},h('summary',c.label + ' · ' + c.model),
          row('Lokaler Modus',c.local !== false,v => { c.local = v; }),
          [...sites].map(site => row(site,c.sites[site] ?? !!c.future,v => { c.sites[site] = v; })),
          row('Auch für neue Plattformen zulassen',!!c.future,v => { c.future = v; }),
          h('small','Änderungen gelten für diesen Dialog. Zum Behalten erneut mit Passwort speichern.'));
      }));
    }
    const availability = h('p.muted',{role:'status'});
    const external = h('section.qai-card',{hidden:true});
    const current = () => list.find(c => c.id === choices.value);
    const reset = (keep = false) => {
      if (keep !== true) {
        controller?.abort();
        output.replaceChildren();
        again.hidden = true;
        last = prompt.value = err.textContent = '';
      }
      context.replaceChildren();
      const c = current();
      usage.textContent = usageText(local && c ? deviceUsage(c) : c);
      note.textContent = !c ? 'Vor jeder Übertragung siehst du die vollständige Nachricht.' :
        (local ? 'Direkt vom Gerät' : 'Über ' + location.host) + ' → ' + (c.endpoint || names[c.provider]) +
        ' · ' + c.model + ' · ' + (c.orgName || 'Persönlicher Zugang') + '. Anfragen können Kosten verursachen.';
      if (ctx.read) {
        const add = button('Material auswählen',() => {
          const rows = ctx.read().map((q,i) => {
            const box = check(false);
            const text = [q.title,q.text,...(Array.isArray(q.options) ? q.options : [])].filter(v => typeof v === 'string').join('\n');
            return {box,text,i};
          });
          modal(close => [h('h2','Nur Aufgabentexte und Optionen'), h('p','Keine Bilder, Ergebnisse oder Personendaten. Prüfe und anonymisiere den Text vor dem Senden.'),
            h('div.qai',rows.map(r => h('label.qai-item',r.box,h('span',(r.i+1) + (r.i === ctx.index ? ' · aktuell · ' : ' · ') + r.text.slice(0,120)))),
              button('Auswahl in Nachricht einfügen',() => {
                prompt.value += rows.filter(r => r.box.checked).map(r => '\n\n' + r.text).join('');
                close();
              },true))],{x:true});
        });
        context.append(add);
      }
      if (host && ctx.initial) context.append(button('Text aus dem Editor einfügen',() => { prompt.value += ctx.initial; }));
    };
    choices.onchange = reset;
    function draw(id, keep = false) {
      const was = choices.value;
      devicePermissions();
      const available = device ? list.filter(permitted) : list;
      choices.replaceChildren(option('','Zugang auswählen'),...available.map(c => option(c.id,(c.orgName || 'Privat') + ' · ' + c.label + ' · ' + c.model)));
      if (device && !id) id = available.find(c => c.preferred?.[scope])?.id;
      if (available.some(c => c.id === id)) choices.value = id;
      reset(keep || (device && was && was === choices.value));
      if (!local) {
        availability.hidden = !!available.length;
        availability.textContent = 'Für den Chat in QuizE brauchst du einen eigenen API-Zugang oder eine Freigabe deiner Organisation.';
        send.disabled = !available.length;
        choices.disabled = !available.length;
      }
    }
    async function reload(first = false) {
      if (local) return draw();
      try {
        const r = await api('/api/ai/connections');
        if (closed) return;
        list = r.list;
        draw(preferredAccess(list,pref)?.id,first);
        if (personal && first && !list.length) personal.open = true;
        if (r.disconnected) err.textContent = 'Nach Schlüsselwechsel sind frühere Zugänge getrennt. Bitte neu einrichten.';
      } catch { err.textContent = 'Serverzugänge nicht verfügbar. Plattform und Schlüsselstatus prüfen.'; }
    }
    const send = button('Prüfen und senden',() => {
      const c = current(), input = guided ? ctx.taskText : prompt.value.trim();
      if (!c || controller || (device && !permitted(c))) return toast('Bitte einen verfügbaren KI-Zugang auswählen.','error');
      if (!secure() || (!guided && !QuizAIProvider.safeInput(input))) return toast('Nachricht prüfen. Keine Kontaktdaten, Links, langen Nummern oder Namen senden. Maximal 24.000 Zeichen. Sichere Verbindung erforderlich.','error');
      const agree = check(false);
      modal(close => [h('h2','Übertragung prüfen'),h('p',note.textContent),h('div.qai-text.qai-card',input),
        h('label.qai-item',agree,'Ich habe alle Namen, personenbezogenen Angaben und vertraulichen Inhalte entfernt. Ich gebe nur diesen Text frei.'),
        button('Jetzt senden',async () => {
          if (!agree.checked) return toast('Bitte zuerst die Freigabe bestätigen.','error');
          if (current() !== c || controller || closed || (device && !permitted(c))) return;
          close();
          const job = controller = new AbortController();
          const before = ctx.read ? JSON.stringify(ctx.read()) : '';
          send.disabled = choices.disabled = prompt.disabled = true;
          stop.hidden = false;
          err.textContent = '';
          const pending = h('p.muted','Antwort wird erstellt …');
          output.append(pending);
          try {
            const text = local ? await direct(c,input,job.signal,guided) : (await api('/api/ai/chat',{ signal:job.signal,
              body:{ id:c.id, orgId:c.orgId, input, confirmed:true, requestId:crypto.randomUUID() } })).text;
            if (job.signal.aborted || closed) return;
            if (guided) { finish(); ctx.onTask(text); return; }
            output.append(h('div.qai-text.qai-user',input),preview(text,ctx,before,finish));
            last = text;
            prompt.value = '';
            again.hidden = false;
            output.lastChild.scrollIntoView({block:'nearest'});
          } catch (e) {
            err.textContent = job.signal.aborted ? 'Abgebrochen. Bereits versandte Anfragen können berechnet werden.' :
              local ? 'Keine Antwort. Netzwerk, Schlüssel und Modell prüfen.' : e.message;
          } finally {
            if (local) usage.textContent = usageText(deviceUsage(c));
            else if (!closed) updateUsage(c,usage,current).then(() => {
              const summary = personal.querySelector?.('[data-ai-usage="' + c.id + '"]');
              if (summary) summary.textContent = usageText(c);
            });
            pending.remove();
            stop.hidden = true;
            send.disabled = choices.disabled = prompt.disabled = false;
            controller = null;
          }
        },true)],{x:true});
    },true);
    const stop = button('Stoppen',() => controller?.abort());
    const again = button('Letzte Antwort einfügen',() => { prompt.value += '\n' + last; });
    stop.hidden = again.hidden = true;
    const personal = !local ? h('details.qai-card',h('summary','Meine Zugänge')) : null;
    if (personal) personal.ontoggle = () => {
      if (!personal.open || personal.childElementCount > 1) return;
      const slot = h('div');
      personal.append(slot);
      manage(null,reload,slot);
    };
    const deviceForm = h('div');
    if (device) deviceVault(deviceForm,()=>list,items => {
      if (closed) return;
      list = items;
      draw(choices.value);
    }).catch(() => { /* An unsupported platform never falls back to browser storage. */ });
    if (device) deviceForm.append(setup(['openai','claude','gemini','compatible'],null,async c => {
      if (!QuizAIProvider.request(c,'').url.startsWith('https://')) throw Error();
      c.id = crypto.randomUUID();
      c.local = !host;
      c.sites = origin ? { [origin]:true } : {};
      list.push(c);
      draw(c.id);
    },true));
    // No bridge for credentials, endpoints, HTTP or chat responses. Only a selected draft can return.
    function launchDevice() {
      if (waiting || controller) return;
      const token = crypto.randomUUID().replaceAll('-','');
      const before = ctx.read ? JSON.stringify(ctx.read()) : '';
      const account = user.id;
      const initial = prompt.value.trim();
      if (initial && !QuizAIProvider.safeInput(initial)) return toast('Nachricht prüfen. Keine Kontaktdaten, Links, langen Nummern oder Namen senden. Maximal 24.000 Zeichen. Sichere Verbindung erforderlich.','error');
      const done = () => {
        removeEventListener('quize-device-ai',receive);
        clearTimeout(timer);
        waiting = null;
      };
      const receive = e => {
        if (e.detail?.token !== token) return;
        done();
        if (closed || account !== user?.id || !e.detail.deck) return;
        try {
          const text = new TextDecoder().decode(Uint8Array.from(atob(e.detail.deck),x => x.charCodeAt(0)));
          const result = preview(text,ctx,before,finish);
          output.append(result);
          result.scrollIntoView({block:'nearest'});
        } catch { toast('Keine verwertbare Antwort.','error'); }
      };
      const timer = setTimeout(done, 2 * 3600000);
      waiting = done;
      addEventListener('quize-device-ai',receive);
      if (!appNotify('device-ai',{token,initial})) { done(); toast('Keine Freigabe.','error'); }
    }
    modal(close => {
      finish = close;
      return [h('h2',icon('plug'),host ? ' KI auf diesem Gerät' : ' KI verbinden'),h('div.qai',
        host ? h('p.muted',origin,' · ', 'Schlüssel und Chat bleiben außerhalb der Plattform. Nur ausgewählte Entwürfe können zurückgegeben werden.') : null,
        bridge ? h('section.qai-card',button('KI auf diesem Gerät',launchDevice,true),
          h('small','Direkt zum Anbieter. Optional kannst du den unten eingegebenen Text im Gerätechat einfügen.')) : null,
        external, !local ? availability : null, personal,
        local && !device ? h('p.muted','Direkte Zugänge sind in der nativen QuizE-App verfügbar. Hier kannst du einen Auftrag kopieren und die Antwort unter „Importieren“ einfügen.') : null,
        deviceForm,scopes,field('In QuizE chatten',choices),usage,note,
        device ? button('Auswahl merken',() => {
          for (const c of list) (c.preferred ||= {})[scope] = c === current();
          toast('Änderungen gelten für diesen Dialog. Zum Behalten erneut mit Passwort speichern.','ok');
        }) : null,
        !local ? button('Auswahl merken',() => { store.set(pref,choices.value); toast(current() ? 'Zugang gemerkt.' : 'Bei jedem Chat neu auswählen.','ok'); }) : null,
        output,context,again,guided ? null : prompt,
        h('small','Keine automatische Übertragung von Verlauf oder Präsentation. Namen können nicht zuverlässig erkannt werden.'),
        err,h('div.qai-actions',!local || device ? send : null,stop,guided ? null : button('Text kopieren',async () => {
          try { await navigator.clipboard.writeText(prompt.value); toast('Kopiert.','ok'); } catch { prompt.select(); }
        }),guided ? null : button('Chat leeren',() => { reset(); again.hidden = true; })),
        !local && canConnectAI() ? h('div.qai-actions',
          button('MCP verwalten',() => { close(); connectDialog(); }),
          button('Manuell kopieren',() => { close(); aiDialog(); })) : null)];
    },{x:true,wide:true,onClose:() => { closed = true; waiting?.(); controller?.abort(); list = []; last = ''; ctx.onExit?.(); }});
    if (!local && canConnectAI()) loadKiLinked().then(() => {
      if (closed || !kiApps.length) return;
      const chats = AI_CHATS.filter(c => kiApps.some(a => c.app.test(a)));
      external.hidden = false;
      external.replaceChildren(h('b','MCP · ' + kiApps.join(', ')),
        h('small','MCP verbindet deinen externen Chat mit QuizE. Zum Chatten öffne die verbundene App. Für den Chat hier ist ein eigener Modellzugang nötig.'),
        h('div.qai-actions',chats.map(c => h('a.btn',{href:c.url,target:'_blank',rel:'noopener noreferrer'},c.name,icon('arrow-up-right')))));
    });
    reload(true);
  }
  /**
   * Ausführlicher Auftrag aus dem Fehlerheft an die verknüpfte KI. Der Server baut ihn aus den Angaben (ki.js) und arbeitet im Hintergrund.
   * ready(): Pflichtangaben prüfen, params(): Angaben, prompt(): vollständiger Auftrag zum Ansehen, onList(vorhanden), onText(Antwort)
   */
  function task({ ready, params, prompt, onList, onText }) {
    const pref = preference();
    const choices = h('select.input',{'aria-label':'KI-Zugang'}), state = h('p.muted',{role:'status'}), err = h('p.ai-err',{role:'alert'});
    const usage = h('strong');
    const row = h('div.qai-actions'), el = h('div.qai.qai-card',{'data-tour': 'ai.direct'},row,usage,state,err);
    let list = [], job = null, closed = false;
    const send = button('Aufgaben erstellen',() => ask(),true), halt = button('Stoppen',() => stop());
    halt.hidden = true;
    const clean = p => ({ ...p, diagnose:undefined, thema:QuizAIProvider.neutral(p.thema), oberthema:QuizAIProvider.neutral(p.oberthema),
      kompetenzen:p.kompetenzen.map(g => ({ id:g.id, text:QuizAIProvider.neutral(g.text) })).filter(g => QuizAIProvider.safeInput(g.text)) });
    async function load() {
      if (window.LocalWork) {
        const available = !!window.Capacitor?.isNativePlatform?.() && !!window.Capacitor.Plugins?.CapacitorHttp;
        if (available) row.append(send);
        el.hidden = !available;
        onList(available);
        return;
      }
      try { list = (await api('/api/ai/connections')).list; } catch { list = []; }
      if (closed) return;
      choices.replaceChildren(option('','Zugang auswählen'),...list.map(c => option(c.id,(c.orgName || 'Privat') + ' · ' + c.label + ' · ' + c.model)));
      const preferred = preferredAccess(list,pref);
      if (preferred) choices.value = preferred.id;
      choices.onchange = () => { usage.textContent = usageText(list.find(x => x.id === choices.value)); };
      choices.onchange();
      state.hidden = !!list.length;
      row.replaceChildren(...(list.length ? [choices,send,halt] : [button('KI-Zugang einrichten',() => manage(null,load))]));
      state.textContent = list.length ? '' : 'Mit einem KI-Zugang erstellt QuizE die Aufgaben direkt hier.';
      onList(!!list.length);
    }
    async function ask() {
      const c = list.find(x => x.id === choices.value);
      err.textContent = '';
      if (!c && !window.LocalWork) return toast('Bitte einen verfügbaren KI-Zugang auswählen.','error');
      if (job || !ready()) return;
      const p = params(), input = p.diagnose || p.kontext || p.thema || (p.art === 'video' ? 'Video-Quiz' : ''), sent = clean(p);
      if (!p.diagnose) { sent.intent = 'create'; sent.context = !!p.kontext; }
      delete sent.kontext;
      if (p.art === 'video') {
        sent.video = QuizAIProvider.publicVideo(p.video);
        if (!sent.video) { err.textContent = 'Für den Direktversand bitte einen öffentlichen YouTube- oder Vimeo-Link verwenden.'; return; }
      }
      if (!secure() || !QuizAIProvider.safeInput(input) || ![sent.land,sent.staat,sent.fach,sent.thema,sent.oberthema,sent.hinweise,sent.zielgruppe].filter(Boolean).every(x => QuizAIProvider.safeInput(x))) {
        err.textContent = 'Angaben prüfen: keine Namen, Kontaktdaten, Links oder langen Nummern. Die Grundlage darf nicht leer sein. Sichere Verbindung erforderlich.';
        return;
      }
      let full;
      try { full = await prompt({ ...sent, diagnose:p.diagnose, kontext:p.kontext }); }
      catch { err.textContent = 'Keine Verbindung zum Server.'; return; }
      const agree = check(false);
      if (closed) return;
      if (window.LocalWork) return open({ taskText:full, onTask:text => { if (!closed) onText(text); } });
      modal(close => [h('h2','Übertragung prüfen'),
        h('p.muted','Über ' + location.host + ' → ' + (c.endpoint || names[c.provider]) + ' · ' + c.model + ' · ' + (c.orgName || 'Persönlicher Zugang') + '. Anfragen können Kosten verursachen.'),
        h('p',c.provider === 'compatible' ? 'Dieser Zugang hat keine Websuche. Neue Quellen kann die KI deshalb nicht belegen.' : 'Die KI sucht im Internet nach aktueller Fachdidaktik. Suchanfragen können zusätzlich kosten.'),
        h('div.qai-text.qai-card',[input,sent.video,sent.hinweise].filter(Boolean).join('\n')),
        h('details.qai-card',h('summary','Vollständiger Auftrag'),h('div.qai-text',full)),
        h('label.qai-item',agree,'Ich habe alle Namen, personenbezogenen Angaben und vertraulichen Inhalte entfernt. Ich gebe nur diesen Text frei.'),
        button('Jetzt senden',() => {
          if (!agree.checked) return toast('Bitte zuerst die Freigabe bestätigen.','error');
          if (job || closed) return;
          close();
          run(c,input,sent);
        },true)],{x:true});
    }
    async function run(c, input, sent) {
      const mine = job = { id:crypto.randomUUID() }, from = Date.now();
      state.hidden = false;
      send.disabled = choices.disabled = true;
      halt.hidden = false;
      const show = () => { const s = Math.round((Date.now() - from) / 1000); state.textContent = `Die KI recherchiert und erstellt die Aufgaben, das dauert oft einige Minuten. Lass das Fenster offen. ${Math.floor(s / 60)}:${String(s % 60).padStart(2,'0')}`; };
      show();
      const clock = setInterval(show,1000);
      try {
        let r = await api('/api/ai/chat',{body:{ id:c.id, orgId:c.orgId, input, confirmed:true, requestId:mine.id, task:sent }});
        for (let lost = 0; r.pending && job === mine;) {
          await new Promise(done => setTimeout(done,3000));
          if (job !== mine) break;
          // Kurze Verbindungsabbrüche überstehen, der Auftrag läuft auf dem Server weiter
          try { r = await api('/api/ai/chat/' + mine.id); lost = 0; } catch (e) { if (e.status && ![502,504].includes(e.status) || e.data?.error || ++lost > 20) throw e; }
        }
        if (job !== mine) return;
        if (store.get(pref) == null) store.set(pref,c.id);
        state.textContent = 'Fertig. Prüfe die Aufgaben und übernimm sie.';
        onText(r.text);
      } catch (e) {
        if (job !== mine) return;
        state.textContent = '';
        err.textContent = e.status ? e.message : 'Keine Verbindung zum Server.';
      } finally {
        if (!closed) updateUsage(c,usage,()=>list.find(x=>x.id===choices.value));
        clearInterval(clock);
        if (job === mine) idle();
      }
    }
    function idle() { job = null; send.disabled = choices.disabled = false; halt.hidden = true; }
    function stop(end = false) {
      if (end) closed = true;
      if (!job) return;
      api('/api/ai/chat/' + job.id,{method:'DELETE'}).catch(() => { /* Der Auftrag endet dann von selbst. */ });
      idle();
      state.textContent = 'Abgebrochen. Bereits versandte Anfragen können berechnet werden.';
    }
    load();
    return { el, stop:() => stop(true), halt:stop };
  }
  return { open,manage,notice,task,hasAccess,refreshAccess };
})();
