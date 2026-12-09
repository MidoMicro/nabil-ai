import './styles.css';
import { h, clear, download, toast, fmtBytes } from './ui/dom.js';
import * as svc from './ui/service.js';
import { t, tx, getLang, setLang, applyDir, fmtDate } from './ui/i18n.js';
import { icon } from './ui/icons.js';
import { STATUS, PRIORITY, FOLLOW, PATHS, METHOD, ARTICLE_TYPES, ENGINE_VERSION } from './engine/model.js';
import { describeLimit } from './engine/guidelines.js';
import { planView, preparedView, buildVersions, P } from './ui/plan-view.js';
import { academicView, settingsView, installSlotConfirm } from './ui/academic-view.js';
import { adminView } from './ui/admin-view.js';
import { privacyView } from './ui/privacy-view.js';
import { termsView } from './ui/terms-view.js';
import { supportView } from './ui/support-view.js';
import { brandMark } from './ui/brand.js';
import { contextualCard, translateBanner } from './ui/contextual-view.js';
import { citationMatchCard } from './ui/citation-match-view.js';
import { numbersCard } from './ui/numbers-view.js';
import { referenceCheckCard } from './ui/reference-check-view.js';
import { compareView } from './ui/compare-view.js';
import { replyPlanView } from './ui/reply-plan-view.js';
import { assistantCard } from './ui/assistant-view.js';
import { accountsEnabled } from './net/firebase-config.js';
import { homeSections, pricingView } from './ui/home-view.js';
import { fetchMe } from './net/billing.js';
import { initAccount, onAccountChange, cachedAccount } from './net/account.js';

const APP_VERSION = '0.30.1';
const GUIDE_KEY = 'nabil-guide-seen'; // من رآها قبل 0.30.1 لا تظهر له تلقائيًا مرة أخرى
const app = document.getElementById('app');
applyDir();

const PATH_OPTIONS = [
  { id: 'review', key: 'pathReview', enabled: true },
  { id: 'journal', key: 'pathJournal', enabled: true },
  { id: 'both', key: 'pathBoth', enabled: true },
  { id: 'prepare', key: 'pathPrepare', enabled: true },
  { id: 'replyplan', key: 'pathReplyPlan', enabled: true },
  { id: 'compare', key: 'pathCompare', enabled: true },
  { id: 'package', key: 'pathPackage', enabled: true },
];
const ROLE_KEY = { manuscript: 'manuscript', guidelines: 'guidelines', template: 'templateV', comments: 'commentsFile', response: 'responseFile', titlePage: 'titlePageFile', coverLetter: 'coverLetterFile', blinded: 'blindedFile', supplementary: 'supplementaryFile' };
const ui = { filters: { path: 'all', status: 'all', priority: 'all', follow: 'all', method: 'all' }, open: null, runId: null, busy: false, view: 'home' };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };

// شريحة الحساب في الشريط العلوي: «دخول» للزائر، و«رصيدك» لمن دخل. الرصيد يُطلب مرة لكل فتح للصفحة.
let creditsCache = null;
function accountChip() {
  if (!accountsEnabled()) return null;
  const acc = cachedAccount();
  if (!acc) return h('a', { class: 'btn btn-primary btn-sm chip-signin', href: '#settings' }, icon('user', 16), t('signIn'));
  const show = (v) => (typeof v === 'number' ? t('creditsChip').replace('{n}', v) : t('account'));
  const label = h('span', {}, show(creditsCache));
  if (creditsCache == null) {
    creditsCache = 'loading';
    (async () => {
      try { const { idToken } = await import('./net/account.js'); const tk = await idToken(); const me = tk ? await fetchMe(tk) : null; creditsCache = me && !me.unlimited ? me.credits : 'none'; } catch { creditsCache = 'none'; }
      label.textContent = show(creditsCache);
    })();
  }
  // رصيد صفر: الشريحة تتلوّن خفيفًا وتفتح صفحة «الأسعار» مباشرة (0.29.1)
  const empty = creditsCache === 0;
  const chip = h('a', { class: `acct-chip ${empty ? 'acct-empty' : ''}`, href: empty ? '#pricing' : '#settings', title: acc.email }, icon('credit', 16), label);
  if (creditsCache === 'loading') {
    const wait = setInterval(() => { if (creditsCache !== 'loading') { clearInterval(wait); if (creditsCache === 0) { chip.classList.add('acct-empty'); chip.setAttribute('href', '#pricing'); } } }, 300);
    setTimeout(() => clearInterval(wait), 15000);
  }
  return chip;
}

// ================= الهيكل العام: شريط علوي + شريط خدمات جانبي (جهة البداية) =================
function shell(...content) {
  clear(app);
  const nav = (ico, label, onclick, active) => h('button', { class: `rail-btn ${active ? 'on' : ''}`, onclick, title: label, 'aria-label': label }, icon(ico, 22), h('span', {}, label));
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'brand', href: '#home' }, brandMark(), h('span', { class: 'brand-text' }, h('strong', {}, 'Nabil AI'), h('small', {}, t('appTagline')))),
      h('div', { class: 'badges' },
        import.meta.env.DEV && h('span', { class: 'badge badge-dev' }, t('devBadge')),
        accountChip(),
        h('span', { class: 'badge badge-safe', title: t('safeTitle') }, icon('shield', 14), t('safeBadge')),
        h('button', { class: 'lang-btn', onclick: switchLang, title: t('langSwitchTitle'), lang: getLang() === 'ar' ? 'en' : 'ar' }, icon('globe', 16), t('langSwitch')),
      ),
    ),
    h('div', { class: 'frame' },
      h('nav', { class: 'rail', 'aria-label': 'services' },
        // 0.29.1: ثلاث مجموعات — الشغل فوق، ثم الحساب، ثم المساعدة؛ «نسخ احتياطي» انتقل إلى الإعدادات
        // «كيف يعمل» أول أيقونة ومميزة لمن ليس له مشروع بعد؛ وبعدها تعود لمكانها العادي (0.30.1)
        !ui.hasProjects && h('button', { class: 'rail-btn rail-guide-new', onclick: () => openGuide(), title: t('navGuide'), 'aria-label': t('navGuide') }, icon('map', 22), h('span', {}, t('navGuide'))),
        nav('home', t('navHome'), () => go('#home'), ui.view === 'home' || ui.view === 'project'),
        nav('plus', t('navNew'), () => go('#new'), ui.view === 'new'),
        nav('flask', t('navDemo'), () => createDemo(), false),
        ui.hasProjects && nav('map', t('navGuide'), () => openGuide(), false),
        nav('sparkle', t('navAcademic'), () => go('#academic'), ui.view === 'academic'),
        // 0.30.0: داخل المشروع فقط — أيقونة «ملفات المشروع» تفتح لوحة الملفات المنزلقة
        ui.view === 'project' && h('button', { class: `rail-btn rail-files ${ui.filesOpen ? 'on' : ''}`, onclick: () => { ui.filesOpen = !ui.filesOpen; route(); }, title: t('navFiles'), 'aria-label': t('navFiles'), 'aria-expanded': ui.filesOpen ? 'true' : 'false' },
          h('span', { class: 'rail-ico' }, icon('folderPlus', 22), ui.fileCount ? h('span', { class: 'rail-count' }, String(ui.fileCount)) : null), h('span', {}, t('navFiles'))),
        h('div', { class: 'rail-spacer' }),
        nav('credit', t('navPricing'), () => go('#pricing'), ui.view === 'pricing'),
        nav('gear', t('navSettings'), () => go('#settings'), ui.view === 'settings' || ui.view === 'backup'),
        h('hr', { class: 'rail-sep', 'aria-hidden': 'true' }),
        nav('shield', t('navPrivacy'), () => go('#privacy'), ui.view === 'privacy'),
        nav('reply', t('navSupport'), () => go('#support'), ui.view === 'support'),
        h('hr', { class: 'rail-sep', 'aria-hidden': 'true' }),
        h('button', { class: 'rail-btn rail-lang', onclick: switchLang, title: t('langSwitchTitle'), lang: getLang() === 'ar' ? 'en' : 'ar' }, h('span', { class: 'lang-chip' }, t('langSwitchShort')), h('span', {}, t('langSwitch'))),
      ),
      h('main', { class: 'container' }, ...content),
    ),
    h('footer', { class: 'footer' },
      h('div', {}, `Nabil AI ${APP_VERSION} · ${ENGINE_VERSION}`),
      h('div', {}, t('footer')),
      h('nav', { class: 'footer-links' }, h('a', { href: '#pricing' }, t('navPricing')), h('a', { href: '#privacy' }, t('navPrivacy')), h('a', { href: '#terms' }, t('navTerms')), h('a', { href: '#support' }, t('navSupport'))),
    ),
  );
}
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
function switchLang() {
  const guideOpen = !!document.querySelector('.guide-overlay');
  if (guideOpen) closeGuide();
  setLang(getLang() === 'ar' ? 'en' : 'ar');
  route();
  if (guideOpen) openGuide();
}

// ================= الإنفوجراف: خطوات العمل =================
const STEP_ICONS = ['upload', 'split', 'play', 'report'];
/** 0.30.1: لا تظهر عند فتح الرابط؛ تظهر مرة واحدة عند أول «مشروع جديد» (context 'new')، ومتاحة دائمًا من «كيف يعمل». */
function openGuide({ context = 'menu' } = {}) {
  if (document.querySelector('.guide-overlay')) return;
  const steps = t('steps');
  const ov = h('div', { class: 'guide-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'guide-title', onclick: (e) => { if (e.target === ov) closeGuide(); } },
    h('div', { class: 'guide' },
      h('button', { class: 'guide-x', onclick: closeGuide, 'aria-label': t('guideClose') }, icon('x', 20)),
      h('div', { class: 'guide-head' },
        h('div', { class: 'guide-kicker' }, 'Nabil AI'),
        h('h2', { id: 'guide-title' }, t('guideTitle')),
        h('p', {}, t('guideSub')),
      ),
      h('ol', { class: 'flow' }, steps.map(([title, text], i) => h('li', { class: 'flow-step', style: `--i:${i}` },
        h('div', { class: 'flow-top' },
          h('span', { class: 'flow-num' }, String(i + 1)),
          h('span', { class: 'flow-ico' }, icon(STEP_ICONS[i], 28)),
          i < steps.length - 1 && h('span', { class: 'flow-arrow', 'aria-hidden': 'true' }, icon('arrow', 22)),
        ),
        h('h3', {}, title),
        h('p', {}, text),
      ))),
      h('div', { class: 'guide-note' }, icon('shield', 18), h('span', {}, t('guidePrivacy'))),
      context === 'new'
        ? h('div', { class: 'guide-actions' }, h('button', { class: 'btn btn-primary', onclick: closeGuide }, t('guideGo')))
        : h('div', { class: 'guide-actions' },
          h('button', { class: 'btn btn-primary', onclick: () => { closeGuide(); go('#new'); } }, t('guideStart')),
          h('button', { class: 'btn', onclick: () => { closeGuide(); createDemo(); } }, t('guideDemo')),
        ),
    ),
  );
  document.body.appendChild(ov);
  document.body.classList.add('noscroll');
  setTimeout(() => ov.classList.add('show'), 10);
  ov.querySelector('.btn-primary').focus();
  document.addEventListener('keydown', escClose);
}
function escClose(e) { if (e.key === 'Escape') closeGuide(); }
function closeGuide() {
  const ov = document.querySelector('.guide-overlay');
  if (!ov) return;
  if (lsGet(GUIDE_KEY) == null) lsSet(GUIDE_KEY, 'seen');
  ov.remove();
  document.body.classList.remove('noscroll');
  document.removeEventListener('keydown', escClose);
}

// ================= الرئيسية =================
/** شاشة أول استخدام: ثلاثة طرق واضحة للبدء بدل سطر «لا توجد مشاريع». */
function firstRun() {
  const card = (ico, title, sub, onclick, href) => h(href ? 'a' : 'button', { class: 'card card-link start-card', ...(href ? { href } : { onclick, type: 'button' }) },
    h('div', { class: 'row gap' }, icon(ico, 20), h('strong', {}, title)),
    h('div', { class: 'muted small', dir: 'auto' }, sub));
  return h('div', {},
    h('div', { class: 'empty' }, t('noProjects')),
    h('h3', {}, t('firstTitle')),
    h('p', { class: 'muted', dir: 'auto' }, t('firstLead')),
    h('div', { class: 'grid' },
      card('plus', t('firstA'), t('firstAsub'), null, '#new'),
      card('flask', t('firstB'), t('firstBsub'), () => createDemo()),
      card('shield', t('firstC'), t('firstCsub'), null, '#privacy'),
    ),
  );
}

async function viewHome() {
  ui.view = 'home';
  const persistent = await svc.db.ready();
  const projects = await svc.listProjects();
  const projectsSection = h('section', { class: 'home-sec', 'data-count': String(projects.length) },
    h('div', { class: 'sec-head row between wrap' }, h('h2', {}, t('myProjects')), projects.length ? h('a', { class: 'btn btn-primary btn-sm', href: '#new' }, icon('plus', 16), t('newProject')) : null),
    projects.length
      ? h('div', { class: 'grid' }, projects.map((p) => h('a', { class: 'card card-link proj-card', href: `#p-${p.id}` },
        h('div', { class: 'row between' }, h('strong', { dir: 'auto' }, p.name), p.synthetic && h('span', { class: 'badge badge-dev' }, t('synthetic'))),
        h('div', { class: 'muted small', dir: 'auto' }, `${tx(ARTICLE_TYPES[p.articleType])}${p.journal ? ' · ' + p.journal : ''}`),
        h('div', { class: 'muted small' }, `${t('updated')}: ${fmtDate(p.updatedAt)} · ${p.runIds.length} ${t('runs')}`),
      )))
      : h('div', { class: 'empty' }, t('noProjects')),
  );
  shell(...homeSections({ projectsSection, onDemo: () => createDemo(), persistentWarning: !persistent && h('div', { class: 'alert alert-warn' }, t('noPersist')) }));
}

function viewBackup() {
  ui.view = 'backup';
  const importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { const n = await svc.db.importBackup(JSON.parse(await f.text())); toast(t('imported', { n }), 'ok'); go('#home'); }
    catch { toast(t('importFailed'), 'err'); }
  } });
  shell(h('section', { class: 'card form' },
    h('h1', {}, t('backupTitle')),
    h('p', { class: 'muted' }, t('backupText')),
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn btn-primary', onclick: async () => {
        const data = await svc.db.exportBackup();
        await download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `nabil-ai-backup-${new Date().toISOString().slice(0, 10)}.json`);
        toast(t('exported'), 'ok');
      } }, icon('archive', 18), t('exportBackup')),
      h('button', { class: 'btn', onclick: () => importInput.click() }, icon('upload', 18), t('importBackup')),
      importInput,
    ),
  ));
}

async function createDemo() {
  try {
    const p = await svc.createProject({ name: getLang() === 'ar' ? 'تجربة — مخطوطة اصطناعية' : 'Demo — synthetic manuscript', journal: 'Synthetic Journal of Test Medicine', articleType: 'original', reportLang: getLang(), path: 'both', synthetic: true });
    await svc.addFile(p.id, 'manuscript', await svc.fetchSample('synthetic-manuscript-en.docx'));
    await svc.addFile(p.id, 'guidelines', await svc.fetchSample('synthetic-guidelines-3to6.pdf'));
    ui.autoRun = true;
    go(`#p-${p.id}`);
  } catch (e) { toast(getLang() === 'ar' && e.messageAr ? e.messageAr : (e.message || t('sampleLoadFailed')), 'err'); }
}

// ================= مشروع جديد =================
function viewNew() {
  ui.view = 'new';
  if (lsGet(GUIDE_KEY) == null) setTimeout(() => openGuide({ context: 'new' }), 50);
  const hashPath = (location.hash.match(/[?&]path=(\w+)/) || [])[1];
  const state = { path: PATH_OPTIONS.some((o) => o.id === hashPath) ? hashPath : 'both', manuscript: null, guidelines: null, template: null, comments: null };
  const err = h('div', { class: 'alert alert-err', hidden: true });
  const guideBox = h('div', {});
  const form = h('form', { class: 'card form', onsubmit: async (e) => {
    e.preventDefault();
    err.hidden = true;
    const fd = new FormData(form);
    try {
      if (!state.manuscript) throw new Error(t('errNoManuscript'));
      if ((state.path === 'journal' || state.path === 'both') && !state.guidelines) throw new Error(t('errNoGuidelines'));
      if (state.path === 'replyplan' && !state.comments) throw new Error(t('errNoComments'));
      const p = await svc.createProject({ name: fd.get('name') || state.manuscript.name, journal: fd.get('journal'), articleType: fd.get('articleType'), reportLang: fd.get('reportLang'), path: state.path });
      await svc.addFile(p.id, 'manuscript', state.manuscript);
      if (state.guidelines) await svc.addFile(p.id, 'guidelines', state.guidelines);
      if (state.template) await svc.addFile(p.id, 'template', state.template);
      if (state.comments && state.path === 'replyplan') await svc.addFile(p.id, 'comments', state.comments);
      ui.autoRun = true;
      go(`#p-${p.id}`);
    } catch (ex) { err.textContent = getLang() === 'ar' && ex.messageAr ? ex.messageAr : ex.message; err.hidden = false; }
  } });

  const fileInput = (role, accept, label, hint) => {
    const name = h('span', { class: 'muted small' }, hint);
    return h('label', { class: 'drop' },
      h('span', { class: 'drop-ico' }, icon('upload', 22)),
      h('span', { class: 'drop-text' },
        h('strong', {}, label), name,
        h('input', { type: 'file', accept, onchange: async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          state[role] = { name: f.name, data: await f.arrayBuffer() };
          name.textContent = `${f.name} (${fmtBytes(f.size)})`;
          name.setAttribute('dir', 'auto');
        } }),
      ),
    );
  };
  const DOC = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const renderGuide = () => {
    clear(guideBox);
    if (state.path === 'replyplan') {
      guideBox.append(h('div', { class: 'field' }, h('div', { class: 'label' }, t('commentsNeeded')), fileInput('comments', `.pdf,application/pdf,${DOC}`, t('chooseComments'), t('commentsHint'))));
    }
    if (state.path === 'journal' || state.path === 'both') {
      guideBox.append(
        h('div', { class: 'field' }, h('div', { class: 'label' }, t('guidelines')), fileInput('guidelines', `.pdf,application/pdf,${DOC}`, t('chooseGuidelines'), t('guidelinesHint'))),
        h('div', { class: 'field' }, h('div', { class: 'label' }, t('template')), fileInput('template', `.pdf,application/pdf,${DOC}`, t('chooseTemplate'), t('templateHint'))),
      );
    }
  };
  renderGuide();

  form.append(
    h('h1', {}, t('newTitle')),
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'name' }, t('projectName')), h('input', { id: 'name', name: 'name', placeholder: t('projectNamePh'), dir: 'auto' })),
    h('div', { class: 'cols' },
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'articleType' }, t('articleType')),
        h('select', { id: 'articleType', name: 'articleType' }, Object.entries(ARTICLE_TYPES).map(([k, v]) => h('option', { value: k }, tx(v))))),
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'reportLang' }, t('reportLang')),
        h('select', { id: 'reportLang', name: 'reportLang' }, h('option', { value: 'ar', selected: getLang() === 'ar' }, 'العربية'), h('option', { value: 'en', selected: getLang() === 'en' }, 'English'))),
    ),
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'journal' }, t('journal')), h('input', { id: 'journal', name: 'journal', dir: 'auto' })),
    h('div', { class: 'field' }, h('div', { class: 'label' }, t('manuscript')), fileInput('manuscript', DOC, t('chooseManuscript'), t('manuscriptHint'))),
    h('div', { class: 'field' }, h('div', { class: 'label' }, t('path')),
      h('div', { class: 'paths' }, PATH_OPTIONS.map((o) => h('label', { class: `path ${o.enabled ? '' : 'disabled'}` },
        h('input', { type: 'radio', name: 'path', value: o.id, disabled: !o.enabled, checked: o.id === state.path, onchange: () => { state.path = o.id; renderGuide(); } }),
        h('span', {}, t(o.key)), !o.enabled && h('span', { class: 'soon' }, t('soonPhase', { n: o.phase })),
      )))),
    guideBox,
    err,
    h('div', { class: 'row gap' }, h('button', { class: 'btn btn-primary', type: 'submit' }, icon('play', 16), t('createRun')), h('a', { class: 'btn btn-ghost', href: '#home' }, t('cancel'))),
  );
  shell(form);
}

// ================= صفحة المشروع =================
async function viewProject(id, autoRun) {
  ui.view = 'project';
  const p = await svc.getProject(id);
  if (!p) { shell(h('div', { class: 'empty' }, t('notFound'))); return; }
  if (autoRun && !p.runIds.length) { await doRun(p, p.path); return; }
  const runs = await svc.getRuns(id);
  const run = runs.find((r) => r.id === ui.runId) || runs[0] || null;
  const stale = svc.staleness(p, run);
  const isOld = run && runs[0] && run.id !== runs[0].id;
  const staleList = stale && stale.map((s) => `${t(ROLE_KEY[s.role])} (${t('version')} ${s.version})`).join(getLang() === 'ar' ? '، ' : ', ');

  // 0.30.0: لوحة الملفات منزلقة خلف أيقونة «ملفات المشروع»؛ تُفتح وحدها لمشروع لم يُشغَّل بعد
  ui.fileCount = Object.values(p.files || {}).reduce((n, l) => n + (l || []).filter((f) => f.version != null).length, 0);
  if (ui.filesOpen == null) ui.filesOpen = runs.length === 0;
  const closeFiles = () => { ui.filesOpen = false; route(); };
  const drawer = ui.filesOpen && h('div', { class: 'files-layer' },
    h('div', { class: 'files-backdrop', onclick: closeFiles }),
    h('aside', { class: 'side files-drawer', role: 'dialog', 'aria-label': t('navFiles') },
      h('div', { class: 'row between files-head' }, h('strong', {}, icon('folderPlus', 18), ' ', t('navFiles')), h('button', { class: 'linkbtn files-x', onclick: closeFiles, 'aria-label': t('close') }, icon('x', 20))),
      projectPanel(p, runs, run)));
  shell(
    h('div', { class: 'crumbs' }, h('a', { href: '#home' }, t('navHome')), ' / ', h('span', { dir: 'auto' }, p.name)),
    p.synthetic && h('div', { class: 'alert alert-dev' }, t('syntheticBanner')),
    runBar(p, run),
    h('section', { class: 'content full' },
      stale && !isOld && h('div', { class: 'alert alert-warn' }, t('staleBanner', { list: staleList })),
      isOld && h('div', { class: 'alert alert-info' }, t('oldRunBanner', { date: fmtDate(run.createdAt) }), ' ', h('button', { class: 'linkbtn', onclick: () => { ui.runId = null; route(); } }, t('showLatest'))),
      ui.prepId && (p.prepared || []).find((x) => x.id === ui.prepId) && preparedView(p, p.prepared.find((x) => x.id === ui.prepId), { openRun: (id) => { ui.runId = id; ui.prepId = null; ui.mode = 'results'; route(); } }),
      !run ? h('div', { class: 'empty' }, t('notRunYet'), ' ', h('button', { class: 'linkbtn', onclick: () => { ui.filesOpen = true; route(); } }, t('openFiles')))
        : ui.mode === 'plan' ? planView(p, run, runs[0]?.id, { rerender: route, onBack: () => { ui.mode = 'results'; route(); }, onBuild: () => doPrepare(p, run) })
        : resultsView(p, run),
    ),
    drawer,
  );
}

/** سطر ثابت فوق النتائج: المسار الحالي + تشغيل + تغيير المسار (لا يختفي التشغيل بإغلاق لوحة الملفات). */
function runBar(p, run) {
  const path = p.path;
  const name = PATH_OPTIONS.find((o) => o.id === path) ? t(PATH_OPTIONS.find((o) => o.id === path).key) : '—';
  return h('div', { class: 'runbar' },
    h('div', { class: 'runbar-path' }, h('span', { class: 'muted' }, `${t('path')}: `), h('strong', {}, name)),
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn btn-primary btn-sm', onclick: () => {
        if (path === 'prepare') { if (!run) { toast(P('needRun'), 'err'); return; } ui.mode = 'plan'; ui.prepId = null; route(); return; }
        ui.mode = 'results'; doRun(p, path);
      } }, icon('play', 16), t('runCheck')),
      h('button', { class: 'btn btn-sm', onclick: () => { ui.filesOpen = true; route(); } }, icon('folderPlus', 16), t('changePath'))),
  );
}

async function doRun(p, path) {
  if (ui.busy) return;
  ui.busy = true;
  shell(h('div', { class: 'busy' }, h('div', { class: 'spinner' }), h('div', {}, t('running'))));
  try {
    const run = path === 'compare' ? await svc.runCompareProject(p.id) : path === 'replyplan' ? await svc.runReplyPlanProject(p.id) : await svc.runProject(p.id, path);
    ui.runId = run.id;
    ui.filesOpen = false;
    toast(t('runDone'), 'ok');
  } catch (e) { toast(getLang() === 'ar' && e.messageAr ? e.messageAr : e.message, 'err'); }
  ui.busy = false;
  route();
}

async function doPrepare(p, run) {
  if (ui.busy) return;
  ui.busy = true;
  shell(h('div', { class: 'busy' }, h('div', { class: 'spinner' }), h('div', {}, P('building'))));
  try {
    const { prepared, newRun } = await buildVersions(p, run);
    ui.prepId = prepared.id;
    ui.runId = newRun.id;
    ui.mode = 'results';
    toast(P('resultTitle'), 'ok');
  } catch (e) { console.error(e); toast(getLang() === 'ar' && e.messageAr ? e.messageAr : e.message, 'err'); }
  ui.busy = false;
  window.scrollTo(0, 0);
  route();
}

function projectPanel(p, runs, run) {
  let path = p.path;
  const upload = (role, accept) => h('label', { class: 'btn btn-sm btn-ghost' }, icon('upload', 14), t('uploadNew'),
    h('input', { type: 'file', accept, hidden: true, onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { const r = await svc.addFile(p.id, role, { name: f.name, data: await f.arrayBuffer() }); toast(t('versionAdded', { n: r.version }), 'ok'); route(); }
      catch (ex) { toast(getLang() === 'ar' && ex.messageAr ? ex.messageAr : ex.message, 'err'); }
    } }));
  const fileList = (role, title, accept) => h('div', { class: 'files' },
    h('div', { class: 'row between' }, h('strong', {}, title), upload(role, accept)),
    (p.files[role] || []).length
      ? h('ul', { class: 'vlist' }, p.files[role].slice().reverse().map((f, i) => h('li', { class: i === 0 ? 'current' : '' },
        h('div', { dir: 'auto', class: 'fname' }, f.name),
        h('div', { class: 'muted small' }, `${t('version')} ${f.version} · ${fmtBytes(f.bytes)} · ${f.sha256.slice(0, 10)}…${i === 0 ? ' · ' + t('current') : ''}`))))
      : h('div', { class: 'muted small' }, t('notUploaded')),
  );
  const ar = getLang() === 'ar';
  const demo = p.synthetic && h('div', { class: 'files demo' },
    h('strong', {}, t('quickFiles')),
    h('div', { class: 'muted small' }, t('quickFilesHint')),
    [
      ['synthetic-guidelines-max8.pdf', 'guidelines', ar ? 'دليل يسمح بـ 8 كلمات' : 'Guidelines allowing 8 keywords'],
      ['synthetic-guidelines-scanned.pdf', 'guidelines', ar ? 'دليل ممسوح ضوئيًا' : 'Scanned guidelines'],
      ['synthetic-guidelines-3to6.pdf', 'guidelines', ar ? 'دليل 3–6 كلمات' : 'Guidelines 3–6 keywords'],
      ['synthetic-manuscript-ar.docx', 'manuscript', ar ? 'مخطوطة عربية اصطناعية' : 'Arabic synthetic manuscript'],
      ['p2-manuscript-original.docx', 'manuscript', ar ? 'المرحلة 2: بحث أصلي' : 'Phase 2: original article'],
      ['p2-guidelines.pdf', 'guidelines', ar ? 'المرحلة 2: دليل بشروط حسب النوع' : 'Phase 2: type-specific guidelines'],
      ['p2-template.docx', 'template', ar ? 'المرحلة 2: قالب متعارض' : 'Phase 2: conflicting template'],
      ['ctx-manuscript-en.docx', 'manuscript', ar ? 'التحليل السياقي: مخطوطة رصدية اصطناعية' : 'Contextual analysis: synthetic observational manuscript'],
      ['integrity-manuscript-en.docx', 'manuscript', ar ? 'نزاهة: نصوص مخفية وموجّهة للذكاء الاصطناعي' : 'Integrity: hidden and AI-directed text'],
      ['p4-original.docx', 'manuscript', ar ? 'المرحلة 4: النسخة الأصلية' : 'Phase 4: original version'],
      ['p4-revised.docx', 'manuscript', ar ? 'المرحلة 4: النسخة المعدلة' : 'Phase 4: revised version'],
      ['p4-comments.docx', 'comments', ar ? 'المرحلة 4: تعليقات المحكّمين' : 'Phase 4: reviewer comments'],
      ['p4-response.docx', 'response', ar ? 'المرحلة 4: مسودة خطاب الرد' : 'Phase 4: draft response letter'],
      ['rp-manuscript.docx', 'manuscript', ar ? 'خطة الرد: مخطوطة' : 'Reply plan: manuscript'],
      ['rp-comments.docx', 'comments', ar ? 'خطة الرد: تعليقات المحكّمين' : 'Reply plan: reviewer comments'],
      ['p5-manuscript.docx', 'manuscript', ar ? 'المرحلة 5: مخطوطة الحزمة' : 'Phase 5: package manuscript'],
      ['p5-title-page.docx', 'titlePage', ar ? 'المرحلة 5: صفحة عنوان مختلفة' : 'Phase 5: diverging title page'],
      ['p5-cover-letter.docx', 'coverLetter', ar ? 'المرحلة 5: خطاب تغطية' : 'Phase 5: cover letter'],
      ['p5-blinded.docx', 'blinded', ar ? 'المرحلة 5: نسخة تحكيم غير معمّاة' : 'Phase 5: review copy still identifying'],
      ['p5-blinded-clean.docx', 'blinded', ar ? 'المرحلة 5: نسخة تحكيم نظيفة' : 'Phase 5: clean review copy'],
    ].map(([file, role, label]) => h('button', { class: 'btn btn-sm btn-ghost block', onclick: async () => { await svc.addFile(p.id, role, await svc.fetchSample(file)); toast(label, 'ok'); route(); } }, label)),
  );

  return [
    h('div', { class: 'card' },
      h('h2', { class: 'pname', dir: 'auto' }, p.name),
      h('div', { class: 'muted small' }, tx(ARTICLE_TYPES[p.articleType])),
      p.journal && h('div', { class: 'muted small', dir: 'auto' }, p.journal),
      !ARTICLE_TYPES[p.articleType]?.supported && h('div', { class: 'alert alert-warn small' }, t('unsupportedType')),
    ),
    h('div', { class: 'card' },
      fileList('manuscript', t('manuscript'), '.docx'),
      fileList('guidelines', t('guidelines'), '.pdf,.docx'),
      fileList('template', t('template'), '.pdf,.docx'),
      fileList('comments', t('commentsFile'), '.pdf,.docx'),
      fileList('response', t('responseFile'), '.pdf,.docx'),
      fileList('titlePage', t('titlePageFile'), '.docx'),
      fileList('coverLetter', t('coverLetterFile'), '.docx'),
      fileList('blinded', t('blindedFile'), '.docx'),
      fileList('supplementary', t('supplementaryFile'), '.docx'),
      demo,
    ),
    h('div', { class: 'card' },
      h('strong', {}, t('path')),
      h('div', { class: 'paths compact' }, PATH_OPTIONS.map((o) => h('label', { class: `path ${o.enabled ? '' : 'disabled'}` },
        h('input', { type: 'radio', name: 'ppath', value: o.id, disabled: !o.enabled, checked: o.id === path, onchange: async () => { path = o.id; const fresh = await svc.getProject(p.id); fresh.path = o.id; await svc.updateProject(fresh); } }),
        h('span', {}, t(o.key)), !o.enabled && h('span', { class: 'soon' }, t('phaseN', { n: o.phase }))))),
      h('button', { class: 'btn btn-primary block', onclick: () => {
        if (path === 'prepare') { if (!run) { toast(P('needRun'), 'err'); return; } ui.mode = 'plan'; ui.prepId = null; route(); return; }
        ui.mode = 'results'; doRun(p, path);
      } }, icon('play', 16), t('runCheck')),
    ),
    runs.length > 0 && h('div', { class: 'card' },
      h('strong', {}, t('runHistory')),
      h('ul', { class: 'vlist' }, runs.map((r) => h('li', { class: r.id === run?.id ? 'current' : '' },
        h('button', { class: 'linkbtn', onclick: () => { ui.runId = r.id; route(); } }, fmtDate(r.createdAt)),
        h('div', { class: 'muted small' }, [
          r.options.path === 'both' ? t('pathBoth') : tx(PATHS[r.options.path]),
          `${t('manuscriptV')} v${r.fileVersions.manuscript}`,
          r.fileVersions.guidelines && `${t('guidelinesV')} v${r.fileVersions.guidelines}`,
          r.fileVersions.template && `${t('templateV')} v${r.fileVersions.template}`,
          r.fileVersions.original && `v${r.fileVersions.original} → v${r.fileVersions.manuscript}`,
        ].filter(Boolean).join(' · ')))))),
    (p.prepared || []).length > 0 && h('div', { class: 'card' },
      h('strong', {}, P('history')),
      h('ul', { class: 'vlist' }, p.prepared.slice().reverse().map((x) => h('li', { class: x.id === ui.prepId ? 'current' : '' },
        h('button', { class: 'linkbtn', onclick: () => { ui.prepId = x.id; ui.mode = 'results'; window.scrollTo(0, 0); route(); } }, `v${x.baseVersion} → v${x.newVersion}`),
        h('div', { class: 'muted small' }, fmtDate(x.createdAt)))))),
    h('div', { class: 'card danger' },
      h('button', { class: 'btn btn-sm btn-danger', onclick: (e) => {
        const b = e.currentTarget;
        if (b.dataset.armed) { svc.db.deleteProject(p.id).then(() => { toast(t('deleted'), 'ok'); go('#home'); }); return; }
        b.dataset.armed = '1'; b.textContent = t('confirmDelete');
        setTimeout(() => { delete b.dataset.armed; b.textContent = t('deleteProject'); }, 4000);
      } }, t('deleteProject')),
      h('div', { class: 'muted small' }, t('deleteHint')),
    ),
  ];
}

// ================= النتائج =================
function resultsView(p, run) {
  if (run.options.path === 'replyplan') return [replyPlanView(p, run, route), checksView(run)];
  const fu = (f) => p.followUps[f.key]?.status || f.followUp;
  const F = ui.filters;
  const list = run.findings.filter((f) => (F.path === 'all' || f.path === F.path) && (F.status === 'all' || f.status === F.status)
    && (F.priority === 'all' || f.priority === F.priority) && (F.follow === 'all' || fu(f) === F.follow)
    && (F.method === 'all' || (F.method === 'contextual' ? f.method === 'contextual' : f.method !== 'contextual')));
  const count = (fn) => run.findings.filter(fn).length;
  const statusChips = Object.keys(STATUS).filter((k) => count((f) => f.status === k)).map((k) =>
    h('button', { class: `chip st-${k} ${F.status === k ? 'on' : ''}`, onclick: () => { F.status = F.status === k ? 'all' : k; route(); } }, `${tx(STATUS[k])}: ${count((f) => f.status === k)}`));
  const actionable = run.findings.filter((f) => !['compliant', 'not_applicable'].includes(f.status));
  const prioChips = ['high', 'medium', 'low'].filter((k) => actionable.some((f) => f.priority === k)).map((k) =>
    h('span', { class: `chip pr-${k}` }, `${t('priorityChip', { p: tx(PRIORITY[k]) })}: ${actionable.filter((f) => f.priority === k).length}`));
  const failed = run.checks.filter((c) => ['failed', 'partial', 'skipped'].includes(c.status));
  const sel = (key, opts) => h('select', { onchange: (e) => { F[key] = e.target.value; route(); }, 'aria-label': key },
    opts.map(([v, l]) => h('option', { value: v, selected: F[key] === v }, l)));
  const cs = t('cs');
  let reportLang = p.reportLang;

  return [
    h('div', { class: 'card' },
      h('div', { class: 'row between wrap' },
        h('div', {},
          h('h2', {}, t('results')),
          h('div', { class: 'muted small' }, `${fmtDate(run.createdAt)} · ${run.engineVersion} · ${run.rulesVersion}`),
        ),
        h('div', { class: 'row gap wrap' },
          h('select', { onchange: (e) => { reportLang = e.target.value; }, 'aria-label': t('reportLang') }, h('option', { value: 'ar', selected: reportLang === 'ar' }, t('reportAr')), h('option', { value: 'en', selected: reportLang === 'en' }, t('reportEn'))),
          h('button', { class: 'btn btn-primary', onclick: async () => {
            const { reportBlob } = await import('./report/docx-report.js');
            const blob = await reportBlob({ project: p, run, followUps: p.followUps, lang: reportLang });
            const safe = p.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
            await download(blob, `NabilAI-report-${safe ? safe + '-' : ''}${new Date(run.createdAt).toISOString().slice(0, 10)}-${reportLang}.docx`);
          } }, icon('report', 18), t('downloadReport')),
          run.options.path !== 'compare' && h('button', { class: 'btn btn-accent', onclick: () => { ui.mode = 'plan'; ui.prepId = null; window.scrollTo(0, 0); route(); } }, icon('map', 18), P('openPlan')),
        ),
      ),
      h('div', { class: 'chips' }, statusChips, prioChips),
      failed.length > 0 && h('div', { class: 'alert alert-warn' },
        h('strong', {}, t('incomplete')),
        failed.map((c) => h('div', { class: 'small' }, `• ${tx(c.name)}: ${cs[c.status]}${c.reason ? ' — ' + tx(c.reason) : ''}`)),
        h('div', { class: 'small' }, t('incompleteNote'))),
      run.notes?.length > 0 && h('div', { class: 'alert alert-info' }, run.notes.map((n) => h('div', { class: 'small' }, tx(n)))),
    ),
    assistantCard(p, run, route, openFinding),
    contextualCard(p, run, route),
    numbersCard(p, run, route),
    citationMatchCard(p, run, route),
    referenceCheckCard(p, run, route),
    compareView(p, run, route, (r) => { ui.runId = r.id; }),
    h('div', { class: 'filters' },
      sel('path', [['all', t('allPaths')], ['review', tx(PATHS.review)], ['journal', tx(PATHS.journal)]]),
      sel('status', [['all', t('allStatuses')], ...Object.entries(STATUS).map(([k, v]) => [k, tx(v)])]),
      sel('priority', [['all', t('allPriorities')], ...Object.entries(PRIORITY).map(([k, v]) => [k, tx(v)])]),
      sel('follow', [['all', t('allFollow')], ...Object.entries(FOLLOW).map(([k, v]) => [k, tx(v)])]),
      run.findings.some((f) => f.method === 'contextual') && sel('method', [['all', t('allMethods')], ['programmatic', tx(METHOD.programmatic)], ['contextual', tx(METHOD.contextual)]]),
      Object.values(F).some((v) => v !== 'all') && h('button', { class: 'linkbtn', onclick: () => { ui.filters = { path: 'all', status: 'all', priority: 'all', follow: 'all', method: 'all' }; route(); } }, t('clearFilters')),
    ),
    list.length ? h('div', { class: 'split' },
      h('div', { class: 'split-list' }, findingGroups(p, run, list, fu)),
      evidencePane(run, list))
      : h('div', { class: 'empty' }, run.findings.length
        ? t('noMatch')
        : h('div', null, h('div', null, t('noFindings')), h('div', { class: 'hint' }, t('noFindingsHint')))),
    requirementsView(run),
    checksView(run),
    coverageView(run),
  ];
}

/** الملاحظات السياقية في قسم مستقل أولًا، ثم ملاحظات الفحوص البرمجية. */
function findingGroups(p, run, list, fu) {
  const ctx = list.filter((f) => f.method === 'contextual');
  const prog = list.filter((f) => f.method !== 'contextual');
  if (!ctx.length) return h('div', { class: 'findings' }, prog.map((f) => findingCard(p, run, f, fu(f))));
  return [
    h('h3', { class: 'group-title ctx' }, icon('sparkle', 16), ' ', t('ctxGroup', { n: ctx.length })),
    translateBanner(p, run, route),
    h('div', { class: 'findings' }, ctx.map((f) => findingCard(p, run, f, fu(f)))),
    prog.length > 0 && h('h3', { class: 'group-title' }, t('progGroup', { n: prog.length })),
    prog.length > 0 && h('div', { class: 'findings' }, prog.map((f) => findingCard(p, run, f, fu(f)))),
  ];
}

/** شاشة النتائج (0.24.0): على الشاشات العريضة يظهر دليل الملاحظة المفتوحة في صفحة مخطوطة ثابتة بجوار القائمة،
 *  والنص المقصود معلَّم داخل سياقه. على الشاشات الضيقة تُخفى الصفحة ويبقى الدليل داخل البطاقة كما كان. */
function evidencePane(run, list) {
  const f = list.find((x) => x.key === ui.open);
  return h('aside', { class: 'ev-pane', 'aria-label': t('evidence') },
    h('div', { class: 'ev-sheet' },
      !f ? h('div', { class: 'ev-empty muted' }, icon('report', 28), h('div', {}, t('pickFinding')))
        : [
          h('div', { class: 'ev-title' }, tx(f.title)),
          f.evidence.length ? f.evidence.map((e) => {
            const ctx = run.contexts?.[`${e.role}:${e.unitId}`];
            return h('section', { class: 'ev-sec' },
              h('div', { class: 'ev-loc', dir: 'auto' }, `${tx(e.label)} · ${e.fileName} · ${t('version')} ${e.version}`),
              h('p', { class: 'ev-text', dir: 'auto' }, highlight(ctx || e.excerpt, e.excerpt)),
            );
          }) : h('div', { class: 'muted small' }, t('noEvidence')),
        ],
    ),
  );
}

const findingDomId = (key) => `fc-${String(key).replace(/[^A-Za-z0-9_-]/g, '_')}`;

/** من المساعد: يفتح الملاحظة المذكورة ويمرّر إليها، بعد إلغاء المرشحات حتى لا تكون مخفية. */
async function openFinding(key) {
  ui.filters = { path: 'all', status: 'all', priority: 'all', follow: 'all', method: 'all' };
  ui.open = key;
  await route();
  const el = document.getElementById(findingDomId(key));
  if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
}

function findingCard(p, run, f, follow) {
  const open = ui.open === f.key;
  const note = p.followUps[f.key]?.note || '';
  return h('article', { class: `finding ${open ? 'open' : ''}`, id: findingDomId(f.key) },
    h('button', { class: 'fhead', 'aria-expanded': open ? 'true' : 'false', onclick: () => { ui.open = open ? null : f.key; route(); } },
      h('span', { class: 'row gap wrap' },
        h('span', { class: `chip st-${f.status}` }, tx(STATUS[f.status])),
        !['compliant', 'not_applicable'].includes(f.status) && h('span', { class: `chip pr-${f.priority}` }, tx(PRIORITY[f.priority])),
        f.method === 'contextual' && h('span', { class: 'chip chip-ai' }, icon('sparkle', 12), tx(METHOD.contextual)),
        h('span', { class: 'muted small' }, `${f.id} · ${tx(PATHS[f.path])} · ${tx(f.category)}`),
      ),
      h('span', { class: 'ftitle' }, tx(f.title)),
      h('span', { class: 'fact' }, tx(f.fact)),
    ),
    open && h('div', { class: 'fbody' },
      h('div', { class: 'fcols' },
        h('div', {},
          f.statusReason && kv(t('statusReason'), tx(f.statusReason)),
          f.requirement && kv(t('requirement'), f.requirement.texts
            ? f.requirement.texts.map((x) => h('div', {}, h('q', { dir: 'auto' }, x.text), h('div', { class: 'muted small' }, `${tx(x.label)} — ${tx(x.limit)}`)))
            : [h('q', { dir: 'auto' }, f.requirement.text), h('div', { class: 'muted small' }, [`${f.requirement.fileName} (v${f.requirement.version})`, tx(f.requirement.label), tx(f.requirement.obligation), tx(f.requirement.applicability)].filter(Boolean).join(' — '))]),
          f.assessment && kv(t('assessment'), tx(f.assessment)),
          f.action && kv(t('action'), tx(f.action)),
          f.authorData && kv(t('authorData'), tx(f.authorData)),
          f.scope && kv(t('scope'), tx(f.scope)),
          f.calculations?.length > 0 && kv(t('calcs'), f.calculations.map((c) => h('div', { dir: 'ltr', class: 'calc' }, `${c.expression.replace(/\*/g, '×')} = ${c.result} ✓`))),
          kv(t('method'), tx(METHOD[f.method])),
          h('div', { class: 'follow' },
            h('label', { class: 'label', for: `fu-${f.id}` }, t('followUp')),
            h('select', { id: `fu-${f.id}`, onchange: async (e) => { await svc.setFollowUp(p.id, f.key, { status: e.target.value }); toast(t('followSaved'), 'ok'); route(); } },
              Object.entries(FOLLOW).map(([k, v]) => h('option', { value: k, selected: follow === k }, tx(v)))),
            h('textarea', { placeholder: t('notePh'), dir: 'auto', value: note, onchange: async (e) => { await svc.setFollowUp(p.id, f.key, { note: e.target.value }); toast(t('noteSaved'), 'ok'); } }),
          ),
        ),
        h('div', { class: 'evidence' },
          h('div', { class: 'label' }, t('evidence')),
          f.evidence.length ? f.evidence.map((e) => {
            const ctx = run.contexts?.[`${e.role}:${e.unitId}`];
            return h('div', { class: 'ev' },
              h('div', { class: 'muted small', dir: 'auto' }, `${e.fileName} · ${t('version')} ${e.version}`),
              h('div', { class: 'small strong' }, tx(e.label)),
              h('blockquote', { dir: 'auto' }, highlight(ctx || e.excerpt, e.excerpt)),
            );
          }) : h('div', { class: 'muted small' }, t('noEvidence')),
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
  if (!run.files.some((f) => f.role === 'guidelines' || f.role === 'template')) return null;
  const ob = t('obligation');
  return h('details', { class: 'card', open: true },
    h('summary', {}, h('strong', {}, t('reqsTitle', { n: run.requirements.length }))),
    run.guidelineScope && h('div', { class: 'alert alert-info small' }, tx(run.guidelineScope)),
    run.requirements.length
      ? h('div', { class: 'scroll' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, [t('reqItem'), t('reqText'), t('reqLoc'), t('reqType'), t('reqLimit'), t('reqApplies')].map((x) => h('th', {}, x)))),
        h('tbody', {}, run.requirements.map((r) => h('tr', {},
          h('td', {}, tx(r.topic)), h('td', { dir: 'auto' }, r.textOriginal), h('td', { dir: 'auto' }, `${r.source.fileName} — ${tx(r.source.label)}`),
          h('td', {}, ob[r.obligation]), h('td', {}, describeLimit(r, getLang())),
          h('td', {}, `${r.applicability.applies ? t('applies') : t('notApplies')} — ${tx(r.applicability)}`))))))
      : h('div', { class: 'muted small' }, t('noReqs')),
  );
}

function checksView(run) {
  const cs = t('cs');
  return h('details', { class: 'card' },
    h('summary', {}, h('strong', {}, t('checksTitle'))),
    h('div', { class: 'scroll' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, [t('check'), t('status'), t('scopeReason')].map((x) => h('th', {}, x)))),
      h('tbody', {}, run.checks.map((c) => h('tr', {}, h('td', {}, tx(c.name)), h('td', {}, h('span', { class: `cs cs-${c.status}` }, cs[c.status])), h('td', {}, [tx(c.scope), tx(c.reason)].filter(Boolean).join(' — ') || '—')))))),
    h('div', { class: 'muted small', dir: 'auto' }, `${t('files')}: ${run.files.map((f) => `${f.fileName} (v${f.version}, ${f.sha256.slice(0, 10)}…)`).join(' · ')}`),
  );
}

function coverageView(run) {
  const items = [...(run.coverage.manuscript || []).map((l) => [t('srcManuscript'), tx(l)]), ...(run.coverage.guidelines || []).map((l) => [t('srcGuidelines'), tx(l)])];
  return h('details', { class: 'card', open: (run.coverage.guidelines || []).length > 0 },
    h('summary', {}, h('strong', {}, t('coverageTitle', { n: items.length + (run.unverified?.length || 0) }))),
    h('ul', { class: 'limits' }, items.map(([src, x]) => h('li', {}, h('span', { class: 'chip' }, src), ' ', x))),
    run.unverified?.length > 0 && h('div', { class: 'alert alert-err small' }, t('withheld'), run.unverified.map((u) => `${tx(u.title)} (${u.problems.join(', ')})`).join('; ')),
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
// الصفحة السابقة تُذكر في رسالة الدعم (اسم المسار فقط، مثل #academic؛ معرّف المشروع يُختصر إلى #p-)
window.addEventListener('hashchange', (e) => { try { const prev = new URL(e.oldURL).hash || '#home'; if (prev !== '#support') ui.fromHash = prev.startsWith('#p-') ? '#p-…' : prev; } catch { /* */ } ui.keepScroll = false; route(); });

async function render() {
  try { ui.hasProjects = (await svc.listProjects()).length > 0; } catch { ui.hasProjects = false; }
  // مسارات بسيطة متوافقة مع معاينة Claude: #home ، #new ، #backup ، #p-<id>
  const name = (location.hash || '#home').slice(1).split('?')[0];
  try {
    if (name === 'new') viewNew();
    else if (name === 'backup') viewBackup();
    else if (name === 'academic') { ui.view = 'academic'; shell(academicView(route, () => go('#settings'))); }
    else if (name === 'settings') { ui.view = 'settings'; shell(settingsView(route)); }
    else if (name === 'privacy') { ui.view = 'privacy'; shell(privacyView()); }
    else if (name === 'terms') { ui.view = 'privacy'; shell(termsView()); }
    else if (name === 'pricing') { ui.view = 'pricing'; shell(pricingView()); }
    else if (name === 'support') { ui.view = 'support'; shell(supportView({ version: APP_VERSION, from: ui.fromHash })); }
    else if (name === 'admin') { ui.view = 'settings'; shell(adminView()); }
    else if (name.startsWith('p-')) {
      const id = name.slice(2);
      if (ui.lastProject !== id) { ui.lastProject = id; ui.filesOpen = null; ui.runId = null; ui.open = null; ui.mode = 'results'; ui.prepId = null; ui.filters = { path: 'all', status: 'all', priority: 'all', follow: 'all', method: 'all' }; }
      const auto = ui.autoRun; ui.autoRun = false;
      await viewProject(id, auto);
    } else await viewHome();
  } catch (e) {
    console.error(e);
    shell(h('div', { class: 'alert alert-err' }, t('uiError')));
  }
}

// الحساب: تُحمَّل مكتبة الدخول فقط لمن دخل من قبل أو فتح رابط الدخول من الإيميل
if (accountsEnabled()) {
  onAccountChange(() => { creditsCache = null; route(); });
  if (cachedAccount() || /[?&](oobCode|apiKey)=/.test(location.search)) initAccount().catch((e) => console.error('account', e?.code || e));
}

installSlotConfirm();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.filesOpen && ui.view === 'project') { ui.filesOpen = false; route(); } });
ui.keepScroll = false;
route();
