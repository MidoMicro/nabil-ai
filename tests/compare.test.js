// اختبارات قبول المرحلة 4 (القسم 13): تعليق يدّعي الرد تصحيح شكل لم يُصحح، شكل سقط من النسخة الجديدة،
// وتعليق يتطلب تحليلًا غير متوفر — كلها تظهر بأدلتها ودون ادعاء التنفيذ.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { readDocx } from '../src/readers/docx.js';
import { runCompare, parseComments, parseResponses, diffParagraphs } from '../src/engine/compare.js';
import { verifyAll } from '../src/engine/verify.js';
import { buildResponseLetter } from '../src/report/response-letter.js';
import { reportBuffer } from '../src/report/docx-report.js';

const load = (f) => { const b = fs.readFileSync(path.resolve('public/samples', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const read = (f, v = 1) => readDocx(load(f), { fileName: f, version: v });
const xmlText = async (buf) => (await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let out; let A; let B; let C; let R;
beforeAll(async () => {
  [A, B, C, R] = await Promise.all([read('p4-original.docx', 1), read('p4-revised.docx', 2), read('p4-comments.docx'), read('p4-response.docx')]);
  out = await runCompare({ A, B, C, R, bufA: load('p4-original.docx'), bufB: load('p4-revised.docx') });
});
const row = (id) => out.rows.find((r) => r.id === id);

describe('المرحلة 4 — قراءة التعليقات والردود', () => {
  it('يفصل المحرر عن المحكّمين ويحافظ على النص والترتيب', () => {
    expect(out.comments.map((c) => c.id)).toEqual(['E.1', 'R1.1', 'R1.2', 'R1.3', 'R2.1']);
    expect(row('R1.2').comment).toBe('Please perform a sensitivity analysis excluding participants with missing follow-up data.');
    expect(out.comments[0].group.type).toBe('editor');
  });
  it('يربط كل رد بتعليقه', () => {
    expect(out.responses.map((r) => r.id)).toEqual(['E.1', 'R1.1', 'R1.2', 'R1.3', 'R2.1']);
    expect(out.unmatchedResponses).toEqual([]);
  });
  it('يقارن الفقرات', () => {
    const d = diffParagraphs(A, B);
    expect(d.modified.map((m) => m.b.text)).toEqual(expect.arrayContaining(['Outcomes were assessed at 12 weeks by assessors blinded to group allocation.']));
    expect(out.summary.droppedFigures).toEqual([2]);
  });
});

describe('المرحلة 4 — معايير القبول', () => {
  it('(1) الرد يدّعي تصحيح الشكل 1 ولم يُصحح: «بانتظار تعديل» بدليل التسمية غير المتغيرة', () => {
    const r = row('R1.1');
    expect(r.status).toBe('pending_edit');
    expect(r.claims).toBe(true);
    expect(r.reason.en).toMatch(/identical to the original/);
    const f = out.findings.find((x) => x.key === 'compare:R1.1');
    expect(f.evidence.map((e) => e.role)).toEqual(['comments', 'response', 'revised']);
    expect(B.units[f.evidence[2].unitId].text).toBe('Figure 1. Change in HbA1c by group.');
  });

  it('(2) الشكل 2 سقط من النسخة الجديدة: ملاحظة مستقلة بدليل من الأصل، والتعليق المرتبط «بانتظار تعديل»', () => {
    const f = out.findings.find((x) => x.key === 'compare:dropped:figure:2');
    expect(f).toBeTruthy();
    expect(f.evidence[0].role).toBe('original');
    expect(A.units[f.evidence[0].unitId].text).toMatch(/Figure 2/);
    expect(f.fact.en).toMatch(/R2\.1/);
    expect(row('R2.1').status).toBe('pending_edit');
  });

  it('(3) تحليل مطلوب غير متوفر: «يحتاج بيانات أو قرارًا» رغم أن الرد يدّعي تنفيذه', () => {
    const r = row('R1.2');
    expect(r.status).toBe('needs_decision');
    expect(r.analysis).toBe(true);
    expect(r.reason.ar).toMatch(/لا يفترض أن التحليل أُجري/);
    expect(out.findings.find((x) => x.key === 'compare:R1.2').authorData.ar).toMatch(/هل أُجري التحليل/);
  });

  it('تعديل حقيقي يُتحقق منه بموضعه في النسخة المعدلة', () => {
    const r = row('R1.3');
    expect(r.status).toBe('verified_edit');
    expect(B.units[r.location.unitId].text).toMatch(/blinded to group allocation/);
    expect(r.location.label.en).toMatch(/Methods/);
  });

  it('كل الأدلة تجتاز التحقق البرمجي', () => {
    expect(verifyAll(out.findings, out.maps).rejected).toEqual([]);
  });

  it('بدون خطاب رد: كل التعليقات «بانتظار تعديل» بسبب غياب الرد', async () => {
    const o = await runCompare({ A, B, C });
    expect(new Set(o.rows.map((r) => r.status))).toEqual(new Set(['pending_edit']));
    expect(o.rows.every((r) => r.response === null)).toBe(true);
  });
});

describe('المرحلة 4 — خطاب الرد Word', () => {
  const run = () => ({ createdAt: new Date().toISOString(), compare: { rows: out.rows, summary: out.summary, versions: { a: { name: 'p4-original.docx', version: 1 }, b: { name: 'p4-revised.docx', version: 2 } } } });

  it('مسودة عمل: ينقل الرد كما هو، يظلل غير المتحقق، ولا يضيف ادعاء تنفيذ', async () => {
    const buf = await buildResponseLetter({ project: { synthetic: true }, run: run(), lang: 'en' });
    const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
    const text = await xmlText(buf);
    expect(text).toMatch(/WORKING DRAFT/);
    expect(text).toContain('We have corrected the y-axis label of Figure 1.');
    expect(text).toMatch(/Nabil AI check — Change pending/);
    expect(text).toMatch(/Nabil AI check — Needs data or decision/);
    expect(xml).toMatch(/w:highlight w:val="yellow"/);
    // لا يكتب البرنامج «we performed/added» من عنده: كل ورود لها مصدره رد المؤلف
    const performed = (text.match(/We performed/g) || []).length;
    expect(performed).toBe(1);
    expect(text).toContain('Section: Methods — paragraph 3');
    expect(text).toMatch(/Tracking table/);
  });

  it('الخطاب بالعربية يعمل', async () => {
    const text = await xmlText(await buildResponseLetter({ project: {}, run: run(), lang: 'ar' }));
    expect(text).toMatch(/مسودة عمل/);
    expect(text).toMatch(/جدول المتابعة/);
  });

  it('التقرير العام يعرض أدوار الملفات الأربعة', async () => {
    const r = { ...run(), engineVersion: 'e', rulesVersion: 'r', options: { path: 'compare', articleType: 'original' }, files: [{ role: 'original', fileName: 'a', version: 1, sha256: 'x' }, { role: 'revised', fileName: 'b', version: 2, sha256: 'y' }, { role: 'comments', fileName: 'c', version: 1, sha256: 'z' }], checks: [], findings: out.findings, unverified: [], requirements: [], coverage: { manuscript: [], guidelines: [] }, notes: [] };
    const text = await xmlText(await reportBuffer({ project: { name: 'P4' }, run: r, lang: 'en' }));
    expect(text).toMatch(/Original version/);
    expect(text).toMatch(/Revised version/);
    expect(text).toMatch(/Reviewer comments/);
  });
});

describe('المرحلة 4 — تقسيم صيغ أخرى', () => {
  it('تعليقات بلا ترقيم: كل فقرة تعليق، وعناوين المحكّم بالعربية', () => {
    const map = { units: {
      P1: { id: 'P1', kind: 'para', text: 'المحكم 1' }, P2: { id: 'P2', kind: 'para', text: 'العينة صغيرة.' }, P3: { id: 'P3', kind: 'para', text: 'وضحوا طريقة التعمية.' },
      P4: { id: 'P4', kind: 'para', text: 'Reviewer #2' }, P5: { id: 'P5', kind: 'para', text: 'Comment 1: Add a flow diagram.' },
    } };
    expect(parseComments(map).map((c) => [c.id, c.text])).toEqual([['R1.1', 'العينة صغيرة.'], ['R1.2', 'وضحوا طريقة التعمية.'], ['R2.1', 'Add a flow diagram.']]);
    const resp = parseResponses({ units: { P1: { id: 'P1', kind: 'para', text: 'Reviewer 2' }, P2: { id: 'P2', kind: 'para', text: 'Comment 1: Add a flow diagram.' }, P3: { id: 'P3', kind: 'para', text: 'Response: We added Figure 1.' }, P4: { id: 'P4', kind: 'para', text: 'It shows the flow.' } } });
    expect(resp).toHaveLength(1);
    expect(resp[0].id).toBe('R2.1');
    expect(resp[0].text).toBe('We added Figure 1. It shows the flow.');
  });
});
