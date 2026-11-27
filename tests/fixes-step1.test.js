// اختبارات انحدار لإصلاحات الخطوة 1 (قياس القيمة على مخطوطة حقيقية).
// كل اختبار هنا يمثل عيبًا ظهر فعلًا في تشغيل حقيقي، ويجب ألا يعود.
import { describe, it, expect } from 'vitest';
import { parseComments, parseResponses, alignResponses } from '../src/engine/compare.js';
import { checkHyphens } from '../src/engine/checks/hyphens.js';
import { checkCitations } from '../src/engine/checks/citations.js';

// خريطة أدلة مبسّطة تكفي للدوال المفحوصة
function fakeMap(paras, { fileName = 'x.docx', version = 1 } = {}) {
  const blocks = paras.map((p, i) => ({
    type: 'para', id: `P${i}`, text: p.text, section: p.section || 'body',
    isHeading: !!p.isHeading, numbered: false, inTextBox: false,
  }));
  const units = {};
  for (const b of blocks) units[b.id] = { id: b.id, kind: 'para', text: b.text, section: b.section, label: { ar: b.id, en: b.id } };
  return { fileName, version, blocks, units, limitations: [], stats: {} };
}

describe('اكتشاف ترويسة المحكّم عندما تشارك الفقرة مع نصها', () => {
  it('«Reviewer 1 comments:» في بداية فقرة طويلة تبدأ مجموعة المحكّم 1', () => {
    const map = fakeMap([
      { text: 'Reviewer 1 comments: The authors present a broad review of the topic and the scope is unclear in the second half of the paper.' },
      { text: 'Please ensure that all acronyms are defined upon first use.' },
    ]);
    const comments = parseComments(map);
    expect(comments.every((c) => c.group.id === 'R1')).toBe(true);
    expect(comments[0].text.startsWith('Reviewer 1 comments')).toBe(false);
  });
});

describe('منع «تم التحقق» عند الترقيم المُصطنع', () => {
  const comments = parseComments(fakeMap([
    { text: 'Reviewer 1 comments:' },
    { text: 'The authors present a review of the topic. Overall the scope of the second half is unclear.' }, // تمهيد لا طلب
    { text: 'Please ensure that all acronyms are defined upon first use.' },
    { text: 'Throughout the manuscript there are unnecessary hyphens; please remove them.' },
  ]));
  const responses = parseResponses(fakeMap([
    { text: 'Reviewer 1' },
    { text: '1. Please ensure that all acronyms are defined upon first use.' },
    { text: 'Response: We have defined all acronyms at their first occurrence.' },
    { text: '2. Throughout the manuscript there are unnecessary hyphens; please remove them.' },
    { text: 'Response: We have removed the unnecessary hyphens.' },
  ]));

  it('لا يربط التمهيد غير المرقّم بأول رد (الإزاحة بمقدار واحد)', () => {
    const m = alignResponses(comments, responses);
    const intro = comments.find((c) => c.text.startsWith('The authors present'));
    expect(m.get(intro.id)).toBeUndefined();
  });

  it('يربط كل طلب بردّه الصحيح عبر تشابه النص لا عبر الرقم', () => {
    const m = alignResponses(comments, responses);
    const acro = comments.find((c) => /acronyms/.test(c.text));
    const hyph = comments.find((c) => /hyphens/.test(c.text));
    expect(m.get(acro.id).response.text).toMatch(/acronyms/i);
    expect(m.get(hyph.id).response.text).toMatch(/hyphens/i);
    expect(m.get(acro.id).by).toBe('text');
  });
});

describe('فحص الكلمات المقطوعة بشرطة', () => {
  it('يرصد الكلمة إذا كان شكلها الموصول موجودًا في المستند', () => {
    const r = checkHyphens(fakeMap([
      { text: 'Hantavirus cardiopulmonary syn-drome was reported during the out-break.' },
      { text: 'The syndrome appeared after the outbreak had already been contained.' },
    ]));
    expect(r.info.count).toBe(2);
    expect(r.info.words).toEqual(['syn-drome', 'out-break']);
    expect(r.findings[0].evidence[0].excerpt).toContain('syn-drome');
  });

  it('لا يرصد المركّبات المشروعة', () => {
    const r = checkHyphens(fakeMap([
      { text: 'Rodent-to-human transmission is well-documented in travel-related cases.' },
    ]));
    expect(r.info.count).toBe(0);
  });
});

describe('قائمة المراجع لا تشمل إخلاء مسؤولية الناشر', () => {
  it('فقرة Disclaimer/Publisher’s Note لا تُعدّ مرجعًا', () => {
    const map = fakeMap([
      { text: 'Vascular leakage was reported [1].' },
      { text: 'References', section: 'references', isHeading: true },
      { text: '1. Smith J. A study of something. J Virol. 2020;1:1–10.', section: 'references' },
      { text: 'Disclaimer/Publisher’s Note: The statements, opinions and data contained in all publications are solely those of the individual author(s).', section: 'references' },
    ]);
    const r = checkCitations(map);
    expect(r.info.references).toBe(1);
    expect(r.findings.some((f) => /غير مستشهد/.test(f.title.ar))).toBe(false);
  });
});

describe('تصنيف العناوين المرقّمة', () => {
  it('العنوان 3.3 لا يُعرض تحت القسم 2', async () => {
    const { headingNumber } = await import('../src/readers/sections.js');
    expect(headingNumber('2.4. Adaptive Immunity')).toEqual([2, 4]);
    expect(headingNumber('Methods')).toBeNull();
  });
});

describe('وصف جمع الأدبيات في المراجعة السردية', () => {
  it('يُنبّه عند غيابه ولا يُنبّه عند وجوده', async () => {
    const { checkSearchStrategy } = await import('../src/engine/checks/structure.js');
    const without = checkSearchStrategy(fakeMap([{ text: 'This narrative review summarises what is known about the virus.' }]), { articleType: 'narrative_review' });
    expect(without.findings).toHaveLength(1);
    expect(without.findings[0].status).toBe('recommendation');

    const withIt = checkSearchStrategy(fakeMap([
      { text: 'This narrative review summarises what is known about the virus.' },
      { text: 'PubMed and Embase were searched between 2010 and 2026 using the listed search terms.' },
    ]), { articleType: 'narrative_review' });
    expect(withIt.findings).toHaveLength(0);
  });

  it('لا ينطبق على البحث الأصلي', async () => {
    const { checkSearchStrategy } = await import('../src/engine/checks/structure.js');
    const r = checkSearchStrategy(fakeMap([{ text: 'We enrolled 100 participants.' }]), { articleType: 'original' });
    expect(r.findings).toHaveLength(0);
    expect(r.info.applies).toBe(false);
  });
});
