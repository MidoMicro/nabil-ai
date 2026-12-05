// رأس الهوية لكل طلب إلى الخادم الوسيط: رمز المالك إن كُتب (مدير)، وإلا رمز الحساب المسجَّل.
// مصدر واحد لكل الفحوص، فلا يفترق فحص عن آخر في طريقة الدخول.
// مع الحساب: إن كان الطلب داخل مشروع، تُضمن خانة الرصيد أولًا ويُرسل معرّف المشروع والتشغيل ليحتسبهما الخادم.
import { idToken } from './account.js';
import { aiContext, ensureSlot } from './billing.js';

export async function authHeaders(accessCode) {
  if (accessCode) {
    // المالك وحده: فرض مزود للمقارنة (صفحة الإدارة ← «مقارنة النماذج»). الخادم يتجاهله لغير المالك.
    let p = '';
    try { p = JSON.parse(localStorage.getItem('nabil-ai-settings') || '{}').testProvider || ''; } catch { /* */ }
    return { 'X-Nabil-Access': accessCode, ...(p === 'claude' || p === 'openai' ? { 'X-Nabil-Provider': p } : {}) };
  }
  const t = await idToken();
  if (!t) return {};
  const c = aiContext();
  if (!c?.projectId) return { Authorization: `Bearer ${t}` };
  await ensureSlot(c.projectId, t);
  return { Authorization: `Bearer ${t}`, 'X-Nabil-Project': c.projectId, 'X-Nabil-Run': c.runId || 'run_none' };
}
