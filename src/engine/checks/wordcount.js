// عدّ الكلمات: الملخص والنص الرئيسي، ومقارنتهما بحدود الدليل/القالب مع الاستثناءات المعلنة.
import { makeFinding, evidence, OBLIGATION } from '../model.js';
import { describeLimit, EXCLUSION_LABELS } from '../guidelines.js';
import { captionOf } from './figures.js';

/** قاعدة العد: كل سلسلة غير منقطعة تحتوي حرفًا أو رقمًا كلمة واحدة (تعمل للعربية والإنجليزية). */
export function countWords(text) {
  return (text || '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
const COUNT_RULE = {
  ar: 'قاعدة العد: كل كلمة مفصولة بمسافة وتحتوي حرفًا أو رقمًا تُعد كلمة واحدة (مثل عدّ Word تقريبًا).',
  en: 'Counting rule: each space-separated token containing a letter or digit counts as one word (close to Word’s count).',
};

const LABEL_RE = /^\s*([A-Za-z؀-ۿ ]{3,25}?)\s*[:：]\s*/;

export function measureAbstract(ms) {
  const paras = ms.blocks.filter((b) => b.type === 'para' && b.section === 'abstract' && b.text && !(b.isHeading && /^(abstract|summary|الملخص|المستخلص|ملخص)/i.test(b.text)));
  let withLabels = 0;
  let withoutLabels = 0;
  for (const p of paras) {
    let t = p.text.replace(/^\s*(abstract|summary|الملخص|المستخلص)\s*[:：]\s*/i, '');
    withLabels += countWords(t);
    if (p.isHeading) continue; // عنوان فرعي مستقل في الملخص المنظم
    const m = LABEL_RE.exec(t);
    if (m) t = t.slice(m[0].length);
    withoutLabels += countWords(t);
  }
  return { paras, withLabels, withoutLabels };
}

const ALWAYS_OUT = new Set(['front', 'keywords']);
const CATEGORY_OF_SECTION = {
  abstract: 'abstract', keywords: 'keywords', references: 'references', figure_legends: 'figure_legends',
  acknowledgements: 'declarations', funding: 'declarations', conflicts: 'declarations', declarations: 'declarations', front: 'front', tables: 'tables',
};

/** عدّ النص الرئيسي حسب الفئات حتى يمكن تطبيق أي مجموعة استثناءات. */
export function measureMain(ms) {
  const byCat = { body: 0, abstract: 0, keywords: 0, references: 0, figure_legends: 0, declarations: 0, front: 0, tables: 0 };
  for (const b of ms.blocks) {
    if (b.type === 'table') {
      for (const row of b.rows) for (const c of row) byCat.tables += countWords(c.text);
      continue;
    }
    if (!b.text || b.isHeading) continue;
    let cat = CATEGORY_OF_SECTION[b.section] || 'body';
    if (cat === 'body' && captionOf(b.text)) cat = 'figure_legends';
    byCat[cat] += countWords(b.text);
  }
  return byCat;
}

function mainCount(byCat, exclusions) {
  let n = 0;
  for (const [cat, v] of Object.entries(byCat)) {
    if (cat === 'body') { n += v; continue; }
    if (ALWAYS_OUT.has(cat)) continue;
    if (exclusions.includes(cat)) continue;
    n += v;
  }
  return n;
}

const within = (n, r) => (r.min == null || n >= r.min) && (r.max == null || n <= r.max);

function reqEvidence(guides, r) {
  const g = guides.find((x) => x.role === r.source.role);
  if (!g) return null;
  const t = g.map.units[r.source.unitId]?.text || '';
  const s = t.indexOf(r.textOriginal);
  return evidence(g.map, r.source.role, r.source.unitId, Math.max(0, s), s + r.textOriginal.length, 0);
}

function requirementView(r) {
  return {
    text: r.textOriginal, label: r.source.label, fileName: r.source.fileName, version: r.source.version,
    obligation: OBLIGATION[r.obligation], applicability: { ar: r.applicability.ar, en: r.applicability.en },
    limit: { ar: describeLimit(r, 'ar'), en: describeLimit(r, 'en') },
  };
}

/** يختار البنود المنطبقة ويكشف التعارض بين مصدرين (دليل/قالب) أو داخل المصدر نفسه. */
function pickRequirement(all, key) {
  const applicable = all.filter((r) => r.key === key && r.applicability.applies);
  const sig = (r) => `${r.min}|${r.max}|${(r.exclusions || []).join(',')}`;
  const distinct = [...new Map(applicable.map((r) => [sig(r), r])).values()];
  // بند خاص بنوع المقال يتقدم على البند العام من المصدر نفسه
  const specific = distinct.filter((r) => r.applicability.mentions.length);
  const chosen = specific.length ? distinct.filter((r) => r.applicability.mentions.length || !specific.some((s) => s.source.role === r.source.role)) : distinct;
  const limits = new Map(chosen.map((r) => [`${r.min}|${r.max}`, r]));
  return { applicable, chosen, conflict: limits.size > 1 ? [...limits.values()] : null, notForType: all.filter((r) => r.key === key && !r.applicability.applies) };
}

export function checkWordLimits(ms, guides, allReqs) {
  const findings = [];
  const abs = measureAbstract(ms);
  const byCat = measureMain(ms);
  const info = { abstract: { withLabels: abs.withLabels, withoutLabels: abs.withoutLabels }, main: byCat };
  const absEv = abs.paras[0] ? evidence(ms, 'manuscript', abs.paras.find((p) => !p.isHeading)?.id || abs.paras[0].id, 0, null) : null;

  // ===== الملخص =====
  {
    const { chosen, conflict } = pickRequirement(allReqs, 'abstract_words');
    const base = { key: 'journal:abstract_words', path: 'journal', category: { ar: 'طول الملخص', en: 'Abstract length' }, method: 'programmatic' };
    const fact = { ar: `عدد كلمات الملخص: ${abs.withLabels} شاملًا العناوين الفرعية، و${abs.withoutLabels} بدونها.`, en: `Abstract words: ${abs.withLabels} including structured labels, ${abs.withoutLabels} without.` };
    if (conflict) {
      findings.push(makeFinding({
        ...base, status: 'needs_verification', priority: 'medium',
        statusReason: { ar: 'المصادر المرفوعة تذكر حدودًا مختلفة لطول الملخص.', en: 'Uploaded sources state different abstract limits.' },
        title: { ar: 'تعارض في حد كلمات الملخص بين المصادر', en: 'Conflicting abstract word limits between sources' },
        fact,
        requirement: { texts: conflict.map((r) => ({ text: r.textOriginal, label: { ar: `${r.source.fileName} — ${r.source.label.ar}`, en: `${r.source.fileName} — ${r.source.label.en}` }, limit: { ar: describeLimit(r, 'ar'), en: describeLimit(r, 'en') } })) },
        action: { ar: 'حدد المصدر المعتمد (غالبًا أحدث دليل على موقع المجلة) أو استفسر من المجلة، ثم أعد التشغيل.', en: 'Decide which source governs (usually the latest guidelines) or ask the journal, then re-run.' },
        evidence: [absEv, ...conflict.map((r) => reqEvidence(guides, r))],
        method: 'manual',
      }));
    } else if (chosen.length && abs.paras.length) {
      const r = chosen[0];
      const a = within(abs.withLabels, r);
      const b = within(abs.withoutLabels, r);
      const status = a && b ? 'compliant' : !a && !b ? 'needs_edit' : 'needs_verification';
      findings.push(makeFinding({
        ...base, status,
        priority: status === 'compliant' ? 'low' : r.obligation === 'mandatory' ? 'high' : 'medium',
        statusReason: status === 'needs_verification' ? { ar: 'النتيجة تتوقف على احتساب العناوين الفرعية للملخص المنظم، والدليل لا يحدد ذلك.', en: 'The verdict depends on whether structured labels count; the guidelines do not say.' } : null,
        title: status === 'compliant' ? { ar: 'طول الملخص ضمن الحد', en: 'Abstract within word limit' } : { ar: 'طول الملخص يتجاوز الحد', en: 'Abstract exceeds the word limit' },
        fact: { ar: `${fact.ar} الحد: ${describeLimit(r, 'ar')}.`, en: `${fact.en} Limit: ${describeLimit(r, 'en')}.` },
        requirement: requirementView(r),
        action: status === 'needs_edit' ? { ar: `اختصر الملخص بنحو ${abs.withoutLabels - r.max} كلمة على الأقل دون حذف نتائج رئيسية.`, en: `Shorten the abstract by at least ~${abs.withoutLabels - r.max} words without dropping key results.` } : null,
        evidence: [absEv, reqEvidence(guides, r)],
        scope: { ar: COUNT_RULE.ar, en: COUNT_RULE.en },
      }));
    }
  }

  // ===== النص الرئيسي =====
  {
    const { chosen, conflict } = pickRequirement(allReqs, 'main_words');
    const base = { key: 'journal:main_words', path: 'journal', category: { ar: 'طول المقال', en: 'Article length' }, method: 'programmatic' };
    if (conflict) {
      findings.push(makeFinding({
        ...base, status: 'needs_verification', priority: 'medium',
        statusReason: { ar: 'المصادر المرفوعة تذكر حدودًا مختلفة لطول النص ينطبق كلاهما على هذا المشروع.', en: 'Uploaded sources state different applicable length limits.' },
        title: { ar: 'تعارض في حد كلمات النص', en: 'Conflicting main-text word limits' },
        fact: { ar: `كلمات النص الرئيسي (الأقسام فقط): ${byCat.body}.`, en: `Main-text words (body sections only): ${byCat.body}.` },
        requirement: { texts: conflict.map((r) => ({ text: r.textOriginal, label: { ar: `${r.source.fileName} — ${r.source.label.ar}`, en: `${r.source.fileName} — ${r.source.label.en}` }, limit: { ar: describeLimit(r, 'ar'), en: describeLimit(r, 'en') } })) },
        action: { ar: 'حدد البند المعتمد ثم أعد التشغيل.', en: 'Confirm which applies, then re-run.' },
        evidence: conflict.map((r) => reqEvidence(guides, r)),
        scope: COUNT_RULE, method: 'manual',
      }));
    } else if (chosen.length) {
      const r = chosen[0];
      const listed = r.exclusions;
      const exLabel = (l) => (listed || []).map((k) => EXCLUSION_LABELS[k][l]).join(l === 'ar' ? '، ' : ', ');
      let status, n, fact, reason = null;
      if (listed) {
        n = mainCount(byCat, listed);
        status = within(n, r) ? 'compliant' : 'needs_edit';
        fact = {
          ar: `عدد كلمات النص المحتسبة: ${n} (بعد استثناء: ${exLabel('ar')}، كما ينص البند). الحد: ${describeLimit(r, 'ar')}.`,
          en: `Counted words: ${n} (excluding ${exLabel('en')}, as the requirement states). Limit: ${describeLimit(r, 'en')}.`,
        };
      } else {
        const lo = byCat.body;
        const hi = mainCount(byCat, []);
        n = lo;
        const a = within(lo, r);
        const b = within(hi, r);
        status = a && b ? 'compliant' : !a && !b ? 'needs_edit' : 'needs_verification';
        if (status === 'needs_verification') reason = { ar: 'الدليل لا يحدد ما يُستثنى من العدّ، والنتيجة تختلف حسب احتساب الملخص والمراجع والجداول.', en: 'The guidelines do not say what is excluded; the verdict depends on it.' };
        fact = {
          ar: `كلمات الأقسام الرئيسية فقط: ${lo}؛ وشاملة الملخص والمراجع والجداول والتسميات والإقرارات: ${hi}. الحد: ${describeLimit(r, 'ar')}. الدليل لا يذكر استثناءات.`,
          en: `Body sections only: ${lo}; including abstract, references, tables, legends and declarations: ${hi}. Limit: ${describeLimit(r, 'en')}. No exclusions stated.`,
        };
      }
      findings.push(makeFinding({
        ...base, status, statusReason: reason,
        priority: status === 'compliant' ? 'low' : r.obligation === 'mandatory' ? 'high' : 'medium',
        title: status === 'compliant' ? { ar: 'طول المقال ضمن الحد', en: 'Article length within limit' } : status === 'needs_edit' ? { ar: 'طول المقال يتجاوز الحد', en: 'Article exceeds the word limit' } : { ar: 'طول المقال: آلية العد غير محددة', en: 'Article length: counting scope unclear' },
        fact, requirement: requirementView(r),
        action: status === 'needs_edit' ? { ar: `اختصر النص بنحو ${n - r.max} كلمة على الأقل.`, en: `Cut at least ~${n - r.max} words.` } : status === 'needs_verification' ? { ar: 'تحقق من آلية العد لدى المجلة.', en: 'Check the journal’s counting rule.' } : null,
        evidence: [reqEvidence(guides, r)],
        scope: { ar: `${COUNT_RULE.ar} صفحة العنوان والكلمات المفتاحية لا تُحتسب دائمًا. التوزيع: الأقسام ${byCat.body}، الملخص ${byCat.abstract}، المراجع ${byCat.references}، الجداول ${byCat.tables}، التسميات ${byCat.figure_legends}، الإقرارات ${byCat.declarations}.`, en: `${COUNT_RULE.en} Title page and keywords are never counted. Breakdown: body ${byCat.body}, abstract ${byCat.abstract}, references ${byCat.references}, tables ${byCat.tables}, legends ${byCat.figure_legends}, declarations ${byCat.declarations}.` },
      }));
    }
  }
  return { info, findings };
}
