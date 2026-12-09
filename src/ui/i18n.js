// الترجمة واتجاه الواجهة. اللغة تُحفظ في المتصفح، وتغيّر dir/lang للصفحة كلها.
const KEY = 'nabil-lang';

const T = {
  ar: {
    appTagline: 'مساعد أكاديمي لمراجعة المخطوطات وتجهيزها للنشر',
    devBadge: 'نسخة تطوير',
    safeBadge: 'ملفاتك في متصفحك', signIn: 'دخول', account: 'حسابي', creditsChip: 'رصيدك: {n}',
    safeTitle: 'ملفاتك محفوظة في هذا المتصفح، والفحوص البرمجية تتم داخله. فحوص الذكاء الاصطناعي ترسل الجزء اللازم فقط بعد موافقتك.',
    footer: 'الفحوص البرمجية تتم على جهازك، والملفات تُحفظ في هذا المتصفح فقط. فحوص الذكاء الاصطناعي لا تعمل إلا بضغطة منك وبعد موافقتك.',
    langSwitch: 'English', langSwitchShort: 'EN', langSwitchTitle: 'Switch to English',
    // الشريط
    navHome: 'مشاريعي', navNew: 'مشروع جديد', navDemo: 'تجربة', navGuide: 'كيف يعمل', navBackup: 'نسخ احتياطي', navAcademic: 'الصياغة الأكاديمية', navPricing: 'الأسعار', navFiles: 'ملفات المشروع', openFiles: 'افتح ملفات المشروع', changePath: 'الملفات والمسار', close: 'إغلاق', navPrivacy: 'الخصوصية', navTerms: 'الشروط والاسترداد', navSupport: 'تواصل معنا', navSettings: 'الإعدادات',
    // الرئيسية
    heroTitle: 'راجع مخطوطتك وطابقها مع شروط المجلة قبل التقديم',
    heroText: 'ارفع المخطوطة (DOCX) ودليل المؤلفين للمجلة، وستحصل على ملاحظات مسندة بموضعها في الملف، مع ما تعذر التحقق منه بوضوح.',
    newProject: 'مشروع جديد', tryDemo: 'تجربة بملفات اصطناعية', howItWorks: 'كيف يعمل؟',
    myProjects: 'مشاريعي', firstTitle: 'ابدأ من هنا', firstLead: 'ثلاث خطوات: ارفع المخطوطة، اختر المسار، اقرأ الملاحظات بأدلتها. لا يُرسل شيء إلى أي خدمة خارجية إلا بضغطة منك وبعد شاشة تخبرك بالضبط بما سيُرسل.',
    firstA: 'عندي مخطوطة جاهزة', firstAsub: 'ارفع ملف DOCX وابدأ فحصًا حقيقيًا.',
    firstB: 'أريد أن أرى النتيجة أولًا', firstBsub: 'ملفات اصطناعية فيها أخطاء مقصودة، بلا أي إنفاق.',
    firstC: 'أين تذهب ملفاتي؟', firstCsub: 'الملفات تبقى في متصفحك. اقرأ التفصيل قبل أن ترفع شيئًا.',
    homePrivacy: 'ملفاتك تُحفظ في هذا المتصفح وحده، ولا تغادره إلا بضغطة منك.', homePrivacyLink: 'أين تذهب بياناتك',
    noProjects: 'لا توجد مشاريع بعد. ابدأ مشروعًا جديدًا أو جرّب الملفات الاصطناعية.',
    synthetic: 'اصطناعي', updated: 'آخر تحديث', runs: 'تشغيل',
    noPersist: 'تعذر استخدام التخزين الدائم في هذا المتصفح (ربما وضع التصفح الخاص). ستُفقد المشاريع عند إغلاق الصفحة؛ صدّر نسخة احتياطية قبل الإغلاق.',
    // نسخ احتياطي
    backupTitle: 'النسخ الاحتياطي', backupText: 'مشاريعك محفوظة في هذا المتصفح فقط. صدّر نسخة احتياطية لنقلها إلى جهاز آخر أو للاحتفاظ بها.',
    exportBackup: 'تصدير نسخة احتياطية', importBackup: 'استيراد نسخة', exported: 'نُزّلت النسخة الاحتياطية. تحتوي ملفاتك؛ احفظها في مكان آمن.', imported: 'استُعيد {n} مشروع.', importFailed: 'تعذر استيراد النسخة الاحتياطية.',
    // مشروع جديد
    newTitle: 'مشروع جديد', projectName: 'اسم المشروع', projectNamePh: 'مثال: دراسة عدوى الجروح', articleType: 'نوع المقال', reportLang: 'لغة التقرير',
    journal: 'المجلة المستهدفة (اختياري)', manuscript: 'المخطوطة', chooseManuscript: 'اختر ملف المخطوطة', manuscriptHint: 'DOCX فقط — يُحفظ الأصل دون تعديل',
    guidelines: 'دليل المؤلفين', chooseGuidelines: 'اختر ملف الدليل', guidelinesHint: 'PDF أو DOCX — بالنسخة التي اخترتها من موقع المجلة',
    template: 'قالب المجلة أو قائمة التحقق (اختياري)', chooseTemplate: 'اختر ملف القالب', templateHint: 'PDF أو DOCX — يُقارن بالدليل ويُظهر أي تعارض',
    path: 'المسار', soonPhase: 'قريبًا — المرحلة {n}', phaseN: 'المرحلة {n}',
    createRun: 'إنشاء المشروع وتشغيل الفحص', cancel: 'إلغاء',
    errNoManuscript: 'ارفع المخطوطة بصيغة DOCX.', errNoGuidelines: 'مسار مطابقة شروط المجلة يحتاج دليل المؤلفين (PDF أو DOCX).',
    pathReview: 'مراجعة المخطوطة', pathJournal: 'مطابقة شروط المجلة', pathBoth: 'تشغيل المراجعتين معًا', pathPrepare: 'تجهيز المخطوطة بعد اعتماد التعديلات', pathReplyPlan: 'خطة الرد على المحكّمين (وصلتني تعليقات)', pathCompare: 'مقارنة النسخ ومطابقة الرد على المحكّمين', commentsNeeded: 'ملف تعليقات المحكّمين', chooseComments: 'اختر ملف التعليقات (Word أو PDF)', commentsHint: 'قرار المحرر وتعليقات المحكّمين كما وصلتك', errNoComments: 'ارفع ملف تعليقات المحكّمين لهذا المسار.', pathPackage: 'فحص حزمة التقديم',
    // المشروع
    notFound: 'المشروع غير موجود في هذا المتصفح.', syntheticBanner: 'معاينة الاختبار — هذا المشروع مبني على ملفات اصطناعية لا تمثل بيانات حقيقية.',
    staleBanner: 'رُفع إصدار جديد من: {list}. النتائج المعروضة تخص الإصدارات السابقة؛ أعد تشغيل الفحص.',
    oldRunBanner: 'تعرض تشغيلًا سابقًا ({date}) مرتبطًا بإصدارات ملفاته.', showLatest: 'عرض أحدث تشغيل',
    notRunYet: 'لم يُشغّل الفحص بعد. اختر المسار ثم اضغط «تشغيل الفحص».', running: 'جارٍ قراءة الملفات وتشغيل الفحوص على جهازك…', runDone: 'اكتمل التشغيل.',
    uploadNew: 'رفع إصدار جديد', notUploaded: 'لم يُرفع بعد.', version: 'الإصدار', current: 'الحالي', versionAdded: 'أضيف الإصدار {n}. التقارير السابقة باقية مرتبطة بإصداراتها.',
    quickFiles: 'ملفات اختبار سريعة', quickFilesHint: 'تُرفع كإصدار جديد لتجربة معايير القبول.',
    unsupportedType: 'نوع المقال غير مدعوم بعد بقواعد خاصة؛ ستُشغّل الفحوص العامة فقط.',
    runCheck: 'تشغيل الفحص', runHistory: 'سجل التشغيلات', manuscriptV: 'مخطوطة', guidelinesV: 'دليل', templateV: 'قالب',
    deleteProject: 'حذف المشروع', confirmDelete: 'اضغط مرة أخرى لتأكيد الحذف النهائي', deleteHint: 'يحذف المشروع وملفاته وتقاريره من هذا المتصفح. النسخ الاحتياطية التي صدّرتها لا تتأثر.', deleted: 'حُذف المشروع وملفاته من هذا المتصفح.',
    // النتائج
    results: 'نتيجة الفحص', reportAr: 'تقرير بالعربية', reportEn: 'Report in English', downloadReport: 'تنزيل التقرير (Word)', downloadFailed: 'تعذر تنزيل الملف في هذه المعاينة.',
    incomplete: 'فحوص لم تكتمل: ', incompleteNote: 'الفحص المتعذر لا يعني أن المخطوطة مطابقة.', priorityChip: 'أولوية {p}',
    allPaths: 'كل المسارات', allStatuses: 'كل الحالات', allPriorities: 'كل الأولويات', allFollow: 'كل حالات المتابعة', allMethods: 'كل طرق التحقق', commentsFile: 'تعليقات المحكّمين وقرار المحرر', responseFile: 'مسودة خطاب الرد (اختياري)', titlePageFile: 'صفحة العنوان', coverLetterFile: 'خطاب التغطية', blindedFile: 'نسخة التحكيم المعمّاة', supplementaryFile: 'ملف تكميلي', calcs: 'الحسبة (أعاد البرنامج حسابها وتحقق منها)', ctxGroup: 'ملاحظات الذكاء الاصطناعي: التحليل السياقي وتطابق الاستشهادات ({n})', progGroup: 'ملاحظات الفحوص البرمجية ({n})', clearFilters: 'إلغاء المرشحات',
    noMatch: 'لا توجد ملاحظات تطابق المرشحات.', noFindings: 'لم تظهر ملاحظات في الفحوص المكتملة.', noFindingsHint: 'هذا لا يعني أن المخطوطة جاهزة. راجع «الفحوص ونطاقها» لمعرفة ما فُحص فعلًا، و«حدود التغطية» لما تعذر فحصه. الفحوص غير المشغّلة لا تظهر هنا.',
    statusReason: 'سبب الحالة', requirement: 'شرط المجلة', assessment: 'التقييم التحريري', action: 'الإجراء المقترح', authorData: 'بيانات مطلوبة من المؤلف', scope: 'نطاق البحث', method: 'طريقة التحقق',
    followUp: 'المتابعة', notePh: 'ملاحظة أو قرار المؤلف (اختياري)', followSaved: 'حُفظت حالة المتابعة.', noteSaved: 'حُفظت الملاحظة.',
    evidence: 'الأدلة', pickFinding: 'افتح ملاحظة لترى موضعها في المخطوطة هنا.', noEvidence: 'لا يوجد موضع في المخطوطة؛ انظر نطاق البحث.',
    reqsTitle: 'شروط المجلة المستخرجة ({n})', reqItem: 'البند', reqText: 'نص الشرط الأصلي', reqLoc: 'الموضع', reqType: 'النوع', reqLimit: 'الحد', reqApplies: 'الانطباق', applies: 'ينطبق', notApplies: 'لا ينطبق', noReqs: 'لم يُستخرج أي شرط.',
    checksTitle: 'الفحوص ونطاقها', check: 'الفحص', status: 'الحالة', scopeReason: 'النطاق / السبب', files: 'الملفات',
    coverageTitle: 'حدود التغطية وما تعذر التحقق منه ({n})', srcManuscript: 'المخطوطة', srcGuidelines: 'الدليل/القالب', withheld: 'ملاحظات حُجبت لفشل التحقق من أدلتها: ',
    cs: { done: 'اكتمل', partial: 'اكتمل جزئيًا', failed: 'تعذر', skipped: 'لم يُشغّل' },
    obligation: { mandatory: 'إلزامي', recommended: 'موصى به', unspecified: 'غير محدد' },
    uiError: 'حدث خطأ غير متوقع في الواجهة. بياناتك محفوظة في هذا المتصفح.',
    sampleLoadFailed: 'تعذر تحميل الملف الاصطناعي.',
    // الإنفوجراف
    guideTitle: 'كيف يعمل Nabil AI؟', guideSub: 'أربع خطوات من رفع المخطوطة حتى ملاحظات بأدلتها وتقرير Word',
    // 0.30.1: أربع خطوات بنفس كلام الرئيسية؛ ولا عبارة تقول إن شيئًا «لا يُرسل» بلا توضيح لفحوص الذكاء
    steps: [
      ['ارفع', 'المخطوطة (Word)، ومعها دليل المجلة أو تعليقات المحكّمين حسب حالتك.'],
      ['اختر حالتك', 'قبل التقديم، أو وصلتني تعليقات المحكّمين، أو شروط المجلة، أو جاهز أقدّم.'],
      ['افحص', 'الفحوص البرمجية مجانية وتتم على جهازك. فحوص الذكاء الاصطناعي بعد الدخول وبرصيد، ولا تُرسَل إلا بموافقتك، وترسل الجزء اللازم فقط من النص.'],
      ['استلم وقرّر', 'كل ملاحظة بمكانها ودليلها من ملفك، وأنت تقبل أو ترفض، ثم تنزّل تقرير Word ونسخة معدّلة.'],
    ],
    guidePrivacy: 'ملفاتك محفوظة في متصفحك. فحوص الذكاء الاصطناعي ترسل الجزء اللازم فقط بعد موافقتك، والبرنامج لا يخترع مراجع أو أرقامًا.',
    guideStart: 'ابدأ مشروعًا', guideDemo: 'جرّب بملفات اصطناعية', guideClose: 'إغلاق', guideGo: 'يلا نبدأ',
  },
  en: {
    appTagline: 'An academic assistant for reviewing manuscripts and preparing them for publication',
    devBadge: 'Development build',
    safeBadge: 'Files stay in your browser', signIn: 'Sign in', account: 'My account', creditsChip: 'Credits: {n}',
    safeTitle: 'Your files are kept in this browser and programmatic checks run inside it. AI checks send only the part they need, after you agree.',
    footer: 'Programmatic checks run on your device; files stay in this browser. AI checks run only when you click, after your consent.',
    langSwitch: 'العربية', langSwitchShort: 'ع', langSwitchTitle: 'التبديل إلى العربية',
    navHome: 'Projects', navNew: 'New project', navDemo: 'Try it', navGuide: 'How it works', navBackup: 'Backup', navAcademic: 'Academic Style', navPricing: 'Pricing', navFiles: 'Project files', openFiles: 'Open project files', changePath: 'Files & path', close: 'Close', navPrivacy: 'Privacy', navTerms: 'Terms & refunds', navSupport: 'Contact us', navSettings: 'Settings',
    heroTitle: 'Check your manuscript against the journal’s requirements before you submit',
    heroText: 'Upload your manuscript (DOCX) and the journal’s author guidelines to get findings tied to their exact location in the file, with anything that could not be verified stated clearly.',
    newProject: 'New project', tryDemo: 'Try with synthetic files', howItWorks: 'How it works',
    myProjects: 'My projects', firstTitle: 'Start here', firstLead: 'Three steps: upload the manuscript, pick a path, read the findings with their evidence. Nothing is sent to any external service without your click, and only after a screen telling you exactly what will be sent.',
    firstA: 'I have a manuscript ready', firstAsub: 'Upload a DOCX file and run a real check.',
    firstB: 'Show me the result first', firstBsub: 'Synthetic files with deliberate errors, at no cost.',
    firstC: 'Where do my files go?', firstCsub: 'Files stay in your browser. Read the detail before uploading anything.',
    homePrivacy: 'Your files are stored in this browser only, and leave it only when you click.', homePrivacyLink: 'where your data goes',
    noProjects: 'No projects yet. Start a new project or try the synthetic files.',
    synthetic: 'Synthetic', updated: 'Updated', runs: 'run(s)',
    noPersist: 'Persistent storage is unavailable in this browser (private mode?). Projects will be lost when the page closes; export a backup first.',
    backupTitle: 'Backup', backupText: 'Your projects are stored in this browser only. Export a backup to move them to another device or keep a copy.',
    exportBackup: 'Export backup', importBackup: 'Import backup', exported: 'Backup downloaded. It contains your files; keep it somewhere safe.', imported: '{n} project(s) restored.', importFailed: 'Could not import the backup.',
    newTitle: 'New project', projectName: 'Project name', projectNamePh: 'e.g. Wound infection study', articleType: 'Article type', reportLang: 'Report language',
    journal: 'Target journal (optional)', manuscript: 'Manuscript', chooseManuscript: 'Choose the manuscript file', manuscriptHint: 'DOCX only — the original is kept unchanged',
    guidelines: 'Author guidelines', chooseGuidelines: 'Choose the guidelines file', guidelinesHint: 'PDF or DOCX — the version you chose from the journal site',
    template: 'Journal template or checklist (optional)', chooseTemplate: 'Choose the template file', templateHint: 'PDF or DOCX — compared with the guidelines; conflicts are shown',
    path: 'Path', soonPhase: 'Coming — Phase {n}', phaseN: 'Phase {n}',
    createRun: 'Create project and run checks', cancel: 'Cancel',
    errNoManuscript: 'Upload the manuscript as DOCX.', errNoGuidelines: 'Journal compliance needs the author guidelines (PDF or DOCX).',
    pathReview: 'Manuscript review', pathJournal: 'Journal compliance', pathBoth: 'Run both reviews', pathPrepare: 'Prepare manuscript after approving edits', pathReplyPlan: 'Reviewer reply plan (I received comments)', pathCompare: 'Compare versions & reviewer response', commentsNeeded: 'Reviewer comments file', chooseComments: 'Choose the comments file (Word or PDF)', commentsHint: 'The decision letter and reviewer comments as you received them', errNoComments: 'Upload the reviewer comments file for this path.', pathPackage: 'Submission package check',
    notFound: 'Project not found in this browser.', syntheticBanner: 'Test preview — this project uses synthetic files, not real data.',
    staleBanner: 'A new version was uploaded: {list}. Results shown are for earlier versions; re-run the checks.',
    oldRunBanner: 'Showing an earlier run ({date}) linked to its file versions.', showLatest: 'Show latest run',
    notRunYet: 'Checks have not run yet. Choose a path and press “Run checks”.', running: 'Reading files and running checks on your device…', runDone: 'Run complete.',
    uploadNew: 'Upload new version', notUploaded: 'Not uploaded yet.', version: 'Version', current: 'current', versionAdded: 'Version {n} added. Earlier reports stay linked to their versions.',
    quickFiles: 'Quick test files', quickFilesHint: 'Uploaded as a new version to try the acceptance criteria.',
    unsupportedType: 'Article type not yet supported with specific rules; only general checks will run.',
    runCheck: 'Run checks', runHistory: 'Run history', manuscriptV: 'manuscript', guidelinesV: 'guidelines', templateV: 'template',
    deleteProject: 'Delete project', confirmDelete: 'Press again to confirm permanent deletion', deleteHint: 'Deletes the project, its files and reports from this browser. Exported backups are not affected.', deleted: 'Project and files deleted from this browser.',
    results: 'Results', reportAr: 'تقرير بالعربية', reportEn: 'Report in English', downloadReport: 'Download report (Word)', downloadFailed: 'Could not download the file in this preview.',
    incomplete: 'Incomplete checks: ', incompleteNote: 'A check that could not run does not mean the manuscript complies.', priorityChip: '{p} priority',
    allPaths: 'All paths', allStatuses: 'All statuses', allPriorities: 'All priorities', allFollow: 'All follow-up states', allMethods: 'All verification methods', commentsFile: 'Reviewer comments & decision letter', responseFile: 'Draft response letter (optional)', titlePageFile: 'Title page', coverLetterFile: 'Cover letter', blindedFile: 'Blinded review copy', supplementaryFile: 'Supplementary file', calcs: 'Calculation (re-computed and verified by the app)', ctxGroup: 'AI findings: contextual analysis and citation match ({n})', progGroup: 'Programmatic check findings ({n})', clearFilters: 'Clear filters',
    noMatch: 'No findings match the filters.', noFindings: 'No findings in the completed checks.', noFindingsHint: 'This does not mean the manuscript is ready. See “Checks and scope” for what was actually examined and “Coverage limits” for what could not be. Checks that did not run do not appear here.',
    statusReason: 'Status reason', requirement: 'Journal requirement', assessment: 'Editorial assessment', action: 'Suggested action', authorData: 'Data needed from author', scope: 'Search scope', method: 'Verification method',
    followUp: 'Follow-up', notePh: 'Author note or decision (optional)', followSaved: 'Follow-up saved.', noteSaved: 'Note saved.',
    evidence: 'Evidence', pickFinding: 'Open a finding to see its place in the manuscript here.', noEvidence: 'No manuscript location; see the search scope.',
    reqsTitle: 'Extracted journal requirements ({n})', reqItem: 'Item', reqText: 'Original requirement text', reqLoc: 'Location', reqType: 'Type', reqLimit: 'Limit', reqApplies: 'Applicability', applies: 'Applies', notApplies: 'Does not apply', noReqs: 'No requirements extracted.',
    checksTitle: 'Checks and scope', check: 'Check', status: 'Status', scopeReason: 'Scope / reason', files: 'Files',
    coverageTitle: 'Coverage limits and unverifiable items ({n})', srcManuscript: 'Manuscript', srcGuidelines: 'Guidelines/template', withheld: 'Findings withheld because evidence verification failed: ',
    cs: { done: 'Completed', partial: 'Partially completed', failed: 'Failed', skipped: 'Not run' },
    obligation: { mandatory: 'Mandatory', recommended: 'Recommended', unspecified: 'Unspecified' },
    uiError: 'An unexpected interface error occurred. Your data is safe in this browser.',
    sampleLoadFailed: 'Could not load the synthetic file.',
    guideTitle: 'How Nabil AI works', guideSub: 'Four steps from uploading a manuscript to evidence-based findings and a Word report',
    steps: [
      ['Upload', 'The manuscript (Word), plus the journal guidelines or reviewer comments, depending on your situation.'],
      ['Pick your situation', 'Before submission, I received reviewer comments, journal requirements, or ready to submit.'],
      ['Check', 'Programmatic checks are free and run on your device. AI checks need sign-in and a credit, run only with your consent, and send only the part of the text they need.'],
      ['Receive and decide', 'Each finding with its location and evidence from your file; you accept or reject, then download a Word report and an edited copy.'],
    ],
    guidePrivacy: 'Your files are kept in your browser. AI checks send only the part they need after you agree, and the app never invents references or numbers.',
    guideStart: 'Start a project', guideDemo: 'Try synthetic files', guideClose: 'Close', guideGo: 'Let’s start',
  },
};

let lang = 'ar';
try { const v = localStorage.getItem(KEY); if (v === 'ar' || v === 'en') lang = v; } catch { /* تخزين غير متاح */ }

export const getLang = () => lang;
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'ar';
  try { localStorage.setItem(KEY, lang); } catch { /* */ }
  applyDir();
}
export function applyDir() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'Nabil AI — مراجعة المخطوطات وتجهيزها للنشر' : 'Nabil AI — Manuscript review and preparation';
}
/** نص من القاموس مع استبدال {متغيرات}. */
export function t(key, vars) {
  let s = T[lang][key] ?? T.ar[key] ?? key;
  if (vars && typeof s === 'string') for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}
/** يختار نص اللغة الحالية من كائن {ar, en}. */
export const tx = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] ?? o.ar ?? '');

export function fmtDate(iso) {
  return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}
