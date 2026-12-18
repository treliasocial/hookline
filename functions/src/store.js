/* Tiny document store used by the API. Paths look like "users/UID" or "userdata/UID/packs/ID".
   FirestoreStore runs in production; MemoryStore runs the local tests with the same interface. */
'use strict';

class MemoryStore {
  constructor() { this.docs = new Map(); }
  async get(path) { const d = this.docs.get(path); return d ? JSON.parse(JSON.stringify(d)) : null; }
  async set(path, data, { merge = false } = {}) {
    const cur = merge ? (this.docs.get(path) || {}) : {};
    this.docs.set(path, deepMerge(cur, JSON.parse(JSON.stringify(data))));
  }
  async del(path) { this.docs.delete(path); }
  async list(coll, { where = [], limit = 100, orderBy } = {}) {
    const depth = coll.split('/').length + 1, out = [];
    for (const [p, d] of this.docs) {
      if (!p.startsWith(coll + '/') || p.split('/').length !== depth) continue;
      if (where.every(([f, v]) => d[f] === v)) out.push({ id: p.split('/').pop(), ...JSON.parse(JSON.stringify(d)) });
    }
    if (orderBy) { const [f, dir] = orderBy; out.sort((a, b) => (dir === 'desc' ? -1 : 1) * ((a[f] || 0) - (b[f] || 0))); }
    return out.slice(0, limit);
  }
  // fn(current|null) -> { data (written if defined), result }
  async tx(path, fn) {
    const cur = await this.get(path);
    const { data, result } = await fn(cur);
    if (data !== undefined) await this.set(path, data);
    return result;
  }
}
function deepMerge(a, b) {
  for (const [k, v] of Object.entries(b)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) a[k] = deepMerge({ ...a[k] }, v);
    else a[k] = v;
  }
  return a;
}

class FirestoreStore {
  constructor(db) { this.db = db; }
  async get(path) { const s = await this.db.doc(path).get(); return s.exists ? s.data() : null; }
  async set(path, data, { merge = false } = {}) { await this.db.doc(path).set(data, { merge }); }
  async del(path) { await this.db.doc(path).delete(); }
  async list(coll, { where = [], limit = 100, orderBy } = {}) {
    let q = this.db.collection(coll);
    for (const [f, v] of where) q = q.where(f, '==', v);
    if (orderBy) q = q.orderBy(orderBy[0], orderBy[1] || 'asc');
    const s = await q.limit(limit).get();
    return s.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  async tx(path, fn) {
    const ref = this.db.doc(path);
    return this.db.runTransaction(async t => {
      const s = await t.get(ref);
      const { data, result } = await fn(s.exists ? s.data() : null);
      if (data !== undefined) t.set(ref, data);
      return result;
    });
  }
}

module.exports = { MemoryStore, FirestoreStore };
