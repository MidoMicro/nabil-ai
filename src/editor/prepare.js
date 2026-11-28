// تجهيز المخطوطة: تطبيق القرارات على نسختين (نظيفة ومراجعة) ثم التحقق من سلامة ما لم يُعتمد تغييره.
import { applyEdits, REVIEW_COLORS } from './docx-edit.js';
import { opsFromPlan, describeOps } from './plan.js';
import { readDocx } from '../readers/docx.js';
import { normalizeDigits } from '../core/text.js';
import { captionOf } from '../engine/checks/figures.js';

const numbersIn = (s) => normalizeDigits(s || '').match(/\d+(?:\.\d+)?/g) || [];
function multiset(arr) { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return m; }
function diffMultiset(a, b) {
  const out = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) { const d = (b.get(k) || 0) - (a.get(k) || 0); if (d) out.push({ value: k, delta: d }); }
  return out;
}
const allText = (map) => Object.values(map.units).map((u) => u.text).join('\n');

/** يقارن الأصل بالنسخة الجديدة: كل ما لم يُعتمد تغييره يجب أن يبقى كما هو. */
export function verifyVersions(orig, next, ops, results) {
  const ok = new Set(results.filter((r) => r.ok && !r.skipped).map((r) => r.id));
  const applied = ops.filter((o) => ok.has(o.id) && o.type !== 'mark' && o.type !== 'markBefore');
  const checks = [];
  const add = (id, pass, ar, en, detail) => checks.push({ id, pass, ar, en, detail: detail || null });

  // 1) الأرقام: الأصل − أرقام النص المستبدل + أرقام النص الجديد = النسخة الجديدة
  const expected = numbersIn(allText(orig));
  for (const o of applied) {
    if (o.type === 'replace') {
      for (const n of numbersIn(o.oldText)) { const i = expected.indexOf(n); if (i >= 0) expected.splice(i, 1); }
      expected.push(...numbersIn(o.newText));
    } else for (const p of o.paragraphs) expected.push(...numbersIn(p.text));
  }
  const numDiff = diffMultiset(multiset(expected), multiset(numbersIn(allText(next))));
  add('numbers', numDiff.length === 0, 'الأرقام: لم يتغير أي رقم غير معتمد.', 'Numbers: no unapproved number changed.', numDiff.length ? numDiff : null);

  // 2) الجداول: نفس العدد، ونفس محتوى الخلايا عدا المعتمد تغييرها
  const touched = new Set(applied.filter((o) => o.type === 'replace').map((o) => o.unitId));
  const tablesO = orig.blocks.filter((b) => b.type === 'table'); const tablesN = next.blocks.filter((b) => b.type === 'table');
  const cellDiff = [];
  for (const [id, u] of Object.entries(orig.units)) if (u.kind === 'cell' && !touched.has(id) && next.units[id]?.text !== u.text) cellDiff.push(id);
  add('tables', tablesO.length === tablesN.length && cellDiff.length === 0, `الجداول: ${tablesN.length} من ${tablesO.length}، ولم تتغير خلايا غير معتمدة.`, `Tables: ${tablesN.length} of ${tablesO.length}; no unapproved cell changed.`, cellDiff.length ? cellDiff : null);

  // 3) الأشكال والصور
  add('drawings', orig.stats.drawings === next.stats.drawings, `العناصر المصوّرة: ${next.stats.drawings} من ${orig.stats.drawings}.`, `Images/drawings: ${next.stats.drawings} of ${orig.stats.drawings}.`);

  // 4) التسميات: كل تسمية أصلية باقية
  const caps = (m) => m.blocks.filter((b) => b.type === 'para' && b.text && captionOf(b.text)).map((b) => b.text);
  const capsO = caps(orig); const capsN = caps(next);
  const lostCaps = capsO.filter((c) => !capsN.includes(c));
  add('captions', lostCaps.length === 0, `التسميات الأصلية باقية (${capsO.length})، والمضاف: ${capsN.length - capsO.length + lostCaps.length}.`, `Original captions kept (${capsO.length}); added: ${capsN.length - capsO.length + lostCaps.length}.`, lostCaps.length ? lostCaps : null);

  // 5) المراجع: نفس القائمة
  const refs = (m) => m.blocks.filter((b) => b.type === 'para' && b.section === 'references' && b.text && !b.isHeading).map((b) => b.text);
  const refsO = refs(orig); const refsN = refs(next);
  const refsOk = refsO.length === refsN.length && refsO.every((r, i) => r === refsN[i]);
  add('references', refsOk, `قائمة المراجع: ${refsN.length} من ${refsO.length} دون تغيير.`, `Reference list: ${refsN.length} of ${refsO.length}, unchanged.`);

  // 6) الفقرات: الأصل + المُدرج فقط
  const inserted = applied.filter((o) => o.type !== 'replace').reduce((n, o) => n + o.paragraphs.length, 0);
  const pO = orig.stats.paragraphs; const pN = next.stats.paragraphs;
  add('paragraphs', pN === pO + inserted, `عدد الفقرات: ${pN} = ${pO} + ${inserted} مُدرجة.`, `Paragraphs: ${pN} = ${pO} + ${inserted} inserted.`);

  return { pass: checks.every((c) => c.pass), checks };
}


/** دليل الألوان الذي يتصدّر نسخة المراجعة، بلغة التقرير. */
export function legendOp(lang = 'ar') {
  const L = lang === 'en'
    ? { title: 'Colour guide for this review copy — this page is not part of the manuscript; delete it before submitting.',
        changed: 'Red: text that was added or changed.',
        deleted: 'Green struck through: text that was removed.',
        author: 'Blue: a place that needs your decision. Nothing here was changed automatically.' }
    : { title: 'دليل ألوان نسخة المراجعة — هذه الصفحة ليست من المخطوطة؛ احذفها قبل التقديم.',
        changed: 'أحمر: نص أُضيف أو عُدِّل.',
        deleted: 'أخضر مشطوب: نص حُذف.',
        author: 'أزرق: موضع يحتاج قرارك. لم يُعدَّل شيء هنا تلقائيًا.' };
  return { id: 'legend', type: 'legend', title: L.title, lines: [
    { text: L.changed, color: REVIEW_COLORS.changed },
    { text: L.deleted, color: REVIEW_COLORS.deleted, strike: true },
    { text: L.author, color: REVIEW_COLORS.authorDecision },
  ] };
}

/**
 * @returns {{ clean: ArrayBuffer, review: ArrayBuffer, ops, results, rows, verification }}
 */
export async function prepareManuscript({ origBuf, fileName, version, items, decisions, layout, lang }) {
  const { ops } = opsFromPlan(items, decisions, layout, lang);
  const clean = await applyEdits(origBuf.slice(0), ops, 'clean');
  // نسخة المراجعة وحدها تحمل دليل الألوان؛ النظيفة تبقى مطابقة للمخطوطة
  const review = await applyEdits(origBuf.slice(0), [...ops, legendOp(lang)], 'review');
  const rows = describeOps(items, decisions, clean.results);
  const orig = await readDocx(origBuf.slice(0), { fileName, version });
  const next = await readDocx(clean.buf.slice(0), { fileName, version: version + 1 });
  const reviewMap = await readDocx(review.buf.slice(0), { fileName, version: version + 1 }); // يتأكد أن نسخة المراجعة تُقرأ
  const verification = verifyVersions(orig, next, ops, clean.results);
  verification.reviewReadable = reviewMap.stats.paragraphs > 0;
  return { clean: clean.buf, review: review.buf, ops, results: clean.results, reviewResults: review.results, rows, verification };
}
