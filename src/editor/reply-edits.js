// المرحلة 4ب ← Word: تحويل مسودات الردود المقبولة إلى بنود خطة تعديل.
// القاعدة نفسها: لا يُطبَّق شيء إلا بقبول صريح من المؤلف لكل مسودة على حدة.
// المسودة التي لا تحمل تعديلًا مقترحًا (تحتاج بيانات أو قرارًا) لا تُعدَّل تلقائيًا؛
// تُعلَّم في نسخة المراجعة ليعالجها المؤلف، فلا تختفي من الورق لأنها غير قابلة للأتمتة.
const IMPACT_TEXT = {
  ar: 'يستبدل جملة واحدة في المخطوطة بالصياغة المقترحة في المسودة التي قبلتها. أي تغيير في الأرقام أو درجة اليقين يظهر كتنبيه.',
  en: 'Replaces one sentence in the manuscript with the wording from the draft you accepted. Any change to numbers or certainty is flagged.',
};
const IMPACT_MANUAL = {
  ar: 'لا يُعدَّل تلقائيًا: المسودة لم تقترح نصًا بديلًا. يُعلَّم الموضع في نسخة المراجعة لتعالجه بنفسك.',
  en: 'Not edited automatically: the draft proposed no replacement text. The location is marked in the review copy for you to handle.',
};
const CAT = { ar: 'رد على المحكّمين', en: 'Reviewer response' };

/**
 * @param run تشغيل مسار المقارنة، فيه compare.rows و compare.drafts
 * @returns {{items, decisions, counts:{edits:number, marks:number, skipped:number}}}
 */
export function editsFromDrafts(run, lang = 'ar') {
  const rows = run.compare?.rows || [];
  const drafts = run.compare?.drafts || {};
  const items = []; const decisions = {};
  let edits = 0; let marks = 0; let skipped = 0;

  for (const row of rows) {
    const d = drafts[row.id];
    if (!d || !d.ok || d.decision !== 'accepted') { if (d && d.decision === 'rejected') skipped++; continue; }
    const key = `reply:${row.id}`;
    const who = row.group?.type === 'editor' ? { ar: 'المحرر', en: 'Editor' }
      : row.group?.type === 'reviewer' ? { ar: `المحكّم ${row.group.n}`, en: `Reviewer ${row.group.n}` }
        : { ar: 'عام', en: 'General' };
    const title = {
      ar: `رد على ${who.ar} — التعليق ${row.num}`,
      en: `Response to ${who.en} — comment ${row.num}`,
    };
    if (d.edit?.unitId && d.edit.current && d.edit.proposed) {
      items.push({
        key, findingId: row.id, kind: 'text', path: 'compare', category: CAT, title,
        status: 'pending_edit', priority: 'high',
        current: { text: d.edit.current, label: d.edit.label, unitId: d.edit.unitId },
        proposal: { ar: d.edit.proposed, en: d.edit.proposed },
        impact: IMPACT_TEXT, fix: { type: 'text', unitId: d.edit.unitId, text: d.edit.current },
        comment: row.comment, reply: d.reply,
      });
      decisions[key] = { decision: 'approved', input: { text: d.edit.proposed } };
      edits++;
    } else {
      items.push({
        key, findingId: row.id, kind: 'manual', path: 'compare', category: CAT, title,
        status: 'needs_decision', priority: 'high',
        current: row.location?.unitId ? { text: '', label: row.location.label, unitId: row.location.unitId } : null,
        proposal: d.question ? { ar: d.question, en: d.question } : null,
        impact: IMPACT_MANUAL, fix: null, authorData: d.question ? { ar: d.question, en: d.question } : null,
        comment: row.comment, reply: d.reply,
      });
      decisions[key] = { decision: 'deferred' };
      marks++;
    }
  }
  void lang;
  return { items, decisions, counts: { edits, marks, skipped } };
}
