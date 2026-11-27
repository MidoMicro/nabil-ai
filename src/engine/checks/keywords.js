// فحص الكلمات المفتاحية: العثور على القائمة وعدّها، ثم مقارنتها بشرط المجلة إن وُجد.
import { makeFinding, evidence, OBLIGATION } from '../model.js';
import { describeLimit } from '../guidelines.js';

const LEAD = /^\s*(key\s*-?\s*words?|keywords|index terms|الكلمات\s+المفتاحية|كلمات\s+مفتاحية|الكلمات\s+الدالة)\s*[:：\-–—]?\s*/i;

export function splitKeywords(list) {
  return list
    .split(/[;,،؛·•|\n]+/)
    .map((s) => s.replace(/^[\s.\-–—]+|[\s.]+$/g, '').trim())
    .filter((s) => s.length > 0);
}

/** يبحث عن سطر الكلمات المفتاحية: فقرة تبدأ بالعنوان، أو عنوان مستقل تليه فقرة القائمة. */
export function findKeywords(map) {
  const paras = map.blocks.filter((b) => b.type === 'para');
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (!p.text) continue;
    const m = LEAD.exec(p.text);
    if (!m) continue;
    const rest = p.text.slice(m[0].length);
    if (rest.trim().length > 0) {
      return { found: true, unitId: p.id, start: m[0].length, listText: rest, items: splitKeywords(rest) };
    }
    // عنوان مستقل: القائمة في الفقرة التالية غير الفارغة
    const next = paras.slice(i + 1).find((q) => q.text);
    if (next && next.text.length < 400) {
      return { found: true, unitId: next.id, start: 0, listText: next.text, items: splitKeywords(next.text), headingUnitId: p.id };
    }
  }
  return { found: false };
}

const SCOPE_SEARCH = {
  ar: 'بحثت في جميع فقرات المخطوطة المقروءة (بما فيها مربعات النص) عن سطر يبدأ بـ Keywords أو «الكلمات المفتاحية» أو عنوان مستقل بهذا الاسم.',
  en: 'Searched all readable manuscript paragraphs (including text boxes) for a line starting with "Keywords"/«الكلمات المفتاحية» or a standalone heading with that name.',
};

/**
 * @param ms خريطة المخطوطة
 * @param guide { map, extraction } أو null
 */
export function checkKeywords(ms, guide, { articleType }) {
  const kw = findKeywords(ms);
  const info = { found: kw.found, count: kw.found ? kw.items.length : null, items: kw.items || [] };
  const findings = [];
  if (!guide) return { info, findings };

  const gmap = guide.map;
  const kwEv = kw.found ? evidence(ms, 'manuscript', kw.unitId, 0, null) : null;
  const countText = kw.found ? { ar: `عدد الكلمات المفتاحية في المخطوطة: ${kw.items.length}.`, en: `Keywords in manuscript: ${kw.items.length}.` } : null;
  const base = { key: 'journal:keywords_count', path: 'journal', category: { ar: 'الكلمات المفتاحية', en: 'Keywords' }, method: 'programmatic' };

  // 1) الدليل غير مقروء بالكامل
  if (gmap.fullyUnreadable) {
    findings.push(makeFinding({
      ...base, status: 'needs_verification', priority: 'medium',
      statusReason: { ar: 'تعذر قراءة نص دليل المؤلفين، فلا يمكن معرفة الحد المطلوب.', en: 'The author guidelines text could not be read, so the required limit is unknown.' },
      title: { ar: 'تعذر التحقق من حد الكلمات المفتاحية', en: 'Keyword limit could not be verified' },
      fact: countText || { ar: 'لم يُعثر على قائمة كلمات مفتاحية في المخطوطة.', en: 'No keyword list found in the manuscript.' },
      action: { ar: 'ارفع نسخة نصية من دليل المؤلفين (PDF غير ممسوح أو DOCX)، أو تحقق يدويًا من الحد المطلوب في الدليل.', en: 'Upload a text-based copy of the guidelines (non-scanned PDF or DOCX), or verify the limit manually.' },
      evidence: [kwEv],
      scope: { ar: `نطاق الدليل: ${gmap.fileName} (الإصدار ${gmap.version}) — لم يُستخرج نص من أي صفحة.`, en: `Guidelines scope: ${gmap.fileName} (v${gmap.version}) — no text extracted from any page.` },
      method: 'manual',
    }));
    return { info, findings };
  }

  const all = guide.extraction.requirements.filter((r) => r.key === 'keywords_count');
  const applicable = all.filter((r) => r.applicability.applies);
  const partial = gmap.unreadablePages?.length ? gmap.unreadablePages : null;

  // 2) لا يوجد شرط منطبق في الدليل المتاح
  if (!applicable.length) {
    const notForType = all.length > 0;
    const reasonAr = notForType
      ? 'ورد في الدليل شرط لعدد الكلمات المفتاحية لكنه خاص بنوع مقال آخر.'
      : 'لم يُذكر في الدليل المتاح شرط لعدد الكلمات المفتاحية.';
    const reasonEn = notForType
      ? 'The guidelines contain a keyword-count rule, but for a different article type.'
      : 'Not stated in the available guidelines.';
    findings.push(makeFinding({
      ...base,
      status: partial ? 'needs_verification' : 'not_applicable',
      priority: 'low',
      statusReason: partial
        ? { ar: `${reasonAr} لكن الصفحات (${partial.join('، ')}) تعذرت قراءتها، فلا يمكن الحكم بالغياب.`, en: `${reasonEn} However pages (${partial.join(', ')}) could not be read, so absence cannot be concluded.` }
        : { ar: reasonAr, en: reasonEn },
      title: { ar: 'حد الكلمات المفتاحية', en: 'Keyword limit' },
      fact: countText || { ar: 'لم يُعثر على قائمة كلمات مفتاحية في المخطوطة.', en: 'No keyword list found in the manuscript.' },
      evidence: [kwEv, ...all.map((r) => evidence(gmap, 'guidelines', r.source.unitId, gmap.units[r.source.unitId].text.indexOf(r.textOriginal), gmap.units[r.source.unitId].text.indexOf(r.textOriginal) + r.textOriginal.length, 0))],
      scope: { ar: `بحثت في كل الصفحات المقروءة من ${gmap.fileName} (الإصدار ${gmap.version}) عن عبارات الكلمات المفتاحية.`, en: `Searched all readable pages of ${gmap.fileName} (v${gmap.version}) for keyword statements.` },
    }));
    return { info, findings };
  }

  const reqEv = (r) => {
    const t = gmap.units[r.source.unitId].text;
    const s = t.indexOf(r.textOriginal);
    return evidence(gmap, 'guidelines', r.source.unitId, s, s + r.textOriginal.length, 0);
  };
  const sig = (r) => `${r.min}|${r.max}|${r.exact}`;
  const distinct = [...new Map(applicable.map((r) => [sig(r), r])).values()];

  // 3) تعارض بين بندين منطبقين
  if (distinct.length > 1) {
    findings.push(makeFinding({
      ...base, status: 'needs_verification', priority: 'medium',
      statusReason: { ar: 'الدليل يذكر حدين مختلفين لعدد الكلمات المفتاحية ينطبقان على هذا المشروع.', en: 'The guidelines state two different applicable keyword limits.' },
      title: { ar: 'تعارض في حد الكلمات المفتاحية داخل الدليل', en: 'Conflicting keyword limits in guidelines' },
      fact: countText,
      requirement: { texts: distinct.map((r) => ({ text: r.textOriginal, label: r.source.label, limit: { ar: describeLimit(r, 'ar'), en: describeLimit(r, 'en') } })) },
      action: { ar: 'راجع النصين وحدد البند المعتمد (أو استفسر من المجلة)، ثم أعد تشغيل الفحص.', en: 'Review both statements, confirm which applies (or ask the journal), then re-run.' },
      evidence: [kwEv, ...distinct.map(reqEv)],
      method: 'manual',
    }));
    return { info, findings };
  }

  const r = distinct[0];
  const requirement = {
    text: r.textOriginal, label: r.source.label, fileName: r.source.fileName, version: r.source.version,
    obligation: OBLIGATION[r.obligation], applicability: { ar: r.applicability.ar, en: r.applicability.en },
    limit: { ar: describeLimit(r, 'ar'), en: describeLimit(r, 'en') },
  };

  // 4) المخطوطة بلا قائمة كلمات مفتاحية
  if (!kw.found) {
    findings.push(makeFinding({
      ...base, status: 'needs_edit', priority: r.obligation === 'mandatory' ? 'high' : 'medium',
      title: { ar: 'لا توجد قائمة كلمات مفتاحية', en: 'No keyword list found' },
      fact: { ar: 'لم يُعثر على قائمة كلمات مفتاحية في المخطوطة.', en: 'No keyword list was found in the manuscript.' },
      requirement,
      action: { ar: `أضف قائمة كلمات مفتاحية (${describeLimit(r, 'ar')}) بعد الملخص.`, en: `Add a keyword list (${describeLimit(r, 'en')}) after the abstract.` },
      authorData: { ar: 'الكلمات المفتاحية التي يختارها المؤلف.', en: 'Keywords chosen by the author.' },
      evidence: [reqEv(r)],
      scope: SCOPE_SEARCH,
    }));
    return { info, findings };
  }

  const n = kw.items.length;
  let ok;
  let ambiguous = false;
  if (r.exact != null) { ok = n === r.exact; ambiguous = r.ambiguous && !ok; }
  else ok = (r.min == null || n >= r.min) && (r.max == null || n <= r.max);

  let status = ok ? 'compliant' : 'needs_edit';
  let action = null;
  if (ambiguous) {
    status = 'needs_verification';
    action = { ar: 'صياغة الدليل لا توضح هل الرقم حد أقصى أم عدد مطلوب بالضبط؛ تحقق من الدليل.', en: 'The wording does not make clear whether the number is a maximum or an exact count; verify.' };
  } else if (!ok) {
    if (r.max != null && n > r.max) action = { ar: `خفّض العدد إلى ${r.max} كلمات كحد أقصى.`, en: `Reduce to at most ${r.max} keywords.` };
    else if (r.min != null && n < r.min) action = { ar: `زد العدد إلى ${r.min} كلمات على الأقل.`, en: `Increase to at least ${r.min} keywords.` };
    else action = { ar: `اضبط العدد ليكون ${describeLimit(r, 'ar')}.`, en: `Adjust the count to ${describeLimit(r, 'en')}.` };
  }
  findings.push(makeFinding({
    ...base, status,
    priority: ok ? 'low' : (r.obligation === 'mandatory' ? 'high' : 'medium'),
    statusReason: ambiguous ? { ar: 'صياغة الشرط غير حاسمة.', en: 'Ambiguous requirement wording.' } : null,
    title: ok
      ? { ar: 'عدد الكلمات المفتاحية ضمن الحد', en: 'Keyword count within limit' }
      : { ar: 'عدد الكلمات المفتاحية خارج الحد المطلوب', en: 'Keyword count outside the required limit' },
    fact: { ar: `${countText.ar} الحد في الدليل: ${describeLimit(r, 'ar')}.`, en: `${countText.en} Guideline limit: ${describeLimit(r, 'en')}.` },
    requirement,
    action,
    evidence: [kwEv, reqEv(r)],
    fix: !ok && !ambiguous ? {
      type: 'keywords', unitId: kw.unitId, listText: kw.listText.trim(), items: kw.items, min: r.min, max: r.max ?? r.exact,
      sep: /;/.test(kw.listText) ? '; ' : /؛/.test(kw.listText) ? '؛ ' : /،/.test(kw.listText) ? '، ' : ', ',
    } : null,
  }));
  return { info, findings };
}
