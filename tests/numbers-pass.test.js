// 2ب: تمريرة الأرقام. القيد الذي خلّفه التقسيم: رقمان متعارضان في جزأين مختلفين
// لا تراهما دفعة واحدة (ظهر على ANDV: تجمّع Epuyén، 64% مقابل 21/33).
import { describe, it, expect } from 'vitest';
import { hasDataNumber, buildNumbersPacket, buildPackets, runNumbersPass, verifyContextual } from '../src/ai/contextual.js';

const U = (id, section, text) => [id, { id, kind: 'para', section, text, label: { ar: id, en: id } }];
// محاكاة الحالة الحقيقية: الرقمان في المتن متباعدان (نص مقابل جدول)، وبينهما نص طويل
// يجبر التقسيم على فصلهما. الملخص والخاتمة مستثنيان لأنهما يتكرران في كل دفعة.
const filler = (n) => Array.from({ length: n }, (_, i) => U(`X${i}`, 'body', `Background sentence number ${i} with no data values at all in it whatsoever, written to add length.`));
const map = {
  fileName: 'm.docx', version: 1,
  units: Object.fromEntries([
    U('P1', 'body', 'The Epuyén cluster showed secondary attack in 64% of traced household contacts.'),
    ...filler(40),
    U('P90', 'body', 'Among the Epuyén household contacts, 21/33 developed confirmed infection after exposure.'),
    U('P91', 'body', 'Rodent populations fluctuate with seed masting in the region, which drives spillover.'),
    U('P92', 'references', 'Smith J. Hantavirus outbreak in Patagonia. J Virol. 2019;93:14.'),
    U('P93', 'keywords', 'hantavirus; Andes virus; transmission'),
    U('P94', 'body', 'Transmission was reported in several clusters [3,5] across the region.'),
  ]),
};

describe('اختيار المواضع الحاملة لأرقام', () => {
  it('يميّز أرقام البيانات عن علامات الاستشهاد وعن النص بلا أرقام', () => {
    expect(hasDataNumber('secondary attack in 64% of contacts')).toBe(true);
    expect(hasDataNumber('21/33 developed infection')).toBe(true);
    expect(hasDataNumber('mortality was 14.2 per cent (n = 57)')).toBe(true);
    expect(hasDataNumber('Transmission was reported in several clusters [3,5] across the region.')).toBe(false);
    expect(hasDataNumber('Rodent populations fluctuate with seed masting.')).toBe(false);
  });

  it('يستبعد المراجع والكلمات المفتاحية ويضم الموضعين المتباعدين في حزمة واحدة', () => {
    const pk = buildNumbersPacket(map);
    const ids = pk.units.map((u) => u.id);
    expect(ids).toContain('P1');
    expect(ids).toContain('P90');
    expect(ids).not.toContain('P92');
    expect(ids).not.toContain('P93');
    expect(ids).not.toContain('P91');
    expect(pk.coverage.truncated).toBe(false);
    // الترتيب يتبع ترتيب المستند
    expect(ids.indexOf('P1')).toBeLessThan(ids.indexOf('P90'));
  });

  it('التحليل السياقي المقسّم يفصل الموضعين، وتمريرة الأرقام تجمعهما — وهذا سبب وجودها', () => {
    const plan = buildPackets(map, { maxChars: 1500 });
    expect(plan.batches).toBeGreaterThan(1);
    const together = plan.packets.some((pk) => {
      const ids = pk.units.map((u) => u.id);
      return ids.includes('P1') && ids.includes('P90');
    });
    expect(together).toBe(false);
    const nums = buildNumbersPacket(map).units.map((u) => u.id);
    expect(nums).toEqual(expect.arrayContaining(['P1', 'P90']));
  });

  it('عند تجاوز الحد تُقتطع الأقل كثافة رقمية ويُسجَّل القيد', () => {
    const pk = buildNumbersPacket(map, { maxChars: 140 });
    expect(pk.coverage.truncated).toBe(true);
    expect(pk.coverage.omitted.length).toBeGreaterThan(0);
    expect(pk.coverage.sent + pk.coverage.omitted.length).toBe(pk.coverage.withNumbers);
  });
});

describe('تشغيل تمريرة الأرقام', () => {
  const finding = (cat) => ({ findings: [{
    category: cat, status: 'needs_author_data', priority: 'high',
    title: 'Epuyén secondary attack reported two ways',
    fact: 'The text reports 64% while Table 1 reports 21/33 for the same Epuyén household contacts.',
    assessment: 'The two values should describe the same group.', action: 'Reconcile the two values.',
    evidence: [{ id: 'P1', quote: 'secondary attack in 64% of traced household contacts' },
      { id: 'P90', quote: '21/33 developed confirmed infection' }],
  }] });

  it('طلب واحد، ويحمل scope=numbers، والملاحظة تُقبل بمفتاح مستقل', async () => {
    let calls = 0; let sawScope = null;
    const provider = async ({ scope, parts }) => { calls++; sawScope = { scope, parts }; return { model: 'm', promptVersion: 'contextual-review-1.4', ...finding('consistency') }; };
    const r = await runNumbersPass({ map, provider, lang: 'en' });
    expect(calls).toBe(1);
    expect(sawScope).toEqual({ scope: 'numbers', parts: 1 });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].key).toMatch(/^review:num:consistency:/);
    expect(r.findings[0].evidence.map((e) => e.unitId).sort()).toEqual(['P1', 'P90']);
  });

  it('فئة خارج النطاق تُحجب ولا تُعرض', async () => {
    const provider = async () => ({ model: 'm', ...finding('clarity') });
    const r = await runNumbersPass({ map, provider, lang: 'en' });
    expect(r.findings).toHaveLength(0);
    expect(r.rejected[0].reasons).toContain('category_not_in_scope');
  });

  it('ادعاء الغياب محجوب دائمًا في هذه التمريرة', () => {
    const pk = buildNumbersPacket(map);
    const raw = { findings: [{ category: 'consistency', status: 'needs_verification', priority: 'medium',
      title: 'Denominator missing', fact: 'The denominator for the 64% is not reported anywhere in the manuscript.',
      assessment: 'x', action: 'y',
      evidence: [{ id: 'P1', quote: 'secondary attack in 64%' }, { id: 'P90', quote: '21/33 developed confirmed infection' }] }] };
    const out = verifyContextual(raw, map, pk, { lang: 'en', keyPrefix: 'review:num', only: ['consistency'], forbidAbsence: true });
    expect(out.findings).toHaveLength(0);
    expect(out.rejected[0].reasons).toContain('absence_claim_in_part');
  });

  it('مفتاح مستقل: ملاحظات الأرقام لا تتداخل مع مفاتيح التحليل السياقي', () => {
    const pk = buildNumbersPacket(map);
    const raw = { findings: [{ category: 'consistency', status: 'needs_author_data', priority: 'high',
      title: 'T', fact: 'The text reports 64% while Table 1 reports 21/33.', assessment: 'a', action: 'b',
      evidence: [{ id: 'P1', quote: 'secondary attack in 64%' }, { id: 'P90', quote: '21/33 developed confirmed infection' }] }] };
    const num = verifyContextual(raw, map, pk, { keyPrefix: 'review:num', only: ['consistency'], lang: 'en' });
    const ctx = verifyContextual(raw, map, pk, { lang: 'en' });
    expect(num.findings[0].key.startsWith('review:num:')).toBe(true);
    expect(ctx.findings[0].key.startsWith('review:ctx:')).toBe(true);
    expect(num.findings[0].key).not.toBe(ctx.findings[0].key);
  });
});

describe('سطر مصدر التقرير يذكر تمريرة الأرقام', () => {
  it('يضيفها إلى الفحوص التي استخدمت نموذجًا، ويجمع المحجوب', async () => {
    const { reportBuffer } = await import('../src/report/docx-report.js');
    const JSZip = (await import('jszip')).default;
    const run = { id: 'r', createdAt: new Date().toISOString(), options: { path: 'review' },
      findings: [], checks: [], files: [], coverage: { manuscript: [], guidelines: [] }, engineVersion: 'e', rulesVersion: 'r',
      numbers: { model: 'claude-x', promptVersion: 'contextual-review-1.4', coverage: { sent: 40, withNumbers: 52 }, rejected: [{}, {}] } };
    const zip = await JSZip.loadAsync(await reportBuffer({ project: { name: 'P', articleType: 'narrative_review' }, run, lang: 'en' }));
    const text = (await zip.file('word/document.xml').async('string')).replace(/<[^>]+>/g, '');
    expect(text).not.toContain('No AI model was used');
    expect(text).toContain('numeric consistency');
    expect(text).toContain('40 of 52');
    expect(text).toContain('2 judgement(s) were withheld');
  });
});
