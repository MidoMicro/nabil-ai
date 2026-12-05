// بطاقة «اسأل عن نتائج هذا التشغيل» (claude/08).
// المساعد يقرأ الملاحظات وجدول الفحوص فقط، ولا يُنشئ ملاحظة ولا يحكم بالجاهزية ولا يعدّل شيئًا.
// ما يُعرض للمستخدم: رد مرّ بالتحقق البرمجي، أو حالة واضحة بأنه لم يمر. البيانات الثابتة (نطاق الفحص،
// بيان الجاهزية، اسم الفحص اللازم، عدد الملاحظات المستخدمة) يكتبها التطبيق لا النموذج.
import { h, toast } from './dom.js';
import { getLang, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import { aiGate, badgeText } from './ai-gate.js';
import * as svc from './service.js';
import { getSettings, isConnected, ensureConsent, errorText } from './academic-view.js';
import { demoAssistantProvider, proxyAssistantProvider, buildAssistantPacket, NEEDED_CHECKS, ID_RE, MAX_QUESTION } from '../ai/assistant.js';

const S = {
  ar: {
    title: 'اسأل عن نتائج هذا التشغيل',
    sub: 'يجيب من الملاحظات الموجودة وجدول الفحوص فقط: يشرح سبب ظهور ملاحظة، ويجمع الملاحظات المتشابهة، ويرتبها، ويصوغ مسودة رد مرتبطة بملاحظة. لا يقرأ المخطوطة كاملة، ولا يُنشئ ملاحظة جديدة، ولا يحكم بجاهزية المخطوطة، ولا يغيّر أي حالة أو ملف.',
    demo: 'معاينة تجريبية — قواعد محلية بسيطة بلا ذكاء اصطناعي، لعرض الطريقة فقط', live: 'سيُستخدم الذكاء الاصطناعي (Claude أو ChatGPT) عبر خادم Nabil AI',
    left: 'المتبقي لهذا المشروع: {n} من {cap} رسالة', capReached: 'بلغت الحد الأقصى ({cap} رسالة) لهذا المشروع. لن يُرسل أي طلب آخر من هذه البطاقة.',
    capWhy: 'السقف يحمي رصيد حسابك: كل رسالة تكلّف طلبًا للذكاء الاصطناعي، حتى الرد الذي يرفضه التحقق.',
    ph: 'اكتب سؤالك عن الملاحظات… مثال: لماذا ظهرت هذه الملاحظة؟', send: 'أرسل', sending: 'جارٍ إعداد رد موثّق…',
    examples: 'أمثلة:', ex: ['بماذا أبدأ؟', 'اعرض الملاحظات المتعلقة بالأرقام', 'ما الذي لم يُفحص في هذا التشغيل؟'],
    idHint: 'الرمز بين قوسين مثل [F003] هو رقم الملاحظة في القائمة أدناه؛ اضغطه للانتقال إليها وفتح دليلها.',
    you: 'أنت', bot: 'المساعد',
    basedAll: 'اعتمد الرد على كل ملاحظات التشغيل ({t}).', basedSome: 'اعتمد الرد على {s} من {t} ملاحظة، اختيرت حسب صلتها بسؤالك (الحد الأقصى لحجم الطلب). الملاحظات الأخرى لم يرها المساعد.',
    outTitle: 'هذا السؤال خارج نطاق الفحص.', outCheck: 'الفحص الذي يغطيه: {c}',
    readiness: 'Nabil AI لا يصدر حكمًا بجاهزية المخطوطة ولا نسبة ثقة ولا تقديرًا لاحتمال القبول. الجاهزية هنا تعني استيفاء البنود المفحوصة فقط، والقرار النهائي للمؤلف والمجلة.',
    quoteFrom: 'مقتطف حرفي من دليل الملاحظة',
    failed: 'لم يُعرض الرد لأنه لم يمر التحقق البرمجي بعد محاولتين.', failedWhy: 'السبب',
    failedHint: 'هذا لا يعني شيئًا عن المخطوطة. أعد صياغة السؤال أو اسأل عن ملاحظة بعينها.',
    meta: 'النموذج: {m} — إصدار التعليمات: {v}',
    localMeta: 'كتب التطبيق هذا الرد من جدول الفحوص مباشرةً، بلا ذكاء اصطناعي، ولم يُحتسب من رسائلك.',
    empty: 'اكتب سؤالًا أولًا.', tooLong: 'السؤال طويل؛ الحد {n} حرف.',
    confirmTitle: 'ما الذي سيُرسل مع كل سؤال؟',
    cFindings: 'الملاحظات الموثقة في هذا التشغيل ({s} من {t})، بعناوينها وحالاتها ومقتطفاتها القصيرة من المخطوطة',
    cChecks: 'جدول الفحوص ونطاقها وما تعذر فحصه',
    cHistory: 'سؤالك وآخر رسائل المحادثة',
    cNot: 'لا يُرسل: المخطوطة كاملة، ولا ملاحظاتك الشخصية على الملاحظات.',
    cSize: 'نحو {c} حرف للسؤال الواحد.',
    cPolicy: 'يُرسل النص عبر خادم Nabil AI إلى Claude API من Anthropic، وعند تعطله (أو لبعض الفحوص إن فُعّل ذلك) إلى ChatGPT من OpenAI، وتنطبق سياسة المزود. لا ترسل مخطوطة فيها بيانات مرضى أو معلومات تعريفية.',
    ok: 'موافق', cancel: 'إلغاء',
    rs: {
      empty: 'رد فارغ', bad_scope: 'نوع رد غير معروف', unknown_check: 'فحص غير معروف', out_without_check: 'قال إن السؤال خارج النطاق ولم يسمِّ الفحص اللازم',
      unknown_finding: 'ذكر ملاحظة غير موجودة', finding_not_sent: 'ذكر ملاحظة لم تُرسل إليه', quote_not_in_evidence: 'اقتباس لا يطابق دليل الملاحظة',
      quote_not_sent: 'اقتباس لا يطابق أي نص أُرسل', readiness_claim: 'عبارة جاهزية أو نسبة ثقة', number_not_in_sources: 'رقم غير موجود في المصادر', invalid_json: 'رد غير منظم',
    },
    errors: { cap_reached: 'بلغت الحد الأقصى للرسائل في هذا المشروع.' },
  },
  en: {
    title: 'Ask about this run’s results',
    sub: 'Answers from the existing findings and the checks table only: explains why a finding was raised, groups and orders findings, and drafts a reply tied to one finding. It does not read the whole manuscript, create new findings, judge whether the manuscript is ready, or change any status or file.',
    demo: 'Demo preview — simple local rules, no AI, to show the workflow only', live: 'AI (Claude or ChatGPT) will be used via the Nabil AI server',
    left: 'Left for this project: {n} of {cap} messages', capReached: 'You have reached the limit ({cap} messages) for this project. No further request will be sent from this card.',
    capWhy: 'The limit protects your account balance: every message costs an AI request, even a reply the verifier rejects.',
    ph: 'Ask about the findings… e.g. why was this finding raised?', send: 'Send', sending: 'Preparing a verified reply…',
    examples: 'Examples:', ex: ['Where should I start?', 'Show the number-related findings', 'What was not checked in this run?'],
    idHint: 'A code in brackets such as [F003] is the finding’s number in the list below; click it to jump to the finding and open its evidence.',
    you: 'You', bot: 'Assistant',
    basedAll: 'Based on all findings of this run ({t}).', basedSome: 'Based on {s} of {t} findings, chosen by relevance to your question (request size limit). The assistant did not see the others.',
    outTitle: 'This question is outside the scope of the checks.', outCheck: 'Check that covers it: {c}',
    readiness: 'Nabil AI gives no readiness verdict, confidence score or acceptance estimate. Readiness here means only that the checked items are met; the final decision belongs to the author and the journal.',
    quoteFrom: 'Verbatim excerpt from the finding’s evidence',
    failed: 'The reply was not shown because it failed the automatic verification after two attempts.', failedWhy: 'Reason',
    failedHint: 'This says nothing about the manuscript. Rephrase, or ask about a specific finding.',
    meta: 'Model: {m} — prompt version: {v}',
    localMeta: 'The app wrote this reply straight from the checks table, without AI, and it did not count against your messages.',
    empty: 'Type a question first.', tooLong: 'Question too long; the limit is {n} characters.',
    confirmTitle: 'What is sent with each question?',
    cFindings: 'The verified findings of this run ({s} of {t}), with titles, statuses and short manuscript excerpts',
    cChecks: 'The checks table, its scope and what could not be checked',
    cHistory: 'Your question and the latest messages of the conversation',
    cNot: 'Not sent: the whole manuscript, or your personal notes on findings.',
    cSize: 'About {c} characters per question.',
    cPolicy: 'Text is sent via the Nabil AI server to the Claude API from Anthropic and, if it is down (or for some checks when enabled), to ChatGPT from OpenAI; the provider’s policy applies. Do not send a manuscript containing patient data or identifying information.',
    ok: 'Agree', cancel: 'Cancel',
    rs: {
      empty: 'empty reply', bad_scope: 'unknown reply type', unknown_check: 'unknown check', out_without_check: 'said out of scope without naming the check',
      unknown_finding: 'cited a finding that does not exist', finding_not_sent: 'cited a finding it was not given', quote_not_in_evidence: 'quote does not match the finding’s evidence',
      quote_not_sent: 'quote does not match any text sent', readiness_claim: 'readiness or confidence wording', number_not_in_sources: 'number not in the sources', invalid_json: 'unstructured reply',
    },
    errors: { cap_reached: 'The message limit for this project has been reached.' },
  },
};
const lang = () => (getLang() === 'en' ? 'en' : 'ar');
const C = (k, v) => { let s = S[lang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };
const L = (o) => (o ? o[lang()] ?? o.ar : '');
const reasonText = (r) => { const [k, ...x] = String(r).split(':'); const t = C('rs')[k]; return t ? `${t}${x.length ? ` (${x.join(':')})` : ''}` : r; };

const state = { busy: false, draft: '', confirmed: new Set() };

function confirmSend(info) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', C('confirmTitle')),
        h('ul', { class: 'small' },
          h('li', {}, C('cFindings', { s: info.shown, t: info.total })),
          h('li', {}, C('cChecks')), h('li', {}, C('cHistory')),
          h('li', {}, C('cSize', { c: info.chars })), h('li', { class: 'strong' }, C('cNot'))),
        h('p', { class: 'muted small' }, C('cPolicy')),
        h('div', { class: 'guide-actions' },
          h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('ok')),
          h('button', { class: 'btn', onclick: () => close(false) }, C('cancel'))),
      ));
    document.body.appendChild(ov);
  });
}

/** نص الرد: المعرّفات تصير أزرارًا تنقل إلى الملاحظة. النص يُدرج كنص، لا HTML. */
function answerBody(text, keyByAlias, openFinding) {
  return String(text).split('\n').map((line) => {
    const parts = []; let i = 0;
    for (const m of line.matchAll(ID_RE)) {
      const alias = m[1] + (m[2] || '');
      const key = keyByAlias.get(alias);
      let start = m.index; let end = m.index + m[0].length;
      if (line[start - 1] === '[' && line[end] === ']') { start--; end++; }
      parts.push(line.slice(i, start));
      parts.push(key ? h('button', { class: 'id-chip', title: alias, onclick: () => openFinding(key) }, alias) : alias);
      i = end;
    }
    parts.push(line.slice(i));
    return h('div', { dir: 'auto' }, ...parts);
  });
}

function turnView(t, keyByAlias, openFinding) {
  if (t.role === 'user') return h('div', { class: 'msg msg-user' }, h('div', { class: 'msg-who' }, C('you')), h('div', { dir: 'auto' }, t.text));
  const based = t.total != null && !t.local && h('div', { class: 'muted small' }, t.filtered ? C('basedSome', { s: t.shown, t: t.total }) : C('basedAll', { t: t.total }));
  const meta = h('div', { class: 'muted small' }, `${fmtDate(t.at)} — ${t.local ? C('localMeta') : C('meta', { m: t.model || '—', v: t.promptVersion || '—' })}`);
  if (!t.ok) {
    return h('div', { class: 'msg msg-bot msg-failed' }, h('div', { class: 'msg-who' }, C('bot')),
      h('div', { class: 'alert alert-warn small' }, h('strong', {}, C('failed')),
        h('div', {}, `${C('failedWhy')}: ${(t.reasons || []).map(reasonText).join('، ')}`), h('div', {}, C('failedHint'))), meta);
  }
  return h('div', { class: 'msg msg-bot' }, h('div', { class: 'msg-who' }, C('bot')),
    t.scope === 'out' && h('div', { class: 'alert alert-info small' }, h('strong', {}, C('outTitle')), t.neededCheck && h('div', {}, C('outCheck', { c: L(NEEDED_CHECKS[t.neededCheck]) }))),
    t.scope === 'readiness' && h('div', { class: 'alert alert-info small' }, C('readiness')),
    h('div', { class: 'msg-text' }, answerBody(t.answer, keyByAlias, openFinding)),
    (t.quotes || []).map((q) => h('div', { class: 'msg-quote' },
      h('div', { class: 'muted small' }, C('quoteFrom'), ' ', keyByAlias.get(q.alias) ? h('button', { class: 'id-chip', onclick: () => openFinding(q.key) }, q.alias) : q.alias),
      h('blockquote', { dir: 'auto' }, q.text))),
    based, meta);
}

export function assistantCard(p, run, rerender, openFinding) {
  const live = isConnected();
  const usage = svc.assistantUsage(p);
  const turns = run.assistant?.turns || [];
  // المعرّف المعروض ← مفتاح الملاحظة (الحساب نفسه الذي استُخدم عند الإرسال)
  const pk = buildAssistantPacket({ project: p, run, followUps: p.followUps, question: '', lang: lang() });
  const keyByAlias = new Map([...pk.byAlias].map(([a, f]) => [a, f.key]));
  const capped = usage.left <= 0;

  const send = async () => {
    if (aiGate(p)) { location.hash = '#settings'; return; } // زائر غير داخل في مشروع حقيقي: لا معاينة توهم بأنها ذكاء اصطناعي
    const q = state.draft.trim();
    if (state.busy || capped) return;
    if (!q) { toast(C('empty'), 'err'); return; }
    if (q.length > MAX_QUESTION) { toast(C('tooLong', { n: MAX_QUESTION }), 'err'); return; }
    if (live) {
      if (!state.confirmed.has(run.id)) {
        const info = buildAssistantPacket({ project: p, run, followUps: p.followUps, question: q, history: turns, lang: lang() });
        if (!(await confirmSend(info))) return;
        state.confirmed.add(run.id);
      }
      if (!(await ensureConsent())) return;
    }
    state.busy = true; rerender();
    try {
      const s = getSettings();
      const provider = live ? proxyAssistantProvider({ url: s.proxyUrl, accessCode: s.accessCode }) : demoAssistantProvider;
      await svc.askAssistant(p.id, run.id, { question: q, provider, lang: lang(), demo: !live }); // الرد بلغة الشاشة المفتوحة
      state.draft = '';
    } catch (e) { toast(C('errors')[e.code] || errorText(e), 'err'); }
    state.busy = false; rerender();
  };

  // آخر رسالة ظاهرة دائمًا: صندوق الرسائل له تمرير خاص، وكان الرد الجديد يختفي أسفله
  const msgs = turns.length > 0 ? h('div', { class: 'msgs' }, turns.map((t) => turnView(t, keyByAlias, openFinding))) : null;
  if (msgs) requestAnimationFrame(() => { msgs.scrollTop = msgs.scrollHeight; });
  return h('div', { class: 'card ctx-card assistant-card' },
    h('div', { class: 'row between wrap' },
      h('div', {},
        h('h3', {}, icon('sparkle', 18), ' ', C('title')),
        h('div', { class: `badge ${live ? 'badge-safe' : 'badge-dev'}` }, badgeText(p, live, C('live'), C('demo')))),
      h('div', { class: `small ${capped ? 'strong' : 'muted'}` }, C('left', { n: usage.left, cap: usage.cap })),
    ),
    h('p', { class: 'muted small' }, C('sub')),
    msgs,
    turns.length > 0 && h('div', { class: 'muted small' }, C('idHint')),
    state.busy && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('sending'))),
    capped
      ? h('div', { class: 'alert alert-warn small' }, h('strong', {}, C('capReached', { cap: usage.cap })), h('div', {}, C('capWhy')))
      : [
        h('div', { class: 'ask-row' },
          h('textarea', { class: 'ask-input', rows: 2, dir: 'auto', maxlength: MAX_QUESTION, placeholder: C('ph'), value: state.draft, disabled: state.busy,
            oninput: (e) => { state.draft = e.target.value; },
            onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } } }),
          aiGate(p) || h('button', { class: 'btn btn-primary', disabled: state.busy, onclick: send }, icon('play', 16), C('send'))),
        turns.length === 0 && h('div', { class: 'row gap wrap small' }, h('span', { class: 'muted' }, C('examples')),
          C('ex').map((x) => h('button', { class: 'chip', onclick: () => { state.draft = x; rerender(); } }, x))),
        h('div', { class: 'muted small' }, C('capWhy')),
      ],
  );
}
