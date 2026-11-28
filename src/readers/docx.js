// قارئ DOCX: يبني «خريطة أدلة» بمعرفات ثابتة لكل فقرة وجدول وخلية، مع تسجيل ما لا يدعمه القارئ.
import { DOMParser } from '@xmldom/xmldom';
import { openDocxSafely } from './guard.js';
import { classifyHeading, isAbstractSub, inlineLead, headingNumber, looksLikeNumberedHeading, SECTION_TITLES } from './sections.js';
import { readFront } from './front.js';
import { normalizeSpace } from '../core/text.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function kids(node) {
  const out = [];
  if (!node) return out;
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c);
  return out;
}
const isW = (n, name) => n.localName === name && n.namespaceURI === W;
const wAttr = (n, name) => n.getAttributeNS(W, name) || n.getAttribute('w:' + name) || '';

function parseXml(xml) {
  const errors = [];
  const doc = new DOMParser({ onError: (lvl, msg) => { if (lvl !== 'warning') errors.push(msg); } }).parseFromString(xml, 'text/xml');
  return { doc, errors };
}


/**
 * خصائص المستند من docProps. تلزم فحص التعمية: اسم المنشئ وآخر معدّل يبقيان في الملف
 * حتى بعد حذف أسماء المؤلفين من النص.
 */
async function readDocProps(zip) {
  const out = { creator: '', lastModifiedBy: '', title: '', company: '', manager: '' };
  const pick = (doc, tag) => {
    const els = doc.getElementsByTagName(tag);
    return els.length ? String(els[0].textContent || '').trim() : '';
  };
  const core = zip.file('docProps/core.xml');
  if (core) {
    const { doc } = parseXml(await core.async('string'));
    out.creator = pick(doc, 'dc:creator');
    out.lastModifiedBy = pick(doc, 'cp:lastModifiedBy');
    out.title = pick(doc, 'dc:title');
  }
  const app = zip.file('docProps/app.xml');
  if (app) {
    const { doc } = parseXml(await app.async('string'));
    out.company = pick(doc, 'Company');
    out.manager = pick(doc, 'Manager');
  }
  return out;
}

async function readStyles(zip) {
  const map = {};
  const f = zip.file('word/styles.xml');
  if (!f) return map;
  const { doc } = parseXml(await f.async('string'));
  const styles = doc.getElementsByTagNameNS(W, 'style');
  for (let i = 0; i < styles.length; i++) {
    const s = styles[i];
    const id = wAttr(s, 'styleId');
    const nameEl = kids(s).find((k) => isW(k, 'name'));
    map[id] = nameEl ? wAttr(nameEl, 'val') : id;
  }
  return map;
}

/**
 * يقرأ نص فقرة: w:t و w:tab و w:br، ويتجاهل w:delText (المحذوف في تتبع التغييرات) و w:instrText (تعليمات الحقول).
 * مربعات النص (txbxContent) تُجمع منفصلة.
 */
function paragraphInfo(p, stats) {
  let text = '';
  const textBoxes = [];
  let hasDrawing = false;
  let bold = 0;
  let runs = 0;
  const sup = []; // مقاطع مرفوعة (superscript) بمواضعها داخل نص الفقرة
  const hidden = []; // مقاطع بتنسيق يخفيها عن القارئ
  const walk = (n, inRun, runBold) => {
    for (const c of kids(n)) {
      if (c.namespaceURI !== W) {
        // عناصر رسم (wp/a/wps/v): ابحث داخلها عن مربعات نص
        if (c.localName === 'txbx' || c.localName === 'textbox') {
          const inner = c.getElementsByTagNameNS(W, 'txbxContent');
          for (let i = 0; i < inner.length; i++) textBoxes.push(inner[i]);
          continue;
        }
        walk(c, inRun, runBold);
        continue;
      }
      switch (c.localName) {
        case 'pPr': break;
        case 'txbxContent': textBoxes.push(c); break;
        case 'r': {
          runs++;
          const rPr = kids(c).find((k) => isW(k, 'rPr'));
          const b = rPr ? kids(rPr).find((k) => isW(k, 'b') || isW(k, 'bCs')) : null;
          const isBold = !!b && wAttr(b, 'val') !== '0' && wAttr(b, 'val') !== 'false';
          const va = rPr ? kids(rPr).find((k) => isW(k, 'vertAlign')) : null;
          const isSup = !!va && wAttr(va, 'val') === 'superscript';
          // تنسيق يخفي النص عن القارئ البشري: نص مخفي، أبيض، أو خط صغير جدًا
          const rp = rPr ? kids(rPr) : [];
          const vanish = rp.find((k) => isW(k, 'vanish') || isW(k, 'webHidden'));
          const col = rp.find((k) => isW(k, 'color'));
          const sz = rp.find((k) => isW(k, 'sz'));
          const hiddenWhy = vanish && wAttr(vanish, 'val') !== '0' && wAttr(vanish, 'val') !== 'false' ? 'vanish'
            : col && /^(FFFFFF|FEFEFE|FDFDFD)$/i.test(wAttr(col, 'val')) ? 'white'
              : sz && Number(wAttr(sz, 'val')) > 0 && Number(wAttr(sz, 'val')) <= 4 ? 'tiny' : null;
          const before = text.length;
          walk(c, true, isBold);
          if (hiddenWhy && text.length > before) hidden.push({ text: text.slice(before), why: hiddenWhy });
          if (isBold) bold += text.length - before;
          if (isSup && text.length > before) {
            const last = sup[sup.length - 1];
            if (last && last.end === before) last.end = text.length; else sup.push({ start: before, end: text.length });
          }
          break;
        }
        case 't': text += c.textContent; break;
        case 'tab': if (inRun) text += '\t'; break;
        case 'br': case 'cr': if (inRun) text += '\n'; break;
        case 'noBreakHyphen': text += '-'; break;
        case 'delText': stats.deletedRuns++; break;
        case 'del': stats.deletedRuns++; break; // نص محذوف في تتبع التغييرات: لا يُقرأ
        case 'ins': stats.insertedRuns++; walk(c, inRun, runBold); break;
        case 'instrText': {
          const ins = c.textContent.trim();
          stats.fields++;
          if (/ADDIN\s+(ZOTERO|EN\.CITE|CSL_CITATION|Mendeley|PAPERS)/i.test(ins)) stats.refManagerFields++;
          break;
        }
        case 'fldSimple': stats.fields++; walk(c, inRun, runBold); break;
        case 'drawing': case 'pict': case 'object': hasDrawing = true; stats.drawings++;
          if (c.localName === 'object') stats.embeddedObjects++;
          walk(c, inRun, runBold); break;
        case 'footnoteReference': case 'endnoteReference': stats.noteRefs++; break;
        case 'commentReference': stats.comments++; break;
        default: walk(c, inRun, runBold);
      }
    }
  };
  walk(p, false, false);
  const pPr = kids(p).find((k) => isW(k, 'pPr'));
  const pStyle = pPr ? kids(pPr).find((k) => isW(k, 'pStyle')) : null;
  const outline = pPr ? kids(pPr).find((k) => isW(k, 'outlineLvl')) : null;
  const numPr = pPr ? kids(pPr).find((k) => isW(k, 'numPr')) : null;
  const clean = normalizeSpace(text.replace(/\n/g, ' '));
  // المقاطع المرفوعة كنصوص (تُطابق لاحقًا داخل النص النظيف)
  const supTexts = sup.map((x) => text.slice(x.start, x.end)).filter((t) => t.trim());
  return {
    text: clean,
    numbered: !!numPr,
    supTexts,
    styleId: pStyle ? wAttr(pStyle, 'val') : '',
    outlineLvl: outline ? Number(wAttr(outline, 'val')) : null,
    mostlyBold: clean.length > 0 && bold >= clean.length * 0.8,
    textBoxes,
    hasDrawing,
    hidden: hidden.map((x) => ({ text: normalizeSpace(x.text.replace(/\n/g, ' ')), why: x.why })).filter((x) => x.text),
  };
}

function isHeadingStyle(name) {
  return /^(heading\s*\d|title|subtitle|عنوان)/i.test(name || '');
}

/**
 * @returns خريطة أدلة: { kind:'docx', blocks:[...], units:{id:{...}}, limitations:[...], stats }
 */
export async function readDocx(buf, { fileName = 'manuscript.docx', version = 1 } = {}) {
  const zip = await openDocxSafely(buf);
  const styles = await readStyles(zip);
  const docProps = await readDocProps(zip);
  const { doc, errors } = parseXml(await zip.file('word/document.xml').async('string'));
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const stats = { paragraphs: 0, tables: 0, drawings: 0, embeddedObjects: 0, fields: 0, refManagerFields: 0, deletedRuns: 0, insertedRuns: 0, noteRefs: 0, comments: 0, textBoxParas: 0, altChunks: 0 };
  const blocks = [];
  const units = {};

  let section = 'front';
  let sectionLabel = SECTION_TITLES.front.en;
  let sub = null;
  let sectionNum = null; // ترقيم عنوان القسم الحالي، لمعرفة ما إذا كان العنوان التالي شقيقًا أم فرعيًا
  const paraCountInSection = {};
  let pIndex = 0;
  let tIndex = 0;
  const abstractSubs = [];

  const secKey = () => (sub ? `${section}/${sub}` : section);
  const secDisplay = () => (sub ? `${sectionLabel} › ${sub}` : sectionLabel);

  const addPara = (info, idOverride, extra = {}) => {
    const id = idOverride || `P${pIndex}`;
    const sk = section;
    paraCountInSection[sk] = (paraCountInSection[sk] || 0) + (info.text ? 1 : 0);
    const n = paraCountInSection[sk];
    const style = styles[info.styleId] || info.styleId || '';
    const block = {
      id, type: 'para', text: info.text, style, section, sectionPath: secKey(), sectionLabel: secDisplay(),
      paraInSection: n, isHeading: !!extra.isHeading, inTextBox: !!extra.inTextBox, hasDrawing: info.hasDrawing,
      numbered: info.numbered, supTexts: info.supTexts || [], hidden: info.hidden || [],
    };
    blocks.push(block);
    if (info.text) {
      units[id] = {
        id, kind: 'para', text: info.text, section, sectionLabel: secDisplay(),
        label: {
          ar: `القسم: ${secDisplay()} — الفقرة ${n}${extra.inTextBox ? ' (داخل مربع نص)' : ''}`,
          en: `Section: ${secDisplay()} — paragraph ${n}${extra.inTextBox ? ' (in text box)' : ''}`,
        },
      };
    }
    return block;
  };

  const handleParagraph = (p) => {
    pIndex++;
    stats.paragraphs++;
    const info = paragraphInfo(p, stats);
    const styleName = styles[info.styleId] || info.styleId;
    const headingByStyle = isHeadingStyle(styleName) || (info.outlineLvl !== null && info.outlineLvl <= 2);
    const known = classifyHeading(info.text);
    const lead = inlineLead(info.text);
    let isHeading = false;

    if (info.text) {
      const introAfterAbstract = section === 'abstract' && /^(introduction|background|المقدمة|الخلفية)/i.test(info.text)
        && (abstractSubs.some((s) => /result|conclu|النتائج|الخاتمة|الاستنتاج/i.test(s)));
      // عناوين الملخص المنظم (Background/Results…) لا تحمل ترقيمًا؛ «1. Introduction» عنوان قسم لا عنوان داخل الملخص.
      if (section === 'abstract' && !headingByStyle && !introAfterAbstract && !headingNumber(info.text) && isAbstractSub(info.text) && info.text.length <= 40) {
        abstractSubs.push(info.text);
        sub = info.text.replace(/[:：]\s*$/, '');
        isHeading = true;
      } else if (known && (headingByStyle || info.mostlyBold || info.text.length <= 40)) {
        section = known;
        sectionLabel = info.text.replace(/[:：]\s*$/, '');
        sub = null;
        sectionNum = headingNumber(info.text);
        isHeading = true;
      } else if ((headingByStyle && info.text.length <= 120) || looksLikeNumberedHeading(info.text, info)) {
        // عنوان غير معروف. الترقيم الهرمي يحدد المستوى: «2.4» بعد «1.1» عنوان شقيق لا فرعي،
        // وإلا ظهر موضع الدليل مضللًا مثل «1.1 Methods › 2.4 Adaptive Immunity».
        const num = headingNumber(info.text);
        // شقيق أو أعلى: نفس العمق أو أقل، أو ينتمي إلى فرع أول مختلف (3.3 ليست تحت 2).
        const sibling = num && sectionNum && (num.length <= sectionNum.length || num[0] !== sectionNum[0]);
        if (section === 'abstract') { section = 'body'; sectionLabel = info.text; sub = null; sectionNum = num; }
        else if (sibling || (num && num.length === 1)) { section = 'body'; sectionLabel = info.text; sub = null; sectionNum = num; }
        else sub = info.text;
        isHeading = true;
      } else if (lead && (lead.key === 'abstract' || lead.key === 'keywords')) {
        section = lead.key;
        sectionLabel = lead.label;
        sub = null;
      } else if (section === 'abstract') {
        const m = /^\s*([A-Za-z؀-ۿ ]{3,25}?)\s*[:：]/.exec(info.text);
        if (m && isAbstractSub(m[1])) { sub = m[1].trim(); abstractSubs.push(sub); }
      }
    }
    addPara(info, null, { isHeading });

    // مربعات النص: فقرات منفصلة بمعرفات مشتقة
    let x = 0;
    for (const tb of info.textBoxes) {
      for (const tp of kids(tb).filter((k) => isW(k, 'p'))) {
        x++;
        stats.textBoxParas++;
        const tinfo = paragraphInfo(tp, stats);
        addPara(tinfo, `P${pIndex}.X${x}`, { inTextBox: true });
      }
    }
  };

  const cellText = (tc) => {
    const parts = [];
    const visit = (n) => {
      for (const c of kids(n)) {
        if (isW(c, 'p')) { const i = paragraphInfo(c, stats); if (i.text) parts.push(i.text); }
        else if (isW(c, 'tbl')) visit(c);
        else if (isW(c, 'tr') || isW(c, 'tc') || isW(c, 'sdt') || isW(c, 'sdtContent')) visit(c);
      }
    };
    visit(tc);
    return normalizeSpace(parts.join(' '));
  };

  const handleTable = (tbl) => {
    tIndex++;
    stats.tables++;
    const id = `T${tIndex}`;
    const rows = [];
    let r = 0;
    for (const tr of kids(tbl).filter((k) => isW(k, 'tr'))) {
      r++;
      const row = [];
      let c = 0;
      for (const tc of kids(tr).filter((k) => isW(k, 'tc') || isW(k, 'sdt'))) {
        c++;
        const text = cellText(tc);
        const cid = `${id}.R${r}.C${c}`;
        row.push({ id: cid, text });
        if (text) {
          units[cid] = {
            id: cid, kind: 'cell', text, section, sectionLabel: secDisplay(), table: id, row: r, col: c,
            label: {
              ar: `الجدول رقم ${tIndex} بترتيب المستند (القسم: ${secDisplay()}) — الصف ${r}، العمود ${c}`,
              en: `Table #${tIndex} in document order (section: ${secDisplay()}) — row ${r}, column ${c}`,
            },
          };
        }
      }
      rows.push(row);
    }
    blocks.push({ id, type: 'table', section, sectionLabel: secDisplay(), rows, order: tIndex });
  };

  const visitBody = (n) => {
    for (const c of kids(n)) {
      if (isW(c, 'p')) handleParagraph(c);
      else if (isW(c, 'tbl')) handleTable(c);
      else if (isW(c, 'sdt')) { const content = kids(c).find((k) => isW(k, 'sdtContent')); if (content) visitBody(content); }
      else if (isW(c, 'altChunk')) stats.altChunks++;
      else if (isW(c, 'customXml')) visitBody(c);
    }
  };
  visitBody(body);

  // قيود التغطية: ما لا يدعمه القارئ وأثره
  const limitations = [];
  const L = (code, ar, en, impact) => limitations.push({ code, ar, en, impact });
  if (errors.length) L('xml_errors', `ظهرت أخطاء أثناء تحليل بنية المستند (${errors.length}). قد تكون بعض الأجزاء ناقصة.`, `XML parse errors (${errors.length}); some content may be missing.`, 'all');
  if (stats.drawings) L('images', `يحتوي المستند ${stats.drawings} عنصرًا مصوّرًا أو رسميًا. محتوى الصور لا يُقرأ نصيًا؛ أي جدول أو نص داخل صورة خارج نطاق الفحص.`, `${stats.drawings} image/drawing element(s); text inside images is not read.`, 'figures,tables');
  if (stats.embeddedObjects) L('ole', `يحتوي المستند ${stats.embeddedObjects} كائنًا مضمّنًا (مثل جدول Excel أو معادلة قديمة) لا يُقرأ محتواه.`, `${stats.embeddedObjects} embedded object(s) not read.`, 'tables');
  if (stats.altChunks) L('altchunk', `يحتوي المستند ${stats.altChunks} جزءًا مستوردًا (altChunk) لا يُقرأ.`, `${stats.altChunks} altChunk part(s) not read.`, 'all');
  if (stats.deletedRuns || stats.insertedRuns) L('track_changes', 'المستند يحتوي تغييرات متتبعة. قُرئ النص على أساس قبول الإدراجات واستبعاد المحذوفات.', 'Tracked changes present; read as if insertions accepted and deletions excluded.', 'all');
  if (stats.refManagerFields) L('refmanager', `يحتوي المستند ${stats.refManagerFields} حقلًا مرتبطًا ببرنامج إدارة مراجع. قُرئت النتيجة الظاهرة للحقل فقط.`, `${stats.refManagerFields} reference-manager field(s); only displayed result was read.`, 'citations');
  else if (stats.fields) L('fields', `يحتوي المستند ${stats.fields} حقلًا ديناميكيًا. قُرئت النتيجة الظاهرة كما حُفظت آخر مرة.`, `${stats.fields} dynamic field(s); last saved result was read.`, 'all');
  const hasFoot = zip.file('word/footnotes.xml') && stats.noteRefs > 0;
  if (hasFoot) L('notes', 'الحواشي السفلية والختامية غير مشمولة بالفحص في هذه المرحلة.', 'Footnotes/endnotes not scanned in this phase.', 'all');
  if (stats.comments) L('comments', 'تعليقات Word الموجودة في المستند لا تُفحص.', 'Word comments are not scanned.', 'none');
  L('headers', 'الترويسة والتذييل خارج نطاق الفحص.', 'Headers and footers are not scanned.', 'none');
  L('pages', 'ملفات Word لا تحمل أرقام صفحات ثابتة؛ المواضع محددة بالقسم ورقم الفقرة أو الجدول والصف.', 'DOCX has no fixed pagination; locations use section and paragraph/table numbers.', 'none');

  return { kind: 'docx', fileName, version, blocks, units, limitations, stats, docProps, front: readFront(blocks) };
}
