// استخراج الشروط من دليل المؤلفين. المرحلة 1: شرط عدد الكلمات المفتاحية فقط.
// كل شرط يُحفظ بنصه الأصلي ومصدره وموضعه ونطاق انطباقه ونوعه.
import { normalizeDigits } from '../core/text.js';

const KW_TERM = /(key\s*-?\s*words?|keywords|index terms|الكلمات\s+المفتاحية|كلمات\s+مفتاحية|الكلمات\s+الدالة|كلمات\s+دالة)/gi;

/** تطبيع حرفًا بحرف (يحافظ على المواضع) لتسهيل التحليل. */
function sameLength(s) {
  return normalizeDigits(s).replace(/[‐-―−]/g, '-');
}

/** حدود الجملة المحيطة بموضع، مع تجنب التقطيع عند e.g. و i.e. والأرقام العشرية. */
function sentenceAround(text, idx) {
  const protectedText = text.replace(/\b(e\.g\.|i\.e\.|et al\.|approx\.|max\.|min\.|No\.|Fig\.|vs\.)/gi, (m) => m.replace(/\./g, '_'));
  const isEnd = (i) => {
    const ch = protectedText[i];
    if (!/[.!?؛\n]/.test(ch)) return false;
    if (ch === '.' && /\d/.test(protectedText[i - 1] || '') && /\d/.test(protectedText[i + 1] || '')) return false;
    return true;
  };
  let s = idx;
  while (s > 0 && !isEnd(s - 1)) s--;
  let e = idx;
  while (e < text.length && !isEnd(e)) e++;
  if (e < text.length) e++;
  // حد أقصى للطول حتى لا تصبح الصفحة كلها جملة واحدة
  if (idx - s > 260) s = idx - 260;
  if (e - idx > 260) e = idx + 260;
  return [s, e];
}

const MAX_RE = /(?:up to|a maximum of|maximum of|max\.?\s|no more than|not more than|not (?:to )?exceed(?:ing)?|at most|limited to|لا (?:تزيد|يزيد) عن|لا (?:تتجاوز|يتجاوز)|بحد أقصى|حد أقصى|حتى)\s*(\d{1,2})\b/i;
const MAX_AFTER_RE = /\b(\d{1,2})\s*(?:key\s*-?\s*words?|keywords|كلمات\s+مفتاحية|كلمات)?\s*(?:at most|maximum|max\b|كحد أقصى|على الأكثر)/i;
const MAX_AR_RE = /(?:ألا|لا|أن لا)\s*(?:تزيد|يزيد|تتجاوز|يتجاوز)[^\d.]{0,40}?(\d{1,2})/;
const MIN_AR_RE = /(?:ألا|لا|أن لا)\s*(?:تقل|يقل)[^\d.]{0,40}?(\d{1,2})/;
const MIN_RE = /(?:at least|a minimum of|minimum of|no fewer than|not fewer than|not less than|لا (?:تقل|يقل) عن|على الأقل)\s*(\d{1,2})\b/i;
const RANGE_RE = /(?:between\s+|من\s+|بين\s+)?\b(\d{1,2})\s*(?:-|to|and|or|إلى|الى|و)\s*(\d{1,2})\b/i;
const PLAIN_RE = /\b(\d{1,2})\s*(?:key\s*-?\s*words?|keywords|كلمات\s+مفتاحية|كلمات)/i;

const ARTICLE_MENTION = /(original (?:research )?(?:articles?|papers?)|research (?:articles?|papers?)|review (?:articles?|papers?)|narrative reviews?|systematic reviews?|reviews|case reports?|letters? to the editor|short communications?|editorials?|بحث أصلي|الأبحاث الأصلية|البحوث الأصلية|المراجعات|مقالات المراجعة|المراجعة السردية|تقارير? الحالة|الرسائل القصيرة)/gi;

function obligationOf(s) {
  if (/\b(must|required|mandatory|shall|are to be|is to be)\b|يجب|إلزامي|مطلوبة?(?![\u0600-\u06FF])|لا بد/i.test(s)) return 'mandatory';
  if (/\b(recommended|preferably|preferred|encouraged|suggested|ideally)\b|يُفضّل|يفضل|يُفضل|يوصى|يُوصى|يستحسن|يُستحسن/i.test(s)) return 'recommended';
  return 'unspecified';
}

function applicability(sentence, articleType) {
  const mentions = [...sentence.matchAll(ARTICLE_MENTION)].map((m) => m[0]);
  if (!mentions.length) return { applies: true, mentions: [], ar: 'عام (لم يحدد الدليل نوع مقال لهذا البند)', en: 'General (no article type specified for this item)' };
  const joined = mentions.join(' ').toLowerCase();
  const isOriginal = /original|research|أصلي|الأصلية/.test(joined);
  const isReview = /review|مراجع/.test(joined) && !/systematic/.test(joined);
  const applies = articleType === 'original' ? isOriginal : articleType === 'narrative_review' ? isReview : false;
  return {
    applies,
    mentions,
    ar: `خاص بـ: ${mentions.join('، ')}`,
    en: `Specific to: ${mentions.join(', ')}`,
  };
}

function parseLimits(sent) {
  const out = { min: null, max: null, exact: null, ambiguous: false };
  const range = RANGE_RE.exec(sent);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (a > 0 && b > a && b <= 30) { out.min = a; out.max = b; return out; }
  }
  const mx = MAX_RE.exec(sent) || MAX_AR_RE.exec(sent) || MAX_AFTER_RE.exec(sent);
  if (mx) out.max = Number(mx[1]);
  const mn = MIN_RE.exec(sent) || MIN_AR_RE.exec(sent);
  if (mn) out.min = Number(mn[1]);
  if (out.min != null || out.max != null) return out;
  const exactly = /\bexactly\s+(\d{1,2})\b/i.exec(sent);
  if (exactly) { out.exact = Number(exactly[1]); return out; }
  const plain = PLAIN_RE.exec(sent);
  if (plain) { out.exact = Number(plain[1]); out.ambiguous = true; return out; }
  return null;
}

/**
 * @param gmap خريطة أدلة الدليل (PDF أو DOCX)
 * @returns {{ requirements: object[], scope: object }}
 */
export function extractRequirements(gmap, { articleType }) {
  const requirements = [];
  const seen = new Set();
  for (const u of Object.values(gmap.units)) {
    const text = sameLength(u.text);
    KW_TERM.lastIndex = 0;
    let m;
    while ((m = KW_TERM.exec(text))) {
      const [s, e] = sentenceAround(text, m.index);
      const sent = text.slice(s, e);
      const limits = parseLimits(sent);
      if (!limits) continue;
      const dedupe = `${u.id}:${s}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      const original = u.text.slice(s, e).trim();
      const app = applicability(sent, articleType);
      requirements.push({
        key: 'keywords_count',
        topic: { ar: 'عدد الكلمات المفتاحية', en: 'Number of keywords' },
        textOriginal: original,
        source: { fileName: gmap.fileName, version: gmap.version, unitId: u.id, label: u.label },
        applicability: app,
        stage: /revised|revision|final version|accepted|النسخة المعدلة|النهائية/i.test(sent) ? 'revision' : 'unspecified',
        obligation: obligationOf(sent),
        ...limits,
        checkMethod: {
          ar: 'عدّ العناصر في سطر الكلمات المفتاحية بعد تقسيمها بالفواصل (، ; ؛ ,) ومقارنتها بالحد.',
          en: 'Count the items in the keywords line split on separators (, ; ، ؛) and compare with the limit.',
        },
      });
    }
  }
  return {
    requirements,
    scope: {
      extractedTopics: ['keywords_count'],
      ar: 'في المرحلة الأولى يُستخرج من الدليل شرط عدد الكلمات المفتاحية فقط. باقي شروط الدليل لم تُستخرج ولم تُفحص بعد.',
      en: 'Phase 1 extracts only the keyword-count requirement from the guidelines. Other requirements were not extracted or checked yet.',
    },
  };
}

export function describeLimit(r, lang) {
  if (r.min != null && r.max != null) return lang === 'ar' ? `من ${r.min} إلى ${r.max}` : `${r.min}–${r.max}`;
  if (r.max != null) return lang === 'ar' ? `${r.max} كحد أقصى` : `at most ${r.max}`;
  if (r.min != null) return lang === 'ar' ? `${r.min} على الأقل` : `at least ${r.min}`;
  if (r.exact != null) return lang === 'ar' ? `${r.exact}${r.ambiguous ? ' (صياغة غير حاسمة)' : ''}` : `${r.exact}${r.ambiguous ? ' (ambiguous wording)' : ''}`;
  return '?';
}
