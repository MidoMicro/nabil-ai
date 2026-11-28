// «الصياغة الأكاديمية»: تقسيم النص إلى جمل، إرسالها للمزود، والتحقق البرمجي من كل جملة مقترحة.
// أي جملة تغيّر رقمًا أو مرجعًا أو اختصارًا تُرفض تلقائيًا. تغيّر درجة اليقين أو ظهور سببية جديدة يظهر كتنبيه.
import { authHeaders } from '../net/auth-headers.js';
import { normalizeDigits } from '../core/text.js';

export const PROMPT_VERSION = 'academic-style-1.0';

/** تقسيم إلى جمل مع الحفاظ على الأرقام العشرية والاختصارات الشائعة. */
export function splitSentences(text) {
  const prot = text.replace(/\b(e\.g\.|i\.e\.|et al\.|vs\.|Fig\.|No\.|approx\.|Dr\.|Prof\.)/gi, (m) => m.replace(/\./g, '\u0000'));
  const out = [];
  let start = 0;
  for (let i = 0; i < prot.length; i++) {
    const ch = prot[i];
    if (!/[.!?؟]/.test(ch)) continue;
    if (ch === '.' && /\d/.test(prot[i - 1] || '') && /\d/.test(prot[i + 1] || '')) continue;
    let j = i + 1;
    while (j < prot.length && /[)\]"'»”’]/.test(prot[j])) j++;
    if (j < prot.length && !/\s/.test(prot[j])) continue;
    out.push(text.slice(start, j).trim());
    start = j;
  }
  if (start < text.length && text.slice(start).trim()) out.push(text.slice(start).trim());
  return out.filter(Boolean).map((t, i) => ({ id: `s${i + 1}`, text: t }));
}

export const countWords = (t) => (t || '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** العناصر المقفلة: الأرقام (بإشاراتها ووحداتها الملاصقة)، الإحالات، الاختصارات. */
export function locks(text) {
  const t = normalizeDigits(text || '').replace(/[‐-―−]/g, '-');
  const numbers = (t.match(/[<>≤≥±=]?\s?\d+(?:[.,]\d+)*\s?%?/g) || []).map((x) => x.replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, ''));
  const citations = (t.match(/\[\s*\d+(?:\s*[-,]\s*\d+)*\s*\]/g) || []).map((x) => x.replace(/\s/g, ''));
  const abbreviations = (t.match(/\b[A-Z][A-Z0-9]{1,}[a-z]?\b/g) || []).filter((x) => !/^(I|A)$/.test(x));
  const pvals = (t.match(/\b[pP]\s?[<>=≤≥]\s?0?\.\d+/g) || []).map((x) => x.replace(/\s/g, '').toLowerCase());
  return { numbers, citations, abbreviations, pvals };
}

const ms = (arr) => arr.slice().sort().join('|');
function diffList(a, b) {
  const missing = a.slice(); const added = [];
  for (const x of b) { const i = missing.indexOf(x); if (i >= 0) missing.splice(i, 1); else added.push(x); }
  return { missing, added };
}

const HEDGE = /\b(may|might|could|possibly|potentially|suggest(?:s|ed)?|appear(?:s|ed)?|likely|associated|association|correlat\w*)\b|قد|ربما|يُحتمل|يحتمل|يشير|تشير|ارتبط|ارتباط|مرتبط/gi;
const CAUSAL = /\b(cause[sd]?|causing|lead(?:s)? to|led to|result(?:s|ed)? in|prevent(?:s|ed)?|prove[sd]?|due to|because of|effect of)\b|يسبب|يسبّب|تسبب|أدى إلى|يؤدي إلى|يمنع|أثبت|بسبب/gi;
const count = (re, s) => ((s || '').match(re) || []).length;

/**
 * يتحقق من جملة مقترحة مقابل الأصل.
 * @returns {{ ok, blocked: string[], warnings: string[] }}
 *   blocked: أسباب تمنع القبول (أرقام/مراجع/اختصارات/قيم P تغيّرت أو جملة فارغة)
 *   warnings: تنبيهات يراها المؤلف (اليقين/السببية/طول)
 */
export function verifyRevision(original, revised, { allowEmpty = false } = {}) {
  const blocked = []; const warnings = [];
  if (!revised || !revised.trim()) {
    if (!allowEmpty) blocked.push('empty');
    return { ok: blocked.length === 0, blocked, warnings };
  }
  const a = locks(original); const b = locks(revised);
  for (const k of ['numbers', 'citations', 'abbreviations', 'pvals']) {
    if (ms(a[k]) !== ms(b[k])) blocked.push(k);
  }
  if (count(HEDGE, original) > count(HEDGE, revised)) warnings.push('hedge_removed');
  if (count(CAUSAL, revised) > count(CAUSAL, original)) warnings.push('causal_added');
  const lo = countWords(original); const lr = countWords(revised);
  if (lr > lo * 1.6 + 5) warnings.push('much_longer');
  return { ok: blocked.length === 0, blocked, warnings, detail: { original: a, revised: b, numbers: diffList(a.numbers, b.numbers) } };
}

/** للتحقق على مستوى الفقرة كاملة في وضع الاختصار (الأرقام قد تنتقل بين الجمل). */
export function verifyWhole(originalText, revisedText) {
  const a = locks(originalText); const b = locks(revisedText);
  const blocked = ['numbers', 'citations', 'abbreviations', 'pvals'].filter((k) => ms(a[k]) !== ms(b[k]));
  return { ok: blocked.length === 0, blocked };
}

// ===== المزودون =====

/** وضع تجريبي محلي (بدون ذكاء اصطناعي): تحسينات أسلوبية بسيطة بقواعد ثابتة لعرض الواجهة واختبارها. */
const DEMO_RULES = [
  [/\bin order to\b/gi, 'to'], [/\ba lot of\b/gi, 'many'], [/\butilize[sd]?\b/gi, (m) => m.replace(/utiliz/i, 'us')],
  [/\bit is important to note that\s*/gi, ''], [/\bvery\s+/gi, ''], [/\bshowed that\b/gi, 'indicated that'],
  [/\bdue to the fact that\b/gi, 'because'], [/\bat this point in time\b/gi, 'currently'], [/\bwas found to be\b/gi, 'was'],
  [/قام الباحثون بإجراء/g, 'أجرى الباحثون'], [/من أجل أن/g, 'لكي'], [/بشكل كبير جدًا/g, 'بدرجة كبيرة'], [/تجدر الإشارة إلى أن\s*/g, ''],
];
const DEMO_SHORT = [[/\bIn this (?:synthetic )?(?:study|trial),?\s*/gi, ''], [/\s*\b(?:however|moreover|furthermore|additionally),?\s*/gi, ' '], [/في هذه الدراسة،?\s*/g, '']];

function demoRevise(s, mode) {
  let t = s;
  for (const [re, rep] of DEMO_RULES) t = t.replace(re, rep);
  if (mode === 'shorten') for (const [re, rep] of DEMO_SHORT) t = t.replace(re, rep);
  t = t.replace(/\s{2,}/g, ' ').trim();
  if (t && /^[a-z]/.test(t)) t = t[0].toUpperCase() + t.slice(1);
  return t;
}

export async function demoProvider({ sentences, mode }) {
  await new Promise((r) => setTimeout(r, 250));
  return { model: 'demo-local-rules', promptVersion: 'demo', revisions: sentences.map((s) => ({ id: s.id, revised: demoRevise(s.text, mode) })) };
}

export function proxyProvider({ url, accessCode }) {
  return async ({ sentences, mode, targetWords }) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, '')}/v1/academic-style`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders(accessCode)) },
        body: JSON.stringify({ sentences, mode, targetWords }),
      });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.detail ? `${data.error}: ${data.detail}` : data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
    return data;
  };
}

/**
 * تشغيل كامل: تقسيم → مزود → تحقق كل جملة. لا يُقبل شيء تلقائيًا؛ المؤلف يقرر جملة بجملة.
 */
export async function runAcademic({ text, mode = 'polish', targetWords = null, provider }) {
  const sentences = splitSentences(text);
  if (!sentences.length) return { sentences: [], items: [] };
  const out = await provider({ sentences, mode, targetWords });
  const byId = new Map((out.revisions || []).map((r) => [r.id, r.revised]));
  const items = sentences.map((s) => {
    const revised = byId.has(s.id) ? byId.get(s.id) : null;
    if (revised == null) return { ...s, revised: null, changed: false, check: { ok: false, blocked: ['missing'], warnings: [] } };
    const changed = revised.trim() !== s.text.trim();
    const check = changed ? verifyRevision(s.text, revised, { allowEmpty: mode === 'shorten' }) : { ok: true, blocked: [], warnings: [] };
    return { ...s, revised, changed, check };
  });
  return { model: out.model, promptVersion: out.promptVersion, usage: out.usage || null, items, wordsBefore: countWords(text) };
}

/** يجمّع النص النهائي من قرارات القبول. */
export function assemble(items, accepted) {
  return items.map((it) => (accepted[it.id] && it.changed && it.check.ok ? it.revised : it.text)).filter((x) => x && x.trim()).join(' ');
}

/** مسودة إقرار استخدام الذكاء الاصطناعي — يعتمدها المؤلف ويعدّلها؛ لا تُدرج تلقائيًا. */
export function disclosureDraft(lang, model) {
  const m = model && !/demo/.test(model) ? model : 'Claude (Anthropic)';
  return lang === 'ar'
    ? `استُخدمت أداة ذكاء اصطناعي توليدي (${m}) لتحسين اللغة ووضوح الصياغة في أجزاء من المخطوطة. راجع المؤلفون كل التعديلات وعدّلوها عند الحاجة، ويتحملون المسؤولية الكاملة عن المحتوى. لم تُستخدم الأداة لتوليد بيانات أو نتائج أو مراجع.`
    : `Generative AI (${m}) was used to improve the language and readability of parts of this manuscript. The authors reviewed and edited all suggestions as needed and take full responsibility for the content. The tool was not used to generate data, results or references.`;
}
