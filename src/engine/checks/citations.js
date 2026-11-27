// الاستشهادات الرقمية مقابل قائمة المراجع: الإحالة بلا مرجع، المرجع بلا إحالة، وترتيب أول ظهور.
import { makeFinding, evidence } from '../model.js';
import { normalizeDigits } from '../../core/text.js';

const BRACKET = /\[(\s*\d{1,3}(?:\s*(?:[-–—]|,|،)\s*\d{1,3})*\s*)\]/g;
const AUTHOR_YEAR = /\(\s*[A-Z][A-Za-z'’-]+(?:\s+et al\.?|\s+(?:and|&)\s+[A-Z][A-Za-z'’-]+)?,?\s+(?:19|20)\d{2}[a-z]?(?:\s*[;,]\s*[A-Z][^)]{0,60})?\)/g;
const LEAD_NUM = /^\s*\[?(\d{1,3})[\].)]\s+/;

function expand(spec) {
  const nums = [];
  for (const part of normalizeDigits(spec).split(/[,،]/)) {
    const m = /^\s*(\d{1,3})\s*(?:[-–—]\s*(\d{1,3}))?\s*$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (b < a || b - a > 50) return null;
    for (let i = a; i <= b; i++) nums.push(i);
  }
  return nums;
}

export function parseReferenceList(ms) {
  // فقرات لا تُعدّ مراجع رغم وقوعها في قسم المراجع: إخلاء مسؤولية الناشر وملاحظاته (قوالب MDPI وغيرها)
  const NOT_A_REFERENCE = /^\s*(?:disclaimer|publisher(?:'|’)?s?\s+note|publisher(?:'|’)?s?\s+disclaimer|note\s+from\s+the\s+publisher|إخلاء\s+مسؤولية|ملاحظة\s+الناشر)\b/i;
  const refs = ms.blocks.filter((b) => b.type === 'para' && b.section === 'references' && b.text && !b.isHeading && !NOT_A_REFERENCE.test(b.text));
  const list = [];
  let auto = 0;
  for (const p of refs) {
    const m = LEAD_NUM.exec(normalizeDigits(p.text));
    if (m) list.push({ num: Number(m[1]), unitId: p.id, numbering: 'explicit' });
    else if (p.numbered) list.push({ num: ++auto, unitId: p.id, numbering: 'auto' });
    else list.push({ num: list.length + 1, unitId: p.id, numbering: 'inferred' });
  }
  return list;
}

export function collectCitations(ms) {
  const cites = [];
  let authorYear = 0;
  let order = 0;
  for (const b of ms.blocks) {
    if (b.type !== 'para' || !b.text || b.section === 'references') continue;
    const t = normalizeDigits(b.text);
    BRACKET.lastIndex = 0;
    let m;
    while ((m = BRACKET.exec(t))) {
      const nums = expand(m[1]);
      if (nums) for (const n of nums) cites.push({ num: n, unitId: b.id, start: m.index, end: m.index + m[0].length, order: order++ });
    }
    // أرقام مرفوعة (superscript)
    let from = 0;
    for (const sup of b.supTexts || []) {
      const st = normalizeDigits(sup).trim();
      if (!/^\d{1,3}(?:\s*[-–—,،]\s*\d{1,3})*$/.test(st)) continue;
      const idx = t.indexOf(st, from);
      if (idx < 0) continue;
      from = idx + st.length;
      const nums = expand(st);
      if (nums) for (const n of nums) cites.push({ num: n, unitId: b.id, start: idx, end: idx + st.length, order: order++, sup: true });
    }
    AUTHOR_YEAR.lastIndex = 0;
    authorYear += (t.match(AUTHOR_YEAR) || []).length;
  }
  cites.sort((a, b) => a.order - b.order);
  return { cites, authorYear };
}

export function checkCitations(ms) {
  const findings = [];
  const refs = parseReferenceList(ms);
  const { cites, authorYear } = collectCitations(ms);
  const info = { references: refs.length, citations: cites.length, authorYear, style: null };
  const cat = { ar: 'الاستشهادات والمراجع', en: 'Citations and references' };

  if (!cites.length && authorYear > 0) {
    info.style = 'author-year';
    return { info, findings, limitation: { code: 'author_year', ar: `يبدو أن المخطوطة تستخدم نمط مؤلف-سنة (${authorYear} إحالة). مطابقة هذا النمط بقائمة المراجع غير مدعومة بعد؛ لم يُفحص.`, en: `Author–year citation style detected (${authorYear}); matching it to the reference list is not supported yet.` } };
  }
  info.style = cites.length ? 'numeric' : 'unknown';

  if (!refs.length) {
    if (cites.length) findings.push(makeFinding({
      key: 'review:refs_missing', path: 'review', category: cat, status: 'needs_verification', priority: 'high',
      title: { ar: 'توجد إحالات رقمية ولم يُعثر على قائمة مراجع', en: 'Numeric citations found but no reference list' },
      fact: { ar: `عدد الإحالات الرقمية: ${cites.length}، ولم يُتعرف على قسم «References/المراجع».`, en: `${cites.length} numeric citations, but no "References" section was recognised.` },
      action: { ar: 'تأكد من وجود قسم المراجع بعنوان واضح، أو ارفع ملف المراجع إن كان منفصلًا.', en: 'Ensure a clearly titled reference section exists.' },
      evidence: [evidence(ms, 'manuscript', cites[0].unitId, cites[0].start, cites[0].end, 60)],
      scope: { ar: 'بحثت عن عنوان References/Bibliography/المراجع في كل المستند.', en: 'Searched the whole document for a References heading.' },
    }));
    return { info, findings };
  }

  if (!cites.length) {
    findings.push(makeFinding({
      key: 'review:citations_unrecognised', path: 'review', category: cat, status: 'needs_verification', priority: 'medium',
      title: { ar: 'لم يُتعرف على نمط الإحالات في النص', en: 'Citation style not recognised' },
      fact: { ar: `قائمة المراجع فيها ${refs.length} مرجعًا، ولم تُكتشف إحالات رقمية بين أقواس [ ] أو أرقام مرفوعة، ولا إحالات مؤلف-سنة.`, en: `The list has ${refs.length} reference(s), but no [n], superscript or author–year citations were detected.` },
      assessment: { ar: 'قد تكون الإحالات بأقواس عادية (1) أو داخل حقول برنامج مراجع لم تُحدَّث، أو غير موجودة.', en: 'Citations may use (1), be inside un-updated fields, or be missing.' },
      action: { ar: 'تحقق يدويًا من وجود الإحالات ونمطها.', en: 'Verify citations manually.' },
      evidence: [evidence(ms, 'manuscript', refs[0].unitId, 0, null)],
      scope: { ar: 'بحثت في كل الفقرات عدا قائمة المراجع.', en: 'Searched all paragraphs except the reference list.' },
      method: 'manual',
    }));
    return { info, findings };
  }

  const nums = new Set(refs.map((r) => r.num));
  const maxRef = Math.max(...nums);
  const cited = new Set(cites.map((c) => c.num));

  // إحالة بلا مرجع
  for (const n of [...cited].sort((a, b) => a - b)) {
    if (nums.has(n)) continue;
    const c = cites.find((x) => x.num === n);
    findings.push(makeFinding({
      key: `review:citation_no_ref:${n}`, path: 'review', category: cat, status: 'needs_edit', priority: 'high',
      title: { ar: `الإحالة رقم ${n} لا يقابلها مرجع`, en: `Citation ${n} has no matching reference` },
      fact: { ar: `النص يحيل إلى المرجع ${n}، وقائمة المراجع تحتوي ${refs.length} مرجعًا (أعلى رقم ${maxRef}).`, en: `The text cites reference ${n}; the list has ${refs.length} entries (highest ${maxRef}).` },
      action: { ar: 'أضف المرجع الناقص إلى القائمة أو صحح رقم الإحالة. لا يُضاف مرجع دون التحقق من أنه يدعم الجملة.', en: 'Add the missing reference or correct the number. Never add a reference without checking it supports the claim.' },
      authorData: { ar: 'بيانات المرجع المقصود.', en: 'Details of the intended reference.' },
      evidence: [evidence(ms, 'manuscript', c.unitId, c.start, c.end, 70)],
    }));
  }
  // مرجع بلا إحالة
  for (const r of refs) {
    if (cited.has(r.num)) continue;
    findings.push(makeFinding({
      key: `review:ref_not_cited:${r.num}`, path: 'review', category: cat, status: 'needs_edit', priority: 'medium',
      title: { ar: `المرجع رقم ${r.num} غير مستشهد به في النص`, en: `Reference ${r.num} is never cited` },
      fact: { ar: `لم يُعثر على إحالة للمرجع ${r.num} في النص.`, en: `No in-text citation of reference ${r.num} was found.` },
      action: { ar: 'استشهد به في موضعه أو احذفه من القائمة بعد مراجعته.', en: 'Cite it where relevant or remove it after review.' },
      evidence: [evidence(ms, 'manuscript', r.unitId, 0, null)],
      scope: { ar: `بحثت عن الإحالات بين أقواس مربعة والأرقام المرفوعة في كل الفقرات. ${r.numbering === 'inferred' ? 'رقم المرجع مستنتج من ترتيبه في القائمة.' : ''}`, en: `Searched bracketed and superscript citations in all paragraphs. ${r.numbering === 'inferred' ? 'Reference number inferred from list position.' : ''}` },
    }));
  }
  // ترتيب أول ظهور
  const first = [];
  for (const c of cites) if (!first.find((x) => x.num === c.num)) first.push(c);
  let expected = 1;
  for (const c of first) {
    if (c.num === expected) { expected++; continue; }
    if (c.num > expected) {
      findings.push(makeFinding({
        key: `review:citation_order:${c.num}`, path: 'review', category: cat, status: 'recommendation', priority: 'low',
        title: { ar: 'ترتيب أول ظهور للمراجع غير متسلسل', en: 'References not cited in order of first appearance' },
        fact: { ar: `أول إحالة جديدة في هذا الموضع هي ${c.num}، والمتوقع ${expected} في نمط الترقيم حسب الظهور (مثل Vancouver).`, en: `The next new citation here is ${c.num}; ${expected} was expected under order-of-appearance numbering (e.g. Vancouver).` },
        assessment: { ar: 'يلزم هذا فقط إذا كان نمط المجلة يرقّم حسب أول ظهور.', en: 'Only required if the journal numbers by first appearance.' },
        action: { ar: 'أعد ترقيم القائمة والإحالات معًا بعد التحقق من نمط المجلة.', en: 'Renumber list and citations together after checking the style.' },
        evidence: [evidence(ms, 'manuscript', c.unitId, c.start, c.end, 70)],
      }));
      break;
    }
  }
  return { info, findings };
}
