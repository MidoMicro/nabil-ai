import './styles.css';
import { h, clear, download, toast, fmtDate, fmtBytes } from './ui/dom.js';
import * as svc from './ui/service.js';
import { STATUS, PRIORITY, FOLLOW, PATHS, METHOD, ARTICLE_TYPES, ENGINE_VERSION } from './engine/model.js';
import { describeLimit } from './engine/guidelines.js';

const APP_VERSION = '0.1.0';
const app = document.getElementById('app');

const PATH_OPTIONS = [
  { id: 'review', label: 'مراجعة المخطوطة', enabled: true },
  { id: 'journal', label: 'مطابقة شروط المجلة', enabled: true },
  { id: 'both', label: 'تشغيل المراجعتين معًا', enabled: true },
  { id: 'prepare', label: 'تجهيز المخطوطة بعد اعتماد التعديلات', enabled: false, phase: 3 },
  { id: 'compare', label: 'مقارنة النسخ ومطابقة الرد على المحكّمين', enabled: false, phase: 4 },
  { id: 'package', label: 'فحص حزمة التقديم', enabled: false, phase: 5 },
];
const CHECK_STATUS = { done: 'اكتمل', partial: 'اكتمل جزئيًا', failed: 'تعذر', skipped: 'لم يُشغّل' };

// ================= الهيكل العام =================
function shell(...content) {
  clear(app);
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'brand', href: '#home' }, h('span', { class: 'logo' }, 'N'), h('span', {}, 'Nabil AI')),
      h('div', { class: 'badges' },
        h('span', { class: 'badge badge-dev' }, 'نسخة تطوير — المرحلة 1'),
        h('span', { class: 'badge badge-safe', title: 'لا تُرسل الملفات إلى أي خادم. القراءة والفحص يتمان داخل هذا المتصفح.' }, '🔒 المعالجة على جهازك'),
      ),
    ),
    h('main', { class: 'container' }, ...content),
    h('footer', { class: 'footer' },
      h('div', {}, `Nabil AI ${APP_VERSION} · ${ENGINE_VERSION}`),
      h('div', {}, 'كل الفحوص في هذه المرحلة برمجية، ولا يُستخدم أي نموذج ذكاء اصطناعي. الملفات تُحفظ في هذا المتصفح فقط.'),
    ),
  );
}

// ================= الرئيسية =================
async function viewHome() {
  const persistent = await svc.db.ready();
  const projects = await svc.listProjects();
  const importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { const n = await svc.db.importBackup(JSON.parse(await f.text())); toast(`استُعيد ${n} مشروع.`, 'ok'); route(); }
    catch (err) { toast(err.message || 'تعذر استيراد النسخة الاحتياطية.', 'err'); }
  } });

  shell(
    !persistent && h('div', { class: 'alert alert-warn' }, 'تعذر استخدام التخزين الدائم في هذا المتصفح (ربما وضع التصفح الخاص). ستُفقد المشاريع عند إغلاق الصفحة؛ صدّر نسخة احتياطية قبل الإغلاق.'),
    h('section', { class: 'hero' },
      h('h1', {}, 'مساعد أكاديمي لمراجعة المخطوطات وتجهيزها للنشر'),
      h('p', { class: 'muted' }, 'ارفع مخطوطتك (DOCX) ودليل المؤلفين للمجلة، وستحصل على ملاحظات مسندة بموضعها في الملف، مع ما تعذر التحقق منه بوضوح.'),
      h('div', { class: 'row gap' },
        h('a', { class: 'btn btn-primary', href: '#new' }, '+ مشروع جديد'),
        h('button', { class: 'btn', onclick: () => createDemo() }, 'تجربة بملفات اصطناعية'),
      ),
    ),
    h('section', {},
      h('div', { class: 'row between' },
        h('h2', {}, 'مشاريعي'),
        h('div', { class: 'row gap' },
          h('button', { class: 'btn btn-ghost btn-sm', onclick: async () => {
            const data = await svc.db.exportBackup();
            download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `nabil-ai-backup-${new Date().toISOString().slice(0, 10)}.json`);
            toast('نُزّلت النسخة الاحتياطية. تحتوي ملفاتك؛ احفظها في مكان آمن.', 'ok');
          } }, 'تصدير نسخة احتياطية'),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => importInput.click() }, 'استيراد نسخة'),
          importInput,
        ),
      ),
      projects.length
        ? h('div', { class: 'grid' }, projects.map((p) => h('a', { class: 'card card-link', href: `#p-${p.id}` },
          h('div', { class: 'row between' }, h('strong', {}, p.name), p.synthetic && h('span', { class: 'badge badge-dev' }, 'اصطناعي')),
          h('div', { class: 'muted small' }, `${ARTICLE_TYPES[p.articleType]?.ar || ''}${p.journal ? ' · ' + p.journal : ''}`),
          h('div', { class: 'muted small' }, `آخر تحديث: ${fmtDate(p.updatedAt)} · ${p.runIds.length} تشغيل`),
        )))
        : h('div', { class: 'empty' }, 'لا توجد مشاريع بعد. ابدأ مشروعًا جديدًا أو جرّب الملفات الاصطناعية.'),
    ),
  );
}

async function createDemo() {
  try {
    const p = await svc.createProject({ name: 'تجربة — مخطوطة اصطناعية', journal: 'Synthetic Journal of Test Medicine', articleType: 'original', reportLang: 'ar', path: 'both', synthetic: true });
    await svc.addFile(p.id, 'manuscript', await svc.fetchSample('synthetic-manuscript-en.docx'));
    await svc.addFile(p.id, 'guidelines', await svc.fetchSample('synthetic-guidelines-3to6.pdf'));
    ui.autoRun = true; location.hash = `#p-${p.id}`;
  } catch (e) { toast(e.message, 'err'); }
}

// ================= مشروع جديد =================
function viewNew() {
  const state = { path: 'both', manuscript: null, guidelines: null };
  const err = h('div', { class: 'alert alert-err', hidden: true });
  const guideBox = h('div', { class: 'field' });
  const form = h('form', { class: 'card form', onsubmit: async (e) => {
    e.preventDefault();
    err.hidden = true;
    const fd = new FormData(form);
    try {
      if (!state.manuscript) throw new Error('ارفع المخطوطة بصيغة DOCX.');
      if ((state.path === 'journal' || state.path === 'both') && !state.guidelines) throw new Error('مسار مطابقة شروط المجلة يحتاج دليل المؤلفين (PDF أو DOCX).');
      const p = await svc.createProject({ name: fd.get('name') || state.manuscript.name, journal: fd.get('journal'), articleType: fd.get('articleType'), reportLang: fd.get('reportLang'), path: state.path });
      await svc.addFile(p.id, 'manuscript', state.manuscript);
      if (state.guidelines) await svc.addFile(p.id, 'guidelines', state.guidelines);
      ui.autoRun = true; location.hash = `#p-${p.id}`;
    } catch (ex) { err.textContent = ex.messageAr || ex.message; err.hidden = false; }
  } });

  const fileInput = (role, accept, label, hint) => {
    const name = h('span', { class: 'muted small' }, hint);
    return h('label', { class: 'drop' },
      h('input', { type: 'file', accept, onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        state[role] = { name: f.name, data: await f.arrayBuffer() };
        name.textContent = `${f.name} (${fmtBytes(f.size)})`;
      } }),
      h('strong', {}, label), name,
    );
  };
  const renderGuide = () => {
    clear(guideBox);
    if (state.path === 'journal' || state.path === 'both') {
      guideBox.append(h('div', { class: 'label' }, 'دليل المؤلفين Author Guidelines'), fileInput('guidelines', '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'اختر ملف الدليل', 'PDF أو DOCX — بالنسخة التي اخترتها من موقع المجلة'));
    }
  };
  renderGuide();

  form.append(
    h('h1', {}, 'مشروع جديد'),
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'name' }, 'اسم المشروع'), h('input', { id: 'name', name: 'name', placeholder: 'مثال: دراسة عدوى الجروح' })),
    h('div', { class: 'cols' },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'articleType' }, 'نوع المقال'),
        h('select', { id: 'articleType', name: 'articleType' }, Object.entries(ARTICLE_TYPES).map(([k, v]) => h('option', { value: k }, v.ar)))),
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'reportLang' }, 'لغة التقرير'),
        h('select', { id: 'reportLang', name: 'reportLang' }, h('option', { value: 'ar' }, 'العربية'), h('option', { value: 'en' }, 'English'))),
    ),
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'journal' }, 'المجلة المستهدفة (اختياري)'), h('input', { id: 'journal', name: 'journal', dir: 'auto' })),
    h('div', { class: 'field' }, h('div', { class: 'label' }, 'المخطوطة'), fileInput('manuscript', '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'اختر ملف المخطوطة', 'DOCX فقط — يُحفظ الأصل دون تعديل')),
    h('div', { class: 'field' }, h('div', { class: 'label' }, 'المسار'),
      h('div', { class: 'paths' }, PATH_OPTIONS.map((o) => h('label', { class: `path ${o.enabled ? '' : 'disabled'}` },
        h('input', { type: 'radio', name: 'path', value: o.id, disabled: !o.enabled, checked: o.id === state.path, onchange: () => { state.path = o.id; renderGuide(); } }),
        h('span', {}, o.label), !o.enabled && h('span', { class: 'soon' }, `قريبًا — المرحلة ${o.phase}`),
      )))),
    guideBox,
    err,
    h('div', { class: 'row gap' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'إنشاء المشروع وتشغيل الفحص'), h('a', { class: 'btn btn-ghost', href: '#home' }, 'إلغاء')),
  );
  shell(form);
}

// ================= صفحة المشروع =================
const ui = { filters: { path: 'all', status: 'all', priority: 'all', follow: 'all' }, open: null, runId: null, busy: false };

async function viewProject(id, autoRun) {
  let p = await svc.getProject(id);
  if (!p) { shell(h('div', { class: 'empty' }, 'المشروع غير موجود في هذا المتصفح.')); return; }
  if (autoRun && !p.runIds.length) {
    await doRun(p, p.path);
    return;
  }
  const runs = await svc.getRuns(id);
  const run = runs.find((r) => r.id === ui.runId) || runs[0] || null;
  const stale = svc.staleness(p, run);
  const isOld = run && runs[0] && run.id !== runs[0].id;

  shell(
    h('div', { class: 'crumbs' }, h('a', { href: '#home' }, 'مشاريعي'), ' / ', p.name),
    p.synthetic && h('div', { class: 'alert alert-dev' }, 'معاينة الاختبار — هذا المشروع مبني على ملفات اصطناعية لا تمثل بيانات حقيقية.'),
    h('div', { class: 'layout' },
      h('aside', { class: 'side' }, projectPanel(p, runs, run)),
      h('section', { class: 'content' },
        stale && !isOld && h('div', { class: 'alert alert-warn' }, `رُفع إصدار جديد من: ${stale.join('، ')}. النتائج المعروضة تخص الإصدارات السابقة؛ أعد تشغيل الفحص.`),
        isOld && h('div', { class: 'alert alert-info' }, `تعرض تشغيلًا سابقًا (${fmtDate(run.createdAt)}) مرتبطًا بإصدارات ملفاته. `, h('button', { class: 'linkbtn', onclick: () => { ui.runId = null; route(); } }, 'عرض أحدث تشغيل')),
        run ? resultsView(p, run) : h('div', { class: 'empty' }, 'لم يُشغّل الفحص بعد. اختر المسار ثم اضغط «تشغيل الفحص».'),
      ),
    ),
  );
}

async function doRun(p, path) {
  if (ui.busy) return;
  ui.busy = true;
  shell(h('div', { class: 'busy' }, h('div', { class: 'spinner' }), h('div', {}, 'جارٍ قراءة الملفات وتشغيل الفحوص على جهازك…')));
  try {
    const run = await svc.runProject(p.id, path);
    ui.runId = run.id;
    toast('اكتمل التشغيل.', 'ok');
  } catch (e) { toast(e.messageAr || e.message, 'err'); }
  ui.busy = false;
  route();
}

function projectPanel(p, runs, run) {
  let path = p.path;
  const upload = (role, accept) => h('label', { class: 'btn btn-sm btn-ghost' }, 'رفع إصدار جديد',
    h('input', { type: 'file', accept, hidden: true, onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { const r = await svc.addFile(p.id, role, { name: f.name, data: await f.arrayBuffer() }); toast(`أضيف الإصدار ${r.version}. التقارير السابقة باقية مرتبطة بإصداراتها.`, 'ok'); route(); }
      catch (ex) { toast(ex.messageAr || ex.message, 'err'); }
    } }));
  const fileList = (role, title, accept) => h('div', { class: 'files' },
    h('div', { class: 'row between' }, h('strong', {}, title), upload(role, accept)),
    p.files[role].length
      ? h('ul', { class: 'vlist' }, p.files[role].slice().reverse().map((f, i) => h('li', { class: i === 0 ? 'current' : '' },
        h('div', { dir: 'auto', class: 'fname' }, f.name),
        h('div', { class: 'muted small' }, `الإصدار ${f.version} · ${fmtBytes(f.bytes)} · ${f.sha256.slice(0, 10)}…${i === 0 ? ' · الحالي' : ''}`))))
      : h('div', { class: 'muted small' }, 'لم يُرفع بعد.'),
  );
  const demo = p.synthetic && h('div', { class: 'files demo' },
    h('strong', {}, 'ملفات اختبار سريعة'),
    h('div', { class: 'muted small' }, 'تُرفع كإصدار جديد من الدليل أو المخطوطة لتجربة معايير القبول.'),
    [['synthetic-guidelines-max8.pdf', 'guidelines', 'دليل يسمح بـ 8 كلمات'], ['synthetic-guidelines-scanned.pdf', 'guidelines', 'دليل ممسوح ضوئيًا'], ['synthetic-guidelines-3to6.pdf', 'guidelines', 'دليل 3–6 كلمات'], ['synthetic-manuscript-ar.docx', 'manuscript', 'مخطوطة عربية اصطناعية']]
      .map(([file, role, label]) => h('button', { class: 'btn btn-sm btn-ghost block', onclick: async () => { await svc.addFile(p.id, role, await svc.fetchSample(file)); toast(`رُفع: ${label}`, 'ok'); route(); } }, label)),
  );

  return [
    h('div', { class: 'card' },
      h('h2', { class: 'pname' }, p.name),
      h('div', { class: 'muted small' }, ARTICLE_TYPES[p.articleType]?.ar),
      p.journal && h('div', { class: 'muted small', dir: 'auto' }, p.journal),
      !ARTICLE_TYPES[p.articleType]?.supported && h('div', { class: 'alert alert-warn small' }, 'نوع المقال غير مدعوم بعد بقواعد خاصة؛ ستُشغّل الفحوص العامة فقط.'),
    ),
    h('div', { class: 'card' },
      fileList('manuscript', 'المخطوطة', '.docx'),
      fileList('guidelines', 'دليل المؤلفين', '.pdf,.docx'),
      demo,
    ),
    h('div', { class: 'card' },
      h('strong', {}, 'المسار'),
      h('div', { class: 'paths compact' }, PATH_OPTIONS.map((o) => h('label', { class: `path ${o.enabled ? '' : 'disabled'}` },
        h('input', { type: 'radio', name: 'ppath', value: o.id, disabled: !o.enabled, checked: o.id === path, onchange: () => { path = o.id; } }),
        h('span', {}, o.label), !o.enabled && h('span', { class: 'soon' }, `المرحلة ${o.phase}`)))),
      h('button', { class: 'btn btn-primary block', onclick: () => doRun(p, path) }, 'تشغيل الفحص'),
    ),
    runs.length > 0 && h('div', { class: 'card' },
      h('strong', {}, 'سجل التشغيلات'),
      h('ul', { class: 'vlist' }, runs.map((r) => h('li', { class: r.id === run?.id ? 'current' : '' },
        h('button', { class: 'linkbtn', onclick: () => { ui.runId = r.id; route(); } }, fmtDate(r.createdAt)),
        h('div', { class: 'muted small' }, `${PATHS[r.options.path]?.ar || 'المراجعتان معًا'} · مخطوطة v${r.fileVersions.manuscript}${r.fileVersions.guidelines ? ` · دليل v${r.fileVersions.guidelines}` : ''}`))))),
    h('div', { class: 'card danger' },
      h('button', { class: 'btn btn-sm btn-danger', onclick: (e) => {
        const b = e.currentTarget;
        if (b.dataset.armed) { svc.db.deleteProject(p.id).then(() => { toast('حُذف المشروع وملفاته من هذا المتصفح.', 'ok'); location.hash = '#home'; }); return; }
        b.dataset.armed = '1'; b.textContent = 'اضغط مرة أخرى لتأكيد الحذف النهائي';
        setTimeout(() => { delete b.dataset.armed; b.textContent = 'حذف المشروع'; }, 4000);
      } }, 'حذف المشروع'),
      h('div', { class: 'muted small' }, 'يحذف المشروع وملفاته وتقاريره من هذا المتصفح. النسخ الاحتياطية التي صدّرتها لا تتأثر.'),
    ),
  ];
}

// ================= النتائج =================
function resultsView(p, run) {
  const fu = (f) => p.followUps[f.key]?.status || f.followUp;
  const F = ui.filters;
  const list = run.findings.filter((f) => (F.path === 'all' || f.path === F.path) && (F.status === 'all' || f.status === F.status)
    && (F.priority === 'all' || f.priority === F.priority) && (F.follow === 'all' || fu(f) === F.follow));

  const count = (fn) => run.findings.filter(fn).length;
  const statusChips = Object.keys(STATUS).filter((k) => count((f) => f.status === k)).map((k) =>
    h('button', { class: `chip st-${k} ${F.status === k ? 'on' : ''}`, onclick: () => { F.status = F.status === k ? 'all' : k; route(); } }, `${STATUS[k].ar}: ${count((f) => f.status === k)}`));
  const actionable = run.findings.filter((f) => !['compliant', 'not_applicable'].includes(f.status));
  const prioChips = ['high', 'medium', 'low'].filter((k) => actionable.some((f) => f.priority === k)).map((k) =>
    h('span', { class: `chip pr-${k}` }, `أولوية ${PRIORITY[k].ar}: ${actionable.filter((f) => f.priority === k).length}`));

  const failed = run.checks.filter((c) => c.status === 'failed' || c.status === 'partial' || c.status === 'skipped');
  const sel = (key, opts) => h('select', { onchange: (e) => { F[key] = e.target.value; route(); } },
    opts.map(([v, l]) => h('option', { value: v, selected: F[key] === v }, l)));

  let reportLang = p.reportLang;
  return [
    h('div', { class: 'card' },
      h('div', { class: 'row between wrap' },
        h('div', {},
          h('h2', {}, 'نتيجة الفحص'),
          h('div', { class: 'muted small' }, `${fmtDate(run.createdAt)} · ${run.engineVersion} · ${run.rulesVersion}`),
        ),
        h('div', { class: 'row gap' },
          h('select', { onchange: (e) => { reportLang = e.target.value; } }, h('option', { value: 'ar', selected: reportLang === 'ar' }, 'تقرير بالعربية'), h('option', { value: 'en', selected: reportLang === 'en' }, 'Report in English')),
          h('button', { class: 'btn btn-primary', onclick: async () => {
            const { reportBlob } = await import('./report/docx-report.js');
            const blob = await reportBlob({ project: p, run, followUps: p.followUps, lang: reportLang });
            const safe = p.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
            download(blob, `NabilAI-report-${safe ? safe + '-' : ''}${new Date(run.createdAt).toISOString().slice(0, 10)}-${reportLang}.docx`);
          } }, 'تنزيل التقرير (Word)'),
        ),
      ),
      h('div', { class: 'chips' }, statusChips, prioChips),
      failed.length > 0 && h('div', { class: 'alert alert-warn' },
        h('strong', {}, 'فحوص لم تكتمل: '),
        failed.map((c) => h('div', { class: 'small' }, `• ${c.name.ar}: ${CHECK_STATUS[c.status]}${c.reason ? ' — ' + c.reason.ar : ''}`)),
        h('div', { class: 'small' }, 'الفحص المتعذر لا يعني أن المخطوطة مطابقة.')),
      run.notes?.length > 0 && h('div', { class: 'alert alert-info' }, run.notes.map((n) => h('div', { class: 'small' }, n.ar))),
    ),

    h('div', { class: 'filters' },
      sel('path', [['all', 'كل المسارات'], ['review', PATHS.review.ar], ['journal', PATHS.journal.ar]]),
      sel('status', [['all', 'كل الحالات'], ...Object.entries(STATUS).map(([k, v]) => [k, v.ar])]),
      sel('priority', [['all', 'كل الأولويات'], ...Object.entries(PRIORITY).map(([k, v]) => [k, v.ar])]),
      sel('follow', [['all', 'كل حالات المتابعة'], ...Object.entries(FOLLOW).map(([k, v]) => [k, v.ar])]),
      Object.values(F).some((v) => v !== 'all') && h('button', { class: 'linkbtn', onclick: () => { ui.filters = { path: 'all', status: 'all', priority: 'all', follow: 'all' }; route(); } }, 'إلغاء المرشحات'),
    ),

    list.length ? h('div', { class: 'findings' }, list.map((f) => findingCard(p, run, f, fu(f))))
      : h('div', { class: 'empty' }, run.findings.length ? 'لا توجد ملاحظات تطابق المرشحات.' : 'لم تظهر ملاحظات في الفحوص المكتملة.'),

    requirementsView(run),
    checksView(run),
    coverageView(run),
  ];
}

function findingCard(p, run, f, follow) {
  const open = ui.open === f.key;
  const note = p.followUps[f.key]?.note || '';
  return h('article', { class: `finding ${open ? 'open' : ''}` },
    h('div', { class: 'fhead', onclick: () => { ui.open = open ? null : f.key; route(); } },
      h('div', { class: 'row gap wrap' },
        h('span', { class: `chip st-${f.status}` }, STATUS[f.status].ar),
        !['compliant', 'not_applicable'].includes(f.status) && h('span', { class: `chip pr-${f.priority}` }, PRIORITY[f.priority].ar),
        h('span', { class: 'muted small' }, `${f.id} · ${PATHS[f.path].ar} · ${f.category.ar}`),
      ),
      h('h3', {}, f.title.ar),
      h('p', { class: 'fact' }, f.fact?.ar),
    ),
    open && h('div', { class: 'fbody' },
      h('div', { class: 'fcols' },
        h('div', {},
          f.statusReason && kv('سبب الحالة', f.statusReason.ar),
          f.requirement && kv('شرط المجلة', f.requirement.texts
            ? f.requirement.texts.map((t) => h('div', {}, h('q', { dir: 'auto' }, t.text), h('div', { class: 'muted small' }, `${t.label.ar} — ${t.limit.ar}`)))
            : [h('q', { dir: 'auto' }, f.requirement.text), h('div', { class: 'muted small' }, `${f.requirement.fileName} (v${f.requirement.version}) — ${f.requirement.label.ar} — ${f.requirement.obligation.ar} — ${f.requirement.applicability.ar}`)]),
          f.assessment && kv('التقييم التحريري', f.assessment.ar),
          f.action && kv('الإجراء المقترح', f.action.ar),
          f.authorData && kv('بيانات مطلوبة من المؤلف', f.authorData.ar),
          f.scope && kv('نطاق البحث', f.scope.ar),
          kv('طريقة التحقق', METHOD[f.method].ar),
          h('div', { class: 'follow' },
            h('label', { class: 'label' }, 'المتابعة'),
            h('select', { onchange: async (e) => { await svc.setFollowUp(p.id, f.key, { status: e.target.value }); toast('حُفظت حالة المتابعة.', 'ok'); route(); } },
              Object.entries(FOLLOW).map(([k, v]) => h('option', { value: k, selected: follow === k }, v.ar))),
            h('textarea', { placeholder: 'ملاحظة أو قرار المؤلف (اختياري)', dir: 'auto', value: note, onchange: async (e) => { await svc.setFollowUp(p.id, f.key, { note: e.target.value }); toast('حُفظت الملاحظة.', 'ok'); } }),
          ),
        ),
        h('div', { class: 'evidence' },
          h('div', { class: 'label' }, 'الأدلة'),
          f.evidence.length ? f.evidence.map((e) => {
            const ctx = run.contexts?.[`${e.role}:${e.unitId}`];
            return h('div', { class: 'ev' },
              h('div', { class: 'muted small' }, `${e.fileName} · الإصدار ${e.version}`),
              h('div', { class: 'small strong' }, e.label.ar),
              h('blockquote', { dir: 'auto' }, highlight(ctx || e.excerpt, e.excerpt)),
            );
          }) : h('div', { class: 'muted small' }, 'لا يوجد موضع في المخطوطة؛ انظر نطاق البحث.'),
        ),
      ),
    ),
  );
}

function highlight(context, excerpt) {
  const i = context.indexOf(excerpt);
  if (i < 0 || context === excerpt) return h('mark', {}, excerpt);
  return [context.slice(0, i), h('mark', {}, excerpt), context.slice(i + excerpt.length)];
}

const kv = (k, v) => h('div', { class: 'kv' }, h('div', { class: 'label' }, k), h('div', { class: 'val' }, v));

function requirementsView(run) {
  if (!run.files.some((f) => f.role === 'guidelines')) return null;
  return h('details', { class: 'card', open: true },
    h('summary', {}, h('strong', {}, `شروط المجلة المستخرجة (${run.requirements.length})`)),
    run.guidelineScope && h('div', { class: 'alert alert-info small' }, run.guidelineScope.ar),
    run.requirements.length
      ? h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['البند', 'نص الشرط الأصلي', 'الموضع', 'النوع', 'الحد', 'الانطباق'].map((t) => h('th', {}, t)))),
        h('tbody', {}, run.requirements.map((r) => h('tr', {},
          h('td', {}, r.topic.ar), h('td', { dir: 'auto' }, r.textOriginal), h('td', {}, `${r.source.label.ar}`),
          h('td', {}, { mandatory: 'إلزامي', recommended: 'موصى به', unspecified: 'غير محدد' }[r.obligation]),
          h('td', {}, describeLimit(r, 'ar')), h('td', {}, `${r.applicability.applies ? 'ينطبق' : 'لا ينطبق'} — ${r.applicability.ar}`)))))
      : h('div', { class: 'muted small' }, 'لم يُستخرج أي شرط.'),
  );
}

function checksView(run) {
  return h('details', { class: 'card' },
    h('summary', {}, h('strong', {}, 'الفحوص ونطاقها')),
    h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['الفحص', 'الحالة', 'النطاق / السبب'].map((t) => h('th', {}, t)))),
      h('tbody', {}, run.checks.map((c) => h('tr', {}, h('td', {}, c.name.ar), h('td', {}, h('span', { class: `cs cs-${c.status}` }, CHECK_STATUS[c.status])), h('td', {}, [c.scope?.ar, c.reason?.ar].filter(Boolean).join(' — ') || '—'))))),
    h('div', { class: 'muted small' }, `الملفات: ${run.files.map((f) => `${f.fileName} (v${f.version}, ${f.sha256.slice(0, 10)}…)`).join(' · ')}`),
  );
}

function coverageView(run) {
  const items = [...(run.coverage.manuscript || []).map((l) => ['المخطوطة', l.ar]), ...(run.coverage.guidelines || []).map((l) => ['الدليل', l.ar])];
  return h('details', { class: 'card', open: (run.coverage.guidelines || []).length > 0 },
    h('summary', {}, h('strong', {}, `حدود التغطية وما تعذر التحقق منه (${items.length + (run.unverified?.length || 0)})`)),
    h('ul', { class: 'limits' }, items.map(([src, t]) => h('li', {}, h('span', { class: 'chip' }, src), ' ', t))),
    run.unverified?.length > 0 && h('div', { class: 'alert alert-err small' }, 'ملاحظات حُجبت لفشل التحقق من أدلتها: ', run.unverified.map((u) => `${u.title.ar} (${u.problems.join(', ')})`).join('؛ ')),
  );
}

// ================= التوجيه =================
async function route() {
  const y = window.scrollY;
  const keep = ui.keepScroll;
  ui.keepScroll = true;
  await render();
  if (keep) window.scrollTo(0, y);
}
window.addEventListener('hashchange', () => { ui.keepScroll = false; route(); });

async function render() {
  // مسارات بسيطة متوافقة مع معاينة Claude: #home ، #new ، #p-<id>
  const name = (location.hash || '#home').slice(1);
  try {
    if (name === 'new') viewNew();
    else if (name.startsWith('p-')) {
      const id = name.slice(2);
      if (ui.lastProject !== id) { ui.lastProject = id; ui.runId = null; ui.open = null; ui.filters = { path: 'all', status: 'all', priority: 'all', follow: 'all' }; }
      const auto = ui.autoRun; ui.autoRun = false;
      await viewProject(id, auto);
    } else await viewHome();
  } catch (e) {
    console.error(e);
    shell(h('div', { class: 'alert alert-err' }, 'حدث خطأ غير متوقع في الواجهة. بياناتك محفوظة في هذا المتصفح.'));
  }
}
ui.keepScroll = false;
route();
