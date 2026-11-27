// فحص تطابق الاستشهاد مع المرجع: الأزواج برمجية، والحكم يمر بتحقق صارم قبل العرض.
import { describe, it, expect } from 'vitest';
import { buildCitationPairs, readReferences, referenceTitle, citedNumbers } from '../src/engine/checks/citation-match.js';
import { buildCiteMatchPacket, verifyJudgment, runCitationMatch, pairKey } from '../src/ai/citation-match.js';

function fakeMap(paras) {
  const blocks = paras.map((p, i) => ({ type: 'para', id: `P${i}`, text: p.text, section: p.section || 'body', isHeading: !!p.isHeading }));
  const units = {};
  for (const b of blocks) units[b.id] = { id: b.id, kind: 'para', text: b.text, section: b.section, label: { ar: b.id, en: b.id } };
  return { fileName: 'm.docx', version: 1, blocks, units, limitations: [] };
}

const DOC = [
  { text: 'Experimental evidence showed that infected endothelial cells had reduced VE-cadherin expression [2]. Rainfall was associated with infection risk [6].' },
  { text: 'Secondary transmission is rare and linked to prolonged contact [3–4].' },
  { text: 'References', section: 'references', isHeading: true },
  { text: 'Astorga F, Peterson AT. (2018). Distributional ecology of Andes hantavirus: a macroecological approach. Int J Health Geogr.', section: 'references' },
  { text: 'Second R. (2019). A study of endothelial permeability in cell culture. J Virol.', section: 'references' },
  { text: 'Third R. (2020). Household contact study. J Infect.', section: 'references' },
  { text: 'Fourth R. (2021). Nosocomial cluster report. Emerg Infect Dis.', section: 'references' },
  { text: 'Fifth R. (2022). Another placeholder study. Test J.', section: 'references' },
  { text: 'Sixth R. (2023). Person-to-person transmission in Argentina. Emerg Infect Dis.', section: 'references' },
  { text: 'Disclaimer/Publisher’s Note: statements are those of the authors.', section: 'references' },
];

describe('بناء الأزواج برمجيًا', () => {
  it('يرقّم المراجع من ترتيب القائمة ويستبعد إخلاء المسؤولية', () => {
    const { refs } = readReferences(fakeMap(DOC));
    expect(refs.size).toBe(6);
    expect(refs.get(1).text).toMatch(/Distributional ecology/);
  });

  it('يفك النطاقات ويربط كل جملة بمرجعها', () => {
    expect(citedNumbers('3–4')).toEqual([3, 4]);
    expect(citedNumbers('1, 5')).toEqual([1, 5]);
    const { pairs, info } = buildCitationPairs(fakeMap(DOC));
    expect(info.references).toBe(6);
    const p2 = pairs.find((p) => p.refNum === 2);
    expect(p2.sentence).toContain('VE-cadherin');
    expect(p2.refTitle).toMatch(/endothelial permeability/);
    expect(pairs.filter((p) => [3, 4].includes(p.refNum))).toHaveLength(2);
  });

  it('يستخرج عنوان المرجع من بعد سنة النشر', () => {
    expect(referenceTitle('Astorga F. (2018). Distributional ecology of Andes hantavirus. Int J Health Geogr.')).toBe('Distributional ecology of Andes hantavirus');
  });

  it('يسجّل أرقام الإحالات التي لا مرجع لها بدل تجاهلها', () => {
    const { info } = buildCitationPairs(fakeMap([...DOC.slice(0, 2), { text: 'A claim with no such reference [99].' }, ...DOC.slice(2)]));
    expect(info.missingRefs).toEqual([99]);
  });
});

describe('التحقق الصارم من حكم النموذج', () => {
  const item = { key: 'P0#2', refNum: 2, sentence: 'Rainfall was associated with infection risk [6].', reference: 'A study of endothelial permeability in cell culture' };

  it('يقبل حكمًا مقتطفه حرفي وموضوعه من بيانات المرجع', () => {
    const v = verifyJudgment(item, { key: 'P0#2', verdict: 'mismatch', sentenceQuote: 'Rainfall was associated with infection risk', referenceTopic: 'endothelial permeability', why: 'المطر مقابل نفاذية بطانية.', priority: 'high' });
    expect(v.ok).toBe(true);
  });

  it('يرفض مقتطفًا غير حرفي', () => {
    const v = verifyJudgment(item, { key: 'P0#2', verdict: 'mismatch', sentenceQuote: 'Rain was linked to risk', referenceTopic: 'endothelial permeability', why: 'x' });
    expect(v.ok).toBe(false);
    expect(v.reasons).toContain('quote_not_verbatim');
  });

  it('يرفض موضوعًا غير موجود في بيانات المرجع (منع الاختلاق)', () => {
    const v = verifyJudgment(item, { key: 'P0#2', verdict: 'mismatch', sentenceQuote: 'Rainfall', referenceTopic: 'rodent ecology in Patagonia', why: 'x' });
    expect(v.ok).toBe(false);
    expect(v.reasons).toContain('topic_not_in_reference');
  });

  it('لا يسمح بحكم «مطابق» من النموذج', () => {
    const v = verifyJudgment(item, { key: 'P0#2', verdict: 'consistent', sentenceQuote: 'Rainfall', referenceTopic: 'endothelial permeability', why: 'x' });
    expect(v.ok).toBe(false);
    expect(v.reasons.some((r) => r.startsWith('verdict_not_allowed'))).toBe(true);
  });
});

describe('التشغيل الكامل', () => {
  const ms = fakeMap(DOC);
  const { pairs } = buildCitationPairs(ms);

  it('ينتج ملاحظة بحالة «يحتاج تحققًا» ولا يدّعي خطأ المرجع', async () => {
    const target = pairs.find((p) => p.refNum === 2);
    const provider = async ({ items }) => ({
      model: 'test', promptVersion: 'test',
      judgments: items.filter((i) => i.key === pairKey(target)).map((i) => ({
        key: i.key, verdict: 'mismatch',
        sentenceQuote: 'reduced VE-cadherin expression',
        referenceTopic: 'endothelial permeability',
        why: 'الجملة عن نفاذية بطانية والمرجع عن نفس الموضوع.', priority: 'high',
      })),
    });
    const r = await runCitationMatch({ pairs, ms, provider });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].status).toBe('needs_verification');
    expect(r.findings[0].method).toBe('contextual');
    expect(r.findings[0].evidence[0].excerpt).toBe('reduced VE-cadherin expression');
  });

  it('يحجب حكمًا على زوج لم يُرسل ويسجّل السبب', async () => {
    const provider = async () => ({ model: 'test', promptVersion: 'test', judgments: [{ key: 'P9#99', verdict: 'mismatch', sentenceQuote: 'x', referenceTopic: 'y', why: 'z' }] });
    const r = await runCitationMatch({ pairs, ms, provider });
    expect(r.findings).toHaveLength(0);
    expect(r.rejected[0].reasons).toContain('key_not_sent');
  });

  it('المعاينة التجريبية لا تصدر أي حكم', async () => {
    const { demoCiteMatchProvider } = await import('../src/ai/citation-match.js');
    const r = await runCitationMatch({ pairs, ms, provider: demoCiteMatchProvider });
    expect(r.findings).toHaveLength(0);
    expect(r.demo).toBe(true);
  });

  it('الحزمة ترسل الجملة وعنوان المرجع فقط', () => {
    const packet = buildCiteMatchPacket(pairs);
    for (const it of packet.items) expect(Object.keys(it).sort()).toEqual(['key', 'refNum', 'reference', 'sentence']);
  });
});
