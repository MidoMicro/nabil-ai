// خطاب الرد على المحكّمين (مسودة Word) + جدول المتابعة.
// النص يُنقل من مسودة المؤلف كما هو. البرنامج لا يكتب «أجرينا/صححنا» نيابة عن المؤلف.
// أي بند غير متحقق منه يظهر بتظليل أصفر، والخطاب يُوسم «مسودة عمل» ما دام فيه بند معلق.
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType } from 'docx';
import { REQ_STATUS } from '../engine/compare.js';
import { hasArabic } from '../core/text.js';

const FONT = 'Arial';
const L = {
  ar: {
    title: 'الرد على المحكّمين', working: 'مسودة عمل — ليست جاهزة للإرسال: فيها بنود لم يُتحقق منها (مظللة بالأصفر).', draft: 'مسودة للمراجعة واعتماد المؤلفين قبل الإرسال.',
    editor: 'المحرر', reviewer: 'المحكّم', general: 'تعليقات عامة', comment: 'التعليق', response: 'الرد', location: 'الموضع في النسخة المعدلة',
    noResponse: '[الرد مطلوب من المؤلف]', noLocation: '[يُضاف الموضع بعد التحقق]', check: 'تحقق Nabil AI', table: 'جدول المتابعة',
    id: 'المعرّف', status: 'الحالة', note: 'ملاحظة', versions: 'النسخة الأصلية: {a} (الإصدار {va}) — النسخة المعدلة: {b} (الإصدار {vb})',
    pages: 'أرقام الصفحات والأسطر غير متاحة من ملف Word؛ المواضع بالقسم ورقم الفقرة. إذا اشترطت المجلة أرقام الصفحات/الأسطر فأضفها من النسخة المرقمة النهائية.',
    synthetic: 'تنبيه: مبني على ملفات اختبار اصطناعية.',
  },
  en: {
    title: 'Response to Reviewers', working: 'WORKING DRAFT — not ready to send: contains unverified items (highlighted in yellow).', draft: 'Draft for the authors’ review and approval before sending.',
    editor: 'Editor', reviewer: 'Reviewer', general: 'General comments', comment: 'Comment', response: 'Response', location: 'Location in the revised manuscript',
    noResponse: '[Response needed from the authors]', noLocation: '[Add location after verification]', check: 'Nabil AI check', table: 'Tracking table',
    id: 'ID', status: 'Status', note: 'Note', versions: 'Original: {a} (version {va}) — Revised: {b} (version {vb})',
    pages: 'Page and line numbers are not available from a Word file; locations use section and paragraph number. If the journal requires page/line numbers, add them from the final numbered version.',
    synthetic: 'Notice: based on synthetic test files.',
  },
};

export async function buildResponseLetter({ project, run, lang = 'en', blob = false }) {
  const t = L[lang]; const rtl = lang === 'ar';
  const cmp = run.compare;
  const R = (text, o = {}) => new TextRun({ text, bold: o.bold, italics: o.italics, size: o.size, color: o.color, highlight: o.hl ? 'yellow' : undefined, rightToLeft: o.rtl, font: { ascii: FONT, cs: FONT, hAnsi: FONT } });
  const P = (runs, o = {}) => {
    const arr = Array.isArray(runs) ? runs : [runs];
    const text = arr.map((x) => (typeof x === 'string' ? x : '')).join('');
    const dir = o.auto ? hasArabic(text || o.probe || '') : rtl;
    return new Paragraph({ bidirectional: dir, alignment: dir ? AlignmentType.RIGHT : AlignmentType.LEFT, heading: o.heading, spacing: { after: o.after ?? 100 },
      children: arr.map((x) => (typeof x === 'string' ? R(x, { ...o, rtl: dir }) : x)) });
  };
  // الرد الفعلي: مسودة مقبولة من المؤلف، وإلا رد المؤلف نفسه. أي [ ] متبقية تعني أن الرد غير مكتمل.
  const replyOf = (r) => { const d = cmp.drafts?.[r.id]; return d?.ok && d.decision === 'accepted' ? d.reply : r.response; };
  const okOf = (r) => ['verified_edit', 'justified_reply'].includes(r.status) && !!replyOf(r) && !/\[[^\]]+\]/.test(replyOf(r));
  const pending = cmp.rows.some((r) => !okOf(r));
  const children = [];
  children.push(P(t.title, { bold: true, size: 36, heading: HeadingLevel.TITLE }));
  children.push(P(pending ? t.working : t.draft, { bold: true, color: pending ? 'B00020' : '555555', hl: pending }));
  if (project.synthetic) children.push(P(t.synthetic, { color: 'B00020', size: 18 }));
  children.push(P(t.versions.replace('{a}', cmp.versions.a.name).replace('{va}', cmp.versions.a.version).replace('{b}', cmp.versions.b.name).replace('{vb}', cmp.versions.b.version), { size: 18, color: '666666' }));
  children.push(P(t.pages, { size: 18, color: '666666', italics: true }));

  let lastGroup = null;
  for (const r of cmp.rows) {
    if (r.group.id !== lastGroup) {
      lastGroup = r.group.id;
      children.push(P(r.group.type === 'editor' ? t.editor : r.group.type === 'reviewer' ? `${t.reviewer} ${r.group.n}` : t.general, { heading: HeadingLevel.HEADING_1, bold: true, size: 28, after: 140 }));
    }
    const ok = okOf(r); const reply = replyOf(r);
    children.push(P([R(`${t.comment} ${r.num}: `, { bold: true, rtl: hasArabic(r.comment) }), R(r.comment, { rtl: hasArabic(r.comment) })], { auto: true, probe: r.comment }));
    children.push(P([R(`${t.response}: `, { bold: true, rtl: hasArabic(reply || '') }), reply ? R(reply, { rtl: hasArabic(reply), hl: !ok }) : R(t.noResponse, { hl: true, rtl })], { auto: true, probe: reply || t.noResponse }));
    children.push(P([R(`${t.location}: `, { bold: true, rtl }), r.location ? R(r.location.label[lang] || r.location.label.en, { rtl }) : R(t.noLocation, { hl: true, rtl })], {}));
    if (!ok) children.push(P([R(`${t.check} — ${REQ_STATUS[r.status][lang]}: `, { bold: true, hl: true, rtl }), R(r.reason[lang], { hl: true, rtl }), ...r.notes.map((n) => R(` ${n[lang]}`, { hl: true, rtl }))], { size: 20 }));
    children.push(P('', { after: 160 }));
  }

  // جدول المتابعة
  children.push(P(t.table, { heading: HeadingLevel.HEADING_1, bold: true, size: 28 }));
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
  const cell = (text, o = {}) => new TableCell({
    width: { size: o.w, type: WidthType.PERCENTAGE }, borders: { top: border, bottom: border, left: border, right: border },
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
    children: [P(text, { size: 18, bold: o.bold, auto: true, probe: text })],
  });
  const rows = [new TableRow({ tableHeader: true, children: [cell(t.id, { w: 10, bold: true, fill: 'EEF2F7' }), cell(t.comment, { w: 34, bold: true, fill: 'EEF2F7' }), cell(t.status, { w: 18, bold: true, fill: 'EEF2F7' }), cell(t.location, { w: 18, bold: true, fill: 'EEF2F7' }), cell(t.note, { w: 20, bold: true, fill: 'EEF2F7' })] })];
  for (const r of cmp.rows) {
    const ok = okOf(r);
    rows.push(new TableRow({ children: [
      cell(r.id, { w: 10 }), cell(r.comment.length > 160 ? `${r.comment.slice(0, 160)}…` : r.comment, { w: 34 }),
      cell(REQ_STATUS[r.status][lang], { w: 18, fill: ok ? 'E8F5EC' : 'FFF4CC' }), cell(r.location ? (r.location.label[lang] || r.location.label.en) : '—', { w: 18 }), cell(r.reason[lang], { w: 20 }),
    ] }));
  }
  children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: rtl, rows }));

  const doc = new Document({ creator: 'Nabil AI', title: t.title, sections: [{ children }] });
  return blob ? Packer.toBlob(doc) : Packer.toBuffer(doc);
}
