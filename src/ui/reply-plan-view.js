// 0.29.0 شاشة «خطة الرد على المحكّمين»: جدول الطلبات ← اقتراحات الذكاء ← المراجع ← القرار ← Word.
import { h, download, toast } from './dom.js';
import * as svc from './service.js';
import { getLang, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import { aiGate, badgeText } from './ai-gate.js';
import { colorLegend } from './color-legend.js';
import { getSettings, isConnected, ensureConsent, errorText } from './academic-view.js';
import { REQ_TYPES, CERTAINTY, WHO } from '../engine/reply-plan.js';
import { demoPlanProvider, proxyPlanProvider, demoRefsProvider, proxyRefsProvider, SUPPORT } from '../ai/reply-plan.js';
import { vancouver } from '../net/ref-search.js';
import { replyFor, buildPlanLetter, buildPlanReport } from '../report/reply-plan-docs.js';

const S = {
  ar: {
    title: 'خطة الرد على المحكّمين', files: 'المخطوطة: {m} (الإصدار {vm}) · التعليقات: {c} (الإصدار {vc})',
    sum: { rows: 'طلب', confirmed: 'مكان مؤكد', loose: 'مكان يحتاج مراجعتك', author: 'مطلوب منك', conflicts: 'تعارض' },
    honest: 'البرنامج لا يكتب «أضفنا» أو «صححنا» قبل أن يرى التعديل فعلًا في النسخة الجديدة. حتى ذلك الحين الرد بصيغة «سنفعل»، وما يحتاجك بين [أقواس].',
    aiTitle: 'الاقتراحات لكل طلب', aiSub: 'لكل طلب: المطلوب بالعربي، وتعديل مقترح بنص موجود حرفيًا، ورد على المحكّم بلغة البحث مع ترجمة عربية، و«مطلوب منك» عند الحاجة. لا يُستخدم شيء إلا بقبولك.',
    aiRun: 'جهّز الاقتراحات', aiRerun: 'أعد التجهيز', aiBusy: 'جارٍ التجهيز… الدفعة {d} من {t}', aiLive: 'سيُستخدم الذكاء الاصطناعي (Claude أو ChatGPT) عبر خادم Nabil AI', aiDemo: 'معاينة تجريبية — قوالب ثابتة بدون ذكاء اصطناعي',
    aiConfirm: 'سيُرسل إلى الذكاء الاصطناعي عبر خادم Nabil AI: {n} طلبًا من تعليقات المحكّمين وحوالي {p} فقرة من مخطوطتك (≈ {c} حرفًا) في {b} دفعة. لا تُرسل المخطوطة كاملة ولا قائمة المراجع. هذا التشغيل يُحسب تشغيلًا واحدًا من خانة المخطوطة.', send: 'إرسال', cancel: 'إلغاء',
    aiMeta: 'آخر تجهيز: {d} — النموذج: {m} — اجتاز التحقق: {a}، محجوب: {r}',
    filters: { all: 'الكل', author: 'مطلوب منك', ref: 'تحتاج مرجعًا', loose: 'مكان غير مؤكد', open: 'بلا قرار' },
    from: { editor: 'المحرر', reviewer: 'المحكّم {n}', general: 'عام' }, part: 'جزء {k} من {n}',
    original: 'نص التعليق الأصلي', where: 'المكان', noWhere: 'لم يُحدَّد المكان في المخطوطة.',
    explain: 'المطلوب', edit: 'التعديل المقترح', cur: 'الحالي', prop: 'المقترح', reply: 'الرد المقترح على المحكّم', replyDone: 'الرد بعد التحقق من التعديل', tr: 'الترجمة العربية (للفهم فقط، لا تُرسل)', task: 'مطلوب منك', pending: 'ما بين [أقواس] يحتاج إكمالك قبل الإرسال.',
    blocked: 'حجب البرنامج الاقتراح لأنه لم يجتز التحقق', accept: 'اقبل', reject: 'ارفض', later: 'لاحقًا', dec: { accepted: 'مقبول', rejected: 'مرفوض', later: 'مؤجل' },
    conflictsTitle: 'تعارض بين المحكّمين — القرار لك',
    tasksTitle: 'قائمة «مطلوب منك»', tasksNone: 'لا شيء حتى الآن.',
    refTitle: 'المراجع المقترحة', refSub: 'البرنامج لا يقترح مرجعًا من عنده أبدًا. يبحث في PubMed وCrossref بكلمات من الجملة نفسها، ويعرض كل مرشّح بحالتين منفصلتين: «موجود في السجل» و«هل يدعم الجملة؟» (تقييم مبدئي من العنوان والملخص). افتح المرجع واقرأه قبل اعتماده.',
    refRun: 'ابحث عن مراجع ({n} جملة)', refRerun: 'أعد البحث', refBusy: 'جارٍ البحث… {d} من {t}', refNone: 'لا توجد جملة تحتاج مرجعًا في الاقتراحات الحالية.',
    refConfirm: 'سيُرسل: كلمات البحث وحدها ({n} مجموعة) إلى PubMed وCrossref مباشرة من متصفحك، ثم عناوين وملخصات المراجع المرشّحة مع الجمل إلى الذكاء الاصطناعي لتقييم مبدئي. لا تُرسل المخطوطة. ضمن نفس التشغيل.',
    sentence: 'الجملة', found: 'موجود في', support: 'الدعم', choose: 'اعتمد هذا المرجع', unchoose: 'ألغِ الاعتماد', chosen: 'معتمد', open: 'افتح', noCands: 'لم يُعثر على مرشّحين.', srcFail: 'تعذر الوصول إلى {s} — لا يعني عدم وجود مراجع.', refMeta: 'آخر بحث: {d}', supportFail: 'تعذر التقييم المبدئي ({e}). المراجع ظاهرة بلا تقييم.',
    dlPlan: 'خطة الرد للمؤلف (Word)', dlLetter: 'مسودة خطاب الرد بلغة البحث (Word)',
    applyTitle: 'تطبيق المقبول على المخطوطة', applySub: 'ينشئ إصدارًا جديدًا بالتعديلات التي قبلتها فقط: نسخة نظيفة، ونسخة مراجعة ملوّنة، وسجل تغييرات. الطلبات التي تحتاجك والمراجع المعتمدة تُعلَّم في مواضعها ولا تُعدَّل تلقائيًا. بعد التطبيق يتحقق البرنامج أن كل نص مقترح موجود فعلًا في النسخة الجديدة، وعندها فقط يتحول الرد إلى «فعلنا».',
    applyBtn: 'طبّق على المخطوطة', applyBusy: 'جارٍ التطبيق والتحقق…', applyNone: 'اقبل اقتراحًا واحدًا على الأقل أو اعتمد مرجعًا.', applyDone: 'أُنشئ الإصدار {v}: {e} تعديلًا مطبّقًا، {m} موضعًا معلَّمًا، {r} مرجعًا معلَّمًا.',
    applyLast: 'آخر تطبيق: {d} — من الإصدار {a} إلى {b}. ردود تحوّلت إلى «فعلنا» بعد التحقق: {n}.', dlClean: 'النسخة النظيفة', dlReview: 'نسخة المراجعة الملوّنة', dlLog: 'سجل التغييرات', dlMissing: 'الملف غير موجود في هذا المتصفح.',
    verified: 'تحقق: التعديل موجود في النسخة الجديدة', notes: 'ملاحظات النطاق',
    rs: { claims_unverified_action: 'الرد يدّعي تنفيذًا لم يحدث', translation_claims_action: 'الترجمة تدّعي تنفيذًا', number_not_in_sources: 'رقم من خارج المصادر', unknown_table: 'جدول غير موجود', unknown_figure: 'شكل غير موجود', wrong_language: 'لغة الرد غير لغة البحث', author_task_missing: 'مطلوب من المؤلف بلا مهمة واضحة', edit_quote_not_found: 'النص الحالي غير موجود حرفيًا', edit_unit_not_sent: 'موضع التعديل غير مرسل', edit_empty: 'تعديل فارغ', edit_unchanged: 'التعديل لا يغيّر شيئًا', edit_number_not_in_sources: 'رقم جديد في التعديل', edit_missing: 'تعديل ناقص', missing: 'لم يرجع اقتراح', empty: 'رد فارغ', no_explain: 'بلا شرح', bad_action: 'إجراء غير معروف' },
  },
  en: {
    title: 'Reviewer reply plan', files: 'Manuscript: {m} (version {vm}) · Comments: {c} (version {vc})',
    sum: { rows: 'requests', confirmed: 'confirmed location', loose: 'location to check', author: 'needed from you', conflicts: 'conflicts' },
    honest: 'The app never writes “we added” or “we corrected” before it sees the change in the new version. Until then replies say “we will”, and what needs you is in [brackets].',
    aiTitle: 'Suggestions per request', aiSub: 'For each request: what is asked (in your report language), an edit quoting existing text, a reply in the manuscript language with an Arabic translation, and “needed from you” where relevant. Nothing is used until you accept it.',
    aiRun: 'Prepare suggestions', aiRerun: 'Prepare again', aiBusy: 'Preparing… batch {d} of {t}', aiLive: 'AI (Claude or ChatGPT) via the Nabil AI server will be used', aiDemo: 'Demo preview — fixed templates, no AI',
    aiConfirm: 'Will be sent to AI via the Nabil AI server: {n} reviewer request(s) and about {p} paragraph(s) of your manuscript (≈ {c} characters) in {b} batch(es). The whole manuscript and reference list are not sent. This counts as one run of the manuscript slot.', send: 'Send', cancel: 'Cancel',
    aiMeta: 'Last prepared: {d} — model: {m} — passed checks: {a}, withheld: {r}',
    filters: { all: 'All', author: 'Needed from you', ref: 'Needs a reference', loose: 'Unconfirmed location', open: 'Undecided' },
    from: { editor: 'Editor', reviewer: 'Reviewer {n}', general: 'General' }, part: 'part {k} of {n}',
    original: 'Original comment', where: 'Location', noWhere: 'Location in the manuscript not identified.',
    explain: 'What is asked', edit: 'Suggested edit', cur: 'Current', prop: 'Proposed', reply: 'Suggested reply to the reviewer', replyDone: 'Reply after the edit was verified', tr: 'Arabic translation (for understanding only, not sent)', task: 'Needed from you', pending: 'Text in [brackets] needs completing before sending.',
    blocked: 'Suggestion withheld because it failed verification', accept: 'Accept', reject: 'Reject', later: 'Later', dec: { accepted: 'Accepted', rejected: 'Rejected', later: 'Later' },
    conflictsTitle: 'Conflicts between reviewers — your decision',
    tasksTitle: '“Needed from you” list', tasksNone: 'Nothing yet.',
    refTitle: 'Suggested references', refSub: 'The app never proposes a reference by itself. It searches PubMed and Crossref with keywords from the sentence, and shows each candidate with two separate states: “found in the registry” and “does it support the sentence?” (preliminary, from title and abstract). Open and read it before approving.',
    refRun: 'Search references ({n} sentence(s))', refRerun: 'Search again', refBusy: 'Searching… {d} of {t}', refNone: 'No sentence needing a reference in the current suggestions.',
    refConfirm: 'Will be sent: only the search keywords ({n} set(s)) to PubMed and Crossref directly from your browser, then the candidates’ titles and abstracts with the sentences to AI for a preliminary judgement. The manuscript is not sent. Same run.',
    sentence: 'Sentence', found: 'Found in', support: 'Support', choose: 'Approve this reference', unchoose: 'Remove approval', chosen: 'Approved', open: 'Open', noCands: 'No candidates found.', srcFail: 'Could not reach {s} — this does not mean there are no references.', refMeta: 'Last search: {d}', supportFail: 'Preliminary judgement failed ({e}). References shown without it.',
    dlPlan: 'Reply plan for the author (Word)', dlLetter: 'Draft response letter in manuscript language (Word)',
    applyTitle: 'Apply accepted items to the manuscript', applySub: 'Creates a new version with only what you accepted: a clean copy, a colour-coded review copy and a change log. Requests that need you and approved references are marked, not edited. After applying, the app checks each proposed text is really in the new version; only then does the reply switch to “we have”.',
    applyBtn: 'Apply to manuscript', applyBusy: 'Applying and verifying…', applyNone: 'Accept at least one suggestion or approve a reference.', applyDone: 'Version {v} created: {e} edit(s) applied, {m} location(s) marked, {r} reference(s) marked.',
    applyLast: 'Last applied: {d} — version {a} to {b}. Replies switched to “we have” after verification: {n}.', dlClean: 'Clean copy', dlReview: 'Colour-coded review copy', dlLog: 'Change log', dlMissing: 'File not found in this browser.',
    verified: 'Verified: the edit is in the new version', notes: 'Scope notes',
    rs: { claims_unverified_action: 'reply claims an action not yet done', translation_claims_action: 'translation claims an action', number_not_in_sources: 'number not in sources', unknown_table: 'table not in manuscript', unknown_figure: 'figure not in manuscript', wrong_language: 'reply not in manuscript language', author_task_missing: 'author task missing', edit_quote_not_found: 'current text not found verbatim', edit_unit_not_sent: 'edit location not sent', edit_empty: 'empty edit', edit_unchanged: 'edit changes nothing', edit_number_not_in_sources: 'new number in edit', edit_missing: 'edit missing', missing: 'no suggestion returned', empty: 'empty reply', no_explain: 'no explanation', bad_action: 'unknown action' },
  },
};
const C = (k, v) => { let s = (S[getLang()] || S.ar)[k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };
const L = (o) => (o ? o[getLang()] || o.ar : '');
const reasonText = (r) => { const [k, x] = r.split(':'); const rs = C('rs'); return rs[k] ? `${rs[k]}${x ? ` (${x})` : ''}` : r; };
const fromText = (r) => (r.group.type === 'editor' ? C('from').editor : r.group.type === 'reviewer' ? C('from').reviewer.replace('{n}', r.group.n) : C('from').general);
const ui = { filter: 'all', busy: false, prog: null, refBusy: false, refProg: null, applyBusy: false, openOrig: new Set() };

function confirmBox(title, text) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' }, h('h2', {}, icon('shield', 22), ' ', title), h('p', {}, text),
        h('div', { class: 'guide-actions' }, h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('send')), h('button', { class: 'btn', onclick: () => close(false) }, C('cancel')))));
    document.body.appendChild(ov);
  });
}

export function replyPlanView(p, run, rerender = () => {}) {
  if (run.options.path !== 'replyplan' || !run.replyPlan) return null;
  const rp = run.replyPlan; const drafts = rp.drafts || {}; const dec = rp.decisions || {};
  const live = isConnected();
  const m = run.files.find((f) => f.role === 'manuscript'); const c = run.files.find((f) => f.role === 'comments');
  const isAuthor = (r) => (drafts[r.id]?.ok ? drafts[r.id].action === 'author' || !!drafts[r.id].authorTask : r.who === 'author');
  const count = { rows: rp.rows.length, confirmed: rp.rows.filter((r) => r.certainty === 'confirmed').length, loose: rp.rows.filter((r) => r.certainty !== 'confirmed').length, author: rp.rows.filter(isAuthor).length, conflicts: rp.conflicts.length };
  const match = (r) => ({ all: true, author: isAuthor(r), ref: !!drafts[r.id]?.citationNeed || r.type === 'reference', loose: r.certainty !== 'confirmed', open: !dec[r.id] }[ui.filter]);

  const runAi = async () => {
    if (ui.busy) return;
    if (live) {
      const pv = await svc.replyPlanPreview(p.id, run.id);
      if (!(await confirmBox(C('aiTitle'), C('aiConfirm', { n: pv.items, p: pv.paragraphs, c: pv.chars, b: pv.batches })))) return;
      if (!(await ensureConsent())) return;
    }
    ui.busy = true; ui.prog = { done: 0, total: 1 }; rerender();
    try {
      const st = getSettings();
      const provider = live ? proxyPlanProvider({ url: st.proxyUrl, accessCode: st.accessCode }) : demoPlanProvider;
      await svc.draftReplyPlanFor(p.id, run.id, { provider, lang: getLang(), demo: !live, onProgress: (x) => { ui.prog = x; rerender(); } });
    } catch (e) { toast(errorText(e), 'err'); }
    ui.busy = false; rerender();
  };
  const runRefs = async () => {
    if (ui.refBusy) return;
    const n = svc.refRows(run).length;
    if (!n) { toast(C('refNone'), 'err'); return; }
    if (live) { if (!(await confirmBox(C('refTitle'), C('refConfirm', { n })))) return; if (!(await ensureConsent())) return; }
    ui.refBusy = true; ui.refProg = { done: 0, total: n }; rerender();
    try {
      const st = getSettings();
      const provider = live ? proxyRefsProvider({ url: st.proxyUrl, accessCode: st.accessCode }) : demoRefsProvider;
      await svc.findReferencesFor(p.id, run.id, { provider, lang: getLang(), onProgress: (x) => { ui.refProg = x; rerender(); } });
    } catch (e) { toast(errorText(e), 'err'); }
    ui.refBusy = false; rerender();
  };
  const decide = async (id, d) => { await svc.setReplyPlanDecision(run.id, id, dec[id] === d ? null : d); rerender(); };
  const choose = async (rowId, cid) => { await svc.chooseReference(run.id, rowId, cid); rerender(); };
  const meta = rp.draftsMeta;

  return h('div', { class: 'rp' },
    h('div', { class: 'card' },
      h('h2', {}, icon('reply', 20), ' ', C('title')),
      h('div', { class: 'muted small', dir: 'auto' }, C('files', { m: m.fileName, vm: m.version, c: c.fileName, vc: c.version })),
      h('div', { class: 'cmp-stats' }, Object.entries(count).map(([k, v]) => h('span', { class: `chip ${k === 'author' && v ? 'st-needs_author_data' : k === 'loose' && v ? 'st-needs_verification' : k === 'conflicts' && v ? 'st-pending_edit' : ''}` }, `${v} ${C('sum')[k]}`))),
      h('p', { class: 'muted small' }, C('honest')),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn btn-primary', onclick: async () => { await download(await buildPlanReport({ project: p, run: await svc.db.get('runs', run.id), lang: getLang(), blob: true }), `NabilAI-reply-plan-${new Date(run.createdAt).toISOString().slice(0, 10)}-${getLang()}.docx`); } }, icon('report', 18), C('dlPlan')),
        meta && h('button', { class: 'btn', onclick: async () => { await download(await buildPlanLetter({ project: p, run: await svc.db.get('runs', run.id), blob: true }), `NabilAI-response-letter-draft-${new Date(run.createdAt).toISOString().slice(0, 10)}-${rp.language}.docx`); } }, icon('report', 18), C('dlLetter')),
      ),
    ),
    // الذكاء
    h('div', { class: 'card' },
      h('div', { class: 'row between wrap' },
        h('div', {}, h('h3', {}, icon('sparkle', 18), ' ', C('aiTitle')), h('span', { class: `badge ${live ? 'badge-safe' : 'badge-dev'}` }, badgeText(p, live, C('aiLive'), C('aiDemo')))),
        aiGate(p) || h('button', { class: 'btn btn-accent', disabled: ui.busy, onclick: runAi }, icon('play', 16), meta ? C('aiRerun') : C('aiRun'))),
      h('p', { class: 'muted small' }, C('aiSub')),
      ui.busy && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('aiBusy', { d: (ui.prog?.done || 0) + 1, t: ui.prog?.total || 1 }))),
      meta && h('div', { class: 'muted small' }, C('aiMeta', { d: fmtDate(meta.at), m: meta.model || '—', a: meta.accepted, r: meta.rejected })),
      meta?.demo && h('div', { class: 'alert alert-dev small' }, C('aiDemo')),
    ),
    rp.conflicts.length > 0 && h('div', { class: 'alert alert-warn' }, h('strong', {}, C('conflictsTitle')), rp.conflicts.map((x) => h('div', { class: 'small' }, `${x.a} ↔ ${x.b}: ${L(x.note)}`))),
    h('div', { class: 'chips' }, Object.entries(C('filters')).map(([k, l]) => h('button', { class: `chip ${ui.filter === k ? 'on' : ''}`, onclick: () => { ui.filter = k; rerender(); } }, l))),
    h('div', { class: 'rp-rows' }, rp.rows.filter(match).map((r) => rowCard(p, run, r, { decide, choose }))),
    tasksBlock(run, isAuthor),
    meta && refsBlock(p, run, runRefs),
    meta && applyBlock(p, run, rerender),
    h('details', { class: 'card' }, h('summary', {}, C('notes')), (rp.coverage || []).map((n) => h('div', { class: 'small muted' }, `• ${L(n)}`))),
  );
}

function rowCard(p, run, r, { decide, choose }) {
  const rp = run.replyPlan; const d = rp.drafts?.[r.id]; const decision = rp.decisions?.[r.id];
  const ref = rp.refs?.[r.id];
  const x = d?.ok ? replyFor(rp, r.id) : null;
  return h('div', { class: `card rp-row ${decision || ''}`, id: `rp-${r.id.replace(/[^A-Za-z0-9_-]/g, '_')}` },
    h('div', { class: 'row gap wrap' },
      h('strong', { dir: 'ltr' }, r.id), h('span', { class: 'muted small' }, fromText(r)), r.parts > 1 && h('span', { class: 'muted small' }, C('part', { k: r.part, n: r.parts })),
      h('span', { class: 'chip' }, L(REQ_TYPES[r.type])),
      h('span', { class: `chip ${(d?.ok ? d.action === 'author' : r.who === 'author') ? 'st-needs_author_data' : ''}` }, L(WHO[d?.ok ? (d.action === 'author' ? 'author' : 'app') : r.who])),
      h('span', { class: `chip cert-${r.certainty}` }, L(CERTAINTY[r.certainty])),
      r.conflict && h('span', { class: 'chip st-pending_edit' }, r.conflict),
      decision && h('span', { class: `chip ${decision === 'accepted' ? 'st-verified_edit' : ''}` }, C('dec')[decision]),
    ),
    h('p', { class: 'rp-req', dir: 'auto' }, r.text),
    (r.parts > 1 || r.intro) && h('details', { class: 'small' }, h('summary', {}, C('original')), h('div', { dir: 'auto', class: 'muted' }, r.comment)),
    h('div', { class: 'label' }, C('where')),
    r.location ? [h('div', { class: 'small' }, L(r.location.label)), h('blockquote', { dir: 'auto', class: 'small' }, r.location.excerpt)] : h('div', { class: 'small muted' }, C('noWhere')),
    (r.notes || []).map((n) => h('div', { class: 'small warn' }, L(n))),
    d && !d.ok && h('div', { class: 'alert alert-err small' }, `${C('blocked')}: ${d.reasons.map(reasonText).join('، ')}`),
    d?.ok && [
      h('div', { class: 'label' }, C('explain')), h('div', { dir: 'auto' }, d.explain),
      d.edit && [h('div', { class: 'label' }, C('edit'), ' — ', h('span', { class: 'muted' }, d.edit.label)),
        h('div', { class: 'edit-pair' }, h('div', {}, h('div', { class: 'muted small' }, C('cur')), h('blockquote', { dir: 'auto' }, d.edit.current)), h('div', {}, h('div', { class: 'muted small' }, C('prop')), h('blockquote', { dir: 'auto', class: 'prop' }, d.edit.proposed)))],
      h('div', { class: 'label' }, x.done ? C('replyDone') : C('reply')), h('blockquote', { dir: 'auto', class: x.done ? 'prop' : '' }, x.text),
      x.done && h('div', { class: 'small ok' }, icon('check', 14), ' ', C('verified')),
      /\[[^\]]+\]/.test(x.text) && h('div', { class: 'small warn' }, C('pending')),
      x.translation && [h('div', { class: 'label muted' }, C('tr')), h('div', { dir: 'rtl', class: 'small muted rp-tr' }, x.translation)],
      d.authorTask && h('div', { class: 'alert alert-warn small' }, h('strong', {}, `${C('task')}: `), d.authorTask),
      d.citationNeed && refList(r, d, ref, choose),
      h('div', { class: 'row gap' },
        h('button', { class: `btn btn-sm ${decision === 'accepted' ? 'btn-primary' : ''}`, onclick: () => decide(r.id, 'accepted') }, C('accept')),
        h('button', { class: `btn btn-sm ${decision === 'later' ? 'btn-primary' : ''}`, onclick: () => decide(r.id, 'later') }, C('later')),
        h('button', { class: `btn btn-sm ${decision === 'rejected' ? 'btn-primary' : ''}`, onclick: () => decide(r.id, 'rejected') }, C('reject'))),
    ],
  );
}

function refList(r, d, ref, choose) {
  return h('div', { class: 'rp-refs' },
    h('div', { class: 'label' }, icon('book', 14), ' ', C('refTitle')),
    h('div', { class: 'small' }, `${C('sentence')}: `, h('q', { dir: 'auto' }, d.citationNeed.sentence)),
    !ref ? null : [
      ref.sources.filter((s) => s.status !== 'ok').map((s) => h('div', { class: 'small warn' }, C('srcFail', { s: s.name }))),
      !ref.candidates.length && h('div', { class: 'small muted' }, C('noCands')),
      ref.candidates.map((c) => {
        const s = ref.support?.[c.cid] || { verdict: 'unclear' };
        const url = c.doi ? `https://doi.org/${encodeURI(c.doi)}` : c.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(c.pmid)}/` : null;
        const on = ref.chosen === c.cid;
        return h('div', { class: `rp-cand ${on ? 'on' : ''}` },
          h('div', { dir: 'ltr', class: 'small' }, h('strong', {}, `${c.cid} `), vancouver(c)),
          h('div', { class: 'row gap wrap small' },
            h('span', { class: 'chip st-verified_edit' }, `${C('found')}: ${c.sources.map((x) => (x === 'pubmed' ? 'PubMed' : 'Crossref')).join(' + ')} ✓`),
            h('span', { class: `chip sup-${s.verdict}` }, `${C('support')}: ${L(SUPPORT[s.verdict])}`),
            url && h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, C('open'))),
          s.why && h('div', { class: 'small muted', dir: 'auto' }, s.why),
          s.quote && h('blockquote', { class: 'small', dir: 'ltr' }, s.quote),
          h('button', { class: `btn btn-sm ${on ? '' : 'btn-primary'}`, onclick: () => choose(r.id, on ? null : c.cid) }, on ? C('unchoose') : C('choose')));
      }),
    ]);
}

function tasksBlock(run, isAuthor) {
  const rp = run.replyPlan; const d = rp.drafts || {};
  const rows = rp.rows.filter(isAuthor);
  return h('div', { class: 'card' },
    h('h3', {}, icon('user', 18), ' ', C('tasksTitle'), ` (${rows.length})`),
    !rows.length ? h('div', { class: 'muted small' }, C('tasksNone'))
      : h('ul', { class: 'rp-tasks' }, rows.map((r) => h('li', {}, h('a', { href: `#`, onclick: (e) => { e.preventDefault(); document.getElementById(`rp-${r.id.replace(/[^A-Za-z0-9_-]/g, '_')}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, r.id), ' — ', h('span', { dir: 'auto' }, d[r.id]?.ok && d[r.id].authorTask ? d[r.id].authorTask : `${L(REQ_TYPES[r.type])}: ${r.text}`)))),
    rp.conflicts.length > 0 && h('div', { class: 'small warn' }, rp.conflicts.map((x) => `${x.a} ↔ ${x.b}`).join(' · ')),
  );
}

function refsBlock(p, run, runRefs) {
  const n = svc.refRows(run).length; const meta = run.replyPlan.refsMeta;
  return h('div', { class: 'card' },
    h('div', { class: 'row between wrap' },
      h('h3', {}, icon('book', 18), ' ', C('refTitle')),
      n ? (aiGate(p) || h('button', { class: 'btn btn-accent', disabled: ui.refBusy, onclick: runRefs }, icon('search', 16), meta ? C('refRerun') : C('refRun', { n }))) : null),
    h('p', { class: 'muted small' }, C('refSub')),
    !n && h('div', { class: 'small muted' }, C('refNone')),
    ui.refBusy && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('refBusy', { d: (ui.refProg?.done || 0) + 1, t: ui.refProg?.total || 1 }))),
    meta && h('div', { class: 'muted small' }, C('refMeta', { d: fmtDate(meta.at) })),
    meta?.error && h('div', { class: 'small warn' }, C('supportFail', { e: meta.error })),
  );
}

function applyBlock(p, run, rerender) {
  const rp = run.replyPlan; const applied = rp.applied;
  const accepted = Object.entries(rp.decisions || {}).filter(([id, v]) => v === 'accepted' && rp.drafts?.[id]?.ok).length + Object.values(rp.refs || {}).filter((x) => x.chosen).length;
  const go = async () => {
    if (ui.applyBusy) return;
    if (!accepted) { toast(C('applyNone'), 'err'); return; }
    ui.applyBusy = true; rerender();
    try { const r = await svc.prepareFromReplyPlan(p.id, run.id, p.reportLang || getLang()); toast(C('applyDone', { v: r.newVersion, e: r.counts.edits, m: r.counts.marks, r: r.counts.refs }), 'ok'); }
    catch (e) { toast(getLang() === 'ar' && e.messageAr ? e.messageAr : e.message, 'err'); }
    ui.applyBusy = false; rerender();
  };
  return h('div', { class: 'card sub' },
    h('div', { class: 'row between wrap' }, h('h3', {}, icon('report', 18), ' ', C('applyTitle')), h('button', { class: 'btn btn-primary', disabled: ui.applyBusy || !accepted, onclick: go }, icon('play', 16), C('applyBtn'))),
    h('p', { class: 'muted small' }, C('applySub')),
    colorLegend(),
    ui.applyBusy && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('applyBusy'))),
    !accepted && !ui.applyBusy && h('div', { class: 'small muted' }, C('applyNone')),
    applied && h('div', { class: 'small' },
      h('div', {}, C('applyLast', { d: fmtDate(applied.at), a: applied.baseVersion, b: applied.newVersion, n: Object.values(applied.done || {}).filter(Boolean).length })),
      h('div', { class: 'row gap wrap' }, [['review', 'btn btn-primary'], ['clean', 'btn'], ['log', 'btn']].map(([k, cls]) =>
        h('button', { class: cls, onclick: async () => { const f = await svc.appliedBlob(p.id, applied, k); if (!f) { toast(C('dlMissing'), 'err'); return; } await download(f.blob, f.name); } }, icon('report', 16), C(k === 'review' ? 'dlReview' : k === 'clean' ? 'dlClean' : 'dlLog'))))),
  );
}
