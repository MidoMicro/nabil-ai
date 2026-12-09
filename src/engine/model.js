// نموذج الملاحظة والتسميات الموحدة (عربي/إنجليزي).
import { excerptAround } from '../core/text.js';

export const ENGINE_VERSION = 'engine-0.17.0';
export const RULES_VERSION = 'rules-phase4-2026.11';

export const STATUS = {
  compliant: { ar: 'مطابق', en: 'Compliant' },
  needs_edit: { ar: 'يحتاج تعديلًا', en: 'Needs revision' },
  recommendation: { ar: 'توصية', en: 'Recommendation' },
  needs_verification: { ar: 'يحتاج تحققًا', en: 'Needs verification' },
  needs_author_data: { ar: 'يحتاج بيانات من المؤلف', en: 'Needs author data' },
  not_applicable: { ar: 'غير منطبق', en: 'Not applicable' },
  // المرحلة 4: حالات طلبات المحكّمين
  verified_edit: { ar: 'تم التحقق من التعديل', en: 'Change verified' },
  pending_edit: { ar: 'بانتظار تعديل', en: 'Change pending' },
  needs_decision: { ar: 'يحتاج بيانات أو قرارًا', en: 'Needs data or decision' },
  justified_reply: { ar: 'رد مبرر ينتظر اعتماد المؤلف', en: 'Justified reply awaiting approval' },
};
export const PRIORITY = { high: { ar: 'عالية', en: 'High' }, medium: { ar: 'متوسطة', en: 'Medium' }, low: { ar: 'منخفضة', en: 'Low' } };
export const FOLLOW = { open: { ar: 'مفتوح', en: 'Open' }, done: { ar: 'تم', en: 'Done' }, needs_decision: { ar: 'يحتاج قرارًا', en: 'Needs decision' } };
export const PATHS = { review: { ar: 'مراجعة المخطوطة', en: 'Manuscript review' }, journal: { ar: 'مطابقة شروط المجلة', en: 'Journal compliance' }, replyplan: { ar: 'خطة الرد على المحكّمين', en: 'Reviewer reply plan' }, compare: { ar: 'مقارنة النسخ والرد على المحكّمين', en: 'Version comparison & reviewer response' }, package: { ar: 'فحص حزمة التقديم', en: 'Submission package check' } };
export const METHOD = { programmatic: { ar: 'فحص برمجي', en: 'Programmatic check' }, contextual: { ar: 'تحليل سياقي', en: 'Contextual analysis' }, manual: { ar: 'تحقق يدوي', en: 'Manual verification' } };
export const OBLIGATION = { mandatory: { ar: 'إلزامي', en: 'Mandatory' }, recommended: { ar: 'موصى به', en: 'Recommended' }, unspecified: { ar: 'غير محدد', en: 'Unspecified' } };
export const ARTICLE_TYPES = {
  original: { ar: 'بحث أصلي', en: 'Original research', supported: true },
  narrative_review: { ar: 'مراجعة سردية', en: 'Narrative review', supported: true },
  other: { ar: 'نوع آخر (غير مدعوم بعد)', en: 'Other (not yet supported)', supported: false },
};

/** يبني دليلًا من وحدة في خريطة الأدلة؛ المقتطف يُقتطع من النص الأصلي حرفيًا. */
export function evidence(map, role, unitId, start = 0, end = null, radius = 70) {
  const u = map.units[unitId];
  if (!u) return null;
  const e = end == null ? Math.min(u.text.length, start + 160) : end;
  const excerpt = end == null && start === 0 ? u.text.slice(0, 200) : excerptAround(u.text, start, e, radius);
  return { role, fileName: map.fileName, version: map.version, unitId, label: u.label, excerpt };
}

let counter = 0;
export function resetIds() { counter = 0; }

/**
 * finding: سجل منظم لكل ملاحظة. النصوص بلغتين: fact (واقعة مرصودة) / assessment (تقييم تحريري) / action (اقتراح).
 */
export function makeFinding(f) {
  counter++;
  return {
    id: f.id || `F${String(counter).padStart(3, '0')}`,
    key: f.key, // مفتاح ثابت للمقارنة بين التشغيلات
    path: f.path,
    category: f.category,
    priority: f.priority || 'medium',
    status: f.status,
    statusReason: f.statusReason || null,
    title: f.title,
    fact: f.fact,
    assessment: f.assessment || null,
    action: f.action || null,
    authorData: f.authorData || null,
    requirement: f.requirement || null,
    evidence: (f.evidence || []).filter(Boolean),
    scope: f.scope || null,
    method: f.method || 'programmatic',
    fix: f.fix || null, // بيانات تساعد خطة التعديل (المرحلة 3)
    calculations: f.calculations || null, // حسبات متحقَّق منها (التحليل السياقي)
    followUp: f.followUp || (['compliant', 'not_applicable', 'verified_edit'].includes(f.status) ? 'done' : 'open'),
  };
}
