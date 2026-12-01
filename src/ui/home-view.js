// الصفحة الرئيسية (0.23.0). العنصر المميز: صفحة مخطوطة عليها ملاحظات في الهامش، كما يراها المحكّم —
// وهي الحالات الثلاث نفسها التي يمسكها التطبيق في المخطوطة الاصطناعية (نسبة مختلفة، شكل بلا تسمية، كلمات مفتاحية زائدة).
// ما عداها هادئ: قائمة فحوص بخطوط فاصلة، ثلاث خطوات مرقّمة لأنها تسلسل فعلي، وباقات الرصيد.
import { h } from './dom.js';
import { icon } from './icons.js';
import { getLang } from './i18n.js';
import { PACKAGES, CHECKOUT_BASE, storeEnabled } from '../net/store-config.js';
import { cachedAccount } from '../net/account.js';
import { accountsEnabled } from '../net/firebase-config.js';

const S = {
  ar: {
    title: 'راجِع مخطوطتك بعين المحكّم قبل أن تقدّمها',
    lead: 'يقارن Nabil AI الأرقام بين الملخص والجداول، ويطابق الاستشهادات بقائمة المراجع، ويفحص المخطوطة مقابل دليل المؤلفين لمجلتك. كل ملاحظة تشير إلى موضعها في الملف ومعها النص كما ورد.',
    start: 'ابدأ مشروعًا', demo: 'جرّب على مخطوطة نموذجية',
    privacy: 'ملفاتك تبقى في متصفحك، ولا يُرسل منها شيء إلا بضغطة منك.', privacyLink: 'أين تذهب بياناتك',
    pageLabel: 'مثال من مخطوطة نموذجية',
    notes: [
      ['قيمتان مختلفتان للنتيجة نفسها', 'الملخص 0.07%، والجدول 2 يذكر 0.7%.', 'Abstract، الفقرة 1 · Table 2، الصف 3'],
      ['إحالة إلى شكل بلا تسمية', 'النص يحيل إلى Figure 3، ولا توجد تسمية لـ Figure 3 في الملف.', 'Results، الفقرة 4'],
      ['كلمات مفتاحية أكثر من المسموح', '8 كلمات، ودليل المجلة يسمح بـ 3 إلى 6.', 'Keywords · دليل المؤلفين، ص 4'],
    ],
    checksTitle: 'ما الذي يفحصه',
    checks: [
      ['numbers', 'الأرقام عبر المخطوطة', 'النسب والأعداد والعينات بين الملخص والمتن والجداول، ولو تباعدت مواضعها.'],
      ['quote', 'الاستشهادات والمراجع', 'كل إحالة رقمية مقابل قائمة المراجع، وبيانات المراجع مقابل Crossref.'],
      ['checklist', 'شروط المجلة', 'من دليل المؤلفين الذي ترفعه: الملخص، وعدد الكلمات، والأقسام، والإقرارات.'],
      ['reply', 'الرد على المحكّمين', 'يربط كل تعليق بما تغيّر فعلًا في النسخة المعدّلة، ولا يدّعي تعديلًا لم يحدث.'],
      ['pen', 'الصياغة الأكاديمية', 'اقتراحات لوضوح الجملة تحافظ على الأرقام والمصطلحات كما هي.'],
      ['package', 'حزمة التقديم', 'الملفات المطلوبة، وتطابق العنوان والمؤلفين، وما يكشف الهوية في نسخة التحكيم.'],
    ],
    howTitle: 'كيف يعمل',
    how: [
      ['ارفع المخطوطة ودليل المجلة', 'ملف Word للمخطوطة، وPDF أو Word لدليل المؤلفين.'],
      ['اقرأ الفحوص البرمجية مجانًا', 'الإحالات، والترقيم، والكلمات المفتاحية، وشروط الدليل. بلا حساب وبلا رصيد.'],
      ['شغّل فحوص الذكاء الاصطناعي', 'برصيد مخطوطة واحدة للمشروع، بعد تأكيدك. كل ملاحظة تمر بتحقق من موضعها ونصها قبل أن تراها.'],
    ],
    priceTitle: 'رصيد المخطوطات',
    priceLead: 'تدفع مرة لكل مخطوطة، ولا اشتراك. الفحوص البرمجية مجانية دائمًا.',
    perOne: '{p} للمخطوطة', once: 'مرة واحدة لكل حساب', best: 'الأوفر',
    inclFull: ['كل فحوص الذكاء الاصطناعي للمشروع', '4 تشغيلات بعد كل تعديل', '20 رسالة للمساعد', '60 يومًا من أول استخدام'],
    inclTrial: ['كل فحوص الذكاء الاصطناعي للمشروع', 'تشغيلان', '10 رسائل للمساعد', '60 يومًا من أول استخدام'],
    n1: 'مخطوطة واحدة', nMany: '{n} مخطوطات', n20: '{n} مخطوطة',
    buy: 'اشترِ', signToBuy: 'ادخل لتشتري', buyNote: 'ادفع بنفس إيميل حسابك، فيُضاف الرصيد إليه تلقائيًا. الدفع في صفحة Payhip، ولا نرى بيانات بطاقتك.',
    trustTitle: 'ملفاتك لا تغادر جهازك',
    trust: [
      'المخطوطة والتقارير محفوظة في متصفحك وحده، لا على خادم.',
      'فحوص الذكاء الاصطناعي ترسل الجزء اللازم من النص فقط، بعد ضغطك وموافقتك.',
      'كل ملاحظة مرتبطة بموضعها والنص الحرفي، وما لم يُتحقق منه يُكتب صراحةً.',
    ],
    trustLink: 'اقرأ صفحة الخصوصية',
  },
  en: {
    title: 'Read your manuscript the way a reviewer will, before you submit',
    lead: 'Nabil AI compares numbers between the abstract and the tables, matches citations to the reference list, and checks the manuscript against your journal’s author guidelines. Every finding points to its place in the file, with the text exactly as written.',
    start: 'Start a project', demo: 'Try a sample manuscript',
    privacy: 'Your files stay in your browser, and nothing is sent unless you click.', privacyLink: 'Where your data goes',
    pageLabel: 'Example from a sample manuscript',
    notes: [
      ['Two values for the same result', 'The abstract says 0.07%; Table 2 says 0.7%.', 'Abstract, paragraph 1 · Table 2, row 3'],
      ['Reference to a figure with no caption', 'The text cites Figure 3, but the file has no caption for Figure 3.', 'Results, paragraph 4'],
      ['More keywords than allowed', '8 keywords; the journal allows 3 to 6.', 'Keywords · Author guidelines, p. 4'],
    ],
    checksTitle: 'What it checks',
    checks: [
      ['numbers', 'Numbers across the manuscript', 'Rates, counts and samples between abstract, body and tables, however far apart.'],
      ['quote', 'Citations and references', 'Every numbered citation against the reference list, and reference data against Crossref.'],
      ['checklist', 'Journal requirements', 'From the guidelines you upload: abstract, word count, sections, declarations.'],
      ['reply', 'Response to reviewers', 'Links each comment to what actually changed in the revision, and never claims a change that did not happen.'],
      ['pen', 'Academic style', 'Clarity suggestions that keep numbers and terms exactly as they are.'],
      ['package', 'Submission package', 'Required files, matching title and authors, and anything identifying in the review copy.'],
    ],
    howTitle: 'How it works',
    how: [
      ['Upload the manuscript and the guidelines', 'A Word file for the manuscript; PDF or Word for the author guidelines.'],
      ['Read the programmatic checks for free', 'Citations, numbering, keywords and guideline requirements. No account, no credit.'],
      ['Run the AI checks', 'With one manuscript credit per project, after you confirm. Every finding is verified against its location and text before you see it.'],
    ],
    priceTitle: 'Manuscript credits',
    priceLead: 'Pay once per manuscript, no subscription. Programmatic checks are always free.',
    perOne: '{p} per manuscript', once: 'Once per account', best: 'Best value',
    inclFull: ['All AI checks for the project', '4 runs as you revise', '20 assistant messages', '60 days from first use'],
    inclTrial: ['All AI checks for the project', '2 runs', '10 assistant messages', '60 days from first use'],
    n1: 'One manuscript', nMany: '{n} manuscripts', n20: '{n} manuscripts',
    buy: 'Buy', signToBuy: 'Sign in to buy', buyNote: 'Pay with the same email as your account and the credits are added to it automatically. Checkout is on Payhip; we never see your card.',
    trustTitle: 'Your files never leave your device',
    trust: [
      'The manuscript and reports are kept in your browser only, not on a server.',
      'AI checks send only the part of the text they need, after you click and confirm.',
      'Every finding is tied to its location and exact text; anything unverified is stated plainly.',
    ],
    trustLink: 'Read the privacy page',
  },
};
const L = () => S[getLang()] || S.ar;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/** صفحة المخطوطة بملاحظات الهامش — العنصر الذي يُعرّف المنتج. */
function annotatedPage() {
  const T = L();
  const mark = (cls, n, text) => h('mark', { class: `ms-mark ${cls}`, 'data-n': String(n) }, text);
  return h('figure', { class: 'ms', 'aria-label': T.pageLabel },
    h('div', { class: 'ms-sheet', dir: 'ltr', lang: 'en' },
      h('div', { class: 'ms-kicker' }, 'Original research'),
      h('div', { class: 'ms-title' }, 'Early anticoagulation and in-hospital outcomes after hip fracture surgery'),
      h('div', { class: 'ms-h' }, 'Abstract'),
      h('p', {}, 'Among 1,204 patients, in-hospital mortality was ', mark('m-amber', 1, '0.07%'), ' in the early group, with no increase in major bleeding (95% CI 0.4–1.9).'),
      h('div', { class: 'ms-kw' }, h('b', {}, 'Keywords: '), mark('m-blue', 3, 'anticoagulation; hip fracture; mortality; bleeding; orthogeriatrics; surgery timing; cohort; outcomes')),
      h('div', { class: 'ms-h' }, 'Results'),
      h('p', {}, 'Time to first dose varied by ward ', mark('m-blue', 2, '(Figure 3)'), ', while baseline characteristics were balanced (Table 1).'),
      h('div', { class: 'ms-lines', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    ),
    h('div', { class: 'ms-notes' },
      ...T.notes.map(([title, fact, where], i) => h('figcaption', { class: `ms-note n${i + 1}` },
        h('span', { class: 'ms-num' }, String(i + 1)),
        h('div', {}, h('strong', {}, title), h('p', {}, fact), h('span', { class: 'ms-where' }, where)),
      )),
    ),
  );
}

function pricing() {
  if (!storeEnabled()) return null;
  const T = L();
  const signed = !!cachedAccount();
  const tile = (pk) => {
    const n = pk.credits;
    const name = n === 1 ? T.n1 : fill(n >= 11 ? T.n20 : T.nMany, { n });
    const num = Number(String(pk.price).replace(/[^0-9.]/g, ''));
    const per = n > 1 && num ? fill(T.perOne, { p: `$${(num / n).toFixed(2).replace(/\.00$/, '')}` }) : null;
    const best = n === Math.max(...PACKAGES.map((x) => x.credits));
    const cta = signed
      ? h('a', { class: `btn ${best ? 'btn-primary' : ''}`, href: CHECKOUT_BASE + encodeURIComponent(pk.key), target: '_blank', rel: 'noopener noreferrer' }, T.buy)
      : (accountsEnabled() ? h('a', { class: `btn ${best ? 'btn-primary' : ''}`, href: '#settings' }, icon('user', 16), T.signToBuy) : null);
    return h('article', { class: `plan ${best ? 'plan-best' : ''} ${pk.offer ? 'plan-trial' : ''}` },
      best && h('span', { class: 'plan-flag' }, T.best),
      h('div', { class: 'plan-name' }, name),
      h('div', { class: 'plan-price', dir: 'ltr' }, pk.price),
      h('div', { class: 'plan-per' }, pk.offer ? T.once : per),
      h('ul', { class: 'plan-incl' }, ...(pk.offer ? T.inclTrial : T.inclFull).map((x) => h('li', {}, icon('check', 16), x))),
      cta,
    );
  };
  return h('section', { class: 'home-sec', id: 'pricing' },
    h('div', { class: 'sec-head' }, h('h2', {}, T.priceTitle), h('p', { class: 'muted' }, T.priceLead)),
    h('div', { class: 'plans' }, ...PACKAGES.map(tile)),
    h('p', { class: 'muted small plans-note' }, icon('shield', 14), ' ', T.buyNote),
  );
}

export function homeSections({ projectsSection, onDemo, persistentWarning }) {
  const T = L();
  const hasProjects = !!projectsSection?.dataset?.count && projectsSection.dataset.count !== '0';
  const hero = h('section', { class: `hero2 ${hasProjects ? 'hero2-compact' : ''}` },
    h('div', { class: 'hero2-text' },
      h('h1', {}, T.title),
      h('p', { class: 'hero2-lead' }, T.lead),
      h('div', { class: 'row gap wrap' },
        h('a', { class: 'btn btn-primary btn-lg', href: '#new' }, icon('plus', 18), T.start),
        h('button', { class: 'btn btn-lg', type: 'button', onclick: onDemo }, icon('flask', 18), T.demo),
      ),
      h('p', { class: 'hero2-privacy small' }, icon('shield', 15), h('span', {}, T.privacy, ' ', h('a', { href: '#privacy' }, T.privacyLink))),
    ),
    annotatedPage(),
  );
  const checks = h('section', { class: 'home-sec' },
    h('div', { class: 'sec-head' }, h('h2', {}, T.checksTitle)),
    h('ul', { class: 'checks-list' }, ...T.checks.map(([ico, title, sub]) => h('li', {},
      h('span', { class: 'cl-ico' }, icon(ico, 22)), h('div', {}, h('strong', {}, title), h('p', {}, sub))))),
  );
  const how = h('section', { class: 'home-sec' },
    h('div', { class: 'sec-head' }, h('h2', {}, T.howTitle)),
    h('ol', { class: 'how' }, ...T.how.map(([title, sub]) => h('li', {}, h('strong', {}, title), h('p', {}, sub)))),
  );
  const trust = h('section', { class: 'trust' },
    h('div', { class: 'trust-in' },
      h('span', { class: 'trust-ico' }, icon('shield', 34)),
      h('div', {},
        h('h2', {}, T.trustTitle),
        h('ul', {}, ...T.trust.map((x) => h('li', {}, icon('check', 16), x))),
        h('a', { class: 'trust-link', href: '#privacy' }, T.trustLink),
      ),
    ),
  );
  return hasProjects
    ? [persistentWarning, projectsSection, pricing(), trust]
    : [persistentWarning, hero, checks, how, pricing(), trust, projectsSection];
}
