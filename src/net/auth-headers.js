// رأس الهوية لكل طلب إلى الخادم الوسيط: رمز المالك إن كُتب (مدير)، وإلا رمز الحساب المسجَّل.
// مصدر واحد لكل الفحوص، فلا يفترق فحص عن آخر في طريقة الدخول.
import { idToken } from './account.js';

export async function authHeaders(accessCode) {
  if (accessCode) return { 'X-Nabil-Access': accessCode };
  const t = await idToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}
