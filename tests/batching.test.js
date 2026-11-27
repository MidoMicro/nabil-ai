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
