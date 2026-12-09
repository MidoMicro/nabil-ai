// «خطة الرد على المحكّمين» (0.29.0): نسخة واحدة من المخطوطة + تعليقات المحكّمين ← خطة عمل قبل التعديل.
// هذا الجزء حتمي بالكامل (بلا ذكاء اصطناعي): قراءة التعليقات، وتقسيم التعليق المركّب إلى طلبات،
// وتحديد المكان (مؤكد / القسم مؤكد / تقريبي / غير محدد)، وتصنيف الطلب، ورصد التعارض بين المحكّمين.
// القاعدة: لا يُكتب «مؤكد» إلا بإشارة صريحة في التعليق تطابق موضعًا موجودًا فعلًا في المخطوطة.
import { normalizeSpace, normalizeDigits, contentTokens, excerptAround } from '../core/text.js';
import { collectRefs } from './checks/figures.js';
import { parseComments } from './compare.js';

export const REPLY_PLAN_VERSION = 'reply-plan-1.0';

const T = (ar, en) => ({ ar, en });

export const REQ_TYPES = {
  analysis: T('تحليل أو تجربة جديدة', 'New analysis or experiment'),
  data: T('بيانات من المؤلف', 'Data from the author'),
  ethics: T('أخلاقيات وإقرارات', 'Ethics and declarations'),
  reference: T('مرجع أو استشهاد', 'Reference or citation'),
  figure_table: T('شكل أو جدول', 'Figure or table'),
  structure: T('طول وبنية', 'Length and structure'),
  clarify: T('توضيح أو تعريف', 'Clarification or definition'),
  language: T('لغة وصياغة', 'Language and wording'),
  general: T('ملاحظة عامة', 'General comment'),
};

export const CERTAINTY = {
  confirmed: T('مكان مؤكد', 'Confirmed location'),
  section: T('القسم مؤكد، الفقرة تقريبية', 'Section confirmed, paragraph approximate'),
  approximate: T('مكان تقريبي، راجعه', 'Approximate location, please check'),
  none: T('المكان غير محدد', 'Location not identified'),
};

export const WHO = { app: T('البرنامج يقترح', 'App suggests'), author: T('مطلوب منك', 'Needed from you') };

// ===== 1) تقسيم التعليق المركّب إلى طلبات =====
const SUB_MARK = /^\s*(?:\(?([a-h])\)|([a-h])[.)]\s|\(?(i{1,3}|iv|v|vi{0,3})\)\s|[-–•▪◦*]\s+|\(?([أبجدهوزح])\)\s*)/i;
const SPLIT_LEAD = /(?<=[.?!؟])\s+(?=(?:Also|Additionally|Furthermore|Moreover|In addition|Finally|Second(?:ly)?|Third(?:ly)?|Lastly|كذلك|أيضًا|أيضا|إضافة إلى ذلك|وأخيرًا)\b)/;
const INLINE_MARK = /\s(?=\(([a-h]|i{1,3}|iv|v)\)\s)/i;
const LETTERS = 'abcdefgh';

/** يرجع أجزاء الطلب: كل جزء { text, units }. التعليق البسيط يرجع جزءًا واحدًا. */
export function splitRequests(comment) {
  // أسطر تبدأ بعلامة فرعية (a) / - / •
  const marked = comment.units.slice(1).filter((u) => SUB_MARK.test(u.text));
  let parts = [];
  if (marked.length >= 1) {
    let cur = null; const lead = [];
    for (const u of comment.units) {
      const raw = u === comment.units[0] ? stripItemNum(u.text) : u.text;
      if (u !== comment.units[0] && SUB_MARK.test(u.text)) { cur = { text: raw.replace(SUB_MARK, '').trim(), units: [u] }; parts.push(cur); }
      else if (cur) { cur.text += ` ${raw}`; cur.units.push(u); }
      else lead.push(raw);
    }
    const intro = lead.join(' ').trim();
    if (intro) parts = parts.map((p) => ({ ...p, intro }));
  } else {
    let pieces = comment.text.split(INLINE_MARK).filter((s) => s && !/^([a-h]|i{1,3}|iv|v)$/i.test(s));
    if (pieces.length > 1 && /^\(([a-h]|i{1,3}|iv|v)\)\s/i.test(pieces[1].trim())) {
      const intro = pieces[0].trim();
      parts = pieces.slice(1).map((s) => ({ text: s.trim().replace(/^\((?:[a-h]|i{1,3}|iv|v)\)\s*/i, ''), units: comment.units, intro }));
    } else {
      pieces = comment.text.split(SPLIT_LEAD).map((s) => s.trim()).filter(Boolean);
      parts = pieces.length > 1 && pieces.every((s) => s.length >= 25) ? pieces.map((s) => ({ text: s, units: comment.units })) : [{ text: comment.text, units: comment.units }];
    }
  }
  return parts.length ? parts : [{ text: comment.text, units: comment.units }];
}
const stripItemNum = (s) => s.replace(/^\s*(?:(?:comment|point|query|remark|الملاحظة|التعليق|ملاحظة)\s*#?\s*\d{1,2}\s*[:：.)\-–]?|\d{1,2}\s*[.):\-–]\s+)/i, '').trim();

// ===== 2) التصنيف =====
const RX = {
  analysis: /\b(?:perform|conduct|run|carry out|add|include|provide|report|repeat|re-?run|consider)\b.{0,60}\b(?:analys[ie]s|sensitivity|subgroup|regression|multivariable|adjust(?:ed|ment)?|power calculation|sample size calculation|experiment|statistical test)\b|\b(?:sensitivity|subgroup|multivariable|regression) analys[ie]s\b|\badjust(?:ed)? for\b|\bconfound|(?:أجر|أجروا|إجراء|أضيفوا|أضف)\s.{0,30}(?:تحليل|تجربة)|تحليل حساسية|تحليل فرعي/i,
  ethics: /\bethic|\bIRB\b|institutional review board|informed consent|\bconsent\b|trial registration|registered|approval number|conflicts? of interest|\bfunding\b|الأخلاقيات|الموافقة المستنيرة|موافقة لجنة|تضارب المصالح|التمويل/i,
  data: /\braw data\b|\bdata availability\b|provide (?:the )?(?:individual|original|raw|full|underlying) data|share (?:the )?data|\bsource data\b|إتاحة البيانات|البيانات الأولية/i,
  reference: /\bcit(?:e|ation|ations|ing)\b|\breferences?\b|\bliterature\b|\bsupport(?:ed)? (?:by|with) (?:a |an )?(?:reference|evidence|citation|source)|\bunreferenced\b|\bsource for\b|\bevidence for this\b|مرجع|مراجع|استشهاد|يحتاج دعمًا/i,
  figImage: /\bresolution\b|\bimage quality\b|\bcolou?rs?\b|\baxis\b|\bredraw|\breplot|\bpixel|\bdpi\b|\bfont size\b|دقة الصورة|المحور/i,
  structure: /\b(?:shorten\w*|condense\w*|too long|lengthy|reduce (?:the )?(?:length|word)|cut\b|expand\w*|elaborate on|lengthen\w*|more detail|extend\w*|move (?:this|the)|reorgani[sz]e|restructure|merge)\b|اختصر|اختصار|طويل|وسّع|توسيع|أعد ترتيب/i,
  clarify: /\b(?:clarify|explain|define|definition|specify|unclear|ambiguous|describe|state (?:how|whether|what|which|the)|justify|rationale|elaborate)\b|وضّح|وضح|عرّف|تعريف|غير واضح|اشرح/i,
  language: /\b(?:grammar|grammatical|typo|typos|spelling|english|language editing|proofread|wording|rephrase|hyphen|abbreviations?|acronym|punctuation)\b|لغوي|إملائ|الصياغة|الاختصارات/i,
};

export function classify(text) {
  const t = text || '';
  const hasFigTab = /\b(?:fig(?:ure)?s?\.?|tables?)\s*\d+|(?:الشكل|شكل|الجدول|جدول)\s*(?:رقم\s*)?\d+/i.test(normalizeDigits(t));
  let type = 'general';
  if (RX.analysis.test(t)) type = 'analysis';
  else if (RX.ethics.test(t)) type = 'ethics';
  else if (RX.data.test(t)) type = 'data';
  else if (RX.reference.test(t)) type = 'reference';
  else if (hasFigTab) type = 'figure_table';
  else if (RX.structure.test(t)) type = 'structure';
  else if (RX.clarify.test(t)) type = 'clarify';
  else if (RX.language.test(t)) type = 'language';
  // من ينفّذ مبدئيًا: ما يحتاج بيانات أو قرارًا أو محتوى داخل صورة = المؤلف
  const imageWork = type === 'figure_table' && RX.figImage.test(t);
  const who = ['analysis', 'ethics', 'data'].includes(type) || imageWork ? 'author' : 'app';
  return { type, who, imageWork };
}

// ===== 3) تحديد المكان =====
const SECTION_RX = [
  ['abstract', /\babstract\b|الملخص/i], ['introduction', /\bintroduction\b|\bbackground\b|المقدمة/i],
  ['methods', /\bmethods?\b|\bmethodology\b|materials and methods|الطرق|المنهجية/i], ['results', /\bresults\b|النتائج/i],
  ['discussion', /\bdiscussion\b|المناقشة/i], ['conclusion', /\bconclusions?\b|الخاتمة|الاستنتاج/i],
  ['keywords', /\bkey\s?words\b|الكلمات المفتاحية/i], ['references', /\breference list\b|قائمة المراجع/i],
];
const FIG_RE = /\b(?:fig(?:ure)?s?\.?)\s*(\d+)|(?:الشكل|شكل)\s*(?:رقم\s*)?(\d+)/gi;
const TAB_RE = /\b(?:tables?)\s*(\d+)|(?:الجدول|جدول)\s*(?:رقم\s*)?(\d+)/gi;
const LINE_RE = /\b(?:lines?|ll?\.)\s*(\d+)(?:\s*[-–]\s*(\d+))?|\b(?:pages?|pp?\.)\s*(\d+)|(?:السطر|الأسطر|سطر)\s*(\d+)|(?:الصفحة|صفحة)\s*(\d+)/i;
const QUOTE_RE = /"([^"]{12,})"|“([^”]{12,})”|«([^»]{12,})»|‘([^’]{20,})’/g;

const overlap = (req, unit) => { if (!req.size || !unit.size) return 0; let i = 0; for (const x of req) if (unit.has(x)) i++; return i / req.size; };

export function sectionsMentioned(text) {
  const out = [];
  for (const [k, re] of SECTION_RX) if (re.test(text || '')) out.push(k);
  return out;
}

/** مواضع المخطوطة القابلة للإشارة (فقرات غير العناوين) + خرائط الأشكال والجداول. */
export function manuscriptIndex(M) {
  const headings = new Set(M.blocks.filter((b) => b.type === 'para' && b.isHeading).map((b) => b.id));
  const paras = Object.values(M.units).filter((u) => u.kind === 'para' && !headings.has(u.id) && u.text.trim().length > 2);
  const figs = collectRefs(M, 'figure'); const tabs = collectRefs(M, 'table');
  const tok = new Map(paras.map((u) => [u.id, new Set(contentTokens(u.text))]));
  const lang = (() => { const s = paras.map((u) => u.text).join(' ').slice(0, 20000); const letters = s.replace(/[^\p{L}]/gu, '').length || 1; return (s.match(/[؀-ۿ]/g) || []).length / letters > 0.3 ? 'ar' : 'en'; })();
  return { M, headings, paras, figs, tabs, tok, lang };
}

const loc = (M, unitId, certainty, basis, start = 0, end = null, extra = {}) => {
  const u = M.units[unitId];
  const e = end == null ? Math.min(u.text.length, 200) : end;
  return { unitId, certainty, basis, label: u.label, excerpt: excerptAround(u.text, start, e, 60), ...extra };
};

export function locate(text, idx) {
  const { M, paras, figs, tabs, tok } = idx;
  const t = normalizeDigits(text || '');
  const notes = [];
  // أ) رقم سطر أو صفحة: Word بلا ترقيم ثابت للأسطر
  const lm = t.match(LINE_RE);
  if (lm) notes.push(T(`التعليق يذكر رقم سطر أو صفحة (${lm[0].trim()}). ملف Word ليس فيه ترقيم ثابت للأسطر أو الصفحات، فلم يُستخدم الرقم لتحديد المكان.`, `The comment cites a line or page number (${lm[0].trim()}). A Word file has no fixed line or page numbering, so the number was not used to locate it.`));
  // ب) اقتباس من المخطوطة
  for (const m of t.matchAll(QUOTE_RE)) {
    const q = normalizeSpace(m[1] || m[2] || m[3] || m[4]).replace(/[.,;:]+$/, '');
    if (q.length < 12) continue;
    for (const u of [...paras, ...Object.values(M.units).filter((x) => x.kind === 'cell')]) {
      const i = normalizeSpace(u.text).toLowerCase().indexOf(q.toLowerCase());
      if (i >= 0) return { ...loc(M, u.id, 'confirmed', 'quote', i, i + q.length), notes };
    }
    notes.push(T('التعليق يقتبس نصًا لم يُعثر عليه حرفيًا في هذه النسخة من المخطوطة.', 'The comment quotes text that was not found verbatim in this manuscript version.'));
  }
  // ج) جدول أو شكل بالرقم
  const pick = (re, inv, kind) => {
    for (const m of t.matchAll(re)) {
      const n = Number(m[1] || m[2]);
      const cap = inv.captions.get(n);
      if (cap) return loc(M, cap.unitId, 'confirmed', kind, 0, null, { target: { kind, n } });
      const ref = inv.refs.find((r) => r.num === n);
      if (ref) return loc(M, ref.unitId, 'confirmed', kind, ref.start, ref.end, { target: { kind, n } });
      notes.push(kind === 'table' ? T(`الجدول ${n} المذكور في التعليق غير موجود في هذه النسخة (لا تسمية ولا إحالة).`, `Table ${n} named in the comment is not in this version (no caption or citation).`)
        : T(`الشكل ${n} المذكور في التعليق غير موجود في هذه النسخة (لا تسمية ولا إحالة).`, `Figure ${n} named in the comment is not in this version (no caption or citation).`));
    }
    return null;
  };
  const byTarget = pick(TAB_RE, tabs, 'table') || pick(FIG_RE, figs, 'figure');
  if (byTarget) return { ...byTarget, notes };
  // د) القسم المذكور، ثم أقرب فقرة بالمعنى داخله
  const req = new Set(contentTokens(t));
  const secs = sectionsMentioned(t).filter((s) => paras.some((u) => u.section === s));
  const pool = secs.length ? paras.filter((u) => secs.includes(u.section)) : paras;
  let best = null; let score = 0;
  for (const u of pool) { if (u.section === 'references') continue; const s = overlap(req, tok.get(u.id)); if (s > score) { score = s; best = u; } }
  if (secs.length) {
    const u = best && score > 0 ? best : pool.find((x) => x.section !== 'references');
    if (u) return { ...loc(M, u.id, 'section', 'section'), notes, sections: secs };
  }
  if (best && score >= 0.3) return { ...loc(M, best.id, 'approximate', 'similarity'), notes, score: Math.round(score * 100) / 100 };
  return { unitId: null, certainty: 'none', basis: 'none', label: null, excerpt: null, notes };
}

// ===== 4) التعارض بين المحكّمين =====
const REDUCE = /\b(?:shorten\w*|condense\w*|too long|lengthy|reduce|remove|delete|cut|omit|drop)\b|اختصر|احذف|طويل/i;
const INCREASE = /\b(?:expand\w*|elaborate\w*|lengthen\w*|more detail|extend\w*|add (?:more|a paragraph|a section)|compare (?:the |your )?(?:findings|results) with|further discuss)\b|وسّع|أضف فقرة|توسيع/i;

export function findConflicts(rows) {
  const key = (r) => (r.location?.target ? `${r.location.target.kind}:${r.location.target.n}` : null) || (r.sections?.length === 1 ? `sec:${r.sections[0]}` : null);
  const dir = (r) => (REDUCE.test(r.text) ? 'reduce' : INCREASE.test(r.text) ? 'increase' : null);
  const out = [];
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const a = rows[i]; const b = rows[j];
    if (a.group.id === b.group.id) continue;
    const ka = key(a); if (!ka || ka !== key(b)) continue;
    const da = dir(a); const db = dir(b);
    if (da && db && da !== db) out.push({ id: `X${out.length + 1}`, a: a.id, b: b.id, target: ka, note: T('طلبان متعاكسان على الموضع نفسه من محكّمين مختلفين. القرار لك: اختر أحدهما أو وفّق بينهما واذكر السبب في الرد.', 'Two opposite requests on the same part from different reviewers. Your decision: choose one or reconcile them, and explain in the reply.') });
  }
  return out;
}

// ===== 5) التشغيل الكامل =====
/**
 * @param M خريطة المخطوطة  @param C خريطة ملف التعليقات
 * @returns {{version, comments, rows, conflicts, language, coverage}}
 */
export function buildReplyPlan({ M, C }) {
  const comments = parseComments(C);
  const idx = manuscriptIndex(M);
  const rows = [];
  for (const c of comments) {
    const parts = splitRequests(c);
    parts.forEach((part, k) => {
      const id = parts.length > 1 ? `${c.id}${LETTERS[k] || k + 1}` : c.id;
      const text = part.intro ? `${part.intro} ${part.text}` : part.text;
      // التصنيف بنص الجزء نفسه أولًا؛ مقدمة التعليق («The Methods need more detail») تفيد المكان لا النوع
      let cls = classify(part.text);
      if (cls.type === 'general' && part.intro) cls = classify(text);
      const lc = locate(text, idx);
      const { notes = [], sections, ...location } = lc;
      // طلب جدول أو شكل غير موجود أصلًا = محتوى جديد يحتاج بيانات المؤلف
      if (cls.type === 'figure_table' && !location.unitId && notes.length) cls = { ...cls, who: 'author' };
      rows.push({
        id, commentId: c.id, group: c.group, num: c.num, part: parts.length > 1 ? k + 1 : null, parts: parts.length,
        text: part.text, comment: c.text, intro: part.intro || null, unnumbered: !!c.unnumbered,
        type: cls.type, who: cls.who, imageWork: cls.imageWork,
        location: location.unitId ? location : null, certainty: location.certainty, sections: sections || sectionsMentioned(text),
        notes, source: c.units.map((u) => ({ unitId: u.unitId, start: u.start })),
      });
    });
  }
  const conflicts = findConflicts(rows);
  for (const x of conflicts) for (const id of [x.a, x.b]) { const r = rows.find((y) => y.id === id); if (r) r.conflict = x.id; }
  const coverage = [
    T('الأماكن «المؤكدة» مبنية على إشارة صريحة في التعليق (اقتباس، أو رقم جدول أو شكل موجود فعلًا). غير ذلك يُعرض «تقريبيًا» ويحتاج مراجعتك.', '“Confirmed” locations rely on an explicit pointer in the comment (a quote, or a table/figure number that exists). Anything else is shown as approximate and needs your check.'),
    T('المحتوى داخل الصور (محاور الأشكال، الألوان، الدقة) خارج نطاق القراءة؛ يظهر في «مطلوب منك».', 'Content inside images (figure axes, colours, resolution) cannot be read; it appears under “Needed from you”.'),
    ...(C.fullyUnreadable ? [T('ملف التعليقات غير مقروء (ممسوح ضوئيًا؟).', 'The comments file is unreadable (scanned?).')] : []),
  ];
  return { version: REPLY_PLAN_VERSION, comments, rows, conflicts, language: idx.lang, coverage, idx };
}
