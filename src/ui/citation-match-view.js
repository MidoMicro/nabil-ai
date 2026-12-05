// بطاقة «تطابق الاستشهاد مع المرجع» في صفحة النتائج.
// الأزواج (جملة ← مرجع) تُبنى برمجيًا، والنموذج يحكم على التناسب الموضوعي فقط.
// لا تُنتج هذه البطاقة حالة «مطابق» أبدًا: كل ملاحظة «يحتاج تحققًا» يراجعها المؤلف في المصدر.
import { h, toast } from './dom.js';
import { getLang, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import { aiGate, aiGateNote, badgeText } from './ai-gate.js';
import * as svc from './service.js';
import { getSettings, isConnected, ensureConsent, errorText } from './academic-view.js';
import { demoCiteMatchProvider, proxyCiteMatchProvider, CITEMATCH_PROMPT_VERSION } from '../ai/citation-match.js';

const S = {
  ar: {
    title: 'تطابق الاستشهاد مع المرجع',
    sub: 'يربط كل جملة تحمل إحالة رقمية بالمرجع الذي استشهدت به، ويبحث عن تعارض واضح في الموضوع. الحكم على بيانات المرجع في القائمة فقط، لا على نص المقال المرجعي، فهو قرينة لا إثبات. كل ملاحظة تخرج بحالة «يحتاج تحققًا».',
    demo: 'معاينة تجريبية — الأزواج تُبنى برمجيًا ولا يصدر أي حكم بدون ذكاء اصطناعي',
    live: 'سيُستخدم الذكاء الاصطناعي (Claude أو ChatGPT) عبر خادم Nabil AI',
    run: 'فحص تطابق الاستشهادات', rerun: 'إعادة فحص التطابق', running: 'جارٍ فحص التطابق… قد يستغرق دقيقة.', runningN: 'جارٍ فحص التطابق… الدفعة {i} من {n}.',
    varyNote: 'هذا الفحص يرشّح أزواجًا للمراجعة، وليس جردًا نهائيًا: إعادة التشغيل قد تعطي قائمة مختلفة قليلًا. راجع كل ملاحظة في المصدر الأصلي.',
    notRun: 'لم يُشغَّل بعد على هذا التشغيل.',
    lastRun: 'آخر فحص: {d} — النموذج: {m} — إصدار التعليمات: {v}',
    pairs: 'أزواج فُحصت: {sent} من {all} — المراجع: {refs}',
    accepted: 'ملاحظات موثقة أُضيفت: {n}',
    rejectedN: 'أحكام حُجبت لفشل التحقق: {n}', showRejected: 'لماذا حُجبت؟',
    failed: 'تعذر آخر فحص: {e}. هذا لا يعني أن الإسناد صحيح.',
    noPairs: 'لا توجد إحالات رقمية مرتبطة بمراجع في القائمة. نمط مؤلف-سنة غير مدعوم في هذا الفحص.',
    confirmTitle: 'ما الذي سيُرسل؟', confirmFile: 'الملف: {f} (الإصدار {v})',
    confirmPairs: '{n} زوجًا: الجملة المستشهِدة وعنوان المرجع فقط — نحو {c} حرف',
    confirmBatches: 'سيُرسل على {n} دفعة متتابعة لتُفحص كل الأزواج. التكلفة تتناسب مع عدد الدفعات.',
    confirmExcluded: 'لا يُرسل: بقية المخطوطة، ولا بيانات المؤلفين، ولا نص المقالات المرجعية.',
    confirmTrunc: 'عدد الأزواج أكبر من الحد؛ {n} زوجًا لن يُرسل. سيظهر هذا القيد في النتائج والتقرير.',
    confirmPolicy: 'يُرسل النص عبر خادم Nabil AI إلى Claude API من Anthropic، وعند تعطله (أو لبعض الفحوص إن فُعّل ذلك) إلى ChatGPT من OpenAI، وتنطبق سياسة المزود. لا ترسل مخطوطة فيها بيانات مرضى أو معلومات تعريفية.',
    send: 'أرسل وافحص', cancel: 'إلغاء',
    rs: { key_not_sent: 'زوج لم يُرسل', key_mismatch: 'معرّف غير مطابق', quote_not_verbatim: 'المقتطف غير حرفي', no_quote: 'بلا مقتطف', no_reason: 'بلا سبب', topic_not_in_reference: 'موضوع غير موجود في بيانات المرجع', duplicate: 'مكرر', missing: 'حكم ناقص', verdict_not_allowed: 'حكم غير مسموح', unit_not_sent: 'موضع لم يُرسل', quote_not_found: 'المقتطف غير موجود حرفيًا' },
  },
  en: {
    title: 'Citation–reference match',
    sub: 'Links every sentence carrying a numeric citation to the reference it cites and looks for a clear subject conflict. Judged on the reference entry in the list only, not on the cited article’s text, so it is an indication rather than proof. Every finding comes out as “needs verification”.',
    demo: 'Demo preview — pairs are built programmatically and no judgement is produced without AI',
    live: 'AI (Claude or ChatGPT) will be used via the Nabil AI server',
    run: 'Check citation matches', rerun: 'Re-check citation matches', running: 'Checking citation matches… this may take a minute.', runningN: 'Checking citation matches… batch {i} of {n}.',
    varyNote: 'This check flags pairs for review, not a final inventory: re-running may give a slightly different list. Verify each finding against the original source.',
    notRun: 'Not run yet for this run.',
    lastRun: 'Last check: {d} — model: {m} — prompt version: {v}',
    pairs: 'Pairs checked: {sent} of {all} — references: {refs}',
    accepted: 'Verified findings added: {n}',
    rejectedN: 'Judgements withheld (verification failed): {n}', showRejected: 'Why withheld?',
    failed: 'Last check failed: {e}. This does not mean the citations are correct.',
    noPairs: 'No numeric citations linked to list references. Author–year style is not supported by this check.',
    confirmTitle: 'What will be sent?', confirmFile: 'File: {f} (version {v})',
    confirmPairs: '{n} pairs: the citing sentence and the reference title only — about {c} characters',
    confirmBatches: 'Sent in {n} consecutive batches so every pair is checked. Cost scales with the number of batches.',
    confirmExcluded: 'Not sent: the rest of the manuscript, author details, or the text of the cited articles.',
    confirmTrunc: 'There are more pairs than the limit; {n} pair(s) will not be sent. This limit will appear in the results and report.',
    confirmPolicy: 'Text is sent via the Nabil AI server to the Claude API from Anthropic and, if it is down (or for some checks when enabled), to ChatGPT from OpenAI; the provider’s policy applies. Do not send a manuscript containing patient data or identifying information.',
    send: 'Send and check', cancel: 'Cancel',
    rs: { key_not_sent: 'pair not sent', key_mismatch: 'id mismatch', quote_not_verbatim: 'excerpt not verbatim', no_quote: 'no excerpt', no_reason: 'no reason', topic_not_in_reference: 'topic not in the reference entry', duplicate: 'duplicate', missing: 'missing judgement', verdict_not_allowed: 'verdict not allowed', unit_not_sent: 'location not sent', quote_not_found: 'excerpt not found verbatim' },
  },
};
const C = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };
const reasonText = (r) => { const [k, x] = String(r).split(':'); const rs = C('rs'); return rs[k] ? `${rs[k]}${x ? ` (${x})` : ''}` : r; };

function confirmSend(prev) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', C('confirmTitle')),
        h('ul', { class: 'small' },
          h('li', { dir: 'auto' }, C('confirmFile', { f: prev.fileName, v: prev.version })),
          h('li', {}, C('confirmPairs', { n: prev.sent, c: prev.chars })),
          prev.batches > 1 && h('li', { class: 'strong' }, C('confirmBatches', { n: prev.batches })),
          h('li', {}, C('confirmExcluded')),
          prev.truncated && h('li', { class: 'strong' }, C('confirmTrunc', { n: prev.pairs - prev.sent })),
        ),
        h('p', { class: 'muted small' }, C('confirmPolicy')),
        h('div', { class: 'guide-actions' },
          h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('send')),
          h('button', { class: 'btn', onclick: () => close(false) }, C('cancel'))),
      ));
    document.body.appendChild(ov);
  });
}

const busy = { on: false, i: 0, n: 0 };

export function citationMatchCard(p, run, rerender) {
  if (!['review', 'both'].includes(run.options.path)) return null;
  const live = isConnected();
  const cm = run.citationMatch;
  const go = async () => {
    if (busy.on) return;
    const demo = !live;
    if (live) {
      const prev = await svc.citationMatchPreview(p.id, run.id);
      if (!prev.pairs) { toast(C('noPairs'), 'err'); return; }
      if (!(await confirmSend(prev))) return;
      if (!(await ensureConsent())) return;
    }
    busy.on = true; busy.i = 0; busy.n = 0; rerender();
    try {
      const s = getSettings();
      const provider = live ? proxyCiteMatchProvider({ url: s.proxyUrl, accessCode: s.accessCode }) : demoCiteMatchProvider;
      const r = await svc.runCitationMatchFor(p.id, run.id, { provider, lang: p.reportLang || getLang(), demo,
        onProgress: (i, n) => { busy.i = i; busy.n = n; rerender(); } });
      toast(C('accepted', { n: r.citationMatch.accepted || 0 }), 'ok');
    } catch (e) { toast(errorText(e), 'err'); }
    busy.on = false; rerender();
  };
  return h('div', { class: 'card ctx-card' },
    h('div', { class: 'row between wrap' },
      h('div', {},
        h('h3', {}, icon('sparkle', 18), ' ', C('title')),
        h('div', { class: `badge ${live ? 'badge-safe' : 'badge-dev'}` }, badgeText(p, live, C('live'), C('demo'))),
      ),
      aiGate(p) || h('button', { class: 'btn btn-accent', disabled: busy.on, onclick: go }, icon('play', 16), cm && !cm.failed ? C('rerun') : C('run')),
    ),
    h('p', { class: 'muted small' }, C('sub')),
    aiGateNote(p),
    busy.on && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, busy.n > 1 ? C('runningN', { i: busy.i, n: busy.n }) : C('running'))),
    !cm && !busy.on && h('div', { class: 'small muted' }, C('notRun')),
    cm?.failed && h('div', { class: 'alert alert-err small' }, C('failed', { e: cm.failed })),
    cm && !cm.failed && !cm.demo && h('div', { class: 'alert alert-info small' }, C('varyNote')),
    cm && !cm.failed && h('div', { class: 'small' },
      cm.demo && h('div', { class: 'alert alert-dev small' }, C('demo')),
      h('div', { class: 'muted' }, C('lastRun', { d: fmtDate(cm.at), m: cm.model || '—', v: cm.promptVersion || CITEMATCH_PROMPT_VERSION })),
      cm.pairs ? h('div', {}, C('pairs', { sent: cm.sent ?? 0, all: cm.pairs, refs: cm.info?.references ?? '—' })) : h('div', { class: 'muted' }, C('noPairs')),
      h('div', {}, C('accepted', { n: cm.accepted || 0 })),
      cm.rejected?.length > 0 && h('details', {},
        h('summary', {}, `${C('rejectedN', { n: cm.rejected.length })} — ${C('showRejected')}`),
        h('ul', {}, cm.rejected.map((r) => h('li', { dir: 'auto' }, `${r.key || '—'}: ${(r.reasons || []).map(reasonText).join('، ')}`))),
      ),
    ),
  );
}
