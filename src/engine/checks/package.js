// المرحلة 5: فحص حزمة التقديم.
// يقارن الملفات المرفوعة بقائمة المطلوب، ويفحص اتساق العنوان والمؤلفين، ويبحث عن بيانات
// التعريف في نسخة التحكيم المعمّاة. كل فحص يذكر نطاقه؛ وغياب الدليل ينتج «يحتاج تحققًا»
// لا «مطابق»، لأن ما لا يقرؤه القارئ لا يعني غيابه عن الملف.
import { makeFinding, evidence } from '../model.js';
import { normalizeName, normalizeTitle, splitAuthors } from '../../readers/front.js';

const CAT = { ar: 'حزمة التقديم', en: 'Submission package' };
const CAT_ID = { ar: 'اتساق بيانات الهوية', en: 'Identity data consistency' };
const CAT_BLIND = { ar: 'التعمية', en: 'Blinding' };

/** الملفات التي تطلبها أغلب المجلات. ليست شرط مجلة ما لم يرد في دليلها. */
export const BASELINE_FILES = [
  { role: 'manuscript', ar: 'ملف المخطوطة', en: 'Manuscript file', required: true },
  { role: 'titlePage', ar: 'صفحة العنوان', en: 'Title page', required: true },
  { role: 'coverLetter', ar: 'خطاب التغطية', en: 'Cover letter', required: true },
  { role: 'blinded', ar: 'نسخة التحكيم المعمّاة', en: 'Blinded review copy', required: false },
  { role: 'supplementary', ar: 'الملفات التكميلية', en: 'Supplementary files', required: false },
];

/**
 * قائمة الملفات المطلوبة: من دليل المجلة إن ذُكرت فيه، وإلا من القائمة الأساسية مع
 * بيان صريح أن المصدر ليس الدليل.
 */
export function checkRequiredFiles(present, { guidelineFiles = null, doubleBlind = false, lang } = {}) {
  const findings = [];
  const fromGuide = Array.isArray(guidelineFiles) && guidelineFiles.length ? guidelineFiles : null;
  const list = fromGuide || BASELINE_FILES.map((f) => ({ ...f, required: f.required || (doubleBlind && f.role === 'blinded') }));
  const scope = {
    ar: fromGuide
      ? 'القائمة مستخرجة من دليل المؤلفين المرفوع.'
      : 'لم يُستخرج من الدليل المتاح قائمة ملفات صريحة، فالقائمة المعروضة قائمة شائعة لا شرط مجلة. راجع بوابة المجلة.',
    en: fromGuide
      ? 'List extracted from the uploaded author guidelines.'
      : 'No explicit file list was extracted from the available guidelines; the list shown is a common baseline, not a journal requirement. Check the journal portal.',
  };
  for (const f of list) {
    const have = present.includes(f.role);
    if (have) continue;
    findings.push(makeFinding({
      key: `package:file_missing:${f.role}`, path: 'package', category: CAT,
      status: f.required ? 'needs_edit' : 'recommendation',
      priority: f.required ? 'high' : 'low',
      title: { ar: `${f.ar}: لم يُرفع في المشروع`, en: `${f.en}: not uploaded to the project` },
      fact: {
        ar: `لا يوجد ملف بدور «${f.ar}» في هذا المشروع.`,
        en: `No file with the role "${f.en}" exists in this project.`,
      },
      assessment: fromGuide
        ? { ar: 'الدليل المرفوع يذكر هذا الملف ضمن ملفات التقديم.', en: 'The uploaded guidelines list this file among the submission files.' }
        : { ar: 'أغلب المجلات تطلبه، لكن لم يرد في الدليل المتاح. القرار يعود إلى تعليمات المجلة.', en: 'Most journals ask for it, but it is not in the available guidelines. The journal’s own instructions decide.' },
      action: { ar: 'ارفعه في المشروع إن كان موجودًا، أو جهّزه قبل التقديم.', en: 'Upload it to the project if it exists, or prepare it before submission.' },
      scope,
    }));
  }
  return { info: { checked: list.length, present: present.length, fromGuide: !!fromGuide }, findings };
}

/** اتساق عنوان البحث بين المخطوطة وصفحة العنوان. */
export function checkTitle(ms, tp) {
  if (!ms?.front?.title || !tp?.front?.title) {
    return [makeFinding({
      key: 'package:title_unreadable', path: 'package', category: CAT_ID,
      status: 'needs_verification', priority: 'medium',
      title: { ar: 'تعذّر استخراج العنوان من أحد الملفين', en: 'Could not extract the title from one of the two files' },
      fact: {
        ar: `العنوان المستخرج من المخطوطة: ${ms?.front?.title ? `«${ms.front.title}»` : '—'}. من صفحة العنوان: ${tp?.front?.title ? `«${tp.front.title}»` : '—'}.`,
        en: `Title read from the manuscript: ${ms?.front?.title ? `"${ms.front.title}"` : '—'}. From the title page: ${tp?.front?.title ? `"${tp.front.title}"` : '—'}.`,
      },
      assessment: { ar: 'لا يمكن الحكم على التطابق دون قراءة العنوانين.', en: 'Consistency cannot be judged without reading both titles.' },
      action: { ar: 'قارن العنوانين يدويًا.', en: 'Compare the two titles manually.' },
      scope: scopeFront(ms, tp),
    })];
  }
  if (normalizeTitle(ms.front.title) === normalizeTitle(tp.front.title)) return [];
  return [makeFinding({
    key: 'package:title_mismatch', path: 'package', category: CAT_ID,
    status: 'needs_edit', priority: 'high',
    title: { ar: 'عنوان البحث يختلف بين المخطوطة وصفحة العنوان', en: 'The title differs between the manuscript and the title page' },
    fact: {
      ar: `المخطوطة: «${ms.front.title}». صفحة العنوان: «${tp.front.title}».`,
      en: `Manuscript: "${ms.front.title}". Title page: "${tp.front.title}".`,
    },
    assessment: { ar: 'اختلاف العنوان بين ملفي التقديم سبب شائع لإرجاع الحزمة من هيئة التحرير.', en: 'A title that differs between submission files is a common reason for an editorial-office return.' },
    action: { ar: 'وحّد العنوان في الملفين. تحديد الصيغة الصحيحة قرار المؤلف.', en: 'Make the title identical in both files. Choosing the correct wording is the author’s decision.' },
    evidence: [evidence(ms, 'manuscript', ms.front.titleUnitId), evidence(tp, 'titlePage', tp.front.titleUnitId)],
    scope: scopeFront(ms, tp),
  })];
}

function scopeFront(ms, tp) {
  return {
    ar: `قُرئت أول ${ms?.front?.scanned ?? 0} فقرة من المخطوطة و${tp?.front?.scanned ?? 0} فقرة من صفحة العنوان قبل أول عنوان قسم. استخراج العنوان والأسماء تقديري بحكم تنوع القوالب؛ راجع النتيجة قبل الاعتماد.`,
    en: `Read the first ${ms?.front?.scanned ?? 0} paragraph(s) of the manuscript and ${tp?.front?.scanned ?? 0} of the title page, up to the first section heading. Title and name extraction is heuristic because templates vary; verify before acting.`,
  };
}

/** اتساق أسماء المؤلفين وترتيبهم بين المخطوطة وصفحة العنوان. */
export function checkAuthors(ms, tp) {
  const a = ms?.front?.authors || [];
  const b = tp?.front?.authors || [];
  const scope = scopeFront(ms, tp);
  if (!a.length || !b.length) {
    return [makeFinding({
      key: 'package:authors_unreadable', path: 'package', category: CAT_ID,
      status: 'needs_verification', priority: 'medium',
      title: { ar: 'تعذّر استخراج قائمة المؤلفين من أحد الملفين', en: 'Could not extract the author list from one of the two files' },
      fact: {
        ar: `أسماء قُرئت من المخطوطة: ${a.length}. من صفحة العنوان: ${b.length}.`,
        en: `Names read from the manuscript: ${a.length}. From the title page: ${b.length}.`,
      },
      assessment: { ar: 'قد تكون الأسماء داخل جدول أو مربع نص أو صورة، أو بتنسيق لا يتعرف عليه القارئ.', en: 'Names may sit in a table, a text box or an image, or in a layout the reader does not recognise.' },
      action: { ar: 'قارن قائمة المؤلفين وترتيبها يدويًا.', en: 'Compare the author list and its order manually.' },
      scope,
    })];
  }
  const na = a.map(normalizeName); const nb = b.map(normalizeName);
  if (na.join('|') === nb.join('|')) return [];
  const onlyMs = a.filter((x, i) => !nb.includes(na[i]));
  const onlyTp = b.filter((x, i) => !na.includes(nb[i]));
  const sameSet = !onlyMs.length && !onlyTp.length;
  return [makeFinding({
    key: sameFlag(sameSet), path: 'package', category: CAT_ID,
    status: 'needs_edit', priority: 'high',
    title: sameSet
      ? { ar: 'ترتيب المؤلفين يختلف بين المخطوطة وصفحة العنوان', en: 'Author order differs between the manuscript and the title page' }
      : { ar: 'قائمة المؤلفين تختلف بين المخطوطة وصفحة العنوان', en: 'The author list differs between the manuscript and the title page' },
    fact: {
      ar: `المخطوطة (${a.length}): ${a.join('، ')}. صفحة العنوان (${b.length}): ${b.join('، ')}.`,
      en: `Manuscript (${a.length}): ${a.join(', ')}. Title page (${b.length}): ${b.join(', ')}.`,
    },
    assessment: sameSet
      ? { ar: 'الأسماء نفسها بترتيب مختلف. ترتيب التأليف بيان يخص المؤلفين ولا يُعدَّل تلقائيًا.', en: 'The same names in a different order. Authorship order is the authors’ own statement and is never changed automatically.' }
      : { ar: `أسماء في المخطوطة وحدها: ${onlyMs.join('، ') || '—'}. في صفحة العنوان وحدها: ${onlyTp.join('، ') || '—'}.`, en: `Only in the manuscript: ${onlyMs.join(', ') || '—'}. Only on the title page: ${onlyTp.join(', ') || '—'}.` },
    action: { ar: 'راجع القائمة والترتيب مع جميع المؤلفين قبل التقديم.', en: 'Review the list and order with all authors before submitting.' },
    authorData: { ar: 'أي القائمتين هي المعتمدة؟ لا يُغيَّر اسم مؤلف أو ترتيبه إلا بقرارك.', en: 'Which list is authoritative? No author name or order is changed without your decision.' },
    evidence: [evidence(ms, 'manuscript', ms.front.authorsUnitId), evidence(tp, 'titlePage', tp.front.authorsUnitId)],
    scope,
  })];
}
const sameFlag = (sameSet) => (sameSet ? 'package:author_order_mismatch' : 'package:author_list_mismatch');

/**
 * فحص التعمية في نسخة التحكيم. النطاق: نص الفقرات المقروءة وخصائص المستند.
 * لا يشمل الترويسة والتذييل والصور والتعليقات.
 */
export function checkBlinding(blinded, { names = [], affiliations = [] } = {}) {
  const findings = [];
  if (!blinded) return findings;
  const scope = {
    ar: 'فُحص نص الفقرات المقروءة وخصائص المستند (المنشئ وآخر معدّل والعنوان والجهة). الترويسة والتذييل والصور وتعليقات Word غير مشمولة.',
    en: 'Scanned the readable paragraph text and the document properties (creator, last modified by, title, company). Headers, footers, images and Word comments are not covered.',
  };
  const props = blinded.docProps || {};
  const hits = Object.entries({ creator: props.creator, lastModifiedBy: props.lastModifiedBy, company: props.company, manager: props.manager })
    .filter(([, v]) => v && v.trim());
  if (hits.length) {
    findings.push(makeFinding({
      key: 'package:blind_docprops', path: 'package', category: CAT_BLIND,
      status: 'needs_edit', priority: 'high',
      title: { ar: 'خصائص الملف تحمل بيانات تعريف في نسخة التحكيم', en: 'The review copy’s document properties carry identifying data' },
      fact: {
        ar: hits.map(([k, v]) => `${k}: «${v}»`).join('، '),
        en: hits.map(([k, v]) => `${k}: "${v}"`).join(', '),
      },
      assessment: { ar: 'هذه البيانات تظهر للمحكّم في خصائص الملف حتى لو حُذفت الأسماء من النص.', en: 'A reviewer can read these in the file properties even when names are removed from the text.' },
      action: { ar: 'امسح خصائص المستند من Word: ملف ← معلومات ← البحث عن مشكلات ← فحص المستند.', en: 'Clear the document properties in Word: File → Info → Check for Issues → Inspect Document.' },
      scope,
    }));
  }
  const text = Object.values(blinded.units || {}).map((u) => u.text).join('\n');
  const low = normalizeName(text);
  const found = names.filter((n) => n && normalizeName(n).split(' ').filter((w) => w.length > 2).length >= 2 && low.includes(normalizeName(n)));
  if (found.length) {
    findings.push(makeFinding({
      key: 'package:blind_names', path: 'package', category: CAT_BLIND,
      status: 'needs_edit', priority: 'high',
      title: { ar: 'أسماء المؤلفين ما زالت في نص نسخة التحكيم', en: 'Author names still appear in the review copy’s text' },
      fact: { ar: `الأسماء الموجودة: ${found.join('، ')}.`, en: `Names found: ${found.join(', ')}.` },
      assessment: { ar: 'التحكيم مزدوج التعمية يسقط إذا تعرّف المحكّم على المؤلفين.', en: 'Double-blind review fails if the reviewer can identify the authors.' },
      action: { ar: 'احذف الأسماء من نسخة التحكيم واحتفظ بها في صفحة العنوان.', en: 'Remove the names from the review copy and keep them on the title page.' },
      scope,
    }));
  }
  const affHits = affiliations.filter((a) => a && a.length > 12 && low.includes(normalizeName(a)));
  if (affHits.length) {
    findings.push(makeFinding({
      key: 'package:blind_affiliations', path: 'package', category: CAT_BLIND,
      status: 'needs_edit', priority: 'high',
      title: { ar: 'بيانات الانتماء ما زالت في نص نسخة التحكيم', en: 'Affiliation details still appear in the review copy’s text' },
      fact: { ar: `${affHits.length} سطر انتماء مطابق، أولها: «${affHits[0].slice(0, 120)}».`, en: `${affHits.length} matching affiliation line(s); the first is: "${affHits[0].slice(0, 120)}".` },
      assessment: { ar: 'الانتماء وحده كافٍ غالبًا للتعرف على الفريق.', en: 'An affiliation alone is often enough to identify the group.' },
      action: { ar: 'احذف أسطر الانتماء من نسخة التحكيم.', en: 'Remove the affiliation lines from the review copy.' },
      scope,
    }));
  }
  const emails = [...new Set(Object.values(blinded.units || {}).flatMap((u) => u.text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []))];
  const orcids = [...new Set(Object.values(blinded.units || {}).flatMap((u) => u.text.match(/\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g) || []))];
  if (emails.length || orcids.length) {
    findings.push(makeFinding({
      key: 'package:blind_contacts', path: 'package', category: CAT_BLIND,
      status: 'needs_edit', priority: 'high',
      title: { ar: 'بريد إلكتروني أو معرّف ORCID في نسخة التحكيم', en: 'An email address or ORCID appears in the review copy' },
      fact: { ar: `${emails.length} بريدًا و${orcids.length} معرّف ORCID.`, en: `${emails.length} email address(es) and ${orcids.length} ORCID(s).` },
      assessment: { ar: 'كلاهما يكشف هوية المؤلف مباشرة.', en: 'Either identifies an author directly.' },
      action: { ar: 'احذفهما من نسخة التحكيم.', en: 'Remove both from the review copy.' },
      scope,
    }));
  }
  const ackSections = new Set(['acknowledgements', 'funding']);
  const ack = Object.values(blinded.units || {}).filter((u) => ackSections.has(u.section));
  if (ack.length) {
    findings.push(makeFinding({
      key: 'package:blind_acknowledgements', path: 'package', category: CAT_BLIND,
      status: 'needs_verification', priority: 'medium',
      title: { ar: 'قسم الشكر أو التمويل موجود في نسخة التحكيم', en: 'An acknowledgements or funding section is present in the review copy' },
      fact: { ar: `عدد الفقرات في هذه الأقسام: ${ack.length}.`, en: `Paragraphs in those sections: ${ack.length}.` },
      assessment: { ar: 'كثير من المجلات تطلب نقل الشكر والتمويل إلى صفحة العنوان في التحكيم المعمّى، وبعضها يسمح ببقائه. راجع دليل المجلة.', en: 'Many journals ask for acknowledgements and funding to move to the title page in a blinded submission; some allow them to stay. Check the journal’s guidelines.' },
      action: { ar: 'تحقق مما يطلبه دليل المجلة لهذين القسمين في نسخة التحكيم.', en: 'Check what the journal’s guidelines require for these two sections in the review copy.' },
      evidence: [evidence(blinded, 'blinded', ack[0].id)],
      scope,
    }));
  }
  if (!findings.length) {
    findings.push(makeFinding({
      key: 'package:blind_clean', path: 'package', category: CAT_BLIND,
      status: 'needs_verification', priority: 'low',
      title: { ar: 'لم تظهر بيانات تعريف في النطاق المفحوص من نسخة التحكيم', en: 'No identifying data appeared within the scanned scope of the review copy' },
      fact: { ar: 'لم يُعثر على اسم مؤلف أو انتماء أو بريد أو ORCID أو خصائص مستند داخل النطاق المذكور.', en: 'No author name, affiliation, email, ORCID or document property was found within the scope stated.' },
      assessment: { ar: 'هذه نتيجة نطاق لا شهادة تعمية: الترويسة والتذييل والصور وتعليقات Word خارج الفحص، وقد يتعرف المحكّم على الفريق من الاستشهاد الذاتي أو وصف الموقع.', en: 'This is a scope result, not a certificate: headers, footers, images and Word comments are outside the check, and a reviewer may still identify the team from self-citation or site description.' },
      action: { ar: 'راجع الاستشهاد الذاتي («في دراستنا السابقة») ووصف موقع الدراسة بنفسك.', en: 'Review self-citations ("in our previous study") and the study-site description yourself.' },
      scope,
    }));
  }
  return findings;
}

/** يجمع أسماء المؤلفين والانتماءات من صفحة العنوان أو من المخطوطة عند غيابها. */
export function identityFrom(titlePage, manuscript) {
  const src = titlePage?.front?.authors?.length ? titlePage : manuscript;
  return {
    names: src?.front?.authors || [],
    affiliations: [...(titlePage?.front?.affiliations || []), ...(manuscript?.front?.affiliations || [])],
    source: src === titlePage ? 'titlePage' : 'manuscript',
  };
}

export { splitAuthors };
