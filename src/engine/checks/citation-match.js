// ربط كل جملة مستشهِدة بالمرجع الذي استشهدت به، استعدادًا للحكم على التطابق.
// الجزء البرمجي هنا لا يحكم: يبني الأزواج فقط. الحكم على «هل يدعم المرجع الجملة؟» يحتاج قراءة
// سياقية، وعنوان المرجع وحده قد يكفي لكشف تعارض واضح، لكنه لا يثبت الدعم (البند 8 من العقد).
import { normalizeDigits } from '../../core/text.js';

// فقرات لا تُعدّ مراجع رغم وقوعها في قسم المراجع
const NOT_A_REFERENCE = /^\s*(?:disclaimer|publisher(?:'|’)?s?\s+note|publisher(?:'|’)?s?\s+disclaimer|note\s+from\s+the\s+publisher|إخلاء\s+مسؤولية|ملاحظة\s+الناشر)\b/i;
const CITE_RE = /\[([\d\s,،；;–—-]+)\]/g;
const MAX_RANGE = 40;

// النص يبقى كما ورد في الملف: المقتطف المعروض لاحقًا يجب أن يطابق المستند حرفيًا،
// ووصل الشرطات هنا كان يتلف مركّبات مشروعة مثل VE-cadherin. الشرطات المكسورة لها فحصها المستقل.
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * قائمة المراجع مرقّمة. يدعم الترقيم المكتوب في النص («12. Smith…») والترقيم التلقائي
 * لقوائم Word (قوالب MDPI لا تكتب الرقم داخل الفقرة، فيؤخذ من ترتيب العناصر).
 */
export function readReferences(ms) {
  const out = new Map();
  let n = 0;
  let explicit = 0;
  for (const b of ms.blocks) {
    if (b.type !== 'para' || b.section !== 'references' || !b.text || b.isHeading) continue;
    if (NOT_A_REFERENCE.test(b.text)) continue;
    const m = normalizeDigits(b.text).match(/^\s*(\d{1,3})\s*[.)\]]\s+(.+)$/s);
    if (m) { n = Number(m[1]); explicit++; out.set(n, { num: n, unitId: b.id, text: tidy(m[2]) }); }
    else { n += 1; out.set(n, { num: n, unitId: b.id, text: tidy(b.text) }); }
  }
  return { refs: out, explicitNumbering: explicit > 0 && explicit >= out.size - 1 };
}

/** عنوان المرجع: ما بين سنة النشر بين قوسين والنقطة التالية، وإلا أول جملة طويلة. */
export function referenceTitle(text) {
  const t = tidy(text);
  const byYear = t.match(/\(\d{4}[a-z]?\)\.?\s*(.+?)(?:\.\s|\.$)/);
  if (byYear && byYear[1].length >= 15) return byYear[1].trim();
  const after = t.replace(/^(?:[A-Z][A-Za-z'’\-]+,?\s+(?:[A-Z]\.\s*)+(?:,|&|and|\.\.\.|et al\.?)?\s*)+/, '');
  const sent = after.split(/\.\s+/).find((x) => x.trim().length >= 15);
  return (sent || t).trim().slice(0, 300);
}

/** أرقام المراجع داخل قوس واحد، مع فك النطاقات مثل [3–5]. */
export function citedNumbers(inside) {
  const nums = new Set();
  for (const part of normalizeDigits(inside).split(/[,،;；]/)) {
    const r = part.trim().match(/^(\d{1,3})\s*[–—-]\s*(\d{1,3})$/);
    if (r) {
      const a = Number(r[1]); const b = Number(r[2]);
      if (b >= a && b - a <= MAX_RANGE) for (let i = a; i <= b; i++) nums.add(i);
      continue;
    }
    const one = part.trim().match(/^(\d{1,3})$/);
    if (one) nums.add(Number(one[1]));
  }
  return [...nums];
}

/**
 * أزواج (جملة مستشهِدة ← مرجع).
 * @returns {{pairs, info}} pairs: {unitId, sentence, offset, refNum, refUnitId, refTitle}
 */
export function buildCitationPairs(ms, { maxPairs = 400 } = {}) {
  const { refs, explicitNumbering } = readReferences(ms);
  const pairs = [];
  const missing = new Set();
  for (const b of ms.blocks) {
    if (b.type !== 'para' || !b.text || b.section === 'references' || b.isHeading) continue;
    const text = b.text;
    let pos = 0;
    for (const sentence of text.split(/(?<=[.!?؟])\s+(?=[A-Z(\[؀-ۿ])/)) {
      const start = text.indexOf(sentence, pos);
      pos = start + sentence.length;
      const nums = new Set();
      for (const m of sentence.matchAll(CITE_RE)) for (const x of citedNumbers(m[1])) nums.add(x);
      for (const num of nums) {
        const ref = refs.get(num);
        if (!ref) { missing.add(num); continue; }
        if (pairs.length >= maxPairs) continue;
        pairs.push({
          unitId: b.id, offset: start, sentence: tidy(sentence),
          refNum: num, refUnitId: ref.unitId, refTitle: referenceTitle(ref.text), refText: ref.text,
        });
      }
    }
  }
  return {
    pairs,
    info: {
      references: refs.size, pairs: pairs.length, explicitNumbering,
      missingRefs: [...missing].sort((a, b) => a - b),
      truncated: pairs.length >= maxPairs,
    },
  };
}
