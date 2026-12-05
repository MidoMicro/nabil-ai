// بطاقة «اتساق الأرقام عبر المخطوطة»: طلب واحد يحمل الجمل الحاملة لأرقام من المخطوطة كلها.
// سببها: التحليل السياقي المقسّم لا ترى دفعته الواحدة رقمين متباعدين، فتفوته التناقضات
// العددية بين الملخص والمتن والجداول (ظهر على مخطوطة حقيقية).
import { h, toast } from './dom.js';
import { icon } from './icons.js';
import { aiGate, aiGateNote, badgeText } from './ai-gate.js';
import { getLang, fmtDate } from './i18n.js';
import * as svc from './service.js';
import { proxyContextProvider } from '../ai/contextual.js';
import { getSettings, isConnected, ensureConsent, errorText } from './academic-view.js';

const T = {
  ar: {
    title: 'اتساق الأرقام عبر المخطوطة',
    sub: 'يرسل من كل موضع جمله الحاملة للأرقام فقط — من المخطوطة كلها في طلب واحد — ليقارن القيم المتباعدة التي لا تجتمع في دفعة واحدة من التحليل السياقي. لا يحكم على نقص أو غياب، ولا يفحص المواضع الخالية من الأرقام.',
    live: 'سيُستخدم الذكاء الاصطناعي (Claude أو ChatGPT) عبر خادم Nabil AI', demo: 'يحتاج الاتصال بالخادم الوسيط',
    run: 'فحص اتساق الأرقام', rerun: 'إعادة فحص الأرقام', running: 'جارٍ فحص الأرقام… قد يستغرق دقيقة.',
    notRun: 'لم يُشغَّل بعد على هذا التشغيل.',
    lastRun: 'آخر فحص: {d} — النموذج: {m} — إصدار التعليمات: {v}',
    counts: 'مواضع حاملة للأرقام: {s} من {w} — ملاحظات موثقة أُضيفت: {n}',
    rejectedN: 'أحكام حُجبت لفشل التحقق: {n}', showRejected: 'لماذا حُجبت؟',
    failed: 'تعذر الفحص: {e}. هذا لا يعني أن الأرقام متسقة.',
    confirmTitle: 'ما الذي سيُرسل؟', confirmFile: 'الملف: {f} (الإصدار {v})',
    confirmUnits: '{n} موضعًا يحمل أرقامًا من {w} — نحو {c} حرف، في طلب واحد',
    confirmWhy: 'الغرض مقارنة قيمة في الملخص بقيمة في المتن أو في جدول. المواضع الخالية من الأرقام لا تُرسل.',
    confirmTrunc: 'المواضع أكثر من الحد؛ {n} موضعًا لن يُرسل. سيظهر هذا القيد في النتائج والتقرير.',
    confirmPolicy: 'يُرسل النص عبر خادم Nabil AI إلى Claude API من Anthropic، وعند تعطله (أو لبعض الفحوص إن فُعّل ذلك) إلى ChatGPT من OpenAI، وتنطبق سياسة المزود. لا ترسل مخطوطة فيها بيانات مرضى أو معلومات تعريفية.',
    send: 'أرسل وافحص', cancel: 'إلغاء',
  },
  en: {
    title: 'Numeric consistency across the manuscript',
    sub: 'Sends each location’s number-bearing sentences only — from the whole manuscript in one request — to compare values that sit far apart and never meet in a single contextual batch. It makes no judgement about missing content and does not check locations without numbers.',
    live: 'AI (Claude or ChatGPT) will be used via the Nabil AI server', demo: 'Needs the proxy connection',
    run: 'Check numeric consistency', rerun: 'Re-check numbers', running: 'Checking numbers… this may take a minute.',
    notRun: 'Not run yet for this run.',
    lastRun: 'Last check: {d} — model: {m} — prompt version: {v}',
    counts: 'Number-bearing locations: {s} of {w} — verified findings added: {n}',
    rejectedN: 'Judgements withheld (verification failed): {n}', showRejected: 'Why withheld?',
    failed: 'Check failed: {e}. This does not mean the numbers agree.',
    confirmTitle: 'What will be sent?', confirmFile: 'File: {f} (version {v})',
    confirmUnits: '{n} number-bearing locations of {w} — about {c} characters, in one request',
    confirmWhy: 'The purpose is to compare a value in the abstract with a value in the body or a table. Locations without numbers are not sent.',
    confirmTrunc: 'More locations than the limit; {n} will not be sent. This limit appears in the results and the report.',
    confirmPolicy: 'Text is sent via the Nabil AI server to the Claude API from Anthropic and, if it is down (or for some checks when enabled), to ChatGPT from OpenAI; the provider’s policy applies. Do not send a manuscript containing patient data or identifying information.',
    send: 'Send and check', cancel: 'Cancel',
  },
};
const C = (k, v = {}) => String(T[getLang()]?.[k] ?? T.ar[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? `{${x}}`);

const reasonText = (r) => {
  const [k, x] = r.split(':');
  const rs = {
    ar: { unit_not_sent: 'موضع لم يُرسل', quote_not_found: 'المقتطف غير موجود حرفيًا', bad_quote: 'مقتطف غير صالح', not_enough_evidence: 'أدلة غير كافية', number_not_in_evidence: 'رقم غير موجود في الأدلة', bad_status: 'حالة غير مسموحة', bad_category: 'فئة غير معروفة', category_not_in_scope: 'فئة خارج نطاق هذا الفحص', absence_claim_in_part: 'ادعاء غياب لا يصح في هذا النطاق', no_fact: 'بلا واقعة', no_title: 'بلا عنوان', duplicate_of: 'مكررة مع ملاحظة برمجية', duplicate: 'مكررة', calc_invalid: 'حسبة غير صالحة', calc_unknown_number: 'رقم في الحسبة غير موجود في الأدلة', calc_mismatch: 'ناتج الحسبة غير صحيح', missing_map: 'ملف الدليل غير متاح' },
    en: { unit_not_sent: 'location not sent', quote_not_found: 'quote not found verbatim', bad_quote: 'invalid quote', not_enough_evidence: 'not enough evidence', number_not_in_evidence: 'number not in the evidence', bad_status: 'status not allowed', bad_category: 'unknown category', category_not_in_scope: 'category outside this check', absence_claim_in_part: 'absence claim not valid in this scope', no_fact: 'no fact', no_title: 'no title', duplicate_of: 'duplicate of a programmatic finding', duplicate: 'duplicate', calc_invalid: 'invalid calculation', calc_unknown_number: 'calculation number not in the evidence', calc_mismatch: 'calculation result incorrect', missing_map: 'evidence file unavailable' },
  }[getLang()] || {};
  return rs[k] ? `${rs[k]}${x ? ` (${x})` : ''}` : r;
};

/** شاشة «ما الذي سيُرسل؟» قبل أي إرسال، كبقية بطاقات الذكاء. */
function confirmSend(prev) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', C('confirmTitle')),
        h('ul', { class: 'small' },
          h('li', { dir: 'auto' }, C('confirmFile', { f: prev.fileName, v: prev.version })),
          h('li', {}, C('confirmUnits', { n: prev.units, w: prev.withNumbers, c: prev.chars })),
          h('li', {}, C('confirmWhy')),
          prev.truncated && h('li', { class: 'strong' }, C('confirmTrunc', { n: prev.withNumbers - prev.units })),
        ),
        h('p', { class: 'muted small' }, C('confirmPolicy')),
        h('div', { class: 'guide-actions' },
          h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('send')),
          h('button', { class: 'btn', onclick: () => close(false) }, C('cancel'))),
      ));
    document.body.appendChild(ov);
  });
}

const busy = { on: false };

export function numbersCard(p, run, rerender) {
  if (!['review', 'both'].includes(run.options.path)) return null;
  const live = isConnected();
  const st = run.numbers;
  const go = async () => {
    if (busy.on || !live) return;
    const prev = await svc.numbersPreview(p.id, run.id);
    const ok = await confirmSend(prev);
    if (!ok) return;
    if (!(await ensureConsent())) return;
    busy.on = true; rerender();
    try {
      const s = getSettings();
      const r = await svc.runNumbersFor(p.id, run.id, {
        provider: proxyContextProvider({ url: s.proxyUrl, accessCode: s.accessCode }),
        lang: p.reportLang || getLang(), demo: false,
      });
      toast(C('counts', { s: r.numbers.coverage.sent, w: r.numbers.coverage.withNumbers, n: r.numbers.accepted }), 'ok');
    } catch (e) { toast(errorText(e), 'err'); }
    busy.on = false; rerender();
  };
  return h('div', { class: 'card ctx-card' },
    h('div', { class: 'row between wrap' },
      h('div', {},
        h('h3', {}, icon('sparkle', 18), ' ', C('title')),
        h('div', { class: `badge ${live ? 'badge-safe' : 'badge-dev'}` }, badgeText(p, live, C('live'), C('demo'))),
      ),
      aiGate(p) || h('button', { class: 'btn btn-accent', disabled: busy.on || !live, onclick: go }, icon('play', 16), st && !st.failed ? C('rerun') : C('run')),
    ),
    h('p', { class: 'muted small' }, C('sub')),
    aiGateNote(p),
    busy.on && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('running'))),
    !st && !busy.on && h('div', { class: 'small muted' }, C('notRun')),
    st?.failed && h('div', { class: 'alert alert-err small' }, C('failed', { e: st.failed })),
    st && !st.failed && h('div', { class: 'small' },
      h('div', { class: 'muted' }, C('lastRun', { d: fmtDate(st.at), m: st.model || '—', v: st.promptVersion || '—' })),
      h('div', {}, C('counts', { s: st.coverage.sent, w: st.coverage.withNumbers, n: st.accepted })),
      st.rejected?.length > 0 && h('details', {},
        h('summary', {}, `${C('rejectedN', { n: st.rejected.length })} — ${C('showRejected')}`),
        h('ul', {}, st.rejected.map((r) => h('li', { dir: 'auto' }, `${r.title}: ${r.reasons.map(reasonText).join('، ')}`))),
      ),
    ),
  );
}
