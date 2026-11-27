// فحص اختلاف النسب بين الملخص والجداول لنفس البند.
// القاعدة: لا يُبلَّغ عن اختلاف إلا إذا رُبطت القيمة في الملخص بصف جدول محدد عبر تطابق اسم البند،
// والقيمة قريبة من اسم البند في الجملة. إذا لم يتضح الربط يصمت الفحص بدل التخمين.
import { makeFinding, evidence } from '../model.js';
import { normalizeDigits, contentTokens, tokenize, stem, decimals, iso } from '../../core/text.js';

const PCT_RE = /(?<![\d.])(\d{1,3}(?:\.\d+)?)\s*(%|per\s*cent|percent|في\s*المائة|بالمائة)/gi;
const NUM_ONLY = /^\s*(\d{1,3}(?:\.\d+)?)\s*$/;

/** نسب الجدول: من خلايا فيها % أو أرقام في عمود عنوانه يحتوي %. */
function tablePercents(tbl) {
  const rows = tbl.rows;
  if (rows.length < 2) return [];
  const header = rows[0].map((c) => normalizeDigits(c.text));
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const labelCell = row.find((c) => c.text && !/^[\s\d.,%()±\-–]+$/.test(normalizeDigits(c.text)));
    if (!labelCell) continue;
    const label = labelCell.text;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell.text || cell === labelCell) continue;
      const t = normalizeDigits(cell.text);
      const vals = [];
      PCT_RE.lastIndex = 0;
      let m;
      while ((m = PCT_RE.exec(t))) vals.push({ raw: m[1], start: m.index, end: m.index + m[0].length });
      if (!vals.length && /%|percent|نسبة/i.test(header[c] || '')) {
        const n = NUM_ONLY.exec(t);
        if (n) vals.push({ raw: n[1], start: t.indexOf(n[1]), end: t.indexOf(n[1]) + n[1].length });
      }
      for (const v of vals) out.push({ value: Number(v.raw), raw: v.raw, label, labelCellId: labelCell.id, cellId: cell.id, header: rows[0][c]?.text || '', start: v.start, end: v.end, tableId: tbl.id, row: r + 1, col: c + 1 });
    }
  }
  return out;
}

/** هل تظهر كلمات اسم البند في الجملة؟ يعيد موضع آخر كلمة مطابقة (بالرموز) أو -1. */
function labelPosition(labelTokens, sentTokens) {
  if (!labelTokens.length) return -1;
  const stems = sentTokens.map(stem);
  const key = labelTokens.slice(0, 5);
  const positions = [];
  for (const lt of key) {
    const i = stems.findIndex((s) => s === lt || (lt.length >= 5 && s.startsWith(lt.slice(0, Math.max(5, lt.length - 2)))));
    if (i < 0) return -1;
    positions.push(i);
  }
  // الكلمات يجب أن تكون متقاربة (ضمن نافذة 8 كلمات)
  if (Math.max(...positions) - Math.min(...positions) > 8) return -1;
  return Math.max(...positions);
}

const sameValue = (a, b) => {
  if (a.value === b.value) return true;
  // اختلاف تقريب فقط: 12.3 مقابل 12.34
  const d = Math.min(decimals(a.raw), decimals(b.raw));
  const f = 10 ** d;
  return Math.round(a.value * f) / f === Math.round(b.value * f) / f && d >= 1;
};

const isDecimalShift = (x, y) => {
  if (!x || !y) return false;
  const r = Math.max(x, y) / Math.min(x, y);
  return [10, 100, 1000].some((p) => Math.abs(r - p) < 1e-9 * p);
};

export function checkRatios(ms) {
  const findings = [];
  const tables = ms.blocks.filter((b) => b.type === 'table');
  const abstractParas = ms.blocks.filter((b) => b.type === 'para' && b.section === 'abstract' && b.text && !b.isHeading);
  const tableVals = tables.flatMap(tablePercents);
  const info = { abstractParagraphs: abstractParas.length, tablePercentCells: tableVals.length, compared: 0, consistent: 0 };
  if (!abstractParas.length || !tableVals.length) return { info, findings };

  // تجميع حسب صف الجدول
  const rows = new Map();
  for (const v of tableVals) {
    const k = `${v.tableId}:${v.row}`;
    if (!rows.has(k)) rows.set(k, { label: v.label, labelCellId: v.labelCellId, tableId: v.tableId, row: v.row, tokens: contentTokens(v.label), vals: [] });
    rows.get(k).vals.push(v);
  }

  const reported = new Set();
  for (const p of abstractParas) {
    const t = normalizeDigits(p.text);
    // تقطيع إلى جمل مع الاحتفاظ بالمواضع
    const sentRe = /[^.!?؛]+(?:\.(?=\d)[^.!?؛]*)*[.!?؛]?/g;
    let sm;
    while ((sm = sentRe.exec(t))) {
      const sentence = sm[0];
      const sOff = sm.index;
      if (!sentence.trim()) continue;
      const pcts = [];
      PCT_RE.lastIndex = 0;
      let m;
      while ((m = PCT_RE.exec(sentence))) pcts.push({ raw: m[1], value: Number(m[1]), start: sOff + m.index, end: sOff + m.index + m[0].length, tokIdx: tokenize(sentence.slice(0, m.index)).length });
      if (!pcts.length) continue;
      const sentTokens = tokenize(sentence);
      for (const row of rows.values()) {
        const pos = labelPosition(row.tokens, sentTokens);
        if (pos < 0) continue;
        // القيم القريبة من اسم البند (بعده غالبًا) ضمن 14 كلمة
        const near = pcts.filter((x) => x.tokIdx >= pos - 3 && x.tokIdx - pos <= 14);
        for (const a of near) {
          info.compared++;
          if (row.vals.some((v) => sameValue(a, v))) { info.consistent++; continue; }
          // هل القيمة تطابق صفًا آخر يحمل نفس الاسم؟ إن وُجدت مطابقة في أي مكان من الجداول لنفس الاسم فلا تعارض
          const sameLabelElsewhere = [...rows.values()].some((r2) => r2 !== row && r2.tokens.join(' ') === row.tokens.join(' ') && r2.vals.some((v) => sameValue(a, v)));
          if (sameLabelElsewhere) { info.consistent++; continue; }
          // اختيار قيمة الجدول المقابلة: عمود يطابق عنوانه كلمات الجملة، ثم إزاحة عشرية، ثم الأولى
          const sentStems = new Set(sentTokens.map(stem));
          const byHeader = row.vals.find((v) => contentTokens(v.header).some((h) => sentStems.has(h)));
          const byShift = row.vals.find((v) => isDecimalShift(a.value, v.value));
          const b = byShift || byHeader || row.vals[0];
          const k = `${p.id}:${a.start}:${b.cellId}`;
          if (reported.has(k)) continue;
          reported.add(k);
          const shift = isDecimalShift(a.value, b.value);
          // القيم كما وردت في المخطوطة (بأرقامها الأصلية عربية كانت أو لاتينية)
          const absPct = p.text.slice(a.start, a.end).trim();
          const cellText = ms.units[b.cellId]?.text || '';
          const tabPct = cellText.slice(b.start, b.end).trim() || `${b.raw}%`;
          findings.push(makeFinding({
            key: `review:ratio_mismatch:${row.tableId}:${row.row}:${a.raw}`,
            path: 'review', category: { ar: 'اتساق الأرقام', en: 'Numeric consistency' }, method: 'programmatic',
            status: 'needs_verification', priority: shift ? 'high' : 'medium',
            statusReason: {
              ar: 'القيمتان مختلفتان فعليًا، وتحديد الصحيحة منهما يحتاج الرجوع إلى البيانات المعتمدة.',
              en: 'The two values differ; deciding which is correct requires the approved data.',
            },
            title: { ar: `اختلاف نسبة «${iso(row.label)}» بين الملخص والجدول`, en: `"${row.label}" percentage differs between abstract and table` },
            fact: {
              ar: `الملخص يذكر ${iso(absPct)}، والجدول (الصف ${row.row}${b.header ? `، عمود «${iso(b.header)}»` : ''}) يذكر ${iso(tabPct)} للبند نفسه «${iso(row.label)}».`,
              en: `The abstract reports ${absPct}, while the table (row ${row.row}${b.header ? `, column "${b.header}"` : ''}) reports ${tabPct} for the same item "${row.label}".`,
            },
            assessment: shift
              ? { ar: 'الفرق بمضاعفات العشرة، وهذا نمط شائع لخطأ في موضع الفاصلة العشرية. لم يُحدَّد برمجيًا هل القيمتان تخصان المجموعة ونقطة القياس نفسيهما.', en: 'The values differ by a power of ten, a common decimal-point error pattern. Whether both refer to the same group and time point was not determined programmatically.' }
              : { ar: 'لم يُحدَّد برمجيًا هل القيمتان تخصان المجموعة ونقطة القياس نفسيهما؛ قد يكون الاختلاف مقصودًا إذا اختلفت المجموعة.', en: 'Whether both refer to the same group and time point was not determined programmatically; the difference may be intended.' },
            action: { ar: 'راجع البيانات الأصلية وحدد القيمة الصحيحة، ثم وحّدها في الملخص والجدول.', en: 'Check the source data, determine the correct value, and make the abstract and table consistent.' },
            authorData: { ar: 'القيمة الصحيحة من البيانات المعتمدة.', en: 'The correct value from the approved dataset.' },
            fix: { type: 'ratio', label: row.label, abstract: { unitId: p.id, text: absPct }, table: { unitId: b.cellId, text: tabPct } },
            evidence: [
              evidence(ms, 'manuscript', p.id, a.start, a.end, 90),
              evidence(ms, 'manuscript', b.cellId, 0, null),
              evidence(ms, 'manuscript', row.labelCellId, 0, null),
            ],
          }));
        }
      }
    }
  }
  return { info, findings };
}
