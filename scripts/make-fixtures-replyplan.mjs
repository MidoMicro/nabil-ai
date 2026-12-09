// ملفات اختبار اصطناعية لمسار «خطة الرد على المحكّمين» (0.29.0). لا تحتوي أي بيانات حقيقية.
// التشغيل: node scripts/make-fixtures-replyplan.mjs
import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType } from 'docx';

const OUT = path.resolve('public/samples');
const P = (text, opts = {}) => new Paragraph({ children: [new TextRun({ text, bold: opts.bold })], heading: opts.heading });
const H = (text) => P(text, { heading: HeadingLevel.HEADING_1 });
const cell = (text) => new TableCell({ children: [P(text)], width: { size: 3000, type: WidthType.DXA } });
const table = (rows) => new Table({ rows: rows.map((r) => new TableRow({ children: r.map(cell) })) });
async function writeDocx(file, children) {
  const doc = new Document({ creator: 'Nabil AI synthetic fixture', title: 'SYNTHETIC TEST FILE', sections: [{ children }] });
  fs.writeFileSync(path.join(OUT, file), await Packer.toBuffer(doc));
}

await writeDocx('rp-manuscript.docx', [
  P('SYNTHETIC TEST MANUSCRIPT — NOT REAL DATA', { bold: true }),
  P('A Synthetic Randomised Trial of a Walking Programme in Adults with Type 2 Diabetes', { heading: HeadingLevel.TITLE }),
  H('Abstract'),
  P('Objective: To evaluate a synthetic walking programme in adults with type 2 diabetes. Results: HbA1c fell more in the programme group (Table 2).'),
  H('Introduction'),
  P('Physical inactivity is the leading cause of type 2 diabetes worldwide. Structured walking is inexpensive and widely accessible.'),
  P('This synthetic trial tested whether a 12-week walking programme improves glycaemic control.'),
  H('Methods'),
  P('Adults aged 40 to 70 years were recruited from two synthetic clinics and randomised to the programme or usual care.'),
  P('Adherence was recorded weekly by the study nurses.'),
  P('The primary outcome was HbA1c at 12 weeks.'),
  H('Results'),
  P('A total of 120 synthetic participants were randomised. Baseline characteristics are shown in Table 1 and outcomes in Table 2.'),
  P('Table 1. Baseline characteristics'),
  table([['Characteristic', 'Programme', 'Usual care'], ['Age, years', '56', '57'], ['Women, n', '31', '29']]),
  P('Table 2. Outcomes at 12 weeks'),
  table([['Outcome', 'Programme', 'Usual care'], ['HbA1c', '7.2', '7.8'], ['Weight, kg', '84', '86']]),
  P('Mean steps per day are shown in Figure 1.'),
  H('Discussion'),
  P('The walking programme was associated with lower HbA1c at 12 weeks in this synthetic sample.'),
  P('Walking programmes have been studied in many settings, and the benefits of physical activity for metabolic health are widely discussed in the literature, including mechanisms related to insulin sensitivity, muscle glucose uptake and body weight.'),
  P('These synthetic findings require confirmation in larger trials.'),
  H('Figure legends'),
  P('Figure 1. Mean daily steps by group.'),
  H('References'),
  P('1. Synthetic A. Placeholder reference. Test J. 2020;1:1-2.'),
]);

await writeDocx('rp-comments.docx', [
  P('SYNTHETIC DECISION LETTER — NOT REAL', { bold: true }),
  P('Editor'),
  P('Please respond point by point and highlight all changes in the revised manuscript.'),
  P('Reviewer 1'),
  P('1. In Table 2, the units for HbA1c are missing; please add them.'),
  P('2. Please perform a sensitivity analysis excluding participants with missing follow-up data.'),
  P('3. The statement "Physical inactivity is the leading cause of type 2 diabetes worldwide" in the Introduction needs a supporting reference.'),
  P('4. The Discussion is too long; please shorten it.'),
  P('5. The Methods need more detail.'),
  P('(a) Please state how participants were randomised.'),
  P('(b) Please state whether ethics approval and informed consent were obtained.'),
  P('6. The y-axis of Figure 1 is hard to read; please increase the font size.'),
  P('Reviewer 2'),
  P('1. The Discussion should be expanded to compare the findings with previous trials.'),
  P('2. Line 45: this sentence is unclear.'),
  P('3. Please clarify the definition of adherence used in the study.'),
  P('4. Table 3 should report adverse events.'),
]);
console.log('reply-plan fixtures written');
