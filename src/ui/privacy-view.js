// صفحة «الخصوصية وأين تذهب بياناتك».
// كل سطر هنا يصف ما يفعله الكود فعلًا. عند تغيير أي مسار شبكي أو تخزين، تُحدَّث هذه الصفحة
// في الالتزام نفسه. لا تُكتب هنا وعود عن مزوّد خارجي لا تدعمها شروطه.
import { h } from './dom.js';
import { icon } from './icons.js';
import { getLang } from './i18n.js';
import { CROSSREF_SOURCE } from '../net/crossref.js';

const T = {
  ar: {
    title: 'الخصوصية: أين تذهب بياناتك',
    lead: 'المخطوطة ملك المؤلف وقد تكون غير منشورة. هذه الصفحة تصف بالضبط أين يُحفظ كل شيء ومتى يغادر جهازك. ما لم يُذكر هنا صراحةً لا يحدث.',
    s1: '١. الملفات تبقى في متصفحك',
    p1: 'عند رفع مخطوطة أو دليل مجلة أو أي ملف آخر، يُخزَّن داخل قاعدة بيانات المتصفح على هذا الجهاز (IndexedDB). لا تُرفع إلى أي خادم تلقائيًا، ولا إلى خادم هذا الموقع. من يفتح التطبيق من جهاز آخر أو متصفح آخر لن يرى مشاريعك. ومن له وصول إلى هذا الجهاز وهذا المتصفح يراها.',
    p1b: 'التقارير والملاحظات وقرارات الاعتماد، والمحادثة مع المساعد، تُحفظ في المكان نفسه.',
    s2: '٢. الفحوص البرمجية لا تغادر الجهاز',
    p2: 'عدّ الكلمات، وإحالات الأشكال والجداول، وترقيم المراجع، وقائمة الملفات المطلوبة، واتساق العنوان والمؤلفين، وفحص التعمية، وقراءة ملفات Word وPDF، وتوليد التقارير والملفات المعدّلة — كل ذلك يعمل داخل المتصفح ولا يُرسل منه شيء.',
    s3: '٣. فحوص الذكاء الاصطناعي: هنا فقط يغادر النص',
    p3: 'فحوص الذكاء لا تعمل إلا بضغطة منك، وقبل كل إرسال تظهر شاشة تذكر الملف وعدد المواضع وحجم النص. المسار: متصفحك ← خادمك الوسيط على Cloudflare ← Claude API من Anthropic. مفتاح الخدمة على خادمك ولا يمر بالمتصفح.',
    tHead: ['الفحص', 'ما الذي يُرسل'],
    rows: [
      ['التحليل السياقي', 'نص الفقرات وخلايا الجداول، على دفعات تغطي المخطوطة'],
      ['اتساق الأرقام', 'الجمل والخلايا التي تحمل أرقامًا فقط'],
      ['تطابق الاستشهاد مع المرجع', 'الجملة المستشهِدة وعنوان المرجع فقط'],
      ['تحسين الصياغة الأكاديمية', 'الفقرة التي تختارها أنت'],
      ['مسودات الردود', 'نص التعليق والمقاطع المرتبطة به'],
      ['ترجمة الملاحظات', 'نصوص الملاحظات، لا المخطوطة'],
      ['المساعد (أسئلة عن النتائج)', 'سؤالك وآخر رسائل المحادثة، والملاحظات الموثقة بمقتطفاتها القصيرة، وجدول الفحوص — لا المخطوطة كاملة ولا ملاحظاتك الشخصية'],
    ],
    s4: '٤. التحقق من المراجع عبر Crossref',
    p4: 'يُرسَل معرّف DOI وحده إلى {src}. لا يُرسَل أي نص من المخطوطة. يعمل عند ضغطك عليه فقط.',
    sAcc: '٤ب. الحساب والدخول',
    pAcc: 'الحساب للهوية فقط، ولا علاقة له بملفاتك: مخطوطاتك وتقاريرك تبقى في متصفحك كما في القسم ١. عند الدخول، تتحقق خدمة Firebase Authentication من Google من هويتك، فيصلها إيميلك (ومع حساب Google: اسمك وصورتك كما في حسابك). ومع كل طلب ذكاء اصطناعي يُرسَل إلى الخادم الوسيط رمز دخول مؤقت يحمل إيميلك ومعرّف حسابك، ليتحقق الخادم أن الحساب مسموح له. «اختبار الحساب» يرسل هذا الرمز وحده بلا أي نص.',
    sBill: '٤ج. الرصيد',
    pBill: 'عند تفعيل الرصيد، يحفظ الخادم الوسيط في قاعدة بيانات على Cloudflare (D1): إيميلك ومعرّف حسابك، ورصيدك، وسجل كل إضافة وخصم، ولكل مشروع فتحت له خانة رصيد: معرّفه العشوائي الذي ينشئه التطبيق (لا اسم المشروع ولا اسم الملف) وتاريخ الفتح والانتهاء وعدد التشغيلات والطلبات ورسائل المساعد. لا يُحفظ هناك أي نص من المخطوطة أو الملاحظات. ومع كل طلب ذكاء يُرسل معرّف المشروع والتشغيل فقط. صفحة «الإدارة» يراها صاحب الموقع وحده برمز المدير.',
    s5: '٥. الاحتفاظ: ما نعرفه وما لا نعرفه',
    p5: 'ما يصل إلى Claude API تحكمه شروط Anthropic وإعدادات حسابك، لا هذا التطبيق. **لا نَعِدك بعدم احتفاظ أو عدم تدريب**؛ راجع شروط المزوّد وإعدادات حسابك بنفسك. وخادمك الوسيط على Cloudflare تتحكم أنت في إعداداته وسجلاته.',
    p5b: 'التطبيق لا يحتفظ بنسخة من النص المرسل خارج متصفحك، ولا يرسل أي بيانات استخدام أو تتبّع إلى أي جهة.',
    s6: '٦. ماذا يُحفظ خارج قاعدة البيانات',
    p6: 'في تخزين المتصفح المحلي: لغة الواجهة، وعنوان خادمك الوسيط ورمز الدخول إليه، وما إذا كنت رأيت شاشة الإرشاد، وإيميل حسابك إن دخلت. وتحفظ Firebase جلسة الدخول في تخزين المتصفح أيضًا حتى تخرج. لا مخطوطات ولا نتائج.',
    s7: '٧. الحذف والنسخ الاحتياطي',
    p7: 'حذف المشروع من صفحته يحذف ملفاته وتقاريره من هذا المتصفح. النسخة الاحتياطية التي تصدّرها بنفسك ملف عندك أنت، ولا يصلها الحذف. ومسح بيانات الموقع من إعدادات المتصفح يمحو كل شيء.',
    s8: '٨. نصيحة عملية',
    p8: 'لا ترفع مخطوطة تحمل بيانات مرضى أو معلومات تعريفية. قبل أي مشاركة، نظّف خصائص المستند في Word (ملف ← معلومات ← فحص المستند)، فهي تحمل اسم المنشئ وآخر معدّل حتى بعد حذف الأسماء من النص.',
    note: 'هذه الصفحة وصف تقني لما يفعله التطبيق، وليست إشعار خصوصية قانونيًا. الحسابات للهوية فقط، ولا يوجد خادم يحفظ مخطوطاتك أو تقاريرك.',
  },
  en: {
    title: 'Privacy: where your data goes',
    lead: 'A manuscript belongs to its author and may be unpublished. This page states exactly where everything is stored and when it leaves your device. Anything not stated here does not happen.',
    s1: '1. Files stay in your browser',
    p1: 'When you upload a manuscript, journal guidelines or any other file, it is stored in this device’s browser database (IndexedDB). It is not uploaded to any server automatically, including this site’s. Anyone opening the app on another device or browser will not see your projects. Anyone with access to this device and browser will.',
    p1b: 'Reports, findings, your approval decisions and your conversation with the assistant are stored in the same place.',
    s2: '2. Programmatic checks never leave the device',
    p2: 'Word counts, figure and table citations, reference numbering, the required-files list, title and author consistency, the blinding check, reading Word and PDF files, and producing reports and edited files — all run inside the browser and send nothing out.',
    s3: '3. AI checks: the only place text leaves',
    p3: 'AI checks run only when you click, and before every send a screen states the file, the number of locations and the size of the text. The path: your browser → your Cloudflare proxy → the Claude API from Anthropic. The service key sits on your proxy and never passes through the browser.',
    tHead: ['Check', 'What is sent'],
    rows: [
      ['Contextual analysis', 'Paragraph text and table cells, in batches covering the manuscript'],
      ['Numeric consistency', 'Only the sentences and cells that carry numbers'],
      ['Citation–reference match', 'Only the citing sentence and the reference title'],
      ['Academic wording', 'The paragraph you select'],
      ['Reply drafts', 'The comment text and the passages linked to it'],
      ['Findings translation', 'The findings text, not the manuscript'],
      ['Assistant (questions about results)', 'Your question and the latest messages, the verified findings with their short excerpts, and the checks table — not the whole manuscript and not your personal notes'],
    ],
    s4: '4. Reference checking via Crossref',
    p4: 'Only the DOI is sent to {src}. No manuscript text is sent. It runs only when you click it.',
    sAcc: '4b. Account and sign-in',
    pAcc: 'The account is for identity only and has nothing to do with your files: your manuscripts and reports stay in your browser as in section 1. When you sign in, Google’s Firebase Authentication verifies who you are, so it receives your email (and, with a Google account, your name and photo as they appear there). With every AI request, a short-lived sign-in token carrying your email and account ID is sent to the proxy so it can check that the account is allowed. “Test account” sends that token alone, with no text.',
    sBill: '4c. Credits',
    pBill: 'When credits are enabled, the proxy keeps in a Cloudflare database (D1): your email and account ID, your balance, a log of every grant and deduction, and for each project you opened a credit slot for: the random ID the app creates (not the project or file name), the open and expiry dates, and counts of runs, requests and assistant messages. No manuscript or finding text is stored there. Each AI request carries only the project and run IDs. The Admin page is visible only to the site owner with the admin code.',
    s5: '5. Retention: what we know and what we do not',
    p5: 'What reaches the Claude API is governed by Anthropic’s terms and your account settings, not by this app. **We make no promise of no-retention or no-training**; check the provider’s terms and your own account settings. Your Cloudflare proxy, its settings and its logs are under your control.',
    p5b: 'The app keeps no copy of the sent text outside your browser, and sends no usage or tracking data to anyone.',
    s6: '6. What is stored outside the database',
    p6: 'In local browser storage: the interface language, your proxy address and its access code, whether you have seen the guide, and your account email if you signed in. Firebase also keeps the sign-in session in browser storage until you sign out. No manuscripts and no results.',
    s7: '7. Deletion and backups',
    p7: 'Deleting a project from its page removes its files and reports from this browser. A backup you export yourself is your own file and is not affected. Clearing site data in your browser settings erases everything.',
    s8: '8. Practical advice',
    p8: 'Do not upload a manuscript carrying patient data or identifying information. Before sharing anything, clear the document properties in Word (File → Info → Inspect Document): they carry the creator and last-modified-by names even after names are removed from the text.',
    note: 'This page is a technical description of what the app does, not a legal privacy notice. Accounts are for identity only; no server stores your manuscripts or reports.',
  },
};
const C = (k) => T[getLang()]?.[k] ?? T.ar[k];

export function privacyView() {
  const L = T[getLang()] || T.ar;
  const para = (txt) => h('p', { dir: 'auto' }, ...String(txt).split('**').map((part, i) => (i % 2 ? h('strong', {}, part) : part)));
  return h('div', { class: 'card' },
    h('h2', {}, icon('shield', 22), ' ', C('title')),
    h('p', { class: 'lead', dir: 'auto' }, C('lead')),
    h('h3', {}, C('s1')), para(C('p1')), para(C('p1b')),
    h('h3', {}, C('s2')), para(C('p2')),
    h('h3', {}, C('s3')), para(C('p3')),
    h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ...L.tHead.map((x) => h('th', {}, x)))),
      h('tbody', {}, ...L.rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', { dir: 'auto' }, b)))),
    ),
    h('h3', {}, C('s4')), para(String(C('p4')).replace('{src}', CROSSREF_SOURCE)),
    h('h3', {}, C('sAcc')), para(C('pAcc')),
    h('h3', {}, C('sBill')), para(C('pBill')),
    h('h3', {}, C('s5')), para(C('p5')), para(C('p5b')),
    h('h3', {}, C('s6')), para(C('p6')),
    h('h3', {}, C('s7')), para(C('p7')),
    h('h3', {}, C('s8')), para(C('p8')),
    h('p', { class: 'muted small', dir: 'auto' }, C('note')),
  );
}
