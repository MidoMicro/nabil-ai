// نافذة الشراء (0.29.0): تظهر لحظة طلب فحص بالذكاء الاصطناعي والرصيد صفر، بدل رسالة خطأ.
// الزائر يرى السعر في اللحظة التي عرف فيها قيمة ما سيدفع له. الشراء يفتح صفحة Payhip في تبويب جديد.
import { h } from './dom.js';
import { icon } from './icons.js';
import { getLang } from './i18n.js';
import { PACKAGES, CHECKOUT_BASE, storeEnabled } from '../net/store-config.js';

const S = {
  ar: {
    title: 'رصيدك من المخطوطات خلص', lead: 'الفحص ده بالذكاء الاصطناعي ومحتاج رصيد مخطوطة واحدة للمشروع. الفحوص البرمجية تفضل مجانية زي ما هي.',
    n1: 'مخطوطة واحدة', nMany: '{n} مخطوطات', n20: '{n} مخطوطة', once: 'مرة واحدة لكل حساب', per: '{p} للمخطوطة', best: 'الأوفر', buy: 'اشترِ',
    note: 'ادفع بنفس إيميل حسابك، فيُضاف الرصيد تلقائيًا خلال لحظات. بعدها ارجع هنا وشغّل الفحص تاني. الدفع في صفحة Payhip، ولا نرى بيانات بطاقتك.',
    terms: 'الشروط وسياسة الاسترداد', later: 'مش دلوقتي',
  },
  en: {
    title: 'You are out of manuscript credits', lead: 'This is an AI check and needs one manuscript credit for the project. Programmatic checks stay free.',
    n1: 'One manuscript', nMany: '{n} manuscripts', n20: '{n} manuscripts', once: 'Once per account', per: '{p} per manuscript', best: 'Best value', buy: 'Buy',
    note: 'Pay with the same email as your account and the credits are added within moments. Then come back and run the check again. Checkout is on Payhip; we never see your card.',
    terms: 'Terms and refund policy', later: 'Not now',
  },
};
const L = () => S[getLang()] || S.ar;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
let openAt = 0;

/** يفتح النافذة مرة واحدة حتى لو وصل الخطأ من أكثر من طلب في نفس اللحظة. */
export function openBuyModal() {
  if (typeof document === 'undefined' || !storeEnabled()) return false;
  if (document.querySelector('.buy-modal') || Date.now() - openAt < 1500) return true;
  openAt = Date.now();
  const T = L();
  const close = () => ov.remove();
  const most = Math.max(...PACKAGES.map((x) => x.credits));
  const tile = (pk) => {
    const n = pk.credits;
    const num = Number(String(pk.price).replace(/[^0-9.]/g, ''));
    const per = pk.offer ? T.once : n > 1 && num ? fill(T.per, { p: `$${(num / n).toFixed(2).replace(/\.00$/, '')}` }) : '';
    const best = n === most;
    return h('div', { class: `buy-tile ${best ? 'best' : ''}` },
      best && h('span', { class: 'plan-flag' }, T.best),
      h('div', { class: 'buy-name' }, n === 1 ? T.n1 : fill(n >= 11 ? T.n20 : T.nMany, { n })),
      h('div', { class: 'buy-price', dir: 'ltr' }, pk.price),
      h('div', { class: 'buy-per muted small' }, per),
      h('a', { class: `btn ${best ? 'btn-primary' : ''}`, href: CHECKOUT_BASE + encodeURIComponent(pk.key), target: '_blank', rel: 'noopener noreferrer' }, T.buy));
  };
  const ov = h('div', { class: 'guide-overlay show buy-modal', role: 'dialog', 'aria-modal': 'true', onclick: (e) => { if (e.target === ov) close(); } },
    h('div', { class: 'guide consent buy-box' },
      h('button', { class: 'buy-x', 'aria-label': T.later, onclick: close }, icon('x', 18)),
      h('h2', {}, icon('credit', 22), ' ', T.title),
      h('p', {}, T.lead),
      h('div', { class: 'buy-tiles' }, ...PACKAGES.map(tile)),
      h('p', { class: 'muted small' }, icon('shield', 14), ' ', T.note, ' ', h('a', { href: '#terms', onclick: close }, T.terms), '.'),
      h('div', { class: 'guide-actions' }, h('button', { class: 'btn', onclick: close }, T.later)),
    ));
  document.body.appendChild(ov);
  return true;
}
