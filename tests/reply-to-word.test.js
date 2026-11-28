// الخطوة 3أ: تطبيق مسودات الردود المقبولة على ملف Word.
// القاعدة: لا يُطبَّق إلا ما قبله المؤلف صراحةً، وما لا يحمل نصًا بديلًا يُعلَّم ولا يُعدَّل.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { readDocx } from '../src/readers/docx.js';
import { editsFromDrafts } from '../src/editor/reply-edits.js';
import { prepareManuscript } from '../src/editor/prepare.js';
import { manuscriptLayout } from '../src/engine/run.js';

const load = (f) => { const b = fs.readFileSync(path.resolve('public/samples', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

let map; let sentence; let unitId;
beforeAll(async () => {
  map = await readDocx(load('p4-revised.docx'), { fileName: 'p4-revised.docx', version: 2 });
  const u = Object.values(map.units).find((x) => x.kind === 'para' && x.text.length > 60 && !x.text.includes('Figure'));
  unitId = u.id; sentence = u.text.slice(0, 40);
});

const runWith = (drafts, rows) => ({ options: { path: 'compare' }, compare: { rows, drafts } });
const row = (id, num, type = 'reviewer', n = 1) => ({ id, num, group: { type, n }, comment: `Comment ${num} text.`, status: 'pending_edit', location: { unitId, label: { ar: 'م', en: 'L' } } });

describe('تحويل المسودات إلى بنود خطة', () => {
  it('المقبولة ذات التعديل تصير بندًا نصيًا معتمدًا، وبلا تعديل تصير علامة مؤجلة', () => {
    const drafts = {
      C1: { ok: true, decision: 'accepted', reply: 'Thank you.', edit: { unitId, label: { ar: 'م', en: 'L' }, current: sentence, proposed: `${sentence} (clarified)` } },
      C2: { ok: true, decision: 'accepted', reply: 'Thank you.', edit: null, question: 'Was the analysis performed?' },
    };
    const { items, decisions, counts } = editsFromDrafts(runWith(drafts, [row('C1', 1), row('C2', 2)]));
    expect(counts).toEqual({ edits: 1, marks: 1, skipped: 0 });
    expect(items[0].kind).toBe('text');
    expect(decisions['reply:C1']).toEqual({ decision: 'approved', input: { text: `${sentence} (clarified)` } });
    expect(items[1].kind).toBe('manual');
    expect(decisions['reply:C2'].decision).toBe('deferred');
    expect(items[1].authorData.en).toContain('analysis');
    expect(items[0].title.en).toContain('Reviewer 1');
  });

  it('المرفوضة والمعلّقة والمحجوبة لا تدخل الخطة إطلاقًا', () => {
    const drafts = {
      C1: { ok: true, decision: 'rejected', reply: 'x', edit: { unitId, current: sentence, proposed: 'y' } },
      C2: { ok: true, decision: 'pending', reply: 'x', edit: { unitId, current: sentence, proposed: 'y' } },
      C3: { ok: false, decision: 'accepted', reasons: ['claims_unverified_action'] },
    };
    const { items, counts } = editsFromDrafts(runWith(drafts, [row('C1', 1), row('C2', 2), row('C3', 3)]));
    expect(items).toHaveLength(0);
    expect(counts.edits).toBe(0);
  });
});

describe('التطبيق على الملف', () => {
  it('ينتج نسخة نظيفة بالنص الجديد ونسخة مراجعة ملوّنة، ويجتاز التحقق', async () => {
    const drafts = {
      C1: { ok: true, decision: 'accepted', reply: 'Thank you.', edit: { unitId, label: { ar: 'م', en: 'L' }, current: sentence, proposed: `${sentence} [REVISED]` } },
      C2: { ok: true, decision: 'accepted', reply: 'Thank you.', edit: null, question: 'Was the analysis performed?' },
    };
    const { items, decisions } = editsFromDrafts(runWith(drafts, [row('C1', 1), row('C2', 2)]));
    const out = await prepareManuscript({ origBuf: load('p4-revised.docx'), fileName: 'p4-revised.docx', version: 2, items, decisions, layout: manuscriptLayout(map), lang: 'ar' });
    const xc = await (await JSZip.loadAsync(out.clean)).file('word/document.xml').async('string');
    const xr = await (await JSZip.loadAsync(out.review)).file('word/document.xml').async('string');
    expect(xc).toContain('[REVISED]');
    expect(xc).not.toContain('w:val="C00000"');           // النظيفة بلا تلوين
    expect(xr).toContain('w:val="C00000"');               // الجديد أحمر
    expect(xr).toContain('w:val="1F7A1F"');               // المحذوف أخضر مشطوب
    expect(xr).toContain('w:val="1F5F8B"');               // قرار المؤلف أزرق
    expect(out.verification.pass).toBe(true);
    expect(out.results.filter((r) => r.type === 'replace').every((r) => r.ok)).toBe(true);
  });

  it('النسخة الناتجة تُقرأ، ويبقى عدد الأشكال والجداول والمراجع كما هو', async () => {
    const drafts = { C1: { ok: true, decision: 'accepted', reply: 'x', edit: { unitId, current: sentence, proposed: `${sentence} [REVISED]` } } };
    const { items, decisions } = editsFromDrafts(runWith(drafts, [row('C1', 1)]));
    const out = await prepareManuscript({ origBuf: load('p4-revised.docx'), fileName: 'p4-revised.docx', version: 2, items, decisions, layout: manuscriptLayout(map), lang: 'ar' });
    const next = await readDocx(out.clean, { fileName: 'next.docx', version: 3 });
    expect(next.stats.paragraphs).toBe(map.stats.paragraphs);
    expect(next.stats.tables).toBe(map.stats.tables);
    expect(Object.values(next.units).some((u) => u.text.includes('[REVISED]'))).toBe(true);
    expect(out.verification.checks.every((c) => c.pass)).toBe(true);
  });

  it('نص المسودة غير موجود حرفيًا في الملف: لا يُطبَّق ولا يُخمَّن', async () => {
    const drafts = { C1: { ok: true, decision: 'accepted', reply: 'x', edit: { unitId, current: 'a sentence that is not in the file at all', proposed: 'something else' } } };
    const { items, decisions } = editsFromDrafts(runWith(drafts, [row('C1', 1)]));
    const out = await prepareManuscript({ origBuf: load('p4-revised.docx'), fileName: 'p4-revised.docx', version: 2, items, decisions, layout: manuscriptLayout(map), lang: 'ar' });
    const r = out.results.find((x) => x.type === 'replace');
    expect(r.ok).toBe(false);
    const xc = await (await JSZip.loadAsync(out.clean)).file('word/document.xml').async('string');
    expect(xc).not.toContain('something else');
  });
});

describe('دليل الألوان في نسخة المراجعة', () => {
  it('يتصدّر نسخة المراجعة بالألوان الثلاثة، ولا يظهر في النسخة النظيفة', async () => {
    const drafts = { C1: { ok: true, decision: 'accepted', reply: 'x', edit: { unitId, current: sentence, proposed: `${sentence} [REVISED]` } } };
    const { items, decisions } = editsFromDrafts(runWith(drafts, [row('C1', 1)]));
    const out = await prepareManuscript({ origBuf: load('p4-revised.docx'), fileName: 'p4-revised.docx', version: 2, items, decisions, layout: manuscriptLayout(map), lang: 'ar' });
    const xr = await (await JSZip.loadAsync(out.review)).file('word/document.xml').async('string');
    const xc = await (await JSZip.loadAsync(out.clean)).file('word/document.xml').async('string');
    expect(xr).toContain('دليل ألوان نسخة المراجعة');
    expect(xr).toContain('أحمر: نص أُضيف أو عُدِّل');
    expect(xr).toContain('أخضر مشطوب: نص حُذف');
    expect(xr).toContain('أزرق: موضع يحتاج قرارك');
    expect(xr).toContain('احذفها قبل التقديم');
    expect(xc).not.toContain('دليل ألوان');
    // الدليل قبل أول فقرة من المخطوطة
    const text = xr.replace(/<[^>]+>/g, ' ');
    expect(text.indexOf('دليل ألوان')).toBeLessThan(text.indexOf('[REVISED]'));
  });

  it('بالإنجليزية عند اختيار تقرير إنجليزي', async () => {
    const drafts = { C1: { ok: true, decision: 'accepted', reply: 'x', edit: { unitId, current: sentence, proposed: `${sentence} [REVISED]` } } };
    const { items, decisions } = editsFromDrafts(runWith(drafts, [row('C1', 1)]));
    const out = await prepareManuscript({ origBuf: load('p4-revised.docx'), fileName: 'p4-revised.docx', version: 2, items, decisions, layout: manuscriptLayout(map), lang: 'en' });
    const xr = await (await JSZip.loadAsync(out.review)).file('word/document.xml').async('string');
    expect(xr).toContain('Colour guide for this review copy');
    expect(xr).toContain('Green struck through');
  });

  it('ألوان الشاشة مصدرها الملف نفسه، فلا تفترق عنه', async () => {
    const { REVIEW_COLORS } = await import('../src/editor/docx-edit.js');
    expect(REVIEW_COLORS).toEqual({ changed: 'C00000', deleted: '1F7A1F', authorDecision: '1F5F8B' });
    const legend = fs.readFileSync(path.resolve('src/ui/color-legend.js'), 'utf8');
    expect(legend).toContain('REVIEW_COLORS');
    expect(legend).not.toMatch(/#?C00000|#?1F7A1F|#?1F5F8B/); // لا ألوان مكتوبة بأرقامها في الواجهة
  });
});

describe('دليل الألوان صفحة مستقلة', () => {
  it('ينتهي بفاصل صفحة قبل أول فقرة من المخطوطة', () => {
    const src = fs.readFileSync(path.resolve('src/editor/docx-edit.js'), 'utf8');
    const block = src.slice(src.indexOf('legendAtTop(lines, title) {'), src.indexOf('insertAfter(unitId'));
    expect(block).toContain("'w:type', 'page'");
  });
});
