// واجهة «الصياغة الأكاديمية» والإعدادات وشاشة الموافقة (المرحلة 3ب).
import { h, clear, toast } from './dom.js';
import { getLang } from './i18n.js';
import { icon } from './icons.js';
import { accountsEnabled, DEFAULT_PROXY_URL } from '../net/firebase-config.js';
import { cachedAccount, signInWithGoogle, sendEmailLink, signOutAccount, initAccount } from '../net/account.js';
import { authHeaders } from '../net/auth-headers.js';
import { setSlotConfirm, fetchMe, forgetSlots } from '../net/billing.js';
import { idToken } from '../net/account.js';
import { listProjects } from './service.js';
import { PACKAGES, CHECKOUT_BASE, storeEnabled } from '../net/store-config.js';
import { openBuyModal } from './buy-modal.js';
import { runAcademic, demoProvider, proxyProvider, assemble, countWords, disclosureDraft } from '../ai/academic.js';

const SKEY = 'nabil-ai-settings';
const UKEY = 'nabil-ai-uses';
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } } };

// المستخدم الداخل بحسابه لا يكتب عنوان الخادم: يُستخدم العنوان الافتراضي. رمز المالك (accessCode) يبقى للمدير.
const storedSettings = () => ls.get(SKEY, { proxyUrl: '', accessCode: '', consent: false });
export const getSettings = () => { const s = storedSettings(); return { ...s, proxyUrl: s.proxyUrl || (cachedAccount() ? DEFAULT_PROXY_URL : '') }; };
export const saveSettings = (s) => ls.set(SKEY, s);
export const isConnected = () => { const s = getSettings(); return !!(s.proxyUrl && (s.accessCode || cachedAccount())); };
export function currentProvider() {
  const s = getSettings();
  return isConnected() ? proxyProvider({ url: s.proxyUrl, accessCode: s.accessCode }) : demoProvider;
}

const S = {
  ar: {
    title: 'الصياغة الأكاديمية', sub: 'صياغة أوضح وأسلس بأسلوب أكاديمي طبيعي، مع قفل الأرقام والمراجع والمصطلحات. أنت تقبل أو ترفض كل جملة.',
    demo: 'وضع تجريبي — بدون ذكاء اصطناعي (قواعد محلية لعرض الطريقة فقط)', live: 'يعمل بـ Claude من Anthropic (وChatGPT احتياطيًا)',
    connectHint: 'لتفعيل الذكاء الاصطناعي الحقيقي اضبط الاتصال من «الإعدادات».', openSettings: 'الإعدادات',
    textLabel: 'النص (فقرة أو قسم)', textPh: 'الصق هنا الفقرة التي تريد تحسين صياغتها…', words: '{n} كلمة',
    mode: 'المطلوب', polish: 'تحسين الصياغة', shorten: 'اختصار للحد المطلوب', target: 'الحد المستهدف (كلمات)',
    run: 'اقترح صياغة', running: 'جارٍ إعداد المقترحات…', tooLong: 'النص طويل؛ أرسل فقرة أو قسمًا (حتى نحو 8000 حرف).',
    original: 'الأصل', proposed: 'المقترح', accept: 'قبول', unchanged: 'بدون تغيير', blocked: 'مرفوض تلقائيًا',
    reasons: { numbers: 'غيّر رقمًا', citations: 'غيّر مرجعًا', abbreviations: 'غيّر اختصارًا أو مصطلحًا', pvals: 'غيّر قيمة P', empty: 'جملة فارغة', missing: 'لم يرجع المزود اقتراحًا' },
    warns: { hedge_removed: 'أزال صيغة تحفّظ (قد/ارتبط)', causal_added: 'أضاف صياغة سببية', much_longer: 'أطول كثيرًا من الأصل' },
    acceptSafe: 'قبول كل المقترحات الآمنة', result: 'النص بعد قراراتك', before: 'قبل: {a} كلمة — بعد: {b} كلمة', copy: 'نسخ النص', copied: 'نُسخ النص.',
    model: 'النموذج: {m}', disclosure: 'سجل الإفصاح', usesN: 'استُخدمت الأداة {n} مرة على هذا الجهاز.',
    draft: 'مسودة إقرار استخدام الذكاء الاصطناعي (راجعها وعدّلها قبل استخدامها)', copyDraft: 'نسخ المسودة',
    honest: 'الهدف وضوح ودقة الصياغة، وليس إخفاء استخدام الذكاء الاصطناعي. كثير من المجلات تشترط الإفصاح عنه.',
    consentTitle: 'قبل إرسال النص', consentBody: 'سيُرسل النص الذي اخترته فقط إلى خدمة Claude API من Anthropic عبر خادم Nabil AI، لاقتراح صياغة. تنطبق سياسة المزود في الاحتفاظ بالبيانات واستخدامها. لا ترسل بيانات مرضى أو معلومات تعريفية.',
    consentOk: 'موافق، أرسل', consentCancel: 'إلغاء',
    errors: { bad_access_code: 'رمز الدخول غير صحيح.', origin_not_allowed: 'هذا الموقع غير مسموح في إعدادات الخادم الوسيط.', not_configured: 'الخادم الوسيط لم يُضبط بعد (المفتاح أو الرمز).', too_long: 'النص أطول من المسموح.', rate_limited: 'ضغط مؤقت على الخدمة؛ حاول بعد قليل.', upstream_auth: 'مفتاح Claude API غير صالح في الخادم الوسيط.', upstream_bad_request: 'رفض Claude API الطلب.', model_output_invalid: 'رد النموذج غير صالح؛ أعد المحاولة.', network: 'تعذر الاتصال بالخادم الوسيط.', sign_in_required: 'سجّل الدخول بحسابك من «الإعدادات» أولًا.', not_enabled: 'حسابك مسجَّل، لكن الذكاء الاصطناعي لم يُفعَّل له بعد.', token_expired: 'انتهت جلسة الدخول؛ أعد المحاولة.', bad_token: 'تعذر التحقق من الدخول؛ اخرج وادخل مرة أخرى.', email_not_verified: 'الإيميل غير مؤكَّد في حسابك.', auth_unavailable: 'تعذر التحقق من الدخول الآن؛ حاول بعد قليل.', auth_not_configured: 'الخادم الوسيط لم يُضبط لدخول الحسابات بعد.', slot_declined: 'لم يُخصم شيء: ألغيت قبل فتح رصيد للمشروع.', no_credits: 'رصيدك من المخطوطات صفر. اشترِ رصيدًا من صفحة «الأسعار» في القائمة الجانبية.', slot_required: 'هذا المشروع ليس له رصيد مفتوح؛ أعد المحاولة ليُطلب منك التأكيد.', slot_expired: 'انتهت مدة رصيد هذا المشروع (60 يومًا). فتح رصيد جديد يخصم مخطوطة.', slot_runs_exhausted: 'استُهلكت التشغيلات الأربعة المتاحة لهذا المشروع. أعد استخدام تشغيل سابق أو افتح مشروعًا جديدًا.', slot_calls_exhausted: 'بلغ هذا المشروع الحد الأقصى لطلبات الذكاء.', assistant_cap: 'استُهلكت رسائل المساعد العشرون لهذا المشروع.', daily_cap: 'بلغت حد «الصياغة الأكاديمية» اليومي؛ حاول غدًا.', academic_exhausted: 'استُهلكت طلبات «الصياغة الأكاديمية» المتاحة مع رصيدك (20 لكل مخطوطة، و5 مع العرض الأول). شراء رصيد جديد يضيف طلبات أخرى.', billing_unavailable: 'تعذر الوصول إلى سجل الرصيد الآن؛ لم يُخصم شيء.', busy: 'طلبات متزامنة كثيرة؛ أعد المحاولة.' },
    setTitle: 'الإعدادات — الاتصال بالذكاء الاصطناعي', setIntro: 'المفتاح لا يُكتب هنا أبدًا. المفتاح محفوظ في خادم Nabil AI الوسيط (Cloudflare). هنا فقط عنوان الخادم ورمز الدخول الخاص بك.',
    proxyUrl: 'عنوان الخادم الوسيط', accessCode: 'رمز الدخول', save: 'حفظ', test: 'اختبار الاتصال', clearConn: 'إلغاء الاتصال',
    saved: 'حُفظت الإعدادات.', testOk: 'الخادم يعمل، وهذا الموقع مسموح له، ورمز الدخول صحيح.', testBad: 'الخادم يعمل لكنه غير مضبوط بالكامل.', testFail: 'تعذر الوصول للخادم.',
    testBadCode: 'الخادم يعمل، لكن رمز الدخول غير صحيح. اكتب الرمز نفسه المحفوظ في ACCESS_CODE على Cloudflare.', testOrigin: 'الخادم يعمل، لكن عنوان هذا الموقع غير موجود في ALLOWED_ORIGINS على Cloudflare.', testHint: 'الاختبار لا يرسل نصًا للذكاء الاصطناعي ولا يكلّف شيئًا.',
    slotTitle: 'خصم رصيد مخطوطة لهذا المشروع', slotBody: 'أول فحص بالذكاء الاصطناعي في هذا المشروع يخصم رصيد مخطوطة واحدة. رصيدك الآن {n}، وبعد الخصم {m}.',
    slotIncl: ['كل فحوص الذكاء الاصطناعي لهذا المشروع', '20 رسالة للمساعد', 'حتى 4 تشغيلات: الأول، و3 إعادات بعد تعديل المخطوطة', 'صالح 60 يومًا من الآن'],
    slotTrial: 'هذه مخطوطة «العرض الأول»، وتشمل:', slotInclTrial: ['كل فحوص الذكاء الاصطناعي لهذا المشروع', '10 رسائل للمساعد', 'تشغيلان: الأول، وإعادة واحدة بعد تعديل المخطوطة', 'صالح 60 يومًا من الآن'],
    slotFree: 'الفحوص البرمجية (من غير ذكاء اصطناعي) مجانية دائمًا ولا تخصم شيئًا.', slotOk: 'موافق، اخصم مخطوطة', slotCancel: 'إلغاء',
    acCredits: 'رصيدك: {n} مخطوطة', acAcademic: 'طلبات «الصياغة الأكاديمية» المتبقية: {n}', acSlots: 'مشاريع لها رصيد مفتوح', acSlotLine: '{name} — التشغيلات {r} من {rm} · المساعد {a} من {am} · ينتهي {d}', acUnknownProject: 'مشروع على جهاز آخر', acNoSlots: 'لا يوجد مشروع برصيد مفتوح.', acLoading: 'جارٍ تحميل الرصيد…',
    acCreditsHint: 'رصيد المخطوطة يُخصم عند أول فحص بالذكاء الاصطناعي في المشروع، بعد تأكيدك.', adminOpen: 'إدارة الرصيد',
    buyTitle: 'اشترِ رصيد', buySameEmail: 'مهم: ادفع في Payhip بنفس الإيميل ({e}). الرصيد يُضاف للإيميل الذي تدفع به.', buyAfter: 'بعد الدفع اضغط «تحديث الرصيد»؛ الإضافة تلقائية وتأخذ عادة أقل من دقيقة.',
    buyPkg: '{n} مخطوطة — {p}', buyOffer: 'أول مخطوطة — {p} (مرة واحدة لكل حساب)', buyRefresh: 'تحديث الرصيد', buyTerms: 'الشروط وسياسة الاسترداد', buyOpens: 'تفتح صفحة الدفع في Payhip في نافذة جديدة؛ لا يرى Nabil AI بيانات بطاقتك.',
    acTitle: 'حسابك', acIntro: 'ادخل بحساب Google أو برابط يصلك على الإيميل. الحساب للهوية فقط: مخطوطاتك وتقاريرك تبقى محفوظة على هذا المتصفح ولا تُرفع إلى أي خادم.',
    acGoogle: 'الدخول بحساب Google', acEmail: 'أو اكتب إيميلك', acEmailPh: 'name@university.edu', acSend: 'أرسل رابط الدخول',
    acSent: 'أرسلنا رابط الدخول إلى {e}. افتحه من هذا المتصفح نفسه. لو لم تجده، انظر في الرسائل غير المرغوب فيها (Spam).',
    acIn: 'داخل باسم:', acOut: 'تسجيل الخروج', acCheck: 'اختبار الحساب', acBadEmail: 'اكتب إيميلًا صحيحًا.',
    acFail: 'تعذر الدخول ({c}).', acPopup: 'أُغلقت نافذة Google قبل إكمال الدخول.',
    acOk: 'الدخول سليم، والذكاء الاصطناعي مفعَّل لحسابك.', acOkBilling: 'الدخول سليم. رصيدك {n} مخطوطة.', acNotEnabled: 'الدخول سليم، لكن الذكاء الاصطناعي لم يُفعَّل لحسابك بعد. هذه مرحلة تجربة مغلقة: يُفعَّل الحساب بإذن من صاحب الموقع.',
    acOldProxy: 'الخادم الوسيط يحتاج تحديثًا ليتعرّف على الحسابات.', acCheckHint: 'الاختبار لا يرسل نصًا للذكاء الاصطناعي ولا يكلّف شيئًا.',
    adminTitle: 'إعدادات المدير (رمز الدخول)', adminHint: 'لصاحب الموقع فقط. إذا كتبت رمز الدخول هنا يُستخدم بدل الحساب.',
    privacy: 'أين تذهب البيانات؟ الفحوص البرمجية تتم على جهازك. فحوص الذكاء الاصطناعي ترسل النص اللازم لها فقط، بعد ضغطك وموافقتك، إلى Claude API عبر الخادم الوسيط. التفاصيل في صفحة «الخصوصية».',
    suggest: 'اقترح صياغة أكاديمية', suggestBlocked: 'المقترح غيّر عنصرًا مقفولًا فرُفض. عدّل يدويًا.',
  },
  en: {
    title: 'Academic Style', sub: 'Clearer, smoother, natural scholarly wording — with numbers, citations and terms locked. You accept or reject each sentence.',
    demo: 'Demo mode — no AI (local rules to show the workflow only)', live: 'Connected to Claude via the Nabil AI server (ChatGPT as backup)',
    connectHint: 'To enable real AI, set up the connection in Settings.', openSettings: 'Settings',
    textLabel: 'Text (a paragraph or section)', textPh: 'Paste the paragraph you want to polish…', words: '{n} words',
    mode: 'Goal', polish: 'Polish wording', shorten: 'Shorten to a limit', target: 'Target (words)',
    run: 'Suggest wording', running: 'Preparing suggestions…', tooLong: 'Text too long; send a paragraph or section (~8000 characters).',
    original: 'Original', proposed: 'Suggestion', accept: 'Accept', unchanged: 'Unchanged', blocked: 'Auto-rejected',
    reasons: { numbers: 'changed a number', citations: 'changed a citation', abbreviations: 'changed an abbreviation/term', pvals: 'changed a p-value', empty: 'empty sentence', missing: 'no suggestion returned' },
    warns: { hedge_removed: 'removed hedging (may/associated)', causal_added: 'added causal wording', much_longer: 'much longer than original' },
    acceptSafe: 'Accept all safe suggestions', result: 'Text after your decisions', before: 'Before: {a} words — after: {b} words', copy: 'Copy text', copied: 'Text copied.',
    model: 'Model: {m}', disclosure: 'Disclosure log', usesN: 'The tool was used {n} time(s) on this device.',
    draft: 'Draft AI-use statement (review and edit before using)', copyDraft: 'Copy draft',
    honest: 'The goal is clear, accurate wording — not hiding AI use. Many journals require disclosing it.',
    consentTitle: 'Before sending', consentBody: 'Only the text you selected will be sent to Anthropic’s Claude API through the Nabil AI proxy, to suggest wording. The provider’s data retention and use policy applies. Do not send patient data or identifying information.',
    consentOk: 'Agree and send', consentCancel: 'Cancel',
    errors: { bad_access_code: 'Wrong access code.', origin_not_allowed: 'This site is not allowed in the proxy settings.', not_configured: 'The proxy is not configured yet (key or code).', too_long: 'Text is too long.', rate_limited: 'Service busy; try again shortly.', upstream_auth: 'The Claude API key in the proxy is invalid.', upstream_bad_request: 'The Claude API rejected the request.', model_output_invalid: 'Invalid model response; try again.', network: 'Could not reach the proxy.', sign_in_required: 'Sign in from Settings first.', not_enabled: 'Your account is registered, but AI is not enabled for it yet.', token_expired: 'Your session expired; try again.', bad_token: 'Sign-in could not be verified; sign out and in again.', email_not_verified: 'The email on your account is not verified.', auth_unavailable: 'Sign-in cannot be verified right now; try again shortly.', auth_not_configured: 'The proxy is not set up for account sign-in yet.', slot_declined: 'Nothing was deducted: you cancelled before a credit was opened for this project.', no_credits: 'You have no manuscript credits. Buy credits from the Pricing page in the side bar.', slot_required: 'This project has no open credit; try again to be asked for confirmation.', slot_expired: 'This project’s credit has expired (60 days). Opening a new one uses a manuscript credit.', slot_runs_exhausted: 'All four runs for this project are used. Re-use an earlier run or start a new project.', slot_calls_exhausted: 'This project has reached the maximum number of AI requests.', assistant_cap: 'The 20 assistant messages for this project are used.', daily_cap: 'Daily Academic Style limit reached; try again tomorrow.', academic_exhausted: 'The Academic Style requests included with your credits are used up (20 per manuscript, 5 with the first-manuscript offer). Buying credits adds more.', billing_unavailable: 'Credits cannot be checked right now; nothing was deducted.', busy: 'Too many simultaneous requests; try again.' },
    setTitle: 'Settings — AI connection', setIntro: 'The API key is never entered here. It lives in the Nabil AI proxy (Cloudflare). Here you only set the proxy address and your access code.',
    proxyUrl: 'Proxy URL', accessCode: 'Access code', save: 'Save', test: 'Test connection', clearConn: 'Disconnect',
    saved: 'Settings saved.', testOk: 'The proxy is up, this site is allowed, and the access code is correct.', testBad: 'Proxy is up but not fully configured.', testFail: 'Could not reach the proxy.',
    testBadCode: 'The proxy is up, but the access code is wrong. Enter the same code stored in ACCESS_CODE on Cloudflare.', testOrigin: 'The proxy is up, but this site’s address is not in ALLOWED_ORIGINS on Cloudflare.', testHint: 'The test sends no text to the AI and costs nothing.',
    slotTitle: 'Use one manuscript credit for this project', slotBody: 'The first AI check in this project uses one manuscript credit. Your balance is {n} now, and {m} after.',
    slotIncl: ['All AI checks for this project', '20 assistant messages', 'Up to 4 runs: the first plus 3 re-runs after revising the manuscript', 'Valid for 60 days from now'],
    slotTrial: 'This is your “first manuscript” offer credit. It includes:', slotInclTrial: ['All AI checks for this project', '10 assistant messages', 'Two runs: the first plus one re-run after revising the manuscript', 'Valid for 60 days from now'],
    slotFree: 'Programmatic checks (without AI) are always free and use no credit.', slotOk: 'OK, use one credit', slotCancel: 'Cancel',
    acCredits: 'Your balance: {n} manuscript(s)', acAcademic: 'Academic Style requests left: {n}', acSlots: 'Projects with an open credit', acSlotLine: '{name} — runs {r} of {rm} · assistant {a} of {am} · expires {d}', acUnknownProject: 'Project on another device', acNoSlots: 'No project has an open credit.', acLoading: 'Loading balance…',
    acCreditsHint: 'A manuscript credit is used at the first AI check in a project, after you confirm.', adminOpen: 'Manage credits',
    buyTitle: 'Buy credits', buySameEmail: 'Important: pay on Payhip with the same email ({e}). Credits go to the email you pay with.', buyAfter: 'After paying, press “Refresh balance”; credits are added automatically, usually within a minute.',
    buyPkg: '{n} manuscript(s) — {p}', buyOffer: 'First manuscript — {p} (once per account)', buyRefresh: 'Refresh balance', buyTerms: 'Terms and refund policy', buyOpens: 'Payhip’s checkout opens in a new tab; Nabil AI never sees your card details.',
    acTitle: 'Your account', acIntro: 'Sign in with Google or with a link sent to your email. The account is for identity only: your manuscripts and reports stay in this browser and are never uploaded to any server.',
    acGoogle: 'Sign in with Google', acEmail: 'Or enter your email', acEmailPh: 'name@university.edu', acSend: 'Send sign-in link',
    acSent: 'We sent a sign-in link to {e}. Open it in this same browser. If you cannot find it, check your spam folder.',
    acIn: 'Signed in as:', acOut: 'Sign out', acCheck: 'Test account', acBadEmail: 'Enter a valid email.',
    acFail: 'Sign-in failed ({c}).', acPopup: 'The Google window was closed before sign-in finished.',
    acOk: 'Sign-in works, and AI is enabled for your account.', acOkBilling: 'Sign-in works. Your balance: {n} manuscript(s).', acNotEnabled: 'Sign-in works, but AI is not enabled for your account yet. This is a closed trial: accounts are enabled by the site owner.',
    acOldProxy: 'The proxy needs an update to recognise accounts.', acCheckHint: 'The test sends no text to the AI and costs nothing.',
    adminTitle: 'Admin settings (access code)', adminHint: 'For the site owner only. If an access code is entered here, it is used instead of the account.',
    privacy: 'Where does data go? Programmatic checks run on your device. AI checks send only the text they need, after your click and consent, to the Claude API through the proxy. Details on the Privacy page.',
    suggest: 'Suggest academic wording', suggestBlocked: 'The suggestion changed a locked element and was rejected. Edit manually.',
  },
};
const A = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, b); return s; };
export { A as academicText };

function logUse(entry) { const u = ls.get(UKEY, []); u.push({ ...entry, at: new Date().toISOString() }); ls.set(UKEY, u.slice(-500)); }

/** موافقة قبل أول إرسال حقيقي. */
export function ensureConsent() {
  if (!isConnected()) return Promise.resolve(true); // الوضع التجريبي لا يرسل شيئًا
  const s = getSettings();
  if (s.consent) return Promise.resolve(true);
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); if (v) saveSettings({ ...getSettings(), consent: true }); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', A('consentTitle')),
        h('p', {}, A('consentBody')),
        h('p', { class: 'muted small' }, A('honest')),
        h('div', { class: 'guide-actions' }, h('button', { class: 'btn btn-primary', onclick: () => close(true) }, A('consentOk')), h('button', { class: 'btn', onclick: () => close(false) }, A('consentCancel'))),
      ));
    document.body.appendChild(ov);
  });
}

/** نافذة تأكيد خصم رصيد مخطوطة؛ تُسجَّل مرة واحدة عند فتح التطبيق. */
export function installSlotConfirm() {
  setSlotConfirm(({ credits, trial }) => new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', A('slotTitle')),
        h('p', {}, A('slotBody', { n: credits, m: credits - 1 })),
        trial && h('p', {}, h('strong', {}, A('slotTrial'))),
        h('ul', {}, ...A(trial ? 'slotInclTrial' : 'slotIncl').map((x) => h('li', {}, x))),
        h('p', { class: 'muted small' }, A('slotFree')),
        h('div', { class: 'guide-actions' }, h('button', { class: 'btn btn-primary', onclick: () => close(true) }, A('slotOk')), h('button', { class: 'btn', onclick: () => close(false) }, A('slotCancel'))),
      ));
    document.body.appendChild(ov);
  }));
}

// رصيد صفر: نافذة الشراء بدل الخطأ الجاف (0.29.0)؛ النص يبقى للرسالة الصغيرة
export function errorText(e) { if (e?.code === 'no_credits' || e?.code === 'academic_exhausted') openBuyModal(); const base = A('errors')[e?.code] || e?.message || 'error'; return e?.detail && A('errors')[e?.code] ? `${base} (${e.detail})` : base; }

/** اقتراح لجملة واحدة (يُستخدم في خطة التعديل). */
export async function suggestForSentence(text) {
  if (!(await ensureConsent())) return null;
  const r = await runAcademic({ text, mode: 'polish', provider: currentProvider() });
  logUse({ mode: 'polish', words: countWords(text), source: 'plan', model: r.model });
  const merged = r.items.map((it) => (it.changed && it.check.ok ? it.revised : it.text)).join(' ');
  const blocked = r.items.some((it) => it.changed && !it.check.ok);
  return { text: merged, blocked, warnings: [...new Set(r.items.flatMap((it) => it.check.warnings || []))], model: r.model };
}

// ===================== الشاشة =====================
const state = { text: '', mode: 'polish', target: '', result: null, accepted: {}, busy: false };

export function academicView(rerender, goSettings) {
  const live = isConnected();
  const root = h('div', {});
  const words = h('span', { class: 'muted small' }, A('words', { n: countWords(state.text) }));
  const ta = h('textarea', { class: 'ac-text', dir: 'auto', placeholder: A('textPh'), value: state.text, oninput: (e) => { state.text = e.target.value; words.textContent = A('words', { n: countWords(state.text) }); } });
  const runBtn = h('button', { class: 'btn btn-primary', onclick: async () => {
    if (!state.text.trim()) return;
    if (state.text.length > 8000) { toast(A('tooLong'), 'err'); return; }
    if (!(await ensureConsent())) return;
    state.busy = true; state.result = null; state.accepted = {}; rerender();
    try {
      state.result = await runAcademic({ text: state.text, mode: state.mode, targetWords: Number(state.target) || null, provider: currentProvider() });
      logUse({ mode: state.mode, words: countWords(state.text), source: 'tool', model: state.result.model, changed: state.result.items.filter((i) => i.changed).length });
    } catch (e) { toast(errorText(e), 'err'); }
    state.busy = false; rerender();
  } }, icon('play', 16), A('run'));

  root.append(
    h('div', { class: 'card ac-head' },
      h('h1', {}, icon('sparkle', 26), ' ', A('title')),
      h('p', { class: 'muted' }, A('sub')),
      h('div', { class: `alert ${live ? 'alert-ok' : 'alert-dev'} small` }, live ? A('live') : [A('demo'), ' — ', A('connectHint'), ' ', h('button', { class: 'linkbtn', onclick: goSettings }, A('openSettings'))]),
      h('div', { class: 'muted small' }, A('honest')),
    ),
    h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('label', { class: 'label' }, A('textLabel')), words),
      ta,
      h('div', { class: 'row gap wrap ac-controls' },
        h('label', { class: 'label' }, A('mode')),
        h('select', { onchange: (e) => { state.mode = e.target.value; rerender(); } }, h('option', { value: 'polish', selected: state.mode === 'polish' }, A('polish')), h('option', { value: 'shorten', selected: state.mode === 'shorten' }, A('shorten'))),
        state.mode === 'shorten' && h('input', { type: 'number', min: '20', class: 'ac-target', placeholder: A('target'), value: state.target, oninput: (e) => { state.target = e.target.value; } }),
        runBtn,
      ),
    ),
  );
  if (state.busy) root.append(h('div', { class: 'busy' }, h('div', { class: 'spinner' }), h('div', {}, A('running'))));
  if (state.result) root.append(resultBlock(rerender));
  root.append(disclosureBlock());
  return root;
}

function resultBlock(rerender) {
  const r = state.result;
  const safe = r.items.filter((it) => it.changed && it.check.ok);
  const out = assemble(r.items, state.accepted);
  return h('div', { class: 'card' },
    h('div', { class: 'row between wrap' },
      h('span', { class: 'muted small' }, A('model', { m: r.model })),
      safe.length > 0 && h('button', { class: 'btn btn-sm', onclick: () => { for (const it of safe) state.accepted[it.id] = true; rerender(); } }, A('acceptSafe')),
    ),
    h('div', { class: 'ac-rows' }, r.items.map((it) => h('div', { class: `ac-row ${!it.changed ? 'same' : it.check.ok ? (state.accepted[it.id] ? 'on' : '') : 'blocked'}` },
      h('div', { class: 'ac-col' }, h('div', { class: 'label' }, A('original')), h('div', { dir: 'auto' }, it.text)),
      h('div', { class: 'ac-col' }, h('div', { class: 'label' }, A('proposed')),
        it.changed ? h('div', { dir: 'auto', class: 'ac-new' }, it.revised || '—') : h('div', { class: 'muted small' }, A('unchanged')),
        !it.check.ok && h('div', { class: 'chip st-needs_edit' }, `${A('blocked')}: ${it.check.blocked.map((b) => A('reasons')[b] || b).join('، ')}`),
        (it.check.warnings || []).map((w) => h('div', { class: 'chip st-needs_verification' }, A('warns')[w] || w)),
      ),
      h('label', { class: 'ac-accept' }, h('input', { type: 'checkbox', disabled: !it.changed || !it.check.ok, checked: !!state.accepted[it.id], onchange: (e) => { state.accepted[it.id] = e.target.checked; rerender(); } }), A('accept')),
    ))),
    h('div', { class: 'kv' },
      h('div', { class: 'row between wrap' }, h('div', { class: 'label' }, A('result')), h('span', { class: 'muted small' }, A('before', { a: r.wordsBefore, b: countWords(out) }))),
      h('blockquote', { dir: 'auto' }, out),
      h('button', { class: 'btn btn-sm', onclick: async () => { try { await navigator.clipboard.writeText(out); toast(A('copied'), 'ok'); } catch { /* */ } } }, A('copy')),
    ),
  );
}

function disclosureBlock() {
  const uses = ls.get(UKEY, []);
  const lastModel = uses.at(-1)?.model;
  const draft = disclosureDraft(getLang(), lastModel);
  return h('details', { class: 'card' },
    h('summary', {}, h('strong', {}, A('disclosure'))),
    h('p', { class: 'muted small' }, A('usesN', { n: uses.length })),
    h('div', { class: 'label' }, A('draft')),
    h('blockquote', { dir: 'auto' }, draft),
    h('button', { class: 'btn btn-sm', onclick: async () => { try { await navigator.clipboard.writeText(draft); toast(A('copied'), 'ok'); } catch { /* */ } } }, A('copyDraft')),
  );
}

export function buyBox(me, box) {
  const pk = PACKAGES.filter((x) => !(x.offer && me.offerUsed));
  return h('div', { class: 'buy' },
    h('p', { class: 'small' }, h('strong', {}, A('buyTitle'))),
    h('div', { class: 'alert alert-warn small' }, A('buySameEmail', { e: `\u2066${me.email}\u2069` })),
    h('div', { class: 'row gap wrap' }, ...pk.map((x) => h('a', { class: x.offer ? 'btn btn-primary btn-sm' : 'btn btn-sm', href: CHECKOUT_BASE + encodeURIComponent(x.key), target: '_blank', rel: 'noopener noreferrer' },
      x.offer ? A('buyOffer', { p: x.price }) : A('buyPkg', { n: x.credits, p: x.price })))),
    h('p', { class: 'muted small' }, A('buyOpens'), ' ', A('buyAfter'), ' ', h('a', { href: '#terms' }, A('buyTerms'))),
    h('button', { class: 'btn btn-sm', onclick: () => box.replaceWith(creditsBox()) }, A('buyRefresh')),
  );
}

function creditsBox() {
  const box = h('div', { class: 'muted small' }, A('acLoading'));
  (async () => {
    try {
      const t = await idToken();
      if (!t) { box.remove(); return; }
      const me = await fetchMe(t);
      clear(box);
      if (!me.billing || me.unlimited) { box.remove(); return; }
      const names = new Map((await listProjects()).map((p) => [p.id, p.name]));
      box.className = 'credits';
      box.append(
        h('p', {}, h('strong', {}, A('acCredits', { n: me.credits }))),
        me.academicLeft != null ? h('p', { class: 'small' }, A('acAcademic', { n: me.academicLeft })) : null,
        h('p', { class: 'muted small' }, A('acCreditsHint')),
        h('p', { class: 'small' }, h('strong', {}, A('acSlots'))),
        storeEnabled() && buyBox(me, box),
        me.slots.length ? h('ul', { class: 'small' }, ...me.slots.map((x) => h('li', {}, A('acSlotLine', { name: names.get(x.projectId) || A('acUnknownProject'), r: x.runsUsed, rm: x.runsMax, a: x.assistant, am: x.assistantMax, d: new Date(x.expiresAt).toLocaleDateString(getLang() === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB') })))) : h('p', { class: 'muted small' }, A('acNoSlots')),
      );
    } catch (e) { clear(box); box.append(h('span', { class: 'small' }, A('errors')[e.code] || A('testFail'))); }
  })();
  return box;
}

function accountCard(rerender) {
  const acc = cachedAccount();
  const status = h('div', {});
  const say = (cls, text) => { clear(status); status.append(h('div', { class: `alert ${cls} small` }, text)); };
  const fail = (e) => say('alert-err', e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request' ? A('acPopup') : A('acFail', { c: e?.code || e?.message || 'error' }));
  if (acc) {
    return h('div', { class: 'card' },
      h('h2', {}, A('acTitle')),
      h('p', {}, A('acIn'), ' ', h('bdi', { dir: 'ltr' }, h('strong', {}, acc.email))),
      creditsBox(),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn', onclick: async () => {
          clear(status);
          try {
            const r = await fetch(`${DEFAULT_PROXY_URL}/v1/whoami`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders('')) }, body: '{}' });
            const d = await r.json().catch(() => ({}));
            if (r.ok && d.ok && d.billing && d.role === 'user') say('alert-ok', `${A('acOkBilling', { n: d.credits ?? 0 })} ${A('acCheckHint')}`);
            else if (r.ok && d.ok) say('alert-ok', `${A('acOk')} ${A('acCheckHint')}`);
            else if (d.error === 'not_enabled') say('alert-warn', A('acNotEnabled'));
            else if (d.error === 'not_found') say('alert-warn', A('acOldProxy'));
            else say('alert-err', A('errors')[d.error] || A('testBad'));
          } catch { say('alert-err', A('testFail')); }
        } }, A('acCheck')),
        h('button', { class: 'btn btn-ghost', onclick: async () => { try { await signOutAccount(); forgetSlots(); rerender(); } catch (e) { fail(e); } } }, A('acOut')),
      ),
      status,
    );
  }
  const email = h('input', { dir: 'ltr', type: 'email', placeholder: A('acEmailPh'), autocomplete: 'email' });
  return h('div', { class: 'card' },
    h('h2', {}, A('acTitle')),
    h('p', { class: 'muted' }, A('acIntro')),
    h('button', { class: 'btn btn-primary', onclick: async () => { clear(status); try { await signInWithGoogle(); rerender(); } catch (e) { fail(e); } } }, A('acGoogle')),
    h('div', { class: 'field', style: 'margin-top:1rem' }, h('label', { class: 'label' }, A('acEmail')), email),
    h('button', { class: 'btn', onclick: async () => {
      const v = email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { say('alert-warn', A('acBadEmail')); return; }
      try { await sendEmailLink(v); say('alert-ok', A('acSent', { e: v })); } catch (e) { fail(e); }
    } }, A('acSend')),
    status,
  );
}

export function settingsView(rerender) {
  if (accountsEnabled()) initAccount().catch(() => { /* يظهر الخطأ عند الضغط على زر */ });
  const s = storedSettings();
  const url = h('input', { dir: 'ltr', value: s.proxyUrl, placeholder: 'https://nabil-proxy.<name>.workers.dev' });
  const code = h('input', { dir: 'ltr', type: 'password', value: s.accessCode, autocomplete: 'off' });
  const status = h('div', {});
  const admin = h('div', { class: 'form' },
    h('p', { class: 'muted' }, A('setIntro')),
    h('div', { class: 'field' }, h('label', { class: 'label' }, A('proxyUrl')), url),
    h('div', { class: 'field' }, h('label', { class: 'label' }, A('accessCode')), code),
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn btn-primary', onclick: () => { saveSettings({ ...getSettings(), proxyUrl: url.value.trim(), accessCode: code.value.trim() }); toast(A('saved'), 'ok'); rerender(); } }, A('save')),
      h('button', { class: 'btn', onclick: async () => {
        clear(status);
        try {
          const base = url.value.trim().replace(/\/+$/, '');
          const d = await (await fetch(`${base}/health`)).json();
          if (!d.configured) { status.append(h('div', { class: 'alert alert-warn small' }, A('testBad'))); return; }
          // /health لا يفحص الرمز ولا الموقع؛ طلب فارغ إلى المساعد يُفحص فيه الموقع ثم الرمز، ويُرفض قبل أي نموذج (bad_size) إن كانا صحيحين
          const r = await fetch(`${base}/v1/assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nabil-Access': code.value.trim() }, body: '{}' });
          const e = (await r.json().catch(() => ({}))).error;
          const [cls, key] = e === 'bad_access_code' ? ['alert-err', 'testBadCode'] : e === 'origin_not_allowed' ? ['alert-err', 'testOrigin'] : e === 'bad_size' ? ['alert-ok', 'testOk'] : ['alert-warn', 'testBad'];
          status.append(h('div', { class: `alert ${cls} small` }, A(key), ' ', h('span', { class: 'muted' }, A('testHint'))));
        } catch { status.append(h('div', { class: 'alert alert-err small' }, A('testFail'))); }
      } }, A('test')),
      h('button', { class: 'btn btn-ghost', onclick: () => { saveSettings({ proxyUrl: '', accessCode: '', consent: false }); rerender(); } }, A('clearConn')),
    ),
    status,
  );
  if (!accountsEnabled()) {
    return h('div', { class: 'card form' }, h('h1', {}, icon('gear', 24), ' ', A('setTitle')), admin, h('div', { class: 'card row between wrap' }, h('div', {}, h('strong', {}, getLang() === 'ar' ? 'نسخ احتياطي' : 'Backup'), h('div', { class: 'muted small' }, getLang() === 'ar' ? 'صدّر مشاريعك وتقاريرك من هذا المتصفح إلى ملف، أو استوردها على جهاز آخر.' : 'Export your projects and reports from this browser to a file, or import them on another device.')), h('a', { class: 'btn btn-sm', href: '#backup' }, icon('archive', 16), ' ', getLang() === 'ar' ? 'افتح النسخ الاحتياطي' : 'Open backup')), h('div', { class: 'alert alert-info small' }, A('privacy')));
  }
  return h('div', { class: 'form' },
    h('h1', {}, icon('gear', 24), ' ', A('setTitle')),
    accountCard(rerender),
    h('details', { class: 'card', open: !!s.accessCode },
      h('summary', {}, h('strong', {}, A('adminTitle'))),
      h('p', { class: 'muted small' }, A('adminHint')),
      admin,
      s.accessCode && h('a', { class: 'btn btn-sm', href: '#admin' }, icon('gear', 16), ' ', A('adminOpen')),
    ),
    // «نسخ احتياطي» خرج من القائمة الجانبية (0.29.1) وصار هنا
    h('div', { class: 'card row between wrap' }, h('div', {}, h('strong', {}, getLang() === 'ar' ? 'نسخ احتياطي' : 'Backup'), h('div', { class: 'muted small' }, getLang() === 'ar' ? 'صدّر مشاريعك وتقاريرك من هذا المتصفح إلى ملف، أو استوردها على جهاز آخر.' : 'Export your projects and reports from this browser to a file, or import them on another device.')), h('a', { class: 'btn btn-sm', href: '#backup' }, icon('archive', 16), ' ', getLang() === 'ar' ? 'افتح النسخ الاحتياطي' : 'Open backup')),
    h('div', { class: 'alert alert-info small' }, A('privacy')),
  );
}
