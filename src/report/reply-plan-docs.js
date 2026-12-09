// «خطة الرد» (0.29.0) ← ملفا Word:
// 1) مسودة خطاب الرد بلغة البحث وحدها (هي التي تُرسل للمجلة). الرد بصيغة «فعلنا» لا يُستخدم إلا لطلب
//    ثبت تعديله في النسخة الجديدة؛ غير ذلك صيغة «سنفعل» بتظليل أصفر، والخطاب موسوم «مسودة عمل».
// 2) خطة العمل للمؤلف بلغة التقرير: لكل طلب المكان والمطلوب والتعديل والرد مع ترجمته العربية والمرجع،
//    ثم قائمة «مطلوب منك» والتعارض بين المحكّمين.
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx';
import { hasArabic } from '../core/text.js';
import { REQ_TYPES, CERTAINTY } from '../engine/reply-plan.js';
import { SUPPORT } from '../ai/reply-plan.js';
import { vancouver } from '../net/ref-search.js';

const FONT = 'Arial';
const LETTER = {
  ar: { title: 'الرد على المحكّمين', working: 'مسودة عمل — ليست جاهزة للإرسال: البنود المظللة بالأصفر لم تُنفَّذ بعد أو تنتظر بيانات المؤلفين.', draft: 'مسودة للمراجعة واعتماد المؤلفين قبل الإرسال.', editor: 'المحرر', reviewer: 'المحكّم', general: 'تعليقات عامة', comment: 'التعليق', response: 'الرد', noReply: '[الرد مطلوب من المؤلفين]', ref: 'المرجع المقترح إضافته (اعتمده المؤلفون):', pages: 'أرقام الصفحات والأسطر تُضاف من النسخة المرقمة النهائية إذا اشترطتها المجلة.', synthetic: 'تنبيه: مبني على ملفات اختبار اصطناعية.' },
  en: { title: 'Response to Reviewers', working: 'WORKING DRAFT — not ready to send: items highlighted in yellow are not yet done or await the authors’ input.', draft: 'Draft for the authors’ review and approval before sending.', editor: 'Editor', reviewer: 'Reviewer', general: 'General comments', comment: 'Comment', response: 'Response', noReply: '[Response needed from the authors]', ref: 'Reference proposed for addition (approved by the authors):', pages: 'Add page and line numbers from the final numbered version if the journal requires them.', synthetic: 'Notice: based on synthetic test files.' },
};
const PLAN = {
  ar: { title: 'خطة الرد على المحكّمين', sub: 'للمؤلف — ليست للإرسال', files: 'المخطوطة: {m} (الإصدار {vm}) — التعليقات: {c} (الإصدار {vc})', request: 'الطلب', original: 'نص التعليق الأصلي', location: 'المكان', type: 'النوع', explain: 'المطلوب', edit: 'التعديل المقترح', current: 'الحالي', proposed: 'المقترح', reply: 'الرد المقترح (بلغة البحث)', translation: 'الترجمة العربية (للفهم فقط، لا تُرسل)', task: 'مطلوب منك', refs: 'مراجع مرشّحة', chosen: 'المعتمد', found: 'موجود في', support: 'الدعم', verify: 'يحتاج تحققك: افتح المرجع واقرأه قبل الاعتماد.', decision: 'قرارك', dec: { accepted: 'مقبول', rejected: 'مرفوض', later: 'مؤجل', pending: 'لم تقرر بعد' }, notDrafted: 'لم تُجهَّز اقتراحات الذكاء لهذا الطلب بعد.', blocked: 'حجب البرنامج الاقتراح لأنه لم يجتز التحقق: ', tasksTitle: 'قائمة «مطلوب منك»', conflictsTitle: 'تعارض بين المحكّمين', none: 'لا يوجد.', notes: 'ملاحظات النطاق', synthetic: 'تنبيه: مبني على ملفات اختبار اصطناعية.' },
  en: { title: 'Reviewer reply plan', sub: 'For the author — not for sending', files: 'Manuscript: {m} (version {vm}) — Comments: {c} (version {vc})', request: 'Request', original: 'Original comment', location: 'Location', type: 'Type', explain: 'What is asked', edit: 'Suggested edit', current: 'Current', proposed: 'Proposed', reply: 'Suggested reply (manuscript language)', translation: 'Arabic translation (for understanding only, not sent)', task: 'Needed from you', refs: 'Candidate references', chosen: 'Approved', found: 'Found in', support: 'Support', verify: 'Needs your check: open and read the reference before approving.', decision: 'Your decision', dec: { accepted: 'Accepted', rejected: 'Rejected', later: 'Later', pending: 'Not decided' }, notDrafted: 'AI suggestions not prepared for this request yet.', blocked: 'Suggestion withheld because it failed verification: ', tasksTitle: '“Needed from you” list', conflictsTitle: 'Conflicts between reviewers', none: 'None.', notes: 'Scope notes', synthetic: 'Notice: based on synthetic test files.' },
};

function kit(rtl) {
  const R = (text, o = {}) => new TextRun({ text: String(text ?? ''), bold: o.bold, italics: o.italics, size: o.size, color: o.color, highlight: o.hl ? 'yellow' : undefined, rightToLeft: o.rtl, font: { ascii: FONT, cs: FONT, hAnsi: FONT } });
  const P = (runs, o = {}) => {
    const arr = Array.isArray(runs) ? runs : [runs];
    const text = arr.map((x) => (typeof x === 'string' ? x : '')).join('');
    const dir = o.auto ? hasArabic(text || o.probe || '') : rtl;
    return new Paragraph({ bidirectional: dir, alignment: dir ? AlignmentType.RIGHT : AlignmentType.LEFT, heading: o.heading, spacing: { after: o.after ?? 100 }, children: arr.map((x) => (typeof x === 'string' ? R(x, { ...o, rtl: dir }) : x)) });
  };
  return { R, P };
}
const groupTitle = (r, t) => (r.group.type === 'editor' ? t.editor : r.group.type === 'reviewer' ? `${t.reviewer} ${r.group.n}` : t.general);

/** الرد النهائي لكل طلب: «فعلنا» فقط لما ثبت تعديله، وإلا «سنفعل». */
export function replyFor(rp, id) {
  const d = rp.drafts?.[id];
  if (!d?.ok) return { text: null, done: false };
  const done = !!(rp.applied?.done?.[id] && d.replyDone);
  return { text: done ? d.replyDone : d.replyPending, done, translation: done ? d.trDone : d.trPending };
}

export async function buildPlanLetter({ project, run, blob = false }) {
  const rp = run.replyPlan;
  const lang = rp.language === 'ar' ? 'ar' : 'en';
  const t = LETTER[lang]; const { R, P } = kit(lang === 'ar');
  const decided = (id) => (rp.decisions || {})[id];
  const okOf = (r) => { const x = replyFor(rp, r.id); return x.text && x.done && !/\[[^\]]+\]/.test(x.text); };
  const pending = rp.rows.some((r) => !okOf(r));
  const children = [P(t.title, { bold: true, size: 36, heading: HeadingLevel.TITLE }), P(pending ? t.working : t.draft, { bold: true, color: pending ? 'B00020' : '555555', hl: pending })];
  if (project.synthetic) children.push(P(t.synthetic, { color: 'B00020', size: 18 }));
  children.push(P(t.pages, { size: 18, color: '666666', italics: true }));
  let last = null; let lastComment = null;
  for (const r of rp.rows) {
    if (r.group.id !== last) { last = r.group.id; children.push(P(groupTitle(r, t), { heading: HeadingLevel.HEADING_1, bold: true, size: 28, after: 140 })); }
    if (r.commentId !== lastComment) {
      lastComment = r.commentId;
      children.push(P([R(`${t.comment} ${r.num}: `, { bold: true, rtl: hasArabic(r.comment) }), R(r.comment, { rtl: hasArabic(r.comment) })], { auto: true, probe: r.comment }));
    }
    const x = replyFor(rp, r.id);
    const rejected = decided(r.id) === 'rejected';
    const text = x.text && !rejected ? x.text : null;
    const prefix = r.parts > 1 ? `${t.response} (${String.fromCharCode(96 + r.part)}): ` : `${t.response}: `;
    children.push(P([R(prefix, { bold: true, rtl: hasArabic(text || '') }), text ? R(text, { rtl: hasArabic(text), hl: !okOf(r) }) : R(t.noReply, { hl: true })], { auto: true, probe: text || t.noReply }));
    const ref = rp.refs?.[r.id]; const c = ref?.chosen && ref.candidates.find((y) => y.cid === ref.chosen);
    if (c) children.push(P([R(`${t.ref} `, { bold: true }), R(vancouver(c))], { size: 20 }));
    children.push(P('', { after: 140 }));
  }
  const doc = new Document({ creator: 'Nabil AI', title: t.title, sections: [{ children }] });
  return blob ? Packer.toBlob(doc) : Packer.toBuffer(doc);
}

export async function buildPlanReport({ project, run, lang = 'ar', blob = false }) {
  const rp = run.replyPlan; const t = PLAN[lang]; const { R, P } = kit(lang === 'ar');
  const m = run.files.find((f) => f.role === 'manuscript'); const c = run.files.find((f) => f.role === 'comments');
  const children = [P(t.title, { bold: true, size: 36, heading: HeadingLevel.TITLE }), P(t.sub, { bold: true, color: '555555' })];
  if (project.synthetic) children.push(P(t.synthetic, { color: 'B00020', size: 18 }));
  children.push(P(t.files.replace('{m}', m.fileName).replace('{vm}', m.version).replace('{c}', c.fileName).replace('{vc}', c.version), { size: 18, color: '666666' }));
  const tasks = [];
  for (const r of rp.rows) {
    const d = rp.drafts?.[r.id];
    children.push(P(`${r.id} — ${REQ_TYPES[r.type][lang]}`, { heading: HeadingLevel.HEADING_2, bold: true, size: 26 }));
    children.push(P([R(`${t.request}: `, { bold: true }), R(r.text, { rtl: hasArabic(r.text) })], { auto: true, probe: r.text }));
    if (r.parts > 1 || r.intro) children.push(P([R(`${t.original}: `, { bold: true }), R(r.comment, { rtl: hasArabic(r.comment) })], { size: 18, color: '666666', auto: true, probe: r.comment }));
    children.push(P([R(`${t.location}: `, { bold: true }), R(r.location ? `${r.location.label[lang]} — ${CERTAINTY[r.certainty][lang]}` : CERTAINTY.none[lang], { hl: r.certainty !== 'confirmed' })]));
    if (r.location?.excerpt) children.push(P(`«${r.location.excerpt}»`, { size: 18, color: '444444', auto: true, probe: r.location.excerpt }));
    for (const n of r.notes || []) children.push(P(n[lang], { size: 18, italics: true, color: '8A5A00' }));
    if (!d) { children.push(P(t.notDrafted, { italics: true, color: '666666' })); if (r.who === 'author') tasks.push({ r, text: REQ_TYPES[r.type][lang] }); continue; }
    if (!d.ok) { children.push(P(`${t.blocked}${d.reasons.join(', ')}`, { color: 'B00020', size: 18 })); continue; }
    children.push(P([R(`${t.explain}: `, { bold: true }), R(d.explain)]));
    if (d.edit) {
      children.push(P(`${t.edit} — ${d.edit.label}`, { bold: true }));
      children.push(P([R(`${t.current}: `, { bold: true }), R(d.edit.current, { rtl: hasArabic(d.edit.current) })], { auto: true, probe: d.edit.current, size: 20 }));
      children.push(P([R(`${t.proposed}: `, { bold: true }), R(d.edit.proposed, { rtl: hasArabic(d.edit.proposed), color: 'C00000' })], { auto: true, probe: d.edit.proposed, size: 20 }));
    }
    const x = replyFor(rp, r.id);
    children.push(P([R(`${t.reply}: `, { bold: true }), R(x.text, { rtl: hasArabic(x.text), hl: !x.done })], { auto: true, probe: x.text }));
    if (x.translation) children.push(P([R(`${t.translation}: `, { bold: true }), R(x.translation, { rtl: true, color: '555555' })], { auto: true, probe: x.translation, size: 20 }));
    if (d.authorTask) { children.push(P([R(`${t.task}: `, { bold: true, hl: true }), R(d.authorTask, { hl: true })])); tasks.push({ r, text: d.authorTask }); }
    const ref = rp.refs?.[r.id];
    if (ref?.candidates?.length) {
      children.push(P(`${t.refs} — «${d.citationNeed?.sentence || ''}»`, { bold: true, auto: true }));
      for (const cand of ref.candidates) {
        const s = ref.support?.[cand.cid] || { verdict: 'unclear' };
        const mark = ref.chosen === cand.cid ? `✓ ${t.chosen} — ` : '';
        children.push(P([R(`${mark}${cand.cid}: `, { bold: true }), R(vancouver(cand))], { size: 18 }));
        children.push(P(`${t.found}: ${cand.sources.join(' + ')} · ${t.support}: ${SUPPORT[s.verdict][lang]}${s.why ? ` — ${s.why}` : ''}`, { size: 18, color: '555555' }));
      }
      children.push(P(t.verify, { size: 18, italics: true, color: '8A5A00' }));
    }
    children.push(P([R(`${t.decision}: `, { bold: true }), R(t.dec[(rp.decisions || {})[r.id] || 'pending'])], { size: 20 }));
  }
  children.push(P(t.tasksTitle, { heading: HeadingLevel.HEADING_1, bold: true, size: 30 }));
  if (!tasks.length) children.push(P(t.none));
  for (const x of tasks) children.push(P(`☐ ${x.r.id}: ${x.text}`, { auto: true, probe: x.text }));
  children.push(P(t.conflictsTitle, { heading: HeadingLevel.HEADING_1, bold: true, size: 30 }));
  if (!rp.conflicts.length) children.push(P(t.none));
  for (const x of rp.conflicts) children.push(P(`${x.a} ↔ ${x.b}: ${x.note[lang]}`));
  children.push(P(t.notes, { heading: HeadingLevel.HEADING_1, bold: true, size: 26 }));
  for (const n of rp.coverage || []) children.push(P(`• ${n[lang]}`, { size: 18 }));
  const doc = new Document({ creator: 'Nabil AI', title: t.title, sections: [{ children }] });
  return blob ? Packer.toBlob(doc) : Packer.toBuffer(doc);
}
