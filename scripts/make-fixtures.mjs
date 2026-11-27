// يولّد ملفات اختبار اصطناعية بالكامل (لا تحتوي أي بيانات حقيقية).
// الناتج في public/samples ويُستخدم في الاختبارات الآلية وزر «تجربة بملفات اصطناعية».
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType } from 'docx';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const OUT = path.resolve('public/samples');
fs.mkdirSync(OUT, { recursive: true });

const P = (text, opts = {}) => new Paragraph({ children: [new TextRun({ text, bold: opts.bold, rightToLeft: opts.rtl })], heading: opts.heading, bidirectional: opts.rtl, alignment: opts.rtl ? AlignmentType.RIGHT : undefined });
const H = (text, rtl) => P(text, { heading: HeadingLevel.HEADING_1, rtl });
const cell = (text, rtl) => new TableCell({ children: [P(text, { rtl })], width: { size: 3000, type: WidthType.DXA } });
const table = (rows, rtl) => new Table({ rows: rows.map((r) => new TableRow({ children: r.map((t) => cell(t, rtl)) })), visuallyRightToLeft: rtl });

async function writeDocx(file, children) {
  const doc = new Document({ creator: 'Nabil AI synthetic fixture', title: 'SYNTHETIC TEST FILE', sections: [{ children }] });
  fs.writeFileSync(path.join(OUT, file), await Packer.toBuffer(doc));
}

// ===== مخطوطة إنجليزية اصطناعية =====
await writeDocx('synthetic-manuscript-en.docx', [
  P('SYNTHETIC TEST MANUSCRIPT — NOT REAL DATA', { bold: true }),
  P('Extended Antibiotic Prophylaxis and Postoperative Wound Infection: A Synthetic Randomized Trial', { heading: HeadingLevel.TITLE }),
  H('Abstract'),
  P('Background: Surgical site infection remains a frequent complication after elective abdominal surgery.'),
  P('Methods: We randomly assigned 1,250 synthetic participants to extended prophylaxis (n = 625) or standard care (n = 625).'),
  P('Results: Postoperative wound infection occurred in 0.07% of the intervention group compared with 2.4% of the control group. Readmission within 30 days was 3.2% versus 3.5%.'),
  P('Conclusions: Extended prophylaxis was associated with fewer wound infections in this synthetic cohort.'),
  P('Keywords: surgical site infection; antibiotic prophylaxis; randomized trial; wound care; postoperative outcomes; infection control; hospital stay; abdominal surgery'),
  H('Introduction'),
  P('Surgical site infection increases hospital stay and costs. The study flow is presented in Figure 1.'),
  H('Methods'),
  P('Participants were allocated using computer-generated blocks. Outcomes were assessed at 30 days by blinded assessors.'),
  H('Results'),
  P('Baseline characteristics were balanced. Postoperative outcomes are summarized in Table 1. The distribution of infection by surgical duration is shown in Figure 2.'),
  P('Table 1. Postoperative outcomes by group'),
  table([
    ['Outcome', 'Intervention (n = 625)', 'Control (n = 625)'],
    ['Postoperative wound infection', '0.7%', '2.4%'],
    ['Readmission within 30 days', '3.2%', '3.5%'],
  ]),
  H('Discussion'),
  P('Extended prophylaxis may reduce infection; however, this synthetic example cannot support causal claims.'),
  H('Figure legends'),
  P('Figure 1. Flow of synthetic participants through the trial.'),
  H('References'),
  P('1. Synthetic A, Example B. A placeholder reference for testing. Test J. 2020;1:1-2.'),
]);

// ===== مخطوطة عربية اصطناعية =====
const R = true;
await writeDocx('synthetic-manuscript-ar.docx', [
  P('مخطوطة اختبار اصطناعية — ليست بيانات حقيقية', { bold: true, rtl: R }),
  P('أثر الوقاية الممتدة بالمضادات الحيوية على عدوى الجرح بعد الجراحة: تجربة اصطناعية', { heading: HeadingLevel.TITLE, rtl: R }),
  H('الملخص', R),
  P('الخلفية: تبقى عدوى موضع الجراحة من المضاعفات الشائعة بعد جراحات البطن المخطط لها.', { rtl: R }),
  P('النتائج: بلغت نسبة عدوى الجرح بعد الجراحة ٠٫٠٧٪ في مجموعة التدخل مقابل ٢٫٤٪ في المجموعة الضابطة.', { rtl: R }),
  P('الكلمات المفتاحية: عدوى موضع الجراحة، الوقاية بالمضادات الحيوية، تجربة عشوائية، العناية بالجروح، نتائج ما بعد الجراحة، مكافحة العدوى، مدة الإقامة', { rtl: R }),
  H('المقدمة', R),
  P('تزيد عدوى موضع الجراحة من مدة الإقامة والتكلفة، ويوضح الشكل 1 مسار المشاركين.', { rtl: R }),
  H('النتائج', R),
  P('يلخص الجدول 1 النتائج بعد الجراحة، ويعرض الشكل (2) توزيع العدوى حسب مدة الجراحة.', { rtl: R }),
  P('الجدول 1: نتائج ما بعد الجراحة حسب المجموعة', { rtl: R }),
  table([
    ['البند', 'مجموعة التدخل', 'المجموعة الضابطة'],
    ['عدوى الجرح بعد الجراحة', '٠٫٧٪', '٢٫٤٪'],
  ], R),
  H('المناقشة', R),
  P('قد تقلل الوقاية الممتدة العدوى، لكن هذا المثال الاصطناعي لا يدعم استنتاجًا سببيًا.', { rtl: R }),
  P('الشكل 1: مسار المشاركين الاصطناعيين في التجربة.', { rtl: R }),
  H('المراجع', R),
  P('1. مرجع اصطناعي للاختبار فقط.', { rtl: R }),
]);

// ===== أدلة مؤلفين اصطناعية (PDF نصي) =====
async function textPdf(file, pages) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('SYNTHETIC Author Guidelines');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = pdf.addPage([595, 842]);
    let y = 790;
    for (const line of lines) { page.drawText(line, { x: 50, y, size: 11, font }); y -= 18; }
  }
  fs.writeFileSync(path.join(OUT, file), await pdf.save());
}

const commonPages = [
  ['SYNTHETIC JOURNAL OF TEST MEDICINE — Author Guidelines (synthetic test file)', 'Version 2026-01. These guidelines are fictional and exist only for software testing.'],
  ['Article types', 'Original research articles report new empirical findings.', 'Narrative reviews summarize existing literature.'],
  ['Abstract', 'Original research articles require a structured abstract of no more than 250 words.'],
];
await textPdf('synthetic-guidelines-3to6.pdf', [
  ...commonPages,
  ['Keywords', 'Authors must provide 3-6 keywords listed after the abstract, separated by semicolons.', 'Figures must be cited in numerical order.'],
]);
await textPdf('synthetic-guidelines-max8.pdf', [
  ...commonPages,
  ['Keywords', 'Authors must provide up to 8 keywords after the abstract.', 'Figures must be cited in numerical order.'],
]);

// ===== دليل ممسوح ضوئيًا (صور فقط، بلا طبقة نص) =====
const pngPath = path.join(OUT, '_scan.png');
execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw
img = Image.new('L', (1240, 1754), 255)
d = ImageDraw.Draw(img)
lines = ['SYNTHETIC SCANNED GUIDELINES (image only)', '', 'Keywords: Authors must provide 3-6 keywords.', 'Abstract: no more than 250 words.']
for i, t in enumerate(lines):
    d.text((100, 120 + i*60), t, fill=0)
img.save(${JSON.stringify(pngPath)})
`]);
{
  const pdf = await PDFDocument.create();
  const png = await pdf.embedPng(fs.readFileSync(pngPath));
  for (let i = 0; i < 2; i++) { const page = pdf.addPage([595, 842]); page.drawImage(png, { x: 0, y: 0, width: 595, height: 842 }); }
  fs.writeFileSync(path.join(OUT, 'synthetic-guidelines-scanned.pdf'), await pdf.save());
  fs.unlinkSync(pngPath);
}

console.log('fixtures:', fs.readdirSync(OUT).join(', '));
