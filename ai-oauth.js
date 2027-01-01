'use strict';
// A single operator-configured OAuth public client with S256 and a fixed Chat Completions resource.
// This does not turn an identity-only login or subscription into an API entitlement.
const crypto = require('node:crypto');
const digest = value => crypto.createHash('sha256').update(value).digest('base64url');
const random = () => crypto.randomBytes(32).toString('base64url');
module.exports = function oauth(config, http = fetch) {
  const settings = config.aiOAuth;
  if (!settings) return null;
  const { authorization, token, redirect, clientId, scope, model } = settings;
  const endpoint = config.aiEndpoint;
  try {
    for (const address of [authorization, token, redirect, endpoint]) {
      const url = new URL(address);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    }
    if (new URL(redirect).pathname !== '/api/ai/oauth/callback' || !clientId || !scope || !/^[\w.:-]{1,120}$/.test(model) || !model) return null;
  } catch { return null; }
  const issuer = digest(JSON.stringify([authorization,token,redirect,clientId,scope,model,endpoint]));
  const pending = new Map(), refreshing = new Map();
  function start(tid,owner,generation,rev) {
    for (const [k,v] of pending) if (v.until < Date.now() || v.tid === tid) pending.delete(k);
    if (!generation || pending.size >= 256) throw Error();
    const state = random(), verifier = random();
    pending.set(state,{tid,owner,generation,rev,verifier,until:Date.now()+300000});
    const url = new URL(authorization);
    url.search = new URLSearchParams({ client_id:clientId, response_type:'code', redirect_uri:redirect,
      state, scope, code_challenge_method:'S256', code_challenge:digest(verifier) });
    return url.href;
  }
  async function exchange(fields) {
    const res = await http(token,{ method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      body:new URLSearchParams({client_id:clientId,...fields}),headers:{Accept:'application/json'} });
    if (!res.ok) throw Error();
    const result = await res.json();
    if (!/^bearer$/i.test(result.token_type) || typeof result.access_token !== 'string' ||
        !/^[!-~]{8,16384}$/.test(result.access_token) || !(Number(result.expires_in) > 0) ||
        (result.scope && !scope.split(' ').every(s => result.scope.split(' ').includes(s)))) throw Error();
    return { key:result.access_token, refresh:result.refresh_token || fields.refresh_token,
      expires:Date.now() + Math.min(Number(result.expires_in),86400)*1000 };
  }
  async function finish(tid,generation,query) {
    const state = query.get('state'), code = query.get('code'), record = pending.get(state);
    if (!record || record.tid !== tid || generation !== record.generation || record.until < Date.now() || !code || query.has('error')) throw Error();
    pending.delete(state);
    const credentials = await exchange({grant_type:'authorization_code',code,code_verifier:record.verifier,redirect_uri:redirect});
    return { ...record, item:{ id:crypto.randomUUID(),label:'OAuth · ' + new URL(endpoint).hostname,
      provider:'compatible', model, endpoint, issuer, ...credentials,active:false,standard:null,grants:{},limit:100,perUser:20 } };
  }
  async function refresh(item,save) {
    if (!item.issuer || item.issuer !== issuer || !item.refresh) throw Error();
    if (!refreshing.has(item.id)) {
      const promise = exchange({grant_type:'refresh_token',refresh_token:item.refresh})
        .then(save).finally(() => refreshing.delete(item.id));
      refreshing.set(item.id,promise);
    }
    return refreshing.get(item.id);
  }
  return { issuer, start, finish, refresh, model, origin:new URL(authorization).origin };
};
