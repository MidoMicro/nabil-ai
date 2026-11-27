// خطة التعديل: تحويل ملاحظات التشغيل إلى بنود قابلة للاعتماد، ثم إلى عمليات تعديل.
// القاعدة: لا يُطبَّق شيء إلا بموافقة صريحة، ولا يُملأ أي نقص بقيمة افتراضية.
import { DECLARATIONS } from '../engine/guidelines.js';
import { normalizeDigits } from '../core/text.js';

export const DECISIONS = ['pending', 'approved', 'rejected', 'deferred'];

const IMPACT = {
  keywords: { ar: 'يغيّر محتوى سطر الكلمات المفتاحية فقط.', en: 'Changes the keywords line only.' },
  ratio: { ar: 'يغيّر رقمًا علميًا. لا يُطبَّق إلا بعد الرجوع إلى البيانات الأصلية واعتمادك الصريح.', en: 'Changes a scientific number. Applied only after you check the source data and approve explicitly.' },
  caption: { ar: 'يضيف فقرة تسمية جديدة بنصك أنت؛ لا يغيّر نصًا موجودًا.', en: 'Adds a new caption paragraph with your own text; existing text is unchanged.' },
  declaration: { ar: 'يضيف عنوانًا وفقرة إقرار بنصك أنت قبل قائمة المراجع.', en: 'Adds a heading and a statement paragraph with your text before the references.' },
  text: { ar: 'يستبدل جملة واحدة بصياغتك. أي تغيير في الأرقام أو درجة اليقين يظهر كتنبيه.', en: 'Replaces one sentence with your wording. Any change to numbers or certainty is flagged.' },
  manual: { ar: 'لا يُعدَّل تلقائيًا. عند الموافقة أو التأجيل يُعلَّم الموضع بالأصفر في نسخة المراجعة لتعالجه بنفسك.', en: 'Not edited automatically. If approved or deferred, the location is highlighted yellow in the review copy for you to handle.' },
};

const CAPTION_PREFIX = { figure: { en: 'Figure', ar: 'الشكل' }, table: { en: 'Table', ar: 'الجدول' } };

/** بنود الخطة من ملاحظات تحتاج إجراء. */
export function buildPlan(run) {
  const items = [];
  for (const f of run.findings) {
    if (['compliant', 'not_applicable'].includes(f.status)) continue;
    const ev = f.evidence.find((e) => e.role === 'manuscript');
    const kind = f.fix?.type || 'manual';
    items.push({
      key: f.key, findingId: f.id, kind, path: f.path, category: f.category, title: f.title, status: f.status, priority: f.priority,
      current: ev ? { text: ev.excerpt, label: ev.label, unitId: ev.unitId } : null,
      proposal: f.action, requirement: f.requirement, impact: IMPACT[kind] || IMPACT.manual, fix: f.fix,
      authorData: f.authorData,
    });
  }
  const rank = { ratio: 0, keywords: 1, caption: 2, declaration: 3, text: 4, manual: 5 };
  items.sort((a, b) => rank[a.kind] - rank[b.kind]);
  return items;
}

const nums = (s) => (normalizeDigits(s || '').match(/\d+(?:\.\d+)?/g) || []);
export function numbersChanged(a, b) {
  const x = nums(a).sort().join('|'); const y = nums(b).sort().join('|');
  return x !== y;
}
const CERTAINTY = /\b(may|might|could|possibly|suggest(?:s|ed)?|associated|association|likely)\b|قد|ربما|يشير|ارتبط|ارتباط|يحتمل/gi;
export function certaintyChanged(a, b) {
  const x = (a.match(CERTAINTY) || []).length; const y = (b.match(CERTAINTY) || []).length;
  return x !== y;
}

/** هل مدخلات البند تكفي للموافقة؟ */
export function inputValid(item, input = {}) {
  switch (item.kind) {
    case 'keywords': {
      const n = (input.keep || []).length;
      return n > 0 && (item.fix.max == null || n <= item.fix.max) && (item.fix.min == null || n >= item.fix.min);
    }
    case 'ratio': return input.choice === 'abstract' || input.choice === 'table' || (input.choice === 'custom' && /\d/.test(input.custom || ''));
    case 'caption': return (input.text || '').trim().length >= 3;
    case 'declaration': return (input.text || '').trim().length >= 3;
    case 'text': return (input.text || '').trim().length > 0 && input.text.trim() !== item.fix.text;
    default: return true;
  }
}

/**
 * يحوّل القرارات إلى عمليات تعديل.
 * @returns {{ ops, applied: item[], markers: item[] }}
 */
export function opsFromPlan(items, decisions, layout, lang) {
  const ops = [];
  const declParas = [];
  const msLang = layout?.msLang || 'en';
  const noteLabel = (item) => (lang === 'ar' ? `قرار المؤلف: ${item.title.ar}` : `Author decision: ${item.title.en}`);
  for (const item of items) {
    const d = decisions[item.key] || { decision: 'pending' };
    const input = d.input || {};
    const approved = d.decision === 'approved' && inputValid(item, input);
    const needsMark = d.decision === 'deferred' || d.decision === 'pending' || (d.decision === 'approved' && (item.kind === 'manual' || !inputValid(item, input)));
    if (approved && item.kind !== 'manual') {
      const f = item.fix;
      if (item.kind === 'keywords') {
        const keep = input.keep;
        const end = /\.\s*$/.test(f.listText) ? '.' : '';
        ops.push({ id: item.key, type: 'replace', unitId: f.unitId, oldText: f.listText, newText: keep.join(f.sep) + end });
      } else if (item.kind === 'ratio') {
        if (input.choice === 'table') ops.push({ id: item.key, type: 'replace', unitId: f.abstract.unitId, oldText: f.abstract.text, newText: f.table.text });
        else if (input.choice === 'abstract') ops.push({ id: item.key, type: 'replace', unitId: f.table.unitId, oldText: f.table.text, newText: f.abstract.text });
        else {
          ops.push({ id: `${item.key}#abs`, type: 'replace', unitId: f.abstract.unitId, oldText: f.abstract.text, newText: input.custom.trim() });
          ops.push({ id: `${item.key}#tab`, type: 'replace', unitId: f.table.unitId, oldText: f.table.text, newText: input.custom.trim() });
        }
      } else if (item.kind === 'caption') {
        const pre = CAPTION_PREFIX[f.kind][msLang];
        const sep = msLang === 'ar' ? ': ' : '. ';
        ops.push({ id: item.key, type: 'insertAfter', unitId: f.afterUnitId, paragraphs: [{ text: `${pre} ${f.num}${sep}${input.text.trim()}`, refUnitId: f.styleUnitId }] });
      } else if (item.kind === 'declaration') {
        declParas.push({ text: DECLARATIONS[f.declaration][msLang], refUnitId: layout.headingRefId || layout.refsHeadingId, heading: true, key: item.key });
        declParas.push({ text: input.text.trim(), refUnitId: layout.bodyRefId, key: item.key });
      } else if (item.kind === 'text') {
        ops.push({ id: item.key, type: 'replace', unitId: f.unitId, oldText: f.text, newText: input.text.trim() });
      }
    }
    if (needsMark && d.decision !== 'rejected') {
      if (item.current?.unitId) ops.push({ id: `${item.key}#mark`, type: 'mark', unitId: item.current.unitId, note: noteLabel(item) });
      else ops.push({ id: `${item.key}#mark`, type: 'markBefore', unitId: layout?.refsHeadingId || null, refUnitId: layout?.bodyRefId, note: noteLabel(item) });
    }
  }
  if (declParas.length) ops.push({ id: 'declarations', type: 'insertBefore', unitId: layout?.refsHeadingId || null, paragraphs: declParas, keys: [...new Set(declParas.map((p) => p.key))] });
  return { ops };
}

/** ملخص التغييرات لكل بند (للسجل والواجهة). */
export function describeOps(items, decisions, results) {
  const byId = new Map(results.map((r) => [r.id, r]));
  return items.map((item) => {
    const d = decisions[item.key] || { decision: 'pending' };
    const own = results.filter((r) => r.id === item.key || r.id.startsWith(`${item.key}#`) && !r.id.endsWith('#mark'));
    const decl = byId.get('declarations');
    const applied = item.kind === 'declaration' ? !!(decl?.ok && d.decision === 'approved' && inputValid(item, d.input)) : own.length > 0 && own.every((r) => r.ok);
    const failed = own.find((r) => !r.ok);
    return { key: item.key, decision: d.decision, applied, failedReason: failed?.reason || null, item, input: d.input || {} };
  });
}
