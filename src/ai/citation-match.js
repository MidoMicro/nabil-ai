// فحص تطابق الاستشهاد مع المرجع: هل موضوع المرجع يناسب الجملة التي استشهدت به؟
// البرنامج يبني الأزواج (جملة ← مرجع) برمجيًا، والنموذج يحكم على التناسب الموضوعي فقط.
//
// حدود معلنة ومقصودة (البند 8 من عقد النزاهة):
// - الحكم يقوم على بيانات المرجع كما وردت في قائمة المراجع، لا على نص المقال المرجعي.
// - تناسب الموضوع لا يثبت أن المرجع يدعم الادعاء؛ لذلك لا تُستخدم حالة «مطابق» أبدًا،
//   وكل ملاحظة تخرج بحالة «يحتاج تحققًا» ليراجعها المؤلف في المصدر الأصلي.
import { normalizeSpace } from '../core/text.js';
import { makeFinding } from '../engine/model.js';

export const CITEMATCH_PROMPT_VERSION = 'citation-match-1.0';
export const MAX_CITEMATCH_PACKET = 26000;
const MAX_SENTENCE = 700;
const MAX_TITLE = 300;

const ALLOWED_VERDICT = new Set(['mismatch', 'unclear']);
const ALLOWED_PRIORITY = new Set(['high', 'medium', 'low']);

export const pairKey = (p) => `${p.unitId}#${p.refNum}`;

/** الحزمة المرسلة: الجملة وعنوان المرجع فقط، بمعرفات ثابتة. */
export function buildCiteMatchPacket(pairs, { maxChars = MAX_CITEMATCH_PACKET } = {}) {
  const items = []; const omitted = [];
  let chars = 0;
  for (const p of pairs) {
    const item = {
      key: pairKey(p),
      refNum: p.refNum,
      sentence: p.sentence.slice(0, MAX_SENTENCE),
      reference: p.refTitle.slice(0, MAX_TITLE),
    };
    const size = JSON.stringify(item).length;
    if (chars + size > maxChars) { omitted.push(pairKey(p)); continue; }
    chars += size; items.push(item);
  }
  return { items, chars, omitted, truncated: omitted.length > 0 };
}

/** تحقق برمجي صارم من حكم واحد قبل عرضه. */
export function verifyJudgment(item, j) {
  const reasons = [];
  if (!j || typeof j !== 'object') return { ok: false, reasons: ['missing'] };
  if (j.key !== item.key) reasons.push('key_mismatch');
  if (!ALLOWED_VERDICT.has(j.verdict)) reasons.push(`verdict_not_allowed:${j.verdict}`);
  const why = typeof j.why === 'string' ? j.why.trim().slice(0, 600) : '';
  if (!why) reasons.push('no_reason');
  // المقتطف يجب أن يكون حرفيًا من الجملة المرسلة
  const quote = typeof j.sentenceQuote === 'string' ? j.sentenceQuote.trim() : '';
  if (!quote) reasons.push('no_quote');
  else if (!normalizeSpace(item.sentence).includes(normalizeSpace(quote))) reasons.push('quote_not_verbatim');
  // موضوع المرجع كما ذكره النموذج يجب أن يكون من عنوان المرجع المرسل
  const topic = typeof j.referenceTopic === 'string' ? j.referenceTopic.trim() : '';
  if (topic && !normalizeSpace(item.reference.toLowerCase()).includes(normalizeSpace(topic.toLowerCase()))) reasons.push('topic_not_in_reference');
  const priority = ALLOWED_PRIORITY.has(j.priority) ? j.priority : 'medium';
  return { ok: reasons.length === 0, reasons, verdict: j.verdict, why, quote, topic: topic || null, priority };
}

/** معاينة تجريبية بلا ذكاء: لا تحكم على أي زوج؛ تبقي النتيجة فارغة بوضوح. */
export async function demoCiteMatchProvider({ items }) {
  await new Promise((r) => setTimeout(r, 120));
  return { model: 'demo-local-no-judgement', promptVersion: 'demo', judgments: [], demo: true, sent: items.length };
}

export function proxyCiteMatchProvider({ url, accessCode }) {
  return async ({ items, lang }) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, '')}/v1/citation-match`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Nabil-Access': accessCode },
        body: JSON.stringify({ items, lang }),
      });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
    return data;
  };
}

const cat = { ar: 'الاستشهادات والمراجع', en: 'Citations and references' };

function findingFor(pair, v, ms) {
  const unit = ms.units[pair.unitId];
  const refUnit = ms.units[pair.refUnitId];
  const idx = unit ? unit.text.indexOf(pair.quoteSource || '') : -1;
  const start = idx >= 0 ? idx : Math.max(0, pair.offset || 0);
  const mismatch = v.verdict === 'mismatch';
  return makeFinding({
    key: `review:citation_mismatch:${pair.unitId}:${pair.refNum}`,
    path: 'review', category: cat, method: 'contextual',
    status: 'needs_verification',
    priority: mismatch ? 'high' : v.priority,
    title: mismatch
      ? { ar: `موضوع المرجع ${pair.refNum} لا يناسب الجملة التي استشهدت به`, en: `Reference ${pair.refNum} does not match the sentence citing it` }
      : { ar: `صلة المرجع ${pair.refNum} بالجملة غير واضحة`, en: `Reference ${pair.refNum}'s relevance to the sentence is unclear` },
    fact: {
      ar: `الجملة: «${v.quote}». وبيانات المرجع ${pair.refNum} في القائمة: «${pair.refTitle.slice(0, 200)}».`,
      en: `Sentence: “${v.quote}”. Reference ${pair.refNum} in the list reads: “${pair.refTitle.slice(0, 200)}”.`,
    },
    assessment: {
      ar: `${v.why} الحكم مبني على بيانات المرجع في القائمة فقط، لا على نص المقال المرجعي، فهو قرينة لا إثبات.`,
      en: `${v.why} This judgement uses only the reference entry in the list, not the cited article's text, so it is an indication rather than proof.`,
    },
    action: {
      ar: 'راجع المقال الأصلي: إمّا أن رقم الإحالة خاطئ ويحتاج تصحيحًا، أو أن المرجع صحيح وبيانات القائمة ناقصة. لا تغيّر الرقم قبل التأكد من المصدر.',
      en: 'Check the original article: either the citation number is wrong and needs correcting, or the reference is right and the list entry is incomplete. Do not change the number before checking the source.',
    },
    evidence: [
      { role: 'manuscript', fileName: ms.fileName, version: ms.version, unitId: pair.unitId, label: unit?.label, excerpt: v.quote },
      ...(refUnit ? [{ role: 'manuscript', fileName: ms.fileName, version: ms.version, unitId: pair.refUnitId, label: refUnit.label, excerpt: refUnit.text.slice(0, 200) }] : []),
    ],
    scope: {
      ar: 'كل جملة تحمل إحالة رقمية إلى مرجع موجود في القائمة. لا يشمل نمط مؤلف-سنة، ولا الإحالات داخل الصور، ولا يتحقق من وجود المرجع خارجيًا.',
      en: 'Every sentence carrying a numeric citation to a reference present in the list. Excludes author–year style, citations inside images, and any external verification of the reference.',
    },
    extra: { start },
  });
}

/** تشغيل كامل: أزواج ← حزمة ← مزود ← تحقق ← ملاحظات. */
export async function runCitationMatch({ pairs, ms, provider, lang = 'ar', maxAttempts = 2 }) {
  const packet = buildCiteMatchPacket(pairs);
  if (!packet.items.length) return { packet, findings: [], rejected: [], model: null, promptVersion: null };
  let out; let n = 0; let err;
  while (n < maxAttempts) {
    n++;
    try { out = await provider({ items: packet.items, lang }); break; } catch (e) { err = e; if (e.code !== 'model_output_invalid') throw e; }
  }
  if (!out) throw err;

  const byKey = new Map(packet.items.map((it) => [it.key, it]));
  const pairByKey = new Map(pairs.map((p) => [pairKey(p), p]));
  const findings = []; const rejected = [];
  const seen = new Set();
  for (const j of out.judgments || []) {
    const item = byKey.get(j?.key);
    if (!item) { rejected.push({ key: j?.key || '—', reasons: ['key_not_sent'] }); continue; }
    if (seen.has(j.key)) { rejected.push({ key: j.key, reasons: ['duplicate'] }); continue; }
    seen.add(j.key);
    const v = verifyJudgment(item, j);
    if (!v.ok) { rejected.push({ key: j.key, reasons: v.reasons }); continue; }
    const pair = pairByKey.get(j.key);
    findings.push(findingFor({ ...pair, quoteSource: v.quote }, v, ms));
  }
  return {
    packet, findings, rejected,
    model: out.model || null, promptVersion: out.promptVersion || null, usage: out.usage || null,
    demo: !!out.demo, attempts: n,
  };
}
