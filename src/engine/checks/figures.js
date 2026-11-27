// فحص الأشكال والجداول: الإحالات داخل النص مقابل التسميات (Captions)، وترتيب أول ظهور.
import { makeFinding, evidence } from '../model.js';
import { normalizeDigits, iso } from '../../core/text.js';

const KINDS = {
  figure: {
    label: { ar: 'الشكل', en: 'Figure' },
    // إحالات نصية: Figure 1, Fig. 2A, Figs. 1–3, Figures 1 and 2, الشكل 1، شكل (2)، الشكل رقم 3
    refEn: /\b(?:Fig(?:ure)?s?\.?)\s*(\d{1,3})[A-Za-z]?(?:\s*(?:-|–|—|to)\s*(\d{1,3})[A-Za-z]?)?((?:\s*(?:,|and|&)\s*\d{1,3}[A-Za-z]?)*)/g,
    refAr: /(?:الأشكال|الشكلين|الشكل|شكل)\s*(?:رقم\s*)?\(?\s*(\d{1,3})\s*\)?(?:\s*(?:-|–|—|إلى|الى)\s*\(?(\d{1,3})\)?)?((?:\s*(?:،|,|و)\s*\(?\d{1,3}\)?)*)/g,
    capEn: /^\s*(?:Supplementary\s+)?Fig(?:ure)?\.?\s*(S?\d{1,3})[A-Za-z]?\s*(?:[.:|\-–—]|\s{1,3}(?=[A-Z(]))/,
    capAr: /^\s*(?:الشكل|شكل)\s*(?:رقم\s*)?\(?\s*(\d{1,3})\s*\)?\s*[:.\-–—]/,
  },
  table: {
    label: { ar: 'الجدول', en: 'Table' },
    refEn: /\bTables?\s*(\d{1,3})(?:\s*(?:-|–|—|to)\s*(\d{1,3}))?((?:\s*(?:,|and|&)\s*\d{1,3})*)/g,
    refAr: /(?:الجداول|الجدولين|الجدول|جدول)\s*(?:رقم\s*)?\(?\s*(\d{1,3})\s*\)?(?:\s*(?:-|–|—|إلى|الى)\s*\(?(\d{1,3})\)?)?((?:\s*(?:،|,|و)\s*\(?\d{1,3}\)?)*)/g,
    capEn: /^\s*(?:Supplementary\s+)?Table\s*(S?\d{1,3})\s*(?:[.:|\-–—]|\s{1,3}(?=[A-Z(]))/,
    capAr: /^\s*(?:الجدول|جدول)\s*(?:رقم\s*)?\(?\s*(\d{1,3})\s*\)?\s*[:.\-–—]/,
  },
};

/** هل الفقرة تسمية شكل أو جدول؟ يعيد {kind, num} أو null. */
export function captionOf(text) {
  const t = normalizeDigits(text || '');
  for (const kind of ['figure', 'table']) {
    const K = KINDS[kind];
    const m = K.capEn.exec(t) || K.capAr.exec(t);
    if (m) return { kind, num: m[1] };
  }
  return null;
}

function expandNums(first, rangeEnd, list) {
  const a = Number(first);
  const nums = [a];
  if (rangeEnd) { const b = Number(rangeEnd); if (b > a && b - a < 30) for (let i = a + 1; i <= b; i++) nums.push(i); }
  if (list) for (const m of list.matchAll(/\d{1,3}/g)) nums.push(Number(m[0]));
  return nums;
}

/** يجمع التسميات والإحالات من خريطة المخطوطة. */
export function collectRefs(ms, kind) {
  const K = KINDS[kind];
  const captions = new Map(); // num -> {unitId}
  const refs = []; // {num, unitId, start, end, order}
  const supplementary = [];
  let order = 0;
  for (const b of ms.blocks) {
    if (b.type !== 'para' || !b.text) continue;
    if (b.section === 'references') continue;
    const t = normalizeDigits(b.text);
    const cap = K.capEn.exec(t) || K.capAr.exec(t);
    const isCaptionStyle = /caption|تسمية/i.test(b.style || '');
    if (cap) {
      const raw = cap[1];
      if (/^S/i.test(raw)) { supplementary.push({ raw, unitId: b.id }); continue; }
      const num = Number(raw);
      if (!captions.has(num)) captions.set(num, { unitId: b.id, captionStyle: isCaptionStyle });
      // نص التسمية نفسه لا يُعد إحالة، لكن قد يحتوي إحالة لشكل آخر بعد بدايته
      scanRefs(t.slice(cap[0].length), cap[0].length, b);
      continue;
    }
    scanRefs(t, 0, b);
  }
  function scanRefs(text, offset, b) {
    for (const re of [K.refEn, K.refAr]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        // تجاهل الإحالات للملحق: "Supplementary Figure", "Figure S1"
        const before = text.slice(Math.max(0, m.index - 16), m.index);
        if (/supplementary\s*$|online\s*$|الملحق\s*$/i.test(before)) continue;
        const nums = expandNums(m[1], m[2], m[3]);
        for (const num of nums) refs.push({ num, unitId: b.id, start: offset + m.index, end: offset + m.index + m[0].length, order: order++ });
      }
    }
  }
  refs.sort((a, b) => a.order - b.order);
  return { captions, refs, supplementary };
}

export function checkFigures(ms) {
  const findings = [];
  const info = {};
  const imageLimit = ms.limitations.find((l) => l.code === 'images');
  for (const kind of ['figure', 'table']) {
    const K = KINDS[kind];
    const { captions, refs } = collectRefs(ms, kind);
    const referenced = [...new Set(refs.map((r) => r.num))];
    info[kind] = { captions: [...captions.keys()].sort((a, b) => a - b), referenced: referenced.slice().sort((a, b) => a - b) };
    const cat = kind === 'figure' ? { ar: 'الأشكال', en: 'Figures' } : { ar: 'الجداول', en: 'Tables' };

    // (أ) إحالة بلا تسمية مقابلة
    for (const num of referenced.sort((a, b) => a - b)) {
      if (captions.has(num)) continue;
      const first = refs.find((r) => r.num === num);
      const allRefs = refs.filter((r) => r.num === num);
      const tableNoCaptionButPresent = kind === 'table' && ms.blocks.filter((b) => b.type === 'table').length >= num;
      findings.push(makeFinding({
        key: `review:${kind}_ref_no_caption:${num}`,
        path: 'review', category: cat, method: 'programmatic',
        status: tableNoCaptionButPresent ? 'needs_verification' : 'needs_edit',
        priority: 'high',
        statusReason: tableNoCaptionButPresent ? { ar: `يوجد في المستند ${ms.blocks.filter((b) => b.type === 'table').length} جدولًا، لكن لم يُعثر على عنوان يبدأ بـ «Table ${num}».`, en: `The document has tables, but no caption starting with "Table ${num}" was found.` } : null,
        title: { ar: `إحالة إلى ${K.label.ar} ${num} بلا تسمية مقابلة`, en: `${K.label.en} ${num} is cited but has no caption` },
        fact: {
          ar: `النص يحيل إلى ${K.label.ar} ${num} (${allRefs.length} مرة)، ولم يُعثر على تسمية تبدأ بـ «${iso(`${K.label.en} ${num}`)}» أو «${K.label.ar} ${num}».`,
          en: `The text cites ${K.label.en} ${num} (${allRefs.length} time${allRefs.length > 1 ? 's' : ''}), but no caption starting with "${K.label.en} ${num}" was found.`,
        },
        assessment: {
          ar: `قد يكون ${K.label.ar} ناقصًا، أو تسميته غير مكتوبة، أو مكتوبة داخل صورة، أو موجودة في ملف منفصل.`,
          en: `The ${kind} may be missing, its caption unwritten, embedded in an image, or kept in a separate file.`,
        },
        action: {
          ar: `أضف تسمية لـ${K.label.ar} ${num}، أو صحح رقم الإحالة إن كان خاطئًا. إذا كانت التسمية في ملف منفصل فارفعه ليشمله الفحص.`,
          en: `Add a caption for ${K.label.en} ${num}, or correct the citation number. If the caption is in a separate file, upload it so it can be checked.`,
        },
        evidence: [evidence(ms, 'manuscript', first.unitId, first.start, first.end, 60)],
        fix: (() => {
          const caps = [...captions.entries()].sort((x, y) => x[0] - y[0]);
          const prev = caps.filter(([n]) => n < num).pop() || caps[caps.length - 1];
          const after = prev && !prev[1].unitId.includes('.X') ? prev[1].unitId : first.unitId;
          return { type: 'caption', kind, num, refUnitId: first.unitId, afterUnitId: after, styleUnitId: prev ? prev[1].unitId : first.unitId };
        })(),
        scope: {
          ar: `بحثت في كل فقرات المخطوطة المقروءة، بما فيها مربعات النص وقسم تسميات الأشكال، عن فقرة تبدأ بـ «${iso(`${K.label.en} ${num}`)}» أو «${K.label.ar} ${num}».${imageLimit ? ' ملاحظة: النص داخل الصور لا يُقرأ.' : ''}`,
          en: `Searched all readable manuscript paragraphs, including text boxes and legends, for a paragraph starting with "${K.label.en} ${num}".${imageLimit ? ' Note: text inside images is not read.' : ''}`,
        },
      }));
    }

    // (أ2) جدول مضمّن كصورة: تسمية جدول يجاورها شكل مصوّر ولا يجاورها جدول نصي
    if (kind === 'table') {
      for (const [num, cap] of captions.entries()) {
        const i = ms.blocks.findIndex((b) => b.id === cap.unitId);
        const next = ms.blocks[i + 1];
        const prev = ms.blocks[i - 1];
        const isImg = (b) => b && b.type === 'para' && b.hasDrawing;
        // التسمية فوق الجدول (الأشيع): ما يليها مباشرة هو الحَكَم؛ وإلا ننظر لما قبلها
        let asImage = false;
        if (next?.type === 'table') asImage = false;
        else if (isImg(next)) asImage = true;
        else if (prev?.type === 'table') asImage = false;
        else if (isImg(prev)) asImage = true;
        if (!asImage) continue;
        findings.push(makeFinding({
          key: `review:table_as_image:${num}`, path: 'review', category: cat, method: 'programmatic',
          status: 'needs_verification', priority: 'medium',
          statusReason: { ar: 'محتوى الصورة لا يُقرأ نصيًا.', en: 'Image content is not read as text.' },
          title: { ar: `الجدول ${num} مضمّن كصورة`, en: `Table ${num} is embedded as an image` },
          fact: { ar: `توجد تسمية للجدول ${num} يجاورها عنصر مصوّر ولا يجاورها جدول نصي.`, en: `Table ${num} has a caption next to an image and no text table.` },
          assessment: { ar: 'أرقام هذا الجدول لم تدخل في فحوص الاتساق (مثل مقارنة النسب بالملخص). أغلب المجلات تطلب الجداول قابلة للتحرير.', en: 'Its numbers were not included in consistency checks. Most journals require editable tables.' },
          action: { ar: 'أعد إدراج الجدول كجدول Word قابل للتحرير، أو تحقق يدويًا من أرقامه.', en: 'Re-insert it as an editable Word table, or verify its numbers manually.' },
          evidence: [evidence(ms, 'manuscript', cap.unitId, 0, null)],
        }));
      }
    }

    // (ب) تسمية بلا إحالة في النص
    for (const [num, cap] of [...captions.entries()].sort((a, b) => a[0] - b[0])) {
      if (referenced.includes(num)) continue;
      findings.push(makeFinding({
        key: `review:${kind}_caption_no_ref:${num}`,
        path: 'review', category: cat, method: 'programmatic', status: 'needs_edit', priority: 'medium',
        title: { ar: `${K.label.ar} ${num} له تسمية ولا يُحال إليه في النص`, en: `${K.label.en} ${num} has a caption but is never cited` },
        fact: { ar: `توجد تسمية لـ${K.label.ar} ${num}، ولم يُعثر على إحالة إليه في النص.`, en: `A caption exists for ${K.label.en} ${num}, but no in-text citation was found.` },
        action: { ar: `أضف إحالة إلى ${K.label.ar} ${num} في الموضع المناسب من النص.`, en: `Cite ${K.label.en} ${num} at the appropriate place in the text.` },
        evidence: [evidence(ms, 'manuscript', cap.unitId, 0, null)],
        scope: { ar: 'بحثت في كل فقرات المخطوطة عدا قائمة المراجع ونص التسمية نفسها.', en: 'Searched all paragraphs except the reference list and the caption itself.' },
      }));
    }

    // (ج) ترتيب أول ظهور
    const firstOrder = [];
    for (const r of refs) if (!firstOrder.find((x) => x.num === r.num)) firstOrder.push(r);
    const nums = firstOrder.map((r) => r.num);
    const outOfOrder = nums.findIndex((n, i) => i > 0 && n < Math.max(...nums.slice(0, i)));
    if (outOfOrder > 0) {
      const r = firstOrder[outOfOrder];
      findings.push(makeFinding({
        key: `review:${kind}_order:${r.num}`,
        path: 'review', category: cat, method: 'programmatic', status: 'recommendation', priority: 'low',
        title: { ar: `ترتيب أول إحالة لـ${K.label.ar} غير متسلسل`, en: `${K.label.en}s are not first cited in sequence` },
        fact: { ar: `ترتيب أول ظهور في النص: ${nums.join('، ')}.`, en: `Order of first citation: ${nums.join(', ')}.` },
        assessment: { ar: 'أغلب المجلات تشترط ترقيم الأشكال والجداول حسب ترتيب أول إحالة.', en: 'Most journals number figures/tables in order of first citation.' },
        action: { ar: 'أعد الترقيم أو رتب الإحالات، بعد التحقق من تعليمات المجلة.', en: 'Renumber or reorder, after checking the journal instructions.' },
        evidence: [evidence(ms, 'manuscript', r.unitId, r.start, r.end, 60)],
      }));
    }
  }
  return { info, findings };
}
