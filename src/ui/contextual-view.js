// بطاقة «التحليل السياقي بالذكاء الاصطناعي» في صفحة النتائج.
// لا يُرسل شيء قبل أن يرى المستخدم ما سيُرسل ويوافق. الوضع التجريبي لا يرسل شيئًا ويُوسم «معاينة تجريبية».
import { h, toast } from './dom.js';
import { getLang, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import { aiGate, aiGateNote, badgeText } from './ai-gate.js';
import * as svc from './service.js';
import { getSettings, isConnected, ensureConsent, errorText } from './academic-view.js';
import { demoContextProvider, proxyContextProvider, CONTEXT_PROMPT_VERSION, sectionNames, needsTranslation, proxyTranslateProvider } from '../ai/contextual.js';

const S = {
  ar: {
    title: 'التحليل السياقي بالذكاء الاصطناعي',
    sub: 'يقرأ الملخص والطرق والنتائج والجداول والخاتمة معًا: اتساق الأرقام والعينة، توافق الهدف والتصميم والاستنتاج، السببية والتعميم، ادعاءات تحتاج مرجعًا، ونقص الوصف المنهجي. كل ملاحظة تمر بتحقق برمجي من موضعها ومقتطفها قبل العرض.',
    demo: 'معاينة تجريبية — بدون ذكاء اصطناعي (قاعدة محلية واحدة: عدد المشاركين بين الملخص والنص)', live: 'سيُستخدم الذكاء الاصطناعي (Claude أو ChatGPT) عبر خادم Nabil AI',
    run: 'تشغيل التحليل السياقي', rerun: 'إعادة التحليل السياقي', running: 'جارٍ التحليل السياقي… قد يستغرق دقيقة.', runningN: 'جارٍ التحليل السياقي… الدفعة {i} من {n}.',
    notRun: 'لم يُشغَّل بعد على هذا التشغيل.', lastRun: 'آخر تحليل: {d} — النموذج: {m} — إصدار التعليمات: {v}',
    accepted: 'ملاحظات موثقة أُضيفت: {n}', rejectedN: 'ملاحظات حُجبت لفشل التحقق: {n}', showRejected: 'لماذا حُجبت؟',
    failed: 'تعذر آخر تحليل: {e}. هذا لا يعني أن المخطوطة سليمة.',
    confirmTitle: 'ما الذي سيُرسل؟', confirmFile: 'الملف: {f} (الإصدار {v})',
    confirmUnits: '{n} موضعًا (فقرات وخلايا جداول) — نحو {c} حرف',
    confirmBatches: 'سيُرسل على {n} دفعة متتابعة ليُغطى النص كله. الملخص والخاتمة وصفحة العنوان تُرسل مع كل دفعة ليبقى التقابل بينها وبين المتن ممكنًا. التكلفة تتناسب مع عدد الدفعات.', confirmSections: 'الأقسام المرسلة: {s}',
    confirmExcluded: 'لا تُرسل أبدًا: المراجع، الإقرارات، الشكر، التمويل، الكلمات المفتاحية.',
    confirmTrunc: 'المخطوطة أطول من الحد؛ {n} موضعًا لن تُرسل ({s}). سيظهر هذا القيد في النتائج والتقرير.',
    confirmPolicy: 'يُرسل النص عبر خادم Nabil AI إلى Claude API من Anthropic، وعند تعطله (أو لبعض الفحوص إن فُعّل ذلك) إلى ChatGPT من OpenAI، وتنطبق سياسة المزود. لا ترسل مخطوطة فيها بيانات مرضى أو معلومات تعريفية.',
    trNeed: 'ملاحظات التحليل السياقي مكتوبة بـ{from}. يمكن ترجمتها إلى {to} مرة واحدة (نموذج أرخص، تكلفة أقل من سنت). الأرقام والمقتطفات تُراجع برمجيًا.', trBtn: 'ترجمة إلى {to}', trBusy: 'جارٍ الترجمة…', trDone: 'تُرجمت {n} ملاحظة.', trFailed: 'لم تُقبل ترجمة {n} ملاحظة لأنها غيّرت رقمًا أو مقتطفًا؛ بقيت بلغتها الأصلية.', trDemo: 'الترجمة تحتاج الاتصال بالخادم الوسيط (غير متاحة في المعاينة).', langAr: 'العربية', langEn: 'الإنجليزية',
    send: 'أرسل وحلّل', cancel: 'إلغاء', reasons: 'الأسباب',
    rs: { unit_not_sent: 'موضع لم يُرسل', quote_not_found: 'المقتطف غير موجود حرفيًا', bad_quote: 'مقتطف غير صالح', not_enough_evidence: 'أدلة غير كافية', number_not_in_evidence: 'رقم غير موجود في الأدلة', bad_status: 'حالة غير مسموحة', bad_category: 'فئة غير معروفة', no_fact: 'بلا واقعة', no_title: 'بلا عنوان', duplicate_of: 'مكررة مع ملاحظة برمجية', duplicate: 'مكررة', not_causal_wording: 'الصياغة متحفظة وليست سببية', calc_invalid: 'حسبة غير صالحة', calc_unknown_number: 'رقم في الحسبة غير موجود في الأدلة', calc_mismatch: 'ناتج الحسبة غير صحيح' },
  },
  en: {
    title: 'Contextual AI analysis',
    sub: 'Reads the abstract, methods, results, tables and conclusion together: numeric/sample consistency, aim–design–conclusion alignment, causality and generalisation, claims needing a citation, and methods gaps. Every finding is programmatically verified against its location and excerpt before display.',
    demo: 'Demo preview — no AI (one local rule: participant count, abstract vs text)', live: 'AI (Claude or ChatGPT) will be used via the Nabil AI server',
    run: 'Run contextual analysis', rerun: 'Re-run contextual analysis', running: 'Running contextual analysis… this may take a minute.', runningN: 'Running contextual analysis… batch {i} of {n}.',
    notRun: 'Not run yet for this run.', lastRun: 'Last analysis: {d} — model: {m} — prompt version: {v}',
    accepted: 'Verified findings added: {n}', rejectedN: 'Findings withheld (verification failed): {n}', showRejected: 'Why withheld?',
    failed: 'Last analysis failed: {e}. This does not mean the manuscript is fine.',
    confirmTitle: 'What will be sent?', confirmFile: 'File: {f} (version {v})',
    confirmUnits: '{n} locations (paragraphs and table cells) — about {c} characters',
    confirmBatches: 'Sent in {n} consecutive batches so the whole text is covered. The abstract, conclusion and front matter go with every batch so cross-section comparison stays possible. Cost scales with the number of batches.', confirmSections: 'Sections sent: {s}',
    confirmExcluded: 'Never sent: references, declarations, acknowledgements, funding, keywords.',
    confirmTrunc: 'The manuscript exceeds the limit; {n} location(s) will not be sent ({s}). This limit will appear in the results and report.',
    confirmPolicy: 'Text is sent via the Nabil AI server to the Claude API from Anthropic and, if it is down (or for some checks when enabled), to ChatGPT from OpenAI; the provider’s policy applies. Do not send a manuscript containing patient data or identifying information.',
    trNeed: 'Contextual findings are written in {from}. You can translate them to {to} once (cheaper model, under one cent). Numbers and excerpts are checked programmatically.', trBtn: 'Translate to {to}', trBusy: 'Translating…', trDone: '{n} finding(s) translated.', trFailed: '{n} translation(s) rejected for changing a number or excerpt; kept in the original language.', trDemo: 'Translation needs the proxy connection (not available in the preview).', langAr: 'Arabic', langEn: 'English',
    send: 'Send and analyse', cancel: 'Cancel', reasons: 'Reasons',
    rs: { unit_not_sent: 'location not sent', quote_not_found: 'excerpt not found verbatim', bad_quote: 'invalid excerpt', not_enough_evidence: 'not enough evidence', number_not_in_evidence: 'number not in evidence', bad_status: 'status not allowed', bad_category: 'unknown category', no_fact: 'no fact', no_title: 'no title', duplicate_of: 'duplicates a programmatic finding', duplicate: 'duplicate', not_causal_wording: 'hedged wording, not causal', calc_invalid: 'invalid calculation', calc_unknown_number: 'number in calculation not in evidence', calc_mismatch: 'calculation result is wrong' },
  },
};
const C = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };
const reasonText = (r) => { const [k, x] = r.split(':'); const rs = C('rs'); return rs[k] ? `${rs[k]}${x ? ` (${x})` : ''}` : r; };

function confirmSend(prev) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const cov = prev.coverage;
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', C('confirmTitle')),
        h('ul', { class: 'small' },
          h('li', { dir: 'auto' }, C('confirmFile', { f: prev.fileName, v: prev.version })),
          h('li', {}, C('confirmUnits', { n: prev.units, c: prev.chars })),
          prev.batches > 1 && h('li', { class: 'strong' }, C('confirmBatches', { n: prev.batches })),
          h('li', {}, C('confirmSections', { s: sectionNames(cov.sentSections, getLang()) })),
          h('li', {}, C('confirmExcluded')),
          cov.truncated && h('li', { class: 'strong' }, C('confirmTrunc', { n: cov.omitted.length, s: sectionNames(cov.omittedSections, getLang()) })),
        ),
        h('p', { class: 'muted small' }, C('confirmPolicy')),
        h('div', { class: 'guide-actions' }, h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('send')), h('button', { class: 'btn', onclick: () => close(false) }, C('cancel'))),
      ));
    document.body.appendChild(ov);
  });
}

const busy = { on: false, i: 0, n: 0 };

export function contextualCard(p, run, rerender) {
  if (!['review', 'both'].includes(run.options.path)) return null;
  const live = isConnected();
  const ctx = run.contextual;
  const go = async () => {
    if (busy.on) return;
    let demo = !live;
    if (live) {
      const prev = await svc.contextualPreview(p.id, run.id);
      if (!(await confirmSend(prev))) return;
      if (!(await ensureConsent())) return;
    }
    busy.on = true; busy.i = 0; busy.n = 0; rerender();
    try {
      const s = getSettings();
      const provider = live ? proxyContextProvider({ url: s.proxyUrl, accessCode: s.accessCode }) : demoContextProvider;
      const r = await svc.runContextualFor(p.id, run.id, { provider, lang: p.reportLang || getLang(), demo,
        onProgress: (i, n) => { busy.i = i; busy.n = n; rerender(); } });
      toast(C('accepted', { n: r.contextual.accepted }), 'ok');
    } catch (e) { toast(errorText(e), 'err'); }
    busy.on = false; rerender();
  };
  return h('div', { class: 'card ctx-card' },
    h('div', { class: 'row between wrap' },
      h('div', {},
        h('h3', {}, icon('sparkle', 18), ' ', C('title')),
        h('div', { class: `badge ${live ? 'badge-safe' : 'badge-dev'}` }, badgeText(p, live, C('live'), C('demo'))),
      ),
      aiGate(p) || h('button', { class: 'btn btn-accent', disabled: busy.on, onclick: go }, icon('play', 16), ctx && !ctx.failed ? C('rerun') : C('run')),
    ),
    h('p', { class: 'muted small' }, C('sub')),
    aiGateNote(p),
    busy.on && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, busy.n > 1 ? C('runningN', { i: busy.i, n: busy.n }) : C('running'))),
    !ctx && !busy.on && h('div', { class: 'small muted' }, C('notRun')),
    ctx?.failed && h('div', { class: 'alert alert-err small' }, C('failed', { e: ctx.failed })),
    ctx && !ctx.failed && h('div', { class: 'small' },
      ctx.demo && h('div', { class: 'alert alert-dev small' }, C('demo')),
      h('div', { class: 'muted' }, C('lastRun', { d: fmtDate(ctx.at), m: ctx.model || '—', v: ctx.promptVersion || CONTEXT_PROMPT_VERSION })),
      h('div', {}, C('accepted', { n: ctx.accepted })),
      ctx.rejected?.length > 0 && h('details', {},
        h('summary', {}, `${C('rejectedN', { n: ctx.rejected.length })} — ${C('showRejected')}`),
        h('ul', {}, ctx.rejected.map((r) => h('li', { dir: 'auto' }, `${r.title}: ${r.reasons.map(reasonText).join('، ')}`))),
      ),
    ),
  );
}

const trBusy = { on: false };
/** شريط الترجمة عند الطلب فوق ملاحظات التحليل السياقي. */
export function translateBanner(p, run, rerender) {
  const lang = getLang();
  const need = needsTranslation(run.findings, lang);
  const failedN = run.contextual?.translations?.[lang]?.failed?.length || 0;
  if (!need.length) return failedN ? h('div', { class: 'alert alert-warn small' }, C('trFailed', { n: failedN })) : null;
  const name = (l) => C(l === 'ar' ? 'langAr' : 'langEn');
  const live = isConnected();
  return h('div', { class: 'alert alert-info small row between wrap gap' },
    h('span', {}, live ? C('trNeed', { from: name(need[0].title.lang), to: name(lang) }) : C('trDemo')),
    live && h('button', { class: 'btn btn-sm', disabled: trBusy.on, onclick: async () => {
      if (!(await ensureConsent())) return;
      trBusy.on = true; rerender();
      try {
        const s = getSettings();
        const r = await svc.translateContextualFor(p.id, run.id, { provider: proxyTranslateProvider({ url: s.proxyUrl, accessCode: s.accessCode }), target: lang });
        toast(C('trDone', { n: r.applied.length }), 'ok');
        if (r.failed.length) toast(C('trFailed', { n: r.failed.length }), 'err');
      } catch (e) { toast(errorText(e), 'err'); }
      trBusy.on = false; rerender();
    } }, trBusy.on ? C('trBusy') : C('trBtn', { to: name(lang) })),
  );
}
