// قارئ PDF: نص كل صفحة مع رقمها، وتحديد الصفحات التي لا يمكن استخراج نصها (ممسوحة ضوئيًا).
import { checkSize, sniffType, FileRejected } from './guard.js';
import { normalizeSpace } from '../core/text.js';

const MIN_CHARS_PER_PAGE = 25;
const MAX_PAGES = 300;

/**
 * @param buf ArrayBuffer
 * @param pdfjs مكتبة pdf.js (تُمرَّر من المتصفح أو من Node)
 */
export async function readPdf(buf, pdfjs, { fileName = 'guidelines.pdf', version = 1, standardFontDataUrl } = {}) {
  checkSize(buf.byteLength);
  if (sniffType(new Uint8Array(buf.slice(0, 8))) !== 'pdf') throw new FileRejected('not_pdf', 'الملف ليس PDF صالحًا.', 'Not a PDF.');
  let pdf;
  try {
    pdf = await pdfjs.getDocument({
      data: new Uint8Array(buf.slice(0)),
      isEvalSupported: false, // لا تنفيذ لأي كود مضمّن
      enableXfa: false,
      disableFontFace: true,
      useSystemFonts: false,
      ...(standardFontDataUrl ? { standardFontDataUrl } : {}),
    }).promise;
  } catch (e) {
    if (e?.name === 'PasswordException') throw new FileRejected('pdf_password', 'ملف PDF محمي بكلمة مرور ولا يمكن قراءته.', 'Password-protected PDF.');
    throw new FileRejected('pdf_corrupt', 'تعذر فتح ملف PDF؛ قد يكون تالفًا.', 'Cannot open PDF.');
  }
  const pageCount = Math.min(pdf.numPages, MAX_PAGES);
  const units = {};
  const blocks = [];
  const unreadablePages = [];
  for (let n = 1; n <= pageCount; n++) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    let raw = '';
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      raw += it.str;
      raw += it.hasEOL ? '\n' : (it.str && !/\s$/.test(it.str) ? ' ' : '');
    }
    // دمج الأسطر مع الحفاظ على الفقرات
    const text = normalizeSpace(raw.replace(/-\n(?=[a-z])/g, '').replace(/\s*\n\s*/g, ' '));
    const id = `pg${n}`;
    const readable = text.replace(/\s/g, '').length >= MIN_CHARS_PER_PAGE;
    if (!readable) unreadablePages.push(n);
    blocks.push({ id, type: 'page', page: n, text, readable });
    if (text) units[id] = { id, kind: 'page', page: n, text, label: { ar: `صفحة ${n}`, en: `page ${n}` } };
    page.cleanup?.();
  }
  const limitations = [];
  if (pdf.numPages > MAX_PAGES) limitations.push({ code: 'pages_cap', ar: `قُرئت أول ${MAX_PAGES} صفحة فقط من ${pdf.numPages}.`, en: `Only first ${MAX_PAGES} of ${pdf.numPages} pages read.`, impact: 'all' });
  if (unreadablePages.length) {
    const all = unreadablePages.length === pageCount;
    limitations.push({
      code: all ? 'scanned_all' : 'scanned_some',
      ar: all
        ? `تعذر استخراج نص من جميع صفحات الملف (${pageCount} صفحة)؛ يبدو ممسوحًا ضوئيًا. التعرف الضوئي على النص (OCR) غير مفعّل في هذه المرحلة، لذلك لم تُقرأ أي شروط من هذا الملف.`
        : `تعذر استخراج نص من الصفحات: ${unreadablePages.join('، ')}؛ قد تكون ممسوحة ضوئيًا. أي شرط وارد فيها خارج نطاق الفحص.`,
      en: all
        ? `No text could be extracted from any of the ${pageCount} pages (appears scanned). OCR is not enabled in this phase, so no requirements were read from this file.`
        : `No text could be extracted from pages: ${unreadablePages.join(', ')} (may be scanned). Requirements on those pages are out of scope.`,
      impact: 'guidelines',
      pages: unreadablePages,
    });
  }
  await pdf.destroy?.();
  return { kind: 'pdf', fileName, version, blocks, units, limitations, pageCount, unreadablePages, fullyUnreadable: unreadablePages.length === pageCount };
}
