// استخراج بيانات كل مرجع من نص القائمة: DOI والسنة والعنوان والدورية وأول مؤلف.
// الاستخراج نصي بحت ولا يتصل بأي خدمة. ما لا يُستخرج يبقى null ولا يُخمَّن.
import { readReferences, referenceTitle } from './citation-match.js';

// الأقواس جزء مشروع من معرّفات Elsevier مثل 10.1016/S1473-3099(24)00604-7،
// فلا تُقطع عندها؛ تُنظَّف الأقواس غير المتوازنة في النهاية بدل ذلك.
const DOI_RE = /\b10\.\d{4,9}\/[^\s"'<>,;\]]+/i;
const YEAR_RE = /\((\d{4})[a-z]?\)|\b(19|20)\d{2}\b/;

/** ينظّف DOI من علامات الترقيم في نهايته ومن كسر الأسطر بشرطة. */
export function cleanDoi(raw) {
  if (!raw) return null;
  let d = String(raw).replace(/\s+/g, '').replace(/[.,;:\]]+$/, '');
  // أزل أقواس الإغلاق الزائدة فقط (غير المتوازنة)
  while (d.endsWith(')') && (d.match(/\)/g) || []).length > (d.match(/\(/g) || []).length) d = d.slice(0, -1);
  d = d.replace(/[.,;:]+$/, '');
  return d.length >= 8 ? d.toLowerCase() : null;
}

export function parseReferenceEntry(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const doiM = t.replace(/https?:\/\/(?:dx\.)?doi\.org\//i, '').match(DOI_RE);
  const doi = cleanDoi(doiM?.[0]);
  const ym = t.match(YEAR_RE);
  const year = ym ? Number(ym[1] || ym[0]) : null;
  const title = referenceTitle(t);
  // الدورية: ما بين نهاية العنوان وأول رقم مجلد، تقديريًا
  const afterTitle = title && t.includes(title) ? t.slice(t.indexOf(title) + title.length) : t;
  const jm = afterTitle.match(/^[.,\s]*([A-Z][A-Za-z&.\s:'-]{3,80}?)\s*[,.]\s*\d/);
  const journal = jm ? jm[1].replace(/\s+/g, ' ').trim() : null;
  const am = t.match(/^\s*([A-Z][A-Za-z'’\-]{1,30})\s*,/);
  const firstAuthor = am ? am[1] : null;
  return { doi, year, title, journal, firstAuthor, raw: t };
}

/** بيانات كل مرجع في القائمة، مرقّمة. */
export function readReferenceData(ms) {
  const { refs, explicitNumbering } = readReferences(ms);
  const items = [];
  for (const [num, r] of refs) items.push({ num, unitId: r.unitId, ...parseReferenceEntry(r.text) });
  const withDoi = items.filter((x) => x.doi).length;
  return { items, info: { references: items.length, withDoi, withoutDoi: items.length - withDoi, explicitNumbering } };
}
