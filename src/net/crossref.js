// التحقق الخارجي من بيانات المراجع عبر Crossref.
//
// حدود معلنة (البند 8 من عقد النزاهة): هذا الفحص يجيب على سؤال واحد فقط:
// «هل بيانات المرجع في القائمة تطابق السجل الذي يشير إليه DOI؟»
// تطابق DOI والعنوان لا يثبت أن المرجع يدعم الجملة التي استشهدت به. دعم الادعاء فحص منفصل.
// كل نتيجة تحمل مصدرها وتاريخ الاطلاع.
import { makeFinding } from '../engine/model.js';

export const CROSSREF_SOURCE = 'Crossref (api.crossref.org)';
const BASE = 'https://api.crossref.org/works/';
const TIMEOUT_MS = 12000;

// إزالة الحركات قبل المقارنة: «Ferres» و«Ferrés» اسم واحد.
const deaccent = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const norm = (s) => deaccent(s).toLowerCase().replace(/<[^>]+>/g, ' ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim();

/** مقارنة اسم العائلة: Crossref قد يضع «Ferrer C» في حقل العائلة، والقائمة قد تحمل حركات. */
function sameSurname(a, b) {
  const xs = norm(a).split(' ').filter((w) => w.length > 1);
  const ys = norm(b).split(' ').filter((w) => w.length > 1);
  if (!xs.length || !ys.length) return null;
  return xs.some((w) => ys.includes(w)) || ys.some((w) => xs.includes(w));
}
const tokens = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 3));
function similarity(a, b) {
  const A = tokens(a); const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / Math.min(A.size, B.size);
}

/**
 * سجل واحد من Crossref.
 * @returns {{status:'found'|'not_found'|'unreachable', record?, error?}}
 */
export async function crossrefLookup(doi, { fetchImpl = fetch, mailto = null, timeoutMs = TIMEOUT_MS } = {}) {
  const url = `${BASE}${encodeURIComponent(doi)}${mailto ? `?mailto=${encodeURIComponent(mailto)}` : ''}`;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/json' }, ...(ctrl ? { signal: ctrl.signal } : {}) });
  } catch (e) {
    return { status: 'unreachable', error: e?.name === 'AbortError' ? 'timeout' : 'network' };
  } finally { if (timer) clearTimeout(timer); }
  if (res.status === 404) return { status: 'not_found' };
  if (!res.ok) return { status: 'unreachable', error: `http_${res.status}` };
  let data;
  try { data = await res.json(); } catch { return { status: 'unreachable', error: 'bad_json' }; }
  const m = data?.message;
  if (!m) return { status: 'unreachable', error: 'no_message' };
  const parts = m.issued?.['date-parts']?.[0] || m['published-print']?.['date-parts']?.[0] || m['published-online']?.['date-parts']?.[0];
  return {
    status: 'found',
    record: {
      doi: String(m.DOI || doi).toLowerCase(),
      title: Array.isArray(m.title) ? m.title[0] : m.title || null,
      year: Array.isArray(parts) ? Number(parts[0]) : null,
      journal: Array.isArray(m['container-title']) ? m['container-title'][0] : m['container-title'] || null,
      firstAuthor: m.author?.[0]?.family || null,
      type: m.type || null,
    },
  };
}

/** مقارنة بيانات القائمة بالسجل. لا تحكم على دعم المرجع للادعاء. */
export function compareReference(listed, record) {
  const sim = similarity(listed.title, record.title);
  const yearGap = listed.year && record.year ? Math.abs(listed.year - record.year) : null;
  const authorOk = listed.firstAuthor && record.firstAuthor ? sameSurname(listed.firstAuthor, record.firstAuthor) : null;
  // «مقال آخر» حكم ثقيل: لا يُطلق إلا إذا اختلف العنوان ولم يُسنده تطابق المؤلف والسنة معًا.
  // العنوان قد يختلف لأن السجل بلغة المقال الأصلية (إسبانية مثلًا) أو لأنه نسخة ما قبل النشر.
  const corroborated = authorOk === true && (yearGap === null || yearGap <= 1);
  let verdict;
  if (sim >= 0.7) verdict = 'matches';
  else if (sim <= 0.3 && !corroborated) verdict = 'different_work';
  else verdict = 'partial';
  return { verdict, titleSimilarity: Math.round(sim * 100) / 100, yearGap, authorOk };
}

const cat = { ar: 'الاستشهادات والمراجع', en: 'Citations and references' };
const LIMIT = {
  ar: 'يتحقق هذا الفحص من بيانات المرجع فقط. تطابق DOI والعنوان لا يثبت أن المرجع يدعم الجملة التي استشهدت به.',
  en: 'This check verifies the reference entry only. A matching DOI and title does not prove the reference supports the sentence citing it.',
};

/** يبني ملاحظة لكل حالة تحتاج نظر المؤلف. الحالات السليمة لا تُنتج ملاحظة. */
export function referenceFinding(ms, item, result, retrievedAt) {
  const unit = ms.units[item.unitId];
  const ev = unit ? [{ role: 'manuscript', fileName: ms.fileName, version: ms.version, unitId: item.unitId, label: unit.label, excerpt: unit.text.slice(0, 220) }] : [];
  const scope = {
    ar: `طُلب السجل من ${CROSSREF_SOURCE} بالمعرّف ${item.doi}، تاريخ الاطلاع ${retrievedAt}. ${LIMIT.ar}`,
    en: `Record requested from ${CROSSREF_SOURCE} for ${item.doi}, retrieved ${retrievedAt}. ${LIMIT.en}`,
  };
  const base = { path: 'review', category: cat, method: 'external', evidence: ev, scope };

  if (result.status === 'not_found') {
    return makeFinding({
      ...base, key: `review:ref_doi_not_found:${item.num}`, status: 'needs_verification', priority: 'high',
      title: { ar: `المرجع ${item.num}: المعرّف DOI لا يُرجع أي سجل`, en: `Reference ${item.num}: the DOI returns no record` },
      fact: { ar: `المعرّف ${item.doi} المذكور في المرجع ${item.num} لم يُرجع سجلًا من Crossref.`, en: `DOI ${item.doi} in reference ${item.num} returned no record from Crossref.` },
      assessment: { ar: 'قد يكون المعرّف مكتوبًا خطأ، أو ناقصًا بسبب النسخ، أو غير مسجّل لدى Crossref (بعض الكتب والتقارير والمصادر الحكومية). غياب السجل لا يعني أن المصدر غير موجود.', en: 'The DOI may be mistyped, truncated by copying, or not registered with Crossref (some books, reports and government sources). A missing record does not mean the source does not exist.' },
      action: { ar: 'افتح المعرّف في المتصفح وتأكد منه من صفحة الناشر، أو احذفه إن لم يكن للمصدر معرّف.', en: 'Open the DOI in a browser and confirm it on the publisher page, or remove it if the source has none.' },
    });
  }
  if (result.status === 'unreachable') {
    return makeFinding({
      ...base, key: `review:ref_doi_unreachable:${item.num}`, status: 'needs_verification', priority: 'low',
      title: { ar: `المرجع ${item.num}: تعذر الوصول إلى السجل`, en: `Reference ${item.num}: the record could not be reached` },
      fact: { ar: `تعذر الاتصال بـ Crossref للتحقق من ${item.doi} (${result.error}).`, en: `Could not reach Crossref to verify ${item.doi} (${result.error}).` },
      assessment: { ar: 'هذا قيد في الاتصال لا حكم على المرجع. المرجع لم يُفحص.', en: 'This is a connection limitation, not a judgement on the reference. The reference was not checked.' },
      action: { ar: 'أعد المحاولة لاحقًا أو تحقق يدويًا.', en: 'Retry later or verify manually.' },
    });
  }
  const { verdict, titleSimilarity, yearGap, authorOk } = result.comparison;
  if (verdict === 'matches' && (yearGap === null || yearGap <= 1) && authorOk !== false) return null;

  const diffs = [];
  if (verdict !== 'matches') diffs.push({ ar: `العنوان المسجّل: «${result.record.title || '—'}»`, en: `Registered title: “${result.record.title || '—'}”` });
  if (yearGap !== null && yearGap > 1) diffs.push({ ar: `السنة في القائمة ${item.year} والسنة المسجّلة ${result.record.year}`, en: `Year in the list ${item.year}, registered year ${result.record.year}` });
  if (authorOk === false) diffs.push({ ar: `أول مؤلف في القائمة «${item.firstAuthor}» والمسجّل «${result.record.firstAuthor}»`, en: `First author in the list “${item.firstAuthor}”, registered “${result.record.firstAuthor}”` });
  const different = verdict === 'different_work';
  return makeFinding({
    ...base,
    key: `review:ref_data_${different ? 'different' : 'partial'}:${item.num}`,
    status: 'needs_verification', priority: different ? 'high' : 'medium',
    title: different
      ? { ar: `المرجع ${item.num}: المعرّف DOI يعود إلى مقال آخر`, en: `Reference ${item.num}: the DOI points to a different article` }
      : { ar: `المرجع ${item.num}: بيانات القائمة لا تطابق السجل تمامًا`, en: `Reference ${item.num}: the list entry does not fully match the record` },
    fact: {
      ar: `بيانات القائمة: «${String(item.title).slice(0, 160)}». ${diffs.map((d) => d.ar).join('؛ ')}. تطابق العنوان ${Math.round(titleSimilarity * 100)}%.`,
      en: `List entry: “${String(item.title).slice(0, 160)}”. ${diffs.map((d) => d.en).join('; ')}. Title match ${Math.round(titleSimilarity * 100)}%.`,
    },
    assessment: different
      ? { ar: 'العنوان المسجّل تحت هذا المعرّف يختلف عن العنوان المكتوب في القائمة. إمّا أن المعرّف نُسخ من مرجع آخر، أو أن بيانات القائمة تخص مصدرًا مختلفًا.', en: 'The title registered under this DOI differs from the one written in the list. Either the DOI was copied from another reference, or the list entry belongs to a different source.' }
      : { ar: 'المؤلف والسنة متطابقان، فالأرجح أنه المقال نفسه. الفرق قد يكون أن السجل بلغة المقال الأصلية، أو نسخة ما قبل النشر، أو صياغة عنوان مختلفة، أو خطأ نسخ. يحتاج نظرة من المؤلف.', en: 'The author and year match, so it is most likely the same article. The difference may be that the record is in the article’s original language, a preprint version, different title wording, or a copying error. Needs the author’s review.' },
    action: { ar: 'افتح المعرّف وقارن بيانات المصدر الأصلي ببيانات القائمة، وصحّح ما يلزم. لا تغيّر المعرّف قبل التأكد.', en: 'Open the DOI, compare the source with the list entry, and correct what is needed. Do not change the DOI before checking.' },
  });
}

/** تشغيل كامل على قائمة المراجع، بالتسلسل مع مهلة بين الطلبات احترامًا لخدمة Crossref. */
export async function runReferenceCheck({ items, ms, fetchImpl = fetch, mailto = null, delayMs = 120, onProgress = null }) {
  const retrievedAt = new Date().toISOString().slice(0, 10);
  const findings = []; const results = [];
  const withDoi = items.filter((x) => x.doi);
  let n = 0;
  for (const item of withDoi) {
    const r = await crossrefLookup(item.doi, { fetchImpl, mailto });
    if (r.status === 'found') r.comparison = compareReference(item, r.record);
    results.push({ num: item.num, doi: item.doi, status: r.status, error: r.error || null, comparison: r.comparison || null, record: r.record || null });
    const f = referenceFinding(ms, item, r, retrievedAt);
    if (f) findings.push(f);
    n++;
    if (onProgress) onProgress(n, withDoi.length);
    if (delayMs) await new Promise((res) => setTimeout(res, delayMs));
  }
  const by = (s) => results.filter((r) => r.status === s).length;
  return {
    retrievedAt, source: CROSSREF_SOURCE, findings, results,
    summary: {
      total: items.length, checked: withDoi.length, withoutDoi: items.length - withDoi.length,
      found: by('found'), notFound: by('not_found'), unreachable: by('unreachable'),
      different: results.filter((r) => r.comparison?.verdict === 'different_work').length,
      partial: results.filter((r) => r.comparison?.verdict === 'partial').length,
    },
  };
}
