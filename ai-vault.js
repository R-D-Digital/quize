'use strict';
// A database or backup alone cannot authorize a new generation. Only root can update the pin.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

function master(dir) {
  if (!dir || !path.isAbsolute(dir)) return null;
  try {
    const d = fs.lstatSync(dir);
    if (!d.isDirectory() || (process.platform !== 'win32' && (d.uid !== 0 || (d.mode & 0o027)))) return null;
    function read(name) {
      const fd = fs.openSync(path.join(dir, name), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      try {
        const s = fs.fstatSync(fd);
        if (!s.isFile() || s.size > 128 || (process.platform !== 'win32' && (s.uid !== 0 || s.gid !== d.gid || (s.mode & 0o027)))) throw Error();
        return fs.readFileSync(fd);
      } finally { fs.closeSync(fd); }
    }
    const key = read('master'), pin = read('pin').toString().trim();
    if (key.length !== 32 || !/^[0-9a-f-]{36} [0-9a-f]{64}$/.test(pin) ||
        crypto.createHash('sha256').update(key).digest('hex') !== pin.slice(37)) return null;
    return { key, generation: crypto.createHash('sha256').update(pin).digest('hex') };
  } catch { return null; }
}

function seal(key, aad, data) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]);
}
function open(key, aad, raw) {
  const c = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  c.setAAD(Buffer.from(aad));
  c.setAuthTag(raw.subarray(-16));
  return Buffer.concat([c.update(raw.subarray(12, -16)), c.final()]);
}

module.exports = function vault(data, dir = process.env.QUIZE_AI_KEY_DIR, load = master) {
  function file(owner) {
    if (!/^(orgs|personal)\/[a-zA-Z0-9_-]{1,80}$/.test(owner)) throw Error('KI-Konto ungültig');
    return path.join(data, owner, 'secrets.db');
  }
  function status() {
    const m = load(dir);
    if (!m) return 'locked';
    const mark = path.join(data, 'ai-generation');
    try {
      if (!fs.existsSync(mark)) fs.writeFileSync(mark, m.generation, { mode: 0o600, flag: 'wx' });
      return fs.readFileSync(mark,'utf8') === m.generation ? 'ready' : 'changed';
    } catch { return 'locked'; }
  }
  // Synchronous transaction. No open database or decrypted secret retained while waiting for the network.
  function access(owner, write, fn) {
    const m = load(dir);
    if (!m) throw Error('KI-Speicher gesperrt');
    const f = file(owner), aad = 'quize-ai-v1:' + owner + ':' + m.generation;
    const empty = { rev: m.generation.slice(0,16), enabled: false, blocked: [], connections: [] };
    if (!write && !fs.existsSync(f)) return fn(empty);
    if (write) fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(f, { readOnly: !write });
    try {
      if (write) {
        fs.chmodSync(f, 0o600);
        db.exec('PRAGMA secure_delete=ON; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS vault (id INTEGER PRIMARY KEY, generation TEXT, wrapped BLOB, contents BLOB)');
      }
      const row = db.prepare('SELECT * FROM vault WHERE id=1').get();
      let state = empty;
      if (row && row.generation === m.generation) {
        const key = open(m.key, aad + ':key', row.wrapped);
        state = JSON.parse(open(key, aad, row.contents));
      } else if (row) state.disconnected = true;
      const result = fn(state);
      if (write) {
        if (load(dir)?.generation !== m.generation) throw Error('KI-Schlüssel geändert');
        const key = crypto.randomBytes(32);
        // Usage reservations and refreshes do not invalidate an open administration form.
        if (write !== 'usage') state.rev = crypto.randomUUID();
        delete state.disconnected;
        db.prepare('INSERT OR REPLACE INTO vault VALUES (1,?,?,?)').run(m.generation,
          seal(m.key, aad + ':key', key), seal(key, aad, JSON.stringify(state)));
        db.exec('COMMIT');
      }
      return result;
    } finally { db.close(); }
  }
  function forget(owner) {
    const f = file(owner);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  return { status, access, forget, exists: owner => fs.existsSync(file(owner)),
    acknowledge(generation) {
      if (load(dir)?.generation !== generation) throw Error();
      fs.writeFileSync(path.join(data, 'ai-generation'), generation, { mode: 0o600 });
    }, generation: () => load(dir)?.generation };
};
module.exports.master = master;
