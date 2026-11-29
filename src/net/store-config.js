// باقات الرصيد في Payhip (6ج). كل باقة منتج رقمي في متجر Payhip، ومفتاحها هو آخر جزء في رابطها
// (https://payhip.com/b/<key>). عدد المخطوطات هنا للعرض فقط؛ الخادم يضيف الرصيد من PAYHIP_PRODUCTS في Cloudflare،
// فيجب أن تتطابق القائمتان. والشراء يفتح صفحة Payhip نفسها: لا نرى بيانات الدفع ولا الكارت.
// ما دامت القائمة فارغة يختفي قسم الشراء.
export const CHECKOUT_BASE = 'https://payhip.com/b/';

/** @type {{ key: string, credits: number, price: string, offer?: boolean }[]} */
export const PACKAGES = [];

export const storeEnabled = () => PACKAGES.length > 0;
