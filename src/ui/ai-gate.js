// بوابة فحوص الذكاء الاصطناعي للزائر غير الداخل بحسابه (0.23.0).
// في مشروع حقيقي لا نشغّل «معاينة تجريبية» بقواعد محلية تُوهم بأنها الذكاء الاصطناعي؛ نعرض بدلها دعوة واضحة للدخول.
// مشروع «التجربة» الاصطناعي يبقى يعرض المعاينة التجريبية الموسومة، لأنه مخصص لاستكشاف الطريقة.
import { h } from './dom.js';
import { icon } from './icons.js';
import { getLang } from './i18n.js';
import { isConnected } from './academic-view.js';
import { accountsEnabled } from '../net/firebase-config.js';

const S = {
  ar: { needs: 'يحتاج الدخول بحسابك', btn: 'ادخل لتشغيل الفحص', note: 'فحوص الذكاء الاصطناعي تعمل بحسابك وتُحتسب على رصيد المخطوطة. الفحوص البرمجية في هذه الصفحة مجانية ولا تحتاج حسابًا.' },
  en: { needs: 'Needs sign-in', btn: 'Sign in to run this check', note: 'AI checks run with your account and use a manuscript credit. The programmatic checks on this page are free and need no account.' },
};
const T = (k) => (S[getLang()] || S.ar)[k];

/** يرجع null إن كان التشغيل مسموحًا، وإلا زر الدخول. */
export function aiGate(p) {
  if (isConnected() || p?.synthetic || !accountsEnabled()) return null;
  return h('a', { class: 'btn btn-gate', href: '#settings', title: T('note') }, icon('lock', 16), T('btn'));
}
export const aiGateNote = (p) => (aiGate(p) ? h('p', { class: 'gate-note small' }, T('note')) : null);

/** نص شارة الفحص: «يحتاج الدخول» بدل «معاينة تجريبية» حين تكون البوابة مغلقة. */
export const badgeText = (p, live, liveText, demoText) => (live ? liveText : aiGate(p) ? T('needs') : demoText);
