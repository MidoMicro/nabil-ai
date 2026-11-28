// سجل التغييرات الموجز (Word): كل بند، قراره، ما تغيّر فعلًا، ونتيجة التحقق.
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType } from 'docx';
import { hasArabic } from '../core/text.js';

const FONT = 'Arial';
const L = {
  ar: {
    title: 'سجل التغييرات — Nabil AI', base: 'المخطوطة الأصلية', out: 'النسخة الناتجة', date: 'التاريخ',
    note: 'نسخة المراجعة تلوّن النص الجديد أو المعدّل بالأحمر، والمحذوف بالأخضر مشطوبًا، ومواضع قرار المؤلف بالأزرق، ويتصدّرها دليل ألوان. هذا تلوين للنص وليس ميزة «تتبّع التغييرات» في Word.',
    cols: ['#', 'البند', 'القرار', 'قبل', 'بعد', 'النتيجة'],
    dec: { approved: 'موافقة', rejected: 'رفض', deferred: 'تأجيل', pending: 'لم يُحسم' },
    res: { applied: 'طُبّق', manual: 'معلَّم للمعالجة اليدوية', none: 'لا تغيير', failed: 'تعذر التطبيق' },
    verify: 'التحقق من سلامة النسخة الناتجة', pass: 'ناجح', fail: 'يحتاج مراجعة',
    pending: 'بنود ما زالت تحتاج المؤلف', closing: 'لم يُضف أي إقرار أو بيان دون نص يقدمه المؤلف. القرار النهائي للمؤلف والمجلة.',
    reasons: { not_found: 'لم يُعثر على النص الأصلي في الموضع', ambiguous: 'النص مكرر في الموضع؛ أوقف التطبيق لتجنب الخطأ', unit_not_found: 'الموضع غير موجود' },
  },
  en: {
    title: 'Change log — Nabil AI', base: 'Original manuscript', out: 'Output version', date: 'Date',
    note: 'The review copy shows new or changed text in red, removed text struck through in green, and author-decision points in blue, with a colour guide on its first page. This is text colouring, not Word’s Track Changes.',
    cols: ['#', 'Item', 'Decision', 'Before', 'After', 'Result'],
    dec: { approved: 'Approved', rejected: 'Rejected', deferred: 'Deferred', pending: 'Undecided' },
    res: { applied: 'Applied', manual: 'Marked for manual handling', none: 'No change', failed: 'Could not apply' },
    verify: 'Integrity check of the output version', pass: 'Passed', fail: 'Needs review',
    pending: 'Items still needing the author', closing: 'No statement or declaration was added without text supplied by the author. The final decision rests with the author and the journal.',
    reasons: { not_found: 'Original text not found at the location', ambiguous: 'Text repeated at the location; stopped to avoid a wrong edit', unit_not_found: 'Location not found' },
  },
};

export function beforeAfter(row, lang) {
  const { item, input } = row;
  const f = item.fix || {};
  switch (item.kind) {
    case 'keywords': return [f.listText, (input.keep || []).join(f.sep || '; ')];
    case 'ratio': {
      if (input.choice === 'table') return [`${f.abstract.text} (${lang === 'ar' ? 'الملخص' : 'abstract'})`, f.table.text];
      if (input.choice === 'abstract') return [`${f.table.text} (${lang === 'ar' ? 'الجدول' : 'table'})`, f.abstract.text];
      return [`${f.abstract.text} / ${f.table.text}`, input.custom || ''];
    }
    case 'caption': return ['—', input.text || ''];
    case 'declaration': return ['—', input.text || ''];
    case 'text': return [f.text, input.text || ''];
    default: return [item.current?.text || '—', '—'];
  }
}

export async function changesLogBuffer({ rows, verification, fileName, baseVersion, newVersion, lang = 'ar', blob = false }) {
  const T = L[lang];
  const rtl = lang === 'ar';
  const run = (text, o = {}) => new TextRun({ text, bold: o.bold, size: o.size, color: o.color, rightToLeft: o.rtl ?? rtl, font: { ascii: FONT, cs: FONT, hAnsi: FONT } });
  const para = (text, o = {}) => {
    const r = o.auto ? hasArabic(text) : rtl;
    return new Paragraph({ bidirectional: r, alignment: r ? AlignmentType.RIGHT : AlignmentType.LEFT, spacing: { after: o.after ?? 80 }, children: [run(text, { ...o, rtl: r })] });
  };
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
  const cell = (text, o = {}) => new TableCell({ borders: { top: border, bottom: border, left: border, right: border }, shading: o.shade ? { type: ShadingType.CLEAR, fill: o.shade, color: 'auto' } : undefined, width: o.w ? { size: o.w, type: WidthType.PERCENTAGE } : undefined, children: [para(text || '—', { size: 18, bold: o.bold, auto: true, color: o.color })] });
  const tx = (o) => (o ? o[lang] || o.ar : '');

  const statusOf = (r) => (r.applied ? 'applied' : r.failedReason ? 'failed' : (r.decision === 'approved' && r.item.kind === 'manual') || r.decision === 'deferred' || r.decision === 'pending' ? 'manual' : 'none');
  const header = new TableRow({ tableHeader: true, children: T.cols.map((c, i) => cell(c, { bold: true, shade: 'EEF2F7', w: [5, 27, 11, 22, 22, 13][i] })) });
  const body = rows.map((r, i) => {
    const [b, a] = beforeAfter(r, lang);
    const st = statusOf(r);
    return new TableRow({ children: [
      cell(String(i + 1)), cell(tx(r.item.title)), cell(T.dec[r.decision]),
      cell(b), cell(r.applied ? a : '—', { color: r.applied ? 'C00000' : undefined }),
      cell(`${T.res[st]}${r.failedReason ? ` — ${T.reasons[r.failedReason] || r.failedReason}` : ''}`),
    ] });
  });
  const pend = rows.filter((r) => !r.applied && r.decision !== 'rejected');
  const children = [
    para(T.title, { bold: true, size: 34 }),
    para(`${T.base}: ${fileName} (v${baseVersion}) — ${T.out}: v${newVersion} — ${T.date}: ${new Date().toISOString().slice(0, 10)}`, { size: 18, color: '555555' }),
    para(T.note, { size: 18, color: '8A5A00' }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: rtl, rows: [header, ...body] }),
    para('', {}),
    para(`${T.verify}: ${verification.pass ? T.pass : T.fail}`, { bold: true, size: 24, color: verification.pass ? '1E7A46' : 'B00020' }),
    ...verification.checks.map((c) => para(`${c.pass ? '✓' : '✗'} ${c[lang]}${c.detail ? ` — ${JSON.stringify(c.detail)}` : ''}`, { size: 20, color: c.pass ? '1E7A46' : 'B00020' })),
    para('', {}),
    ...(pend.length ? [para(T.pending, { bold: true, size: 24 }), ...pend.map((r) => para(`• ${tx(r.item.title)} — ${T.dec[r.decision]}`, { size: 20 }))] : []),
    para(T.closing, { bold: true, size: 20 }),
  ];
  const doc = new Document({ creator: 'Nabil AI', title: T.title, styles: { default: { document: { run: { font: FONT, size: 22 } } } }, sections: [{ properties: { page: { margin: { top: 900, bottom: 900, left: 900, right: 900 } } }, children }] });
  return blob ? Packer.toBlob(doc) : Packer.toBuffer(doc);
}
