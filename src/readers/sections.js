// التعرف على عناوين الأقسام (عربي/إنجليزي) وبناء مسار القسم لكل فقرة.

const MAIN = [
  ['abstract', /^(abstract|summary|structured abstract|الملخص|المستخلص|ملخص البحث|ملخص)$/i],
  ['keywords', /^(key\s*words?|keywords|index terms|الكلمات المفتاحية|كلمات مفتاحية|الكلمات الدالة)$/i],
  ['introduction', /^(introduction|background|المقدمة|مقدمة|الخلفية)$/i],
  ['methods', /^(methods?|materials and methods|methodology|patients and methods|study design|المنهجية|الطرق|المواد والطرق|طرق البحث|منهجية البحث|الطريقة)$/i],
  ['results', /^(results|findings|النتائج)$/i],
  ['discussion', /^(discussion|المناقشة|مناقشة)$/i],
  ['conclusion', /^(conclusions?|concluding remarks|الخاتمة|الاستنتاجات?|الخلاصة)$/i],
  ['references', /^(references|bibliography|literature cited|المراجع|قائمة المراجع|المصادر)$/i],
  ['acknowledgements', /^(acknowledge?ments?|الشكر والتقدير|شكر وتقدير)$/i],
  ['funding', /^(funding|التمويل)$/i],
  ['conflicts', /^(conflicts? of interest|competing interests?|declaration of interests?|تضارب المصالح)$/i],
  ['declarations', /^(declarations?|ethics( statement| approval)?|الإقرارات|الموافقة الأخلاقية)$/i],
  ['figure_legends', /^(figure legends|figure captions|legends|تسميات الأشكال)$/i],
  ['tables', /^(tables|الجداول)$/i],
];

// عناوين فرعية تظهر داخل الملخص المنظم ولا تنهيه
const ABSTRACT_SUB = /^(background|objectives?|aims?|purpose|introduction|methods?|design|setting|results|findings|conclusions?|interpretation|الخلفية|الهدف|الأهداف|المقدمة|الطرق|المنهجية|النتائج|الخاتمة|الاستنتاج|الاستنتاجات)$/i;

export function cleanHeadingText(t) {
  return (t || '')
    .replace(/^\s*(?:\d+(?:\.\d+)*|[IVX]+|[٠-٩]+)[.)\-–—]?\s+/, '')
    .replace(/[:：.\s]+$/, '')
    .trim();
}

export function classifyHeading(text) {
  const t = cleanHeadingText(text);
  if (!t || t.length > 60) return null;
  for (const [key, re] of MAIN) if (re.test(t)) return key;
  return null;
}


/** رقم العنوان الهرمي في بدايته: «2.4.» ← [2,4]. يُستعمل لمعرفة مستوى العنوان. */
export function headingNumber(text) {
  const m = /^\s*(\d+(?:\.\d+)*)\s*[.)\-–—:]?\s+\S/.exec(String(text || ''));
  if (!m) return null;
  return m[1].split('.').map(Number);
}

/**
 * عنوان مرقّم بلا نمط عنوان في Word، مثل «3.1. Reservoir Spillover» في قالب MDPI.
 * بدونه يُحسب المتن كله امتدادًا للمقدمة ويصير موضع الدليل مضللًا (قياس ANDV).
 * الشروط متحفظة عمدًا كي لا تُحسب فقرة تبدأ برقم عنوانًا:
 * نص قصير، بلا نقطة ختامية، كلماته قليلة، وليس عنصر قائمة مرقّمة تلقائيًا في Word.
 */
export function looksLikeNumberedHeading(text, { numbered = false } = {}) {
  const raw = String(text || '').trim();
  if (numbered) return false;                 // ترقيم Word التلقائي: عنصر قائمة لا عنوان
  if (!headingNumber(raw)) return false;
  if (raw.length > 90) return false;
  const rest = cleanHeadingText(raw);
  if (!rest || rest.length < 3) return false;
  if (/[.!?؟]$/.test(rest)) return false;     // جملة تامة
  if (rest.split(/\s+/).length > 12) return false;
  if (/[.!?؟][)\]]?\s/.test(rest)) return false; // أكثر من جملة
  return true;
}

export function isAbstractSub(text) {
  return ABSTRACT_SUB.test(cleanHeadingText(text));
}

/** فقرة تبدأ بعنوان مضمّن مثل "Abstract: ..." أو "Keywords: ...". */
export function inlineLead(text) {
  const m = /^\s*([A-Za-z؀-ۿ ]{3,30}?)\s*[:：]\s*(\S.*)$/s.exec(text || '');
  if (!m) return null;
  const key = classifyHeading(m[1]);
  if (!key) return null;
  return { key, label: m[1].trim(), rest: m[2] };
}

export const SECTION_TITLES = {
  abstract: { ar: 'الملخص', en: 'Abstract' },
  keywords: { ar: 'الكلمات المفتاحية', en: 'Keywords' },
  introduction: { ar: 'المقدمة', en: 'Introduction' },
  methods: { ar: 'الطرق', en: 'Methods' },
  results: { ar: 'النتائج', en: 'Results' },
  discussion: { ar: 'المناقشة', en: 'Discussion' },
  conclusion: { ar: 'الخاتمة', en: 'Conclusion' },
  references: { ar: 'المراجع', en: 'References' },
  acknowledgements: { ar: 'الشكر', en: 'Acknowledgements' },
  funding: { ar: 'التمويل', en: 'Funding' },
  conflicts: { ar: 'تضارب المصالح', en: 'Conflicts of interest' },
  declarations: { ar: 'الإقرارات', en: 'Declarations' },
  figure_legends: { ar: 'تسميات الأشكال', en: 'Figure legends' },
  tables: { ar: 'الجداول', en: 'Tables' },
  front: { ar: 'بداية المستند', en: 'Front matter' },
  body: { ar: 'متن المقال', en: 'Body' },
};
