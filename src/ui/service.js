// منطق المشاريع: إنشاء، رفع إصدارات، تشغيل، متابعة. مصدر الحقيقة هو قاعدة البيانات المحلية لا واجهة العرض.
import { withAiContext } from '../net/billing.js';
import * as db from '../store/db.js';
import { sha256Hex, uid } from '../core/text.js';
import { sniffType, checkSize, FileRejected } from '../readers/guard.js';
import { runAnalysis, manuscriptLayout } from '../engine/run.js';
import { buildPlan } from '../editor/plan.js';
import { editsFromDrafts } from '../editor/reply-edits.js';
import { prepareManuscript } from '../editor/prepare.js';
import { changesLogBuffer } from '../report/changes-log.js';
import { readDocx } from '../readers/docx.js';
import { buildPackets, buildNumbersPacket, runContextual, runNumbersPass, sectionNames, translateFindings } from '../ai/contextual.js';
import { buildCitationPairs } from '../engine/checks/citation-match.js';
import { buildCiteMatchPackets, runCitationMatch } from '../ai/citation-match.js';
import { readReferenceData } from '../engine/checks/reference-data.js';
import { runReferenceCheck, CROSSREF_SOURCE } from '../net/crossref.js';
import { verifyAll } from '../engine/verify.js';
import { runCompare, COMPARE_VERSION } from '../engine/compare.js';
import { runReplyDrafts } from '../ai/replies.js';
import { buildReplyPlan, REPLY_PLAN_VERSION } from '../engine/reply-plan.js';
import { runPlanDrafts, buildPlanItems, batchItems, verifySupport, MAX_REF_ROWS, MAX_CANDIDATES } from '../ai/reply-plan.js';
import { searchReferences } from '../net/ref-search.js';
import { editsFromPlan } from '../editor/reply-plan-edits.js';
import { normalizeSpace } from '../core/text.js';
import { runAssistant, ASSISTANT_CAP } from '../ai/assistant.js';
import { readAny } from '../engine/run.js';
import { ENGINE_VERSION, RULES_VERSION } from '../engine/model.js';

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
    createdAt: now, updatedAt: now, files: { manuscript: [], guidelines: [], template: [], comments: [], response: [] }, followUps: {}, runIds: [],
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
  if (['guidelines', 'template', 'comments', 'response'].includes(role) && kind !== 'zip' && kind !== 'pdf') {
    throw new FileRejected('bad_type', 'هذا الملف يجب أن يكون PDF أو DOCX.', 'This file must be PDF or DOCX');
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
  // ملفات حزمة التقديم تُقرأ في مسار «package» وحده
  const packageFiles = {};
  if (path === 'package') {
    for (const role of ['titlePage', 'coverLetter', 'blinded', 'supplementary']) {
      const f = activeFile(p, role);
      if (!f) continue;
      const d = await db.get('files', f.fileId);
      packageFiles[role] = { buf: d.data, fileName: f.name, version: f.version, sha256: f.sha256 };
    }
  }
  const result = await runAnalysis({
    packageFiles,
    manuscript: { buf: mData.data, fileName: m.name, version: m.version, sha256: m.sha256 },
    guidelines: gData ? { buf: gData.data, fileName: g.name, version: g.version, sha256: g.sha256 } : null,
    template: tData ? { buf: tData.data, fileName: tpl.name, version: tpl.version, sha256: tpl.sha256 } : null,
    options: { path, articleType: p.articleType, reportLang: p.reportLang, journalName: p.journal, doubleBlind: !!p.doubleBlind },
    pdfjs: needsPdf ? await getPdfjs() : null,
    pdfOptions: { standardFontDataUrl: new URL('pdfjs/standard_fonts/', location.href).href },
  });
  const run = { id: uid('run'), projectId, ...result, fileVersions: { manuscript: m.version, guidelines: gData ? g.version : null, template: tData ? tpl.version : null, ...Object.fromEntries(Object.entries(packageFiles).map(([k, v]) => [k, v.version])) } };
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
  if (run.options.path === 'compare' || run.options.path === 'replyplan') {
    for (const role of run.options.path === 'replyplan' ? ['manuscript', 'comments'] : ['manuscript', 'comments', 'response']) {
      const f = activeFile(p, role);
      if (f && run.fileVersions[role] !== f.version) out.push({ role, version: f.version });
    }
    return out.length ? out : null;
  }
  const m = activeFile(p, 'manuscript');
  const g = activeFile(p, 'guidelines');
  if (m && run.fileVersions.manuscript !== m.version) out.push({ role: 'manuscript', version: m.version });
  if (g && run.fileVersions.guidelines != null && run.fileVersions.guidelines !== g.version) out.push({ role: 'guidelines', version: g.version });
  if (g && run.fileVersions.guidelines == null && (run.options.path !== 'review')) out.push({ role: 'guidelines', version: g.version });
  const tp = activeFile(p, 'template');
  if (tp && run.options.path !== 'review' && run.fileVersions.template !== tp.version) out.push({ role: 'template', version: tp.version });
  if (run.options.path === 'package') {
    for (const role of ['titlePage', 'coverLetter', 'blinded', 'supplementary']) {
      const f = activeFile(p, role);
      if (f && run.fileVersions[role] !== f.version) out.push({ role, version: f.version });
    }
  }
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


/**
 * المرحلة 4ب ← Word: يطبّق مسودات الردود المقبولة على النسخة المعدّلة من المخطوطة.
 * يسلّم نسخة نظيفة ونسخة مراجعة ملوّنة وسجل تغييرات، ولا يلمس مسودة لم يقبلها المؤلف.
 */
export async function prepareFromReplies(projectId, runId, lang) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  if (run.options.path !== 'compare') throw Object.assign(new Error('compare run required'), { messageAr: 'هذا الإجراء يخص مسار مقارنة النسخ.' });
  const { items, decisions, counts } = editsFromDrafts(run, lang);
  if (!items.length) throw Object.assign(new Error('no accepted drafts'), { messageAr: 'لا توجد مسودة ردّ مقبولة بعد. اقبل المسودات التي تريد تطبيقها أولًا.' });
  // الأساس هو النسخة المعدّلة التي قُورنت فعلًا (B)، لا الأصل
  const mEntry = p.files.manuscript.find((f) => f.version === run.fileVersions.manuscript);
  const mData = await db.get('files', mEntry.fileId);
  const map = await readDocx(mData.data.slice(0), { fileName: mEntry.name, version: mEntry.version });
  const layout = manuscriptLayout(map);
  const out = await prepareManuscript({ origBuf: mData.data, fileName: mEntry.name, version: mEntry.version, items, decisions, layout, lang });
  const newVersion = (p.files.manuscript.at(-1)?.version || 0) + 1;
  const logBlob = await changesLogBuffer({ rows: out.rows, verification: out.verification, fileName: mEntry.name, baseVersion: mEntry.version, newVersion, lang, blob: true });
  const log = await logBlob.arrayBuffer();
  const base = mEntry.name.replace(/\.docx$/i, '').replace(/-nabil-v\d+(-clean)?$/i, '');
  await addFile(projectId, 'manuscript', { name: `${base}-nabil-v${newVersion}.docx`, data: out.clean });
  const reviewFileId = uid('file'); const logFileId = uid('file');
  await db.put('files', { id: reviewFileId, projectId, role: 'output', version: newVersion, name: `${base}-nabil-v${newVersion}-review.docx`, data: out.review });
  await db.put('files', { id: logFileId, projectId, role: 'output', version: newVersion, name: `${base}-nabil-v${newVersion}-changes-log.docx`, data: log });
  const fresh = await db.get('runs', runId);
  fresh.compare = fresh.compare || {};
  fresh.compare.applied = {
    at: new Date().toISOString(), baseVersion: mEntry.version, newVersion, counts,
    cleanName: `${base}-nabil-v${newVersion}.docx`, reviewName: `${base}-nabil-v${newVersion}-review.docx`,
    logName: `${base}-nabil-v${newVersion}-changes-log.docx`, reviewFileId, logFileId,
    rows: out.rows, verification: out.verification,
  };
  await db.put('runs', fresh);
  return fresh.compare.applied;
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
/**
 * ملفات «تطبيق الردود على Word». قبل 0.19.4 لم يُحفظ معرّف نسختي المراجعة والسجل مع التشغيل، ولم يكن
 * في الواجهة زر لتنزيلهما أصلًا؛ للتطبيقات القديمة يُبحث عن الملف باسمه بين ملفات المشروع.
 */
export async function appliedBlob(projectId, applied, kind) {
  if (kind === 'clean') return manuscriptBlob(await getProject(projectId), applied.newVersion);
  const id = kind === 'review' ? applied.reviewFileId : applied.logFileId;
  if (id) return fileBlob(id);
  const name = kind === 'review' ? applied.reviewName : (applied.logName || applied.reviewName?.replace(/-review\.docx$/, '-changes-log.docx'));
  const f = (await db.byProject('files', projectId)).filter((x) => x.role === 'output' && x.name === name).at(-1);
  return f ? fileBlob(f.id) : null;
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

/**
 * معرّف كل ملاحظة فريد داخل التشغيل. بعض الفحوص (تطابق الاستشهاد، Crossref) ترقّم بعدّاد يبدأ من F001
 * بعد إعادة تحميل الصفحة، فكان يتكرر معرّف ملاحظة برمجية (ظهر F001 مرتين في 0.19.0). المكرر يأخذ
 * الرقم التالي الشاغر بالحرف نفسه، ولا تتغير معرّفات الملاحظات الموجودة قبله.
 */
export function uniqueIds(others, own) {
  const used = new Set(others.map((f) => f.id));
  const next = {};
  const maxOf = (letter) => Math.max(0, ...[...used].map((id) => (String(id).match(new RegExp(`^${letter}(\\d+)$`)) || [])[1]).filter(Boolean).map(Number));
  return own.map((f) => {
    if (!used.has(f.id)) { used.add(f.id); return f; }
    const letter = (String(f.id).match(/^([A-Z]+)\d+$/) || [])[1] || 'F';
    next[letter] = Math.max(next[letter] || 0, maxOf(letter)) + 1;
    const id = `${letter}${String(next[letter]).padStart(3, '0')}`;
    used.add(id);
    return { ...f, id };
  });
}

/**
 * يحفظ نتيجة فحص واحد بعد إعادة قراءة التشغيل من قاعدة البيانات، فلا يمسح نتيجة فحص آخر انتهى أثناء انتظاره.
 * قبل 0.10.1 كان تشغيل فحصين معًا يجعل آخرهما انتهاءً يكتب نسخة قديمة فوق نتيجة الآخر.
 * يأخذ من `local` ملاحظات الفحص وبنده وقسمه فقط، ويدمجها في أحدث نسخة محفوظة.
 */
export async function persistSection(runId, local, { isOwn, checkId, key, setModel = false }) {
  const fresh = await db.get('runs', runId);
  const others = fresh.findings.filter((f) => !isOwn(f));
  fresh.findings = [...others, ...uniqueIds(others, local.findings.filter(isOwn))];
  fresh.checks = [...fresh.checks.filter((c) => c.id !== checkId), ...local.checks.filter((c) => c.id === checkId)];
  fresh[key] = local[key];
  fresh.contexts = { ...(fresh.contexts || {}), ...(local.contexts || {}) };
  if (setModel && local.model) fresh.model = local.model;
  await db.put('runs', fresh);
  return fresh;
}

/** ملخص ما سيُرسل قبل الموافقة (لا يرسل شيئًا). */
export async function contextualPreview(projectId, runId) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const plan = buildPackets(map);
  const chars = plan.packets.reduce((n, pk) => n + pk.chars, 0);
  return { units: plan.coverage.sent, chars, batches: plan.batches, anchors: plan.anchors.length, coverage: plan.coverage, fileName: map.fileName, version: map.version };
}

/**
 * يشغّل التحليل السياقي على نفس إصدار المخطوطة المرتبط بالتشغيل، ويضيف الملاحظات الموثقة فقط إلى التشغيل.
 * أي تشغيل سابق للتحليل السياقي على نفس التشغيل يُستبدل.
 */
export function runContextualFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _runContextualFor(projectId, runId, opts));
}
async function _runContextualFor(projectId, runId, {provider, lang, demo, onProgress = null}) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  // بالمفتاح لا بطريقة التحقق: ملاحظات تطابق الاستشهاد طريقتها «سياقي» أيضًا ولا يجوز أن يمسحها هذا الفحص.
  const isCtx = (f) => String(f.key).startsWith('review:ctx:');
  const base = run.findings.filter((f) => !isCtx(f));
  const checks = run.checks.filter((c) => c.id !== 'contextual');
  const name = { ar: 'التحليل السياقي بالذكاء الاصطناعي', en: 'Contextual AI analysis' };
  const startedAt = new Date().toISOString();
  try {
    const r = await runContextual({ map, provider, articleType: p.articleType, lang, existing: base, onProgress });
    const { verified, rejected: badEv } = verifyAll(r.findings, { manuscript: map });
    const cov = r.packet.coverage;
    const scope = {
      ar: `أُرسل ${cov.sent} من ${cov.total} موضعًا (${r.packet.chars} حرفًا) من الإصدار ${map.version} على ${r.batches} دفعة. الأقسام: ${sectionNames(cov.sentSections, 'ar') || '—'}. مستبعد عمدًا: ${sectionNames(cov.excludedSections, 'ar') || '—'}. الملخص والخاتمة وصفحة العنوان تُرسل مع كل دفعة ليبقى التقابل بينها وبين المتن ممكنًا.${r.batches > 1 ? ' عند تعدد الدفعات لا يُجرى حكم على نقص أو غياب محتوى، لأن النموذج يرى جزءًا من المخطوطة في كل طلب.' : ''}${cov.truncated ? ` لم يُرسل: ${cov.omitted.length} موضعًا من ${sectionNames(cov.omittedSections, 'ar')}.` : ''}`,
      en: `Sent ${cov.sent} of ${cov.total} locations (${r.packet.chars} chars) from version ${map.version} in ${r.batches} batch(es). Sections: ${sectionNames(cov.sentSections, 'en') || '—'}. Excluded by design: ${sectionNames(cov.excludedSections, 'en') || '—'}. Abstract, conclusion and front matter are sent with every batch so cross-section comparison stays possible.${r.batches > 1 ? ' With more than one batch, no judgement is made about missing or absent content, because the model sees only part of the manuscript per request.' : ''}${cov.truncated ? ` Not sent: ${cov.omitted.length} location(s) in ${sectionNames(cov.omittedSections, 'en')}.` : ''}`,
    };
    checks.push({ id: 'contextual', name, status: cov.truncated ? 'partial' : 'done', scope,
      reason: demo ? { ar: 'معاينة تجريبية: قاعدة محلية واحدة، بدون ذكاء اصطناعي.', en: 'Demo preview: a single local rule, no AI.' } : (cov.truncated ? { ar: 'جزء من المخطوطة لم يُحلَّل؛ غياب ملاحظة فيه لا يعني سلامته.', en: 'Part of the manuscript was not analysed; no finding there does not mean it is fine.' } : null) });
    run.findings = [...base, ...verified];
    run.checks = checks;
    run.contextual = {
      at: startedAt, demo: !!demo, model: r.model, promptVersion: r.promptVersion, attempts: r.attempts, usage: r.usage,
      fileName: map.fileName, version: map.version, coverage: cov, chars: r.packet.chars, batches: r.batches,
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
    await persistSection(runId, run, { isOwn: isCtx, checkId: 'contextual', key: 'contextual', setModel: !demo });
    throw e;
  }
  return persistSection(runId, run, { isOwn: isCtx, checkId: 'contextual', key: 'contextual', setModel: !demo });
}


/** ملخص ما سيُرسل في تمريرة الأرقام (لا يرسل شيئًا). */
export async function numbersPreview(projectId, runId) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const pk = buildNumbersPacket(map);
  return { units: pk.units.length, withNumbers: pk.coverage.withNumbers, chars: pk.chars, truncated: pk.coverage.truncated, fileName: map.fileName, version: map.version };
}

/**
 * تمريرة الأرقام: طلب واحد يحمل الجمل الحاملة لأرقام من المخطوطة كلها، لفحص
 * الاتساق العددي الذي لا تراه دفعة واحدة في التحليل السياقي المقسّم.
 */
export function runNumbersFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _runNumbersFor(projectId, runId, opts));
}
async function _runNumbersFor(projectId, runId, {provider, lang, demo}) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const isNum = (f) => String(f.key).startsWith('review:num:');
  const base = run.findings.filter((f) => !isNum(f));
  const checks = run.checks.filter((c) => c.id !== 'numbers');
  const name = { ar: 'اتساق الأرقام عبر المخطوطة', en: 'Numeric consistency across the manuscript' };
  const startedAt = new Date().toISOString();
  try {
    const r = await runNumbersPass({ map, provider, articleType: p.articleType, lang, existing: base });
    const { verified, rejected: badEv } = verifyAll(r.findings, { manuscript: map });
    const cov = r.packet.coverage;
    const scope = {
      ar: `أُرسل ${cov.sent} من ${cov.withNumbers} موضعًا يحمل أرقامًا (من ${cov.total} موضعًا في الإصدار ${map.version}، ${r.packet.chars} حرفًا) في طلب واحد. الأقسام: ${sectionNames(cov.sentSections, 'ar') || '—'}. يُرسل من كل موضع جمله الحاملة للأرقام فقط لا الفقرة كاملة. الغرض مقارنة القيم المتباعدة في المخطوطة؛ لا يُجرى هنا حكم على نقص أو غياب، ولا تُفحص المواضع الخالية من الأرقام.${cov.truncated ? ` لم يُرسل: ${cov.omitted.length} موضعًا لضيق الحجم.` : ''}`,
      en: `Sent ${cov.sent} of ${cov.withNumbers} number-bearing locations (out of ${cov.total} in version ${map.version}, ${r.packet.chars} chars) in a single request. Sections: ${sectionNames(cov.sentSections, 'en') || '—'}. Only each location’s number-bearing sentences are sent, not the whole paragraph. The purpose is to compare values that sit far apart; no judgement is made here about missing content, and locations without numbers are not checked.${cov.truncated ? ` Not sent: ${cov.omitted.length} location(s), size limit.` : ''}`,
    };
    checks.push({ id: 'numbers', name, status: cov.truncated ? 'partial' : 'done', scope,
      reason: demo ? { ar: 'معاينة تجريبية: قاعدة محلية واحدة، بدون ذكاء اصطناعي.', en: 'Demo preview: a single local rule, no AI.' }
        : (cov.truncated ? { ar: 'بعض المواضع الحاملة لأرقام لم تُرسل؛ غياب ملاحظة فيها لا يعني اتساقها.', en: 'Some number-bearing locations were not sent; no finding there does not mean they agree.' } : null) });
    run.findings = [...base, ...verified];
    run.checks = checks;
    run.numbers = {
      at: startedAt, demo: !!demo, model: r.model, promptVersion: r.promptVersion, usage: r.usage,
      fileName: map.fileName, version: map.version, coverage: cov, chars: r.packet.chars, accepted: verified.length,
      rejected: [...r.rejected, ...badEv.map((x) => ({ title: x.finding.title?.en || '—', reasons: x.problems }))],
    };
    run.contexts = run.contexts || {};
    for (const f of verified) for (const e of f.evidence) run.contexts[`manuscript:${e.unitId}`] = map.units[e.unitId].text;
    if (!demo) run.model = r.model;
  } catch (e) {
    checks.push({ id: 'numbers', name, status: 'failed', reason: { ar: `تعذرت تمريرة الأرقام (${e.code || e.message}). هذا لا يعني أن الأرقام متسقة.`, en: `Numbers pass failed (${e.code || e.message}). This does not mean the numbers agree.` } });
    run.checks = checks; run.findings = base;
    run.numbers = { at: startedAt, demo: !!demo, failed: e.code || e.message };
    await persistSection(runId, run, { isOwn: isNum, checkId: 'numbers', key: 'numbers', setModel: !demo });
    throw e;
  }
  return persistSection(runId, run, { isOwn: isNum, checkId: 'numbers', key: 'numbers', setModel: !demo });
}

/** ترجمة ملاحظات التحليل السياقي للغة أخرى عند الطلب، وحفظها مع التشغيل (تُدفع مرة واحدة). */
export function translateContextualFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _translateContextualFor(projectId, runId, opts));
}
async function _translateContextualFor(projectId, runId, {provider, target}) {
  const run = await db.get('runs', runId);
  const r = await translateFindings({ findings: run.findings, target, provider });
  const fresh = await db.get('runs', runId);
  const done = new Map(run.findings.filter((f) => r.applied.includes(f.id)).map((f) => [f.id, f]));
  fresh.findings = fresh.findings.map((f) => done.get(f.id) || f);
  fresh.contextual = fresh.contextual || {};
  fresh.contextual.translations = { ...(fresh.contextual.translations || {}), [target]: { at: new Date().toISOString(), model: r.model, promptVersion: r.promptVersion, applied: r.applied.length, failed: r.failed } };
  await db.put('runs', fresh);
  return r;
}


// ===================== المرحلة 4: مقارنة النسخ والرد على المحكّمين =====================
/**
 * يقارن نسختين من المخطوطة ويطابق التعليقات والردود. a/b أرقام إصدارات المخطوطة (الافتراضي: السابق مقابل الحالي).
 */
export async function runCompareProject(projectId, { a = null, b = null } = {}) {
  const p = await getProject(projectId);
  const ms = p.files.manuscript || [];
  if (ms.length < 2) throw Object.assign(new Error('Need two manuscript versions'), { messageAr: 'المقارنة تحتاج نسختين من المخطوطة: ارفع النسخة المعدلة كإصدار جديد.' });
  const eB = b ? ms.find((f) => f.version === b) : ms.at(-1);
  const eA = a ? ms.find((f) => f.version === a) : ms[ms.indexOf(eB) - 1] || ms[0];
  const c = activeFile(p, 'comments');
  if (!c) throw Object.assign(new Error('Upload reviewer comments'), { messageAr: 'ارفع ملف تعليقات المحكّمين وقرار المحرر.' });
  const rr = activeFile(p, 'response');
  const [dA, dB, dC, dR] = await Promise.all([db.get('files', eA.fileId), db.get('files', eB.fileId), db.get('files', c.fileId), rr ? db.get('files', rr.fileId) : null]);
  const needsPdf = c.kind === 'pdf' || rr?.kind === 'pdf';
  const pdfjs = needsPdf ? await getPdfjs() : null;
  const pdfOptions = { standardFontDataUrl: new URL('pdfjs/standard_fonts/', location.href).href };
  const A = await readDocx(dA.data, { fileName: eA.name, version: eA.version });
  const B = await readDocx(dB.data, { fileName: eB.name, version: eB.version });
  const C = await readAny(dC.data, { fileName: c.name, version: c.version, ...pdfOptions }, pdfjs);
  const R = dR ? await readAny(dR.data, { fileName: rr.name, version: rr.version, ...pdfOptions }, pdfjs) : null;
  const out = await runCompare({ A, B, C, R, bufA: dA.data, bufB: dB.data });
  const { verified, rejected } = verifyAll(out.findings, out.maps);
  const contexts = {};
  for (const f of verified) for (const e of f.evidence) { const u = out.maps[e.role]?.units[e.unitId]; if (u) contexts[`${e.role}:${e.unitId}`] = u.text.length > 2000 ? `${u.text.slice(0, 2000)}…` : u.text; }
  const coverage = [
    ...(C.fullyUnreadable ? [{ ar: 'ملف التعليقات غير مقروء (ممسوح ضوئيًا؟).', en: 'Comments file is unreadable (scanned?).' }] : []),
    { ar: 'مقارنة الأشكال تعتمد على التسميات والإحالات وملفات الصور داخل المستند؛ تعديل داخل صورة منفصلة لا يمكن التحقق منه برمجيًا.', en: 'Figure comparison uses captions, citations and embedded image files; a change inside a separate image file cannot be verified programmatically.' },
    { ar: 'التحقق من «تحليل جديد» يبحث عن نص جديد أو معدّل يصفه؛ لا يتحقق من صحة النتائج نفسها.', en: 'Checking a “new analysis” looks for new or changed text describing it; it does not verify the results themselves.' },
    ...(out.unmatchedResponses.length ? [{ ar: `ردود في الخطاب لا تقابل تعليقًا بنفس الرقم: ${out.unmatchedResponses.join('، ')}.`, en: `Replies in the letter with no matching comment number: ${out.unmatchedResponses.join(', ')}.` }] : []),
  ];
  const run = {
    id: uid('run'), projectId, engineVersion: ENGINE_VERSION, rulesVersion: RULES_VERSION, compareVersion: COMPARE_VERSION, model: null,
    createdAt: new Date().toISOString(), options: { path: 'compare', articleType: p.articleType, reportLang: p.reportLang },
    files: [
      { role: 'original', fileName: eA.name, version: eA.version, sha256: eA.sha256, bytes: dA.data.byteLength },
      { role: 'revised', fileName: eB.name, version: eB.version, sha256: eB.sha256, bytes: dB.data.byteLength },
      { role: 'comments', fileName: c.name, version: c.version, sha256: c.sha256, bytes: dC.data.byteLength },
      ...(rr ? [{ role: 'response', fileName: rr.name, version: rr.version, sha256: rr.sha256, bytes: dR.data.byteLength }] : []),
    ],
    checks: [
      { id: 'compare_versions', name: { ar: 'مقارنة النسختين', en: 'Compare versions' }, status: 'done', scope: { ar: `فقرات: ${out.summary.unchanged} دون تغيير، ${out.summary.modified} معدلة، ${out.summary.added} مضافة، ${out.summary.removed} محذوفة`, en: `Paragraphs: ${out.summary.unchanged} unchanged, ${out.summary.modified} modified, ${out.summary.added} added, ${out.summary.removed} removed` } },
      { id: 'parse_comments', name: { ar: 'قراءة التعليقات', en: 'Read comments' }, status: out.comments.length ? 'done' : 'failed', scope: { ar: `${out.comments.length} تعليقًا`, en: `${out.comments.length} comment(s)` }, reason: out.comments.length ? null : { ar: 'لم يُتعرف على أي تعليق. هذا لا يعني عدم وجود تعليقات.', en: 'No comments recognised. This does not mean there are none.' } },
      { id: 'parse_response', name: { ar: 'قراءة خطاب الرد', en: 'Read response letter' }, status: rr ? (out.responses.length ? 'done' : 'partial') : 'skipped', scope: rr ? { ar: `${out.responses.length} ردًا`, en: `${out.responses.length} reply(ies)` } : null, reason: rr ? (out.responses.length ? null : { ar: 'لم يُتعرف على ردود بصيغة «Response:».', en: 'No replies recognised in “Response:” format.' }) : { ar: 'لم تُرفع مسودة خطاب الرد؛ كل التعليقات ستظهر بلا رد.', en: 'No draft response letter uploaded; all comments show as unanswered.' } },
    ],
    findings: verified, unverified: rejected.map((x) => ({ id: x.finding.id, key: x.finding.key, title: x.finding.title, problems: x.problems })),
    requirements: [], guidelineScope: null, coverage: { manuscript: coverage, guidelines: [] }, info: {}, notes: [], contexts,
    compare: { rows: out.rows, summary: out.summary, versions: { a: { name: eA.name, version: eA.version }, b: { name: eB.name, version: eB.version } }, unmatchedResponses: out.unmatchedResponses },
    fileVersions: { manuscript: eB.version, original: eA.version, comments: c.version, response: rr?.version ?? null, guidelines: null, template: null },
  };
  await db.put('runs', run);
  const fresh = await getProject(projectId);
  fresh.runIds.push(run.id);
  fresh.path = 'compare';
  await updateProject(fresh);
  return run;
}


// ===================== المرحلة 4ب: مسودات الردود =====================
async function compareMaps(p, run) {
  const eA = p.files.manuscript.find((f) => f.version === run.fileVersions.original);
  const eB = p.files.manuscript.find((f) => f.version === run.fileVersions.manuscript);
  const [dA, dB] = await Promise.all([db.get('files', eA.fileId), db.get('files', eB.fileId)]);
  return { A: await readDocx(dA.data, { fileName: eA.name, version: eA.version }), B: await readDocx(dB.data, { fileName: eB.name, version: eB.version }) };
}

/** ملخص ما سيُرسل لاقتراح الردود (لا يرسل شيئًا). */
export async function replyPreview(projectId, runId) {
  const p = await getProject(projectId); const run = await db.get('runs', runId);
  const { B } = await compareMaps(p, run);
  const { buildReplyPacket } = await import('../ai/replies.js');
  const pk = buildReplyPacket(run.compare.rows, B);
  return { items: pk.items.length, paragraphs: pk.items.reduce((n, x) => n + x.context.length, 0), chars: pk.chars, omitted: pk.omitted };
}

export function draftRepliesFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _draftRepliesFor(projectId, runId, opts));
}
async function _draftRepliesFor(projectId, runId, {provider, lang, demo, replyLang = 'auto'}) {
  const p = await getProject(projectId); const run = await db.get('runs', runId);
  const { A, B } = await compareMaps(p, run);
  const r = await runReplyDrafts({ rows: run.compare.rows, A, B, provider, lang, replyLang });
  const fresh = await db.get('runs', runId);
  fresh.compare.drafts = r.drafts;
  fresh.compare.draftsMeta = { at: new Date().toISOString(), demo: !!demo, replyLang, model: r.model, promptVersion: r.promptVersion, omitted: r.packet.omitted, accepted: Object.values(r.drafts).filter((d) => d.ok).length, rejected: Object.values(r.drafts).filter((d) => !d.ok).length };
  await db.put('runs', fresh);
  return fresh;
}

export async function setDraftDecision(runId, id, decision) {
  const run = await db.get('runs', runId);
  if (run?.compare?.drafts?.[id]?.ok) { run.compare.drafts[id].decision = decision; await db.put('runs', run); }
  return run;
}

/** ملخص ما سيُرسل لفحص تطابق الاستشهادات (لا يرسل شيئًا). */
export async function citationMatchPreview(projectId, runId) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const { pairs, info } = buildCitationPairs(map);
  const plan = buildCiteMatchPackets(pairs);
  return { pairs: pairs.length, sent: plan.sent, chars: plan.packets.reduce((n, pk) => n + pk.chars, 0), batches: plan.batches, truncated: plan.truncated, info, fileName: map.fileName, version: map.version };
}

/**
 * فحص تطابق الاستشهاد مع المرجع. لا يُنتج حالة «مطابق» أبدًا: كل ملاحظة «يحتاج تحققًا».
 * أي تشغيل سابق لهذا الفحص على نفس التشغيل يُستبدل.
 */
export function runCitationMatchFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _runCitationMatchFor(projectId, runId, opts));
}
async function _runCitationMatchFor(projectId, runId, {provider, lang, demo, onProgress = null}) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const base = run.findings.filter((f) => !String(f.key).startsWith('review:citation_mismatch:'));
  const checks = run.checks.filter((c) => c.id !== 'citation_match');
  const name = { ar: 'تطابق الاستشهاد مع المرجع', en: 'Citation–reference match' };
  const startedAt = new Date().toISOString();
  const { pairs, info } = buildCitationPairs(map);
  try {
    if (!pairs.length) {
      checks.push({ id: 'citation_match', name, status: 'skipped', reason: {
        ar: 'لم يُعثر على إحالات رقمية مرتبطة بمراجع في القائمة. نمط مؤلف-سنة غير مدعوم في هذا الفحص.',
        en: 'No numeric citations linked to list references were found. Author–year style is not supported by this check.' } });
      run.checks = checks; run.findings = base;
      run.citationMatch = { at: startedAt, demo: !!demo, pairs: 0, info };
      return persistSection(runId, run, { isOwn: (f) => String(f.key).startsWith('review:citation_mismatch:'), checkId: 'citation_match', key: 'citationMatch', setModel: !demo });
    }
    const r = await runCitationMatch({ pairs, ms: map, provider, lang, onProgress });
    const { verified, rejected: badEv } = verifyAll(r.findings, { manuscript: map });
    const scope = {
      ar: `فُحص ${r.packet.items.length} زوجًا من ${pairs.length} (جملة ← مرجع) في ${info.references} مرجعًا، من الإصدار ${map.version}، على ${r.batches} دفعة.${r.packet.truncated ? ` لم يُرسل: ${r.packet.omitted.length} زوجًا.` : ''} الحكم على بيانات المرجع في القائمة فقط، لا على نص المقال المرجعي.`,
      en: `Checked ${r.packet.items.length} of ${pairs.length} (sentence → reference) pairs across ${info.references} references, from version ${map.version}, in ${r.batches} batch(es).${r.packet.truncated ? ` Not sent: ${r.packet.omitted.length} pair(s).` : ''} Judged on the reference entry in the list only, not on the cited article's text.`,
    };
    checks.push({ id: 'citation_match', name, status: r.packet.truncated ? 'partial' : 'done', scope,
      reason: demo
        ? { ar: 'معاينة تجريبية: الأزواج تُبنى برمجيًا ولا يصدر أي حكم بدون ذكاء اصطناعي.', en: 'Demo preview: pairs are built programmatically and no judgement is produced without AI.' }
        : (r.packet.truncated ? { ar: 'جزء من الأزواج لم يُفحص؛ غياب ملاحظة فيه لا يعني صحة الإسناد.', en: 'Some pairs were not checked; no finding there does not mean the citation is right.' } : null) });
    run.findings = [...base, ...verified];
    run.checks = checks;
    run.citationMatch = {
      at: startedAt, demo: !!demo, model: r.model, promptVersion: r.promptVersion, usage: r.usage,
      fileName: map.fileName, version: map.version, pairs: pairs.length, sent: r.packet.items.length, batches: r.batches,
      info, accepted: verified.length,
      rejected: [...r.rejected, ...badEv.map((x) => ({ key: x.finding.key, reasons: x.problems }))],
    };
    run.contexts = run.contexts || {};
    for (const f of verified) for (const e of f.evidence) if (map.units[e.unitId]) run.contexts[`manuscript:${e.unitId}`] = map.units[e.unitId].text;
    if (!demo) run.model = r.model;
  } catch (e) {
    checks.push({ id: 'citation_match', name, status: 'failed', reason: { ar: `تعذر فحص تطابق الاستشهادات (${e.code || e.message}). هذا لا يعني أن الإسناد صحيح.`, en: `Citation–reference check failed (${e.code || e.message}). This does not mean the citations are correct.` } });
    run.checks = checks; run.findings = base;
    run.citationMatch = { at: startedAt, demo: !!demo, failed: e.code || e.message };
    await persistSection(runId, run, { isOwn: (f) => String(f.key).startsWith('review:citation_mismatch:'), checkId: 'citation_match', key: 'citationMatch', setModel: !demo });
    throw e;
  }
  return persistSection(runId, run, { isOwn: (f) => String(f.key).startsWith('review:citation_mismatch:'), checkId: 'citation_match', key: 'citationMatch', setModel: !demo });
}

/** ملخص ما سيُطلب من Crossref (لا يتصل بشيء). */
export async function referenceCheckPreview(projectId, runId) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const { items, info } = readReferenceData(map);
  return { ...info, source: CROSSREF_SOURCE, fileName: map.fileName, version: map.version, sample: items.filter((x) => x.doi).slice(0, 3).map((x) => x.doi) };
}

/**
 * التحقق الخارجي من بيانات المراجع. يتصل بـ Crossref، فلا يعمل إلا بطلب صريح من المستخدم.
 * يتحقق من بيانات المرجع فقط، لا من دعمه للادعاء.
 */
export async function runReferenceCheckFor(projectId, runId, { onProgress = null } = {}) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  const map = await manuscriptMapFor(p, run);
  const base = run.findings.filter((f) => !String(f.key).startsWith('review:ref_doi_') && !String(f.key).startsWith('review:ref_data_'));
  const checks = run.checks.filter((c) => c.id !== 'reference_data');
  const name = { ar: 'بيانات المراجع مقابل Crossref', en: 'Reference data vs Crossref' };
  const startedAt = new Date().toISOString();
  try {
    const { items, info } = readReferenceData(map);
    if (!info.withDoi) {
      checks.push({ id: 'reference_data', name, status: 'skipped', reason: {
        ar: `لا يحمل أي مرجع من ${info.references} معرّف DOI، فلا شيء يمكن التحقق منه خارجيًا.`,
        en: `None of the ${info.references} references carries a DOI, so there is nothing to verify externally.` } });
      run.checks = checks; run.findings = base;
      run.referenceCheck = { at: startedAt, info };
      return persistSection(runId, run, { isOwn: (f) => String(f.key).startsWith('review:ref_doi_') || String(f.key).startsWith('review:ref_data_'), checkId: 'reference_data', key: 'referenceCheck' });
    }
    const r = await runReferenceCheck({ items, ms: map, onProgress });
    const { verified, rejected: badEv } = verifyAll(r.findings, { manuscript: map });
    const sum = r.summary;
    const scope = {
      ar: `طُلبت سجلات ${sum.checked} مرجعًا من أصل ${sum.total} من ${r.source}، تاريخ الاطلاع ${r.retrievedAt}. ${sum.withoutDoi} مرجعًا بلا DOI لم يُفحص. تعذر الوصول: ${sum.unreachable}. يتحقق الفحص من بيانات المرجع فقط، لا من دعمه للادعاء.`,
      en: `Records for ${sum.checked} of ${sum.total} references requested from ${r.source}, retrieved ${r.retrievedAt}. ${sum.withoutDoi} reference(s) without a DOI were not checked. Unreachable: ${sum.unreachable}. The check verifies the reference entry only, not whether it supports the claim.`,
    };
    checks.push({ id: 'reference_data', name, status: sum.unreachable || sum.withoutDoi ? 'partial' : 'done', scope,
      reason: sum.unreachable ? { ar: `${sum.unreachable} مرجعًا لم يُفحص لتعذر الاتصال؛ هذا لا يعني أن بياناته صحيحة.`, en: `${sum.unreachable} reference(s) were not checked because of connection failures; that does not mean their data is correct.` } : null });
    run.findings = [...base, ...verified];
    run.checks = checks;
    run.referenceCheck = {
      at: startedAt, source: r.source, retrievedAt: r.retrievedAt, summary: sum, info,
      fileName: map.fileName, version: map.version, accepted: verified.length,
      rejected: badEv.map((x) => ({ key: x.finding.key, reasons: x.problems })),
    };
    run.contexts = run.contexts || {};
    for (const f of verified) for (const e of f.evidence) if (map.units[e.unitId]) run.contexts[`manuscript:${e.unitId}`] = map.units[e.unitId].text;
  } catch (e) {
    checks.push({ id: 'reference_data', name, status: 'failed', reason: { ar: `تعذر التحقق من بيانات المراجع (${e.code || e.message}). هذا لا يعني أن بيانات المراجع صحيحة.`, en: `Reference data check failed (${e.code || e.message}). This does not mean the reference data is correct.` } });
    run.checks = checks; run.findings = base;
    run.referenceCheck = { at: startedAt, failed: e.code || e.message };
    await persistSection(runId, run, { isOwn: (f) => String(f.key).startsWith('review:ref_doi_') || String(f.key).startsWith('review:ref_data_'), checkId: 'reference_data', key: 'referenceCheck' });
    throw e;
  }
  return persistSection(runId, run, { isOwn: (f) => String(f.key).startsWith('review:ref_doi_') || String(f.key).startsWith('review:ref_data_'), checkId: 'reference_data', key: 'referenceCheck' });
}

// ===================== المساعد المربوط بنتائج التشغيل (claude/08) =====================
// المحادثة قراءة فقط: لا تغيّر ملاحظة ولا ملفًا. تُحفظ مع التشغيل وتُحذف مع المشروع.
// السقف لكل مشروع ويُفحص قبل أي طلب، فبلوغه يوقف الإرسال بلا أي اتصال بالخادم.

const NO_SPEND = new Set(['network', 'slot_declined', 'no_credits', 'slot_required', 'slot_expired', 'slot_runs_exhausted', 'slot_calls_exhausted', 'assistant_cap', 'daily_cap', 'academic_exhausted', 'billing_unavailable', 'busy', 'bad_access_code', 'sign_in_required', 'not_enabled', 'token_expired', 'bad_token', 'email_not_verified', 'auth_unavailable', 'auth_not_configured', 'origin_not_allowed', 'not_configured', 'empty_question', 'question_too_long']);

export function assistantUsage(p) {
  const used = p?.assistant?.used || 0;
  return { used, cap: ASSISTANT_CAP, left: Math.max(0, ASSISTANT_CAP - used) };
}

export function askAssistant(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _askAssistant(projectId, runId, opts));
}
async function _askAssistant(projectId, runId, {question, provider, lang = null, demo = false}) {
  const p = await getProject(projectId);
  if (assistantUsage(p).left <= 0) throw Object.assign(new Error('cap_reached'), { code: 'cap_reached' });
  const run = await db.get('runs', runId);
  const turns = run.assistant?.turns || [];
  const at = new Date().toISOString();
  let r; let err = null;
  try {
    r = await runAssistant({ project: p, run, followUps: p.followUps, question, history: turns, provider, lang });
  } catch (e) { err = e; }
  // بيان الجاهزية يكتبه التطبيق بلا طلب للنموذج (attempts = 0) فلا يُحتسب
  if (err ? !NO_SPEND.has(err.code) : r.attempts > 0) {
    const fresh = await getProject(projectId);
    fresh.assistant = { ...(fresh.assistant || {}), used: (fresh.assistant?.used || 0) + 1, lastAt: at };
    await updateProject(fresh);
  }
  if (err) throw err;
  const answer = {
    role: 'assistant', at, ok: r.ok, demo: !!demo, scope: r.scope || null, neededCheck: r.neededCheck || null,
    answer: r.ok ? r.answer : null, findingKeys: r.ok ? r.findingKeys : [], quotes: r.ok ? r.quotes : [],
    reasons: r.ok ? [] : r.reasons, shown: r.shown, total: r.total, filtered: r.filtered, attempts: r.attempts,
    model: r.model, promptVersion: r.promptVersion, usage: r.usage, local: !!r.local,
  };
  const local = { ...run, assistant: { turns: [...turns, { role: 'user', at, text: String(question).trim() }, answer] } };
  await persistSection(runId, local, { isOwn: () => false, checkId: 'assistant', key: 'assistant' });
  return answer;
}


// ===================== 0.29.0: خطة الرد على المحكّمين (قبل التعديل) =====================
async function planMaps(p, run) {
  const eM = p.files.manuscript.find((f) => f.version === run.fileVersions.manuscript);
  const eC = p.files.comments.find((f) => f.version === run.fileVersions.comments);
  const [dM, dC] = await Promise.all([db.get('files', eM.fileId), db.get('files', eC.fileId)]);
  const pdfjs = eC.kind === 'pdf' ? await getPdfjs() : null;
  const pdfOptions = typeof location !== 'undefined' ? { standardFontDataUrl: new URL('pdfjs/standard_fonts/', location.href).href } : {};
  const M = await readDocx(dM.data, { fileName: eM.name, version: eM.version });
  const C = await readAny(dC.data, { fileName: eC.name, version: eC.version, ...pdfOptions }, pdfjs);
  return { M, C, eM, eC, dM, dC };
}

/** الجزء البرمجي المجاني: قراءة التعليقات وتقسيمها وتحديد المكان والتصنيف والتعارض. لا يرسل شيئًا. */
export async function runReplyPlanProject(projectId) {
  const p = await getProject(projectId);
  const eM = activeFile(p, 'manuscript');
  const eC = activeFile(p, 'comments');
  if (!eM) throw Object.assign(new Error('Upload the manuscript'), { messageAr: 'ارفع المخطوطة أولًا.' });
  if (!eC) throw Object.assign(new Error('Upload the reviewer comments'), { messageAr: 'ارفع ملف تعليقات المحكّمين (Word أو PDF) من لوحة الملفات، ثم شغّل «خطة الرد».' });
  const run0 = { fileVersions: { manuscript: eM.version, comments: eC.version } };
  const { M, C, dM, dC } = await planMaps(p, run0);
  const plan = buildReplyPlan({ M, C });
  const { idx, ...keep } = plan; void idx;
  const author = plan.rows.filter((r) => r.who === 'author').length;
  const byCert = (k) => plan.rows.filter((r) => r.certainty === k).length;
  const run = {
    id: uid('run'), projectId, engineVersion: ENGINE_VERSION, rulesVersion: RULES_VERSION, replyPlanVersion: REPLY_PLAN_VERSION, model: null,
    createdAt: new Date().toISOString(), options: { path: 'replyplan', articleType: p.articleType, reportLang: p.reportLang },
    files: [
      { role: 'manuscript', fileName: eM.name, version: eM.version, sha256: eM.sha256, bytes: dM.data.byteLength },
      { role: 'comments', fileName: eC.name, version: eC.version, sha256: eC.sha256, bytes: dC.data.byteLength },
    ],
    checks: [
      { id: 'parse_comments', name: { ar: 'قراءة التعليقات وتقسيمها', en: 'Read and split comments' }, status: plan.rows.length ? 'done' : 'failed',
        scope: { ar: `${plan.comments.length} تعليقًا ← ${plan.rows.length} طلبًا`, en: `${plan.comments.length} comment(s) → ${plan.rows.length} request(s)` },
        reason: plan.rows.length ? null : { ar: 'لم يُتعرف على أي تعليق. هذا لا يعني عدم وجود تعليقات؛ تأكد أن الملف نصي غير ممسوح.', en: 'No comments recognised. This does not mean there are none; check that the file is text, not scanned.' } },
      { id: 'locate', name: { ar: 'تحديد المكان في المخطوطة', en: 'Locate in manuscript' }, status: plan.rows.length ? 'done' : 'skipped',
        scope: { ar: `مؤكد ${byCert('confirmed')} · القسم مؤكد ${byCert('section')} · تقريبي ${byCert('approximate')} · غير محدد ${byCert('none')}`, en: `Confirmed ${byCert('confirmed')} · section ${byCert('section')} · approximate ${byCert('approximate')} · none ${byCert('none')}` } },
      { id: 'classify', name: { ar: 'التصنيف ومن ينفّذ', en: 'Type and who acts' }, status: plan.rows.length ? 'done' : 'skipped',
        scope: { ar: `مطلوب من المؤلف مبدئيًا: ${author} · تعارض بين المحكّمين: ${plan.conflicts.length}`, en: `Initially needed from author: ${author} · reviewer conflicts: ${plan.conflicts.length}` } },
    ],
    findings: [], unverified: [], requirements: [], guidelineScope: null, coverage: { manuscript: plan.coverage, guidelines: [] }, info: {}, notes: [], contexts: {},
    replyPlan: { ...keep, drafts: {}, draftsMeta: null, refs: {}, decisions: {} },
    fileVersions: { manuscript: eM.version, comments: eC.version, response: null, guidelines: null, template: null },
  };
  await db.put('runs', run);
  const fresh = await getProject(projectId);
  fresh.runIds.push(run.id);
  fresh.path = 'replyplan';
  await updateProject(fresh);
  return run;
}

/** ما سيُرسل للذكاء قبل الإرسال (لا يرسل شيئًا). */
export async function replyPlanPreview(projectId, runId) {
  const p = await getProject(projectId); const run = await db.get('runs', runId);
  const { M } = await planMaps(p, run);
  const items = buildPlanItems(run.replyPlan, M, { replyLanguage: run.replyPlan.language });
  const chars = items.reduce((n, x) => n + JSON.stringify(x).length, 0);
  return { items: items.length, paragraphs: items.reduce((n, x) => n + x.context.length, 0), chars, batches: batchItems(items).length };
}

export function draftReplyPlanFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _draftReplyPlanFor(projectId, runId, opts));
}
async function _draftReplyPlanFor(projectId, runId, { provider, lang, demo, onProgress }) {
  const p = await getProject(projectId); const run = await db.get('runs', runId);
  const { M } = await planMaps(p, run);
  const r = await runPlanDrafts({ plan: run.replyPlan, M, provider, lang, onProgress });
  const fresh = await db.get('runs', runId);
  fresh.replyPlan.drafts = r.drafts;
  fresh.replyPlan.decisions = {};
  fresh.replyPlan.refs = {};
  fresh.replyPlan.draftsMeta = { at: new Date().toISOString(), demo: !!demo, model: r.model, promptVersion: r.promptVersion, replyLanguage: r.replyLanguage, batches: r.batches, accepted: Object.values(r.drafts).filter((d) => d.ok).length, rejected: Object.values(r.drafts).filter((d) => !d.ok).length };
  if (!demo) fresh.model = r.model;
  await db.put('runs', fresh);
  return fresh;
}

/** قرار المؤلف لكل طلب: accepted | rejected | later. */
export async function setReplyPlanDecision(runId, id, decision) {
  const run = await db.get('runs', runId);
  if (run?.replyPlan?.drafts?.[id]?.ok) { run.replyPlan.decisions = { ...(run.replyPlan.decisions || {}), [id]: decision }; await db.put('runs', run); }
  return run;
}

/** الطلبات التي تحتاج مرجعًا (حسب مسودات الذكاء المقبولة برمجيًا). */
export function refRows(run) {
  const d = run.replyPlan?.drafts || {};
  return run.replyPlan.rows.filter((r) => d[r.id]?.ok && d[r.id].citationNeed).slice(0, MAX_REF_ROWS);
}

/** البحث في PubMed وCrossref (بكلمات الجملة فقط) ثم تقييم مبدئي للدعم. ضمن التشغيل نفسه. */
export function findReferencesFor(projectId, runId, opts) {
  return withAiContext(projectId, runId, () => _findReferencesFor(projectId, runId, opts));
}
async function _findReferencesFor(projectId, runId, { provider, lang, fetchImpl = fetch, onProgress = null }) {
  const run = await db.get('runs', runId);
  const rows = refRows(run);
  const found = {};
  for (let i = 0; i < rows.length; i++) {
    if (onProgress) onProgress({ done: i, total: rows.length });
    const cn = run.replyPlan.drafts[rows[i].id].citationNeed;
    found[rows[i].id] = await searchReferences(cn.query, { fetchImpl, max: MAX_CANDIDATES });
  }
  const items = rows.filter((r) => found[r.id].candidates.length).map((r) => ({
    key: r.id, claim: run.replyPlan.drafts[r.id].citationNeed.sentence,
    candidates: found[r.id].candidates.map((c) => ({ cid: c.cid, title: c.title, abstract: c.abstract })),
  }));
  let support = {}; let meta = { model: null, promptVersion: null, error: null };
  if (items.length) {
    try { const out = await provider({ items, lang }); support = verifySupport(items, out); meta = { model: out.model || null, promptVersion: out.promptVersion || null, error: null }; }
    catch (e) { if (['slot_declined', 'no_credits', 'slot_required', 'slot_expired', 'slot_runs_exhausted', 'slot_calls_exhausted'].includes(e.code)) throw e; meta.error = e.code || 'error'; }
  }
  const fresh = await db.get('runs', runId);
  for (const r of rows) {
    const prev = fresh.replyPlan.refs?.[r.id];
    fresh.replyPlan.refs[r.id] = { ...found[r.id], support: support[r.id] || Object.fromEntries(found[r.id].candidates.map((c) => [c.cid, { verdict: 'unclear', why: null, quote: null, judged: false }])), chosen: prev?.chosen && found[r.id].candidates.some((c) => c.cid === prev.chosen) ? prev.chosen : null };
  }
  fresh.replyPlan.refsMeta = { at: new Date().toISOString(), rows: rows.length, ...meta };
  await db.put('runs', fresh);
  return fresh;
}

/** المؤلف يعتمد مرجعًا واحدًا لكل جملة (أو يلغي الاعتماد بـ null). */
export async function chooseReference(runId, rowId, cid) {
  const run = await db.get('runs', runId);
  const r = run?.replyPlan?.refs?.[rowId];
  if (r && (cid === null || r.candidates.some((c) => c.cid === cid))) { r.chosen = cid; await db.put('runs', run); }
  return run;
}

/** يطبّق التعديلات المقبولة على نسخة Word جديدة، ثم يتحقق أن كل نص مقترح موجود فعلًا في النسخة الجديدة. */
export async function prepareFromReplyPlan(projectId, runId, lang) {
  const p = await getProject(projectId);
  const run = await db.get('runs', runId);
  if (run.options.path !== 'replyplan') throw Object.assign(new Error('reply plan run required'), { messageAr: 'هذا الإجراء يخص «خطة الرد».' });
  const { items, decisions, counts } = editsFromPlan(run, lang);
  if (!items.length) throw Object.assign(new Error('nothing accepted'), { messageAr: 'لا يوجد اقتراح مقبول بعد. اقبل الاقتراحات التي تريد تطبيقها أولًا.' });
  const mEntry = p.files.manuscript.find((f) => f.version === run.fileVersions.manuscript);
  const mData = await db.get('files', mEntry.fileId);
  const map = await readDocx(mData.data.slice(0), { fileName: mEntry.name, version: mEntry.version });
  const layout = manuscriptLayout(map);
  const out = await prepareManuscript({ origBuf: mData.data, fileName: mEntry.name, version: mEntry.version, items, decisions, layout, lang });
  const newVersion = (p.files.manuscript.at(-1)?.version || 0) + 1;
  const next = await readDocx(out.clean.slice(0), { fileName: mEntry.name, version: newVersion });
  const nextText = normalizeSpace(Object.values(next.units).map((u) => u.text).join('\n'));
  const done = {};
  for (const r of out.rows) {
    const id = r.key.replace(/^rplan:/, '');
    const e = run.replyPlan.drafts[id]?.edit;
    done[id] = !!(r.applied && e && nextText.includes(normalizeSpace(e.proposed)));
  }
  const logBlob = await changesLogBuffer({ rows: out.rows, verification: out.verification, fileName: mEntry.name, baseVersion: mEntry.version, newVersion, lang, blob: true });
  const log = await logBlob.arrayBuffer();
  const base = mEntry.name.replace(/\.docx$/i, '').replace(/-nabil-v\d+(-clean)?$/i, '');
  await addFile(projectId, 'manuscript', { name: `${base}-nabil-v${newVersion}.docx`, data: out.clean });
  const reviewFileId = uid('file'); const logFileId = uid('file');
  await db.put('files', { id: reviewFileId, projectId, role: 'output', version: newVersion, name: `${base}-nabil-v${newVersion}-review.docx`, data: out.review });
  await db.put('files', { id: logFileId, projectId, role: 'output', version: newVersion, name: `${base}-nabil-v${newVersion}-changes-log.docx`, data: log });
  const fresh = await db.get('runs', runId);
  fresh.replyPlan.applied = {
    at: new Date().toISOString(), baseVersion: mEntry.version, newVersion, counts, done,
    cleanName: `${base}-nabil-v${newVersion}.docx`, reviewName: `${base}-nabil-v${newVersion}-review.docx`, logName: `${base}-nabil-v${newVersion}-changes-log.docx`,
    reviewFileId, logFileId, verification: out.verification,
  };
  await db.put('runs', fresh);
  return fresh.replyPlan.applied;
}
