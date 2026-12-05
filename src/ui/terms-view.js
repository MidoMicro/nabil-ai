// صفحة «الشروط وسياسة الاسترداد» (6د، 0.25.0).
// كل رقم هنا (الأسعار، حدود الخانة، المدد) يجب أن يطابق ما يطبّقه الخادم والواجهة؛
// الأسعار تُقرأ من store-config حتى لا تختلف. أي تغيير في حدود الخانة يحدّث هذه الصفحة في الالتزام نفسه.
import { h } from './dom.js';
import { icon } from './icons.js';
import { getLang } from './i18n.js';
import { PACKAGES } from '../net/store-config.js';

export const TERMS_VERSION = '2026-12-05';
const CONTACT = 'info@e3raf-on.com';

const T = {
  ar: {
    title: 'الشروط وسياسة الاسترداد',
    lead: 'نسخة {v}. هذه شروط استخدام Nabil AI بلغة واضحة. باستخدام فحوص الذكاء الاصطناعي أو شراء رصيد، توافق عليها.',
    sections: [
      ['١. ما هي الخدمة', [
        'Nabil AI مساعد لمراجعة المخطوطات العلمية قبل تقديمها: يفحص الأرقام والاستشهادات وشروط المجلة، ويساعد في الرد على المحكّمين. يقدّم ملاحظات واقتراحات مرتبطة بمواضعها في ملفك.',
        'الخدمة **أداة مساعدة، وليست تحكيمًا ولا قرار نشر**. القرار النهائي في كل تعديل لك، وقبول البحث قرار المجلة وحدها. لا نضمن قبول أي مخطوطة.',
      ]],
      ['٢. حدود الفحص', [
        'الفحوص البرمجية تفحص ما يمكن قراءته من الملف فقط، وتذكر ما تعذّر قراءته. وفحوص الذكاء الاصطناعي قد تخطئ أو تفوّت ملاحظة، ولهذا تظهر كل ملاحظة بموضعها ونصها لتتحقق منها بنفسك.',
        'أنت مسؤول عن مراجعة أي تعديل قبل اعتماده، وعن صحة البيانات والأرقام والإقرارات في مخطوطتك.',
      ]],
      ['٣. الحساب', [
        'الدخول بحساب Google أو برابط على إيميلك. الحساب للهوية والرصيد فقط؛ ملفاتك تبقى في متصفحك كما في صفحة الخصوصية. أنت مسؤول عن حماية الدخول إلى إيميلك وجهازك.',
      ]],
      ['٤. الرصيد وما يشمله', [
        'الفحوص البرمجية مجانية دائمًا. فحوص الذكاء الاصطناعي تحتاج رصيد مخطوطة.',
        'رصيد المخطوطة الواحدة يُخصم مرة واحدة عند أول فحص بالذكاء الاصطناعي في المشروع، بعد ظهور نافذة تأكيد وموافقتك. ويفتح للمشروع خانة تشمل: **4 تشغيلات** لفحوص الذكاء، و**20 رسالة** للمساعد، لمدة **60 يومًا** من الفتح.',
        'عرض المخطوطة الأولى ({p1}) مرة واحدة لكل حساب، ويشمل **تشغيلين** و**10 رسائل** للمساعد لمدة 60 يومًا.',
        '**«الصياغة الأكاديمية»** (خارج المشاريع): كل رصيد مخطوطة يضيف **20 طلبًا** إلى حسابك، ورصيد العرض الأول **5 طلبات**، وبحد أقصى **30 طلبًا في اليوم**. الطلبات غير المستخدمة تبقى في حسابك.',
        'الباقات الحالية: {packs}. الرصيد غير المستخدم لا ينتهي، ولا يُحوَّل إلى حساب آخر، ولا يُستبدل نقدًا إلا وفق سياسة الاسترداد أدناه.',
      ]],
      ['٥. الدفع', [
        'الدفع يتم في صفحة Payhip بواسطة PayPal أو البطاقة، ولا نرى بيانات بطاقتك. ادفع **بنفس إيميل حسابك** ليُضاف الرصيد إليه تلقائيًا. إن دفعت بإيميل مختلف، راسلنا برقم العملية وننقل الرصيد يدويًا.',
        'الأسعار بالدولار الأمريكي. قد يضيف البنك أو PayPal رسوم تحويل عملة لا نتحكم فيها.',
      ]],
      ['٦. سياسة الاسترداد', [
        '**رصيد لم يُستخدم:** تسترد ثمنه كاملًا إذا طلبت خلال **14 يومًا** من الشراء.',
        '**رصيد استُخدم** (فُتحت به خانة لمشروع): لا يُسترد، لأن تكلفة الفحص تُدفع لحظة تشغيله. الاستثناء: إذا منعك عطل من جهتنا من تشغيل فحوص الذكاء في الخانة، نعيد لك الرصيد أو ثمنه.',
        'في الباقات: يُحسب الاسترداد بنسبة المخطوطات غير المستخدمة. مثال: باقة 5 مخطوطات استُخدمت منها 2، تسترد ثمن 3.',
        'لطلب الاسترداد: راسل {mail} من إيميل حسابك مع رقم العملية. يصل المبلغ إلى وسيلة الدفع نفسها، ويُخصم الرصيد المسترد من حسابك تلقائيًا.',
      ]],
      ['٧. الاستخدام المقبول', [
        'ارفع مخطوطات تملكها أو مخوّل بمعالجتها. **إذا كنت محكّمًا، لا ترفع مخطوطة أرسلتها لك مجلة للتحكيم** إلا إذا سمحت سياسة المجلة بذلك، لأن معظم المجلات تلزم المحكّم بالسرية.',
        'لا تستخدم الخدمة لاختلاق بيانات أو نتائج أو مراجع، ولا لمحاولة تعطيلها أو تجاوز حدود الرصيد. يحق لنا إيقاف الحساب المخالف.',
      ]],
      ['٨. ملكية المحتوى', [
        'مخطوطتك وكل ما فيها ملكك. لا نطالب بأي حق فيها، ولا نستخدمها إلا لتشغيل الفحص الذي تطلبه. والتعديلات والردود المقترحة لك أن تستخدمها كما تشاء.',
        'ما يُرسل إلى مزوّد الذكاء الاصطناعي موضّح في صفحة الخصوصية.',
      ]],
      ['٩. التوفر والتعديلات', [
        'نسعى لأن تعمل الخدمة باستمرار، لكن قد تتوقف أحيانًا بسبب صيانة أو عطل عند أحد المزوّدين. قد نغيّر هذه الشروط أو الأسعار؛ التغيير لا يمس رصيدًا اشتريته قبله، ونحدّث تاريخ النسخة أعلى الصفحة.',
      ]],
      ['١٠. التواصل', [
        'لأي سؤال أو طلب استرداد أو حذف حساب: {mail}.',
      ]],
    ],
    privacyLink: 'صفحة الخصوصية',
  },
  en: {
    title: 'Terms and refund policy',
    lead: 'Version {v}. These are the terms of use of Nabil AI in plain language. By running AI checks or buying credits, you agree to them.',
    sections: [
      ['1. What the service is', [
        'Nabil AI is an assistant for reviewing scientific manuscripts before submission: it checks numbers, citations and journal requirements, and helps with responses to reviewers. It gives findings and suggestions tied to their location in your file.',
        'The service is **an aid, not peer review and not a publication decision**. Every change is your decision, and acceptance is the journal’s decision alone. We do not guarantee that any manuscript will be accepted.',
      ]],
      ['2. Limits of the checks', [
        'Programmatic checks cover only what can be read from the file and state what could not be read. AI checks can be wrong or miss an issue, which is why every finding shows its location and text so you can verify it yourself.',
        'You are responsible for reviewing any change before accepting it, and for the accuracy of the data, numbers and declarations in your manuscript.',
      ]],
      ['3. Your account', [
        'Sign in with Google or with a link sent to your email. The account is for identity and credits only; your files stay in your browser as described on the privacy page. You are responsible for protecting access to your email and device.',
      ]],
      ['4. Credits and what they include', [
        'Programmatic checks are always free. AI checks need a manuscript credit.',
        'One credit is deducted once, at the first AI check in a project, after a confirmation dialog and your consent. It opens a slot for that project with **4 runs** of AI checks and **20 assistant messages** for **60 days** from opening.',
        'The first-manuscript offer ({p1}) is once per account and includes **2 runs** and **10 assistant messages** for 60 days.',
        '**Academic Style** (outside projects): each manuscript credit adds **20 requests** to your account, and the first-manuscript offer credit **5 requests**, with at most **30 requests per day**. Unused requests stay in your account.',
        'Current packs: {packs}. Unused credits do not expire, cannot be transferred to another account, and are not exchanged for cash except under the refund policy below.',
      ]],
      ['5. Payment', [
        'Payment is made on Payhip through PayPal or card; we never see your card details. Pay **with the same email as your account** so the credits are added automatically. If you paid with a different email, send us the transaction number and we will move the credits manually.',
        'Prices are in US dollars. Your bank or PayPal may add currency conversion fees that we do not control.',
      ]],
      ['6. Refund policy', [
        '**Unused credits:** full refund if requested within **14 days** of purchase.',
        '**Used credits** (a slot was opened for a project): not refundable, because the cost of the checks is incurred when they run. Exception: if a fault on our side prevented you from running AI checks in the slot, we restore the credit or refund it.',
        'For packs, refunds are proportional to unused manuscripts. Example: a 5-manuscript pack with 2 used is refunded for 3.',
        'To request a refund, email {mail} from your account email with the transaction number. The money returns to the same payment method, and the refunded credits are removed from your account automatically.',
      ]],
      ['7. Acceptable use', [
        'Upload manuscripts you own or are authorized to process. **If you are a reviewer, do not upload a manuscript a journal sent you for review** unless the journal’s policy allows it, since most journals bind reviewers to confidentiality.',
        'Do not use the service to fabricate data, results or references, or to disrupt it or bypass credit limits. We may suspend accounts that do.',
      ]],
      ['8. Ownership of content', [
        'Your manuscript and everything in it is yours. We claim no rights in it and use it only to run the checks you request. You may use the suggested edits and replies as you wish.',
        'What is sent to the AI provider is described on the privacy page.',
      ]],
      ['9. Availability and changes', [
        'We aim to keep the service running, but it may stop at times for maintenance or a provider outage. We may change these terms or prices; changes do not affect credits bought before them, and we update the version date at the top of this page.',
      ]],
      ['10. Contact', [
        'For questions, refunds or account deletion: {mail}.',
      ]],
    ],
    privacyLink: 'Privacy page',
  },
};

function packsText(lang) {
  const paid = PACKAGES.filter((p) => !p.offer);
  if (!paid.length) return '—';
  const n = (c) => (lang === 'en' ? `${c} manuscripts` : `${c} ${c >= 11 ? 'مخطوطة' : 'مخطوطات'}`);
  return paid.map((p) => `${n(p.credits)} ${lang === 'en' ? 'for' : 'بـ'} ${p.price}`).join(lang === 'en' ? ', ' : '، ');
}

export function termsView() {
  const lang = getLang() === 'en' ? 'en' : 'ar';
  const L = T[lang];
  const offer = PACKAGES.find((p) => p.offer);
  const fill = (s) => s.replace('{v}', TERMS_VERSION).replace('{p1}', offer ? offer.price : '—').replace('{packs}', packsText(lang)).replace('{mail}', CONTACT);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const para = (txt) => h('p', { dir }, ...fill(txt).split('**').map((part, i) => (i % 2 ? h('strong', {}, part) : part)));
  return h('div', { class: 'card legal' },
    h('h2', {}, icon('checklist', 22), ' ', L.title),
    h('p', { class: 'lead', dir }, fill(L.lead)),
    ...L.sections.flatMap(([head, paras]) => [h('h3', {}, head), ...paras.map(para)]),
    h('p', { class: 'muted small' }, h('a', { href: '#privacy' }, L.privacyLink), ' · ', h('a', { href: `mailto:${CONTACT}` }, CONTACT)),
  );
}

export const _test = { T, packsText };
