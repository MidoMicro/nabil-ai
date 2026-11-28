// واجهة «الصياغة الأكاديمية» والإعدادات وشاشة الموافقة (المرحلة 3ب).
import { h, clear, toast } from './dom.js';
import { getLang } from './i18n.js';
import { icon } from './icons.js';
import { runAcademic, demoProvider, proxyProvider, assemble, countWords, disclosureDraft } from '../ai/academic.js';

const SKEY = 'nabil-ai-settings';
const UKEY = 'nabil-ai-uses';
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } } };

export const getSettings = () => ls.get(SKEY, { proxyUrl: '', accessCode: '', consent: false });
export const saveSettings = (s) => ls.set(SKEY, s);
export const isConnected = () => { const s = getSettings(); return !!(s.proxyUrl && s.accessCode); };
export function currentProvider() {
  const s = getSettings();
  return isConnected() ? proxyProvider({ url: s.proxyUrl, accessCode: s.accessCode }) : demoProvider;
}

const S = {
  ar: {
    title: 'الصياغة الأكاديمية', sub: 'صياغة أوضح وأسلس بأسلوب أكاديمي طبيعي، مع قفل الأرقام والمراجع والمصطلحات. أنت تقبل أو ترفض كل جملة.',
    demo: 'وضع تجريبي — بدون ذكاء اصطناعي (قواعد محلية لعرض الطريقة فقط)', live: 'متصل بـ Claude عبر خادمك الوسيط',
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
    consentTitle: 'قبل إرسال النص', consentBody: 'سيُرسل النص الذي اخترته فقط إلى خدمة Claude API من Anthropic عبر خادمك الوسيط، لاقتراح صياغة. تنطبق سياسة المزود في الاحتفاظ بالبيانات واستخدامها. لا ترسل بيانات مرضى أو معلومات تعريفية.',
    consentOk: 'موافق، أرسل', consentCancel: 'إلغاء',
    errors: { bad_access_code: 'رمز الدخول غير صحيح.', origin_not_allowed: 'هذا الموقع غير مسموح في إعدادات الخادم الوسيط.', not_configured: 'الخادم الوسيط لم يُضبط بعد (المفتاح أو الرمز).', too_long: 'النص أطول من المسموح.', rate_limited: 'ضغط مؤقت على الخدمة؛ حاول بعد قليل.', upstream_auth: 'مفتاح Claude API غير صالح في الخادم الوسيط.', upstream_bad_request: 'رفض Claude API الطلب.', model_output_invalid: 'رد النموذج غير صالح؛ أعد المحاولة.', network: 'تعذر الاتصال بالخادم الوسيط.' },
    setTitle: 'الإعدادات — الاتصال بالذكاء الاصطناعي', setIntro: 'المفتاح لا يُكتب هنا أبدًا. المفتاح محفوظ في خادمك الوسيط (Cloudflare). هنا فقط عنوان الخادم ورمز الدخول الخاص بك.',
    proxyUrl: 'عنوان الخادم الوسيط', accessCode: 'رمز الدخول', save: 'حفظ', test: 'اختبار الاتصال', clearConn: 'إلغاء الاتصال',
    saved: 'حُفظت الإعدادات.', testOk: 'الخادم يعمل، وهذا الموقع مسموح له، ورمز الدخول صحيح.', testBad: 'الخادم يعمل لكنه غير مضبوط بالكامل.', testFail: 'تعذر الوصول للخادم.',
    testBadCode: 'الخادم يعمل، لكن رمز الدخول غير صحيح. اكتب الرمز نفسه المحفوظ في ACCESS_CODE على Cloudflare.', testOrigin: 'الخادم يعمل، لكن عنوان هذا الموقع غير موجود في ALLOWED_ORIGINS على Cloudflare.', testHint: 'الاختبار لا يرسل نصًا للذكاء الاصطناعي ولا يكلّف شيئًا.',
    privacy: 'أين تذهب البيانات؟ الفحوص العادية تتم على جهازك. «الصياغة الأكاديمية» فقط ترسل النص الذي تختاره، بعد موافقتك، إلى Claude API عبر خادمك.',
    suggest: 'اقترح صياغة أكاديمية', suggestBlocked: 'المقترح غيّر عنصرًا مقفولًا فرُفض. عدّل يدويًا.',
  },
  en: {
    title: 'Academic Style', sub: 'Clearer, smoother, natural scholarly wording — with numbers, citations and terms locked. You accept or reject each sentence.',
    demo: 'Demo mode — no AI (local rules to show the workflow only)', live: 'Connected to Claude via your proxy',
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
    consentTitle: 'Before sending', consentBody: 'Only the text you selected will be sent to Anthropic’s Claude API through your proxy, to suggest wording. The provider’s data retention and use policy applies. Do not send patient data or identifying information.',
    consentOk: 'Agree and send', consentCancel: 'Cancel',
    errors: { bad_access_code: 'Wrong access code.', origin_not_allowed: 'This site is not allowed in the proxy settings.', not_configured: 'The proxy is not configured yet (key or code).', too_long: 'Text is too long.', rate_limited: 'Service busy; try again shortly.', upstream_auth: 'The Claude API key in the proxy is invalid.', upstream_bad_request: 'The Claude API rejected the request.', model_output_invalid: 'Invalid model response; try again.', network: 'Could not reach the proxy.' },
    setTitle: 'Settings — AI connection', setIntro: 'The API key is never entered here. It lives in your proxy (Cloudflare). Here you only set the proxy address and your access code.',
    proxyUrl: 'Proxy URL', accessCode: 'Access code', save: 'Save', test: 'Test connection', clearConn: 'Disconnect',
    saved: 'Settings saved.', testOk: 'The proxy is up, this site is allowed, and the access code is correct.', testBad: 'Proxy is up but not fully configured.', testFail: 'Could not reach the proxy.',
    testBadCode: 'The proxy is up, but the access code is wrong. Enter the same code stored in ACCESS_CODE on Cloudflare.', testOrigin: 'The proxy is up, but this site’s address is not in ALLOWED_ORIGINS on Cloudflare.', testHint: 'The test sends no text to the AI and costs nothing.',
    privacy: 'Where does data go? Regular checks run on your device. Only Academic Style sends the text you choose, after your consent, to the Claude API through your proxy.',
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

export function errorText(e) { const base = A('errors')[e?.code] || e?.message || 'error'; return e?.detail && A('errors')[e?.code] ? `${base} (${e.detail})` : base; }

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

export function settingsView(rerender) {
  const s = getSettings();
  const url = h('input', { dir: 'ltr', value: s.proxyUrl, placeholder: 'https://nabil-proxy.<name>.workers.dev' });
  const code = h('input', { dir: 'ltr', type: 'password', value: s.accessCode, autocomplete: 'off' });
  const status = h('div', {});
  return h('div', { class: 'card form' },
    h('h1', {}, icon('gear', 24), ' ', A('setTitle')),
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
    h('div', { class: 'alert alert-info small' }, A('privacy')),
  );
}
