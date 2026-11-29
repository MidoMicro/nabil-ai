// قاعدة D1 مصغّرة للاختبار فوق node:sqlite (نفس محرك SQLite الذي تستخدمه D1)، بالواجهة نفسها:
// prepare().bind().first()/run()/all() و batch() داخل معاملة واحدة.
import { DatabaseSync } from 'node:sqlite';

export function makeD1() {
  const sql = new DatabaseSync(':memory:');
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => { const r = sql.prepare(q).get(...args); return r ? { ...r } : null; },
    run: async () => { const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: sql.prepare(q).all(...args).map((r) => ({ ...r })), success: true }),
  });
  return {
    prepare: (q) => stmt(q),
    async batch(list) {
      sql.exec('BEGIN');
      try { const out = []; for (const s of list) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
    },
    raw: sql,
  };
}
