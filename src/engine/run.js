// منسّق التشغيل: يقرأ الملفات مرة واحدة، يشغّل الفحوص حسب المسار، يتحقق من الأدلة، ويُخرج سجل تشغيل كامل.
import { readDocx } from '../readers/docx.js';
import { readPdf } from '../readers/pdf.js';
import { sniffType } from '../readers/guard.js';
import { extractRequirements } from './guidelines.js';
import { checkKeywords } from './checks/keywords.js';
import { checkFigures } from './checks/figures.js';
import { checkRatios } from './checks/ratios.js';
import { verifyAll } from './verify.js';
import { ENGINE_VERSION, RULES_VERSION, ARTICLE_TYPES, resetIds } from './model.js';

export async function readAny(buf, meta, pdfjs) {
  const kind = sniffType(new Uint8Array(buf.slice(0, 8)));
  if (kind === 'pdf') return readPdf(buf, pdfjs, meta);
  return readDocx(buf, meta);
}

const CHECK_NAMES = {
  read_manuscript: { ar: 'قراءة المخطوطة', en: 'Read manuscript' },
  read_guidelines: { ar: 'قراءة دليل المؤلفين', en: 'Read author guidelines' },
  extract_requirements: { ar: 'استخراج شروط المجلة', en: 'Extract journal requirements' },
  figures_tables: { ar: 'إحالات الأشكال والجداول وتسمياتها', en: 'Figure/table citations and captions' },
  ratios: { ar: 'اتساق النسب بين الملخص والجداول', en: 'Percentages: abstract vs tables' },
  keywords: { ar: 'حد الكلمات المفتاحية', en: 'Keyword limit' },
  keywords_count: { ar: 'عدّ الكلمات المفتاحية', en: 'Keyword count' },
};

/**
 * @param input.manuscript {buf, fileName, version, sha256}
 * @param input.guidelines {buf, fileName, version, sha256} | null
 * @param input.options {path:'review'|'journal'|'both', articleType, reportLang, journalName}
 */
export async function runAnalysis({ manuscript, guidelines, options, pdfjs, pdfOptions = {} }) {
  resetIds();
  const doReview = options.path === 'review' || options.path === 'both';
  const doJournal = options.path === 'journal' || options.path === 'both';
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

  const at = ARTICLE_TYPES[options.articleType] || ARTICLE_TYPES.other;
  if (!at.supported) {
    notes.push({
      ar: 'نوع المقال المختار غير مدعوم بعد بقواعد خاصة. شُغّلت الفحوص العامة فقط (الأشكال والجداول، اتساق النسب، الكلمات المفتاحية)، ولم تُطبق متطلبات خاصة بنوع مقال.',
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
    check('read_manuscript', 'done', { scope: { ar: `${ms.stats.paragraphs} فقرة، ${ms.stats.tables} جدول`, en: `${ms.stats.paragraphs} paragraphs, ${ms.stats.tables} tables` } });
  } catch (e) {
    check('read_manuscript', 'failed', { reason: { ar: e.messageAr || 'تعذرت قراءة المخطوطة.', en: e.message } });
    return result; // بدون مخطوطة لا توجد فحوص
  }

  // 2) الدليل
  let guide = null;
  if (doJournal) {
    if (!guidelines) {
      check('read_guidelines', 'skipped', { reason: { ar: 'لم يُرفع دليل المؤلفين؛ مسار المطابقة يحتاجه.', en: 'No author guidelines uploaded.' } });
    } else {
      try {
        const gmap = await readAny(guidelines.buf, { fileName: guidelines.fileName, version: guidelines.version, ...pdfOptions }, pdfjs);
        maps.guidelines = gmap;
        result.files.push({ role: 'guidelines', fileName: guidelines.fileName, version: guidelines.version, sha256: guidelines.sha256, bytes: guidelines.buf.byteLength });
        result.coverage.guidelines = gmap.limitations.filter((l) => l.code !== 'headers' && l.code !== 'pages');
        check('read_guidelines', gmap.fullyUnreadable ? 'partial' : 'done', {
          scope: gmap.kind === 'pdf' ? { ar: `${gmap.pageCount} صفحة، تعذرت قراءة ${gmap.unreadablePages.length}`, en: `${gmap.pageCount} pages, ${gmap.unreadablePages.length} unreadable` } : { ar: `${gmap.stats.paragraphs} فقرة`, en: `${gmap.stats.paragraphs} paragraphs` },
          reason: gmap.fullyUnreadable ? { ar: 'لم يُستخرج أي نص (يبدو ممسوحًا ضوئيًا).', en: 'No text extracted (appears scanned).' } : null,
        });
        const extraction = gmap.fullyUnreadable ? { requirements: [], scope: null } : extractRequirements(gmap, { articleType: options.articleType });
        guide = { map: gmap, extraction };
        result.requirements = extraction.requirements;
        result.guidelineScope = extraction.scope;
        check('extract_requirements', gmap.fullyUnreadable ? 'failed' : 'done', {
          scope: extraction.scope ? { ar: extraction.scope.ar, en: extraction.scope.en } : null,
          reason: gmap.fullyUnreadable ? { ar: 'الدليل غير مقروء.', en: 'Guidelines unreadable.' } : null,
        });
      } catch (e) {
        check('read_guidelines', 'failed', { reason: { ar: e.messageAr || 'تعذرت قراءة الدليل.', en: e.message } });
      }
    }
  }

  // 3) الفحوص
  const run = (id, fn) => {
    try { return fn(); } catch (e) {
      check(id, 'failed', { reason: { ar: `خطأ داخلي في الفحص: ${e.message}. هذا لا يعني أن المخطوطة مطابقة.`, en: `Internal error: ${e.message}. This does not mean the manuscript complies.` } });
      return null;
    }
  };

  if (doReview) {
    const fig = run('figures_tables', () => checkFigures(ms));
    if (fig) { findings.push(...fig.findings); result.info.figures = fig.info; check('figures_tables', 'done', { scope: { ar: 'كل فقرات المخطوطة عدا قائمة المراجع', en: 'All manuscript paragraphs except references' } }); }
    const rat = run('ratios', () => checkRatios(ms));
    if (rat) {
      findings.push(...rat.findings);
      result.info.ratios = rat.info;
      const none = !rat.info.abstractParagraphs || !rat.info.tablePercentCells;
      check('ratios', none ? 'partial' : 'done', {
        scope: { ar: `قورنت ${rat.info.compared} قيمة من الملخص بصفوف جداول مطابقة الاسم`, en: `${rat.info.compared} abstract value(s) compared with matching table rows` },
        reason: none ? { ar: !rat.info.abstractParagraphs ? 'لم يُتعرف على قسم الملخص.' : 'لا توجد نسب مئوية في جداول المستند المقروءة.', en: !rat.info.abstractParagraphs ? 'Abstract not identified.' : 'No percentages in readable tables.' } : null,
      });
    }
  }

  const kwRes = run('keywords', () => checkKeywords(ms, doJournal && guide ? guide : null, { articleType: options.articleType }));
  if (kwRes) {
    result.info.keywords = kwRes.info;
    if (doJournal && guide) { findings.push(...kwRes.findings); check('keywords', 'done'); }
    else if (doJournal) check('keywords', 'skipped', { reason: { ar: 'لا يوجد دليل مؤلفين مقروء.', en: 'No readable guidelines.' } });
    if (doReview) check('keywords_count', 'done', { scope: kwRes.info.found ? { ar: `العدد: ${kwRes.info.count}`, en: `Count: ${kwRes.info.count}` } : { ar: 'لم يُعثر على قائمة كلمات مفتاحية', en: 'No keyword list found' } });
  }

  // 4) التحقق من الأدلة
  const { verified, rejected } = verifyAll(findings, maps);
  result.findings = verified;
  // سياق كل دليل (نص الموضع كاملًا) لعرضه بجوار الملاحظة
  result.contexts = {};
  for (const f of verified) for (const e of f.evidence) {
    const u = maps[e.role]?.units[e.unitId];
    if (u) result.contexts[`${e.role}:${e.unitId}`] = u.text.length > 2000 ? u.text.slice(0, 2000) + '…' : u.text;
  }
  result.unverified = rejected.map((r) => ({ id: r.finding.id, key: r.finding.key, title: r.finding.title, problems: r.problems }));
  return result;
}
