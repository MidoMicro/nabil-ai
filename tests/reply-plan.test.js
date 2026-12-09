// 0.29.0 «خطة الرد على المحكّمين»: نسخة واحدة + تعليقات ← خطة عمل قبل التعديل.
// حالات القبول (claude/13): تحليل مطلوب ← «مطلوب منك» بلا ادعاء تنفيذ؛ Table 2 ← مكان مؤكد؛ لا مرجع مؤلَّف؛
// مرجع حقيقي موضوعه مختلف ← «موجود» منفصل عن «الدعم»؛ التعارض ظاهر؛ «سنفعل» لا تتحول بلا دليل.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { readDocx } from '../src/readers/docx.js';
import { buildReplyPlan, classify } from '../src/engine/reply-plan.js';
import { buildPlanItems, verifyPlanItem, inventorySets, runPlanDrafts, demoPlanProvider, verifySupport, batchItems } from '../src/ai/reply-plan.js';
import { crossrefSearch, pubmedSearch, mergeCandidates, searchReferences, vancouver } from '../src/net/ref-search.js';
import { editsFromPlan } from '../src/editor/reply-plan-edits.js';
import { prepareManuscript } from '../src/editor/prepare.js';
import { manuscriptLayout } from '../src/engine/run.js';
import { buildPlanLetter, buildPlanReport, replyFor } from '../src/report/reply-plan-docs.js';
import { normalizeSpace } from '../src/core/text.js';

const load = (f) => { const b = fs.readFileSync(path.resolve('public/samples', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const xmlText = async (buf) => (await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let M; let C; let plan; let items; let inv;
beforeAll(async () => {
  M = await readDocx(load('rp-manuscript.docx'), { fileName: 'rp-manuscript.docx', version: 1 });
  C = await readDocx(load('rp-comments.docx'), { fileName: 'rp-comments.docx', version: 1 });
  plan = buildReplyPlan({ M, C });
  items = buildPlanItems(plan, M, { replyLanguage: plan.language });
  inv = inventorySets(M);
});
const row = (id) => plan.rows.find((r) => r.id === id);
const item = (id) => items.find((r) => r.id === id);

describe('قراءة التعليقات وتقسيمها', () => {
  it('يفصل المحرر والمحكّمين ويقسم التعليق المركّب مع حفظ النص الأصلي', () => {
    expect(plan.rows.map((r) => r.id)).toEqual(['E.1', 'R1.1', 'R1.2', 'R1.3', 'R1.4', 'R1.5a', 'R1.5b', 'R1.6', 'R2.1', 'R2.2', 'R2.3', 'R2.4']);
    expect(row('R1.5b').commentId).toBe('R1.5');
    expect(row('R1.5b').text).toBe('Please state whether ethics approval and informed consent were obtained.');
    expect(row('R1.5a').intro).toBe('The Methods need more detail.');
    expect(row('R1.1').group.type).toBe('reviewer');
    expect(row('E.1').group.type).toBe('editor');
  });
  it('لغة البحث تُكتشف من المخطوطة', () => { expect(plan.language).toBe('en'); });
});

describe('تحديد المكان', () => {
  it('«Table 2» ← مكان مؤكد على تسمية الجدول الصحيح', () => {
    const r = row('R1.1');
    expect(r.certainty).toBe('confirmed');
    expect(M.units[r.location.unitId].text).toBe('Table 2. Outcomes at 12 weeks');
  });
  it('الاقتباس ← مكان مؤكد على الجملة نفسها', () => {
    const r = row('R1.3');
    expect(r.certainty).toBe('confirmed'); expect(r.location.basis).toBe('quote');
    expect(M.units[r.location.unitId].text).toContain('Physical inactivity is the leading cause');
  });
  it('القسم المذكور ← «القسم مؤكد» داخل المناقشة', () => {
    expect(row('R1.4').certainty).toBe('section');
    expect(M.units[row('R1.4').location.unitId].section).toBe('discussion');
  });
  it('رقم السطر ← لا يجزم، ويذكر القيد', () => {
    const r = row('R2.2');
    expect(r.certainty).toBe('none');
    expect(r.notes[0].ar).toContain('رقم سطر');
  });
  it('جدول غير موجود ← لا مكان، وملاحظة صريحة، والمنفّذ هو المؤلف', () => {
    const r = row('R2.4');
    expect(r.location).toBeNull(); expect(r.notes[0].ar).toContain('الجدول 3'); expect(r.who).toBe('author');
  });
  it('بلا إشارة صريحة ← «تقريبي» لا «مؤكد»', () => {
    expect(row('R2.3').certainty).toBe('approximate');
    expect(M.units[row('R2.3').location.unitId].text).toContain('Adherence');
  });
});

describe('التصنيف والتعارض', () => {
  it('تحليل جديد وأخلاقيات ومحتوى صورة ← مطلوب من المؤلف', () => {
    expect(row('R1.2').type).toBe('analysis'); expect(row('R1.2').who).toBe('author');
    expect(row('R1.5b').type).toBe('ethics'); expect(row('R1.5b').who).toBe('author');
    expect(row('R1.6').who).toBe('author');
    expect(row('R1.3').type).toBe('reference');
    expect(classify('Please correct the typos in the abstract.').type).toBe('language');
  });
  it('«اختصر المناقشة» مقابل «وسّع المناقشة» ← تعارض ظاهر بين المحكّمين', () => {
    expect(plan.conflicts).toHaveLength(1);
    expect([plan.conflicts[0].a, plan.conflicts[0].b]).toEqual(['R1.4', 'R2.1']);
    expect(row('R1.4').conflict).toBe('X1');
  });
});

describe('التحقق من مخرجات الذكاء', () => {
  const base = (over = {}) => ({ id: 'R1.2', explain: 'المحكّم يطلب تحليل حساسية.', action: 'author', manuscriptEdit: null, replyPending: 'Thank you. We will consider this analysis. [Pending: report the results of the sensitivity analysis.]', translationPending: 'شكرًا. سننظر في هذا التحليل.', replyDone: null, authorTask: 'أجرِ تحليل الحساسية أو قرر ردًا مبررًا.', citationNeed: null, ...over });
  it('الرد قبل التعديل الذي يدّعي التنفيذ ← محجوب', () => {
    const v = verifyPlanItem(item('R1.2'), base({ replyPending: 'Thank you. We have performed the sensitivity analysis and the results were consistent.' }), inv);
    expect(v.ok).toBe(false); expect(v.reasons).toContain('claims_unverified_action');
  });
  it('الترجمة التي تدّعي التنفيذ ← محجوبة', () => {
    const v = verifyPlanItem(item('R1.2'), base({ translationPending: 'شكرًا. أجرينا التحليل.' }), inv);
    expect(v.reasons).toContain('translation_claims_action');
  });
  it('نتيجة مؤلَّفة (رقم من خارج المصادر) ← محجوب', () => {
    const v = verifyPlanItem(item('R1.2'), base({ replyPending: 'Thank you. We will add the analysis, which gives an odds ratio of 0.83. [Pending]' }), inv);
    expect(v.reasons.some((r) => r.startsWith('number_not_in_sources'))).toBe(true);
  });
  it('مطلوب من المؤلف بلا مهمة واضحة ← محجوب', () => {
    expect(verifyPlanItem(item('R1.2'), base({ authorTask: null }), inv).reasons).toContain('author_task_missing');
  });
  it('رد صالح بصيغة «سنفعل» يمر', () => {
    const v = verifyPlanItem(item('R1.2'), base(), inv);
    expect(v.ok).toBe(true); expect(v.replyDone).toBeNull();
  });
  it('التعديل يقتبس نصًا غير موجود حرفيًا ← محجوب', () => {
    const it2 = item('R1.1'); const cap = it2.context[0];
    const v = verifyPlanItem(it2, base({ id: 'R1.1', action: 'edit', authorTask: null, manuscriptEdit: { unitId: cap.id, current: 'Table 2. Results at 12 weeks', proposed: 'Table 2. Outcomes at 12 weeks (HbA1c in %)' } }), inv);
    expect(v.reasons).toContain('edit_quote_not_found');
  });
  it('تعديل صالح + صيغة «فعلنا» تُحفظ منفصلة', () => {
    const it2 = item('R1.1'); const cap = it2.context.find((c) => c.text.startsWith('Table 2'));
    const v = verifyPlanItem(it2, base({ id: 'R1.1', action: 'edit', authorTask: null, manuscriptEdit: { unitId: cap.id, current: 'Table 2. Outcomes at 12 weeks', proposed: 'Table 2. Outcomes at 12 weeks (HbA1c, %)' }, replyPending: 'Thank you. We will add the HbA1c units to the title of Table 2.', replyDone: 'Thank you. We have added the HbA1c units to the title of Table 2 (Results section).', translationDone: 'شكرًا. أضفنا وحدات HbA1c إلى عنوان الجدول 2.' }), inv);
    expect(v.ok).toBe(true); expect(v.edit.unitId).toBe(cap.id); expect(v.replyDone).toContain('We have added');
  });
  it('«فعلنا» بلا تعديل صالح ← لا تُحفظ أصلًا', () => {
    const v = verifyPlanItem(item('R1.2'), base({ replyDone: 'We have performed the analysis.' }), inv);
    expect(v.replyDone).toBeNull();
  });
  it('رد يذكر جدولًا غير موجود ← محجوب', () => {
    const v = verifyPlanItem(item('R2.4'), base({ id: 'R2.4', replyPending: 'Thank you. We will add adverse events to Table 3. [Pending: provide the data]' }), inv);
    expect(v.reasons).toContain('unknown_table:3');
  });
  it('لغة الرد غير لغة البحث ← محجوب', () => {
    const v = verifyPlanItem(item('R1.2'), base({ replyPending: 'شكرًا على التعليق. سننظر في التحليل المطلوب لاحقًا. [معلّق]' }), inv);
    expect(v.reasons).toContain('wrong_language:en');
  });
  it('الجملة التي تحتاج مرجعًا لازم تكون حرفية، والنموذج لا يقترح مرجعًا', () => {
    const it3 = item('R1.3'); const u = it3.context[0];
    const good = verifyPlanItem(it3, base({ id: 'R1.3', action: 'justify', authorTask: null, citationNeed: { unitId: u.id, sentence: 'Physical inactivity is the leading cause of type 2 diabetes worldwide.', query: 'physical inactivity type 2 diabetes risk' } }), inv);
    expect(good.citationNeed.sentence).toContain('leading cause');
    const bad = verifyPlanItem(it3, base({ id: 'R1.3', action: 'justify', authorTask: null, citationNeed: { unitId: u.id, sentence: 'Inactivity causes most diabetes.', query: 'inactivity diabetes' } }), inv);
    expect(bad.citationNeed).toBeNull(); expect(bad.notes).toContain('citation_need_dropped');
  });
  it('الدفعات تحت الحد وكل طلب يظهر مرة واحدة', () => {
    const b = batchItems(items, 3000);
    expect(b.flat().map((x) => x.id)).toEqual(items.map((x) => x.id));
    expect(b.length).toBeGreaterThan(1);
  });
  it('المعاينة التجريبية تمر بنفس التحقق ولا تدّعي التنفيذ', async () => {
    const r = await runPlanDrafts({ plan, M, provider: demoPlanProvider });
    expect(Object.keys(r.drafts)).toHaveLength(plan.rows.length);
    expect(Object.values(r.drafts).every((d) => d.ok)).toBe(true);
    expect(r.drafts['R1.3'].citationNeed?.sentence).toBeTruthy();
  });
});

// ===== البحث عن المراجع (بلا شبكة: استجابات مسجّلة) =====
const CROSSREF_JSON = { message: { items: [
  { DOI: '10.1000/ABC.1', title: ['Physical activity and incident type 2 diabetes: a cohort study'], author: [{ family: 'Synth', given: 'Ann B' }], issued: { 'date-parts': [[2019]] }, 'container-title': ['Synthetic J Med'], abstract: '<jats:p>Low physical activity was associated with higher incidence of type 2 diabetes.</jats:p>' },
  { DOI: '10.1000/xyz.2', title: ['Dietary salt and blood pressure'], author: [{ family: 'Other', given: 'C' }], issued: { 'date-parts': [[2015]] }, 'container-title': ['Synthetic Heart'] },
] } };
const ESEARCH = { esearchresult: { idlist: ['111', '222'] } };
const EFETCH = `<?xml version="1.0"?><PubmedArticleSet>
<PubmedArticle><MedlineCitation><PMID>111</PMID><Article><Journal><Title>Synthetic J Med</Title><JournalIssue><PubDate><Year>2019</Year></PubDate></JournalIssue></Journal><ArticleTitle>Physical activity and incident type 2 diabetes: a cohort study</ArticleTitle><Abstract><AbstractText>Low physical activity was associated with higher incidence of type 2 diabetes.</AbstractText></Abstract><AuthorList><Author><LastName>Synth</LastName><Initials>AB</Initials></Author></AuthorList></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="doi">10.1000/abc.1</ArticleId></ArticleIdList></PubmedData></PubmedArticle>
<PubmedArticle><MedlineCitation><PMID>222</PMID><Article><Journal><Title>Synthetic Bone</Title><JournalIssue><PubDate><Year>2021</Year></PubDate></JournalIssue></Journal><ArticleTitle>Vitamin D and fractures</ArticleTitle><AuthorList><Author><LastName>Bone</LastName><Initials>D</Initials></Author></AuthorList></Article></MedlineCitation><PubmedData><ArticleIdList></ArticleIdList></PubmedData></PubmedArticle>
</PubmedArticleSet>`;
const fakeFetch = (fail = {}) => async (url) => {
  const ok = (body, text = false) => ({ ok: true, status: 200, json: async () => body, text: async () => (text ? body : JSON.stringify(body)) });
  if (url.includes('crossref')) return fail.crossref ? Promise.reject(new Error('net')) : ok(CROSSREF_JSON);
  if (url.includes('esearch')) return fail.pubmed ? { ok: false, status: 503 } : ok(ESEARCH);
  if (url.includes('efetch')) return ok(EFETCH, true);
  throw new Error('unexpected');
};

describe('المراجع: الوجود في السجل منفصل عن دعم الجملة', () => {
  it('Crossref وPubMed يُقرآن ويُدمجان بلا تكرار (DOI)', async () => {
    const cr = await crossrefSearch('q', { fetchImpl: fakeFetch() });
    expect(cr.items[0].abstract).toBe('Low physical activity was associated with higher incidence of type 2 diabetes.');
    const pm = await pubmedSearch('q', { fetchImpl: fakeFetch() });
    expect(pm.items[0].doi).toBe('10.1000/abc.1'); expect(pm.items[1].pmid).toBe('222');
    const all = mergeCandidates([pm.items, cr.items]);
    expect(all.map((c) => c.cid)).toEqual(['C1', 'C2', 'C3']);
    expect(all[0].sources.sort()).toEqual(['crossref', 'pubmed']);
    expect(vancouver(all[0])).toContain('doi:10.1000/abc.1');
  });
  it('مصدر متعذر ← حالته ظاهرة ولا يُخترع بديل', async () => {
    const r = await searchReferences('q', { fetchImpl: fakeFetch({ crossref: true, pubmed: true }) });
    expect(r.candidates).toHaveLength(0);
    expect(r.sources.every((s) => s.status === 'unreachable')).toBe(true);
  });
  it('تقييم الدعم: معرّف غير معروف يُهمل، والاقتباس غير الحرفي يُحذف، والافتراضي «غير واضح»', async () => {
    const r = await searchReferences('q', { fetchImpl: fakeFetch() });
    const rows = [{ key: 'R1.3', claim: 'x', candidates: r.candidates }];
    const s = verifySupport(rows, { judgments: [
      { key: 'R1.3', cid: 'C1', verdict: 'partial', why: 'ارتباط لا سببية', quote: 'Low physical activity was associated with higher incidence' },
      { key: 'R1.3', cid: 'C2', verdict: 'supports', why: 'x', quote: 'proves that vitamin D causes diabetes' },
      { key: 'R1.3', cid: 'C9', verdict: 'supports', why: 'fake' },
      { key: 'R9', cid: 'C1', verdict: 'supports' },
    ] });
    expect(s['R1.3'].C1.verdict).toBe('partial'); expect(s['R1.3'].C1.quote).toContain('Low physical');
    expect(s['R1.3'].C2.quote).toBeNull();
    expect(s['R1.3'].C3.verdict).toBe('unclear'); expect(s['R1.3'].C3.judged).toBe(false);
    expect(s['R1.3'].C9).toBeUndefined(); expect(s.R9).toBeUndefined();
  });
});

// ===== التطبيق على Word وتحويل الرد =====
describe('التطبيق: «فعلنا» فقط لما ثبت في النسخة الجديدة', () => {
  it('تعديل مقبول يُطبَّق، ومطلوب من المؤلف يُعلَّم، والمرجع المعتمد يُعلَّم عند الجملة', async () => {
    const it1 = item('R2.3'); const cap = it1.context.find((c) => c.text.startsWith('Adherence'));
    const it3 = item('R1.3'); const u3 = it3.context[0];
    const mk = (it, d) => verifyPlanItem(it, { explain: 'x', translationPending: null, replyDone: null, authorTask: null, citationNeed: null, manuscriptEdit: null, ...d }, inv);
    const drafts = {
      'R2.3': mk(it1, { action: 'edit', manuscriptEdit: { unitId: cap.id, current: 'Adherence was recorded weekly by the study nurses.', proposed: 'Adherence to the walking programme was recorded weekly by the study nurses.' }, replyPending: 'Thank you. We will clarify how adherence was defined in the Methods.', replyDone: 'Thank you. We have clarified in the Methods that adherence refers to the walking programme.' }),
      'R1.2': mk(item('R1.2'), { action: 'author', replyPending: 'Thank you. [Pending: sensitivity analysis results.]', authorTask: 'أجرِ التحليل.' }),
      'R1.5b': mk(item('R1.5b'), { action: 'author', replyPending: 'Thank you. We will state the ethics approval and consent. [Pending: approval body and number.]', authorTask: 'اكتب جهة الموافقة الأخلاقية ورقمها.' }),
      'R1.3': mk(it3, { action: 'justify', replyPending: 'Thank you. We will support this statement with a reference.', citationNeed: { unitId: u3.id, sentence: 'Physical inactivity is the leading cause of type 2 diabetes worldwide.', query: 'physical inactivity type 2 diabetes' } }),
    };
    expect(Object.values(drafts).every((d) => d.ok)).toBe(true);
    const r = await searchReferences('q', { fetchImpl: fakeFetch() });
    const run = { replyPlan: { ...plan, idx: undefined, drafts, decisions: { 'R2.3': 'accepted', 'R1.2': 'accepted', 'R1.5b': 'accepted', 'R1.3': 'later' }, refs: { 'R1.3': { ...r, support: {}, chosen: 'C1' } } }, files: [{ role: 'manuscript', fileName: 'rp-manuscript.docx', version: 1 }, { role: 'comments', fileName: 'rp-comments.docx', version: 1 }] };
    const { items: its, decisions, counts } = editsFromPlan(run);
    // R1.2 بلا مكان: لا يُعلَّم في Word (يبقى في قائمة «مطلوب منك»)، وR1.5b يُعلَّم في موضعه
    expect(counts).toEqual({ edits: 1, marks: 1, refs: 1, skipped: 0 });
    expect(its.find((x) => x.key === 'rplan:R1.5b').kind).toBe('manual');
    // قبل التطبيق: الرد بصيغة «سنفعل»
    expect(replyFor(run.replyPlan, 'R2.3').done).toBe(false);
    expect(replyFor(run.replyPlan, 'R2.3').text).toContain('We will');
    const out = await prepareManuscript({ origBuf: load('rp-manuscript.docx'), fileName: 'rp-manuscript.docx', version: 1, items: its, decisions, layout: manuscriptLayout(M), lang: 'ar' });
    const next = await readDocx(out.clean.slice(0), { fileName: 'x', version: 2 });
    const txt = normalizeSpace(Object.values(next.units).map((u) => u.text).join('\n'));
    expect(txt).toContain('Adherence to the walking programme was recorded weekly');
    expect(txt).toContain('Table 2. Outcomes at 12 weeks');
    expect(txt).toContain('Physical inactivity is the leading cause'); // لا حذف لما لم يُعتمد تغييره
    expect(out.verification.pass).toBe(true);
    const applied = out.rows.find((x) => x.key === 'rplan:R2.3').applied;
    run.replyPlan.applied = { done: { 'R2.3': applied && txt.includes(normalizeSpace(drafts['R2.3'].edit.proposed)), 'R1.2': false } };
    expect(replyFor(run.replyPlan, 'R2.3').text).toContain('We have clarified');
    expect(replyFor(run.replyPlan, 'R1.2').done).toBe(false);
    // ملفا Word
    const letter = await xmlText(await buildPlanLetter({ project: { synthetic: true }, run }));
    expect(letter).toContain('We have clarified in the Methods');
    expect(letter).toContain('WORKING DRAFT');
    expect(letter).toContain('doi:10.1000/abc.1');
    expect(letter).not.toMatch(/[؀-ۿ]{3}/); // خطاب بلغة البحث وحدها (تنبيه الاصطناعي بالإنجليزية)
    const rep = await xmlText(await buildPlanReport({ project: { synthetic: true }, run, lang: 'ar' }));
    expect(rep).toContain('مطلوب منك'); expect(rep).toContain('أجرِ التحليل'); expect(rep).toContain('تعارض بين المحكّمين');
    expect(rep).toContain('R1.4 ↔ R2.1');
  });
});
