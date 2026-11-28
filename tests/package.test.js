// المرحلة 5: فحص حزمة التقديم — اتساق بيانات الهوية والتعمية وقائمة الملفات.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readDocx } from '../src/readers/docx.js';
import { checkRequiredFiles, checkTitle, checkAuthors, checkBlinding, identityFrom } from '../src/engine/checks/package.js';
import { normalizeName, splitAuthors, looksLikeAuthorLine } from '../src/readers/front.js';

const load = async (f) => {
  const b = fs.readFileSync(path.resolve('public/samples', f));
  return readDocx(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { fileName: f, version: 1 });
};
let ms, tp, blinded, clean;
beforeAll(async () => {
  [ms, tp, blinded, clean] = await Promise.all([load('p5-manuscript.docx'), load('p5-title-page.docx'), load('p5-blinded.docx'), load('p5-blinded-clean.docx')]);
});

describe('قراءة بداية المستند', () => {
  it('تمييز سطر الأسماء من سطر الانتماء ومن جملة عادية', () => {
    expect(looksLikeAuthorLine('Sara N. Halabi, Omar F. Darwish, Lina K. Mansour')).toBe(true);
    expect(looksLikeAuthorLine('Department of Microbiology, Faculty of Medicine, Al-Noor University')).toBe(false);
    expect(looksLikeAuthorLine('Rodent-borne viruses remain a public health concern in several regions.')).toBe(false);
    expect(splitAuthors('Sara N. Halabi1, Omar F. Darwish2 and Lina K. Mansour1')).toEqual(['Sara N. Halabi', 'Omar F. Darwish', 'Lina K. Mansour']);
  });

  it('يستخرج العنوان والمؤلفين والانتماء وبيانات الاتصال', () => {
    expect(ms.front.title).toContain('Rodent Reservoirs');
    expect(ms.front.authors).toHaveLength(3);
    expect(tp.front.affiliations[0]).toContain('Al-Noor University');
    expect(tp.front.emails).toHaveLength(1);
    expect(tp.front.orcids).toHaveLength(1);
  });

  it('يقرأ خصائص المستند', () => {
    expect(blinded.docProps.creator).toBeTruthy();
  });
});

describe('اتساق بيانات الهوية', () => {
  it('يمسك اختلاف العنوان ويعرض الصيغتين بلا ترجيح', () => {
    const [f] = checkTitle(ms, tp);
    expect(f.key).toBe('package:title_mismatch');
    expect(f.status).toBe('needs_edit');
    expect(f.fact.en).toContain("Rodent Reservoirs and Human Exposure\"");
    expect(f.fact.en).toContain('Human Exposures');
    expect(f.action.en).toContain('author’s decision');
    expect(f.evidence).toHaveLength(2);
  });

  it('عنوان متطابق لا يُنتج ملاحظة', () => {
    expect(checkTitle(ms, ms)).toEqual([]);
  });

  it('يمسك اختلاف الترتيب ويميّزه عن اختلاف القائمة، ولا يغيّر شيئًا تلقائيًا', () => {
    const [f] = checkAuthors(ms, tp);
    expect(f.key).toBe('package:author_order_mismatch');
    expect(f.authorData.ar).toContain('إلا بقرارك');
    expect(f.fact.en).toContain('Sara N. Halabi');
  });

  it('غياب الأسماء يُنتج «يحتاج تحققًا» لا «مطابق»', () => {
    const [f] = checkAuthors(ms, { fileName: 'x', version: 1, front: { authors: [], scanned: 0 }, units: {} });
    expect(f.key).toBe('package:authors_unreadable');
    expect(f.status).toBe('needs_verification');
  });
});

describe('فحص التعمية', () => {
  const id = () => identityFrom(tp, ms);

  it('يمسك الأسماء والانتماء والبريد وخصائص المستند والشكر', () => {
    const keys = checkBlinding(blinded, id()).map((f) => f.key);
    expect(keys).toContain('package:blind_docprops');
    expect(keys).toContain('package:blind_names');
    expect(keys).toContain('package:blind_affiliations');
    expect(keys).toContain('package:blind_contacts');
    expect(keys).toContain('package:blind_acknowledgements');
    expect(keys).not.toContain('package:blind_clean');
  });

  it('النسخة النظيفة من النص: النتيجة بيان نطاق لا شهادة تعمية', () => {
    const noProps = { ...clean, docProps: {} };
    const out = checkBlinding(noProps, id());
    expect(out).toHaveLength(1);
    expect(out[0].key).toBe('package:blind_clean');
    expect(out[0].status).toBe('needs_verification');
    expect(out[0].assessment.ar).toContain('نتيجة نطاق لا شهادة تعمية');
    expect(out[0].scope.ar).toContain('الترويسة والتذييل');
  });

  it('اسم من كلمة واحدة لا يُستعمل في المطابقة (تجنّب الإنذار الخاطئ)', () => {
    const out = checkBlinding({ ...clean, docProps: {} }, { names: ['Sara'], affiliations: [] });
    expect(out.map((f) => f.key)).not.toContain('package:blind_names');
  });

  it('normalizeName يتجاهل النقاط والتشكيل', () => {
    expect(normalizeName('Sara N. Halabi')).toBe('sara n halabi');
  });
});

describe('قائمة الملفات المطلوبة', () => {
  it('بلا دليل: القائمة أساسية ومعلن أنها ليست شرط مجلة', () => {
    const { findings, info } = checkRequiredFiles(['manuscript']);
    expect(info.fromGuide).toBe(false);
    expect(findings.find((f) => f.key === 'package:file_missing:titlePage').scope.ar).toContain('لا شرط مجلة');
    expect(findings.map((f) => f.key)).toContain('package:file_missing:coverLetter');
    expect(findings.map((f) => f.key)).not.toContain('package:file_missing:manuscript');
  });

  it('التحكيم المعمّى يجعل نسخة التحكيم مطلوبة', () => {
    const f = checkRequiredFiles(['manuscript'], { doubleBlind: true }).findings.find((x) => x.key === 'package:file_missing:blinded');
    expect(f.status).toBe('needs_edit');
  });

  it('قائمة من الدليل تُستعمل بدل الأساسية', () => {
    const { findings, info } = checkRequiredFiles(['manuscript'], { guidelineFiles: [{ role: 'coverLetter', ar: 'خطاب التغطية', en: 'Cover letter', required: true }] });
    expect(info.fromGuide).toBe(true);
    expect(findings).toHaveLength(1);
    expect(findings[0].assessment.en).toContain('uploaded guidelines');
  });
});

describe('المسار كاملًا عبر المحرك', () => {
  const buf = (f) => { const b = fs.readFileSync(path.resolve('public/samples', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const file = (f) => ({ buf: buf(f), fileName: f, version: 1, sha256: 'x' });

  it('يقرأ الملفات ويُخرج ملاحظات موثقة ويعلن نطاق كل فحص', async () => {
    const { runAnalysis } = await import('../src/engine/run.js');
    const r = await runAnalysis({
      manuscript: file('p5-manuscript.docx'),
      guidelines: null,
      packageFiles: { titlePage: file('p5-title-page.docx'), blinded: file('p5-blinded.docx'), coverLetter: file('p5-cover-letter.docx') },
      options: { path: 'package', articleType: 'narrative_review', reportLang: 'ar' },
    });
    const ids = r.checks.map((c) => c.id);
    for (const id of ['read_package', 'package_files', 'package_identity', 'package_blinding']) expect(ids).toContain(id);
    expect(r.checks.every((c) => c.status !== 'failed')).toBe(true);
    for (const id of ['package_files', 'package_identity', 'package_blinding']) {
      expect(r.checks.find((c) => c.id === id).scope).toBeTruthy();
    }
    const keys = r.findings.map((f) => f.key);
    expect(keys).toContain('package:title_mismatch');
    expect(keys).toContain('package:author_order_mismatch');
    expect(keys).toContain('package:blind_names');
    expect(keys).toContain('package:file_missing:supplementary');
    expect(r.unverified).toHaveLength(0);           // كل مقتطف تحقق منه البرنامج
    expect(r.findings.every((f) => f.path === 'package')).toBe(true);
    expect(r.files.map((f) => f.role)).toContain('title_page' in r ? 'titlePage' : 'titlePage');
  });

  it('بلا صفحة عنوان ولا نسخة تحكيم: الفحصان «تُخطّيا» بسبب معلن لا «مطابق»', async () => {
    const { runAnalysis } = await import('../src/engine/run.js');
    const r = await runAnalysis({
      manuscript: file('p5-manuscript.docx'), guidelines: null, packageFiles: {},
      options: { path: 'package', articleType: 'narrative_review', reportLang: 'ar' },
    });
    for (const id of ['package_identity', 'package_blinding']) {
      const c = r.checks.find((x) => x.id === id);
      expect(c.status).toBe('skipped');
      expect(c.reason.ar).toBeTruthy();
    }
    expect(r.findings.some((f) => f.status === 'compliant')).toBe(false);
  });
});

describe('التقرير', () => {
  it('يسمّي أدوار ملفات الحزمة ويذكر المسار', async () => {
    const { reportBuffer } = await import('../src/report/docx-report.js');
    const JSZip = (await import('jszip')).default;
    const run = {
      id: 'r', createdAt: new Date().toISOString(), options: { path: 'package' },
      findings: [], checks: [], coverage: { manuscript: [], guidelines: [] }, engineVersion: 'e', rulesVersion: 'r',
      files: [
        { role: 'manuscript', fileName: 'm.docx', version: 1, sha256: 'a'.repeat(64) },
        { role: 'titlePage', fileName: 'tp.docx', version: 1, sha256: 'b'.repeat(64) },
        { role: 'blinded', fileName: 'bl.docx', version: 1, sha256: 'c'.repeat(64) },
      ],
    };
    const zip = await JSZip.loadAsync(await reportBuffer({ project: { name: 'P', articleType: 'narrative_review' }, run, lang: 'ar' }));
    const text = (await zip.file('word/document.xml').async('string')).replace(/<[^>]+>/g, '');
    expect(text).toContain('فحص حزمة التقديم');
    expect(text).toContain('صفحة العنوان');
    expect(text).toContain('نسخة التحكيم المعمّاة');
    expect(text).not.toContain('titlePage');
  });
});
