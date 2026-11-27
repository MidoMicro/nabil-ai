// استخراج الشروط من دليل المؤلفين أو قالب المجلة.
// المرحلة 2: عدد الكلمات المفتاحية، حد كلمات الملخص، حد كلمات النص مع الاستثناءات، والإقرارات المطلوبة.
// كل شرط يُحفظ بنصه الأصلي ومصدره وموضعه ونطاق انطباقه ونوعه.
import { normalizeDigits } from '../core/text.js';

const KW_TERM = /(key\s*-?\s*words?|keywords|index terms|الكلمات\s+المفتاحية|كلمات\s+مفتاحية|الكلمات\s+الدالة|كلمات\s+دالة)/i;
const WORDS_TERM = /\bwords?\b|كلمة|كلمات/i;
const ABSTRACT_TERM = /\babstracts?\b|الملخص|ملخص|المستخلص/i;
const MAIN_TERM = /main text|body text|manuscript|article length|word count|word limit|total length|النص الرئيسي|متن|طول المقال/i;

/** تطبيع حرفًا بحرف (يحافظ على المواضع). */
function sameLength(s) {
  return normalizeDigits(s).replace(/[‐-―−]/g, '-');
}

/** تقطيع إلى جمل مع الحفاظ على المواضع، وتجنب التقطيع عند e.g. والأرقام العشرية. */
function sentences(text) {
  const prot = text.replace(/\b(e\.g\.|i\.e\.|et al\.|approx\.|max\.|min\.|No\.|Fig\.|vs\.|etc\.)/gi, (m) => m.replace(/\./g, '_'));
  const out = [];
  let start = 0;
  for (let i = 0; i < prot.length; i++) {
    const ch = prot[i];
    if (!/[.!?؛\n]/.test(ch)) continue;
    if (ch === '.' && /\d/.test(prot[i - 1] || '') && /\d/.test(prot[i + 1] || '')) continue;
    out.push([start, i + 1]);
    start = i + 1;
  }
  if (start < text.length) out.push([start, text.length]);
  return out.flatMap(([s, e]) => {
    const parts = [];
    for (let a = s; a < e; a += 400) parts.push([a, Math.min(e, a + 400)]);
    return parts;
  }).map(([s, e]) => {
    while (s < e && /\s/.test(text[s])) s++;
    return [s, e];
  }).filter(([s, e]) => e - s > 3);
}

// ===== حدود الكلمات المفتاحية (1–2 خانات) =====
const MAX_RE = /(?:up to|a maximum of|maximum of|max\.?\s|no more than|not more than|not (?:to )?exceed(?:ing)?|at most|limited to|لا (?:تزيد|يزيد) عن|لا (?:تتجاوز|يتجاوز)|بحد أقصى|حد أقصى|حتى)\s*(\d{1,2})\b/i;
const MAX_AR_RE = /(?:ألا|لا|أن لا)\s*(?:تزيد|يزيد|تتجاوز|يتجاوز)[^\d.]{0,40}?(\d{1,2})(?!\d)/;
const MIN_AR_RE = /(?:ألا|لا|أن لا)\s*(?:تقل|يقل)[^\d.]{0,40}?(\d{1,2})(?!\d)/;
const MAX_AFTER_RE = /\b(\d{1,2})\s*(?:key\s*-?\s*words?|keywords|كلمات\s+مفتاحية|كلمات)?\s*(?:at most|maximum|max\b|كحد أقصى|على الأكثر)/i;
const MIN_RE = /(?:at least|a minimum of|minimum of|no fewer than|not fewer than|not less than|لا (?:تقل|يقل) عن|على الأقل)\s*(\d{1,2})\b/i;
const RANGE_RE = /(?:between\s+|من\s+|بين\s+)?\b(\d{1,2})\s*(?:-|to|and|or|إلى|الى|و)\s*(\d{1,2})\b/i;
const PLAIN_RE = /\b(\d{1,2})\s*(?:key\s*-?\s*words?|keywords|كلمات\s+مفتاحية|كلمات)/i;

function parseKeywordLimits(sent) {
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

// ===== حدود الكلمات (2–5 خانات) =====
const N = '(\\d{2,5})';
const WORD = '(?:-?\\s*words?|\\s*كلمة|\\s*كلمات)';
const W_MAX = [
  new RegExp(`(?:up to|a maximum of|maximum of|maximum|max\\.?|no more than|not more than|should not exceed|must not exceed|not (?:to )?exceed(?:ing)?|at most|limited to|limit of|word limit(?: of| is)?|لا (?:تزيد|يزيد) عن|لا (?:تتجاوز|يتجاوز)|بحد أقصى|حد أقصى|حتى)\\s*${N}${WORD}`, 'i'),
  new RegExp(`${N}${WORD}\\s*(?:maximum|max\\b|or fewer|or less|limit|كحد أقصى|على الأكثر)`, 'i'),
  new RegExp(`(?:ألا|لا|أن لا)\\s*(?:تزيد|يزيد|تتجاوز|يتجاوز)[^\\d.]{0,40}?${N}`, 'i'),
  new RegExp(`${N}-word (?:limit|maximum)`, 'i'),
];
const W_RANGE = new RegExp(`\\b${N}\\s*(?:-|to|إلى|الى)\\s*${N}${WORD}`, 'i');

function parseWordLimit(sent) {
  const r = W_RANGE.exec(sent);
  if (r && Number(r[2]) > Number(r[1])) return { min: Number(r[1]), max: Number(r[2]), index: r.index };
  for (const re of W_MAX) {
    const m = re.exec(sent);
    if (m) return { min: null, max: Number(m[1]), index: m.index };
  }
  return null;
}

// ===== الاستثناءات من العدّ =====
const EXCL_RE = /(?:exclud(?:ing|es|ed)|not including|does not include|do not include|exclusive of|باستثناء|بدون احتساب|دون احتساب|لا يشمل|لا تشمل|ما عدا)\s*(?:the\s*)?([^.;:()]{3,160})/i;
const EXCL_TERMS = [
  ['abstract', /abstract|الملخص|ملخص/i],
  ['references', /references?|bibliography|المراجع/i],
  ['tables', /tables?|الجداول|جداول/i],
  ['figure_legends', /figure (?:legends?|captions?)|legends?|captions?|تسميات|عناوين الأشكال/i],
  ['front', /title page|صفحة العنوان/i],
  ['keywords', /keywords|الكلمات المفتاحية/i],
  ['declarations', /acknowledg|declarations?|statements?|funding|conflicts?|الإقرارات|الشكر|التمويل/i],
];

function parseExclusions(sent) {
  const m = EXCL_RE.exec(sent);
  if (!m) return null;
  const list = m[1];
  return EXCL_TERMS.filter(([, re]) => re.test(list)).map(([k]) => k);
}

// ===== الإقرارات =====
export const DECLARATIONS = {
  ethics: { ar: 'الموافقة الأخلاقية', en: 'Ethics approval', guide: /ethic(?:s|al) (?:approval|statement|committee)|institutional review board|\bIRB\b|الموافقة الأخلاقية|لجنة الأخلاقيات/i },
  consent: { ar: 'الموافقة المستنيرة', en: 'Informed consent', guide: /informed consent|consent to participate|الموافقة المستنيرة/i },
  funding: { ar: 'التمويل', en: 'Funding', guide: /funding (?:statement|information|sources?)|sources? of funding|بيان التمويل|مصادر التمويل/i },
  coi: { ar: 'تضارب المصالح', en: 'Conflicts of interest', guide: /conflicts? of interest|competing interests?|تضارب المصالح/i },
  data: { ar: 'إتاحة البيانات', en: 'Data availability', guide: /data availability|data sharing statement|إتاحة البيانات|توفر البيانات/i },
  contributions: { ar: 'مساهمات المؤلفين', en: 'Author contributions', guide: /author(?:s'|s’|s)? contributions?|CRediT|مساهمات المؤلفين/i },
  ai: { ar: 'الإفصاح عن استخدام الذكاء الاصطناعي', en: 'AI-use disclosure', guide: /(?:use of|using) (?:generative )?(?:AI|artificial intelligence)|AI(?:-assisted)? (?:tools?|technologies)|large language models?|الذكاء الاصطناعي/i },
};

const ARTICLE_MENTION = /(original (?:research )?(?:articles?|papers?)|research (?:articles?|papers?)|review (?:articles?|papers?)|narrative reviews?|systematic reviews?|reviews|case reports?|letters? to the editor|short communications?|editorials?|بحث أصلي|الأبحاث الأصلية|البحوث الأصلية|المراجعات|مقالات المراجعة|المراجعة السردية|تقارير? الحالة|الرسائل القصيرة)/gi;

function obligationOf(s) {
  if (/\b(must|required|mandatory|shall|are to be|is to be)\b|يجب|إلزامي|مطلوبة?(?![؀-ۿ])|لا بد/i.test(s)) return 'mandatory';
  if (/\b(recommended|preferably|preferred|encouraged|suggested|ideally)\b|يُفضّل|يفضل|يُفضل|يوصى|يُوصى|يستحسن|يُستحسن/i.test(s)) return 'recommended';
  return 'unspecified';
}

function applicability(sent, articleType) {
  const mentions = [...sent.matchAll(ARTICLE_MENTION)].map((m) => m[0]);
  if (!mentions.length) return { applies: true, mentions: [], ar: 'عام (لم يحدد الدليل نوع مقال لهذا البند)', en: 'General (no article type specified for this item)' };
  const isOriginal = mentions.some((m) => /original|research|أصلي|الأصلية/i.test(m));
  const isReview = mentions.some((m) => /narrative|السردية/i.test(m) || (/review|مراجع/i.test(m) && !/systematic/i.test(m)));
  const applies = articleType === 'original' ? isOriginal : articleType === 'narrative_review' ? isReview : false;
  return { applies, mentions, ar: `خاص بـ: ${mentions.join('، ')}`, en: `Specific to: ${mentions.join(', ')}` };
}

export const TOPICS = {
  keywords_count: { ar: 'عدد الكلمات المفتاحية', en: 'Number of keywords' },
  abstract_words: { ar: 'حد كلمات الملخص', en: 'Abstract word limit' },
  main_words: { ar: 'حد كلمات النص', en: 'Main-text word limit' },
  declaration: { ar: 'إقرار مطلوب', en: 'Required statement' },
};

const METHODS = {
  keywords_count: { ar: 'عدّ العناصر في سطر الكلمات المفتاحية بعد تقسيمها بالفواصل (، ; ؛ ,) ومقارنتها بالحد.', en: 'Count items in the keywords line split on separators and compare with the limit.' },
  abstract_words: { ar: 'عدّ الكلمات في فقرات الملخص (بعناوينه الفرعية وبدونها) ومقارنتها بالحد.', en: 'Count words in abstract paragraphs (with and without structured labels) and compare.' },
  main_words: { ar: 'عدّ كلمات النص الرئيسي بعد تطبيق الاستثناءات التي ينص عليها الدليل.', en: 'Count main-text words after the exclusions stated in the guidelines.' },
  declaration: { ar: 'البحث عن الإقرار في نص المخطوطة (عدا قائمة المراجع).', en: 'Search the manuscript (excluding references) for the statement.' },
};

/**
 * @param gmap خريطة أدلة الدليل أو القالب
 * @returns {{ requirements: object[], scope: object }}
 */
export function extractRequirements(gmap, { articleType, role = 'guidelines' }) {
  const requirements = [];
  const seenDecl = new Set();
  const push = (key, u, s, e, sent, extra) => {
    requirements.push({
      key, role,
      topic: extra.declaration ? { ar: `${TOPICS.declaration.ar}: ${DECLARATIONS[extra.declaration].ar}`, en: `${TOPICS.declaration.en}: ${DECLARATIONS[extra.declaration].en}` } : TOPICS[key],
      textOriginal: u.text.slice(s, e).trim(),
      source: { fileName: gmap.fileName, version: gmap.version, unitId: u.id, label: u.label, role },
      applicability: applicability(sent, articleType),
      stage: /revised|revision|final version|accepted|النسخة المعدلة|النهائية/i.test(sent) ? 'revision' : 'unspecified',
      obligation: obligationOf(sent),
      min: null, max: null, exact: null, ambiguous: false,
      checkMethod: METHODS[extra.declaration ? 'declaration' : key],
      ...extra,
    });
  };

  for (const u of Object.values(gmap.units)) {
    const text = sameLength(u.text);
    for (const [s, e] of sentences(text)) {
      const sent = text.slice(s, e).replace(/(\d{1,2}),(\d{3})\b/g, '$1$2'); // 3,000 → 3000
      if (KW_TERM.test(sent)) {
        const lim = parseKeywordLimits(sent);
        const wl = WORDS_TERM.test(sent) ? parseWordLimit(sent) : null;
        if (lim && !(wl && wl.max >= 50)) push('keywords_count', u, s, e, sent, lim);
      }
      if (WORDS_TERM.test(sent)) {
        const w = parseWordLimit(sent);
        if (w) {
          const near = sent.slice(Math.max(0, w.index - 90), w.index + 30);
          const isAbstract = ABSTRACT_TERM.test(near) && w.max < 1000;
          if (isAbstract) push('abstract_words', u, s, e, sent, { min: w.min, max: w.max });
          else if (w.max >= 1000 || MAIN_TERM.test(near)) push('main_words', u, s, e, sent, { min: w.min, max: w.max, exclusions: parseExclusions(sent) });
        }
      }
      for (const [k, d] of Object.entries(DECLARATIONS)) {
        if (!d.guide.test(sent)) continue;
        const app = applicability(sent, articleType);
        const dk = `${k}:${app.applies}`;
        if (seenDecl.has(dk)) continue;
        seenDecl.add(dk);
        push('declaration', u, s, e, sent, { declaration: k });
      }
    }
  }
  return {
    requirements,
    scope: {
      extractedTopics: ['keywords_count', 'abstract_words', 'main_words', 'declaration'],
      ar: 'يُستخرج من الدليل في هذه المرحلة: عدد الكلمات المفتاحية، وحد كلمات الملخص، وحد كلمات النص واستثناءاته، والإقرارات المذكورة. باقي الشروط (تنسيق المراجع، الأشكال، صفحة العنوان، التعمية…) لم تُستخرج بعد.',
      en: 'This phase extracts: keyword count, abstract word limit, main-text word limit and its exclusions, and stated declarations. Other requirements (reference style, figures, title page, blinding…) are not extracted yet.',
    },
  };
}

export function describeLimit(r, lang) {
  const unit = r.key === 'keywords_count' ? '' : (lang === 'ar' ? ' كلمة' : ' words');
  if (r.key === 'declaration') return lang === 'ar' ? 'مذكور في الدليل' : 'Stated in guidelines';
  if (r.min != null && r.max != null) return lang === 'ar' ? `من ${r.min} إلى ${r.max}${unit}` : `${r.min}–${r.max}${unit}`;
  if (r.max != null) return lang === 'ar' ? `${r.max}${unit} كحد أقصى` : `at most ${r.max}${unit}`;
  if (r.min != null) return lang === 'ar' ? `${r.min}${unit} على الأقل` : `at least ${r.min}${unit}`;
  if (r.exact != null) return lang === 'ar' ? `${r.exact}${r.ambiguous ? ' (صياغة غير حاسمة)' : ''}` : `${r.exact}${r.ambiguous ? ' (ambiguous wording)' : ''}`;
  return '?';
}

export const EXCLUSION_LABELS = {
  abstract: { ar: 'الملخص', en: 'abstract' },
  references: { ar: 'المراجع', en: 'references' },
  tables: { ar: 'الجداول', en: 'tables' },
  figure_legends: { ar: 'تسميات الأشكال والجداول', en: 'figure/table legends' },
  front: { ar: 'صفحة العنوان', en: 'title page' },
  keywords: { ar: 'الكلمات المفتاحية', en: 'keywords' },
  declarations: { ar: 'الإقرارات والشكر', en: 'declarations/acknowledgements' },
};
