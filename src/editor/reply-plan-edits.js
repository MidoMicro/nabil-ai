// «خطة الرد» ← Word (0.29.0): الاقتراحات المقبولة إلى بنود تعديل.
// - اقتراح بتعديل نصي مقبول ← استبدال جملة واحدة (نفس محرك التجهيز، ونفس التحقق بعده).
// - طلب مقبول بلا نص بديل (مطلوب من المؤلف) ← يُعلَّم موضعه في نسخة المراجعة ولا يُعدَّل.
// - مرجع اعتمده المؤلف ← يُعلَّم عند الجملة مع بيانات المرجع؛ الإدراج في قائمة المراجع وترقيمها يبقى للمؤلف
//   لأن ترتيب الترقيم حسب أول ظهور قد يتغير (البند 6 من مسار التجهيز: لا إعادة ترقيم بلا خريطة تطابق).
import { vancouver } from '../net/ref-search.js';

const IMPACT_TEXT = {
  ar: 'يستبدل جملة واحدة في المخطوطة بالصياغة المقترحة التي قبلتها في «خطة الرد». أي تغيير في الأرقام أو درجة اليقين يظهر كتنبيه.',
  en: 'Replaces one sentence with the wording you accepted in the reply plan. Any change to numbers or certainty is flagged.',
};
const IMPACT_MANUAL = {
  ar: 'لا يُعدَّل تلقائيًا: الطلب يحتاج بيانات أو قرارًا منك. يُعلَّم الموضع في نسخة المراجعة لتعالجه بنفسك.',
  en: 'Not edited automatically: the request needs your data or decision. The location is marked in the review copy.',
};
const IMPACT_REF = {
  ar: 'يُعلَّم عند الجملة: أضف هذا المرجع بنفسك في موضع الاستشهاد وفي قائمة المراجع بالترقيم الصحيح لنمط المجلة.',
  en: 'Marked at the sentence: insert this reference yourself at the citation point and in the reference list, numbered for the journal style.',
};
const CAT = { ar: 'خطة الرد على المحكّمين', en: 'Reviewer reply plan' };

const whoOf = (row) => (row.group?.type === 'editor' ? { ar: 'المحرر', en: 'Editor' } : row.group?.type === 'reviewer' ? { ar: `المحكّم ${row.group.n}`, en: `Reviewer ${row.group.n}` } : { ar: 'عام', en: 'General' });

export function editsFromPlan(run, lang = 'ar') {
  const rp = run.replyPlan || {};
  const drafts = rp.drafts || {}; const dec = rp.decisions || {}; const refs = rp.refs || {};
  const items = []; const decisions = {};
  let edits = 0; let marks = 0; let refsMarked = 0; let skipped = 0;
  for (const row of rp.rows || []) {
    const d = drafts[row.id];
    if (!d?.ok) continue;
    const decision = dec[row.id] || 'pending';
    if (decision === 'rejected') { skipped++; continue; }
    const who = whoOf(row);
    const title = { ar: `رد على ${who.ar} — ${row.id}`, en: `Response to ${who.en} — ${row.id}` };
    if (decision === 'accepted') {
      if (d.edit?.unitId && d.edit.current && d.edit.proposed) {
        const key = `rplan:${row.id}`;
        items.push({
          key, findingId: row.id, kind: 'text', path: 'replyplan', category: CAT, title, status: 'pending_edit', priority: 'high',
          current: { text: d.edit.current, label: d.edit.label, unitId: d.edit.unitId },
          proposal: { ar: d.edit.proposed, en: d.edit.proposed }, impact: IMPACT_TEXT,
          fix: { type: 'text', unitId: d.edit.unitId, text: d.edit.current }, comment: row.comment, reply: d.replyPending,
        });
        decisions[key] = { decision: 'approved', input: { text: d.edit.proposed } };
        edits++;
      } else if (row.location?.unitId) {
        const key = `rplan:${row.id}`;
        const task = d.authorTask || d.explain;
        items.push({
          key, findingId: row.id, kind: 'manual', path: 'replyplan', category: CAT, title, status: 'needs_decision', priority: 'high',
          current: { text: '', label: row.location.label, unitId: row.location.unitId },
          proposal: task ? { ar: task, en: task } : null, impact: IMPACT_MANUAL, fix: null,
          authorData: task ? { ar: task, en: task } : null, comment: row.comment, reply: d.replyPending,
        });
        decisions[key] = { decision: 'deferred' };
        marks++;
      }
    }
    // المرجع المعتمد يُعلَّم مستقلًا عن قرار التعديل (اعتماده قرار المؤلف نفسه)
    const r = refs[row.id]; const cn = d.citationNeed;
    const chosen = r?.chosen && r.candidates.find((c) => c.cid === r.chosen);
    if (chosen && cn?.unitId) {
      const key = `rplanref:${row.id}`;
      const text = vancouver(chosen);
      items.push({
        key, findingId: row.id, kind: 'manual', path: 'replyplan', category: CAT, title: { ar: `${title.ar} — مرجع معتمد`, en: `${title.en} — approved reference` },
        status: 'needs_decision', priority: 'medium', current: { text: '', label: cn.label, unitId: cn.unitId },
        proposal: { ar: text, en: text }, impact: IMPACT_REF, fix: null, authorData: { ar: `أضف المرجع: ${text}`, en: `Add reference: ${text}` },
        comment: row.comment, reply: d.replyPending,
      });
      decisions[key] = { decision: 'deferred' };
      refsMarked++;
    }
  }
  void lang;
  return { items, decisions, counts: { edits, marks, refs: refsMarked, skipped } };
}
