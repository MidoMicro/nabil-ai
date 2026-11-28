// منسّق التشغيل: يقرأ الملفات مرة واحدة، يشغّل الفحوص حسب المسار، يتحقق من الأدلة، ويُخرج سجل تشغيل كامل.
import { readDocx } from '../readers/docx.js';
import { readPdf } from '../readers/pdf.js';
import { sniffType } from '../readers/guard.js';
import { extractRequirements } from './guidelines.js';
import { checkKeywords } from './checks/keywords.js';
import { checkFigures } from './checks/figures.js';
import { checkRatios } from './checks/ratios.js';
import { checkCitations } from './checks/citations.js';
import { checkWordLimits } from './checks/wordcount.js';
import { checkSections, checkDeclarations, checkCausalLanguage, checkSearchStrategy } from './checks/structure.js';
import { checkAiDirectedText } from './checks/ai-directed.js';
import { checkHyphens } from './checks/hyphens.js';
import { checkRequiredFiles, checkTitle, checkAuthors, checkBlinding, identityFrom } from './checks/package.js';
import { verifyAll } from './verify.js';
import { ENGINE_VERSION, RULES_VERSION, ARTICLE_TYPES, resetIds } from './model.js';

/** معلومات بنية المخطوطة اللازمة لخطة التعديل: أين نُدرج الإقرارات والتسميات، وما لغة المخطوطة. */
export function manuscriptLayout(ms) {
  const paras = ms.blocks.filter((b) => b.type === 'para' && b.text && !b.inTextBox);
  const refsHeading = paras.find((b) => b.isHeading && b.section === 'references');
  const bodyRef = [...paras].reverse().find((b) => !b.isHeading && !['references', 'front', 'abstract', 'keywords'].includes(b.section) && !b.numbered) || paras.find((b) => !b.isHeading);
  const headingRef = paras.find((b) => b.isHeading && b.section !== 'front') || null;
  const arabic = paras.filter((b) => /[\u0600-\u06FF]/.test(b.text)).length;
  return {
    refsHeadingId: refsHeading?.id || null,
    bodyRefId: bodyRef?.id || null,
    headingRefId: headingRef?.id || null,
    msLang: arabic > paras.length / 2 ? 'ar' : 'en',
  };
}

export async function readAny(buf, meta, pdfjs) {
  const kind = sniffType(new Uint8Array(buf.slice(0, 8)));
  if (kind === 'pdf') return readPdf(buf, pdfjs, meta);
  return readDocx(buf, meta);
}

const CHECK_NAMES = {
  read_manuscript: { ar: 'قراءة المخطوطة', en: 'Read manuscript' },
  read_guidelines: { ar: 'قراءة دليل المؤلفين', en: 'Read author guidelines' },
  read_template: { ar: 'قراءة قالب المجلة', en: 'Read journal template' },
  extract_requirements: { ar: 'استخراج شروط المجلة', en: 'Extract journal requirements' },
  figures_tables: { ar: 'إحالات الأشكال والجداول وتسمياتها', en: 'Figure/table citations and captions' },
  ratios: { ar: 'اتساق النسب بين الملخص والجداول', en: 'Percentages: abstract vs tables' },
  citations: { ar: 'الاستشهادات مقابل قائمة المراجع', en: 'Citations vs reference list' },
  sections: { ar: 'أقسام المخطوطة حسب نوع المقال', en: 'Sections by article type' },
  declarations: { ar: 'الإقرارات', en: 'Declarations' },
  causal: { ar: 'اللغة السببية في الاستنتاج', en: 'Causal wording in conclusions' },
  ai_directed: { ar: 'نصوص موجّهة للذكاء الاصطناعي ونصوص مخفية', en: 'AI-directed and hidden text' },
  hyphens: { ar: 'كلمات مقطوعة بشرطة', en: 'Words split by a hyphen' },
  search_strategy: { ar: 'وصف جمع الأدبيات (المراجعة السردية)', en: 'Literature-search description (narrative review)' },
  keywords: { ar: 'حد الكلمات المفتاحية', en: 'Keyword limit' },
  keywords_count: { ar: 'عدّ الكلمات المفتاحية', en: 'Keyword count' },
  word_limits: { ar: 'حدود عدد الكلمات (الملخص والنص)', en: 'Word limits (abstract and main text)' },
  read_package: { ar: 'قراءة ملفات حزمة التقديم', en: 'Read submission package files' },
  package_files: { ar: 'قائمة الملفات المطلوبة', en: 'Required files list' },
  package_identity: { ar: 'اتساق العنوان والمؤلفين بين الملفات', en: 'Title and author consistency across files' },
  package_blinding: { ar: 'بيانات التعريف في نسخة التحكيم', en: 'Identifying data in the review copy' },
};

/**
 * @param input.manuscript {buf, fileName, version, sha256}
 * @param input.guidelines {buf, fileName, version, sha256} | null
 * @param input.template {buf, fileName, version, sha256} | null   قالب المجلة أو قائمة التحقق (اختياري)
 * @param input.options {path:'review'|'journal'|'both', articleType, reportLang, journalName}
 */
export async function runAnalysis({ manuscript, guidelines, template = null, packageFiles = {}, options, pdfjs, pdfOptions = {} }) {
  resetIds();
  const doReview = options.path === 'review' || options.path === 'both';
  const doJournal = options.path === 'journal' || options.path === 'both';
  const doPackage = options.path === 'package';
  const checks = [];
  const findings = [];
  const maps = {};
  const notes = [];
  const result = {
    engineVersion: ENGINE_VERSION, rulesVersion: RULES_VERSION, model: null,
    createdAt: new Date().toISOString(), options,
    files: [], checks, findings: [], unverified: [], requirements: [], guidelineScope: null,
    coverage: { manuscript: [], guidelines: [] }, info: {}, notes,
  };
  const check = (id, status, extra = {}) => checks.push({ id, name: CHECK_NAMES[id], status, ...extra });
  const run = (id, fn) => {
    try { return fn(); } catch (e) {
      check(id, 'failed', { reason: { ar: `خطأ داخلي في الفحص: ${e.message}. هذا لا يعني أن المخطوطة مطابقة.`, en: `Internal error: ${e.message}. This does not mean the manuscript complies.` } });
      return null;
    }
  };

  const at = ARTICLE_TYPES[options.articleType] || ARTICLE_TYPES.other;
  if (!at.supported) {
    notes.push({
      ar: 'نوع المقال المختار غير مدعوم بعد بقواعد خاصة. شُغّلت الفحوص العامة فقط، ولم تُطبق متطلبات الأقسام أو الإقرارات الخاصة بنوع مقال.',
      en: 'The selected article type is not yet supported with type-specific rules. Only general checks were run.',
    });
  }

  // 1) قراءة المخطوطة (مرة واحدة لكل المسارات)
  let ms;
  try {
    ms = await readDocx(manuscript.buf, { fileName: manuscript.fileName, version: manuscript.version });
    maps.manuscript = ms;
    result.files.push({ role: 'manuscript', fileName: manuscript.fileName, version: manuscript.version, sha256: manuscript.sha256, bytes: manuscript.buf.byteLength });
    result.coverage.manuscript = ms.limitations;
    result.info.manuscriptStats = ms.stats;
    result.info.layout = manuscriptLayout(ms);
    check('read_manuscript', 'done', { scope: { ar: `${ms.stats.paragraphs} فقرة، ${ms.stats.tables} جدول`, en: `${ms.stats.paragraphs} paragraphs, ${ms.stats.tables} tables` } });
  } catch (e) {
    check('read_manuscript', 'failed', { reason: { ar: e.messageAr || 'تعذرت قراءة المخطوطة.', en: e.message } });
    return result;
  }

  // 2) الدليل والقالب
  const guides = [];
  const readSource = async (file, role, checkId, label) => {
    try {
      const gmap = await readAny(file.buf, { fileName: file.fileName, version: file.version, ...pdfOptions }, pdfjs);
      maps[role] = gmap;
      result.files.push({ role, fileName: file.fileName, version: file.version, sha256: file.sha256, bytes: file.buf.byteLength });
      const lims = gmap.limitations.filter((l) => l.code !== 'headers' && l.code !== 'pages').map((l) => ({ ...l, ar: `${label.ar}: ${l.ar}`, en: `${label.en}: ${l.en}` }));
      result.coverage.guidelines.push(...lims);
      check(checkId, gmap.fullyUnreadable ? 'partial' : 'done', {
        scope: gmap.kind === 'pdf' ? { ar: `${gmap.pageCount} صفحة، تعذرت قراءة ${gmap.unreadablePages.length}`, en: `${gmap.pageCount} pages, ${gmap.unreadablePages.length} unreadable` } : { ar: `${gmap.stats.paragraphs} فقرة`, en: `${gmap.stats.paragraphs} paragraphs` },
        reason: gmap.fullyUnreadable ? { ar: 'لم يُستخرج أي نص (يبدو ممسوحًا ضوئيًا).', en: 'No text extracted (appears scanned).' } : null,
      });
      const extraction = gmap.fullyUnreadable ? { requirements: [], scope: null } : extractRequirements(gmap, { articleType: options.articleType, role });
      guides.push({ role, map: gmap, extraction });
    } catch (e) {
      check(checkId, 'failed', { reason: { ar: e.messageAr || 'تعذرت قراءة الملف.', en: e.message } });
    }
  };
  if (doJournal) {
    if (!guidelines) check('read_guidelines', 'skipped', { reason: { ar: 'لم يُرفع دليل المؤلفين؛ مسار المطابقة يحتاجه.', en: 'No author guidelines uploaded.' } });
    else await readSource(guidelines, 'guidelines', 'read_guidelines', { ar: 'الدليل', en: 'Guidelines' });
    if (template) await readSource(template, 'template', 'read_template', { ar: 'القالب', en: 'Template' });
    const g = guides.find((x) => x.role === 'guidelines');
    if (guides.length) {
      result.requirements = guides.flatMap((x) => x.extraction.requirements);
      result.guidelineScope = guides.find((x) => x.extraction.scope)?.extraction.scope || null;
      const allUnreadable = guides.every((x) => x.map.fullyUnreadable);
      check('extract_requirements', allUnreadable ? 'failed' : 'done', {
        scope: result.guidelineScope ? { ar: `${result.requirements.length} بند. ${result.guidelineScope.ar}`, en: `${result.requirements.length} item(s). ${result.guidelineScope.en}` } : null,
        reason: allUnreadable ? { ar: 'الملفات المرفوعة غير مقروءة.', en: 'Uploaded sources are unreadable.' } : null,
      });
    }
    void g;
  }
  const guide = guides.find((x) => x.role === 'guidelines') || null;

  // 3) فحوص المراجعة
  if (doReview) {
    const fig = run('figures_tables', () => checkFigures(ms));
    if (fig) { findings.push(...fig.findings); result.info.figures = fig.info; check('figures_tables', 'done', { scope: { ar: 'كل فقرات المخطوطة عدا قائمة المراجع', en: 'All manuscript paragraphs except references' } }); }

    const rat = run('ratios', () => checkRatios(ms));
    if (rat) {
      findings.push(...rat.findings);
      result.info.ratios = rat.info;
      const noAbs = !rat.info.abstractParagraphs;
      check('ratios', noAbs ? 'partial' : 'done', {
        scope: rat.info.tablePercentCells
          ? { ar: `قورنت ${rat.info.compared} قيمة من الملخص بصفوف جداول مطابقة الاسم`, en: `${rat.info.compared} abstract value(s) compared with matching table rows` }
          : { ar: 'لا توجد نسب مئوية في جداول المستند المقروءة؛ لا شيء للمقارنة', en: 'No percentages in readable tables; nothing to compare' },
        reason: noAbs ? { ar: 'لم يُتعرف على قسم الملخص.', en: 'Abstract not identified.' } : null,
      });
    }

    const cit = run('citations', () => checkCitations(ms));
    if (cit) {
      findings.push(...cit.findings);
      result.info.citations = cit.info;
      if (cit.limitation) { result.coverage.manuscript.push({ ...cit.limitation, impact: 'citations' }); check('citations', 'partial', { reason: { ar: cit.limitation.ar, en: cit.limitation.en } }); }
      else check('citations', 'done', { scope: { ar: `${cit.info.citations} إحالة، ${cit.info.references} مرجعًا`, en: `${cit.info.citations} citation(s), ${cit.info.references} reference(s)` } });
    }

    if (at.supported) {
      const sec = run('sections', () => checkSections(ms, { articleType: options.articleType }));
      if (sec) { findings.push(...sec.findings); result.info.sections = sec.info; check('sections', 'done'); }
    } else check('sections', 'skipped', { reason: { ar: 'نوع المقال غير مدعوم بقواعد أقسام بعد.', en: 'No section rules for this article type yet.' } });

    if (options.articleType === 'narrative_review') {
      const ss = run('search_strategy', () => checkSearchStrategy(ms, { articleType: options.articleType }));
      if (ss) { findings.push(...ss.findings); result.info.searchStrategy = ss.info; check('search_strategy', 'done', { scope: { ar: 'كل فقرات المخطوطة عدا قائمة المراجع', en: 'All manuscript paragraphs except the reference list' } }); }
    }

    const cau = run('causal', () => checkCausalLanguage(ms));
    if (cau) { findings.push(...cau.findings); check('causal', 'done', { scope: { ar: 'خاتمة المقال وجزء الاستنتاج في الملخص؛ بحث عن أفعال سببية صريحة فقط', en: 'Conclusion section and abstract conclusion; explicit causal verbs only' } }); }

    const hyp = run('hyphens', () => checkHyphens(ms));
    if (hyp) { findings.push(...hyp.findings); result.info.hyphens = hyp.info; check('hyphens', 'done', { scope: { ar: 'كل فقرات المخطوطة عدا قائمة المراجع؛ تُرصد الكلمة فقط إذا كان شكلها الموصول موجودًا في المستند', en: 'All manuscript paragraphs except references; a word is flagged only if its joined form occurs in the document' } }); }

    const aid = run('ai_directed', () => checkAiDirectedText(ms));
    if (aid) { findings.push(...aid.findings); result.info.aiDirected = aid.info; check('ai_directed', 'done', { scope: { ar: 'كل الفقرات ومربعات النص؛ عبارات شائعة وتنسيق الإخفاء/الأبيض/الخط الصغير', en: 'All paragraphs and text boxes; common phrases and hidden/white/tiny formatting' } }); }
  }

  // الإقرارات: مراجعة عامة، وتصبح شرط مجلة إذا ذكرها الدليل
  if (at.supported || result.requirements.some((r) => r.key === 'declaration')) {
    const dec = run('declarations', () => checkDeclarations(ms, { articleType: options.articleType, requirements: doJournal ? result.requirements : [], guides }));
    if (dec) {
      const keep = dec.findings.filter((f) => (f.path === 'review' ? doReview : doJournal));
      findings.push(...keep);
      result.info.declarations = dec.info;
      check('declarations', 'done', { scope: { ar: `موجود: ${dec.info.present.length}، متوقع: ${dec.info.expected.length}`, en: `Present: ${dec.info.present.length}, expected: ${dec.info.expected.length}` } });
    }
  }

  // 4) مطابقة المجلة
  const kwRes = run('keywords', () => checkKeywords(ms, doJournal && guide ? guide : null, { articleType: options.articleType, extraRequirements: result.requirements }));
  if (kwRes) {
    result.info.keywords = kwRes.info;
    if (doJournal && guide) { findings.push(...kwRes.findings); check('keywords', 'done'); }
    else if (doJournal) check('keywords', 'skipped', { reason: { ar: 'لا يوجد دليل مؤلفين مقروء.', en: 'No readable guidelines.' } });
    if (doReview) check('keywords_count', 'done', { scope: kwRes.info.found ? { ar: `العدد: ${kwRes.info.count}`, en: `Count: ${kwRes.info.count}` } : { ar: 'لم يُعثر على قائمة كلمات مفتاحية', en: 'No keyword list found' } });
  }
  if (doJournal && guides.length) {
    const wl = run('word_limits', () => checkWordLimits(ms, guides, result.requirements));
    if (wl) { findings.push(...wl.findings); result.info.words = wl.info; check('word_limits', 'done', { scope: { ar: `الملخص ${wl.info.abstract.withLabels} كلمة، أقسام النص ${wl.info.main.body} كلمة`, en: `Abstract ${wl.info.abstract.withLabels} words, body ${wl.info.main.body} words` } }); }
  }

  // 4ب) فحص حزمة التقديم
  if (doPackage) {
    const roles = ['titlePage', 'coverLetter', 'blinded', 'supplementary'];
    const read = {};
    for (const role of roles) {
      const f = packageFiles[role];
      if (!f) continue;
      try {
        read[role] = await readDocx(f.buf, { fileName: f.fileName, version: f.version });
        maps[role] = read[role];
        result.files.push({ role, fileName: f.fileName, version: f.version, sha256: f.sha256, bytes: f.buf.byteLength });
        result.coverage.manuscript.push(...read[role].limitations
          .filter((l) => l.code !== 'pages')
          .map((l) => ({ ...l, ar: `${f.fileName}: ${l.ar}`, en: `${f.fileName}: ${l.en}` })));
      } catch (e) {
        check('read_package', 'failed', { reason: { ar: `تعذرت قراءة ${f.fileName}: ${e.messageAr || e.message}`, en: `Could not read ${f.fileName}: ${e.message}` } });
      }
    }
    const present = ['manuscript', ...roles.filter((r) => read[r])];
    check('read_package', 'done', {
      scope: { ar: `الملفات المقروءة: ${present.length} (${present.join('، ')}).`, en: `Files read: ${present.length} (${present.join(', ')}).` },
    });

    const files = run('package_files', () => checkRequiredFiles(present, { doubleBlind: !!options.doubleBlind }));
    if (files) {
      findings.push(...files.findings); result.info.packageFiles = files.info;
      check('package_files', 'done', { scope: files.findings[0]?.scope || null });
    }

    const tp = read.titlePage || null;
    if (tp) {
      const idf = run('package_identity', () => [...checkTitle(ms, tp), ...checkAuthors(ms, tp)]);
      if (idf) {
        findings.push(...idf);
        check('package_identity', 'done', { scope: idf[0]?.scope || { ar: 'قُورن العنوان وقائمة المؤلفين بين المخطوطة وصفحة العنوان.', en: 'Title and author list compared between the manuscript and the title page.' } });
      }
    } else {
      check('package_identity', 'skipped', { reason: { ar: 'لم تُرفع صفحة العنوان، فلا مرجع لمقارنة العنوان وأسماء المؤلفين.', en: 'No title page uploaded, so there is nothing to compare the title and author names against.' } });
    }

    if (read.blinded) {
      const bl = run('package_blinding', () => checkBlinding(read.blinded, identityFrom(tp, ms)));
      if (bl) { findings.push(...bl); check('package_blinding', 'done', { scope: bl[0]?.scope || null }); }
    } else {
      check('package_blinding', 'skipped', { reason: { ar: 'لم تُرفع نسخة التحكيم المعمّاة.', en: 'No blinded review copy uploaded.' } });
    }
  }

  // 5) التحقق من الأدلة
  const { verified, rejected } = verifyAll(findings, maps);
  result.findings = verified;
  result.unverified = rejected.map((r) => ({ id: r.finding.id, key: r.finding.key, title: r.finding.title, problems: r.problems }));
  result.contexts = {};
  for (const f of verified) for (const e of f.evidence) {
    const u = maps[e.role]?.units[e.unitId];
    if (u) result.contexts[`${e.role}:${e.unitId}`] = u.text.length > 2000 ? u.text.slice(0, 2000) + '…' : u.text;
  }
  return result;
}
