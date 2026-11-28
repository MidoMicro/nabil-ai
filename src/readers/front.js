// استخراج العنوان وأسماء المؤلفين والانتماءات من بداية المستند (صفحة العنوان أو رأس المخطوطة).
// يُستعمل في فحص حزمة التقديم: اتساق البيانات بين الملفات، وفحص التعمية.
// الاستخراج تقديري بحكم تنوع القوالب؛ لذلك يصاحبه دائمًا بيان نطاق، ولا يُبنى عليه تعديل تلقائي.

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const ORCID_RE = /\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g;
// علامات سطر الانتماءات: كلمات مؤسسية شائعة بالعربية والإنجليزية
const AFFIL_RE = /\b(university|universite|universidad|college|institute|institut|school of|faculty|department|dept\.?|hospital|clinic|center|centre|laborator|academy|ministry|foundation|research unit)\b|جامعة|كلية|قسم|معهد|مستشفى|مركز|مختبر|وزارة|هيئة/i;
const CORRESP_RE = /\b(corresponding author|correspondence|to whom correspondence)\b|المؤلف المراسل|للمراسلة/i;
const LABEL_RE = /^\s*(title|running title|short title|authors?|author names?|affiliations?|العنوان|عنوان البحث|المؤلفون|الباحثون|الانتماءات|جهات الانتماء)\s*[:：]\s*/i;

const strip = (t) => String(t || '').replace(LABEL_RE, '').trim();
const clean = (t) => strip(t).replace(/[*†‡§¶#]/g, '').replace(/\s{2,}/g, ' ').trim();

/** سطر أسماء: فواصل أو «and/و» بين مقاطع قصيرة، بلا كلمات مؤسسية، ولا نقطة ختامية طويلة. */
export function looksLikeAuthorLine(text) {
  const t = clean(text);
  if (!t || t.length > 400) return false;
  if (AFFIL_RE.test(t)) return false;
  if (EMAIL_RE.test(t)) return false;
  const parts = splitAuthors(t);
  if (parts.length < 1) return false;
  if (parts.length === 1 && !/^[\p{Lu}\p{Lo}]/u.test(parts[0])) return false;
  // كل اسم: كلمتان إلى خمس، بلا أفعال شائعة
  return parts.every((n) => {
    const w = n.split(/\s+/).filter(Boolean);
    return w.length >= 2 && w.length <= 6 && n.length <= 60 && !/\b(the|and|of|this|study|review|we|is|are|was)\b/i.test(n);
  });
}

export function splitAuthors(text) {
  return clean(text)
    .replace(/\d+(\s*,\s*\d+)*/g, '')              // أرقام الانتماءات المرفوعة
    .split(/\s*(?:,|،|;|؛|\band\b|\s&\s|\bو\s(?=[\p{Lu}\p{Lo}]))\s*/giu)
    .map((x) => x.replace(/[*†‡§¶#()]/g, '').trim())
    .filter((x) => x.length > 1);
}

/** تطبيع اسم للمقارنة: حروف صغيرة، بلا تشكيل ولا نقاط ولا اختصارات أحرف أولى. */
export function normalizeName(name) {
  return String(name || '').toLowerCase()
    .normalize('NFD').replace(/[̀-ًͯ-ْ]/g, '')
    .replace(/[.\-'’]/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

/** تطبيع عنوان للمقارنة: بلا ترقيم ولا مسافات زائدة. */
export function normalizeTitle(title) {
  return String(title || '').toLowerCase()
    .replace(/[\s ]+/g, ' ')
    .replace(/[.,;:!?"'“”«»()\[\]]/g, '')
    .replace(/[–—]/g, '-')
    .trim();
}

/**
 * يقرأ بداية المستند حتى أول عنوان قسم معروف (أو 25 فقرة).
 * @returns {{title, titleUnitId, authors, authorsUnitId, affiliations, emails, orcids, corresponding, scanned}}
 */
export function readFront(blocks) {
  const out = { title: '', titleUnitId: null, authors: [], authorsUnitId: null, affiliations: [], emails: [], orcids: [], corresponding: [], scanned: 0 };
  const paras = [];
  for (const b of blocks) {
    if (b.type !== 'para' || !b.text) continue;
    if (b.section !== 'front') break;              // انتهت المقدّمة التعريفية
    paras.push(b);
    if (paras.length >= 25) break;
  }
  out.scanned = paras.length;
  if (!paras.length) return out;

  for (const b of paras) {
    const t = b.text;
    for (const m of t.match(EMAIL_RE) || []) if (!out.emails.includes(m)) out.emails.push(m);
    for (const m of t.match(ORCID_RE) || []) if (!out.orcids.includes(m)) out.orcids.push(m);
    if (CORRESP_RE.test(t)) out.corresponding.push(b.id);
  }

  // العنوان: أول فقرة ذات طول معقول ليست بريدًا ولا انتماءً ولا سطر أسماء
  for (const b of paras) {
    const t = clean(b.text);
    if (!t || t.length < 10 || t.length > 400) continue;
    if (AFFIL_RE.test(t) || EMAIL_RE.test(t) || /^(article|review|research)\s+(type|article)\b/i.test(t)) continue;
    if (looksLikeAuthorLine(b.text)) continue;
    out.title = t; out.titleUnitId = b.id; break;
  }

  // المؤلفون: أول سطر أسماء بعد العنوان
  const startAt = out.titleUnitId ? paras.findIndex((b) => b.id === out.titleUnitId) + 1 : 0;
  for (const b of paras.slice(startAt)) {
    if (!looksLikeAuthorLine(b.text)) continue;
    out.authors = splitAuthors(b.text); out.authorsUnitId = b.id; break;
  }

  for (const b of paras) {
    const t = clean(b.text);
    if (t && AFFIL_RE.test(t) && t.length <= 300 && !out.affiliations.includes(t)) out.affiliations.push(t);
  }
  return out;
}
