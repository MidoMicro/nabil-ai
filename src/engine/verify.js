// التحقق البرمجي من الأدلة قبل عرض أي ملاحظة: المعرّف موجود، والمقتطف مطابق حرفيًا لنص الموضع.
import { normalizeSpace } from '../core/text.js';

export function verifyFinding(f, maps) {
  const problems = [];
  const needsEvidence = !['not_applicable'].includes(f.status) && !f.scope;
  if (needsEvidence && f.evidence.length === 0) problems.push('no_evidence');
  for (const ev of f.evidence) {
    const map = maps[ev.role];
    if (!map) { problems.push(`missing_map:${ev.role}`); continue; }
    if (map.version !== ev.version || map.fileName !== ev.fileName) problems.push(`version_mismatch:${ev.unitId}`);
    const u = map.units[ev.unitId];
    if (!u) { problems.push(`unknown_unit:${ev.unitId}`); continue; }
    if (!ev.excerpt || !normalizeSpace(u.text).includes(normalizeSpace(ev.excerpt))) problems.push(`excerpt_mismatch:${ev.unitId}`);
  }
  return { ok: problems.length === 0, problems };
}

/** يفصل الملاحظات الموثقة عن غير الموثقة. غير الموثق لا يُعرض كأنه مؤكد. */
export function verifyAll(findings, maps) {
  const verified = [];
  const rejected = [];
  for (const f of findings) {
    const v = verifyFinding(f, maps);
    if (v.ok) verified.push(f);
    else rejected.push({ finding: f, problems: v.problems });
  }
  return { verified, rejected };
}
