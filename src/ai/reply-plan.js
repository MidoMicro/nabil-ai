// «خطة الرد على المحكّمين» (0.29.0) — الجزء الذكي: لكل طلب شرح + تعديل مقترح + رد مقترح بلغة البحث
// مع ترجمة عربية + مهمة للمؤلف + جملة تحتاج مرجعًا. كل مخرج يمر بتحقق برمجي قبل العرض:
// - الرد قبل التعديل لا يدّعي التنفيذ أبدًا («سنفعل» لا «فعلنا»). صيغة «فعلنا» تُحفظ منفصلة ولا تُستخدم
//   إلا بعد أن يثبت التطبيق أن التعديل نفسه موجود في النسخة الجديدة.
// - لا رقم ولا شكل ولا جدول من خارج المصادر المرسلة. التعديل يقتبس نصًا موجودًا حرفيًا.
// - الجملة التي تحتاج مرجعًا تُقتبس حرفيًا من المخطوطة؛ النموذج لا يقترح مرجعًا بنفسه أبدًا.
import { authHeaders } from '../net/auth-headers.js';
import { normalizeSpace, normalizeDigits, contentTokens } from '../core/text.js';
import { DONE_CLAIM } from './replies.js';

export const PLAN_PROMPT_VERSION = 'reply-plan-1.0';
export const REFS_PROMPT_VERSION = 'reference-support-1.0';
export const MAX_PLAN_PACKET = 22000;
const MAX_UNIT_CHARS = 1200;
const MAX_CTX = 3;
export const MAX_REF_ROWS = 8;
export const MAX_CANDIDATES = 5;

const NUM_RE = /\d+(?:[.,]\d+)*/g;
const numsOf = (s) => (normalizeDigits(s || '').match(NUM_RE) || []).map((x) => x.replace(/,(?=\d{3}\b)/g, ''));
const FIG_TAB = /\b(fig(?:ure)?s?\.?|tables?)\s*(\d+)|(الشكل|شكل|الجدول|جدول)\s*(?:رقم\s*)?(\d+)/gi;
const overlap = (a, b) => { const A = new Set(a); const B = new Set(b); if (!A.size || !B.size) return 0; let i = 0; for (const x of A) if (B.has(x)) i++; return i / A.size; };
const arShare = (s) => { const letters = (s || '').replace(/[^\p{L}]/gu, ''); return letters.length ? (s.match(/[؀-ۿ]/g) || []).length / letters.length : 0; };

// ===== 1) الحزمة =====
/** لكل طلب: نصه، التعليق الأصلي، المكان، وحتى 3 فقرات سياق من المخطوطة نفسها. */
export function buildPlanItems(plan, M, { replyLanguage = 'en' } = {}) {
  const headings = new Set(M.blocks.filter((b) => b.type === 'para' && b.isHeading).map((b) => b.id));
  const paras = Object.values(M.units).filter((u) => u.kind === 'para' && !headings.has(u.id) && u.section !== 'references' && u.text.length > 20);
  const cellOf = (id) => M.units[id];
  return plan.rows.map((r) => {
    const kw = contentTokens(`${r.intro || ''} ${r.text}`);
    const pool = r.sections?.length ? paras.filter((u) => r.sections.includes(u.section)) : paras;
    const ranked = (pool.length ? pool : paras).map((u) => ({ u, s: overlap(kw, contentTokens(u.text)) })).filter((x) => x.s > 0.08).sort((a, b) => b.s - a.s).map((x) => x.u);
    const ctx = [];
    if (r.location?.unitId && cellOf(r.location.unitId)) ctx.push(cellOf(r.location.unitId));
    for (const u of ranked) { if (ctx.length >= MAX_CTX) break; if (!ctx.some((c) => c.id === u.id)) ctx.push(u); }
    if (!ctx.length && r.sections?.length) for (const u of pool.slice(0, 2)) ctx.push(u);
    return {
      id: r.id, who: r.who, type: r.type, request: r.intro ? `${r.intro} ${r.text}` : r.text, comment: r.comment,
      from: r.group.type === 'editor' ? 'editor' : r.group.type === 'reviewer' ? `reviewer ${r.group.n}` : 'general',
      replyLanguage, location: r.location ? r.location.label.en : null, certainty: r.certainty,
      context: ctx.map((u) => ({ id: u.id, label: u.label.en, text: u.text.slice(0, MAX_UNIT_CHARS) })),
    };
  });
}

/** يقسم الطلبات إلى دفعات تحت الحد (كلها ضمن التشغيل نفسه، فتُحسب تشغيلًا واحدًا). */
export function batchItems(items, maxChars = MAX_PLAN_PACKET) {
  const out = []; let cur = []; let n = 0;
  for (const it of items) {
    const s = JSON.stringify(it).length;
    if (cur.length && n + s > maxChars) { out.push(cur); cur = []; n = 0; }
    cur.push(it); n += s;
  }
  if (cur.length) out.push(cur);
  return out;
}

// ===== 2) التحقق =====
export function inventorySets(map) {
  const figures = new Set(); const tables = new Set();
  for (const u of Object.values(map.units)) for (const m of normalizeDigits(u.text || '').matchAll(FIG_TAB)) ((/tab|جدول/i.test(m[1] || m[3])) ? tables : figures).add(Number(m[2] || m[4]));
  return { figures, tables };
}

const clip = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '');

export function verifyPlanItem(item, d, inv) {
  const reasons = []; const notes = [];
  const sources = [item.request, item.comment, item.location || '', ...item.context.map((c) => `${c.label} ${c.text}`)].join(' \n ');
  const have = new Set(numsOf(sources));
  const extra = (s) => [...new Set(numsOf(s))].filter((n) => !have.has(n));
  const figTabBad = (s) => { for (const m of (s || '').matchAll(FIG_TAB)) { const isT = /tab|جدول/i.test(m[1] || m[3]); const n = Number(m[2] || m[4]); if (!(isT ? inv.tables : inv.figures).has(n)) return `${isT ? 'table' : 'figure'}:${n}`; } return null; };
  const langBad = (s) => { const letters = (s || '').replace(/[^\p{L}]/gu, ''); if (letters.length < 10) return false; const a = arShare(s); return item.replyLanguage === 'en' ? a > 0.3 : a < 0.3; };

  const explain = clip(d?.explain, 1200);
  const replyPending = clip(d?.replyPending, 3000);
  const trPending = clip(d?.translationPending, 3000) || null;
  const authorTask = clip(d?.authorTask, 800) || null;
  const action = ['edit', 'author', 'justify'].includes(d?.action) ? d.action : null;
  if (!explain) reasons.push('no_explain');
  if (!replyPending) reasons.push('empty');
  if (!action) reasons.push('bad_action');
  if (DONE_CLAIM.test(replyPending)) reasons.push('claims_unverified_action');
  if (trPending && DONE_CLAIM.test(trPending)) reasons.push('translation_claims_action');
  if (langBad(replyPending)) reasons.push(`wrong_language:${item.replyLanguage}`);
  const bn = extra(replyPending); if (bn.length) reasons.push(`number_not_in_sources:${bn.join(',')}`);
  const ft = figTabBad(replyPending); if (ft) reasons.push(`unknown_${ft}`);
  if (action === 'author' && !authorTask) reasons.push('author_task_missing');

  // التعديل المقترح
  let edit = null;
  const e = d?.manuscriptEdit;
  if (e && typeof e === 'object' && (e.unitId || e.current || e.proposed)) {
    const ctx = item.context.find((c) => c.id === e.unitId);
    const cur = clip(e.current, 2000); const prop = clip(e.proposed, 3000);
    const er = [];
    if (!ctx) er.push('edit_unit_not_sent');
    else if (!cur || !normalizeSpace(ctx.text).includes(normalizeSpace(cur))) er.push('edit_quote_not_found');
    if (!prop) er.push('edit_empty');
    if (cur && prop && normalizeSpace(cur) === normalizeSpace(prop)) er.push('edit_unchanged');
    const eb = extra(prop); if (eb.length) er.push(`edit_number_not_in_sources:${eb.join(',')}`);
    const ef = figTabBad(prop); if (ef) er.push(`edit_unknown_${ef}`);
    if (er.length) reasons.push(...er); else edit = { unitId: e.unitId, label: ctx.label, current: cur, proposed: prop };
  }
  if (action === 'edit' && !edit && !reasons.some((r) => r.startsWith('edit_'))) reasons.push('edit_missing');

  // صيغة «فعلنا»: تُقبل فقط مع تعديل صالح، ولا تُعرض إلا بعد التحقق من وجوده في النسخة الجديدة
  let replyDone = null; let trDone = null;
  if (edit) {
    const rd = clip(d?.replyDone, 3000);
    const bad = !rd || langBad(rd) || extra(rd).length || figTabBad(rd);
    if (rd && !bad) { replyDone = rd; trDone = clip(d?.translationDone, 3000) || null; }
    else if (rd) notes.push('reply_done_dropped');
  }

  // الجملة التي تحتاج مرجعًا: اقتباس حرفي من فقرة مرسلة + كلمات بحث نظيفة
  let citationNeed = null;
  const cn = d?.citationNeed;
  if (cn && typeof cn === 'object' && (cn.sentence || cn.query)) {
    const ctx = item.context.find((c) => c.id === cn.unitId);
    const sentence = clip(cn.sentence, 700);
    const query = clip(cn.query, 160).replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (ctx && sentence && normalizeSpace(ctx.text).includes(normalizeSpace(sentence)) && query.split(' ').length >= 2) citationNeed = { unitId: cn.unitId, label: ctx.label, sentence, query };
    else notes.push('citation_need_dropped');
  }
  return { ok: reasons.length === 0, reasons, notes, explain, action, edit, replyPending, trPending, replyDone, trDone, authorTask, citationNeed, decision: 'pending' };
}

// ===== 3) المزودون =====
export async function demoPlanProvider({ items }) {
  await new Promise((r) => setTimeout(r, 120));
  return {
    model: 'demo-local-templates', promptVersion: 'demo',
    items: items.map((it) => {
      const author = it.who === 'author';
      const first = it.context[0];
      const quote = it.type === 'reference' && first ? (first.text.match(/[^.!?]+[.!?]/) || [first.text])[0].trim() : null;
      return {
        id: it.id,
        explain: author ? 'معاينة تجريبية: الطلب يحتاج بيانات أو قرارًا منك، ولا يمكن للبرنامج تنفيذه.' : 'معاينة تجريبية: الطلب يمكن معالجته بتعديل نصي في الموضع المحدد.',
        action: author ? 'author' : 'justify',
        manuscriptEdit: null,
        replyPending: author ? 'Thank you for this comment. [Pending: describe what was done and where, once the author has completed it.]' : 'Thank you for this helpful comment. We will revise the manuscript accordingly. [Pending: state the change and its location.]',
        translationPending: author ? 'شكرًا على هذا التعليق. [معلّق: اذكر ما تم ومكانه بعد أن ينجزه المؤلف.]' : 'شكرًا على هذا التعليق المفيد. سنعدّل المخطوطة بناءً عليه. [معلّق: اذكر التعديل ومكانه.]',
        replyDone: null, translationDone: null,
        authorTask: author ? 'معاينة تجريبية: نفّذ المطلوب أو قرر ردًا مبررًا، ثم أخبر البرنامج بما تم.' : null,
        citationNeed: quote ? { unitId: first.id, sentence: quote, query: contentTokens(quote).slice(0, 6).join(' ') } : null,
      };
    }),
  };
}

const post = async (url, accessCode, body) => {
  let res;
  try { res = await fetch(`${url.replace(/\/+$/, '')}/v1/reply-plan`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders(accessCode)) }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('network'), { code: 'network' }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
  return data;
};
export function proxyPlanProvider({ url, accessCode }) {
  return ({ items, lang }) => post(url, accessCode, { mode: 'plan', items, lang });
}
export function proxyRefsProvider({ url, accessCode }) {
  return ({ items, lang }) => post(url, accessCode, { mode: 'refs', items, lang });
}

// ===== 4) التشغيل =====
export async function runPlanDrafts({ plan, M, provider, lang = 'ar', maxAttempts = 2, onProgress = null }) {
  const replyLanguage = plan.language === 'ar' ? 'ar' : 'en';
  const items = buildPlanItems(plan, M, { replyLanguage });
  const batches = batchItems(items);
  const inv = inventorySets(M);
  const drafts = {}; let model = null; let promptVersion = null; const usage = [];
  for (let b = 0; b < batches.length; b++) {
    if (onProgress) onProgress({ done: b, total: batches.length });
    let out; let n = 0; let err;
    while (n < maxAttempts) { n++; try { out = await provider({ items: batches[b], lang }); break; } catch (e) { err = e; if (e.code !== 'model_output_invalid') throw e; } }
    if (!out) throw err;
    model = out.model || model; promptVersion = out.promptVersion || promptVersion; if (out.usage) usage.push(out.usage);
    const byId = new Map((out.items || []).map((d) => [d?.id, d]));
    for (const it of batches[b]) {
      const d = byId.get(it.id);
      drafts[it.id] = d ? verifyPlanItem(it, d, inv) : { ok: false, reasons: ['missing'], notes: [], decision: 'pending' };
    }
  }
  return { drafts, model, promptVersion, usage, batches: batches.length, items: items.length, replyLanguage };
}

// ===== 5) تقييم المراجع المرشّحة (الدعم منفصل عن وجود المرجع) =====
export const SUPPORT = {
  supports: { ar: 'يبدو داعمًا (تقييم مبدئي من العنوان والملخص)', en: 'Appears supportive (preliminary, from title and abstract)' },
  partial: { ar: 'داعم جزئيًا (تقييم مبدئي)', en: 'Partly supportive (preliminary)' },
  unrelated: { ar: 'لا يبدو داعمًا لهذه الجملة', en: 'Does not appear to support this sentence' },
  unclear: { ar: 'غير واضح من العنوان والملخص', en: 'Unclear from title and abstract' },
};

export function verifySupport(rowsWithCandidates, out) {
  const known = new Map(rowsWithCandidates.map((r) => [r.key, new Map(r.candidates.map((c) => [c.cid, c]))]));
  const res = {};
  for (const r of rowsWithCandidates) { res[r.key] = {}; for (const c of r.candidates) res[r.key][c.cid] = { verdict: 'unclear', why: null, quote: null, judged: false }; }
  for (const j of Array.isArray(out?.judgments) ? out.judgments : []) {
    const cands = known.get(j?.key); const c = cands?.get(j?.cid);
    if (!c || !SUPPORT[j.verdict]) continue;
    const q = clip(j.quote, 400);
    const okQuote = q && normalizeSpace(`${c.title} ${c.abstract || ''}`).includes(normalizeSpace(q));
    res[j.key][j.cid] = { verdict: j.verdict, why: clip(j.why, 500) || null, quote: okQuote ? q : null, judged: true };
  }
  return res;
}

export async function demoRefsProvider({ items }) {
  await new Promise((r) => setTimeout(r, 80));
  return { model: 'demo-local-templates', promptVersion: 'demo', judgments: items.flatMap((it) => it.candidates.map((c) => ({ key: it.key, cid: c.cid, verdict: 'unclear', why: 'معاينة تجريبية: لا تقييم حقيقي.', quote: null }))) };
}
