// المساعد المربوط بنتائج التشغيل (التصميم: claude/08).
// ليس شات بوت عامًا: يجيب من ملاحظات التشغيل وجدول الفحوص فقط، ولا يُنشئ حكمًا جديدًا،
// ولا يحكم بالجاهزية، ولا يعدّل شيئًا. كل رد يمر بتحقق برمجي قبل العرض، والرد الذي يفشل لا يظهر.
import { authHeaders } from '../net/auth-headers.js';
import { normalizeSpace, normalizeDigits, contentTokens } from '../core/text.js';
import { STATUS, PRIORITY, FOLLOW, METHOD, PATHS } from '../engine/model.js';

export const ASSISTANT_PROMPT_VERSION = 'assistant-1.0';
/** سقف الرسائل لكل مشروع. يحمي مفتاح المالك قبل وجود حسابات وحدود استهلاك (الخطوة 6). */
export const ASSISTANT_CAP = 20;
/** حجم الحزمة في العميل؛ يبقى أقل من حد الخادم الوسيط (AS_MAX_CHARS = 34000). */
export const MAX_ASSISTANT_PACKET = 30000;
export const HISTORY_TURNS = 6;
export const MAX_QUESTION = 1000;

/** الفحوص التي يجوز للمساعد أن يحيل إليها عند سؤال خارج النطاق. الاسم يكتبه التطبيق لا النموذج. */
export const NEEDED_CHECKS = {
  contextual: { ar: 'التحليل السياقي بالذكاء الاصطناعي', en: 'Contextual AI analysis' },
  numbers: { ar: 'اتساق الأرقام عبر المخطوطة', en: 'Numeric consistency across the manuscript' },
  citation_match: { ar: 'تطابق الاستشهاد مع المرجع', en: 'Citation–reference match' },
  reference_data: { ar: 'التحقق من بيانات المراجع (Crossref)', en: 'Reference data check (Crossref)' },
  review: { ar: 'مسار «مراجعة المخطوطة»', en: '“Manuscript review” path' },
  journal: { ar: 'مسار «مطابقة شروط المجلة» مع رفع دليل المؤلفين', en: '“Journal compliance” path with the author guidelines uploaded' },
  package: { ar: 'مسار «فحص حزمة التقديم»', en: '“Submission package check” path' },
  compare: { ar: 'مسار «مقارنة النسخ والرد على المحكّمين»', en: '“Version comparison & reviewer response” path' },
  manual: { ar: 'لا يغطيه أي فحص في التطبيق حاليًا؛ يحتاج رجوعك إلى المخطوطة نفسها', en: 'No check in the app covers this yet; you need to look at the manuscript itself' },
};

const AI_CHECKS = ['contextual', 'numbers', 'citation_match', 'reference_data'];
const ACTIONABLE = (f) => !['compliant', 'not_applicable', 'verified_edit'].includes(f.status);
const PRIO_W = { high: 3, medium: 2, low: 1 };
const L = (o, lang) => (o == null ? '' : typeof o === 'string' ? o : o[lang] ?? o.ar ?? o.en ?? '');
const cut = (s, n) => { const t = String(s || ''); return t.length > n ? t.slice(0, n) : t; };

// ================= الحزمة =================

/**
 * معرّفات فريدة للملاحظات داخل التشغيل. بعض الفحوص (تطابق الاستشهاد، Crossref) تبدأ ترقيمها من F001
 * بعد إعادة تحميل الصفحة فقد يتكرر معرّف؛ المكرر يأخذ لاحقة (F001-2) كي لا يختلط على المساعد ولا على المستخدم.
 */
export function aliasFindings(findings) {
  const seen = new Map(); const byAlias = new Map(); const byKey = new Map();
  for (const f of findings) {
    const base = String(f.id || 'F');
    const n = (seen.get(base) || 0) + 1; seen.set(base, n);
    const alias = n === 1 ? base : `${base}-${n}`;
    byAlias.set(alias, f); byKey.set(f.key, alias);
  }
  return { byAlias, byKey };
}

function compactFinding(f, alias, lang, followUps) {
  const out = {
    id: alias,
    title: cut(L(f.title, lang), 220),
    category: cut(L(f.category, lang), 80),
    status: f.status,
    statusLabel: L(STATUS[f.status], lang),
    priority: f.priority,
    priorityLabel: L(PRIORITY[f.priority], lang),
    followUp: L(FOLLOW[followUps?.[f.key]?.status || f.followUp], lang),
    path: L(PATHS[f.path], lang),
    fact: cut(L(f.fact, lang), 450),
  };
  // أحجام مقتصدة: كل حرف يُوفَّر يسمح بملاحظة أخرى في الطلب (على ANDV دخلت 17 من 96 بالأحجام الأولى)
  const opt = { statusReason: [f.statusReason, 200], assessment: [f.assessment, 250], action: [f.action, 250], authorData: [f.authorData, 200], scope: [f.scope, 150] };
  for (const [k, [v, n]] of Object.entries(opt)) { const s = cut(L(v, lang), n); if (s) out[k] = s; }
  if (f.requirement) {
    const texts = f.requirement.texts ? f.requirement.texts.map((x) => x.text) : [f.requirement.text];
    out.requirement = texts.filter(Boolean).map((x) => cut(x, 400));
  }
  // المقتطف يُقتطع من بدايته فيبقى نصًا حرفيًا من المخطوطة، فيصلح أساسًا لتحقق الاقتباس
  out.evidence = (f.evidence || []).slice(0, 2).map((e) => ({ location: cut(L(e.label, lang), 100), ...(e.role && e.role !== 'manuscript' ? { file: `${e.fileName} v${e.version}` } : {}), excerpt: cut(e.excerpt, 220) }));
  return out;
}

function checksTable(run, lang) {
  const rows = (run.checks || []).map((c) => ({ id: c.id, name: L(c.name, lang), status: c.status, ...(c.scope ? { scope: cut(L(c.scope, lang), 220) } : {}), ...(c.reason ? { reason: cut(L(c.reason, lang), 160) } : {}) }));
  // الجدول يُرسل كاملًا دائمًا، فطول نصوصه يُقتطع من مساحة الملاحظات: على ANDV ظلت 17 من 96 بعد تصغير الملاحظات وحدها
  const have = new Set(rows.map((r) => r.id));
  const path = run.options?.path;
  // الفحوص التي لم تُشغَّل تُذكر صراحةً، فلا يدّعي المساعد تغطية لم تحدث
  if (['review', 'both'].includes(path)) {
    for (const id of AI_CHECKS) if (!have.has(id)) rows.push({ id, name: L(NEEDED_CHECKS[id], lang), status: 'not_run' });
  }
  const ran = path === 'both' ? ['review', 'journal'] : [path];
  for (const pth of ['review', 'journal', 'package', 'compare']) if (!ran.includes(pth)) rows.push({ id: `path_${pth}`, name: L(PATHS[pth], lang), status: 'not_run' });
  return rows;
}

function countsOf(findings, checks, followUps) {
  const tally = (arr, fn) => arr.reduce((o, x) => { const k = fn(x); if (k) o[k] = (o[k] || 0) + 1; return o; }, {});
  const act = findings.filter(ACTIONABLE);
  return {
    findings: findings.length,
    actionable: act.length,
    byStatus: tally(findings, (f) => f.status),
    byPriority: tally(act, (f) => f.priority),
    byFollowUp: tally(findings, (f) => followUps?.[f.key]?.status || f.followUp),
    checksByStatus: tally(checks, (c) => c.status),
  };
}

const TOPICS = [
  [/رقم|أرقام|ارقام|نسب|عدد|إحصا|احصا|\b(?:numbers?|numeric|percent\w*|ratios?|statistic\w*|values?)\b/i, (f) => /:num:|ratio|consisten/.test(f.key) || /أرقام|نسب|\b(?:numeric|numbers?|percent\w*)\b/i.test(`${L(f.category, 'ar')} ${L(f.category, 'en')}`)],
  [/مرجع|مراجع|استشهاد|إحالة|\b(?:citations?|references?|doi|crossref)\b/i, (f) => /citation|ref_/.test(f.key)],
  [/مجلة|شرط|شروط|دليل|\b(?:journal|guidelines?|requirements?)\b/i, (f) => f.path === 'journal'],
  [/شكل|أشكال|اشكال|جدول|جداول|\b(?:figures?|tables?)\b/i, (f) => /figure|table/.test(f.key)],
  [/كلمات مفتاحية|الكلمات المفتاحية|keyword/i, (f) => /keyword/.test(f.key)],
  [/إقرار|اقرار|أخلاق|اخلاق|تمويل|تضارب|موافقة|\b(?:ethic\w*|fund\w*|conflicts?|declar\w*|consent)\b/i, (f) => /declar|ethic|fund|conflict/.test(f.key)],
  [/سبب|سببية|\bcausal\w*/i, (f) => /causal/.test(f.key)],
  [/ملخص|\babstract\b/i, (f) => /abstract/.test(f.key)],
  [/محكم|محكّم|ردود|الرد|\b(?:reviewers?|responses?|comments?)\b/i, (f) => f.path === 'compare'],
];

/** درجة صلة الملاحظة بالسؤال: المعرّف المذكور أولًا، ثم الموضوع، ثم الكلمات المشتركة. */
function relevance(f, alias, q, qTokens, lastCited, focused) {
  let s = 0;
  if (new RegExp(`(^|[^A-Za-z0-9])${alias.replace(/[-]/g, '\\-')}(?![0-9-])`, 'i').test(q)) s += 100;
  // ملاحظات الرد السابق تُقدَّم لسؤال المتابعة («اشرح الثانية») فقط. سؤال له موضوع أو معرّف يتبع موضوعه:
  // على ANDV ملأت 17 ملاحظة مراجع من الرد السابق الحزمة كلها، فلم تصل ملاحظات الأرقام لسؤال عن الأرقام.
  if (!focused && lastCited.has(f.key)) s += 30;
  for (const [re, pred] of TOPICS) if (re.test(q) && pred(f)) s += 20;
  const ft = new Set(contentTokens(`${L(f.title, 'ar')} ${L(f.title, 'en')} ${L(f.fact, 'ar')} ${L(f.fact, 'en')} ${L(f.category, 'ar')} ${L(f.category, 'en')}`));
  for (const t of qTokens) if (ft.has(t)) s += 5;
  return s;
}

/**
 * يبني ما يُرسل إلى الخادم الوسيط. لا تُرسل المخطوطة: المقتطفات داخل الملاحظات هي كل نص المؤلف المرسل.
 * جدول الفحوص يُرسل دائمًا كاملًا. عند تجاوز الحد تُرشَّح الملاحظات حسب صلتها بالسؤال، ويُعلن العدد.
 */
export function buildAssistantPacket({ project, run, followUps = {}, question, history = [], lang = 'ar', maxChars = MAX_ASSISTANT_PACKET }) {
  const findings = run.findings || [];
  const { byAlias, byKey } = aliasFindings(findings);
  const checks = checksTable(run, lang);
  const counts = countsOf(findings, checks, followUps);
  // السجل يُرسل مع كل سؤال فيأكل من مساحة الملاحظات: على ANDV نزل العدد من 17 إلى 16 مع طول المحادثة (claude/09 §2.3).
  // تكفي بداية كل رد لفهم سؤال المتابعة، وبيانات الجاهزية المحلية لا تفيد النموذج فتُستبعد هي وسؤالها.
  const kept = []; for (let i = 0; i < history.length; i++) {
    const t = history[i];
    if (t.role === 'assistant' && (!t.ok || t.local)) { if (t.local && kept.at(-1)?.role === 'user') kept.pop(); continue; }
    kept.push(t);
  }
  const recent = kept.slice(-HISTORY_TURNS).map((t) => ({ role: t.role, text: cut(t.role === 'user' ? t.text : t.answer, t.role === 'user' ? 400 : 500) }));
  const lastAnswer = [...history].reverse().find((t) => t.role === 'assistant' && t.ok);
  const lastCited = new Set(lastAnswer?.findingKeys || []);
  const projectInfo = { name: cut(project.name, 200), articleType: project.articleType, journal: cut(project.journal || '', 200) || null, reportLanguage: project.reportLang };
  const payload = { project: projectInfo, checks, counts, findings: [], shown: 0, total: findings.length, history: recent, question: cut(question, MAX_QUESTION), lang };

  const compact = findings.map((f) => ({ f, c: compactFinding(f, byKey.get(f.key), lang, followUps) }));
  const sizeOf = (c) => JSON.stringify(c).length + 1;
  const base = JSON.stringify(payload).length + 40; // هامش لعدّاد shown وعلامات الفصل
  const all = base + compact.reduce((n, x) => n + sizeOf(x.c), 0);
  let chosen;
  let filtered = false;
  if (all <= maxChars) {
    chosen = compact; // كل الملاحظات بترتيبها الأصلي: الحزمة ثابتة عبر الأسئلة فتستفيد من التخزين المؤقت
  } else {
    filtered = true;
    const q = String(question || '');
    const qTokens = contentTokens(q);
    const focused = TOPICS.some(([re]) => re.test(q)) || new RegExp(ID_RE.source).test(q);
    const ranked = compact.map((x, i) => ({ ...x, i, s: relevance(x.f, x.c.id, q, qTokens, lastCited, focused) + (ACTIONABLE(x.f) ? 2 : 0) + (PRIO_W[x.f.priority] || 0) }))
      .sort((a, b) => b.s - a.s || a.i - b.i);
    chosen = []; let n = base;
    for (const x of ranked) { const sz = sizeOf(x.c); if (n + sz > maxChars) continue; chosen.push(x); n += sz; }
    chosen.sort((a, b) => a.i - b.i);
  }
  payload.findings = chosen.map((x) => x.c);
  payload.shown = payload.findings.length;

  const sent = new Map(payload.findings.map((c) => [c.id, byAlias.get(c.id)]));
  return { payload, chars: JSON.stringify(payload).length, shown: payload.shown, total: findings.length, filtered, sent, byAlias, byKey, corpus: corpusOf(payload) };
}

/** كل نص أُرسل للنموذج أو كتبه التطبيق نفسه: الاقتباس والأرقام في الرد يجب أن تأتي من هنا. */
function corpusOf(payload) {
  const texts = [];
  const walk = (v) => { if (typeof v === 'string') texts.push(v); else if (typeof v === 'number') texts.push(String(v)); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { texts.push(k); walk(x); } };
  walk(payload);
  for (const dict of [STATUS, PRIORITY, FOLLOW, METHOD, PATHS, NEEDED_CHECKS]) for (const v of Object.values(dict)) texts.push(v.ar, v.en);
  texts.push(String(ASSISTANT_CAP));
  const norm = texts.map(normQ);
  const numbers = new Set(norm.flatMap(numsOf));
  return { texts: norm, numbers };
}

// ================= التحقق من الرد =================

const normQ = (s) => normalizeDigits(normalizeSpace(String(s || ''))).replace(/[‘’]/g, "'").replace(/[“”«»„]/g, '"');
const NUM_RE = /\d+(?:[.,]\d+)*/g;
const numsOf = (s) => (normalizeDigits(s || '').match(NUM_RE) || []).map((x) => x.replace(/,(?=\d{3}\b)/g, '').replace(/,/g, '.'));
/** معرّف ملاحظة: حرف كبير وثلاثة أرقام على الأقل، مع لاحقة التمييز عند التكرار. */
export const ID_RE = /(?<![A-Za-z0-9])([A-Z]\d{3,})(-\d+)?(?![A-Za-z0-9])/g;
const QUOTE_RE = /“([^”\n]{2,})”|"([^"\n]{2,})"|«([^»\n]{2,})»|„([^“”\n]{2,})[“”]/g;
/** عبارات الجاهزية ونسب الثقة واحتمال القبول. ممنوعة في نص النموذج؛ بيان الجاهزية يكتبه التطبيق. */
export const READINESS_RE = /(?<![A-Za-z])ready(?![A-Za-z])|جاهز|publishable|قابل(?:ة)? للنشر|likely to be accepted|chances? of (?:being )?accept|likelihood of accept|probability of accept|احتمال(?:ية)? (?:ال)?قبول|فرص(?:ة)? (?:ال)?قبول|(?:نسبة|درجة|مستوى) (?:ال)?ثقة|confidence (?:score|level)|\b100\s*%|مضمون|guarantee/i;
const SCOPES = ['in', 'out', 'readiness'];

/**
 * التحقق البرمجي من رد المساعد (claude/08 القسم 4):
 * معرّف غير مرسل ⟵ مرفوض · اقتباس غير حرفي ⟵ مرفوض · عبارة جاهزية أو نسبة ثقة ⟵ مرفوض · رقم من خارج المصادر ⟵ مرفوض.
 */
export function verifyAnswer(out, pk) {
  const reasons = [];
  const answer = typeof out?.answer === 'string' ? out.answer.trim().slice(0, 4000) : '';
  if (!answer) reasons.push('empty');
  const scope = SCOPES.includes(out?.scope) ? out.scope : null;
  if (!scope) reasons.push('bad_scope');
  const neededCheck = out?.neededCheck == null || out.neededCheck === '' ? null : String(out.neededCheck);
  if (neededCheck && !NEEDED_CHECKS[neededCheck]) reasons.push(`unknown_check:${neededCheck}`);
  if (scope === 'out' && !neededCheck) reasons.push('out_without_check');

  // ١. المعرّفات: كل معرّف مذكور يجب أن يكون ضمن ما أُرسل
  const ids = new Set();
  for (const x of Array.isArray(out?.findingIds) ? out.findingIds : []) ids.add(String(x));
  for (const m of answer.matchAll(ID_RE)) ids.add(m[1] + (m[2] || ''));
  const quotes = Array.isArray(out?.quotes) ? out.quotes.slice(0, 8) : [];
  for (const q of quotes) if (q?.findingId) ids.add(String(q.findingId));
  for (const id of ids) {
    if (pk.sent.has(id)) continue;
    reasons.push(pk.byAlias.has(id) ? `finding_not_sent:${id}` : `unknown_finding:${id}`);
  }

  // ٢. الاقتباس المنظم: يطابق حرفيًا مقتطفًا من أدلة الملاحظة نفسها
  const outQuotes = [];
  for (const q of quotes) {
    const text = typeof q?.text === 'string' ? q.text.trim() : '';
    const f = pk.sent.get(String(q?.findingId));
    if (!text || !f) continue;
    const c = pk.payload.findings.find((x) => x.id === String(q.findingId));
    if (!c.evidence.some((e) => normQ(e.excerpt).includes(normQ(text)))) { reasons.push(`quote_not_in_evidence:${q.findingId}`); continue; }
    outQuotes.push({ alias: String(q.findingId), key: f.key, text });
  }

  // ٣. أي نص بين علامتي اقتباس في الرد: حرفي من المرسل
  let rest = answer;
  for (const m of answer.matchAll(QUOTE_RE)) {
    const span = normQ(m[1] || m[2] || m[3] || m[4]);
    if (!pk.corpus.texts.some((t) => t.includes(span))) reasons.push(`quote_not_sent:${span.slice(0, 30)}`);
    rest = rest.replace(m[0], ' ');
  }

  // ٤. الجاهزية ونسب الثقة
  if (READINESS_RE.test(answer)) reasons.push('readiness_claim');

  // ٥. الأرقام: من المرسل أو من سؤال المستخدم. تُستثنى المعرّفات وأرقام بنود القائمة في أول السطر.
  rest = rest.replace(ID_RE, ' ').replace(/^\s*\d{1,2}[.)-]\s/gm, ' ');
  const allowed = new Set([...pk.corpus.numbers]);
  const bad = [...new Set(numsOf(normQ(rest)))].filter((n) => !allowed.has(n));
  if (bad.length) reasons.push(`number_not_in_sources:${bad.slice(0, 5).join(',')}`);

  const findingKeys = [...ids].filter((id) => pk.sent.has(id)).map((id) => pk.sent.get(id).key);
  return { ok: reasons.length === 0, reasons, answer, scope, neededCheck, findingKeys, quotes: outQuotes };
}

// ================= التشغيل =================

export const answerLang = (q, fallback = 'ar') => (/[؀-ۿ]/.test(q || '') ? 'ar' : /[A-Za-z]/.test(q || '') ? 'en' : fallback);

/**
 * سؤال واحد: حزمة ← مزود ← تحقق. عند فشل التحقق إعادة محاولة واحدة مع أسباب الرفض،
 * ثم نتيجة «لم يمر التحقق» بدل رد غير موثّق. لا يمر رد فشل التحقق.
 */
export async function runAssistant({ project, run, followUps = {}, question, history = [], provider, lang = null, maxChars = MAX_ASSISTANT_PACKET, maxAttempts = 2 }) {
  const q = String(question || '').trim();
  if (!q) throw Object.assign(new Error('empty_question'), { code: 'empty_question' });
  if (q.length > MAX_QUESTION) throw Object.assign(new Error('question_too_long'), { code: 'question_too_long' });
  // لغة الرد = لغة الواجهة التي يقرأ بها المستخدم إن مُرِّرت؛ وإلا لغة السؤال
  const aLang = lang === 'ar' || lang === 'en' ? lang : answerLang(q, project.reportLang || 'ar');
  // سؤال الجاهزية يجيب عنه التطبيق من جدول الفحوص بلا نموذج ولا تكلفة: على ANDV رفض التحقق ردَّي النموذج
  // مرتين لأنه كتب كلمة «ready» ولو في نفي. بيان ثابت من البيانات أصدق من صياغة تحتاج تحققًا.
  if (READINESS_Q_RE.test(q)) return { ...readinessAnswer({ run, followUps, lang: aLang }), attempts: 0, lang: aLang };
  const pk = buildAssistantPacket({ project, run, followUps, question: q, history, lang: aLang, maxChars });
  let attempts = 0; let retryReasons = null; let last = null; let meta = {};
  while (attempts < maxAttempts) {
    attempts++;
    let out;
    try { out = await provider({ ...pk.payload, retryReasons }); } catch (e) {
      if (e.code === 'model_output_invalid' && attempts < maxAttempts) { retryReasons = ['invalid_json']; continue; }
      if (e.code === 'model_output_invalid') { last = { ok: false, reasons: ['invalid_json'] }; break; }
      throw e;
    }
    meta = { model: out.model || null, promptVersion: out.promptVersion || null, usage: out.usage || null };
    const v = verifyAnswer(out, pk);
    if (v.ok) return { ...v, ...meta, attempts, shown: pk.shown, total: pk.total, filtered: pk.filtered, chars: pk.chars, lang: aLang };
    last = v; retryReasons = v.reasons;
  }
  return { ok: false, reasons: last?.reasons || ['unknown'], ...meta, attempts, shown: pk.shown, total: pk.total, filtered: pk.filtered, chars: pk.chars, lang: aLang };
}

/** أسئلة الجاهزية واحتمال القبول. يجيب عنها التطبيق لا النموذج. */
export const READINESS_Q_RE = /(?<![A-Za-z])(?:ready|readiness)(?![A-Za-z])|جاهز|publishable|قابل(?:ة)? للنشر|(?:chances?|likelihood|probability) of (?:being )?accept|احتمال(?:ية)? (?:ال)?قبول|فرص(?:ة)? (?:ال)?قبول|will (?:it|this|the (?:paper|manuscript)) (?:be|get) accepted|هل (?:سـ|ست)?تُ?قبل/i;

const CS_NAMES = { ar: { done: 'اكتمل', partial: 'اكتمل جزئيًا', failed: 'تعذر', skipped: 'لم يُشغّل', not_run: 'لم يُشغَّل بعد' }, en: { done: 'done', partial: 'partially done', failed: 'failed', skipped: 'skipped', not_run: 'not run yet' } };

/** بيان الجاهزية من البيانات وحدها: حالة كل فحص، والفحوص غير المكتملة بأسمائها، والملاحظات المفتوحة. */
export function readinessAnswer({ run, followUps = {}, lang = 'ar' }) {
  const ar = lang !== 'en';
  const checks = checksTable(run, ar ? 'ar' : 'en');
  const counts = countsOf(run.findings || [], checks, followUps);
  const cs = CS_NAMES[ar ? 'ar' : 'en'];
  const sep = ar ? '، ' : ', ';
  const byStatus = ['done', 'partial', 'failed', 'skipped', 'not_run'].filter((k) => counts.checksByStatus[k]).map((k) => `${cs[k]}: ${counts.checksByStatus[k]}`).join(sep);
  const open = checks.filter((c) => c.status !== 'done');
  const p = counts.byPriority;
  const prio = ['high', 'medium', 'low'].filter((k) => p[k]).map((k) => `${L(PRIORITY[k], ar ? 'ar' : 'en')}: ${p[k]}`).join(sep);
  const lines = [
    ar ? `الفحوص في هذا التشغيل — ${byStatus}.` : `Checks in this run — ${byStatus}.`,
    ...(open.length ? [ar ? 'ما لم يكتمل:' : 'Not completed:', ...open.slice(0, 12).map((c) => `- ${c.name} (${cs[c.status] || c.status})`), ...(open.length > 12 ? [ar ? `- و${open.length - 12} غيرها في جدول «الفحوص ونطاقها».` : `- and ${open.length - 12} more in the “Checks and scope” table.`] : [])] : []),
    ar ? `الملاحظات التي ما زالت تحتاج إجراءً: ${counts.actionable} من ${counts.findings}${prio ? ` (${prio})` : ''}.` : `Findings still needing action: ${counts.actionable} of ${counts.findings}${prio ? ` (${prio})` : ''}.`,
  ];
  return { ok: true, local: true, scope: 'readiness', neededCheck: null, answer: lines.join('\n'), findingKeys: [], quotes: [], model: 'app-rules', promptVersion: null, usage: null, shown: run.findings?.length || 0, total: run.findings?.length || 0, filtered: false };
}

// ================= المزودون =================

/**
 * معاينة تجريبية بلا ذكاء: قواعد محلية بسيطة لعرض الطريقة، وتمر بنفس التحقق.
 * لا تفهم السؤال فعلًا؛ تبحث عن ملاحظات تشترك معه في الموضوع أو الكلمات.
 */
export async function demoAssistantProvider(payload) {
  await new Promise((r) => setTimeout(r, 120));
  const ar = payload.lang !== 'en';
  const q = payload.question;
  const base = { model: 'demo-local-rules', promptVersion: 'demo', quotes: [] };
  if (/جاهز|جاهزة|ready|قبول|accept|نسبة|percent/i.test(q)) {
    const c = payload.counts.checksByStatus;
    const CS = ar ? { done: 'اكتمل', partial: 'اكتمل جزئيًا', failed: 'تعذر', skipped: 'لم يُشغّل', not_run: 'لم يُشغَّل بعد' } : { done: 'done', partial: 'partial', failed: 'failed', skipped: 'skipped', not_run: 'not run yet' };
    const parts = Object.entries(c).map(([k, n]) => `${CS[k] || k}: ${n}`).join(ar ? '، ' : ', ');
    return { ...base, scope: 'readiness', neededCheck: null, findingIds: [],
      answer: ar ? `حالة الفحوص في هذا التشغيل: ${parts}. الملاحظات التي تحتاج إجراءً: ${payload.counts.actionable} من ${payload.counts.findings}.`
        : `Checks in this run: ${parts}. Findings needing action: ${payload.counts.actionable} of ${payload.counts.findings}.` };
  }
  const qt = new Set(contentTokens(q));
  const topics = TOPICS.map(([re]) => re).filter((re) => re.test(q));
  const hits = payload.findings.filter((f) => contentTokens(`${f.title} ${f.category}`).some((t) => qt.has(t))
    || topics.some((re) => re.test(`${f.title} ${f.category}`)));
  const ordered = (hits.length ? hits : (/أبدأ|ابدأ|أهم|start|first|priorit/i.test(q) ? payload.findings.filter((f) => f.priority === 'high') : []))
    .sort((a, b) => (PRIO_W[b.priority] || 0) - (PRIO_W[a.priority] || 0)).slice(0, 5);
  if (!ordered.length) {
    return { ...base, scope: 'out', neededCheck: 'manual', findingIds: [],
      answer: ar ? 'لم أجد بين الملاحظات المرسلة ما يجيب عن هذا السؤال.' : 'None of the findings I was given answers this question.' };
  }
  const lines = ordered.map((f) => `- [${f.id}] ${f.title} (${f.priorityLabel}${ar ? '، ' : ', '}${f.statusLabel})`);
  return { ...base, scope: 'in', neededCheck: null, findingIds: ordered.map((f) => f.id),
    answer: `${ar ? 'الملاحظات الأقرب إلى سؤالك:' : 'Findings closest to your question:'}\n${lines.join('\n')}` };
}

export function proxyAssistantProvider({ url, accessCode }) {
  return async (payload) => {
    let res;
    try {
      res = await fetch(`${url.replace(/\/+$/, '')}/v1/assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders(accessCode)) }, body: JSON.stringify(payload) });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `http_${res.status}`), { code: data.error || `http_${res.status}`, detail: data.detail || null });
    return data;
  };
}
