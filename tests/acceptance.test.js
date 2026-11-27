// اختبارات القبول للمرحلة 1 (القسم 13 من المواصفات) على ملفات اصطناعية.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { runAnalysis } from '../src/engine/run.js';
import { verifyFinding } from '../src/engine/verify.js';
import { readDocx } from '../src/readers/docx.js';
import { openDocxSafely, FileRejected } from '../src/readers/guard.js';
import { extractRequirements } from '../src/engine/guidelines.js';
import { splitKeywords } from '../src/engine/checks/keywords.js';
import { reportBuffer } from '../src/report/docx-report.js';

const S = path.resolve('public/samples');
const load = (f) => { const b = fs.readFileSync(path.join(S, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const run = (ms, g, opts = {}) => runAnalysis({
  manuscript: { buf: load(ms), fileName: ms, version: 1, sha256: 'test' },
  guidelines: g ? { buf: load(g), fileName: g, version: 1, sha256: 'test' } : null,
  options: { path: 'both', articleType: 'original', reportLang: 'ar', ...opts },
  pdfjs,
  pdfOptions: { standardFontDataUrl: path.resolve('node_modules/pdfjs-dist/standard_fonts') + '/' },
});
const actionable = (r) => r.findings.filter((f) => !['compliant', 'not_applicable'].includes(f.status));
const byKey = (r, prefix) => r.findings.find((f) => f.key.startsWith(prefix));

describe('المرحلة 1 — المخطوطة الإنجليزية مع دليل 3–6', () => {
  let r;
  beforeAll(async () => { r = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-3to6.pdf'); });

  it('تخرج ثلاث ملاحظات مسندة بالضبط', () => {
    expect(actionable(r).map((f) => f.key).sort()).toEqual([
      'journal:keywords_count',
      'review:figure_ref_no_caption:2',
      'review:ratio_mismatch:T1:2:0.07',
    ]);
    expect(r.unverified).toEqual([]);
  });

  it('ملاحظة الكلمات المفتاحية: 8 مقابل 3–6، يحتاج تعديلًا، مع نص الشرط وصفحته', () => {
    const f = byKey(r, 'journal:keywords_count');
    expect(f.status).toBe('needs_edit');
    expect(f.fact.ar).toContain('8');
    expect(f.requirement.text).toMatch(/3-6 keywords/);
    expect(f.requirement.label.ar).toBe('صفحة 4');
    expect(f.requirement.obligation.ar).toBe('إلزامي');
    expect(f.action.ar).toContain('6');
  });

  it('ملاحظة الشكل 2: موضع الإحالة في قسم النتائج مع مقتطف مطابق', () => {
    const f = byKey(r, 'review:figure_ref_no_caption:2');
    expect(f.evidence[0].label.en).toMatch(/Results/);
    expect(f.evidence[0].excerpt).toContain('Figure 2');
    expect(f.scope.ar).toContain('بحثت');
  });

  it('ملاحظة النسبة: 0.07% في الملخص مقابل 0.7% في الجدول لنفس البند، بلا حكم على القيمة الصحيحة', () => {
    const f = byKey(r, 'review:ratio_mismatch');
    expect(f.status).toBe('needs_verification');
    expect(f.priority).toBe('high');
    expect(f.fact.en).toContain('0.07%');
    expect(f.fact.en).toContain('0.7%');
    expect(f.evidence[0].label.en).toMatch(/Abstract/);
    expect(f.evidence[1].excerpt).toBe('0.7%');
    expect(f.evidence[2].excerpt).toBe('Postoperative wound infection');
  });

  it('القيم المتسقة لا تولّد ملاحظات (2.4% و 3.2% و 3.5%)', () => {
    expect(r.info.ratios.consistent).toBe(3);
  });

  it('الشكل 1 له إحالة وتسمية فلا ملاحظة عليه', () => {
    expect(r.findings.some((f) => f.key.includes('figure') && f.key.endsWith(':1'))).toBe(false);
  });
});

describe('تبديل الدليل بآخر يسمح بـ 8', () => {
  it('تتغير ملاحظة الكلمات إلى «مطابق» وتبقى ملاحظتا المخطوطة كما هما', async () => {
    const a = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-3to6.pdf');
    const b = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-max8.pdf');
    expect(byKey(a, 'journal:keywords_count').status).toBe('needs_edit');
    expect(byKey(b, 'journal:keywords_count').status).toBe('compliant');
    const msKeys = (r) => r.findings.filter((f) => f.path === 'review').map((f) => `${f.key}|${f.status}|${f.fact.en}`).sort();
    expect(msKeys(b)).toEqual(msKeys(a));
    expect(msKeys(b)).toHaveLength(2);
  });
});

describe('دليل لا يمكن استخراج نصه', () => {
  it('يظهر قيد التغطية ولا يُحكم على الكلمات المفتاحية', async () => {
    const r = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-scanned.pdf');
    expect(r.coverage.guidelines.some((l) => l.code === 'scanned_all')).toBe(true);
    const f = byKey(r, 'journal:keywords_count');
    expect(f.status).toBe('needs_verification');
    expect(f.statusReason.ar).toContain('تعذر قراءة');
    expect(r.checks.find((c) => c.id === 'extract_requirements').status).toBe('failed');
    // ملاحظتا المخطوطة باقيتان
    expect(r.findings.filter((f) => f.path === 'review')).toHaveLength(2);
  });
});

describe('مخطوطة عربية (أرقام عربية-هندية وفاصلة عربية)', () => {
  it('تكتشف الملاحظات الثلاث', async () => {
    const r = await run('synthetic-manuscript-ar.docx', 'synthetic-guidelines-3to6.pdf');
    expect(actionable(r).map((f) => f.key.split(':').slice(0, 2).join(':')).sort()).toEqual([
      'journal:keywords_count', 'review:figure_ref_no_caption', 'review:ratio_mismatch',
    ]);
    expect(r.info.keywords.count).toBe(7);
    expect(byKey(r, 'review:ratio_mismatch').evidence[0].excerpt).toContain('٠٫٠٧٪');
  });
});

describe('المسارات', () => {
  it('مسار المراجعة وحده لا يحكم على الكلمات المفتاحية', async () => {
    const r = await run('synthetic-manuscript-en.docx', null, { path: 'review' });
    expect(byKey(r, 'journal:')).toBeUndefined();
    expect(r.info.keywords.count).toBe(8);
  });
  it('مسار المطابقة بلا دليل: الفحص لم يُشغّل مع السبب', async () => {
    const r = await run('synthetic-manuscript-en.docx', null, { path: 'journal' });
    expect(r.checks.find((c) => c.id === 'read_guidelines').status).toBe('skipped');
    expect(r.findings).toHaveLength(0);
  });
  it('نوع مقال غير مدعوم: ملاحظة صريحة وتشغيل الفحوص العامة', async () => {
    const r = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-3to6.pdf', { articleType: 'other' });
    expect(r.notes[0].ar).toContain('غير مدعوم');
  });
});

describe('استخراج الشروط', () => {
  const g = (text, articleType = 'original') => extractRequirements({ fileName: 'g', version: 1, units: { p1: { id: 'p1', text, label: { ar: 'صفحة 1', en: 'page 1' } } } }, { articleType }).requirements;
  it('صيغ مختلفة للحد', () => {
    expect(g('Please provide between 4 and 8 keywords.')[0]).toMatchObject({ min: 4, max: 8 });
    expect(g('A maximum of 5 keywords is allowed.')[0]).toMatchObject({ max: 5 });
    expect(g('At least 3 keywords should be supplied.')[0]).toMatchObject({ min: 3 });
    expect(g('يجب ألا تزيد الكلمات المفتاحية عن ٥ كلمات.')[0]).toMatchObject({ max: 5, obligation: 'mandatory' });
    expect(g('Provide 5 keywords.')[0]).toMatchObject({ exact: 5, ambiguous: true });
  });
  it('شرط خاص بنوع مقال آخر لا ينطبق', () => {
    const r = g('Review articles must include up to 10 keywords.', 'original')[0];
    expect(r.applicability.applies).toBe(false);
  });
});

describe('تقسيم الكلمات المفتاحية', () => {
  it('يدعم الفواصل العربية والإنجليزية', () => {
    expect(splitKeywords('a; b, c، د؛ هـ.')).toEqual(['a', 'b', 'c', 'د', 'هـ']);
  });
});

describe('نزاهة الأدلة', () => {
  it('المحقق يرفض مقتطفًا غير موجود في المصدر', async () => {
    const ms = await readDocx(load('synthetic-manuscript-en.docx'), { fileName: 'm.docx', version: 1 });
    const fake = { status: 'needs_edit', evidence: [{ role: 'manuscript', fileName: 'm.docx', version: 1, unitId: 'P5', excerpt: 'this text does not exist' }] };
    expect(verifyFinding(fake, { manuscript: ms }).ok).toBe(false);
    const wrongVersion = { status: 'needs_edit', evidence: [{ role: 'manuscript', fileName: 'm.docx', version: 2, unitId: 'P5', excerpt: ms.units.P5.text.slice(0, 10) }] };
    expect(verifyFinding(wrongVersion, { manuscript: ms }).ok).toBe(false);
  });
});

describe('أمان الملفات', () => {
  it('يرفض ملفًا ليس DOCX', async () => {
    await expect(openDocxSafely(new TextEncoder().encode('hello world, not a docx').buffer)).rejects.toBeInstanceOf(FileRejected);
  });
  it('يرفض PDF مقدّمًا كمخطوطة', async () => {
    await expect(openDocxSafely(load('synthetic-guidelines-3to6.pdf'))).rejects.toMatchObject({ code: 'not_docx' });
  });
  it('يرفض ملفًا مضغوطًا ليس Word', async () => {
    const z = new JSZip(); z.file('a.txt', 'x');
    const buf = await z.generateAsync({ type: 'arraybuffer' });
    await expect(openDocxSafely(buf)).rejects.toMatchObject({ code: 'not_docx' });
  });
});

describe('تقرير Word', () => {
  for (const lang of ['ar', 'en']) {
    it(`يُنشأ بالـ${lang} ويحتوي النطاق والأدلة والحدود`, async () => {
      const r = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-scanned.pdf');
      const buf = await reportBuffer({ project: { name: 'Test', journal: 'Synthetic J', synthetic: true }, run: r, lang });
      const zip = await JSZip.loadAsync(buf);
      const xml = await zip.file('word/document.xml').async('string');
      const text = xml.replace(/<[^>]+>/g, '');
      expect(text).toContain('Figure 2');
      expect(text).toContain('0.07%');
      if (lang === 'ar') { expect(text).toContain('حدود التغطية'); expect(text).toContain('ملفات اختبار اصطناعية'); expect(xml).toContain('w:bidi'); }
      else { expect(text).toContain('Coverage limits'); expect(text).toContain('OCR'); }
    });
  }
});
