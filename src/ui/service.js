// منطق المشاريع: إنشاء، رفع إصدارات، تشغيل، متابعة. مصدر الحقيقة هو قاعدة البيانات المحلية لا واجهة العرض.
import * as db from '../store/db.js';
import { sha256Hex, uid } from '../core/text.js';
import { sniffType, checkSize, FileRejected } from '../readers/guard.js';
import { runAnalysis } from '../engine/run.js';
import { buildPlan } from '../editor/plan.js';
import { prepareManuscript } from '../editor/prepare.js';
import { changesLogBuffer } from '../report/changes-log.js';
import { readDocx } from '../readers/docx.js';
import { buildPacket, runContextual, sectionNames, translateFindings } from '../ai/contextual.js';
import { verifyAll } from '../engine/verify.js';

let pdfjsPromise = null;
async function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export async function listProjects() {
  return (await db.all('projects')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export const getProject = (id) => db.get('projects', id);

export async function createProject({ name, journal, articleType, reportLang, path, synthetic = false }) {
  const now = new Date().toISOString();
  const p = {
    id: uid('prj'), name: name.trim(), journal: (journal || '').trim(), articleType, reportLang, path, synthetic,
    createdAt: now, updatedAt: now, files: { manuscript: [], guidelines: [], template: [] }, followUps: {}, runIds: [],
  };
  await db.put('projects', p);
  return p;
}

export async function updateProject(p) {
  p.updatedAt = new Date().toISOString();
  await db.put('projects', p);
}

/** يضيف إصدارًا جديدًا لملف؛ الإصدارات السابقة والتقارير المرتبطة بها تبقى كما هي. */
export async function addFile(projectId, role, { name, data }) {
  checkSize(data.byteLength);
  const kind = sniffType(new Uint8Array(data.slice(0, 8)));
  if (role === 'manuscript' && kind !== 'zip') {
    throw new FileRejected('bad_type', kind === 'ole' ? 'صيغة ‎.doc القديمة غير مدعومة. احفظ المخطوطة بصيغة ‎.docx.' : 'المخطوطة يجب أن تكون ملف Word بصيغة DOCX.', 'Manuscript must be DOCX');
  }
  if ((role === 'guidelines' || role === 'template') && kind !== 'zip' && kind !== 'pdf') {
    throw new FileRejected('bad_type', 'دليل المؤلفين والقالب يجب أن يكونا PDF أو DOCX.', 'Guidelines/template must be PDF or DOCX');
  }
  const p = await getProject(projectId);
  p.files[role] = p.files[role] || [];
  const list = p.files[role];
  const version = (list.at(-1)?.version || 0) + 1;
  const fileId = uid('file');
  const sha256 = await sha256Hex(data);
  await db.put('files', { id: fileId, projectId, role, version, name, data });
  list.push({ fileId, version, name, sha256, bytes: data.byteLength, kind: kind === 'pdf' ? 'pdf' : 'docx', uploadedAt: new Date().toISOString() });
  await updateProject(p);
  return { version, sha256 };
}

export function activeFile(p, role) { return (p.files[role] || []).at(-1) || null; }

export async function runProject(projectId, path) {
  const p = await getProject(projectId);
  const m = activeFile(p, 'manuscript');
  if (!m) throw new Error('ارفع المخطوطة أولًا.');
  const g = activeFile(p, 'guidelines');
  const mData = await db.get('files', m.fileId);
  const journal = path === 'journal' || path === 'both';
  const gData = g && journal ? await db.get('files', g.fileId) : null;
  const tpl = activeFile(p, 'template');
  const tData = tpl && journal ? await db.get('files', tpl.fileId) : null;
  const needsPdf = (gData && g.kind === 'pdf') || (tData && tpl.kind === 'pdf');
  const result = await runAnalysis({
    manuscript: { buf: mData.data, fileName: m.name, version: m.version, sha256: m.sha256 },
    guidelines: gData ? { buf: gData.data, fileName: g.name, version: g.version, sha256: g.sha256 } : null,
    template: tData ? { buf: tData.data, fileName: tpl.name, version: tpl.version, sha256: tpl.sha256 } : null,
    options: { path, articleType: p.articleType, reportLang: p.reportLang, journalName: p.journal },
    pdfjs: needsPdf ? await getPdfjs() : null,
    pdfOptions: { standardFontDataUrl: new URL('pdfjs/standard_fonts/', location.href).href },
  });
  const run = { id: uid('run'), projectId, ...result, fileVersions: { manuscript: m.version, guidelines: gData ? g.version : null, template: tData ? tpl.version : null } };
  await db.put('runs', run);
  const fresh = await getProject(projectId);
  fresh.runIds.push(run.id);
  fresh.path = path;
  await updateProject(fresh);
  return run;
}

export async function getRuns(projectId) {
  return (await db.byProject('runs', projectId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function setFollowUp(projectId, key, patch) {
  const p = await getProject(projectId);
  p.followUps[key] = { ...(p.followUps[key] || {}), ...patch, updatedAt: new Date().toISOString() };
  await updateProject(p);
  return p;
}

/** هل آخر تشغيل يخص الإصدارات الحالية؟ */
export function staleness(p, run) {
  if (!run) return null;
  const out = [];
  const m = activeFile(p, 'manuscript');
  const g = activeFile(p, 'guidelines');
  if (m && run.fileVersions.manuscript !== m.version) out.push({ role: 'manuscript', version: m.version });
  if (g && run.fileVersions.guidelines != null && run.fileVersions.guidelines !== g.version) out.push({ role: 'guidelines', version: g.version });
  if (g && run.fileVersions.guidelines == null && (run.options.path !== 'review')) out.push({ role: 'guidelines', version: g.version });
  const tp = activeFile(p, 'template');
  if (tp && run.options.path !== 'review' && run.fileVersions.template !== tp.version) out.push({ role: 'template', version: tp.version });
  return out.length ? out : null;
}

export async function fetchSample(name) {
  const res = await fetch(`samples/${name}`).catch(() => null);
  if (res?.ok) return { name, data: await res.arrayBuffer() };
  // بعض الاستضافات لا تقدم ملفات DOCX؛ نسخة JSON مشفرة Base64 من نفس الملف
  const alt = await fetch(`samples/${name}.json`).catch(() => null);
  if (!alt?.ok) throw new Error('تعذر تحميل الملف الاصطناعي.');
  const { base64 } = await alt.json();
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { name, data: bytes.buffer };
}

export { db };

// ===================== المرحلة 3: خطة التعديل والتجهيز =====================

export function planFor(run) { return buildPlan(run); }

export function planDecisions(p, runId) {
  return p.plan && p.plan.runId === runId ? p.plan.decisions : {};
}

export async function setPlanDecision(projectId, runId, key, patch) {
  const p = await getProject(projectId);
  if (!p.plan || p.plan.runId !== runId) p.plan = { runId, decisions: {} };
  const cur = p.plan.decisions[key] || { decision: 'pending', input: {} };
  p.plan.decisions[key] = { ...cur, ...patch, input: { ...(cur.input || {}), ...(patch.input || {}) }, updatedAt: new Date().toISOString() };
  await updateProject(p);
  return p;
}

/** يطبّق الخطة: نسخة نظيفة (إصدار جديد للمخطوطة) + نسخة مراجعة + سجل تغييرات + تحقق + إعادة فحص. */
export async function prepareFromPlan(projectId, runId, lang) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const mEntry = p.files.manuscript.find((f) => f.version === run.fileVersions.manuscript);
  const mData = await db.get('files', mEntry.fileId);
  const items = buildPlan(run);
  const decisions = planDecisions(p, runId);
  const out = await prepareManuscript({ origBuf: mData.data, fileName: mEntry.name, version: mEntry.version, items, decisions, layout: run.info.layout, lang });
  const newVersion = (p.files.manuscript.at(-1)?.version || 0) + 1;
  const logBlob = await changesLogBuffer({ rows: out.rows, verification: out.verification, fileName: mEntry.name, baseVersion: mEntry.version, newVersion, lang, blob: true });
  const log = await logBlob.arrayBuffer();
  const base = mEntry.name.replace(/\.docx$/i, '').replace(/-nabil-v\d+(-clean)?$/i, '');
  await addFile(projectId, 'manuscript', { name: `${base}-nabil-v${newVersion}.docx`, data: out.clean });
  const reviewId = uid('file');
  const logId = uid('file');
  await db.put('files', { id: reviewId, projectId, role: 'output', version: newVersion, name: `${base}-nabil-v${newVersion}-review.docx`, data: out.review });
  await db.put('files', { id: logId, projectId, role: 'output', version: newVersion, name: `${base}-nabil-v${newVersion}-changes-log.docx`, data: log });
  const newRun = await runProject(projectId, run.options.path);
  const actionable = (r) => new Set(r.findings.filter((f) => !['compliant', 'not_applicable'].includes(f.status)).map((f) => f.key));
  const before = actionable(run); const after = actionable(newRun);
  const prepared = {
    id: uid('prep'), createdAt: new Date().toISOString(), fromRunId: runId, newRunId: newRun.id,
    baseVersion: mEntry.version, newVersion, cleanName: `${base}-nabil-v${newVersion}.docx`,
    reviewFileId: reviewId, logFileId: logId,
    verification: out.verification,
    rows: out.rows.map((r) => ({ key: r.key, decision: r.decision, applied: r.applied, failedReason: r.failedReason, title: r.item.title, kind: r.item.kind })),
    resolved: [...before].filter((k) => !after.has(k)), remaining: [...before].filter((k) => after.has(k)), introduced: [...after].filter((k) => !before.has(k)),
  };
  const fresh = await getProject(projectId);
  fresh.prepared = [...(fresh.prepared || []), prepared];
  await updateProject(fresh);
  return { prepared, newRun };
}

export async function fileBlob(fileId) {
  const f = await db.get('files', fileId);
  return f ? { name: f.name, blob: new Blob([f.data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) } : null;
}
export async function manuscriptBlob(p, version) {
  const e = p.files.manuscript.find((f) => f.version === version);
  return e ? fileBlob(e.fileId) : null;
}

// ===================== التحليل السياقي بالذكاء الاصطناعي =====================

async function manuscriptMapFor(p, run) {
  const mEntry = p.files.manuscript.find((f) => f.version === run.fileVersions.manuscript);
  const mData = await db.get('files', mEntry.fileId);
  return readDocx(mData.data, { fileName: mEntry.name, version: mEntry.version });
}

/** ملخص ما سيُرسل قبل الموافقة (لا يرسل شيئًا). */
export async function contextualPreview(projectId, runId) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const { units, chars, coverage } = buildPacket(map);
  return { units: units.length, chars, coverage, fileName: map.fileName, version: map.version };
}

/**
 * يشغّل التحليل السياقي على نفس إصدار المخطوطة المرتبط بالتشغيل، ويضيف الملاحظات الموثقة فقط إلى التشغيل.
 * أي تشغيل سابق للتحليل السياقي على نفس التشغيل يُستبدل.
 */
export async function runContextualFor(projectId, runId, { provider, lang, demo }) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const base = run.findings.filter((f) => f.method !== 'contextual');
  const checks = run.checks.filter((c) => c.id !== 'contextual');
  const name = { ar: 'التحليل السياقي بالذكاء الاصطناعي', en: 'Contextual AI analysis' };
  const startedAt = new Date().toISOString();
  try {
    const r = await runContextual({ map, provider, articleType: p.articleType, lang, existing: base });
    const { verified, rejected: badEv } = verifyAll(r.findings, { manuscript: map });
    const cov = r.packet.coverage;
    const scope = {
      ar: `أُرسل ${cov.sent} من ${cov.total} موضعًا (${r.packet.chars} حرفًا) من الإصدار ${map.version}. الأقسام: ${sectionNames(cov.sentSections, 'ar') || '—'}. مستبعد عمدًا: ${sectionNames(cov.excludedSections, 'ar') || '—'}.${cov.truncated ? ` لم يُرسل لضيق الحجم: ${cov.omitted.length} موضعًا من ${sectionNames(cov.omittedSections, 'ar')}.` : ''}`,
      en: `Sent ${cov.sent} of ${cov.total} locations (${r.packet.chars} chars) from version ${map.version}. Sections: ${sectionNames(cov.sentSections, 'en') || '—'}. Excluded by design: ${sectionNames(cov.excludedSections, 'en') || '—'}.${cov.truncated ? ` Not sent (size limit): ${cov.omitted.length} location(s) in ${sectionNames(cov.omittedSections, 'en')}.` : ''}`,
    };
    checks.push({ id: 'contextual', name, status: cov.truncated ? 'partial' : 'done', scope,
      reason: demo ? { ar: 'معاينة تجريبية: قاعدة محلية واحدة، بدون ذكاء اصطناعي.', en: 'Demo preview: a single local rule, no AI.' } : (cov.truncated ? { ar: 'جزء من المخطوطة لم يُحلَّل؛ غياب ملاحظة فيه لا يعني سلامته.', en: 'Part of the manuscript was not analysed; no finding there does not mean it is fine.' } : null) });
    run.findings = [...base, ...verified];
    run.checks = checks;
    run.contextual = {
      at: startedAt, demo: !!demo, model: r.model, promptVersion: r.promptVersion, attempts: r.attempts, usage: r.usage,
      fileName: map.fileName, version: map.version, coverage: cov, chars: r.packet.chars,
      accepted: verified.length,
      rejected: [...r.rejected, ...badEv.map((x) => ({ title: x.finding.title?.en || '—', reasons: x.problems }))],
    };
    run.contexts = run.contexts || {};
    for (const f of verified) for (const e of f.evidence) run.contexts[`manuscript:${e.unitId}`] = map.units[e.unitId].text;
    if (!demo) run.model = r.model;
  } catch (e) {
    checks.push({ id: 'contextual', name, status: 'failed', reason: { ar: `تعذر التحليل السياقي (${e.code || e.message}). هذا لا يعني أن المخطوطة سليمة.`, en: `Contextual analysis failed (${e.code || e.message}). This does not mean the manuscript is fine.` } });
    run.checks = checks;
    run.findings = base;
    run.contextual = { at: startedAt, demo: !!demo, failed: e.code || e.message };
    await db.put('runs', run);
    throw e;
  }
  await db.put('runs', run);
  return run;
}

/** ترجمة ملاحظات التحليل السياقي للغة أخرى عند الطلب، وحفظها مع التشغيل (تُدفع مرة واحدة). */
export async function translateContextualFor(projectId, runId, { provider, target }) {
  const run = await db.get('runs', runId);
  const r = await translateFindings({ findings: run.findings, target, provider });
  run.contextual = run.contextual || {};
  run.contextual.translations = { ...(run.contextual.translations || {}), [target]: { at: new Date().toISOString(), model: r.model, promptVersion: r.promptVersion, applied: r.applied.length, failed: r.failed } };
  await db.put('runs', run);
  return r;
}
