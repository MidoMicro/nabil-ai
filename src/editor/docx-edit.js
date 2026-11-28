// محرك تعديل DOCX الآمن: يطبّق عمليات معتمدة على نسخة جديدة دون المساس بباقي أجزاء الملف.
// النسخة «النظيفة» تحتوي التعديلات فقط. نسخة «المراجعة» تلوّن النص الجديد بالأحمر، وتُظهر النص المحذوف مشطوبًا،
// وتضع مواضع قرار المؤلف بالأزرق (REVIEW_COLORS). هذا تلوين للنص وليس «تتبّع تغييرات» Word.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { hasArabic } from '../core/text.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
// نظام ألوان نسخة المراجعة (معتمد من المالك 2026-11-28):
// أخضر مشطوب = نص محذوف · أحمر = نص جديد أو معدّل · أزرق = موضع يحتاج قرار المؤلف.
// تغييرها يتم من هنا وحدها.
const RED = 'C00000';      // جديد أو معدّل
const GREEN = '1F7A1F';    // محذوف (مع شطب)
const BLUE = '1F5F8B';     // يحتاج قرار المؤلف
export const REVIEW_COLORS = { changed: RED, deleted: GREEN, authorDecision: BLUE };

const kids = (n) => { const o = []; for (let c = n?.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) o.push(c); return o; };
const isW = (n, name) => n && n.localName === name && n.namespaceURI === W;
const child = (n, name) => kids(n).find((k) => isW(k, name));

// ترتيب عناصر rPr حسب مخطط OOXML (لتبقى الملفات صالحة)
const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
const PPR_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];

function sortChildren(el, order) {
  const list = kids(el);
  list.sort((a, b) => {
    const ia = order.indexOf(a.localName); const ib = order.indexOf(b.localName);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  for (const c of list) el.appendChild(c);
}

class Doc {
  constructor(xml) {
    this.dom = new DOMParser().parseFromString(xml, 'text/xml');
    this.body = this.dom.getElementsByTagNameNS(W, 'body')[0];
    this.index = new Map();
    this.headings = new Map(); // section → heading paragraph (من القارئ)
    this.build();
  }

  el(name) { return this.dom.createElementNS(W, `w:${name}`); }

  /** نفس ترتيب القارئ readDocx: فقرات الجسم P1.. والجداول T1.. والخلايا T1.R1.C1 */
  build() {
    let p = 0; let t = 0;
    const visit = (n) => {
      for (const c of kids(n)) {
        if (isW(c, 'p')) { p++; this.index.set(`P${p}`, { kind: 'para', node: c }); }
        else if (isW(c, 'tbl')) {
          t++;
          this.index.set(`T${t}`, { kind: 'table', node: c });
          let r = 0;
          for (const tr of kids(c).filter((k) => isW(k, 'tr'))) {
            r++;
            let col = 0;
            for (const tc of kids(tr).filter((k) => isW(k, 'tc') || isW(k, 'sdt'))) {
              col++;
              this.index.set(`T${t}.R${r}.C${col}`, { kind: 'cell', node: tc });
            }
          }
        } else if (isW(c, 'sdt')) { const sc = child(c, 'sdtContent'); if (sc) visit(sc); }
        else if (isW(c, 'customXml')) visit(c);
      }
    };
    visit(this.body);
  }

  /** فقرات وحدة (فقرة واحدة، أو كل فقرات الخلية). */
  paragraphsOf(unitId) {
    const e = this.index.get(unitId);
    if (!e) return [];
    if (e.kind === 'para') return [e.node];
    const out = [];
    const walk = (n) => { for (const c of kids(n)) { if (isW(c, 'p')) out.push(c); else if (!isW(c, 'tbl')) walk(c); } };
    walk(e.node);
    return out;
  }

  /** عُقد النص w:t داخل الفقرة بالترتيب، مع استبعاد المحذوف ومربعات النص وتعليمات الحقول. */
  textNodes(p) {
    const out = [];
    const walk = (n) => {
      for (const c of kids(n)) {
        if (c.namespaceURI === W && (c.localName === 'del' || c.localName === 'txbxContent' || c.localName === 'instrText' || c.localName === 'pPr' || c.localName === 'rPr')) continue;
        if (c.localName === 'txbx' || c.localName === 'textbox') continue;
        if (isW(c, 't')) out.push(c);
        else walk(c);
      }
    };
    walk(p);
    return out;
  }

  /** يبحث عن oldText داخل الفقرة مرة واحدة بالضبط (مع تسامح في المسافات). */
  locate(p, oldText) {
    const nodes = this.textNodes(p);
    let raw = '';
    const spans = nodes.map((n) => { const s = raw.length; raw += n.textContent; return { n, s, e: raw.length }; });
    const tokens = oldText.trim().split(/\s+/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!tokens.length || !tokens[0]) return { error: 'empty' };
    const re = new RegExp(tokens.join('[\\s\\u00A0\\u200B-\\u200F]*'), 'g');
    const matches = [...raw.matchAll(re)];
    if (matches.length === 0) return { error: 'not_found' };
    if (matches.length > 1) return { error: 'ambiguous' };
    const a = matches[0].index; const b = a + matches[0][0].length;
    return { a, b, spans, raw };
  }

  runOf(t) { let r = t.parentNode; while (r && !isW(r, 'r')) r = r.parentNode; return r; }

  makeRun(refRun, text, style) {
    const r = this.el('r');
    const refRPr = refRun ? child(refRun, 'rPr') : null;
    const rPr = refRPr ? refRPr.cloneNode(true) : this.el('rPr');
    for (const k of kids(rPr)) if (['color', 'strike', 'highlight', 'vertAlign'].includes(k.localName) || (style?.noBold && ['b', 'bCs'].includes(k.localName))) rPr.removeChild(k);
    const add = (name, val) => { const e = this.el(name); if (val) e.setAttributeNS(W, 'w:val', val); rPr.appendChild(e); };
    if (style?.color) add('color', style.color);
    if (style?.strike) add('strike');
    if (style?.highlight) add('highlight', style.highlight);
    if (style?.bold) { add('b'); add('bCs'); }
    if (hasArabic(text) && !child(rPr, 'rtl')) add('rtl');
    sortChildren(rPr, RPR_ORDER);
    if (kids(rPr).length) r.appendChild(rPr);
    const t = this.el('t');
    t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    t.appendChild(this.dom.createTextNode(text));
    r.appendChild(t);
    return r;
  }

  /** استبدال نص داخل وحدة. يعيد {ok, reason}. */
  replace(unitId, oldText, newText, mode) {
    const paras = this.paragraphsOf(unitId);
    if (!paras.length) return { ok: false, reason: 'unit_not_found' };
    let hit = null; let para = null;
    for (const p of paras) {
      const r = this.locate(p, oldText);
      if (r.error === 'ambiguous') return { ok: false, reason: 'ambiguous' };
      if (!r.error) { if (hit) return { ok: false, reason: 'ambiguous' }; hit = r; para = p; }
    }
    if (!hit) return { ok: false, reason: 'not_found' };
    const { a, b, spans } = hit;
    const affected = spans.filter((s) => s.e > a && s.s < b);
    const first = affected[0]; const last = affected[affected.length - 1];
    const firstRun = this.runOf(first.n);
    const lastRun = this.runOf(last.n);
    const before = first.n.textContent.slice(0, a - first.s);
    const after = last.n.textContent.slice(b - last.s);
    const removed = hit.raw.slice(a, b);
    // افرغ النص القديم
    for (const s of affected) while (s.n.firstChild) s.n.removeChild(s.n.firstChild);
    first.n.appendChild(this.dom.createTextNode(before));
    first.n.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    const insertAfterRun = (ref, run) => ref.parentNode.insertBefore(run, ref.nextSibling);
    let anchor = firstRun;
    if (mode === 'review') { const del = this.makeRun(firstRun, removed, { color: GREEN, strike: true }); insertAfterRun(anchor, del); anchor = del; }
    if (newText) { const ins = this.makeRun(firstRun, newText, mode === 'review' ? { color: RED } : null); insertAfterRun(anchor, ins); anchor = ins; }
    if (after) {
      if (last === first) { insertAfterRun(anchor, this.makeRun(firstRun, after, null)); }
      else { while (last.n.firstChild) last.n.removeChild(last.n.firstChild); last.n.appendChild(this.dom.createTextNode(after)); last.n.setAttributeNS(XML_NS, 'xml:space', 'preserve'); }
    }
    void lastRun; void para;
    return { ok: true, removed };
  }

  /** فقرة جديدة بنمط مأخوذ من فقرة مرجعية (بدون ترقيم قوائم). */
  makeParagraph(refPara, text, style) {
    const p = this.el('p');
    const refPPr = refPara ? child(refPara, 'pPr') : null;
    const pPr = refPPr ? refPPr.cloneNode(true) : this.el('pPr');
    for (const k of kids(pPr)) if (['numPr', 'sectPr', 'pPrChange', 'rPr'].includes(k.localName)) pPr.removeChild(k);
    if (hasArabic(text) && !child(pPr, 'bidi')) pPr.appendChild(this.el('bidi'));
    if (!hasArabic(text)) { const bd = child(pPr, 'bidi'); if (bd) pPr.removeChild(bd); }
    sortChildren(pPr, PPR_ORDER);
    if (kids(pPr).length) p.appendChild(pPr);
    const refRun = refPara ? kids(refPara).find((k) => isW(k, 'r') && child(k, 't')) : null;
    p.appendChild(this.makeRun(refRun, text, style));
    return p;
  }


  /**
   * دليل الألوان في أول نسخة المراجعة. بدونه يفتح المؤلف أو زميله الملف ويرى ألوانًا
   * بلا معنى معلن، فيخمّن. كل سطر مكتوب بلونه نفسه ليكون الدليل مثالًا على نفسه.
   */
  legendAtTop(lines, title) {
    const first = [...this.index.values()].find((e) => e.kind === 'para')?.node || null;
    const ref = first;
    const put = (node) => { if (first) first.parentNode.insertBefore(node, first); else this.body.insertBefore(node, child(this.body, 'sectPr') || null); };
    put(this.makeParagraph(ref, title, { bold: true }));
    for (const l of lines) put(this.makeParagraph(ref, l.text, { color: l.color, strike: !!l.strike, bold: true }));
    // فاصل صفحة: الدليل يقول «هذه الصفحة ليست من المخطوطة؛ احذفها»، فيجب أن يكون صفحة مستقلة فعلًا
    const brP = this.makeParagraph(ref, '', null);
    const r = this.el('r'); const br = this.el('br'); br.setAttributeNS(W, 'w:type', 'page');
    r.appendChild(br); brP.appendChild(r);
    put(brP);
    return { ok: true };
  }

  insertAfter(unitId, paragraphs, mode) {
    const e = this.index.get(unitId);
    if (!e || e.kind !== 'para') return { ok: false, reason: 'unit_not_found' };
    let anchor = e.node;
    for (const spec of paragraphs) {
      const ref = spec.refUnitId ? this.index.get(spec.refUnitId)?.node : e.node;
      const np = this.makeParagraph(ref, spec.text, mode === 'review' ? (spec.highlight ? { color: BLUE, bold: true } : { color: RED }) : null);
      anchor.parentNode.insertBefore(np, anchor.nextSibling);
      anchor = np;
    }
    return { ok: true };
  }

  insertBefore(unitId, paragraphs, mode) {
    const e = unitId ? this.index.get(unitId) : null;
    const target = e?.node || null;
    for (const spec of paragraphs) {
      const ref = spec.refUnitId ? this.index.get(spec.refUnitId)?.node : target;
      const np = this.makeParagraph(ref, spec.text, spec.marker ? { color: BLUE, bold: true } : mode === 'review' ? { color: RED } : null);
      if (target) target.parentNode.insertBefore(np, target);
      else {
        const sect = child(this.body, 'sectPr');
        this.body.insertBefore(np, sect || null);
      }
    }
    return { ok: true };
  }

  /** علامة قرار المؤلف (زرقاء) في نهاية الفقرة — لنسخة المراجعة فقط. */
  mark(unitId, note) {
    const paras = this.paragraphsOf(unitId);
    if (!paras.length) return { ok: false, reason: 'unit_not_found' };
    const p = paras[0];
    const refRun = kids(p).find((k) => isW(k, 'r'));
    p.appendChild(this.makeRun(refRun, `  [${note}]`, { color: BLUE, noBold: true }));
    return { ok: true };
  }

  serialize() { return new XMLSerializer().serializeToString(this.dom); }
}

/**
 * عمليات:
 *  { id, type:'replace', unitId, oldText, newText }
 *  { id, type:'insertAfter', unitId, paragraphs:[{text, refUnitId?}] }
 *  { id, type:'insertBefore', unitId|null, paragraphs:[{text, refUnitId?}] }   (null = نهاية المستند)
 *  { id, type:'mark', unitId, note }               (نسخة المراجعة فقط)
 *  { id, type:'markBefore', unitId|null, note }    (فقرة ملاحظة زرقاء — المراجعة فقط)
 * يُطبَّق كل شيء على الوحدات الأصلية قبل أي إدراج، لذلك المعرفات تبقى صالحة.
 */
export async function applyEdits(buf, ops, mode) {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml').async('string');
  const doc = new Doc(xml);
  const results = [];
  // الترتيب: الاستبدالات أولًا ثم العلامات ثم الإدراجات (حتى لا تتأثر المواضع)
  const order = { replace: 0, mark: 1, insertAfter: 2, insertBefore: 3, markBefore: 4, legend: 5 };
  for (const op of [...ops].sort((a, b) => order[a.type] - order[b.type])) {
    let r;
    try {
      if (op.type === 'replace') r = doc.replace(op.unitId, op.oldText, op.newText, mode);
      else if (op.type === 'insertAfter') r = doc.insertAfter(op.unitId, op.paragraphs, mode);
      else if (op.type === 'insertBefore') r = doc.insertBefore(op.unitId, op.paragraphs, mode);
      else if (op.type === 'mark') r = mode === 'review' ? doc.mark(op.unitId, op.note) : { ok: true, skipped: true };
      else if (op.type === 'markBefore') r = mode === 'review' ? doc.insertBefore(op.unitId, [{ text: `[${op.note}]`, marker: true, refUnitId: op.refUnitId }], mode) : { ok: true, skipped: true };
      else if (op.type === 'legend') r = mode === 'review' ? doc.legendAtTop(op.lines, op.title) : { ok: true, skipped: true };
      else r = { ok: false, reason: 'unknown_op' };
    } catch (e) { r = { ok: false, reason: `error: ${e.message}` }; }
    results.push({ id: op.id, type: op.type, ...r });
  }
  zip.file('word/document.xml', doc.serialize());
  const out = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  return { buf: out, results };
}
