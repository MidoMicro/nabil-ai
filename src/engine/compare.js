// المرحلة 4: مقارنة نسختين من المخطوطة ومطابقة الرد على المحكّمين (فحوص حتمية).
// القاعدة: لا يُعتبر طلب «منفذًا» إلا بدليل من النسخة المعدلة. ادعاء الرد وحده لا يكفي.
import JSZip from 'jszip';
import { normalizeSpace, matchForm, contentTokens, sha256Hex } from '../core/text.js';
import { collectRefs } from './checks/figures.js';
import { makeFinding, evidence, resetIds } from './model.js';

export const COMPARE_VERSION = 'compare-1.0';

export const REQ_STATUS = {
  verified_edit: { ar: 'تم التحقق من التعديل', en: 'Change verified' },
  pending_edit: { ar: 'بانتظار تعديل', en: 'Change pending' },
  needs_decision: { ar: 'يحتاج بيانات أو قرارًا', en: 'Needs data or decision' },
  justified_reply: { ar: 'رد مبرر ينتظر اعتماد المؤلف', en: 'Justified reply awaiting author approval' },
  needs_verification: { ar: 'يحتاج تحققًا', en: 'Needs verification' },
};

// ===== 1) تقسيم التعليقات وخطاب الرد =====
const GROUP_RE = /^\s*(?:(?:the\s+)?(?:handling\s+|associate\s+|academic\s+)?editor(?:'s)?(?:\s+comments?)?|editorial\s+comments?|(?:reviewer|referee)\s*#?\s*(\d+)(?:'s)?(?:\s+comments?)?|المحرر|تعليقات المحرر|(?:المحكّم|المحكم|المراجع)\s*(?:رقم\s*)?(\d+))\s*[:：.]?\s*$/i;
const ITEM_RE = /^\s*(?:(?:comment|point|query|remark|الملاحظة|التعليق|ملاحظة)\s*#?\s*(\d{1,2})\s*[:：.)\-–]?|(\d{1,2})\s*[.):\-–]\s+)/i;
const RESP_RE = /^\s*(?:response|reply|answer|author(?:s|'s)?\s+response|الرد|رد المؤلف|رد المؤلفين)\s*[:：.\-–]\s*/i;

// ترويسة مجموعة في بداية فقرة، يليها نص التعليق في نفس الفقرة (قارئ Word قد يدمج العنوان القصير مع ما بعده).
const GROUP_LEAD_RE = /^\s*(?:(?:the\s+)?(?:handling\s+|associate\s+|academic\s+)?editor(?:'s)?(?:\s+comments?)?|editorial\s+comments?|(?:reviewer|referee)\s*#?\s*(\d+)(?:'s)?(?:\s+comments?)?|المحرر|تعليقات المحرر|(?:المحكّم|المحكم|المراجع)\s*(?:رقم\s*)?(\d+))\s*[:：]\s+(?=\S)/i;

function pushLine(out, unitId, text, offset) {
  const t = text.trim();
  if (!t) return;
  const lead = t.match(GROUP_LEAD_RE);
  if (lead) {
    const head = lead[0].trim();
    out.push({ unitId, text: head, offset });
    out.push({ unitId, text: t.slice(lead[0].length), offset: offset + lead[0].length });
    return;
  }
  out.push({ unitId, text: t, offset });
}

function linesOf(map) {
  const out = [];
  for (const u of Object.values(map.units)) {
    if (u.kind === 'cell') continue;
    if (u.kind === 'page') {
      let off = 0;
      for (const line of u.text.split(/\n+/)) { const t = line.trim(); if (t) pushLine(out, u.id, t, u.text.indexOf(t, off)); off += line.length; }
    } else if (u.text.includes('\n')) {
      // فقرة فيها فواصل أسطر (w:br): كل سطر بند مستقل، وإلا ضاعت ترويسة مثل «Reviewer 1 comments:»
      let off = 0;
      for (const line of u.text.split('\n')) {
        const t = line.trim();
        if (t) pushLine(out, u.id, t, u.text.indexOf(t, off));
        off += line.length + 1;
      }
    } else pushLine(out, u.id, u.text, 0);
  }
  return out;
}

function groupOf(m) {
  if (!m) return null;
  const n = m[1] || m[2];
  return n ? { type: 'reviewer', n: Number(n), id: `R${n}` } : { type: 'editor', n: 0, id: 'E' };
}

/** تعليقات المحرر والمحكّمين بترتيبها ونصها الأصلي. */
export function parseComments(map) {
  const items = [];
  let group = { type: 'general', n: 0, id: 'G' };
  let cur = null;
  let autoN = {};
  for (const l of linesOf(map)) {
    const g = l.text.length <= 60 ? l.text.match(GROUP_RE) : null;
    if (g) { group = groupOf(g); cur = null; continue; }
    if (/^(synthetic|decision letter|dear|sincerely|best regards|yours)/i.test(l.text) && l.text.length < 80 && !cur) continue;
    const it = l.text.match(ITEM_RE);
    if (it) {
      const num = Number(it[1] || it[2]);
      cur = { id: `${group.id}.${num}`, group, num, text: l.text.slice(it[0].length).trim(), units: [{ unitId: l.unitId, start: l.offset, text: l.text }] };
      items.push(cur);
      continue;
    }
    if (cur && group.id === cur.group.id && items.filter((x) => x.group.id === group.id).some((x) => !x.unnumbered)) {
      cur.text += ` ${l.text}`; cur.units.push({ unitId: l.unitId, start: l.offset, text: l.text });
      continue;
    }
    // مجموعة بلا ترقيم: كل فقرة تعليق
    autoN[group.id] = (autoN[group.id] || 0) + 1;
    cur = { id: `${group.id}.${autoN[group.id]}`, group, num: autoN[group.id], text: l.text, units: [{ unitId: l.unitId, start: l.offset, text: l.text }], unnumbered: true };
    items.push(cur);
  }
  // إزالة تكرار المعرفات (ترقيم مكرر داخل نفس المجموعة)
  const seen = {};
  for (const x of items) { seen[x.id] = (seen[x.id] || 0) + 1; if (seen[x.id] > 1) x.id = `${x.id}#${seen[x.id]}`; }
  return items;
}

/** ردود المؤلف من مسودة خطاب الرد، مربوطة بالمجموعة ورقم التعليق. */
export function parseResponses(map) {
  const out = [];
  let group = { type: 'general', n: 0, id: 'G' };
  let num = 0; let cur = null; let inResp = false; let prompt = '';
  for (const l of linesOf(map)) {
    const g = l.text.length <= 60 ? l.text.match(GROUP_RE) : null;
    if (g) { group = groupOf(g); num = 0; cur = null; inResp = false; continue; }
    const it = l.text.match(ITEM_RE);
    if (it && !RESP_RE.test(l.text)) { num = Number(it[1] || it[2]); prompt = l.text.slice(it[0].length).trim(); cur = null; inResp = false; continue; }
    const r = l.text.match(RESP_RE);
    if (r) {
      if (!num) num = (out.filter((x) => x.group.id === group.id).at(-1)?.num || 0) + 1;
      cur = { id: `${group.id}.${num}`, group, num, prompt, text: l.text.slice(r[0].length).trim(), units: [{ unitId: l.unitId, start: l.offset + r[0].length, text: l.text }] };
      out.push(cur); inResp = true; prompt = ''; continue;
    }
    if (inResp && cur) { cur.text += ` ${l.text}`; cur.units.push({ unitId: l.unitId, start: l.offset, text: l.text }); }
  }
  return out;
}

// ===== 2) تصنيف الطلب وادعاءات الرد =====
const FIG_RE = /\b(fig(?:ure)?s?\.?)\s*(\d+)|(?:الشكل|شكل)\s*(?:رقم\s*)?(\d+)/gi;
const TAB_RE = /\b(tables?)\s*(\d+)|(?:الجدول|جدول)\s*(?:رقم\s*)?(\d+)/gi;
const SECTIONS = [
  ['abstract', /\babstract\b|الملخص/i], ['introduction', /\bintroduction\b|\bbackground\b|المقدمة/i], ['methods', /\bmethods?\b|\bmethodology\b|الطرق|المنهجية/i],
  ['results', /\bresults\b|النتائج/i], ['discussion', /\bdiscussion\b|المناقشة/i], ['conclusion', /\bconclusions?\b|الخاتمة|الاستنتاج/i],
];
const ANALYSIS_RE = /\b(?:perform|conduct|run|carry out|add|include|provide|report|repeat|re-?run)\b.{0,50}\b(?:analys[ie]s|sensitivity|subgroup|regression|adjust(?:ed|ment)|power calculation|sample size calculation|experiment|data)\b|(?:أجر|أجروا|إجراء|أضيفوا|أضف)\s.{0,30}(?:تحليل|تجربة|بيانات)/i;
const CLAIM_RE = /\b(?:we\s+)?(?:have\s+|has\s+been\s+|were\s+|was\s+)?(corrected|revised|added|updated|removed|deleted|changed|modified|clarified|included|performed|conducted|replaced|rewritten|rewrote|expanded|amended|fixed|increased|improved|restructured|reorgani[sz]ed|shortened|edited|now\s+(?:state|report|include|describe)s?)\b|(?:صححنا|صحّحنا|عدلنا|عدّلنا|أضفنا|حدثنا|حدّثنا|حذفنا|أجرينا|وضحنا|وضّحنا|أعدنا|غيرنا|غيّرنا|استبدلنا|حسّنّا|حسنا)/i;
const DISAGREE_RE = /\b(respectfully disagree|we (?:believe|think|feel) that|beyond the scope|not (?:possible|feasible)|unable to|cannot|did not|we prefer|we have chosen not)\b|(?:نختلف|خارج نطاق|لا يمكن|تعذر|لم نتمكن)/i;
const THANKS_ONLY = /^\s*(thank you|thanks|we thank|شكرًا|نشكر)[^.]*\.?\s*$/i;

function targetsOf(text) {
  const figs = new Set(); const tabs = new Set(); const secs = new Set();
  for (const m of (text || '').matchAll(FIG_RE)) figs.add(Number(m[2] || m[3]));
  for (const m of (text || '').matchAll(TAB_RE)) tabs.add(Number(m[2] || m[3]));
  for (const [k, re] of SECTIONS) if (re.test(text || '')) secs.add(k);
  return { figures: [...figs], tables: [...tabs], sections: [...secs] };
}

const stripNum = (t) => String(t).replace(/^\s*(?:figure|fig\.?|table|الشكل|شكل|الجدول|جدول)\s*\d+\s*[.:–-]?\s*/i, '');
const quotesIn = (s) => [...(s || '').matchAll(/"([^"]{15,})"|“([^”]{15,})”|«([^»]{15,})»/g)].map((m) => (m[1] || m[2] || m[3]).trim());

// ===== 3) مقارنة النسختين =====
const paraUnits = (map) => Object.values(map.units).filter((u) => u.kind === 'para' && u.section !== 'references');
const jacc = (a, b) => { const A = new Set(a); const B = new Set(b); if (!A.size && !B.size) return 1; let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i); };

export function diffParagraphs(A, B) {
  const a = paraUnits(A); const b = paraUnits(B);
  const key = (u) => matchForm(u.text).toLowerCase();
  const bByKey = new Map();
  for (const u of b) { const k = key(u); if (!bByKey.has(k)) bByKey.set(k, []); bByKey.get(k).push(u); }
  const usedB = new Set(); const unchanged = []; const restA = [];
  for (const u of a) {
    const c = (bByKey.get(key(u)) || []).find((x) => !usedB.has(x.id));
    if (c) { usedB.add(c.id); unchanged.push([u, c]); } else restA.push(u);
  }
  const restB = b.filter((u) => !usedB.has(u.id));
  const modified = []; const removed = [];
  for (const u of restA) {
    const ta = contentTokens(u.text);
    let best = null; let score = 0;
    for (const v of restB) { if (usedB.has(v.id)) continue; const s = jacc(ta, contentTokens(v.text)); if (s > score) { score = s; best = v; } }
    if (best && score >= 0.4) { usedB.add(best.id); modified.push({ a: u, b: best, score }); } else removed.push(u);
  }
  const added = restB.filter((u) => !usedB.has(u.id));
  return { unchanged: unchanged.length, modified, added, removed };
}

function tableTextAfterCaption(map, captionUnitId) {
  const i = map.blocks.findIndex((x) => x.id === captionUnitId);
  if (i < 0) return null;
  for (let j = i + 1; j < Math.min(map.blocks.length, i + 4); j++) if (map.blocks[j].type === 'table') return map.blocks[j].rows.map((r) => r.map((c) => c.text).join('|')).join('\n');
  for (let j = i - 1; j >= Math.max(0, i - 3); j--) if (map.blocks[j].type === 'table') return map.blocks[j].rows.map((r) => r.map((c) => c.text).join('|')).join('\n');
  return null;
}

function inventory(map, kind) {
  const { captions, refs } = collectRefs(map, kind);
  const nums = new Set([...captions.keys(), ...refs.map((r) => r.num)]);
  return { captions, refs, nums };
}

export async function mediaHashes(buf) {
  try {
    const zip = await JSZip.loadAsync(buf);
    const files = Object.keys(zip.files).filter((n) => /^word\/media\//.test(n)).sort();
    const out = [];
    for (const n of files.slice(0, 200)) out.push(await sha256Hex(await zip.file(n).async('arraybuffer')));
    return out;
  } catch { return null; }
}

export function compareVersions(A, B, { mediaA = null, mediaB = null } = {}) {
  const paras = diffParagraphs(A, B);
  const figs = { a: inventory(A, 'figure'), b: inventory(B, 'figure') };
  const tabs = { a: inventory(A, 'table'), b: inventory(B, 'table') };
  const dropped = { figures: [...figs.a.nums].filter((n) => !figs.b.nums.has(n)).sort((x, y) => x - y), tables: [...tabs.a.nums].filter((n) => !tabs.b.nums.has(n)).sort((x, y) => x - y) };
  const addedItems = { figures: [...figs.b.nums].filter((n) => !figs.a.nums.has(n)), tables: [...tabs.b.nums].filter((n) => !tabs.a.nums.has(n)) };
  const capChanged = (inv, n) => { const ca = inv.a.captions.get(n); const cb = inv.b.captions.get(n); if (!ca || !cb) return null; return normalizeSpace(A.units[ca.unitId]?.text) !== normalizeSpace(B.units[cb.unitId]?.text); };
  // الجملة التي تحتوي الإحالة فقط (حتى لا يُحسب تغيير جملة مجاورة تغييرًا في الشكل)
  const sentenceAt = (t, i) => { let s0 = i; while (s0 > 0 && !/[.!?؟]\s/.test(t.slice(s0 - 2, s0))) s0--; let e0 = i; while (e0 < t.length && !/[.!?؟]/.test(t[e0])) e0++; return normalizeSpace(t.slice(s0, e0 + 1)); };
  const refsText = (map, inv, n) => inv.refs.filter((r) => r.num === n).map((r) => sentenceAt(map.units[r.unitId].text, r.start)).sort().join('\n');
  const figureChange = (n) => {
    if (!figs.b.nums.has(n)) return { kind: 'dropped' };
    const cap = capChanged(figs, n);
    const refs = refsText(A, figs.a, n) !== refsText(B, figs.b, n);
    return { kind: cap || refs ? 'text_changed' : 'no_text_change', caption: cap, refs, media: mediaA && mediaB ? (mediaA.join() !== mediaB.join() ? 'changed' : 'same') : 'unknown' };
  };
  const tableChange = (n) => {
    if (!tabs.b.nums.has(n)) return { kind: 'dropped' };
    const ca = tabs.a.captions.get(n); const cb = tabs.b.captions.get(n);
    const ta = ca ? tableTextAfterCaption(A, ca.unitId) : null; const tb = cb ? tableTextAfterCaption(B, cb.unitId) : null;
    const cap = capChanged(tabs, n);
    const cells = ta != null && tb != null ? ta !== tb : null;
    return { kind: cap || cells ? 'text_changed' : cells === null && cap === null ? 'unknown' : 'no_text_change', caption: cap, cells };
  };
  const changedIn = (section) => [
    ...paras.modified.filter((m) => m.b.section === section).map((m) => ({ type: 'modified', unit: m.b, from: m.a })),
    ...paras.added.filter((u) => u.section === section).map((u) => ({ type: 'added', unit: u })),
    ...paras.removed.filter((u) => u.section === section).map((u) => ({ type: 'removed', unit: u, side: 'a' })),
  ];
  return {
    paras, dropped, addedItems, figureChange, tableChange, changedIn, figs, tabs,
    summary: {
      unchanged: paras.unchanged, modified: paras.modified.length, added: paras.added.length, removed: paras.removed.length,
      droppedFigures: dropped.figures, droppedTables: dropped.tables,
      media: mediaA && mediaB ? { a: mediaA.length, b: mediaB.length, changed: mediaA.join() !== mediaB.join() } : null,
    },
  };
}

// ===== 4) التحقق من كل طلب =====
const T = (ar, en) => ({ ar, en });

/**
 * @returns {{ rows, findings }} rows = جدول المتابعة؛ findings = ملاحظات موحدة للواجهة والتقرير
 */

/**
 * يربط كل تعليق بردّه.
 * الربط بالرقم آمن فقط إذا كانت تعليقات المجموعة مرقّمة في ملف المحكّم نفسه.
 * إذا كان الترقيم مُصطنعًا (رقّمه القارئ تلقائيًا لأن المصدر غير مرقّم) فالربط بالرقم
 * قد يُسند ردًّا إلى طلب آخر ويُنتج حالة «تم التحقق» بلا دليل، فيُستبدل بتشابه النص.
 */
export function alignResponses(comments, responses) {
  const map = new Map(); // commentId -> { response, by, score }
  const byGroup = {};
  for (const c of comments) (byGroup[c.group.id] = byGroup[c.group.id] || { comments: [], responses: [] }).comments.push(c);
  for (const r of responses) (byGroup[r.group.id] = byGroup[r.group.id] || { comments: [], responses: [] }).responses.push(r);

  for (const [, g] of Object.entries(byGroup)) {
    if (!g.comments.length || !g.responses.length) continue;
    const synthetic = g.comments.some((c) => c.unnumbered);
    if (!synthetic) {
      const byNum = new Map(g.responses.map((r) => [r.num, r]));
      for (const c of g.comments) { const r = byNum.get(c.num); if (r) map.set(c.id, { response: r, by: 'number', score: 1 }); }
      continue;
    }
    // ترقيم مُصطنع: طابق بتشابه النص بين التعليق ونص الطلب المعاد في خطاب الرد
    const pairs = [];
    for (const c of g.comments) for (const r of g.responses) {
      const target = (r.prompt && r.prompt.length > 20 ? r.prompt : r.text) || '';
      pairs.push({ c, r, s: jacc(contentTokens(c.text), contentTokens(target)) });
    }
    pairs.sort((a, b) => b.s - a.s);
    const usedC = new Set(); const usedR = new Set();
    for (const p of pairs) {
      if (p.s < 0.15) break;
      if (usedC.has(p.c.id) || usedR.has(p.r.id)) continue;
      usedC.add(p.c.id); usedR.add(p.r.id);
      map.set(p.c.id, { response: p.r, by: 'text', score: p.s });
    }
  }
  return map;
}

export function verifyRequests({ comments, responses, cmp, maps }) {
  resetIds();
  const { original: A, revised: B } = maps;
  const rows = []; const findings = [];
  const aligned = alignResponses(comments, responses);
  const cat = T('الرد على المحكّمين', 'Reviewer response');
  const evC = (c) => evidence(maps.comments, 'comments', c.units[0].unitId, c.units[0].start, c.units[0].start + Math.min(c.units[0].text.length, 160), 0);
  const evR = (r) => (r && maps.response ? evidence(maps.response, 'response', r.units[0].unitId, r.units[0].start, r.units[0].start + Math.min(r.text.length, 160), 0) : null);
  const evB = (u) => evidence(B, 'revised', u.id, 0, Math.min(u.text.length, 180), 0);
  const evA = (u) => evidence(A, 'original', u.id, 0, Math.min(u.text.length, 180), 0);

  for (const c of comments) {
    const link = aligned.get(c.id) || null;
    const r = link?.response || null;
    const rText = r?.text || '';
    const weakLink = link && link.by === 'text' && link.score < 0.4;
    const tgt = targetsOf(c.text);
    const rt = targetsOf(rText);
    const targets = { figures: [...new Set([...tgt.figures, ...rt.figures])], tables: [...new Set([...tgt.tables, ...rt.tables])], sections: [...new Set([...tgt.sections, ...rt.sections])] };
    const claims = CLAIM_RE.test(rText.replace(/\b(?:the\s+)?revised\s+(?:manuscript|version|paper|text|draft|submission)\b|(?:النسخة|المخطوطة)\s+المعدلة/gi, ''));
    const analysis = ANALYSIS_RE.test(c.text);
    const kw = new Set([...contentTokens(c.text), ...contentTokens(rText)]);
    const ev = []; const notes = []; let status; let reason; let location = null; let priority = 'medium';

    // أدلة التعديل
    const sectionHits = targets.sections.flatMap((s) => cmp.changedIn(s)).filter((h) => h.type !== 'removed' && contentTokens(h.unit.text).some((t) => kw.has(t)));
    const quoted = quotesIn(rText).filter((q) => q.length >= 15);
    const quoteHits = quoted.map((q) => Object.values(B.units).find((u) => normalizeSpace(u.text).includes(normalizeSpace(q)))).filter(Boolean);
    const figStates = targets.figures.map((n) => ({ n, ...cmp.figureChange(n) }));
    const tabStates = targets.tables.map((n) => ({ n, ...cmp.tableChange(n) }));
    const droppedTarget = [...figStates.filter((x) => x.kind === 'dropped').map((x) => T(`الشكل ${x.n}`, `Figure ${x.n}`)), ...tabStates.filter((x) => x.kind === 'dropped').map((x) => T(`الجدول ${x.n}`, `Table ${x.n}`))];

    if (!r) {
      status = 'pending_edit'; priority = 'high';
      reason = T('لا يوجد رد على هذا التعليق في مسودة خطاب الرد.', 'No reply to this comment was found in the draft response letter.');
    } else if (analysis) {
      const anaHits = [...cmp.paras.modified.map((m) => m.b), ...cmp.paras.added].filter((u) => /analys|sensitiv|subgroup|regression|adjust|تحليل/i.test(u.text) && contentTokens(u.text).some((t) => kw.has(t)));
      if (anaHits.length) { status = 'verified_edit'; ev.push(...anaHits.slice(0, 2).map(evB)); location = anaHits[0]; reason = T('وُجد نص جديد أو معدّل في النسخة المعدلة يخص التحليل المطلوب. تحقق من أن النتائج نفسها صحيحة.', 'New or changed text about the requested analysis was found in the revised version. Check that the results themselves are correct.'); }
      else {
        status = 'needs_decision'; priority = 'high';
        reason = claims
          ? T('التعليق يطلب تحليلًا أو بيانات جديدة، والرد يذكر تنفيذه، لكن لم يُعثر في النسخة المعدلة على أي نص جديد يصف هذا التحليل أو نتائجه. البرنامج لا يفترض أن التحليل أُجري.', 'The comment asks for a new analysis or data and the reply says it was done, but no new text describing this analysis or its results was found in the revised version. The app does not assume the analysis was performed.')
          : T('التعليق يطلب تحليلًا أو بيانات جديدة غير متوفرة في النسخة المعدلة. يحتاج قرار المؤلف: إجراء التحليل، أو رد مبرر بالقيود.', 'The comment asks for a new analysis or data not present in the revised version. Author decision needed: perform it, or reply with justified limitations.');
        notes.push(T('لا تكتب في الرد «أجرينا» قبل إضافة التحليل ونتائجه إلى المخطوطة.', 'Do not write “we performed” in the reply until the analysis and its results are in the manuscript.'));
      }
    } else if (droppedTarget.length) {
      status = 'pending_edit'; priority = 'high';
      reason = T(`${droppedTarget.map((x) => x.ar).join('، ')} غير موجود في النسخة المعدلة (لا تسمية ولا إحالة)، بينما التعليق والرد يتعلقان به.`, `${droppedTarget.map((x) => x.en).join(', ')} is absent from the revised version (no caption or citation), while the comment and reply concern it.`);
    } else if (claims) {
      const figOk = figStates.filter((x) => x.kind === 'text_changed'); const figNo = figStates.filter((x) => x.kind === 'no_text_change');
      const tabOk = tabStates.filter((x) => x.kind === 'text_changed'); const tabNo = tabStates.filter((x) => x.kind === 'no_text_change');
      const hits = [...quoteHits, ...sectionHits.map((h) => h.unit)];
      if (figOk.length || tabOk.length || hits.length) {
        status = 'verified_edit';
        if (hits.length) { ev.push(...hits.slice(0, 2).map(evB)); location = hits[0]; }
        for (const x of figOk) { const cb = cmp.figs.b.captions.get(x.n); if (cb) { ev.push(evB(B.units[cb.unitId])); location = location || B.units[cb.unitId]; } }
        for (const x of tabOk) { const cb = cmp.tabs.b.captions.get(x.n); if (cb) { ev.push(evB(B.units[cb.unitId])); location = location || B.units[cb.unitId]; } }
        reason = T('وُجد تغيير في النسخة المعدلة في الموضع الذي يذكره الطلب أو الرد.', 'A change was found in the revised version at the location the request or reply refers to.');
        if (figNo.length || tabNo.length) notes.push(T('جزء من الأهداف المذكورة لم يتغير نصه؛ راجعه.', 'Some named targets show no text change; review them.'));
      } else if (figNo.length || tabNo.length) {
        status = 'pending_edit'; priority = 'high';
        const what = [...figNo.map((x) => T(`الشكل ${x.n}`, `Figure ${x.n}`)), ...tabNo.map((x) => T(`الجدول ${x.n}`, `Table ${x.n}`))];
        const media = figNo.some((x) => x.media === 'changed') ? T(' تغيّرت ملفات الصور داخل المستند، لكن لا يمكن ربطها برقم الشكل برمجيًا.', ' Embedded image files changed, but they cannot be mapped to a figure number programmatically.') : figNo.length ? T(' لم يتغير أي ملف صورة داخل المستند.', ' No embedded image file changed either.') : T('', '');
        reason = T(`الرد يذكر تعديلًا، لكن تسمية ${what.map((x) => x.ar).join('، ')} وإحالاته في النسخة المعدلة مطابقة للأصل.${media.ar} إذا كان التعديل داخل ملف صورة منفصل فتحقق يدويًا.`, `The reply states a change, but the caption and citations of ${what.map((x) => x.en).join(', ')} are identical to the original.${media.en} If the change is inside a separate image file, verify manually.`);
        for (const x of figNo) { const cb = cmp.figs.b.captions.get(x.n); if (cb) ev.push(evB(B.units[cb.unitId])); }
        for (const x of tabNo) { const cb = cmp.tabs.b.captions.get(x.n); if (cb) ev.push(evB(B.units[cb.unitId])); }
      } else if (targets.sections.length || quoted.length) {
        status = 'pending_edit'; priority = 'high';
        reason = T('الرد يذكر تعديلًا، لكن لم يُعثر على نص معدّل أو جديد مرتبط به في القسم المذكور من النسخة المعدلة.', 'The reply states a change, but no related changed or new text was found in the named section of the revised version.');
      } else {
        status = 'needs_verification';
        reason = T('الرد يذكر تعديلًا دون تحديد موضعه (قسم أو شكل أو جدول)، فلا يمكن ربطه بتغيير محدد. تحقق يدويًا وأضف الموضع في الرد.', 'The reply states a change without naming its location (section, figure or table), so it cannot be linked to a specific change. Verify manually and add the location to the reply.');
      }
    } else if (DISAGREE_RE.test(rText)) {
      status = 'justified_reply';
      reason = T('الرد يشرح عدم إجراء التعديل. يحتاج اعتماد المؤلف لصياغته ومبرراته.', 'The reply explains why no change was made. Needs the author’s approval of its wording and reasoning.');
    } else if (THANKS_ONLY.test(rText) || rText.split(/\s+/).length < 6) {
      status = 'needs_verification';
      reason = T('الرد قصير أو شكر فقط، ولا يذكر إجراءً أو مبررًا.', 'The reply is short or only thanks the reviewer, without an action or reasoning.');
    } else {
      status = 'justified_reply';
      reason = T('الرد لا يذكر تعديلًا في المخطوطة. يحتاج اعتماد المؤلف.', 'The reply does not state a change to the manuscript. Needs author approval.');
    }

    if (weakLink) notes.push(T('تعليقات هذا المحكّم غير مرقّمة في ملفه، فرُبط التعليق بالرد عبر تشابه النص لا عبر الرقم، والتشابه ضعيف. أكّد أن هذا هو الرد الصحيح قبل الاعتماد على الحالة.', 'This reviewer’s comments are unnumbered in the source file, so the reply was matched by text similarity rather than by number, and the similarity is weak. Confirm this is the right reply before relying on the status.'));

    const row = {
      id: c.id, group: c.group, num: c.num, comment: c.text, response: rText || null, status, reason, notes,
      link: link ? { responseId: link.response.id, by: link.by, score: Number(link.score.toFixed(2)) } : null,
      targets, analysis, claims,
      location: location ? { unitId: location.id, label: location.label } : null,
      evidenceUnits: ev.map((e) => e.unitId),
    };
    rows.push(row);
    const groupName = c.group.type === 'editor' ? T('المحرر', 'Editor') : c.group.type === 'reviewer' ? T(`المحكّم ${c.group.n}`, `Reviewer ${c.group.n}`) : T('عام', 'General');
    findings.push(makeFinding({
      id: `Q${String(rows.length).padStart(3, '0')}`,
      key: `compare:${c.id}`, path: 'compare', category: cat, method: 'programmatic',
      status, priority: status === 'verified_edit' ? 'low' : priority,
      statusReason: reason,
      title: T(`${groupName.ar} — التعليق ${c.num}: ${REQ_STATUS[status].ar}`, `${groupName.en} — comment ${c.num}: ${REQ_STATUS[status].en}`),
      fact: T(`التعليق: «${c.text.slice(0, 220)}${c.text.length > 220 ? '…' : ''}»${r ? ` — الرد: «${rText.slice(0, 200)}${rText.length > 200 ? '…' : ''}»` : ' — لا يوجد رد.'}`, `Comment: "${c.text.slice(0, 220)}${c.text.length > 220 ? '…' : ''}"${r ? ` — Reply: "${rText.slice(0, 200)}${rText.length > 200 ? '…' : ''}"` : ' — no reply.'}`),
      assessment: reason,
      action: status === 'verified_edit'
        ? T('اذكر في الرد موضع التعديل في النسخة المعدلة.', 'State the location of the change in the reply.')
        : status === 'pending_edit' ? T('نفّذ التعديل في المخطوطة أو عدّل الرد ليطابق ما تم فعلًا.', 'Make the change in the manuscript or edit the reply to match what was actually done.')
          : status === 'needs_decision' ? T('قرر: إجراء المطلوب وإضافته للمخطوطة، أو رد مبرر يعتمده المؤلفون.', 'Decide: do what is requested and add it to the manuscript, or give a justified reply approved by the authors.')
            : T('راجع الرد واعتمده.', 'Review and approve the reply.'),
      authorData: status === 'needs_decision' ? T('هل أُجري التحليل فعلًا؟ إن نعم: النتائج وموضع إضافتها. إن لا: سبب عدم إجرائه.', 'Was the analysis actually done? If yes: the results and where they were added. If not: the reason.') : null,
      evidence: [evC(c), evR(r), ...ev].filter(Boolean),
    }));
  }

  // أشكال وجداول سقطت من النسخة المعدلة (بغض النظر عن التعليقات)
  for (const [kind, list, inv] of [['figure', cmp.dropped.figures, cmp.figs.a], ['table', cmp.dropped.tables, cmp.tabs.a]]) {
    for (const n of list) {
      const cap = inv.captions.get(n); const ref = inv.refs.find((x) => x.num === n);
      const u = A.units[(cap || ref).unitId];
      const name = kind === 'figure' ? T(`الشكل ${n}`, `Figure ${n}`) : T(`الجدول ${n}`, `Table ${n}`);
      const asked = rows.filter((x) => (kind === 'figure' ? x.targets.figures : x.targets.tables).includes(n)).map((x) => x.id);
      // هل اختفى الرقم لأن العنصر حُذف فعلًا، أم لأن عنصرًا قبله حُذف فأُعيد الترقيم؟
      const invB = kind === 'figure' ? cmp.figs.b : cmp.tabs.b;
      const capText = cap ? stripNum(A.units[cap.unitId]?.text || '') : '';
      let moved = null;
      if (capText) {
        for (const [m, cb] of invB.captions) {
          if (m >= n) continue;
          const sim = jacc(contentTokens(capText), contentTokens(stripNum(B.units[cb.unitId]?.text || '')));
          if (sim >= 0.6 && (!moved || sim > moved.sim)) moved = { num: m, sim, unitId: cb.unitId };
        }
      }
      const movedName = moved ? (kind === 'figure' ? T(`الشكل ${moved.num}`, `Figure ${moved.num}`) : T(`الجدول ${moved.num}`, `Table ${moved.num}`)) : null;
      findings.push(makeFinding({
        id: `Q${String(findings.length + 1).padStart(3, '0')}`,
        key: `compare:dropped:${kind}:${n}`, path: 'compare', category: T('مقارنة النسخ', 'Version comparison'), method: 'programmatic',
        status: 'needs_verification', priority: moved ? 'medium' : 'high',
        title: moved
          ? T(`${name.ar} لم يعد موجودًا بهذا الرقم (يرجّح إعادة ترقيم)`, `${name.en} no longer exists under this number (renumbering likely)`)
          : T(`${name.ar} سقط من النسخة المعدلة`, `${name.en} is missing from the revised version`),
        fact: moved
          ? T(`لا توجد تسمية ولا إحالة باسم ${name.ar} في النسخة المعدلة، لكن تسمية ${movedName.ar} في النسخة المعدلة تطابق نص تسمية ${name.ar} في الأصل بنسبة ${Math.round(moved.sim * 100)}%.${asked.length ? ` التعليقات المرتبطة: ${asked.join('، ')}.` : ''}`, `No caption or citation for ${name.en} exists in the revised version, but the caption of ${movedName.en} there matches the original caption of ${name.en} at ${Math.round(moved.sim * 100)}%.${asked.length ? ` Related comments: ${asked.join(', ')}.` : ''}`)
          : T(`${name.ar} موجود في النسخة الأصلية (تسمية أو إحالة) ولا يظهر في النسخة المعدلة.${asked.length ? ` التعليقات المرتبطة: ${asked.join('، ')}.` : ''}`, `${name.en} appears in the original (caption or citation) but not in the revised version.${asked.length ? ` Related comments: ${asked.join(', ')}.` : ''}`),
        assessment: moved
          ? T('الأرجح أن عنصرًا سابقًا حُذف فأُعيد ترقيم ما بعده، لا أن هذا العنصر حُذف. تطابق التسمية قرينة لا إثبات؛ المحتوى داخل الصورة خارج نطاق الفحص.', 'Most likely an earlier item was removed and the rest were renumbered, rather than this item being deleted. Caption similarity is an indication, not proof; content inside the image is out of scope.')
          : T('حذف شكل أو جدول تغيير علمي يحتاج قرارًا صريحًا من المؤلف، وغالبًا ذكره في الرد على المحكّمين.', 'Removing a figure or table is a scientific change that needs an explicit author decision and is usually mentioned in the reply.'),
        action: moved
          ? T(`تأكد أن كل الإحالات في النص تشير إلى الرقم الجديد، وأن الرد على المحكّمين يذكر الرقم الصحيح بعد إعادة الترقيم.`, 'Check that every in-text citation points to the new number, and that the reply to reviewers uses the number after renumbering.')
          : T('أعده إن كان حذفه غير مقصود، أو اذكر الحذف وسببه في الرد وأعد ترقيم ما بعده.', 'Restore it if removal was unintended, or state the removal and reason in the reply and renumber subsequent items.'),
        evidence: [evA(u)],
        scope: T('بحثت في كل فقرات النسخة المعدلة عن تسمية أو إحالة بنفس الرقم.', 'Searched all paragraphs of the revised version for a caption or citation with the same number.'),
      }));
    }
  }
  return { rows, findings };
}

/** تشغيل كامل من الخرائط المقروءة. */
export async function runCompare({ A, B, C, R = null, bufA = null, bufB = null }) {
  const comments = parseComments(C);
  const responses = R ? parseResponses(R) : [];
  const [mediaA, mediaB] = bufA && bufB ? await Promise.all([mediaHashes(bufA), mediaHashes(bufB)]) : [null, null];
  const cmp = compareVersions(A, B, { mediaA, mediaB });
  const maps = { original: A, revised: B, comments: C, ...(R ? { response: R } : {}) };
  const { rows, findings } = verifyRequests({ comments, responses, cmp, maps });
  const linked = new Set(rows.map((x) => x.link?.responseId).filter(Boolean));
  const unmatched = responses.filter((r) => !linked.has(r.id)).map((r) => r.id);
  return { version: COMPARE_VERSION, comments, responses, rows, findings, summary: cmp.summary, unmatchedResponses: unmatched, maps };
}
