// تقرير Word قابل للتنزيل بالعربية أو الإنجليزية: نطاق الفحص، إصدارات الملفات، الملاحظات بأدلتها، وما تعذر التحقق منه.
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType,
  AlignmentType, BorderStyle, ShadingType, Footer, PageNumber,
} from 'docx';
import { STATUS, PRIORITY, FOLLOW, PATHS, METHOD, ARTICLE_TYPES } from '../engine/model.js';
import { hasArabic } from '../core/text.js';
import { describeLimit } from '../engine/guidelines.js';

const FONT = 'Arial';
const T = {
  ar: {
    title: 'تقرير Nabil AI', subtitle: 'مراجعة المخطوطة ومطابقة شروط المجلة', dev: 'نسخة تطوير. لم يُستخدم أي نموذج ذكاء اصطناعي في هذا التقرير؛ كل الفحوص برمجية وتمت على جهاز المستخدم.',
    devAiAny: 'نسخة تطوير. الفحوص البرمجية تمت على جهاز المستخدم. الفحوص التي استخدمت نموذج ذكاء اصطناعي في هذا التقرير: {list}. كل ملاحظة منها مرّت بتحقق برمجي من موضعها ومقتطفها الحرفي قبل العرض، وحُجب {r} حكمًا لفشل التحقق. نطاق كل فحص وما لم يُفحص مذكوران في جدول الفحوص.',
    aiCtx: 'التحليل السياقي ({m}، تعليمات {v}، {n} من {t} موضعًا)', aiNum: 'اتساق الأرقام عبر المخطوطة ({m}، تعليمات {v}، {n} من {t} موضعًا يحمل أرقامًا، في طلب واحد)', aiCite: 'تطابق الاستشهاد مع المرجع ({m}، تعليمات {v}، {n} من {t} زوجًا)',
    devDemo: 'نسخة تطوير. التحليل السياقي في هذا التقرير «معاينة تجريبية» بقاعدة محلية واحدة، بدون ذكاء اصطناعي. باقي الفحوص برمجية على جهاز المستخدم.',
    devAi: 'نسخة تطوير. الفحوص البرمجية تمت على جهاز المستخدم. ملاحظات «تحليل سياقي» مصدرها نموذج ذكاء اصطناعي ({m}، تعليمات {v}) أُرسل له {n} من {t} موضعًا من المخطوطة؛ كل ملاحظة تحقق برمجيًا من موضعها ومقتطفها، وحُجبت {r} ملاحظة فشلت في التحقق. هي ملاحظات تحتاج مراجعة المؤلف وليست أحكامًا نهائية.',
    synthetic: 'تنبيه: هذا التقرير مبني على ملفات اختبار اصطناعية.', project: 'المشروع', journal: 'المجلة المستهدفة', type: 'نوع المقال', date: 'تاريخ التشغيل', path: 'المسار',
    reportLang: 'لغة التقرير', scope: '1. نطاق الفحص', files: 'الملفات المفحوصة', role: 'الدور', file: 'الملف', version: 'الإصدار', hash: 'بصمة الملف (SHA-256)',
    manuscript: 'المخطوطة', guidelines: 'دليل المؤلفين', template: 'قالب المجلة', checks: 'الفحوص', check: 'الفحص', status: 'الحالة', detail: 'النطاق / السبب',
    cs: { done: 'اكتمل', partial: 'اكتمل جزئيًا', failed: 'تعذر', skipped: 'لم يُشغّل' }, engine: 'إصدار المحرك والقواعد',
    summary: '2. ملخص النتائج', byStatus: 'حسب الحالة', byPriority: 'حسب الأولوية (للبنود التي تحتاج إجراء)', count: 'العدد',
    reqs: '3. شروط المجلة المستخرجة', reqText: 'نص الشرط', source: 'المصدر', obligation: 'النوع', applies: 'الانطباق', limit: 'الحد', none: 'لا يوجد.',
    findings: '4. الملاحظات', category: 'الفئة', priority: 'الأولوية', reason: 'سبب الحالة', fact: 'الواقعة المرصودة', assessment: 'التقييم التحريري', action: 'الإجراء المقترح',
    authorData: 'بيانات مطلوبة من المؤلف', requirement: 'شرط المجلة', evidence: 'الأدلة', searchScope: 'نطاق البحث', method: 'طريقة التحقق', calcs: 'الحسبة (أعاد البرنامج حسابها)', follow: 'المتابعة', authorNote: 'ملاحظة المؤلف',
    limits: '5. حدود التغطية وما تعذر التحقق منه', msLimits: 'المخطوطة', gLimits: 'دليل المؤلفين', unverified: 'ملاحظات لم تُعرض لفشل التحقق من أدلتها', notes: 'ملاحظات عامة',
    closing: 'الجاهزية في هذا التقرير تعني استيفاء البنود المفحوصة فقط ضمن النطاق المذكور أعلاه. القرار النهائي للمؤلف والمجلة.',
    noFindings: 'لم تظهر ملاحظات في الفحوص المكتملة.', yes: 'ينطبق', no: 'لا ينطبق على نوع المقال',
  },
  en: {
    title: 'Nabil AI Report', subtitle: 'Manuscript review and journal compliance', dev: 'Development build. No AI model was used in this report; all checks are programmatic and ran on the user’s device.',
    devAiAny: 'Development build. Programmatic checks ran on the user’s device. Checks in this report that used an AI model: {list}. Every finding from them was programmatically verified against its location and verbatim excerpt before display, and {r} judgement(s) were withheld for failing that check. Each check’s scope and what was not checked are in the checks table.',
    aiCtx: 'contextual analysis ({m}, prompt {v}, {n} of {t} locations)', aiNum: 'numeric consistency across the manuscript ({m}, prompt {v}, {n} of {t} number-bearing locations, in one request)', aiCite: 'citation–reference match ({m}, prompt {v}, {n} of {t} pairs)',
    devDemo: 'Development build. Contextual analysis in this report is a “demo preview” using one local rule, no AI. Other checks are programmatic and ran on the user’s device.',
    devAi: 'Development build. Programmatic checks ran on the user’s device. “Contextual analysis” findings come from an AI model ({m}, prompt {v}) that received {n} of {t} manuscript locations; each finding was programmatically verified against its location and excerpt, and {r} finding(s) failing verification were withheld. They need the author’s review and are not final judgements.',
    synthetic: 'Notice: this report is based on synthetic test files.', project: 'Project', journal: 'Target journal', type: 'Article type', date: 'Run date', path: 'Path',
    reportLang: 'Report language', scope: '1. Scope', files: 'Files checked', role: 'Role', file: 'File', version: 'Version', hash: 'File fingerprint (SHA-256)',
    manuscript: 'Manuscript', guidelines: 'Author guidelines', template: 'Journal template', checks: 'Checks', check: 'Check', status: 'Status', detail: 'Scope / reason',
    cs: { done: 'Completed', partial: 'Partially completed', failed: 'Failed', skipped: 'Not run' }, engine: 'Engine and rules version',
    summary: '2. Summary', byStatus: 'By status', byPriority: 'By priority (items needing action)', count: 'Count',
    reqs: '3. Extracted journal requirements', reqText: 'Requirement text', source: 'Source', obligation: 'Type', applies: 'Applicability', limit: 'Limit', none: 'None.',
    findings: '4. Findings', category: 'Category', priority: 'Priority', reason: 'Status reason', fact: 'Observed fact', assessment: 'Editorial assessment', action: 'Suggested action',
    authorData: 'Data needed from author', requirement: 'Journal requirement', evidence: 'Evidence', searchScope: 'Search scope', method: 'Verification method', calcs: 'Calculation (re-computed by the app)', follow: 'Follow-up', authorNote: 'Author note',
    limits: '5. Coverage limits and unverifiable items', msLimits: 'Manuscript', gLimits: 'Author guidelines', unverified: 'Findings withheld because evidence verification failed', notes: 'General notes',
    closing: 'Readiness in this report means only that the checked items are satisfied within the scope above. The final decision rests with the author and the journal.',
    noFindings: 'No findings in the completed checks.', yes: 'Applies', no: 'Does not apply to article type',
  },
};

export async function buildReport({ project, run, followUps = {}, lang = 'ar' }) {
  const L = T[lang];
  const rtl = lang === 'ar';
  const tx = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] ?? o.ar ?? '');

  const run_ = (text, o = {}) => new TextRun({ text, bold: o.bold, size: o.size, color: o.color, rightToLeft: o.rtl ?? rtl, font: { ascii: FONT, cs: FONT, hAnsi: FONT }, italics: o.italics });
  const para = (text, o = {}) => {
    const dirRtl = o.auto ? hasArabic(text) : (o.rtl ?? rtl);
    return new Paragraph({
      bidirectional: dirRtl, alignment: dirRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
      heading: o.heading, spacing: { after: o.after ?? 80 },
      children: [run_(text, { ...o, rtl: dirRtl })],
    });
  };
  const heading = (text, level = HeadingLevel.HEADING_1) => para(text, { heading: level, bold: true, size: level === HeadingLevel.HEADING_1 ? 30 : 26, after: 120 });
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
  const cell = (content, o = {}) => new TableCell({
    width: o.width ? { size: o.width, type: WidthType.PERCENTAGE } : undefined,
    shading: o.shade ? { type: ShadingType.CLEAR, fill: o.shade, color: 'auto' } : undefined,
    borders: { top: border, bottom: border, left: border, right: border },
    children: (Array.isArray(content) ? content : [content]).map((c) => (typeof c === 'string' ? para(c, { bold: o.bold, auto: o.auto, size: 20 }) : c)),
  });
  const table = (rows, widths, headerRow = true) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: rtl,
    rows: rows.map((r, i) => new TableRow({ tableHeader: headerRow && i === 0, children: r.map((c, j) => cell(c, { width: widths?.[j], bold: headerRow && i === 0, shade: headerRow && i === 0 ? 'EEF2F7' : undefined })) })),
  });
  const kv = (pairs) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: rtl,
    rows: pairs.filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => new TableRow({ children: [cell(k, { width: 24, bold: true, shade: 'F6F7F9' }), cell(v, { width: 76 })] })),
  });

  const o = run.options;
  const children = [];
  children.push(para(L.title, { bold: true, size: 40, after: 40 }));
  children.push(para(L.subtitle, { size: 26, color: '555555', after: 160 }));
  // سطر المصدر يذكر كل فحص استخدم نموذجًا فعلًا. لا يجوز أن يقول التقرير «لم يُستخدم ذكاء اصطناعي»
  // بينما فيه ملاحظات من فحص الاستشهادات أو التحليل السياقي.
  const ctx = run.contextual && !run.contextual.failed ? run.contextual : null;
  const cm = run.citationMatch && !run.citationMatch.failed && run.citationMatch.sent ? run.citationMatch : null;
  const num = run.numbers && !run.numbers.failed && run.numbers.coverage ? run.numbers : null;
  const fill = (tpl, x, n, t) => tpl.replace('{m}', x.model || '—').replace('{v}', x.promptVersion || '—')
    .replace('{n}', String(n ?? '—')).replace('{t}', String(t ?? '—'));
  const parts = [];
  if (ctx && !ctx.demo) parts.push(fill(L.aiCtx, ctx, ctx.coverage?.sent, ctx.coverage?.total));
  if (cm && !cm.demo) parts.push(fill(L.aiCite, cm, cm.sent, cm.pairs));
  if (num && !num.demo) parts.push(fill(L.aiNum, num, num.coverage.sent, num.coverage.withNumbers));
  const withheld = (ctx && !ctx.demo ? ctx.rejected?.length || 0 : 0) + (cm && !cm.demo ? cm.rejected?.length || 0 : 0) + (num && !num.demo ? num.rejected?.length || 0 : 0);
  const aiLine = parts.length
    ? L.devAiAny.replace('{list}', parts.join(lang === 'en' ? '; ' : '؛ ')).replace('{r}', String(withheld))
    : (ctx?.demo || cm?.demo || num?.demo) ? L.devDemo : L.dev;
  children.push(para(aiLine, { size: 18, color: '8A5A00', italics: true }));
  if (project.synthetic) children.push(para(L.synthetic, { size: 18, color: 'B00020', bold: true }));
  children.push(kv([
    [L.project, project.name],
    [L.journal, project.journal || '—'],
    [L.type, tx(ARTICLE_TYPES[o.articleType])],
    [L.path, o.path === 'both' ? `${tx(PATHS.review)} + ${tx(PATHS.journal)}` : tx(PATHS[o.path])],
    [L.date, new Date(run.createdAt).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB')],
  ]));

  // 1. النطاق
  children.push(heading(L.scope));
  children.push(para(L.files, { bold: true }));
  children.push(table([
    [L.role, L.file, L.version, L.hash],
    ...run.files.map((f) => [({ manuscript: L.manuscript, template: L.template, guidelines: L.guidelines, original: lang === 'ar' ? 'النسخة الأصلية' : 'Original version', revised: lang === 'ar' ? 'النسخة المعدلة' : 'Revised version', comments: lang === 'ar' ? 'تعليقات المحكّمين' : 'Reviewer comments', response: lang === 'ar' ? 'مسودة خطاب الرد' : 'Draft response letter', titlePage: lang === 'ar' ? 'صفحة العنوان' : 'Title page', coverLetter: lang === 'ar' ? 'خطاب التغطية' : 'Cover letter', blinded: lang === 'ar' ? 'نسخة التحكيم المعمّاة' : 'Blinded review copy', supplementary: lang === 'ar' ? 'ملف تكميلي' : 'Supplementary file' })[f.role] || f.role, f.fileName, String(f.version), (f.sha256 || '').slice(0, 16) + '…']),
  ], [18, 44, 10, 28]));
  children.push(para(L.checks, { bold: true }));
  children.push(table([
    [L.check, L.status, L.detail],
    ...run.checks.map((c) => [tx(c.name), L.cs[c.status] || c.status, [tx(c.scope), tx(c.reason)].filter(Boolean).join(' — ') || '—']),
  ], [34, 16, 50]));
  if (run.guidelineScope) children.push(para(tx(run.guidelineScope), { size: 20, color: '8A5A00' }));
  children.push(para(`${L.engine}: ${run.engineVersion} / ${run.rulesVersion}`, { size: 18, color: '666666' }));

  // 2. الملخص
  children.push(heading(L.summary));
  const byStatus = {};
  const byPrio = {};
  for (const f of run.findings) {
    byStatus[f.status] = (byStatus[f.status] || 0) + 1;
    if (!['compliant', 'not_applicable'].includes(f.status)) byPrio[f.priority] = (byPrio[f.priority] || 0) + 1;
  }
  children.push(para(L.byStatus, { bold: true }));
  children.push(table([[L.status, L.count], ...Object.keys(STATUS).filter((k) => byStatus[k]).map((k) => [tx(STATUS[k]), String(byStatus[k])])], [70, 30]));
  if (Object.keys(byPrio).length) {
    children.push(para(L.byPriority, { bold: true }));
    children.push(table([[L.priority, L.count], ...['high', 'medium', 'low'].filter((k) => byPrio[k]).map((k) => [tx(PRIORITY[k]), String(byPrio[k])])], [70, 30]));
  }

  // 3. الشروط
  if (run.files.some((f) => f.role === 'guidelines' || f.role === 'template')) {
    children.push(heading(L.reqs));
    if (!run.requirements.length) children.push(para(L.none));
    else children.push(table([
      [L.reqText, L.source, L.obligation, L.applies],
      ...run.requirements.map((r) => [
        [para(r.textOriginal, { auto: true, size: 20 })],
        `${r.source.fileName} (v${r.source.version}) — ${tx(r.source.label)}${r.key !== 'declaration' ? ` — ${describeLimit(r, lang)}` : ''}`,
        tx({ mandatory: { ar: 'إلزامي', en: 'Mandatory' }, recommended: { ar: 'موصى به', en: 'Recommended' }, unspecified: { ar: 'غير محدد', en: 'Unspecified' } }[r.obligation]),
        `${r.applicability.applies ? L.yes : L.no} — ${tx(r.applicability)}`,
      ]),
    ], [40, 26, 14, 20]));
  }

  // 4. الملاحظات
  children.push(heading(L.findings));
  if (!run.findings.length) children.push(para(L.noFindings));
  for (const f of run.findings) {
    const fu = followUps[f.key] || {};
    children.push(para(`${f.id} — ${tx(f.title)}`, { bold: true, size: 24, after: 60 }));
    const evParas = f.evidence.flatMap((e) => [
      para(`${e.fileName} (v${e.version}) — ${tx(e.label)}`, { size: 18, color: '555555', after: 20 }),
      para(`«${e.excerpt}»`, { auto: true, size: 20, after: 80 }),
    ]);
    const reqParas = f.requirement
      ? (f.requirement.texts
        ? f.requirement.texts.flatMap((t) => [para(`«${t.text}»`, { auto: true, size: 20 }), para(`${tx(t.label)} — ${tx(t.limit)}`, { size: 18, color: '555555' })])
        : [para(`«${f.requirement.text}»`, { auto: true, size: 20 }), para(`${f.requirement.fileName} (v${f.requirement.version}) — ${tx(f.requirement.label)} — ${tx(f.requirement.obligation)} — ${tx(f.requirement.applicability)}`, { size: 18, color: '555555' })])
      : null;
    children.push(kv([
      [L.path, tx(PATHS[f.path])],
      [L.category, tx(f.category)],
      [L.priority, tx(PRIORITY[f.priority])],
      [L.status, tx(STATUS[f.status])],
      [L.reason, tx(f.statusReason)],
      [L.requirement, reqParas],
      [L.fact, tx(f.fact)],
      [L.assessment, tx(f.assessment)],
      [L.action, tx(f.action)],
      [L.authorData, tx(f.authorData)],
      [L.evidence, evParas.length ? evParas : null],
      [L.searchScope, tx(f.scope)],
      [L.calcs, f.calculations?.length ? f.calculations.map((c) => `${c.expression.replace(/\*/g, '×')} = ${c.result} ✓`).join(' ; ') : null],
      [L.method, tx(METHOD[f.method])],
      [L.follow, tx(FOLLOW[fu.status || f.followUp])],
      [L.authorNote, fu.note || null],
    ]));
    children.push(para('', { after: 120 }));
  }

  // 5. الحدود
  children.push(heading(L.limits));
  const lim = (title, arr) => {
    if (!arr?.length) return;
    children.push(para(title, { bold: true }));
    for (const l of arr) children.push(para(`• ${tx(l)}`, { size: 20 }));
  };
  lim(L.notes, run.notes);
  lim(L.msLimits, run.coverage.manuscript);
  lim(L.gLimits, run.coverage.guidelines);
  if (ctx?.rejected?.length) lim(L.unverified + (lang === 'ar' ? ' (تحليل سياقي)' : ' (contextual analysis)'), ctx.rejected.map((u) => ({ ar: `${tx(u.title)} (${u.reasons.join(', ')})`, en: `${tx(u.title)} (${u.reasons.join(', ')})` })));
  if (run.unverified?.length) lim(L.unverified, run.unverified.map((u) => ({ ar: `${tx(u.title)} (${u.problems.join(', ')})`, en: `${tx(u.title)} (${u.problems.join(', ')})` })));
  children.push(para(L.closing, { bold: true, size: 20, color: '333333' }));

  const doc = new Document({
    creator: 'Nabil AI', title: `${L.title} — ${project.name}`,
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ['Nabil AI — ', PageNumber.CURRENT], size: 16, color: '888888' })] })] }) },
      children,
    }],
  });
  return doc;
}

export async function reportBlob(args) {
  return Packer.toBlob(await buildReport(args));
}
export async function reportBuffer(args) {
  return Packer.toBuffer(await buildReport(args));
}
