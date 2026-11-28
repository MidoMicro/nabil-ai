// المرحلة 4ب: مسودات ردود على المحكّمين بالذكاء الاصطناعي — مسودات فقط، يقبلها المؤلف أو يرفضها.
// حواجز برمجية: لا ادعاء تنفيذ («أضفنا/صححنا/أجرينا») إلا لطلب «تم التحقق من تعديله»،
// لا أرقام أو أشكال أو جداول من خارج المصادر المرسلة، واقتراح تعديل المخطوطة يقتبس نصًا موجودًا حرفيًا.
import { authHeaders } from '../net/auth-headers.js';
import { normalizeSpace, normalizeDigits, contentTokens } from '../core/text.js';

export const REPLY_PROMPT_VERSION = 'reply-drafts-1.1';
const MAX_UNITS_PER_ROW = 3;
const MAX_UNIT_CHARS = 900;
export const MAX_REPLY_PACKET = 24000;

const NUM_RE = /\d+(?:[.,]\d+)*/g;
const numsOf = (s) => (normalizeDigits(s || '').match(NUM_RE) || []).map((x) => x.replace(/,(?=\d{3}\b)/g, ''));
const jacc = (a, b) => { const A = new Set(a); const B = new Set(b); if (!A.size || !B.size) return 0; let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i); };

// ادعاء إجراء مكتمل (ماضٍ) بالإنجليزية والعربية
export const DONE_CLAIM = /\b(?:we|authors?)\s+(?:have\s+|had\s+)?(?:now\s+)?(corrected|revised|added|updated|removed|deleted|changed|modified|clarified|included|performed|conducted|replaced|rewritten|rewrote|expanded|amended|fixed|increased|improved|restructured|reorgani[sz]ed|shortened|edited|re-?ran|calculated|analy[sz]ed)\b|\b(?:has|have)\s+been\s+(corrected|revised|added|updated|removed|deleted|changed|modified|clarified|included|performed|conducted|replaced|expanded|amended|fixed|increased|improved)\b|(?:صححنا|صحّحنا|عدلنا|عدّلنا|أضفنا|حدثنا|حدّثنا|حذفنا|أجرينا|وضحنا|وضّحنا|أعدنا|غيرنا|غيّرنا|استبدلنا|تمت إضافة|تم تعديل|تم تصحيح|تم إجراء)/i;
const FIG_TAB = /\b(fig(?:ure)?s?\.?|tables?)\s*(\d+)|(الشكل|شكل|الجدول|جدول)\s*(?:رقم\s*)?(\d+)/gi;

/** المواضع الأقرب لكل تعليق من النسخة المعدلة (حتى 3) + موضع التعديل المتحقق منه. */
export function buildReplyPacket(rows, B, { maxChars = MAX_REPLY_PACKET, replyLang = 'auto' } = {}) {
  const units = Object.values(B.units).filter((u) => u.kind === 'para' && u.section !== 'references' && u.text.length > 20);
  let chars = 0; const out = []; const omitted = [];
  for (const r of rows) {
    const kw = contentTokens(`${r.comment} ${r.response || ''}`);
    const ranked = units.map((u) => ({ u, s: jacc(kw, contentTokens(u.text)) })).filter((x) => x.s > 0.04).sort((a, b) => b.s - a.s).slice(0, MAX_UNITS_PER_ROW).map((x) => x.u);
    if (r.location && B.units[r.location.unitId] && !ranked.some((u) => u.id === r.location.unitId)) ranked.unshift(B.units[r.location.unitId]);
    const ctx = ranked.slice(0, MAX_UNITS_PER_ROW + 1).map((u) => ({ id: u.id, label: u.label.en, text: u.text.slice(0, MAX_UNIT_CHARS) }));
    const replyLanguage = replyLang === 'ar' || replyLang === 'en' ? replyLang : (/[\u0600-\u06FF]/.test(r.comment) ? 'ar' : 'en');
    const item = { id: r.id, replyLanguage, comment: r.comment, authorReply: r.response || '', status: r.status, statusReason: r.reason.en, location: r.location ? r.location.label.en : null, context: ctx };
    const size = JSON.stringify(item).length;
    if (chars + size > maxChars) { omitted.push(r.id); continue; }
    chars += size; out.push(item);
  }
  return { items: out, chars, omitted };
}

/** التحقق البرمجي من مسودة واحدة. */
export function verifyDraft(item, draft, { figsB, figsA }) {
  const reasons = [];
  const reply = typeof draft?.reply === 'string' ? draft.reply.trim().slice(0, 3000) : '';
  if (!reply) reasons.push('empty');
  const sources = [item.comment, item.authorReply, item.location || '', ...item.context.map((c) => `${c.label} ${c.text}`)].join(' \n ');
  const have = new Set(numsOf(sources));
  const extraNums = (s) => [...new Set(numsOf(s))].filter((n) => !have.has(n));
  if (item.status !== 'verified_edit' && DONE_CLAIM.test(reply)) reasons.push('claims_unverified_action');
  // لغة الرد: خطاب الرد يُرسل للمجلة بلغة التعليقات عادة
  const letters = reply.replace(/[^\p{L}]/gu, ''); const ar = (reply.match(/[\u0600-\u06FF]/g) || []).length;
  if (letters.length >= 10 && item.replyLanguage && ((item.replyLanguage === 'en' && ar / letters.length > 0.3) || (item.replyLanguage === 'ar' && ar / letters.length < 0.3))) reasons.push(`wrong_language:${item.replyLanguage}`);
  const bad = extraNums(reply); if (bad.length) reasons.push(`number_not_in_sources:${bad.join(',')}`);
  for (const m of reply.matchAll(FIG_TAB)) {
    const isTab = /tab|جدول/i.test(m[1] || m[3]); const n = Number(m[2] || m[4]);
    const set = isTab ? figsB.tables : figsB.figures;
    if (!set.has(n) && !(isTab ? figsA.tables : figsA.figures).has(n)) { reasons.push(`unknown_${isTab ? 'table' : 'figure'}:${n}`); break; }
  }
  let edit = null;
  const e = draft?.manuscriptEdit;
  if (e && typeof e === 'object' && (e.unitId || e.current || e.proposed)) {
    const ctx = item.context.find((c) => c.id === e.unitId);
    const cur = typeof e.current === 'string' ? e.current.trim() : '';
    const prop = typeof e.proposed === 'string' ? e.proposed.trim() : '';
    const er = [];
    if (!ctx) er.push('edit_unit_not_sent');
    else if (!cur || !normalizeSpace(ctx.text).includes(normalizeSpace(cur))) er.push('edit_quote_not_found');
    if (!prop) er.push('edit_empty');
    const eb = extraNums(prop); if (eb.length) er.push(`edit_number_not_in_sources:${eb.join(',')}`);
    if (er.length) reasons.push(...er); else edit = { unitId: e.unitId, label: ctx.label, current: cur, proposed: prop };
  }
  const question = typeof draft?.authorQuestion === 'string' && draft.authorQuestion.trim() ? draft.authorQuestion.trim().slice(0, 600) : null;
  return { ok: reasons.length === 0, reasons, reply, edit, question };
}

// ===== المزودون =====
/** معاينة تجريبية بدون ذكاء: قوالب ثابتة حسب الحالة (بالإنجليزية)، تمر بنفس التحقق. */
export async function demoReplyProvider({ items }) {
  await new Promise((r) => setTimeout(r, 150));
  const drafts = items.map((it) => {
    const loc = it.location ? ` (see ${it.location})` : '';
    const reply = {
      verified_edit: `Thank you for this helpful comment. We have revised the manuscript accordingly${loc}.`,
      pending_edit: 'Thank you for this comment. [Pending action: describe the change once it has been made in the manuscript, and give its location.]',
      needs_decision: 'Thank you for this suggestion. [Author decision needed: either add the requested analysis and its results to the manuscript, or explain why it was not performed.]',
      justified_reply: it.authorReply || 'Thank you for this comment. [Explain the reasoning approved by all authors.]',
      needs_verification: 'Thank you for this comment. [State the specific change and its location in the revised manuscript.]',
    }[it.status];
    return { id: it.id, reply, manuscriptEdit: null, authorQuestion: it.status === 'needs_decision' ? 'Was the requested analysis performed? If yes, what are the results and where were they added?' : null };
  });
  return { model: 'demo-local-templates', promptVersion: 'demo', drafts };
}

export function proxyReplyProvider({ url, accessCode }) {
  return async ({ items, lang }) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, '')}/v1/reply-drafts`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders(accessCode)) }, body: JSON.stringify({ items, lang }) });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
    return data;
  };
}

function inventorySets(map) {
  const figures = new Set(); const tables = new Set();
  for (const u of Object.values(map.units)) for (const m of (u.text || '').matchAll(FIG_TAB)) ((/tab|جدول/i.test(m[1] || m[3])) ? tables : figures).add(Number(m[2] || m[4]));
  return { figures, tables };
}

/** تشغيل كامل: حزمة ← مزود (محاولتان عند رد غير صالح) ← تحقق كل مسودة. */
export async function runReplyDrafts({ rows, A, B, provider, lang = 'en', replyLang = 'auto', maxAttempts = 2 }) {
  const packet = buildReplyPacket(rows, B, { replyLang });
  if (!packet.items.length) return { packet, drafts: {}, model: null, promptVersion: null };
  let out; let n = 0; let err;
  while (n < maxAttempts) { n++; try { out = await provider({ items: packet.items, lang }); break; } catch (e) { err = e; if (e.code !== 'model_output_invalid') throw e; } }
  if (!out) throw err;
  const figsB = inventorySets(B); const figsA = inventorySets(A);
  const byId = new Map((out.drafts || []).map((d) => [d?.id, d]));
  const drafts = {};
  for (const it of packet.items) {
    const d = byId.get(it.id);
    if (!d) { drafts[it.id] = { ok: false, reasons: ['missing'], decision: 'pending' }; continue; }
    drafts[it.id] = { ...verifyDraft(it, d, { figsB, figsA }), decision: 'pending', basedOnStatus: it.status };
  }
  return { packet, drafts, model: out.model || null, promptVersion: out.promptVersion || null, usage: out.usage || null, attempts: n };
}
