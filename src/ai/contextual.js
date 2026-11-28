// التحليل السياقي بالذكاء الاصطناعي داخل مسار المراجعة (القسمان 5 و11 من المواصفات).
// 1) نبني «حزمة» صغيرة من المخطوطة بمعرفات المواضع نفسها (P12، T1.R2.C3) ونسجل ما لم يُرسل.
// 2) المزود يرجع ملاحظات منظمة تذكر معرفات المواضع ومقتطفات حرفية.
// 3) تحقق برمجي صارم قبل العرض: المعرف أُرسل فعلًا، المقتطف حرفي، الأرقام المذكورة موجودة في الأدلة،
//    الحالة من القائمة المسموحة فقط (لا «مطابق» من النموذج). ما يفشل يُحجب ويُسجَّل سببه.
import { authHeaders } from '../net/auth-headers.js';
import { normalizeSpace, normalizeDigits } from '../core/text.js';
import { makeFinding } from '../engine/model.js';
import { SECTION_TITLES } from '../readers/sections.js';

/** أسماء الأقسام للعرض. */
export const sectionNames = (keys, lang) => keys.map((k) => SECTION_TITLES[k]?.[lang] || k).join(lang === 'ar' ? '، ' : ', ');

export const CONTEXT_PROMPT_VERSION = 'contextual-review-1.2';
export const SCHEMA_VERSION = 'ctx-findings-1';
export const MAX_PACKET_CHARS = 30000;
export const MAX_QUOTE = 400;

/** فئات التحليل السياقي المسموحة. */
export const CTX_CATEGORIES = {
  consistency: { ar: 'اتساق الأرقام والعينة', en: 'Numeric and sample consistency', minEvidence: 2 },
  alignment: { ar: 'توافق الهدف والتصميم والاستنتاج', en: 'Aim–design–conclusion alignment', minEvidence: 2 },
  causal: { ar: 'لغة سببية غير مدعومة', en: 'Unsupported causal language', minEvidence: 1 },
  generalization: { ar: 'تعميم خارج سياق الدراسة', en: 'Over-generalisation', minEvidence: 1 },
  citation_needed: { ar: 'ادعاء قد يحتاج مرجعًا', en: 'Claim may need a citation', minEvidence: 1 },
  methods_gap: { ar: 'نقص في الوصف المنهجي', en: 'Methods reporting gap', minEvidence: 1 },
  clarity: { ar: 'وضوح ودقة الصياغة', en: 'Clarity and precision', minEvidence: 1 },
};
const ALLOWED_STATUS = new Set(['needs_verification', 'needs_author_data', 'recommendation']);
const ALLOWED_PRIORITY = new Set(['high', 'medium', 'low']);

// ترتيب أولوية الأقسام عند ضيق الحجم: الملخص والخاتمة والنتائج والجداول أولًا.
const SECTION_PRIORITY = ['front', 'abstract', 'conclusion', 'results', 'methods', 'introduction', 'discussion', 'body'];
const EXCLUDED = new Set(['references', 'acknowledgements', 'funding', 'conflicts', 'declarations', 'keywords', 'figure_legends']);

/**
 * يبني الحزمة المرسلة. كل وحدة تحمل معرفها وقسمها ونصها كما هو.
 * @returns {{ units: {id,section,kind,text,table?}[], chars, coverage: {sent, omitted, excludedSections, truncated} }}
 */
export function buildPacket(map, { maxChars = MAX_PACKET_CHARS } = {}) {
  const all = Object.values(map.units).filter((u) => u.text && u.text.trim());
  const candidates = all.filter((u) => !EXCLUDED.has(u.section));
  const rank = (s) => { const i = SECTION_PRIORITY.indexOf(s); return i < 0 ? SECTION_PRIORITY.length : i; };
  const order = new Map(all.map((u, i) => [u.id, i]));
  const sorted = candidates.slice().sort((a, b) => rank(a.section) - rank(b.section) || order.get(a.id) - order.get(b.id));
  const chosen = new Set();
  let chars = 0;
  const omitted = [];
  for (const u of sorted) {
    const len = u.text.length + u.id.length + 20;
    if (chars + len > maxChars) { omitted.push(u.id); continue; }
    chosen.add(u.id); chars += len;
  }
  const units = all.filter((u) => chosen.has(u.id)).map((u) => ({ id: u.id, section: u.section, kind: u.kind, text: u.text, ...(u.table ? { table: u.table, row: u.row, col: u.col } : {}) }));
  const excludedSections = [...new Set(all.filter((u) => EXCLUDED.has(u.section)).map((u) => u.section))];
  const omittedSections = [...new Set(omitted.map((id) => map.units[id].section))];
  return {
    units, chars,
    coverage: {
      sent: units.length, total: all.length, omitted, omittedSections, excludedSections,
      truncated: omitted.length > 0,
      sentSections: [...new Set(units.map((u) => u.section))],
      tables: [...new Set(units.filter((u) => u.table).map((u) => u.table))],
    },
  };
}

// أقسام تُرسل مع كل دفعة: التحليل السياقي يقارن الملخص والخاتمة بباقي المخطوطة،
// فلو وقعت في دفعة وحدها ضاعت المقارنة التي هي أهم ما يقدّمه هذا الفحص.
export const ANCHOR_SECTIONS = ['front', 'abstract', 'conclusion'];
export const MAX_BATCHES = 8;

/**
 * يقسّم المخطوطة إلى دفعات متتابعة تغطيها كلها، مع تكرار أقسام الإرساء في كل دفعة.
 * @returns {{ packets: {units, chars}[], coverage, anchors: string[], batches: number }}
 */
export function buildPackets(map, { maxChars = MAX_PACKET_CHARS, maxBatches = MAX_BATCHES } = {}) {
  const all = Object.values(map.units).filter((u) => u.text && u.text.trim());
  const candidates = all.filter((u) => !EXCLUDED.has(u.section));
  const size = (u) => u.text.length + u.id.length + 20;
  const pack = (u) => ({ id: u.id, section: u.section, kind: u.kind, text: u.text, ...(u.table ? { table: u.table, row: u.row, col: u.col } : {}) });
  const excludedSections = [...new Set(all.filter((u) => EXCLUDED.has(u.section)).map((u) => u.section))];
  const base = { total: all.length, excludedSections };

  if (!candidates.length) return { packets: [], anchors: [], batches: 0, coverage: { ...base, sent: 0, omitted: [], omittedSections: [], truncated: false, sentSections: [], tables: [] } };

  const anchorSet = new Set(ANCHOR_SECTIONS);
  let anchors = candidates.filter((u) => anchorSet.has(u.section));
  let rest = candidates.filter((u) => !anchorSet.has(u.section));
  let anchorChars = anchors.reduce((n, u) => n + size(u), 0);
  // لو كانت أقسام الإرساء وحدها تملأ الحزمة فلا مجال لتكرارها؛ نعود إلى تقسيم بسيط بالترتيب.
  if (anchorChars > maxChars * 0.5) { rest = candidates; anchors = []; anchorChars = 0; }

  const batches = [];
  let cur = []; let curChars = 0;
  const omitted = [];
  for (const u of rest) {
    const len = size(u);
    if (len + anchorChars > maxChars) { omitted.push(u.id); continue; } // وحدة أكبر من الحزمة كلها
    if (curChars + len + anchorChars > maxChars) { batches.push(cur); cur = []; curChars = 0; }
    cur.push(u); curChars += len;
  }
  if (cur.length) batches.push(cur);
  for (const extra of batches.splice(maxBatches)) omitted.push(...extra.map((u) => u.id));
  if (!batches.length && anchors.length) batches.push([]);

  const order = new Map(all.map((u, i) => [u.id, i]));
  const packets = batches.map((chunk) => {
    const units = [...anchors, ...chunk].sort((a, b) => order.get(a.id) - order.get(b.id)).map(pack);
    return { units, chars: units.reduce((n, u) => n + u.text.length + u.id.length + 20, 0) };
  });
  const sentIds = new Set(packets.flatMap((pk) => pk.units.map((u) => u.id)));
  const sent = [...sentIds].map((id) => map.units[id]);
  return {
    packets, batches: packets.length, anchors: anchors.map((u) => u.id),
    coverage: {
      ...base, sent: sentIds.size, omitted, omittedSections: [...new Set(omitted.map((id) => map.units[id].section))],
      truncated: omitted.length > 0,
      sentSections: [...new Set(sent.map((u) => u.section))],
      tables: [...new Set(sent.filter((u) => u.table).map((u) => u.table))],
    },
  };
}

const NUM_RE = /\d+(?:[.,]\d+)*/g;
const numsOf = (s) => (normalizeDigits(s || '').match(NUM_RE) || []).map((x) => x.replace(/,(?=\d{3}\b)/g, ''));

/** أرقام النص الوصفي يجب أن تأتي من الأدلة؛ نستثني الأعداد الصغيرة الصحيحة (رقم جدول، عدد قيم). */
function unsupportedNumbers(textBlob, evidenceText) {
  const have = new Set(numsOf(evidenceText));
  return [...new Set(numsOf(textBlob))].filter((n) => !have.has(n) && !(/^\d+$/.test(n) && Number(n) <= 20));
}

/**
 * يبحث عن رقم ورد في وصف الملاحظة داخل المواضع المرسلة في الدفعة.
 * الغرض: النموذج قد يذكر رقمًا صحيحًا موجودًا في موضع أُرسل له لكنه لم يدرجه ضمن الأدلة.
 * رفض الملاحظة كلها يُضيع ملاحظات صحيحة (قياس 0.11.0: حُجبت ملاحظة اتساق حقيقية بهذا السبب)،
 * وقبولها بلا موضع يخالف قاعدة ربط كل ملاحظة بموضع. الحل: نضيف الموضع الحامل للرقم إلى الأدلة.
 * @returns {{id, excerpt}|null}
 */
export function locateNumber(num, packetUnits, map) {
  for (const pu of packetUnits) {
    const u = map.units[pu.id];
    if (!u?.text) continue;
    const hay = normalizeDigits(u.text);
    const i = hay.indexOf(num);
    if (i < 0) continue;
    if (!numsOf(u.text).includes(num)) continue; // جزء من رقم أطول
    const from = Math.max(0, i - 90);
    const to = Math.min(u.text.length, i + num.length + 90);
    return { id: pu.id, excerpt: u.text.slice(from, to) };
  }
  return null;
}

/**
 * ادعاء غياب: «النص بعد العنوان غير موجود»، «لا يذكر المخطوط...»، «القسم فارغ».
 * عند التقسيم إلى دفعات لا يرى النموذج إلا جزءًا من المخطوطة، فغياب شيء عن دفعته
 * لا يعني غيابه عن المخطوطة. حدث هذا فعلًا على ANDV: أبلغ النموذج أن نص القسم 3.1
 * غير موجود، والنص موجود في المخطوطة لكنه كان في دفعة أخرى.
 * القاعدة: تُحجب ادعاءات الغياب عند تعدد الدفعات، ويُعلن ذلك في نطاق الفحص.
 */
const ABSENCE_RE = /\b(is|are|was|were)\s+(missing|absent|empty)\b|\bno\s+(\w+[\s-]+){0,3}(text|content|section|paragraph|statement|description|data|information|details?)\b|\bdoes not (mention|contain|include|report|state|describe|provide|give)\b|\bnot (present|provided|reported|stated|given|found|described|included)\b|\bcannot be (checked|verified|assessed)\b|\b(lacks|omits)\b|غير موجود|لا يوجد|لا توجد|لا يذكر|لا تذكر|لم يُذكر|لم يذكر|لم تُذكر|غائب|غائبة|فارغ|ناقص|ناقصة|لا يتضمن|لا يحتوي|تعذر فحص/i;

export function claimsAbsence(text) {
  return ABSENCE_RE.test(String(text || ''));
}

// صياغة سببية صريحة غير مسبوقة بأداة تحفّظ. «may reduce» و«associated with» ليست سببية.
const CAUSAL_TERM = /\b(caus(?:e|es|ed|ing)|reduc(?:e|es|ed|ing)|prevent(?:s|ed|ing)?|lead(?:s)? to|led to|result(?:s|ed)? in|improv(?:e|es|ed|ing)|increas(?:e|es|ed|ing)|decreas(?:e|es|ed|ing)|protect(?:s|ed|ing)?|lower(?:s|ed)?|effect of|due to|because of)\b|يسبب|يسبّب|تسبب|أدى إلى|يؤدي إلى|تؤدي إلى|يقلل|تقلل|يمنع|تمنع|يحسن|يحسّن|تحسن|بسبب/gi;
const HEDGE_BEFORE = /\b(may|might|could|can|possibly|potentially|likely to|appear(?:s)? to|seem(?:s)? to)\s+(?:\w+\s+)?$|(?:قد|ربما|يُحتمل أن|يحتمل أن)\s+(?:\S+\s+)?$/i;
export function hasUnhedgedCausal(text) {
  for (const m of (text || '').matchAll(CAUSAL_TERM)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    if (!HEDGE_BEFORE.test(before)) return true;
  }
  return false;
}


// ===== الحسبات المتحقَّق منها =====
// النموذج قد يحسب قيمة (فرق، مجموع، تحويل وحدة). نقبلها فقط إذا: كل رقم في الحسبة موجود في الأدلة
// أو ثابت تحويل معروف أو ناتج خطوة سابقة، والحساب نفسه صحيح ضمن دقة التقريب المكتوبة.
export const CALC_CONSTANTS = new Set(['2', '7', '10', '12', '24', '30', '52', '60', '100', '365', '1000']);

/** يقيّم تعبيرًا حسابيًا بسيطًا (+ − × ÷ وأقواس) دون eval. يرجع null إذا كان غير صالح. */
export function evalExpression(expr) {
  const src = normalizeDigits(String(expr || '')).replace(/[−–—]/g, '-').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/(\d),(?=\d{3}\b)/g, '$1');
  if (!/^[\d.\s+\-*/()]+$/.test(src) || src.length > 120) return null;
  const toks = src.match(/\d+(?:\.\d+)?|[-+*/()]/g) || [];
  let i = 0;
  const peek = () => toks[i];
  const num = () => {
    const t = toks[i++];
    if (t === '(') { const v = add(); if (toks[i++] !== ')') throw 0; return v; }
    if (t === '-') return -num();
    if (t == null || !/^\d/.test(t)) throw 0;
    return Number(t);
  };
  const mul = () => { let v = num(); while (peek() === '*' || peek() === '/') { const op = toks[i++]; const r = num(); v = op === '*' ? v * r : v / r; } return v; };
  const add = () => { let v = mul(); while (peek() === '+' || peek() === '-') { const op = toks[i++]; const r = mul(); v = op === '+' ? v + r : v - r; } return v; };
  try { const v = add(); return i === toks.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

/**
 * يتحقق من خطوات الحساب. @returns {{ ok, steps, results:Set, reasons:string[] }}
 */
export function verifyCalculations(calcs, evidenceText) {
  const reasons = []; const steps = []; const results = new Set();
  const have = new Set(numsOf(evidenceText));
  for (const c of (Array.isArray(calcs) ? calcs : []).slice(0, 6)) {
    const expr = str(c?.expression, 120); const res = normalizeDigits(str(String(c?.result ?? ''), 30)).replace(/,(?=\d{3}\b)/g, '');
    const value = evalExpression(expr);
    if (value == null || !/^-?\d+(?:\.\d+)?$/.test(res)) { reasons.push('calc_invalid'); continue; }
    const used = numsOf(expr);
    const unknown = used.filter((n) => !have.has(n) && !results.has(n) && !CALC_CONSTANTS.has(n));
    if (unknown.length) { reasons.push(`calc_unknown_number:${unknown.join(',')}`); continue; }
    const dec = (res.split('.')[1] || '').length;
    const tol = 0.5 * 10 ** -dec + 1e-9;
    if (Math.abs(value - Number(res)) > tol) { reasons.push(`calc_mismatch:${expr}=${res}`); continue; }
    steps.push({ expression: expr, result: res });
    results.add(res.replace(/^-/, ''));
  }
  return { ok: reasons.length === 0, steps, results, reasons };
}

const str = (x, max = 1200) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

/**
 * يتحقق من مخرجات النموذج ويحوّل المقبول إلى ملاحظات بالشكل الموحد.
 * @param raw مخرجات المزود { findings: [...] }
 * @param map خريطة أدلة المخطوطة (نفس الإصدار المفحوص)
 * @param packet الحزمة المرسلة فعلًا
 * @returns {{ findings, rejected: {title, reasons}[] }}
 */
export function verifyContextual(raw, map, packet, { lang = 'ar', existing = [], parts = 1, keyPrefix = 'review:ctx', only = null, forbidAbsence = false } = {}) {
  const sent = new Set(packet.units.map((u) => u.id));
  const items = Array.isArray(raw?.findings) ? raw.findings.slice(0, 40) : [];
  const findings = [];
  const rejected = [];
  const seen = new Set();
  let n = 0;
  for (const it of items) {
    const reasons = [];
    const title = str(it?.title, 200);
    const cat = CTX_CATEGORIES[it?.category] && (!only || only.includes(it.category)) ? it.category : null;
    if (!cat) reasons.push(CTX_CATEGORIES[it?.category] ? 'category_not_in_scope' : 'bad_category');
    if (!title) reasons.push('no_title');
    const fact = str(it?.fact); const assessment = str(it?.assessment); const action = str(it?.action); const authorData = str(it?.authorData, 600);
    if (!fact) reasons.push('no_fact');
    // ادعاء الغياب الذي لا يصح على شريحة هو الادعاء بأن شيئًا غائب عن المخطوطة كلها،
    // وفئته methods_gap وحدها. أما نقص علامة استشهاد أو جملة ناقصة أو صياغة ملتبسة
    // فتُرى في النص المقتبس نفسه ولا شأن لها بالدفعات الأخرى.
    // (0.11.2 حجب كل الفئات فأضاع ملاحظتين صحيحتين على ANDV: «جملة بلا مرجع» و«جملة ناقصة».)
    // في تمريرة مخصصة (forbidAbsence) الحزمة جزء من المخطوطة بالتعريف، فكل ادعاء غياب ممنوع
    // ما عدا نقص علامة الاستشهاد. أما في التحليل السياقي المقسّم فالممنوع هو methods_gap وحدها.
    const absenceBlocked = forbidAbsence ? cat !== 'citation_needed' : parts > 1 && cat === 'methods_gap';
    if (absenceBlocked && (claimsAbsence(fact) || claimsAbsence(title))) reasons.push('absence_claim_in_part');
    const status = ALLOWED_STATUS.has(it?.status) ? it.status : null;
    if (!status) reasons.push('bad_status');
    const priority = ALLOWED_PRIORITY.has(it?.priority) ? it.priority : 'medium';

    const ev = [];
    for (const e of Array.isArray(it?.evidence) ? it.evidence.slice(0, 6) : []) {
      const id = typeof e?.id === 'string' ? e.id.trim() : '';
      const quote = str(e?.quote, MAX_QUOTE + 1);
      if (!sent.has(id)) { reasons.push(`unit_not_sent:${id || '?'}`); continue; }
      const u = map.units[id];
      if (!quote || quote.length > MAX_QUOTE) { reasons.push(`bad_quote:${id}`); continue; }
      const nu = normalizeSpace(u.text); const nq = normalizeSpace(quote);
      if (!nu.includes(nq)) { reasons.push(`quote_not_found:${id}`); continue; }
      ev.push({ role: 'manuscript', fileName: map.fileName, version: map.version, unitId: id, label: u.label, excerpt: u.text.includes(quote) ? quote : nq });
    }
    if (cat === 'causal' && ev.length && !ev.some((e) => hasUnhedgedCausal(e.excerpt))) reasons.push('not_causal_wording');
    // لا أرقام مختلقة: كل رقم في الواقعة يجب أن يظهر في نصوص الأدلة
    const evText = ev.map((e) => map.units[e.unitId].text).join(' \n ');
    const calc = verifyCalculations(it?.calculations, evText);
    if (!calc.ok) reasons.push(...calc.reasons);
    let extra = unsupportedNumbers(`${fact} ${title}`, `${evText} ${[...calc.results].join(' ')} ${calc.steps.map((c) => c.expression).join(' ')}`);
    // رقم غير وارد في الأدلة لكنه موجود في موضع أُرسل في الدفعة: يُضاف موضعه إلى الأدلة بدل رفض الملاحظة.
    const added = [];
    for (const num of extra.slice(0, 3)) {
      const hit = locateNumber(num, packet.units, map);
      if (!hit || ev.some((e) => e.unitId === hit.id)) continue;
      const u = map.units[hit.id];
      ev.push({ role: 'manuscript', fileName: map.fileName, version: map.version, unitId: hit.id, label: u.label, excerpt: hit.excerpt });
      added.push(num);
    }
    if (added.length) {
      const evText2 = ev.map((e) => map.units[e.unitId].text).join(' \n ');
      extra = unsupportedNumbers(`${fact} ${title}`, `${evText2} ${[...calc.results].join(' ')} ${calc.steps.map((c) => c.expression).join(' ')}`);
    }
    if (extra.length) reasons.push(`number_not_in_evidence:${extra.join(',')}`);
    // عدد المواضع يُحسب بعد إضافة مواضع الأرقام، فهي أدلة حقيقية معروضة للمستخدم
    const distinct = new Set(ev.map((e) => e.unitId));
    if (cat && distinct.size < CTX_CATEGORIES[cat].minEvidence) reasons.push('not_enough_evidence');
    // تكرار مع ملاحظة برمجية على نفس المواضع
    const units = [...distinct].sort();
    const dupOf = existing.find((f) => f.method !== 'contextual' && f.evidence.length && f.evidence.every((e) => units.includes(e.unitId))
      && ((cat === 'consistency' && /^review:ratio/.test(f.key)) || (cat === 'causal' && /^review:causal/.test(f.key))));
    if (dupOf) reasons.push(`duplicate_of:${dupOf.id}`);
    const key = `${keyPrefix}:${cat}:${units.join('+')}`;
    if (seen.has(key)) reasons.push('duplicate');

    if (reasons.length) { rejected.push({ title: title || '—', category: cat, reasons: [...new Set(reasons)] }); continue; }
    seen.add(key);
    n++;
    const t = (s) => (s ? { ar: s, en: s, lang } : null);
    findings.push(makeFinding({
      id: `C${String(n).padStart(3, '0')}`,
      key, path: 'review', category: { ar: CTX_CATEGORIES[cat].ar, en: CTX_CATEGORIES[cat].en },
      priority, status, method: 'contextual',
      statusReason: status === 'needs_author_data'
        ? { ar: 'الحسم يحتاج بيانات أو قرارًا من المؤلف؛ النموذج لا يحدد القيمة الصحيحة.', en: 'Resolving this needs author data or a decision; the model does not determine the correct value.' }
        : status === 'needs_verification'
          ? { ar: 'ملاحظة من تحليل سياقي بالذكاء الاصطناعي؛ تحقق منها قبل الاعتماد.', en: 'Contextual AI observation; verify before acting.' }
          : null,
      title: t(title), fact: t(fact), assessment: t(assessment), action: t(action), authorData: t(authorData),
      evidence: ev,
      calculations: calc.steps.length ? calc.steps : null,
    }));
  }
  return { findings, rejected };
}

// ===== المزودون =====

/**
 * مزود «معاينة تجريبية» بدون ذكاء اصطناعي: قاعدة محلية واحدة (عدد المشاركين في الملخص مقابل الطرق/النتائج)
 * لعرض المسار واختباره فقط. تمر نتائجه بنفس التحقق البرمجي.
 */
const SAMPLE_RE = /(\d{1,3}(?:,\d{3})+|\d+)\s+(?:synthetic\s+|eligible\s+|consecutive\s+)?(participants|patients|adults|children|subjects|women|men|individuals|respondents)\b|(\d[\d,٬]*|[٠-٩][٠-٩٬]*)\s+(مشاركًا|مشارك|مريضًا|مريض|شخصًا)/gi;
export async function demoContextProvider({ units }) {
  await new Promise((r) => setTimeout(r, 200));
  const hits = [];
  for (const u of units) {
    if (u.kind !== 'para') continue;
    for (const m of u.text.matchAll(SAMPLE_RE)) hits.push({ u, quote: m[0], n: normalizeDigits(m[1] || m[3]).replace(/[,]/g, '') });
  }
  const abs = hits.filter((x) => x.u.section === 'abstract');
  const body = hits.filter((x) => ['methods', 'results'].includes(x.u.section));
  const findings = [];
  for (const a of abs) {
    const b = body.find((x) => x.n !== a.n);
    if (b && !body.some((x) => x.n === a.n)) {
      findings.push({
        category: 'consistency', status: 'needs_author_data', priority: 'high',
        title: 'Sample size differs between abstract and main text',
        fact: `The abstract reports "${a.quote}" while the ${b.u.section} section reports "${b.quote}".`,
        assessment: 'The two values may describe different stages (enrolled vs analysed); this needs confirmation.',
        action: 'Confirm which number is correct for each stage and use it consistently, or explain the difference.',
        authorData: 'How many participants were enrolled, randomised and analysed?',
        evidence: [{ id: a.u.id, quote: a.quote }, { id: b.u.id, quote: b.quote }],
      });
      break;
    }
  }
  return { model: 'demo-local-rules', promptVersion: 'demo', findings };
}

/** ملخص الملاحظات البرمجية الموجودة ليتجنب النموذج تكرارها (عنوان + مواضع فقط). */
export function knownFindings(existing) {
  return existing.filter((f) => f.method !== 'contextual' && !['compliant', 'not_applicable'].includes(f.status))
    .slice(0, 40)
    .map((f) => ({ title: String(f.title?.en || f.title?.ar || f.title || '').slice(0, 200), units: f.evidence.filter((e) => e.role === 'manuscript').map((e) => e.unitId).slice(0, 6) }));
}

// ================= تمريرة الأرقام =================
// التقسيم إلى دفعات حلّ التغطية لكنه خلق قيدًا: رقمان متعارضان في جزأين مختلفين
// لا تراهما دفعة واحدة (ظهر على ANDV: تجمّع Epuyén، 64% مقابل 21/33).
// الحل: طلب واحد يحمل الجمل والخلايا الحاملة لأرقام وحدها من المخطوطة كلها.

/** رقم يستحق المقارنة: نسبة، كسر، عدد عينة، قيمة p، فاصل ثقة، أو رقم بعلامة عشرية. */
const DATA_NUM_RE = /\d+(?:[.,]\d+)?\s*%|\b\d+\s*\/\s*\d+\b|\b[np]\s*[=<>≤≥]\s*\d|\bCI\b|\b\d+\.\d+\b|\b\d{2,}\b/i;
/** علامة استشهاد رقمية فقط: [12] أو [3–5] — لا تُحسب رقمًا للبيانات. */
const CITE_ONLY_RE = /\[\s*\d+(?:\s*[,–—-]\s*\d+)*\s*\]/g;

export function hasDataNumber(text) {
  return DATA_NUM_RE.test(String(text || '').replace(CITE_ONLY_RE, ' '));
}

/**
 * حزمة واحدة بكل المواضع الحاملة لأرقام بيانات من المخطوطة كلها.
 * عند تجاوز الحد تُقتطع المواضع الأقل كثافة رقمية، ويُسجَّل ذلك في التغطية.
 */
/**
 * يقتطع من الفقرة الجمل الحاملة لأرقام بيانات وحدها.
 * إرسال الفقرة كاملة من أجل رقم فيها أهدر المساحة: على مخطوطة حقيقية وصل 42 موضعًا
 * من 65 ثم امتلأت الحزمة. الاقتطاع يُبقي النص مقتطفًا حرفيًا من الموضع فيبقى التحقق صالحًا.
 */
export function numberSentences(text, maxChars = 700) {
  const t = String(text || '');
  if (t.length <= 200) return t;
  const parts = t.split(/(?<=[.!?؟])\s+/);
  const keep = parts.filter((x) => hasDataNumber(x));
  if (!keep.length) return t.slice(0, maxChars);
  const out = keep.join(' … ');
  return out.length <= maxChars ? out : `${out.slice(0, maxChars)}…`;
}

/**
 * حزمة واحدة بكل المواضع الحاملة لأرقام بيانات من المخطوطة كلها، مقتطعة إلى جملها الرقمية.
 * عند تجاوز الحد تُقتطع المواضع الأقل كثافة رقمية، ويُسجَّل ذلك في التغطية.
 */
export function buildNumbersPacket(map, { maxChars = MAX_PACKET_CHARS } = {}) {
  const all = Object.values(map.units).filter((u) => u.text && u.text.trim());
  const candidates = all.filter((u) => !EXCLUDED.has(u.section) && hasDataNumber(u.text));
  const trimmed = new Map(candidates.map((u) => [u.id, u.kind === 'cell' ? u.text : numberSentences(u.text)]));
  const size = (u) => trimmed.get(u.id).length + u.id.length + 20;
  const order = new Map(all.map((u, i) => [u.id, i]));
  const ranked = [...candidates].sort((a, b) => {
    const d = (trimmed.get(b.id).match(/\d/g) || []).length - (trimmed.get(a.id).match(/\d/g) || []).length;
    return d || order.get(a.id) - order.get(b.id);
  });
  const chosen = []; let chars = 0; const omitted = [];
  for (const u of ranked) {
    if (chars + size(u) > maxChars) { omitted.push(u.id); continue; }
    chosen.push(u); chars += size(u);
  }
  chosen.sort((a, b) => order.get(a.id) - order.get(b.id));
  const units = chosen.map((u) => ({ id: u.id, section: u.section, kind: u.kind, text: trimmed.get(u.id), ...(u.table ? { table: u.table, row: u.row, col: u.col } : {}) }));
  return {
    units, chars,
    coverage: {
      total: all.length, withNumbers: candidates.length, sent: units.length,
      omitted, truncated: omitted.length > 0,
      sentSections: [...new Set(chosen.map((u) => u.section))],
      tables: [...new Set(chosen.filter((u) => u.table).map((u) => u.table))],
    },
  };
}

/** تمريرة الأرقام: طلب واحد، فئة «اتساق الأرقام» وحدها، وممنوع ادعاء الغياب. */
export async function runNumbersPass({ map, provider, articleType, lang = 'ar', existing = [], maxAttempts = 2, maxChars }) {
  const packet = buildNumbersPacket(map, { maxChars });
  if (!packet.units.length) return { packet, findings: [], rejected: [], model: null, promptVersion: null };
  let out; let err; let attempts = 0;
  while (attempts < maxAttempts) {
    attempts++;
    try { out = await provider({ units: packet.units, articleType, lang, scope: 'numbers', part: 1, parts: 1, known: knownFindings(existing) }); break; }
    catch (e) { err = e; if (e.code !== 'model_output_invalid') throw e; }
  }
  if (!out) throw err;
  const r = verifyContextual(out, map, packet, { lang, existing, keyPrefix: 'review:num', only: ['consistency'], forbidAbsence: true });
  return { packet, findings: r.findings, rejected: r.rejected, model: out.model, promptVersion: out.promptVersion, usage: out.usage, attempts };
}

export function proxyContextProvider({ url, accessCode }) {
  return async ({ units, articleType, lang, part = 1, parts = 1, scope = null, known = [] }) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, '')}/v1/contextual-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders(accessCode)) },
        body: JSON.stringify({ units: units.map((u) => ({ id: u.id, section: u.section, text: u.text, ...(u.table ? { table: u.table, row: u.row, col: u.col } : {}) })), articleType, lang, part, parts, scope, known }),
      });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.detail ? `${data.error}: ${data.detail}` : data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
    return data;
  };
}

/**
 * تشغيل كامل مع إعادة محاولة محدودة عند رد غير صالح. لا يعيد ملاحظة لم تمر بالتحقق.
 */
export async function runContextual({ map, provider, articleType, lang = 'ar', existing = [], maxAttempts = 2, maxChars, maxBatches, onProgress = null }) {
  const plan = buildPackets(map, { maxChars, maxBatches });
  const packet = { units: plan.packets.flatMap((p) => p.units), chars: plan.packets.reduce((n, p) => n + p.chars, 0), coverage: plan.coverage, batches: plan.batches, anchors: plan.anchors };
  if (!plan.packets.length) return { packet, findings: [], rejected: [], model: null, promptVersion: null, attempts: 0 };

  const findings = []; const rejected = [];
  let model = null; let promptVersion = null; let attempts = 0;
  const usage = { input_tokens: 0, output_tokens: 0 };
  const seenKeys = new Set();

  for (const [i, pk] of plan.packets.entries()) {
    if (onProgress) onProgress(i + 1, plan.packets.length);
    let out; let lastErr; let n = 0;
    while (n < maxAttempts) {
      n++; attempts++;
      // الملاحظات المقبولة حتى الآن تُرسل ضمن «المعروف» حتى لا تتكرر بين الدفعات.
      try { out = await provider({ units: pk.units, articleType, lang, part: i + 1, parts: plan.packets.length, known: knownFindings([...existing, ...findings]) }); break; } catch (e) {
        lastErr = e;
        if (e.code !== 'model_output_invalid') throw e;
      }
    }
    if (!out) throw lastErr;
    const r = verifyContextual(out, map, pk, { lang, existing: [...existing, ...findings], parts: plan.packets.length });
    for (const f of r.findings) { if (seenKeys.has(f.key)) continue; seenKeys.add(f.key); findings.push(f); }
    rejected.push(...r.rejected);
    model = out.model || model; promptVersion = out.promptVersion || promptVersion;
    if (out.usage) { usage.input_tokens += out.usage.input_tokens || 0; usage.output_tokens += out.usage.output_tokens || 0; }
  }
  return { packet, findings, rejected, model, promptVersion, usage, attempts, batches: plan.batches };
}

// ===== ترجمة الملاحظات عند الطلب =====
// التحليل يُكتب بلغة تقرير المشروع فقط (أرخص). عند عرض الملاحظات بلغة أخرى يطلب المستخدم ترجمتها
// بنموذج أرخص مرة واحدة، وتُحفظ مع التشغيل. الترجمة لا تُقبل إذا غيّرت رقمًا أو نصًا مقتبسًا.
export const TR_FIELDS = ['title', 'fact', 'assessment', 'action', 'authorData'];

export function needsTranslation(findings, lang) {
  return findings.filter((f) => f.method === 'contextual' && f.title?.lang && f.title.lang !== lang && !(f.translated || []).includes(lang));
}

const QUOTE_RE = /"([^"]{3,})"|“([^”]{3,})”|«([^»]{3,})»/g;
const quotesOf = (s) => [...(s || '').matchAll(QUOTE_RE)].map((m) => (m[1] || m[2] || m[3]).trim());
const sortedNums = (s) => numsOf(s).sort().join('|');

/** يقارن حقلًا أصليًا بترجمته: نفس الأرقام، وكل نص مقتبس موجود حرفيًا. */
export function verifyTranslation(original, translated) {
  const reasons = [];
  if (original && !translated?.trim()) reasons.push('empty');
  if (sortedNums(original) !== sortedNums(translated)) reasons.push('numbers_changed');
  const nt = normalizeSpace(translated || '');
  for (const q of quotesOf(original)) if (!nt.includes(normalizeSpace(q))) { reasons.push('quote_changed'); break; }
  return { ok: reasons.length === 0, reasons };
}

export function proxyTranslateProvider({ url, accessCode }) {
  return async ({ items, target }) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, '')}/v1/translate-findings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders(accessCode)) }, body: JSON.stringify({ items, target }),
      });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
    return data;
  };
}

/**
 * يترجم ويتحقق. يعدّل الملاحظات في مكانها (يملأ مفتاح اللغة الهدف فقط) ويرجع ملخصًا.
 */
export async function translateFindings({ findings, target, provider }) {
  const todo = needsTranslation(findings, target);
  if (!todo.length) return { applied: [], failed: [], model: null };
  const items = todo.map((f) => Object.fromEntries([['id', f.id], ...TR_FIELDS.map((k) => [k, f[k] ? (f[k][f.title.lang] || f[k].ar || f[k].en || '') : ''])]));
  const out = await provider({ items, target });
  const byId = new Map((out.items || []).map((x) => [x.id, x]));
  const applied = []; const failed = [];
  for (const f of todo) {
    const tr = byId.get(f.id);
    if (!tr) { failed.push({ id: f.id, reasons: ['missing'] }); continue; }
    const src = items.find((x) => x.id === f.id);
    const bad = TR_FIELDS.flatMap((k) => (src[k] ? verifyTranslation(src[k], tr[k]).reasons.map((r) => `${k}:${r}`) : []));
    if (bad.length) { failed.push({ id: f.id, reasons: bad }); continue; }
    for (const k of TR_FIELDS) if (f[k] && tr[k]) f[k] = { ...f[k], [target]: tr[k].trim() };
    f.translated = [...(f.translated || []), target];
    applied.push(f.id);
  }
  return { applied, failed, model: out.model || null, promptVersion: out.promptVersion || null };
}
