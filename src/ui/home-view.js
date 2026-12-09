// الصفحة الرئيسية (0.24.0، الاتجاه ب+ج المعتمد). شريط كحلي غامق بعنوان كبير في الوسط، تخرج من أسفله صفحة مخطوطة بملاحظاتها،
// ثم جدول جاهزية بالحالات الحقيقية من المخطوطة النموذجية (لا أعداد مخترعة)، ثم الفحوص والخطوات والباقات.
// العنصر المميز: صفحة مخطوطة عليها ملاحظات في الهامش، كما يراها المحكّم —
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
    title: 'المحكّم سيقرأ كل رقم. اقرأه أنت أولًا.',
    lead: 'ارفع مخطوطتك، واعرف قبل التقديم ما الذي ينقص — كل ملاحظة بموضعها ونصها الحرفي من ملفك.',
    upload: 'ارفع مخطوطتك',
    haveTitle: 'إيه اللي عندك دلوقتي؟', haveLead: 'اختر حالتك، ونبدأ من الخطوة المناسبة لها.',
    have: [
      ['report', 'مخطوطة قبل التقديم', 'مراجعة الأرقام والاستشهادات والصياغة، ومطابقة شروط مجلتك.', 'both', 'ابدأ المراجعة'],
      ['reply', 'وصلتني تعليقات المحكّمين', 'لكل تعليق: مكانه في مخطوطتك، والمطلوب، والتعديل والرد المقترحان، وما يحتاجك أنت.', 'replyplan', 'ابدأ خطة الرد'],
      ['checklist', 'عايز أطابق شروط المجلة', 'من دليل المؤلفين الذي ترفعه، ثم تجهيز نسخة Word بالتعديلات التي توافق عليها.', 'journal', 'طابق الشروط'],
      ['package', 'جاهز أقدّم', 'الملفات المطلوبة، وتطابق العنوان والمؤلفين، وما يكشف الهوية في نسخة التحكيم.', 'package', 'افحص الحزمة'],
    ],
    exampleTitle: 'شكل الملاحظة: حقيقة من ملفك، لا تقدير',
    exampleLead: 'كل بند بحالته وسببه وموضعه. لا نسبة مئوية مخترعة، ولا «جاهز 100%».',
    readyTitle: 'قبل أن تضغط «تقديم»: اعرف ما اكتمل وما ينقص',
    readyLead: 'كل بند يظهر بحالته وسببه وموضعه. لا نسبة مئوية مخترعة، ولا «جاهز 100%».',
    readyFile: 'المخطوطة النموذجية · بحث أصلي', readyMeta: 'النسخة 1 · دليل المؤلفين التجريبي',
    readyStatus: 'يحتاج تعديلًا',
    readyRows: [
      ['نسبة الوفيات: 0.07% مقابل 0.7%', 'القيمة الصحيحة تحتاج الرجوع إلى بياناتك.', 'Abstract ¶1 · Table 2, row 3'],
      ['Figure 3 بلا تسمية', 'النص يحيل إليه ولا توجد تسمية مقابلة.', 'Results ¶4'],
      ['8 كلمات مفتاحية والحد 3–6', 'الشرط من دليل المؤلفين، صفحة 4.', 'Keywords · Guidelines p. 4'],
    ],
    readyLegend: 'الحالات الأخرى التي قد تراها: مطابق، توصية، يحتاج تحققًا، غير منطبق.',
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
      ['ارفع', 'المخطوطة (Word)، ومعها دليل المجلة أو تعليقات المحكّمين حسب حالتك.'],
      ['افحص', 'الفحوص البرمجية مجانية بلا حساب. فحوص الذكاء برصيد مخطوطة، بعد تأكيدك.'],
      ['استلم', 'ملاحظات بأدلتها من ملفك، وتقرير Word، ونسخة معدّلة بما توافق عليه فقط.'],
    ],
    priceTitle: 'رصيد المخطوطات',
    priceLead: 'تدفع مرة لكل مخطوطة، ولا اشتراك. الفحوص البرمجية مجانية دائمًا.',
    perOne: '{p} للمخطوطة', once: 'مرة واحدة لكل حساب', best: 'الأوفر',
    inclFull: ['كل فحوص الذكاء الاصطناعي للمشروع', '4 تشغيلات بعد كل تعديل', '20 رسالة للمساعد', '60 يومًا من أول استخدام'],
    inclTrial: ['كل فحوص الذكاء الاصطناعي للمشروع', 'تشغيلان', '10 رسائل للمساعد', '60 يومًا من أول استخدام'],
    n1: 'مخطوطة واحدة', nMany: '{n} مخطوطات', n20: '{n} مخطوطة',
    buy: 'اشترِ', signToBuy: 'ادخل لتشتري', buyNote: 'ادفع بنفس إيميل حسابك، فيُضاف الرصيد إليه تلقائيًا. الدفع في صفحة Payhip، ولا نرى بيانات بطاقتك.', termsNote: 'بالشراء توافق على', termsLink: 'الشروط وسياسة الاسترداد',
    trustTitle: 'ملفاتك لا تغادر جهازك',
    trust: [
      'المخطوطة والتقارير محفوظة في متصفحك وحده، لا على خادم.',
      'فحوص الذكاء الاصطناعي ترسل الجزء اللازم من النص فقط، بعد ضغطك وموافقتك.',
      'كل ملاحظة مرتبطة بموضعها والنص الحرفي، وما لم يُتحقق منه يُكتب صراحةً.',
    ],
    trustLink: 'اقرأ صفحة الخصوصية',
  },
  en: {
    title: 'The reviewer will read every number. Read it first.',
    lead: 'Upload your manuscript and see what is missing before you submit — every finding with its location and exact text from your file.',
    upload: 'Upload your manuscript',
    haveTitle: 'What do you have right now?', haveLead: 'Pick your situation and we start from the right step.',
    have: [
      ['report', 'A manuscript before submission', 'Numbers, citations and wording reviewed, and checked against your journal’s guidelines.', 'both', 'Start the review'],
      ['reply', 'I received reviewer comments', 'For each comment: where it is in your manuscript, what is asked, a suggested edit and reply, and what needs you.', 'replyplan', 'Start a reply plan'],
      ['checklist', 'I need to meet journal requirements', 'From the author guidelines you upload, then a Word copy with the edits you approve.', 'journal', 'Check requirements'],
      ['package', 'Ready to submit', 'Required files, matching title and authors, and anything identifying in the review copy.', 'package', 'Check the package'],
    ],
    exampleTitle: 'What a finding looks like: a fact from your file, not a guess',
    exampleLead: 'Each item shows its status, its reason and its location. No invented percentages, no “100% ready”.',
    readyTitle: 'Before you click “Submit”: know what is done and what is missing',
    readyLead: 'Each item shows its status, its reason and its location. No invented percentages, no “100% ready”.',
    readyFile: 'Sample manuscript · Original research', readyMeta: 'Version 1 · Sample author guidelines',
    readyStatus: 'Needs revision',
    readyRows: [
      ['Mortality: 0.07% vs 0.7%', 'The correct value needs your data.', 'Abstract ¶1 · Table 2, row 3'],
      ['Figure 3 has no caption', 'The text cites it, but no matching caption exists.', 'Results ¶4'],
      ['8 keywords; the limit is 3–6', 'Requirement from the author guidelines, p. 4.', 'Keywords · Guidelines p. 4'],
    ],
    readyLegend: 'Other statuses you may see: compliant, recommendation, needs verification, not applicable.',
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
      ['Upload', 'The manuscript (Word), plus the journal guidelines or reviewer comments, depending on your situation.'],
      ['Check', 'Programmatic checks are free without an account. AI checks use a manuscript credit, after you confirm.'],
      ['Receive', 'Findings with evidence from your file, a Word report, and an edited copy with only what you approve.'],
    ],
    priceTitle: 'Manuscript credits',
    priceLead: 'Pay once per manuscript, no subscription. Programmatic checks are always free.',
    perOne: '{p} per manuscript', once: 'Once per account', best: 'Best value',
    inclFull: ['All AI checks for the project', '4 runs as you revise', '20 assistant messages', '60 days from first use'],
    inclTrial: ['All AI checks for the project', '2 runs', '10 assistant messages', '60 days from first use'],
    n1: 'One manuscript', nMany: '{n} manuscripts', n20: '{n} manuscripts',
    buy: 'Buy', signToBuy: 'Sign in to buy', buyNote: 'Pay with the same email as your account and the credits are added to it automatically. Checkout is on Payhip; we never see your card.', termsNote: 'By buying you agree to the', termsLink: 'terms and refund policy',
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

/** جدول الجاهزية: الحالات الثلاث الحقيقية من المخطوطة النموذجية، والعدّاد محسوب من الصفوف نفسها. */
function readiness(onDemo, { compact = false } = {}) {
  const T = L();
  const rows = compact ? T.readyRows.slice(0, 1) : T.readyRows;
  return h('section', { class: 'home-sec ready-sec' },
    h('div', { class: 'sec-head' }, h('h2', {}, compact ? T.exampleTitle : T.readyTitle), h('p', { class: 'muted' }, compact ? T.exampleLead : T.readyLead)),
    h('div', { class: 'ready' },
      h('div', { class: 'ready-head' },
        h('div', {}, h('strong', {}, T.readyFile), h('div', { class: 'muted small' }, T.readyMeta)),
        h('span', { class: 'chip st-needs_edit' }, `${T.readyStatus}: ${rows.length}`),
      ),
      ...rows.map(([title, why, where]) => h('div', { class: 'ready-row' },
        h('span', { class: 'chip st-needs_edit' }, T.readyStatus),
        h('div', {}, h('strong', {}, title), h('div', { class: 'muted small' }, why)),
        h('span', { class: 'ready-loc', dir: 'ltr' }, where),
      )),
      h('div', { class: 'ready-foot' },
        h('span', { class: 'muted small' }, T.readyLegend),
        h('button', { class: 'btn', type: 'button', onclick: onDemo }, icon('flask', 16), T.demo),
      ),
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
    h('p', { class: 'muted small plans-note' }, icon('shield', 14), ' ', T.buyNote, ' ', T.termsNote, ' ', h('a', { href: '#terms' }, T.termsLink), '.'),
  );
}

export function homeSections({ projectsSection, onDemo, persistentWarning }) {
  const T = L();
  const hasProjects = !!projectsSection?.dataset?.count && projectsSection.dataset.count !== '0';
  const hero = h('section', { class: 'hero3 hero-simple' },
    h('div', { class: 'hero3-text' },
      h('h1', {}, T.title),
      h('p', { class: 'hero3-lead' }, T.lead),
      h('div', { class: 'row gap wrap hero3-cta' },
        h('a', { class: 'btn btn-amber btn-lg', href: '#new' }, icon('upload', 18), T.upload),
        h('button', { class: 'linkbtn hero3-demo', type: 'button', onclick: onDemo }, icon('flask', 16), ' ', T.demo),
      ),
      h('p', { class: 'hero3-privacy small' }, icon('shield', 15), h('span', {}, T.privacy, ' ', h('a', { href: '#privacy' }, T.privacyLink))),
    ),
    h('div', { class: 'hero3-stage' }, annotatedPage()),
  );
  // «إيه اللي عندك دلوقتي؟» (0.29.0): يدخل الزائر من حالته لا من قائمة المزايا
  const have = h('section', { class: 'home-sec have-sec' },
    h('div', { class: 'sec-head' }, h('h2', {}, T.haveTitle), h('p', { class: 'muted' }, T.haveLead)),
    h('div', { class: 'have' }, ...T.have.map(([ico, title, sub, path, cta]) => h('a', { class: `have-card ${path === 'replyplan' ? 'have-new' : ''}`, href: `#new?path=${path}` },
      h('span', { class: 'have-ico' }, icon(ico, 22)),
      h('strong', {}, title), h('p', {}, sub),
      h('span', { class: 'have-cta' }, cta, ' ', icon('arrow', 14))))),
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
  void checks; // قائمة الفحوص الست حلّت محلها بطاقات «إيه اللي عندك دلوقتي؟» (0.29.0)
  return hasProjects
    ? [persistentWarning, have, projectsSection, trust]
    : [persistentWarning, hero, have, how, readiness(onDemo, { compact: true }), trust, projectsSection];
}

/** صفحة «الأسعار» المستقلة (0.29.0): الباقات خرجت من الرئيسية وتُفتح من أيقونة في القائمة الجانبية. */
export function pricingView() {
  const sec = pricing();
  return h('div', { class: 'pricing-page' }, sec || h('div', { class: 'empty' }, getLang() === 'ar' ? 'الشراء غير مفعّل حاليًا.' : 'Purchasing is not enabled right now.'));
}
