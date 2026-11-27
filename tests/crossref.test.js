// المرحلة 5: التحقق الخارجي من بيانات المراجع.
// حالات القبول من المواصفات: DOI صحيح، وآخر يعود لمقال مختلف، ومصدر متعذر الوصول إليه.
import { describe, it, expect } from 'vitest';
import { parseReferenceEntry, readReferenceData, cleanDoi } from '../src/engine/checks/reference-data.js';
import { crossrefLookup, compareReference, runReferenceCheck } from '../src/net/crossref.js';

function fakeMap(paras) {
  const blocks = paras.map((p, i) => ({ type: 'para', id: `P${i}`, text: p.text, section: p.section || 'body', isHeading: !!p.isHeading }));
  const units = {};
  for (const b of blocks) units[b.id] = { id: b.id, kind: 'para', text: b.text, section: b.section, label: { ar: b.id, en: b.id } };
  return { fileName: 'm.docx', version: 1, blocks, units, limitations: [] };
}

const REFS = fakeMap([
  { text: 'A claim [1].' },
  { text: 'References', section: 'references', isHeading: true },
  { text: 'Astorga, F. (2018). Distributional ecology of Andes hantavirus. Int J Health Geogr, 17(1), 22. https://doi.org/10.1186/s12942-018-0142-z', section: 'references' },
  { text: 'Ferrés, M. (2024). Viral shedding of Andes virus. Lancet Infect Dis. https://doi.org/10.1016/S1473-3099(24)00604-7', section: 'references' },
  { text: 'Someone, A. (2020). A source with no digital identifier. Local Report.', section: 'references' },
]);

describe('استخراج بيانات المرجع', () => {
  it('يقرأ DOI والسنة وأول مؤلف والعنوان', () => {
    const r = parseReferenceEntry('Astorga, F. (2018). Distributional ecology of Andes hantavirus. Int J Health Geogr, 17(1), 22. https://doi.org/10.1186/s12942-018-0142-z');
    expect(r.doi).toBe('10.1186/s12942-018-0142-z');
    expect(r.year).toBe(2018);
    expect(r.firstAuthor).toBe('Astorga');
    expect(r.title).toBe('Distributional ecology of Andes hantavirus');
  });

  it('لا يقطع معرّفات Elsevier عند الأقواس', () => {
    expect(parseReferenceEntry('X (2024). T. https://doi.org/10.1016/S1473-3099(24)00604-7').doi).toBe('10.1016/s1473-3099(24)00604-7');
    expect(cleanDoi('10.1186/abc).')).toBe('10.1186/abc');
  });

  it('المرجع بلا DOI يبقى بلا تخمين', () => {
    const { items, info } = readReferenceData(REFS);
    expect(info.references).toBe(3);
    expect(info.withDoi).toBe(2);
    expect(items[2].doi).toBeNull();
  });
});

describe('المقارنة لا تطلق حكم «مقال آخر» بلا سند', () => {
  const listed = { title: 'Genetic susceptibility to Andes hantavirus', year: 2007, firstAuthor: 'Ferrer' };
  it('عنوان مختلف لكن المؤلف والسنة متطابقان ← يحتاج نظرة لا «مقال آخر»', () => {
    const r = compareReference(listed, { title: 'Susceptibilidad genética a hantavirus Andes', year: 2007, firstAuthor: 'Ferrer C' });
    expect(r.verdict).toBe('partial');
    expect(r.authorOk).toBe(true);
  });
  it('عنوان مختلف ومؤلف وسنة مختلفان ← مقال آخر', () => {
    const r = compareReference(listed, { title: 'Protocadherin-1 is essential for cell entry by hantaviruses', year: 2018, firstAuthor: 'Jangra' });
    expect(r.verdict).toBe('different_work');
  });
  it('الحركات لا تُنتج اختلافًا في اسم المؤلف', () => {
    const r = compareReference({ title: 'Prospective evaluation of household contacts', year: 2007, firstAuthor: 'Ferres' }, { title: 'Prospective Evaluation of Household Contacts', year: 2007, firstAuthor: 'Ferrés' });
    expect(r.verdict).toBe('matches');
    expect(r.authorOk).toBe(true);
  });
});

describe('حالات القبول الثلاث بمزوّد شبكة محاكى', () => {
  const { items } = readReferenceData(REFS);
  const reply = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });

  it('DOI صحيح لا يُنتج ملاحظة', async () => {
    const fetchImpl = async () => reply({ message: { DOI: items[0].doi, title: ['Distributional ecology of Andes hantavirus'], issued: { 'date-parts': [[2018]] }, author: [{ family: 'Astorga' }] } });
    const r = await runReferenceCheck({ items: [items[0]], ms: REFS, fetchImpl, delayMs: 0 });
    expect(r.findings).toHaveLength(0);
    expect(r.summary.found).toBe(1);
  });

  it('DOI يعود لمقال مختلف ← ملاحظة عالية الأولوية تعرض العنوان المسجّل', async () => {
    const fetchImpl = async () => reply({ message: { DOI: items[0].doi, title: ['A completely unrelated study of soil chemistry'], issued: { 'date-parts': [[1999]] }, author: [{ family: 'Other' }] } });
    const r = await runReferenceCheck({ items: [items[0]], ms: REFS, fetchImpl, delayMs: 0 });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].priority).toBe('high');
    expect(r.findings[0].fact.en).toContain('soil chemistry');
    expect(r.findings[0].status).toBe('needs_verification');
  });

  it('مصدر متعذر الوصول ← ملاحظة تقول إن المرجع لم يُفحص', async () => {
    const fetchImpl = async () => { throw new Error('offline'); };
    const r = await runReferenceCheck({ items: [items[0]], ms: REFS, fetchImpl, delayMs: 0 });
    expect(r.summary.unreachable).toBe(1);
    expect(r.findings[0].assessment.ar).toContain('لم يُفحص');
  });

  it('كل ملاحظة تحمل المصدر وتاريخ الاطلاع وحد «لا يثبت دعم الادعاء»', async () => {
    const fetchImpl = async () => reply({}, 404);
    const r = await runReferenceCheck({ items: [items[0]], ms: REFS, fetchImpl, delayMs: 0 });
    expect(r.findings[0].scope.ar).toContain('Crossref');
    expect(r.findings[0].scope.ar).toContain(r.retrievedAt);
    expect(r.findings[0].scope.ar).toContain('لا يثبت أن المرجع يدعم');
  });
});
