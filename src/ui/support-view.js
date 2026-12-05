// صفحة «تواصل معنا» (#support، 7ب، 0.27.0).
// لا يوجد خادم دعم: الزر يفتح برنامج البريد عند المستخدم برسالة جاهزة فيها نسخة التطبيق وإيميل الحساب فقط.
// لا يُرفق أي نص من المخطوطات تلقائيًا، والصفحة تطلب صراحة عدم إرفاقها.
import { h, toast } from './dom.js';
import { icon } from './icons.js';
import { getLang } from './i18n.js';
import { cachedAccount } from '../net/account.js';

export const CONTACT = 'nabilai.app@gmail.com';

const T = {
  ar: {
    title: 'تواصل معنا',
    lead: 'عندك مشكلة أو سؤال أو اقتراح؟ راسلنا على الإيميل، ونرد في أقرب وقت.',
    send: 'اكتب رسالة', copy: 'انسخ الإيميل', copied: 'تم نسخ الإيميل.',
    sendHint: 'الزر يفتح برنامج البريد عندك برسالة جاهزة فيها نسخة التطبيق وإيميل حسابك، لنعرف حسابك بسرعة. لو لم يفتح شيء، انسخ الإيميل وراسلنا من بريدك.',
    privacy: 'لا ترفق المخطوطة ولا تنسخ نصوصها في الرسالة. يكفي وصف المشكلة واسم الفحص، وصورة شاشة إن احتجت (غطِّ فيها أي بيانات شخصية أو أرقام دفع).',
    faqTitle: 'قبل أن تراسلنا: أسئلة متكررة',
    faq: [
      ['دفعت ولم يظهر الرصيد', 'الرصيد يُضاف تلقائيًا خلال دقائق إذا دفعت **بنفس إيميل حسابك**. حدّث صفحة «الإعدادات». إن دفعت بإيميل مختلف أو مر وقت طويل، راسلنا ومعك **رقم العملية** من إيصال Payhip أو PayPal.'],
      ['رسالة الدخول لم تصل', 'افحص مجلد Spam أو Promotions؛ الرسالة من «Nabil AI» ‏noreply@nabilai.app. أو ادخل بحساب Google. على Safari قد لا تفتح نافذة Google، فاستخدم رابط الإيميل.'],
      ['أريد استرداد المبلغ', 'الرصيد الذي لم يُستخدم يُسترد كاملًا خلال 14 يومًا من الشراء. راسلنا بإيميل الحساب ورقم العملية. التفاصيل في صفحة الشروط.'],
      ['ظهر خطأ أثناء فحص الذكاء', 'أعد المحاولة بعد دقيقة. إن تكرر، راسلنا باسم الفحص ونص رسالة الخطأ كما ظهرت. لا يُخصم رصيد جديد عند إعادة التشغيل داخل نفس الخانة.'],
      ['مشاريعي اختفت', 'المشاريع محفوظة في متصفحك على هذا الجهاز فقط. افتح الموقع من نفس المتصفح والجهاز. للاحتياط استخدم «نسخ احتياطي» دوريًا.'],
    ],
    terms: 'الشروط والاسترداد', privacyLink: 'الخصوصية',
    subject: 'Nabil AI — طلب دعم',
    body: 'اكتب هنا ماذا كنت تفعل، وماذا ظهر لك:\n\n\n(مشكلة دفع؟ أضف رقم العملية من الإيصال)\n\n— بيانات تساعدنا (لا تحذفها) —\nإيميل الحساب: {acct}\nالنسخة: {ver}\nالصفحة: {page}\nالمتصفح: {ua}',
    noAcct: 'غير مسجّل الدخول',
  },
  en: {
    title: 'Contact us',
    lead: 'A problem, a question or a suggestion? Email us and we will reply as soon as we can.',
    send: 'Write an email', copy: 'Copy address', copied: 'Address copied.',
    sendHint: 'The button opens your mail app with a ready message containing the app version and your account email, so we can find your account quickly. If nothing opens, copy the address and write from your own mail.',
    privacy: 'Do not attach your manuscript or paste its text. Describe the problem and the check’s name; add a screenshot if needed (cover any personal or payment details).',
    faqTitle: 'Before you write: common questions',
    faq: [
      ['I paid but no credits appeared', 'Credits are added automatically within minutes if you paid **with the same email as your account**. Refresh Settings. If you used another email or it has been a while, write to us with the **transaction ID** from your Payhip or PayPal receipt.'],
      ['The sign-in email did not arrive', 'Check Spam or Promotions; it comes from “Nabil AI” noreply@nabilai.app. Or sign in with Google. On Safari the Google window may not open; use the email link instead.'],
      ['I want a refund', 'Unused credits are fully refundable within 14 days of purchase. Write with your account email and the transaction ID. Details are on the Terms page.'],
      ['An AI check showed an error', 'Try again after a minute. If it repeats, write with the check’s name and the error text as shown. Re-running inside the same slot does not take a new credit.'],
      ['My projects disappeared', 'Projects live in your browser on this device only. Open the site in the same browser and device. Use Backup regularly to be safe.'],
    ],
    terms: 'Terms & refunds', privacyLink: 'Privacy',
    subject: 'Nabil AI — support request',
    body: 'Tell us what you were doing and what you saw:\n\n\n(Payment issue? Add the transaction ID from your receipt)\n\n— Details that help us (please keep) —\nAccount email: {acct}\nVersion: {ver}\nPage: {page}\nBrowser: {ua}',
    noAcct: 'not signed in',
  },
};

const md = (s) => s.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? h('strong', {}, x) : x));

/** رابط mailto بموضوع ونص جاهزين. لا يحتوي إلا النسخة وإيميل الحساب والصفحة والمتصفح. */
export function supportMailto({ lang = getLang(), version = '', page = '', account = cachedAccount(), ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '') } = {}) {
  const L = T[lang] || T.ar;
  const body = L.body.replace('{acct}', account?.email || L.noAcct).replace('{ver}', version).replace('{page}', page || '—').replace('{ua}', String(ua).slice(0, 160));
  return `mailto:${CONTACT}?subject=${encodeURIComponent(L.subject)}&body=${encodeURIComponent(body)}`;
}

export function supportView({ version = '', from = '' } = {}) {
  const L = T[getLang()] || T.ar;
  const copy = async () => {
    try { await navigator.clipboard.writeText(CONTACT); toast(L.copied, 'ok'); } catch { toast(CONTACT, 'info'); }
  };
  return h('div', { class: 'form support' },
    h('h1', {}, icon('reply', 24), ' ', L.title),
    h('p', { class: 'muted' }, L.lead),
    h('div', { class: 'card' },
      h('div', { class: 'support-mail', dir: 'ltr' }, CONTACT),
      h('div', { class: 'row gap wrap' },
        h('a', { class: 'btn btn-primary', href: supportMailto({ version, page: from }) }, icon('reply', 18), ' ', L.send),
        h('button', { class: 'btn', onclick: copy }, L.copy),
      ),
      h('p', { class: 'muted small' }, L.sendHint),
      h('div', { class: 'alert alert-warn small' }, icon('shield', 15), ' ', L.privacy),
    ),
    h('div', { class: 'card' },
      h('h2', {}, L.faqTitle),
      ...L.faq.map(([q, a]) => h('details', { class: 'support-faq' }, h('summary', {}, q), h('p', {}, ...md(a)))),
    ),
    h('p', { class: 'muted small' }, h('a', { href: '#terms' }, L.terms), ' · ', h('a', { href: '#privacy' }, L.privacyLink)),
  );
}
