// الرصيد من جهة المتصفح (6ب). المتصفح لا يقرر شيئًا: يسأل الخادم ويعرض. الخصم والعدّ على الخادم.
// «سياق الذكاء» يربط كل طلب ذكاء بمشروعه وتشغيله، فيحتسبه الخادم على خانة ذلك المشروع.
// قبل أول طلب لمشروع بلا خانة نشطة، يُسأل المستخدم صراحةً قبل خصم رصيد مخطوطة.
import { DEFAULT_PROXY_URL } from './firebase-config.js';

let ctx = null;
const slots = new Map(); // projectId → expiresAt (أو 'unlimited')
let confirmFn = null;

/** يُشغّل fn وكل طلبات الذكاء داخله محسوبة على هذا المشروع والتشغيل. */
export async function withAiContext(projectId, runId, fn) {
  const prev = ctx;
  ctx = { projectId, runId };
  try { return await fn(); } finally { ctx = prev; }
}
export const aiContext = () => ctx;

/** الواجهة تسجّل نافذة التأكيد: ({ credits, trial }) ⟵ true/false. trial: الخصم من رصيد العرض الأول (خانة أصغر). */
export function setSlotConfirm(fn) { confirmFn = fn; }

const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

async function call(path, token, body) {
  let r;
  try {
    r = await fetch(`${DEFAULT_PROXY_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body || {}) });
  } catch { throw err('network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw err(d.error || `http_${r.status}`);
  return d;
}

/** يضمن خانة نشطة للمشروع قبل أول طلب ذكاء، بموافقة صريحة على الخصم. */
export async function ensureSlot(projectId, token) {
  const known = slots.get(projectId);
  if (known === 'unlimited' || (known && known > new Date().toISOString())) return;
  let st;
  try { st = await call('/v1/slot', token, { projectId }); } catch (e) {
    // خادم أقدم بلا مسار الرصيد: لا شيء يُخصم أصلًا، والخادم وحده يقرر ما يُسمح به
    if (e.code === 'not_found') { slots.set(projectId, 'unlimited'); return; }
    throw e;
  }
  if (st.unlimited) { slots.set(projectId, 'unlimited'); return; }
  if (st.active) { slots.set(projectId, st.slot.expiresAt); return; }
  if (!(st.credits > 0)) throw err('no_credits');
  const ok = confirmFn ? await confirmFn({ credits: st.credits, trial: !!st.nextTrial }) : false;
  if (!ok) throw err('slot_declined');
  const op = await call('/v1/slot', token, { projectId, open: true });
  slots.set(projectId, op.slot.expiresAt);
}
export const forgetSlots = () => slots.clear();

/** الرصيد والخانات النشطة لعرضها في الإعدادات. */
export const fetchMe = (token) => call('/v1/me', token, {});

// ── الإدارة (رمز المالك) ──
async function adminCall(path, { url, accessCode }, body) {
  let r;
  try {
    r = await fetch(`${(url || DEFAULT_PROXY_URL).replace(/\/+$/, '')}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nabil-Access': accessCode }, body: JSON.stringify(body || {}) });
  } catch { throw err('network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw err(d.error || `http_${r.status}`);
  return d;
}
export const adminUsers = (conn, q = '') => adminCall('/v1/admin/users', conn, { q });
export const adminGrant = (conn, { email, amount, note }) => adminCall('/v1/admin/grant', conn, { email, amount, note });
export const adminCosts = (conn) => adminCall('/v1/admin/costs', conn, {});
