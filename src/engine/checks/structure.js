// الأقسام حسب نوع المقال، والإقرارات، واللغة السببية في الاستنتاج.
import { makeFinding, evidence } from '../model.js';
import { SECTION_TITLES } from '../../readers/sections.js';
import { DECLARATIONS } from '../guidelines.js';

// الأقسام المتوقعة لكل نوع مقال: required (يحتاج تحققًا عند الغياب) / recommended (توصية)
const EXPECTED = {
  original: { required: ['abstract', 'introduction', 'methods', 'results', 'discussion', 'references'], recommended: ['conclusion'] },
  narrative_review: { required: ['abstract', 'introduction', 'references'], recommended: ['conclusion'] },
};

export function checkSections(ms, { articleType }) {
  const findings = [];
  const exp = EXPECTED[articleType];
  const found = [...new Set(ms.blocks.filter((b) => b.type === 'para' && b.isHeading).map((b) => b.section))];
  // أقسام عُرفت من عناوين مضمّنة (Abstract: ..., Keywords: ...)
  for (const b of ms.blocks) if (b.type === 'para' && b.text && !found.includes(b.section) && b.section !== 'front' && b.section !== 'body') found.push(b.section);
  const info = { found };
  if (!exp) return { info, findings };
  const seen = ms.blocks.filter((b) => b.type === 'para' && b.isHeading).map((b) => b.text).slice(0, 30);
  const scope = {
    ar: `العناوين التي تعرّف عليها القارئ: ${seen.join(' · ') || '—'}. يُطابق العنوان بأسماء الأقسام الشائعة بالعربية والإنجليزية.`,
    en: `Headings recognised: ${seen.join(' · ') || '—'}. Headings are matched against common section names in Arabic and English.`,
  };
  const cat = { ar: 'بنية المخطوطة', en: 'Manuscript structure' };
  for (const [list, status, priority] of [[exp.required, 'needs_verification', 'medium'], [exp.recommended, 'recommendation', 'low']]) {
    for (const key of list) {
      if (found.includes(key)) continue;
      findings.push(makeFinding({
        key: `review:section_missing:${key}`, path: 'review', category: cat, status, priority,
        title: { ar: `لم يُعثر على قسم «${SECTION_TITLES[key].ar}»`, en: `No "${SECTION_TITLES[key].en}" section found` },
        fact: { ar: `لم يُتعرف على عنوان قسم «${SECTION_TITLES[key].ar} / ${SECTION_TITLES[key].en}» في المخطوطة.`, en: `No heading for "${SECTION_TITLES[key].en}" was recognised.` },
        assessment: status === 'recommendation'
          ? { ar: 'كثير من المجلات تتوقع قسمًا مستقلًا لهذا الجزء، وبعضها يدمجه في المناقشة.', en: 'Many journals expect a separate section; some merge it into the Discussion.' }
          : { ar: 'قد يكون القسم موجودًا بعنوان غير معتاد، أو غائبًا فعلًا.', en: 'The section may exist under an unusual title, or be missing.' },
        action: { ar: 'تحقق من وجود القسم وعنوانه وفق نوع المقال وتعليمات المجلة.', en: 'Check the section exists and is titled per article type and journal instructions.' },
        scope,
      }));
    }
  }
  return { info, findings };
}

// أنماط البحث عن الإقرارات داخل المخطوطة
const MS_PATTERNS = {
  ethics: /ethic(?:s|al)\s+(?:approval|committee|review|board|clearance)|institutional review board|\bIRB\b|research ethics|declaration of helsinki|لجنة (?:أخلاقيات|الأخلاقيات)|الموافقة الأخلاقية|الموافقة على الأخلاقيات/i,
  consent: /informed consent|consent (?:was|to participate|for publication)|waiver of (?:informed )?consent|الموافقة المستنيرة|موافقة مستنيرة/i,
  funding: /\bfunding\b|funded by|\bgrant\b|received no (?:specific )?funding|no (?:external )?funding|التمويل|تمويل|منحة/i,
  coi: /conflicts? of interest|competing interests?|declare(?:s|d)? (?:no|that they have no)|disclosures?|تضارب المصالح|تعارض المصالح/i,
  data: /data availability|data (?:are|is) available|available (?:from|on) (?:the )?(?:corresponding author|reasonable request)|data sharing|إتاحة البيانات|توفر البيانات|البيانات متاحة/i,
  contributions: /author(?:s'|s’|s)? contributions?|CRediT|contributed equally|conceptuali[sz]ation[,:]|مساهمات المؤلفين|إسهامات المؤلفين/i,
  ai: /(?:generative )?(?:AI|artificial intelligence)[- ](?:assisted|tools?|was used|were used)|ChatGPT|large language model|الذكاء الاصطناعي/i,
};
const DEFAULT_EXPECTED = {
  original: ['ethics', 'consent', 'funding', 'coi', 'data', 'contributions'],
  narrative_review: ['funding', 'coi', 'contributions'],
};
const HIGH = new Set(['ethics', 'consent']);

export function checkDeclarations(ms, { articleType, requirements, guides }) {
  const findings = [];
  const searchable = ms.blocks.filter((b) => b.type === 'para' && b.text && b.section !== 'references');
  const present = {};
  for (const [k, re] of Object.entries(MS_PATTERNS)) {
    const hit = searchable.find((b) => re.test(b.text));
    if (hit) present[k] = hit.id;
  }
  const declReqs = (requirements || []).filter((r) => r.key === 'declaration');
  const expected = new Set(DEFAULT_EXPECTED[articleType] || []);
  for (const r of declReqs) if (r.applicability.applies) expected.add(r.declaration);
  const info = { present: Object.keys(present), expected: [...expected] };
  const cat = { ar: 'الإقرارات', en: 'Declarations' };

  for (const k of expected) {
    if (present[k]) continue;
    const d = DECLARATIONS[k];
    const req = declReqs.find((r) => r.declaration === k && r.applicability.applies);
    let reqEv = null;
    if (req) {
      const g = guides.find((x) => x.role === req.source.role);
      const t = g?.map.units[req.source.unitId]?.text || '';
      const s = t.indexOf(req.textOriginal);
      reqEv = g ? evidence(g.map, req.source.role, req.source.unitId, Math.max(0, s), s + req.textOriginal.length, 0) : null;
    }
    findings.push(makeFinding({
      key: `${req ? 'journal' : 'review'}:declaration_missing:${k}`,
      path: req ? 'journal' : 'review', category: cat,
      status: 'needs_author_data',
      priority: HIGH.has(k) ? 'high' : 'medium',
      statusReason: req
        ? { ar: 'الدليل يذكر هذا الإقرار، ولم يُعثر عليه في المخطوطة.', en: 'The guidelines mention this statement; it was not found in the manuscript.' }
        : { ar: 'إقرار متوقع عادة لهذا النوع من المقالات، ولم يُعثر عليه.', en: 'A statement usually expected for this article type was not found.' },
      title: { ar: `لم يُعثر على إقرار «${d.ar}»`, en: `No "${d.en}" statement found` },
      fact: { ar: `لم يُعثر في المخطوطة على نص يدل على «${d.ar}».`, en: `No text indicating "${d.en}" was found in the manuscript.` },
      action: { ar: 'أضف الإقرار بصياغة يعتمدها المؤلفون. لن يكتب البرنامج إقرارًا نيابة عنهم.', en: 'Add the statement in wording approved by the authors. The app will not write it on their behalf.' },
      authorData: k === 'ethics'
        ? { ar: 'اسم اللجنة ورقم الموافقة وتاريخها، أو سبب الإعفاء.', en: 'Committee name, approval number and date, or the reason for exemption.' }
        : { ar: `معلومات «${d.ar}» كما يقرها المؤلفون.`, en: `"${d.en}" information as confirmed by the authors.` },
      requirement: req ? { text: req.textOriginal, label: req.source.label, fileName: req.source.fileName, version: req.source.version, obligation: { ar: { mandatory: 'إلزامي', recommended: 'موصى به', unspecified: 'غير محدد' }[req.obligation], en: req.obligation }, applicability: { ar: req.applicability.ar, en: req.applicability.en } } : null,
      evidence: [reqEv],
      fix: { type: 'declaration', declaration: k },
      scope: { ar: 'بحثت في كل فقرات المخطوطة عدا قائمة المراجع، بعناوين الإقرار الشائعة وعباراته بالعربية والإنجليزية.', en: 'Searched all paragraphs except references for common headings and phrases in Arabic and English.' },
    }));
  }
  return { info, findings };
}

// اللغة السببية القوية في الاستنتاج
const CAUSAL = /\b(causes?|caused|leads? to|led to|results? in|resulted in|prevents?|prevented|proves?|proved|demonstrates? that .{0,30}causes?)\b|يسبب|يسبّب|تسبب|يؤدي إلى|أدى إلى|يمنع|أثبتت?/gi;

export function checkCausalLanguage(ms) {
  const findings = [];
  const paras = ms.blocks.filter((b) => b.type === 'para' && b.text && !b.isHeading
    && (b.section === 'conclusion' || (b.section === 'abstract' && /conclu|interpret|الخاتمة|الاستنتاج/i.test(b.sectionPath || ''))
      || (b.section === 'abstract' && /^\s*(conclusions?|الاستنتاجات?|الخاتمة)\s*[:：]/i.test(b.text))));
  for (const p of paras) {
    CAUSAL.lastIndex = 0;
    const m = CAUSAL.exec(p.text);
    if (!m) continue;
    findings.push(makeFinding({
      key: `review:causal_language:${p.id}`, path: 'review', category: { ar: 'صياغة الاستنتاج', en: 'Conclusion wording' },
      status: 'recommendation', priority: 'medium', method: 'programmatic',
      title: { ar: 'عبارة سببية في الاستنتاج', en: 'Causal wording in the conclusion' },
      fact: { ar: `الاستنتاج يستخدم عبارة سببية: «${m[0]}».`, en: `The conclusion uses causal wording: "${m[0]}".` },
      assessment: { ar: 'الصياغة السببية تحتاج تصميمًا يدعمها (مثل تجربة معشاة). في الدراسات الرصدية تُفضّل صياغة الارتباط. لم يُحدَّد تصميم الدراسة برمجيًا.', en: 'Causal claims need a design that supports them (e.g. an RCT); observational studies usually call for associational wording. The study design was not determined programmatically.' },
      action: { ar: 'راجع العبارة: إن لم يدعم التصميم السببية، استخدم صياغة مثل «ارتبط بـ».', en: 'Review it; if the design does not support causation, use wording such as "was associated with".' },
      evidence: [evidence(ms, 'manuscript', p.id, m.index, m.index + m[0].length, 80)],
      fix: (() => {
        const t = p.text;
        let s0 = m.index; while (s0 > 0 && !/[.!?؛]/.test(t[s0 - 1])) s0--;
        let e0 = m.index; while (e0 < t.length && !/[.!?؛]/.test(t[e0])) e0++;
        if (e0 < t.length) e0++;
        return { type: 'text', unitId: p.id, text: t.slice(s0, e0).trim() };
      })(),
    }));
  }
  return { findings };
}
