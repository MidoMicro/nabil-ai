// 1أ: تقسيم المخطوطة إلى دفعات متتابعة لتغطيتها كلها (القياس على ANDV: كان يُفحص ربع البحث فقط).
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readDocx } from '../src/readers/docx.js';
import { buildPacket, buildPackets, runContextual, ANCHOR_SECTIONS } from '../src/ai/contextual.js';
import { buildCiteMatchPackets, runCitationMatch, pairKey } from '../src/ai/citation-match.js';

const S = path.resolve('public/samples');
const load = (f) => { const b = fs.readFileSync(path.join(S, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

let map;
beforeAll(async () => { map = await readDocx(load('ctx-manuscript-en.docx'), { fileName: 'ctx-manuscript-en.docx', version: 1 }); });

describe('تقسيم التحليل السياقي', () => {
  it('حزمة واحدة عند اتساع الحد: نفس تغطية الحزمة المفردة', () => {
    const plan = buildPackets(map);
    expect(plan.batches).toBe(1);
    expect(plan.coverage.truncated).toBe(false);
    expect(plan.coverage.sent).toBe(buildPacket(map).coverage.sent);
  });

  it('عند ضيق الحد: عدة دفعات تغطي كل المواضع بلا حذف', () => {
    const one = buildPacket(map, { maxChars: 700 });
    expect(one.coverage.truncated).toBe(true);
    const plan = buildPackets(map, { maxChars: 700 });
    expect(plan.batches).toBeGreaterThan(1);
    expect(plan.coverage.truncated).toBe(false);
    expect(plan.coverage.sent).toBeGreaterThan(one.coverage.sent);
    // كل وحدة غير مستبعدة عمدًا وصلت في دفعة ما
    const sent = new Set(plan.packets.flatMap((pk) => pk.units.map((u) => u.id)));
    const eligible = Object.values(map.units).filter((u) => u.text?.trim() && !plan.coverage.excludedSections.includes(u.section));
    for (const u of eligible) expect(sent.has(u.id)).toBe(true);
  });

  it('أقسام الإرساء (الملخص والخاتمة وصفحة العنوان) تتكرر في كل دفعة', () => {
    const plan = buildPackets(map, { maxChars: 2000 });
    expect(plan.batches).toBeGreaterThan(1);
    expect(plan.anchors.length).toBeGreaterThan(0);
    for (const pk of plan.packets) {
      for (const id of plan.anchors) expect(pk.units.some((u) => u.id === id)).toBe(true);
      for (const u of pk.units) if (!plan.anchors.includes(u.id)) expect(ANCHOR_SECTIONS).not.toContain(u.section);
    }
  });

  it('حد الدفعات يمنع الانفلات، وما زاد يُسجَّل كغير مرسل', () => {
    const plan = buildPackets(map, { maxChars: 500, maxBatches: 2 });
    expect(plan.batches).toBeLessThanOrEqual(2);
    expect(plan.coverage.truncated).toBe(true);
  });

  it('runContextual ينادي المزود مرة لكل دفعة، ويبلّغ التقدم، ولا يكرر ملاحظة بين الدفعات', async () => {
    const calls = []; const progress = [];
    const provider = async ({ units }) => {
      calls.push(units.map((u) => u.id));
      const u = units.find((x) => x.section !== 'abstract' && x.text.length > 40) || units[0];
      return { model: 'm', findings: [{ category: 'clarity', status: 'recommendation', priority: 'low',
        title: { en: 'X' }, fact: { en: 'Y' }, assessment: { en: 'Z' }, action: { en: 'W' },
        evidence: [{ unitId: u.id, quote: u.text.slice(0, 30) }] }] };
    };
    const r = await runContextual({ map, provider, maxChars: 2000, lang: 'en', onProgress: (i, n) => progress.push([i, n]) });
    expect(calls.length).toBeGreaterThan(1);
    expect(r.batches).toBe(calls.length);
    expect(progress[0]).toEqual([1, calls.length]);
    expect(new Set(r.findings.map((f) => f.key)).size).toBe(r.findings.length);
  });
});

describe('تقسيم فحص تطابق الاستشهاد', () => {
  const pairs = Array.from({ length: 24 }, (_, i) => ({
    unitId: `P${i + 1}`, refNum: i + 1, sentence: `Sentence number ${i + 1} about the topic under study here.`,
    refTitle: `Reference title ${i + 1} on a different subject entirely`, section: 'body',
  }));

  it('كل الأزواج تُفحص على دفعات بلا حذف', () => {
    const plan = buildCiteMatchPackets(pairs, { maxChars: 600 });
    expect(plan.batches).toBeGreaterThan(1);
    expect(plan.truncated).toBe(false);
    expect(plan.sent).toBe(pairs.length);
    expect(new Set(plan.packets.flatMap((pk) => pk.items.map((it) => it.key))).size).toBe(pairs.length);
  });

  it('runCitationMatch يجمع أحكام كل الدفعات ويبلّغ التقدم', async () => {
    const progress = []; let n = 0;
    const provider = async ({ items }) => { n++; return { model: 'm', judgments: items.map((it) => ({
      key: it.key, verdict: 'mismatch', why: 'different topic', sentenceQuote: it.sentence.slice(0, 20), referenceTopic: null, priority: 'high' })) }; };
    const ms = { fileName: 'f.docx', version: 1, units: Object.fromEntries(pairs.map((p) => [p.unitId, { id: p.unitId, text: p.sentence, section: 'body' }])) };
    const r = await runCitationMatch({ pairs, ms, provider, maxChars: 600, onProgress: (i, t) => progress.push([i, t]) });
    expect(n).toBeGreaterThan(1);
    expect(r.findings).toHaveLength(pairs.length);
    expect(progress.at(-1)).toEqual([n, n]);
    expect(new Set(r.findings.map((f) => f.key)).size).toBe(pairs.length);
    expect(r.findings.every((f) => f.status === 'needs_verification')).toBe(true);
  });
});

describe('سطر مصدر التقرير', () => {
  it('لا يقول «لم يُستخدم ذكاء اصطناعي» إذا كان فحص الاستشهادات قد شُغّل بذكاء حقيقي', async () => {
    const { reportBuffer } = await import('../src/report/docx-report.js');
    const JSZip = (await import('jszip')).default;
    const project = { name: 'P', articleType: 'review', reportLang: 'en' };
    const base = { id: 'r', createdAt: new Date().toISOString(), options: { path: 'review' }, findings: [], checks: [], files: [], coverage: { manuscript: [], guidelines: [] }, engineVersion: 'e', rulesVersion: 'r' };
    const text = async (run) => {
      const zip = await JSZip.loadAsync(await reportBuffer({ project, run, lang: 'en' }));
      return (await zip.file('word/document.xml').async('string')).replace(/<[^>]+>/g, '');
    };
    expect(await text(base)).toContain('No AI model was used');
    const withCite = { ...base, citationMatch: { model: 'claude-x', promptVersion: 'citation-match-1.0', sent: 68, pairs: 102, rejected: [{}] } };
    const t = await text(withCite);
    expect(t).not.toContain('No AI model was used');
    expect(t).toContain('citation');
    expect(t).toContain('68 of 102');
  });
});

describe('ادعاءات الغياب عند تعدد الدفعات', () => {
  it('claimsAbsence يميّز صياغات الغياب بالعربية والإنجليزية ولا يصطاد الصياغات العادية', async () => {
    const { claimsAbsence } = await import('../src/ai/contextual.js');
    for (const t of [
      "The text after the heading '3.1. Reservoir Spillover' is missing, so sections 3 to 7 cannot be checked.",
      'The manuscript does not mention the databases used.',
      'No ethics approval statement is provided for the human study.',
      'النص بعد العنوان غير موجود.',
      'لا يذكر المخطوط طريقة جمع الأدبيات.',
    ]) expect(claimsAbsence(t)).toBe(true);
    for (const t of [
      'One paragraph reports 23 countries while another reports 32 countries.',
      'The conclusion states a causal link that the design does not support.',
      'الخاتمة تذكر علاقة سببية لا يدعمها التصميم.',
    ]) expect(claimsAbsence(t)).toBe(false);
  });

  it('تُحجب ملاحظة الغياب عند تعدد الدفعات وتُقبل في الطلب الواحد', async () => {
    const { verifyContextual, buildPacket } = await import('../src/ai/contextual.js');
    const map = { fileName: 'm.docx', version: 1, units: {
      P1: { id: 'P1', kind: 'para', section: 'abstract', text: 'This review summarises transmission of the virus in the southern cone.', label: { ar: 'أ', en: 'A' } },
      P2: { id: 'P2', kind: 'para', section: 'body', text: '3.1. Reservoir Spillover', label: { ar: 'ب', en: 'B' } },
    } };
    const pk = buildPacket(map);
    const raw = { findings: [{ category: 'methods_gap', status: 'needs_author_data', priority: 'medium',
      title: 'Section body missing', fact: "The text after the heading '3.1. Reservoir Spillover' is missing.",
      assessment: 'Sections cannot be checked.', action: 'Check the file.',
      evidence: [{ id: 'P2', quote: '3.1. Reservoir Spillover' }] }] };
    expect(verifyContextual(raw, map, pk, { lang: 'en', parts: 3 }).findings).toHaveLength(0);
    expect(verifyContextual(raw, map, pk, { lang: 'en', parts: 3 }).rejected[0].reasons).toContain('absence_claim_in_part');
    expect(verifyContextual(raw, map, pk, { lang: 'en', parts: 1 }).findings).toHaveLength(1);
  });

  it('runContextual يبلّغ المزود برقم الدفعة وعددها', async () => {
    const fs = await import('node:fs'); const path = await import('node:path');
    const { readDocx } = await import('../src/readers/docx.js');
    const { runContextual } = await import('../src/ai/contextual.js');
    const b = fs.readFileSync(path.resolve('public/samples/ctx-manuscript-en.docx'));
    const m = await readDocx(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { fileName: 'c.docx', version: 1 });
    const seen = [];
    await runContextual({ map: m, maxChars: 2000, lang: 'en', provider: async ({ part, parts }) => { seen.push([part, parts]); return { model: 'm', findings: [] }; } });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.map((x) => x[0])).toEqual(seen.map((_, i) => i + 1));
    expect(new Set(seen.map((x) => x[1]))).toEqual(new Set([seen.length]));
  });
});

describe('استثناء ادعاء الاستشهاد الناقص من حجب الغياب', () => {
  it('ما يُرى في النص المقتبس (استشهاد ناقص، جملة ناقصة) يمر، وmethods_gap وحدها تُحجب', async () => {
    const { verifyContextual, buildPacket, claimsAbsence } = await import('../src/ai/contextual.js');
    expect(claimsAbsence('The statement on the 42-day monitoring window has no citation marker.')).toBe(false);
    const map = { fileName: 'm.docx', version: 1, units: {
      P1: { id: 'P1', kind: 'para', section: 'body', text: 'The incubation period may extend to six weeks, and contacts are monitored for 42 days.', label: { ar: 'أ', en: 'A' } },
    } };
    const pk = buildPacket(map);
    const base = { status: 'needs_verification', priority: 'medium', title: 'Uncited claim about the monitoring window',
      fact: 'The statement on the extended incubation period and the 42-day monitoring window has no citation marker.',
      assessment: 'A reader would expect a source.', action: 'Add a citation.',
      evidence: [{ id: 'P1', quote: 'contacts are monitored for 42 days' }] };
    expect(verifyContextual({ findings: [{ ...base, category: 'citation_needed' }] }, map, pk, { lang: 'en', parts: 3 }).findings).toHaveLength(1);
    // جملة ناقصة: نقص يُرى في المقتطف نفسه، لا في دفعة أخرى
    const clar = verifyContextual({ findings: [{ ...base, category: 'clarity', status: 'needs_edit',
      title: 'Incomplete sentence on isolation',
      fact: 'The sentence on isolation of probable cases is incomplete and no outcome is stated.' }] }, map, pk, { lang: 'en', parts: 3 });
    expect(clar.rejected.flatMap((r) => r.reasons)).not.toContain('absence_claim_in_part');
    const gap = verifyContextual({ findings: [{ ...base, category: 'methods_gap', fact: 'The manuscript does not mention the databases searched.' }] }, map, pk, { lang: 'en', parts: 3 });
    expect(gap.rejected[0].reasons).toContain('absence_claim_in_part');
  });
});
