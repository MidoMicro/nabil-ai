// التخزين المحلي في المتصفح (IndexedDB). إن تعذر (وضع خاص أو بيئة مقيدة) يُستخدم تخزين مؤقت في الذاكرة مع تنبيه.
const DB_NAME = 'nabil-ai';
const DB_VERSION = 1;
const STORES = ['projects', 'files', 'runs'];

let dbPromise = null;
let memory = null;
export let persistent = true;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (!globalThis.indexedDB) throw new Error('no idb');
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) {
          const st = db.createObjectStore(s, { keyPath: 'id' });
          if (s !== 'projects') st.createIndex('projectId', 'projectId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { persistent = false; memory = Object.fromEntries(STORES.map((s) => [s, new Map()])); resolve(null); };
    } catch {
      persistent = false;
      memory = Object.fromEntries(STORES.map((s) => [s, new Map()]));
      resolve(null);
    }
  });
  return dbPromise;
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const st = t.objectStore(store);
    let out;
    const r = fn(st);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function put(store, value) {
  const db = await open();
  if (!db) { memory[store].set(value.id, structuredClone(value)); return; }
  await tx(db, store, 'readwrite', (st) => st.put(value));
}
export async function get(store, id) {
  const db = await open();
  if (!db) { const v = memory[store].get(id); return v ? structuredClone(v) : undefined; }
  return tx(db, store, 'readonly', (st) => st.get(id));
}
export async function all(store) {
  const db = await open();
  if (!db) return [...memory[store].values()].map((v) => structuredClone(v));
  return tx(db, store, 'readonly', (st) => st.getAll());
}
export async function byProject(store, projectId) {
  const db = await open();
  if (!db) return [...memory[store].values()].filter((v) => v.projectId === projectId).map((v) => structuredClone(v));
  return tx(db, store, 'readonly', (st) => st.index('projectId').getAll(projectId));
}
export async function del(store, id) {
  const db = await open();
  if (!db) { memory[store].delete(id); return; }
  await tx(db, store, 'readwrite', (st) => st.delete(id));
}

/** حذف المشروع وكل ملفاته وتشغيلاته من هذا المتصفح. */
export async function deleteProject(projectId) {
  for (const s of ['files', 'runs']) for (const v of await byProject(s, projectId)) await del(s, v.id);
  await del('projects', projectId);
}

export async function ready() { await open(); return persistent; }

// ===== نسخة احتياطية (تصدير/استيراد) =====
const b64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (str) => { const s = atob(str); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; };

export async function exportBackup() {
  const projects = await all('projects');
  const files = (await all('files')).map((f) => ({ ...f, data: b64(f.data) }));
  const runs = await all('runs');
  return { format: 'nabil-ai-backup', formatVersion: 1, exportedAt: new Date().toISOString(), projects, files, runs };
}

export async function importBackup(json) {
  if (json?.format !== 'nabil-ai-backup' || json.formatVersion !== 1) throw new Error('ملف النسخة الاحتياطية غير صالح.');
  for (const p of json.projects || []) await put('projects', p);
  for (const f of json.files || []) await put('files', { ...f, data: unb64(f.data) });
  for (const r of json.runs || []) await put('runs', r);
  return (json.projects || []).length;
}
