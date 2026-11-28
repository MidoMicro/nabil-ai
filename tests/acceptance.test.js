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
const run = (ms, g, opts = {}, tpl = null) => runAnalysis({
  manuscript: { buf: load(ms), fileName: ms, version: 1, sha256: 'test' },
  guidelines: g ? { buf: load(g), fileName: g, version: 1, sha256: 'test' } : null,
  template: tpl ? { buf: load(tpl), fileName: tpl, version: 1, sha256: 'test' } : null,
  options: { path: 'both', articleType: 'original', reportLang: 'ar', ...opts },
  pdfjs,
  pdfOptions: { standardFontDataUrl: path.resolve('node_modules/pdfjs-dist/standard_fonts') + '/' },
});
// فحوص المرحلة 1 فقط (المرحلة 2 أضافت فحوصًا أخرى لها اختباراتها الخاصة)
const PHASE1 = /^(journal:keywords_count|review:(figure|table)_|review:ratio_mismatch)/;
const actionable = (r) => r.findings.filter((f) => PHASE1.test(f.key) && !['compliant', 'not_applicable'].includes(f.status));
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
    const msKeys = (r) => r.findings.filter((f) => f.path === 'review' && PHASE1.test(f.key)).map((f) => `${f.key}|${f.status}|${f.fact.en}`).sort();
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
    expect(r.findings.filter((f) => f.path === 'review' && PHASE1.test(f.key))).toHaveLength(2);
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
    expect(r.findings.filter((f) => f.path === 'journal')).toHaveLength(0);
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

// ======================= المرحلة 2 =======================
describe('المرحلة 2 — بحث أصلي مع دليل يحدد الطول حسب نوع المقال', () => {
  let r;
  beforeAll(async () => { r = await run('p2-manuscript-original.docx', 'p2-guidelines.pdf'); });
  const k = (key) => r.findings.find((f) => f.key === key);

  it('الاستشهادات: إحالة بلا مرجع، مرجع بلا إحالة، ترتيب الظهور، والرقم المرفوع يُحتسب', () => {
    expect(k('review:citation_no_ref:8').status).toBe('needs_edit');
    expect(k('review:citation_no_ref:8').evidence[0].excerpt).toContain('[8]');
    expect(k('review:ref_not_cited:7').status).toBe('needs_edit');
    expect(k('review:citation_order:6').status).toBe('recommendation');
    expect(k('review:ref_not_cited:5')).toBeUndefined(); // 5 مستشهد به كرقم مرفوع
    expect(r.info.citations.style).toBe('numeric');
  });

  it('جدول مضمّن كصورة يظهر كقيد تحقق', () => {
    expect(k('review:table_as_image:2').status).toBe('needs_verification');
    expect(k('review:table_as_image:1')).toBeUndefined();
  });

  it('شرط خاص بنوع المقال واستثناء من العدّ: 3000 كلمة باستثناء الملخص والمراجع والجداول والتسميات', () => {
    const f = k('journal:main_words');
    expect(f.status).toBe('compliant');
    expect(f.requirement.limit.en).toContain('3000');
    expect(f.fact.en).toMatch(/excluding abstract, references, tables, figure\/table legends/);
    // بدون الاستثناءات كان سيتجاوز الحد
    const m = r.info.words.main;
    expect(m.body + m.abstract + m.references + m.tables + m.figure_legends + m.declarations).toBeGreaterThan(3000);
  });

  it('الملخص 270 كلمة مقابل حد 250 → يحتاج تعديلًا', () => {
    const f = k('journal:abstract_words');
    expect(f.status).toBe('needs_edit');
    expect(f.fact.en).toContain('270');
  });

  it('الإقرارات: الناقص فقط، ومسار المجلة لما يذكره الدليل', () => {
    expect(k('review:declaration_missing:funding').status).toBe('needs_author_data');
    expect(k('review:declaration_missing:contributions')).toBeDefined();
    expect(k('journal:declaration_missing:data').requirement.text).toMatch(/data availability/);
    expect(k('journal:declaration_missing:ai')).toBeDefined();
    for (const present of ['ethics', 'consent', 'coi']) {
      expect(r.findings.some((f) => f.key.endsWith(`declaration_missing:${present}`))).toBe(false);
    }
  });

  it('اللغة السببية في الاستنتاج توصية مسندة، والأقسام كلها موجودة', () => {
    const f = r.findings.find((x) => x.key.startsWith('review:causal_language'));
    expect(f.status).toBe('recommendation');
    expect(f.evidence[0].excerpt).toContain('prevents');
    expect(r.findings.some((x) => x.key.startsWith('review:section_missing'))).toBe(false);
  });

  it('كل الأدلة تحققت', () => { expect(r.unverified).toEqual([]); });
});

describe('المرحلة 2 — تعارض بين الدليل والقالب', () => {
  it('حد الملخص 250 في الدليل و300 في القالب → يحتاج تحققًا مع النصين', async () => {
    const r = await run('p2-manuscript-original.docx', 'p2-guidelines.pdf', {}, 'p2-template.docx');
    const f = r.findings.find((x) => x.key === 'journal:abstract_words');
    expect(f.status).toBe('needs_verification');
    expect(f.requirement.texts.map((t) => t.limit.en).sort()).toEqual(['at most 250 words', 'at most 300 words']);
    expect(f.evidence.map((e) => e.role)).toEqual(expect.arrayContaining(['guidelines', 'template']));
    expect(r.unverified).toEqual([]);
  });
});

describe('المرحلة 2 — مراجعة سردية', () => {
  let r;
  beforeAll(async () => { r = await run('p2-manuscript-review.docx', 'p2-guidelines.pdf', { articleType: 'narrative_review' }); });
  it('لا تُطبق متطلبات البحث الأصلي: لا طرق ولا أخلاقيات', () => {
    expect(r.findings.some((f) => /section_missing:(methods|results|discussion)/.test(f.key))).toBe(false);
    expect(r.findings.some((f) => /declaration_missing:(ethics|consent)/.test(f.key))).toBe(false);
  });
  it('حد الطول المطبق هو بند المراجعات (5000)', () => {
    const f = r.findings.find((x) => x.key === 'journal:main_words');
    expect(f.requirement.limit.en).toContain('5000');
    expect(f.status).toBe('compliant');
  });
  it('لا ملاحظات تحتاج إجراء في هذه المخطوطة النظيفة', () => {
    expect(r.findings.filter((f) => !['compliant', 'not_applicable'].includes(f.status))).toEqual([]);
  });
});

describe('المرحلة 2 — نفس البحث الأصلي لو اختير نوع «مراجعة سردية»', () => {
  it('ينتقل حد الطول إلى 5000 ولا يُطلب إقرار الأخلاقيات', async () => {
    const r = await run('p2-manuscript-original.docx', 'p2-guidelines.pdf', { articleType: 'narrative_review' });
    expect(r.findings.find((x) => x.key === 'journal:main_words').requirement.limit.en).toContain('5000');
    expect(r.requirements.find((q) => q.declaration === 'ethics').applicability.applies).toBe(false);
  });
});

describe('تقرير Word للمرحلة 2 (مع قالب)', () => {
  for (const lang of ['ar', 'en']) {
    it(`يتضمن القالب والتعارض والاستثناءات (${lang})`, async () => {
      const r = await run('p2-manuscript-original.docx', 'p2-guidelines.pdf', {}, 'p2-template.docx');
      const buf = await reportBuffer({ project: { name: 'P2', journal: 'Synthetic', synthetic: true }, run: r, lang });
      const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
      const text = xml.replace(/<[^>]+>/g, '');
      expect(text).toContain('p2-template.docx');
      expect(text).toContain('maximum 300 words');
      expect(text).toContain(lang === 'ar' ? 'قالب المجلة' : 'Journal template');
    });
  }
});

// ======================= المرحلة 3: التجهيز المعتمد =======================
import { buildPlan, opsFromPlan } from '../src/editor/plan.js';
import { prepareManuscript } from '../src/editor/prepare.js';
import { applyEdits } from '../src/editor/docx-edit.js';
import { changesLogBuffer } from '../src/report/changes-log.js';

describe('المرحلة 3 — خطة التعديل وتطبيقها', () => {
  let r, items, out, r2;
  const decisions = {};
  beforeAll(async () => {
    r = await run('synthetic-manuscript-en.docx', 'synthetic-guidelines-3to6.pdf');
    items = buildPlan(r);
    for (const i of items) {
      if (i.kind === 'keywords') decisions[i.key] = { decision: 'approved', input: { keep: i.fix.items.slice(0, 6) } };
      else if (i.kind === 'ratio') decisions[i.key] = { decision: 'approved', input: { choice: 'table' } };
      else if (i.kind === 'caption') decisions[i.key] = { decision: 'approved', input: { text: 'Distribution of infection by surgical duration.' } };
      else if (i.key.endsWith(':funding')) decisions[i.key] = { decision: 'approved', input: { text: 'This synthetic study received no external funding.' } };
      else if (i.key.endsWith(':ethics')) decisions[i.key] = { decision: 'rejected' };
      else decisions[i.key] = { decision: 'deferred' };
    }
    out = await prepareManuscript({ origBuf: load('synthetic-manuscript-en.docx'), fileName: 'm.docx', version: 1, items, decisions, layout: r.info.layout, lang: 'ar' });
    r2 = await runAnalysis({ manuscript: { buf: out.clean.slice(0), fileName: 'm.docx', version: 2, sha256: 't' }, guidelines: { buf: load('synthetic-guidelines-3to6.pdf'), fileName: 'g.pdf', version: 1, sha256: 't' }, options: { path: 'both', articleType: 'original' }, pdfjs, pdfOptions: { standardFontDataUrl: path.resolve('node_modules/pdfjs-dist/standard_fonts') + '/' } });
  });
  const open = (x) => r2.findings.filter((f) => !['compliant', 'not_applicable'].includes(f.status)).map((f) => f.key);

  it('البنود تُبنى من الملاحظات بأنواعها', () => {
    const kinds = new Set(items.map((i) => i.kind));
    for (const k of ['ratio', 'keywords', 'caption', 'declaration', 'manual']) expect(kinds.has(k)).toBe(true);
  });
  it('المعتمد طُبّق وحُلّت ملاحظاته بعد إعادة الفحص', () => {
    expect(open()).not.toContain('review:ratio_mismatch:T1:2:0.07');
    expect(open()).not.toContain('journal:keywords_count');
    expect(open()).not.toContain('review:figure_ref_no_caption:2');
    expect(open()).not.toContain('review:declaration_missing:funding');
    expect(r2.findings.find((f) => f.key === 'journal:keywords_count').status).toBe('compliant');
  });
  it('المرفوض والمؤجل لم يتغيرا', () => {
    expect(open()).toContain('review:declaration_missing:ethics');
    expect(open()).toContain('review:declaration_missing:consent');
  });
  it('التحقق: كل ما لم يُعتمد تغييره بقي كما هو (أرقام، جداول، صور، تسميات، مراجع، فقرات)', () => {
    expect(out.verification.pass).toBe(true);
    expect(out.verification.checks.map((c) => c.id)).toEqual(['numbers', 'tables', 'drawings', 'captions', 'references', 'paragraphs']);
    expect(out.verification.reviewReadable).toBe(true);
  });
  // نظام الألوان المعتمد: أحمر = جديد/معدّل، أخضر مشطوب = محذوف، أزرق = قرار المؤلف.
  it('نسخة المراجعة ملوّنة بالنظام المعتمد، والنظيفة بلا تلوين', async () => {
    const xr = await (await JSZip.loadAsync(out.review)).file('word/document.xml').async('string');
    const xc = await (await JSZip.loadAsync(out.clean)).file('word/document.xml').async('string');
    expect(xr).toContain('w:val="C00000"');
    expect(xr).toContain('w:val="1F7A1F"');
    expect(xr).toContain('<w:strike/>');
    expect(xr).toContain('w:val="1F5F8B"');
    expect(xr).not.toContain('w:val="yellow"');
    for (const c of ['C00000', '1F7A1F', '1F5F8B']) expect(xc).not.toContain(`w:val="${c}"`);
    expect(xc).toContain('0.7%');
  });
  it('لا يُضاف إقرار بدون نص المؤلف: الموافقة بلا نص لا تُطبَّق', () => {
    const it2 = items.find((i) => i.key.endsWith(':consent'));
    const { ops } = opsFromPlan([it2], { [it2.key]: { decision: 'approved', input: {} } }, r.info.layout, 'ar');
    expect(ops.some((o) => o.type === 'insertBefore' && o.id === 'declarations')).toBe(false);
    expect(ops.some((o) => o.type === 'markBefore')).toBe(true);
  });
  it('نص مكرر في الموضع يوقف التطبيق ولا يخمّن', async () => {
    const res = await applyEdits(load('synthetic-manuscript-en.docx'), [{ id: 'x', type: 'replace', unitId: 'P6', oldText: 'group', newText: 'arm' }], 'clean');
    expect(res.results[0]).toMatchObject({ ok: false, reason: 'ambiguous' });
  });
  it('سجل التغييرات يُنشأ بالعربية والإنجليزية', async () => {
    for (const lang of ['ar', 'en']) {
      const buf = await changesLogBuffer({ rows: out.rows, verification: out.verification, fileName: 'm.docx', baseVersion: 1, newVersion: 2, lang });
      const t = (await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string')).replace(/<[^>]+>/g, '');
      expect(t).toContain(lang === 'ar' ? 'سجل التغييرات' : 'Change log');
      expect(t).toContain('0.7%');
    }
  });
});

describe('المرحلة 3 — مخطوطة عربية ومراجع قبل القائمة', () => {
  it('إقرار عربي يُدرج بعنوان عربي قبل المراجع، وتسمية «الشكل 2:»', async () => {
    const r = await run('synthetic-manuscript-ar.docx', 'synthetic-guidelines-3to6.pdf');
    const items = buildPlan(r);
    const d = {};
    for (const i of items) {
      if (i.key.endsWith(':funding')) d[i.key] = { decision: 'approved', input: { text: 'لم تتلقَّ هذه الدراسة الاصطناعية أي تمويل.' } };
      if (i.kind === 'caption') d[i.key] = { decision: 'approved', input: { text: 'توزيع العدوى حسب مدة الجراحة.' } };
    }
    const out = await prepareManuscript({ origBuf: load('synthetic-manuscript-ar.docx'), fileName: 'a.docx', version: 1, items, decisions: d, layout: r.info.layout, lang: 'ar' });
    expect(out.verification.pass).toBe(true);
    const ms2 = await readDocx(out.clean.slice(0), { fileName: 'a.docx', version: 2 });
    const texts = ms2.blocks.filter((b) => b.type === 'para').map((b) => b.text);
    const iRef = texts.indexOf('المراجع');
    expect(texts.indexOf('التمويل')).toBeGreaterThan(-1);
    expect(texts.indexOf('التمويل')).toBeLessThan(iRef);
    expect(texts).toContain('الشكل 2: توزيع العدوى حسب مدة الجراحة.');
  });
});
