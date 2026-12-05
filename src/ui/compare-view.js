// المرحلة 4: بطاقة مقارنة النسخ وجدول متابعة التعليقات وتنزيل خطاب الرد.
import { h, download, toast } from './dom.js';
import * as svc from './service.js';
import { getLang, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import { aiGate, aiGateNote } from './ai-gate.js';
import { colorLegend } from './color-legend.js';
import { STATUS } from '../engine/model.js';
import { getSettings, isConnected, ensureConsent, errorText } from './academic-view.js';
import { demoReplyProvider, proxyReplyProvider } from '../ai/replies.js';

const S = {
  ar: {
    title: 'مقارنة النسخ والرد على المحكّمين', versions: 'الأصلية: {a} (الإصدار {va}) ← المعدلة: {b} (الإصدار {vb})',
    stats: { unchanged: 'فقرات دون تغيير', modified: 'معدلة', added: 'مضافة', removed: 'محذوفة' }, dropped: 'سقط من المعدلة: الشكل {f}', droppedT: 'سقط من المعدلة: الجدول {t}', pick: 'قارن الإصدار', with: 'بالإصدار', rerun: 'أعد المقارنة', same: 'اختر إصدارين مختلفين.',
    table: 'جدول المتابعة', id: 'المعرّف', comment: 'التعليق', reply: 'الرد', status: 'الحالة', location: 'الموضع في المعدلة', noReply: '— لا يوجد رد —', none: '—',
    letter: 'تنزيل مسودة خطاب الرد + جدول المتابعة (Word)', letterLang: 'لغة العناوين في الخطاب',
    notReady: 'خطاب الرد ليس جاهزًا للإرسال: {n} بند يحتاج تعديلًا أو قرارًا أو تحققًا. سيظهر مظللًا بالأصفر في الملف.', ready: 'كل البنود متحقق منها أو ردود مبررة؛ تبقى الصياغة النهائية لاعتماد المؤلفين.',
    honest: 'البرنامج لا يكتب «أضفنا» أو «صححنا» نيابة عنك. يُنقل ردك كما كتبته، ويُنبَّه على ما لم يظهر في النسخة المعدلة.',
    applyTitle: 'تطبيق الردود المقبولة على المخطوطة',
    applySub: 'ينشئ إصدارًا جديدًا من المخطوطة بالتعديلات التي قبلتها فقط: نسخة نظيفة، ونسخة مراجعة ملوّنة (أخضر مشطوب = محذوف، أحمر = جديد أو معدّل، أزرق = يحتاج قرارك)، وسجل تغييرات. المسودة التي لا تحمل نصًا بديلًا تُعلَّم في نسخة المراجعة ولا تُعدَّل تلقائيًا.',
    applyBtn: 'طبّق على المخطوطة', applyBusy: 'جارٍ التطبيق وإعادة القراءة…',
    applyNone: 'اقبل مسودة واحدة على الأقل قبل التطبيق.',
    applyDone: 'أُنشئ الإصدار {v}: {e} تعديلًا مطبّقًا، {m} موضعًا معلَّمًا لقرارك.',
    applyLast: 'آخر تطبيق: {d} — من الإصدار {a} إلى {b}: {e} تعديلًا، {m} موضعًا معلَّمًا.',
    dlClean: 'النسخة النظيفة (Word)', dlReview: 'نسخة المراجعة الملوّنة (Word)', dlLog: 'سجل التغييرات (Word)', dlMissing: 'الملف غير موجود في هذا المتصفح.',
    applyVerify: 'التحقق بعد التطبيق: {s}', applyPass: 'اجتاز كل الفحوص', applyFail: 'لم يجتز: {x}',
    dTitle: 'مسودات الردود المقترحة', dSub: 'لكل تعليق: رد مهني مقترح، واقتراح تعديل في المخطوطة إن أمكن، وسؤال لك عند نقص البيانات. لا يُستخدم أي اقتراح إلا بعد قبولك. البرنامج يحجب أي مسودة تدّعي تنفيذ تعديل غير موجود أو تذكر رقمًا أو شكلًا من خارج المصادر.',
    dLang: 'لغة الردود', dAuto: 'تلقائي (لغة التعليقات)', dRun: 'اقترح ردودًا', dRerun: 'أعد الاقتراح', dBusy: 'جارٍ إعداد المسودات… قد يستغرق دقيقة.', dDemo: 'معاينة تجريبية — قوالب ثابتة بدون ذكاء اصطناعي', dLive: 'سيُستخدم الذكاء الاصطناعي (Claude أو ChatGPT) عبر خادم Nabil AI',
    dMeta: 'آخر اقتراح: {d} — النموذج: {m} — مقبولة برمجيًا: {a}، محجوبة: {r}', dReply: 'الرد المقترح', dEdit: 'اقتراح تعديل المخطوطة', dCur: 'الحالي', dProp: 'المقترح', dQ: 'سؤال للمؤلف',
    dAccept: 'استخدم هذا الرد', dReject: 'ارفض', dAccepted: 'مقبول — سيُستخدم في الخطاب', dRejected: 'مرفوض', dBlocked: 'محجوبة', dPlace: 'فيها خانات بين [ ] تحتاج إكمالك قبل الإرسال.',
    dConfirm: 'سيُرسل إلى Claude عبر خادم Nabil AI: {n} تعليقًا مع ردودك ونحو {p} فقرة ذات صلة من النسخة المعدلة (≈ {c} حرف). لا تُرسل المراجع ولا الملفات كاملة.', dSend: 'أرسل', dCancel: 'إلغاء',
    rs: { claims_unverified_action: 'تدّعي تنفيذ تعديل غير موجود في النسخة المعدلة', number_not_in_sources: 'رقم غير موجود في المصادر', unknown_figure: 'شكل غير موجود', unknown_table: 'جدول غير موجود', edit_unit_not_sent: 'موضع تعديل لم يُرسل', edit_quote_not_found: 'النص الحالي غير موجود حرفيًا', edit_empty: 'تعديل فارغ', edit_number_not_in_sources: 'رقم جديد في التعديل', empty: 'فارغة', missing: 'لم يرجع المزود مسودة', wrong_language: 'بلغة غير المطلوبة' },
  },
  en: {
    title: 'Version comparison & reviewer response', versions: 'Original: {a} (version {va}) → Revised: {b} (version {vb})',
    stats: { unchanged: 'paragraphs unchanged', modified: 'modified', added: 'added', removed: 'removed' }, dropped: 'Missing in revised: Figure {f}', droppedT: 'Missing in revised: Table {t}', pick: 'Compare version', with: 'with version', rerun: 'Re-run comparison', same: 'Choose two different versions.',
    table: 'Tracking table', id: 'ID', comment: 'Comment', reply: 'Reply', status: 'Status', location: 'Location in revised', noReply: '— no reply —', none: '—',
    letter: 'Download draft response letter + tracking table (Word)', letterLang: 'Letter heading language',
    notReady: 'The response letter is not ready to send: {n} item(s) need a change, decision or verification. They are highlighted in yellow in the file.', ready: 'All items are verified or justified replies; final wording still needs the authors’ approval.',
    honest: 'The app never writes “we added” or “we corrected” for you. Your reply is copied as written, with a warning where the change is not found in the revised version.',
    applyTitle: 'Apply accepted replies to the manuscript',
    applySub: 'Creates a new manuscript version with only the edits you accepted: a clean copy, a colour-marked review copy (green struck-through = deleted, red = new or changed, blue = needs your decision), and a change log. A draft with no replacement text is marked in the review copy and never edited automatically.',
    applyBtn: 'Apply to the manuscript', applyBusy: 'Applying and re-reading…',
    applyNone: 'Accept at least one draft before applying.',
    applyDone: 'Version {v} created: {e} edit(s) applied, {m} location(s) marked for your decision.',
    applyLast: 'Last applied: {d} — from version {a} to {b}: {e} edit(s), {m} marked location(s).',
    dlClean: 'Clean copy (Word)', dlReview: 'Review copy, colour-marked (Word)', dlLog: 'Change log (Word)', dlMissing: 'File not found in this browser.',
    applyVerify: 'Post-apply verification: {s}', applyPass: 'all checks passed', applyFail: 'did not pass: {x}',
    dTitle: 'Suggested reply drafts', dSub: 'For each comment: a suggested professional reply, a manuscript edit where possible, and a question for you when data is missing. Nothing is used until you accept it. Drafts that claim a change not in the revised version, or cite a number, figure or table not in the sources, are withheld.',
    dLang: 'Reply language', dAuto: 'Auto (comments’ language)', dRun: 'Suggest replies', dRerun: 'Suggest again', dBusy: 'Preparing drafts… this may take a minute.', dDemo: 'Demo preview — fixed templates, no AI', dLive: 'AI (Claude or ChatGPT) will be used via the Nabil AI server',
    dMeta: 'Last run: {d} — model: {m} — passed checks: {a}, withheld: {r}', dReply: 'Suggested reply', dEdit: 'Suggested manuscript edit', dCur: 'Current', dProp: 'Proposed', dQ: 'Question for the author',
    dAccept: 'Use this reply', dReject: 'Reject', dAccepted: 'Accepted — will be used in the letter', dRejected: 'Rejected', dBlocked: 'Withheld', dPlace: 'Contains [ ] placeholders you must complete before sending.',
    dConfirm: 'Will be sent to Claude via the Nabil AI server: {n} comment(s) with your replies and about {p} related paragraph(s) from the revised version (≈ {c} characters). References and whole files are not sent.', dSend: 'Send', dCancel: 'Cancel',
    rs: { claims_unverified_action: 'claims a change not found in the revised version', number_not_in_sources: 'number not in the sources', unknown_figure: 'unknown figure', unknown_table: 'unknown table', edit_unit_not_sent: 'edit location not sent', edit_quote_not_found: 'current text not found verbatim', edit_empty: 'empty edit', edit_number_not_in_sources: 'new number in edit', empty: 'empty', missing: 'no draft returned', wrong_language: 'wrong language' },
  },
};
const C = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };
const cut = (s, n) => (s && s.length > n ? `${s.slice(0, n)}…` : s);

export function compareView(p, run, rerender = () => {}, onRun = null) {
  if (run.options.path !== 'compare' || !run.compare) return null;
  const lang = getLang();
  const cmp = run.compare; const sm = cmp.summary;
  const open = cmp.rows.filter((r) => !['verified_edit', 'justified_reply'].includes(r.status) || !r.response).length;
  let letterLang = /[؀-ۿ]/.test(cmp.rows.map((r) => r.comment).join(' ')) ? 'ar' : 'en';
  return h('div', { class: 'card' },
    h('h3', {}, icon('report', 18), ' ', C('title')),
    h('div', { class: 'muted small', dir: 'auto' }, C('versions', { a: cmp.versions.a.name, va: cmp.versions.a.version, b: cmp.versions.b.name, vb: cmp.versions.b.version })),
    (p.files.manuscript || []).length > 2 && (() => {
      let va = cmp.versions.a.version; let vb = cmp.versions.b.version;
      const opts = (cur) => p.files.manuscript.map((f) => h('option', { value: f.version, selected: f.version === cur }, `v${f.version} — ${f.name}`));
      return h('div', { class: 'row gap wrap small' },
        C('pick'), h('select', { onchange: (e) => { va = Number(e.target.value); } }, opts(va)),
        C('with'), h('select', { onchange: (e) => { vb = Number(e.target.value); } }, opts(vb)),
        h('button', { class: 'btn btn-sm', onclick: async () => {
          if (va === vb) { toast(C('same'), 'err'); return; }
          try { const r = await svc.runCompareProject(p.id, { a: va, b: vb }); if (onRun) onRun(r); rerender(); } catch (e) { toast(getLang() === 'ar' && e.messageAr ? e.messageAr : e.message, 'err'); }
        } }, C('rerun')));
    })(),
    h('div', { class: 'cmp-stats' },
      ['unchanged', 'modified', 'added', 'removed'].map((k) => h('span', { class: 'chip' }, `${sm[k]} ${C('stats')[k]}`)),
      sm.droppedFigures.length > 0 && h('span', { class: 'chip st-pending_edit' }, C('dropped', { f: sm.droppedFigures.join(', ') })),
      sm.droppedTables.length > 0 && h('span', { class: 'chip st-pending_edit' }, C('droppedT', { t: sm.droppedTables.join(', ') })),
    ),
    h('div', { class: `alert ${open ? 'alert-warn' : 'alert-info'} small` }, open ? C('notReady', { n: open }) : C('ready')),
    h('p', { class: 'muted small' }, C('honest')),
    h('div', { class: 'row gap wrap' },
      h('select', { 'aria-label': C('letterLang'), onchange: (e) => { letterLang = e.target.value; } },
        h('option', { value: 'en', selected: letterLang === 'en' }, 'English'), h('option', { value: 'ar', selected: letterLang === 'ar' }, 'العربية')),
      h('button', { class: 'btn btn-primary', onclick: async () => {
        const { buildResponseLetter } = await import('../report/response-letter.js');
        const blob = await buildResponseLetter({ project: p, run, lang: letterLang, blob: true });
        await download(blob, `NabilAI-response-letter-${new Date(run.createdAt).toISOString().slice(0, 10)}-${letterLang}.docx`);
      } }, icon('report', 18), C('letter')),
    ),
    h('h4', {}, C('table')),
    h('div', { style: 'overflow-x:auto' }, h('table', { class: 'track-table' },
      h('thead', {}, h('tr', {}, [C('id'), C('comment'), C('reply'), C('status'), C('location')].map((x) => h('th', {}, x)))),
      h('tbody', {}, cmp.rows.map((r) => h('tr', {},
        h('td', { dir: 'ltr' }, r.id),
        h('td', { class: 'cmt', dir: 'auto' }, cut(r.comment, 180)),
        h('td', { class: 'cmt', dir: 'auto' }, (() => { const d = cmp.drafts?.[r.id]; const txt = d?.ok && d.decision === 'accepted' ? d.reply : r.response; return txt ? [cut(txt, 160), d?.ok && d.decision === 'accepted' ? h('span', { class: 'chip chip-ai' }, '✨') : null] : h('span', { class: 'muted' }, C('noReply')); })()),
        h('td', {}, h('span', { class: `chip st-${r.status}` }, STATUS[r.status]?.[lang] || r.status)),
        h('td', { class: 'small' }, r.location ? (r.location.label[lang] || r.location.label.en) : C('none')),
      ))),
    )),
    draftsSection(p, run, rerender),
  );
}

const dBusy = { on: false };
const dLang = { v: 'auto' };
const reasonText = (r) => { const [k, x] = r.split(':'); const rs = C('rs'); return rs[k] ? `${rs[k]}${x ? ` (${x})` : ''}` : r; };

function confirmBox(text) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' }, h('h2', {}, icon('shield', 22), ' ', C('dTitle')), h('p', {}, text),
        h('div', { class: 'guide-actions' }, h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('dSend')), h('button', { class: 'btn', onclick: () => close(false) }, C('dCancel')))));
    document.body.appendChild(ov);
  });
}

function draftsSection(p, run, rerender) {
  const cmp = run.compare; const live = isConnected(); const meta = cmp.draftsMeta; const drafts = cmp.drafts || {};
  const go = async () => {
    if (dBusy.on) return;
    if (live) {
      const pv = await svc.replyPreview(p.id, run.id);
      if (!(await confirmBox(C('dConfirm', { n: pv.items, p: pv.paragraphs, c: pv.chars })))) return;
      if (!(await ensureConsent())) return;
    }
    dBusy.on = true; rerender();
    try {
      const st = getSettings();
      const provider = live ? proxyReplyProvider({ url: st.proxyUrl, accessCode: st.accessCode }) : demoReplyProvider;
      await svc.draftRepliesFor(p.id, run.id, { provider, lang: getLang(), demo: !live, replyLang: dLang.v });
    } catch (e) { toast(errorText(e), 'err'); }
    dBusy.on = false; rerender();
  };
  const decide = async (id, d) => { await svc.setDraftDecision(run.id, id, d); rerender(); };
  return h('div', { class: 'drafts' },
    h('div', { class: 'row between wrap' },
      h('div', {}, h('h4', {}, icon('sparkle', 16), ' ', C('dTitle')), h('span', { class: `badge ${live ? 'badge-safe' : 'badge-dev'}` }, live ? C('dLive') : C('dDemo'))),
      h('div', { class: 'row gap' },
        h('select', { 'aria-label': C('dLang'), onchange: (e) => { dLang.v = e.target.value; } },
          [['auto', C('dAuto')], ['en', 'English'], ['ar', 'العربية']].map(([v, l]) => h('option', { value: v, selected: dLang.v === v }, `${C('dLang')}: ${l}`))),
        aiGate(p) || h('button', { class: 'btn btn-accent', disabled: dBusy.on, onclick: go }, icon('play', 16), meta ? C('dRerun') : C('dRun'))),
    ),
    h('p', { class: 'muted small' }, C('dSub')),
    dBusy.on && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('dBusy'))),
    meta && h('div', { class: 'muted small' }, C('dMeta', { d: fmtDate(meta.at), m: meta.model || '—', a: meta.accepted, r: meta.rejected })),
    meta?.demo && h('div', { class: 'alert alert-dev small' }, C('dDemo')),
    meta && cmp.rows.filter((r) => drafts[r.id]).map((r) => {
      const d = drafts[r.id];
      return h('div', { class: `draft ${d.decision}` },
        h('div', { class: 'row gap wrap' }, h('strong', { dir: 'ltr' }, r.id), h('span', { class: `chip st-${r.status}` }, STATUS[r.status]?.[getLang()] || r.status),
          !d.ok ? h('span', { class: 'chip st-pending_edit' }, C('dBlocked')) : d.decision === 'accepted' ? h('span', { class: 'chip st-verified_edit' }, C('dAccepted')) : d.decision === 'rejected' ? h('span', { class: 'chip' }, C('dRejected')) : null),
        h('div', { class: 'muted small', dir: 'auto' }, cut(r.comment, 200)),
        d.ok ? [
          h('div', { class: 'label' }, C('dReply')), h('blockquote', { dir: 'auto' }, d.reply),
          /\[[^\]]+\]/.test(d.reply) && h('div', { class: 'small warn' }, C('dPlace')),
          d.edit && [h('div', { class: 'label' }, C('dEdit'), ' — ', h('span', { class: 'muted' }, d.edit.label)),
            h('div', { class: 'edit-pair' }, h('div', {}, h('div', { class: 'muted small' }, C('dCur')), h('blockquote', { dir: 'auto' }, d.edit.current)), h('div', {}, h('div', { class: 'muted small' }, C('dProp')), h('blockquote', { dir: 'auto', class: 'prop' }, d.edit.proposed)))],
          d.question && [h('div', { class: 'label' }, C('dQ')), h('div', { dir: 'auto' }, d.question)],
          h('div', { class: 'row gap' },
            h('button', { class: 'btn btn-sm btn-primary', disabled: d.decision === 'accepted', onclick: () => decide(r.id, 'accepted') }, C('dAccept')),
            h('button', { class: 'btn btn-sm', disabled: d.decision === 'rejected', onclick: () => decide(r.id, 'rejected') }, C('dReject'))),
        ] : h('div', { class: 'small' }, d.reasons.map(reasonText).join('، ')),
      );
    }),
    meta && applyBlock(p, run, rerender, drafts),
  );
}

const aBusy = { on: false };
/** تطبيق المسودات المقبولة على المخطوطة: إصدار جديد + نسخة مراجعة ملوّنة + سجل. */
function applyBlock(p, run, rerender, drafts) {
  const applied = run.compare?.applied;
  const accepted = Object.values(drafts).filter((d) => d.ok && d.decision === 'accepted').length;
  const go = async () => {
    if (aBusy.on) return;
    if (!accepted) { toast(C('applyNone'), 'err'); return; }
    aBusy.on = true; rerender();
    try {
      const r = await svc.prepareFromReplies(p.id, run.id, p.reportLang || getLang());
      toast(C('applyDone', { v: r.newVersion, e: r.counts.edits, m: r.counts.marks }), 'ok');
    } catch (e) { toast(getLang() === 'ar' && e.messageAr ? e.messageAr : e.message, 'err'); }
    aBusy.on = false; rerender();
  };
  const v = applied?.verification;
  return h('div', { class: 'card sub' },
    h('div', { class: 'row between wrap' },
      h('h4', {}, icon('report', 16), ' ', C('applyTitle')),
      h('button', { class: 'btn btn-primary', disabled: aBusy.on || !accepted, onclick: go }, icon('play', 16), C('applyBtn')),
    ),
    h('p', { class: 'muted small' }, C('applySub')),
    colorLegend(),
    aBusy.on && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('applyBusy'))),
    !accepted && !aBusy.on && h('div', { class: 'small muted' }, C('applyNone')),
    applied && h('div', { class: 'small' },
      h('div', {}, C('applyLast', { d: fmtDate(applied.at), a: applied.baseVersion, b: applied.newVersion, e: applied.counts.edits, m: applied.counts.marks })),
      v && h('div', { class: v.pass ? 'muted' : 'warn' },
        C('applyVerify', { s: v.pass ? C('applyPass') : C('applyFail', { x: v.checks.filter((c) => !c.pass).map((c) => c[getLang()] || c.ar).join('، ') }) })),
      h('div', { class: 'row gap wrap' }, [['review', 'btn btn-primary'], ['clean', 'btn'], ['log', 'btn']].map(([k, cls]) =>
        h('button', { class: cls, onclick: async () => {
          const f = await svc.appliedBlob(p.id, applied, k);
          if (!f) { toast(C('dlMissing'), 'err'); return; }
          await download(f.blob, f.name);
        } }, icon('report', 16), C(k === 'review' ? 'dlReview' : k === 'clean' ? 'dlClean' : 'dlLog')))),
    ),
  );
}
