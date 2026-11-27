// المرحلة 4: بطاقة مقارنة النسخ وجدول متابعة التعليقات وتنزيل خطاب الرد.
import { h, download, toast } from './dom.js';
import * as svc from './service.js';
import { getLang } from './i18n.js';
import { icon } from './icons.js';
import { STATUS } from '../engine/model.js';

const S = {
  ar: {
    title: 'مقارنة النسخ والرد على المحكّمين', versions: 'الأصلية: {a} (الإصدار {va}) ← المعدلة: {b} (الإصدار {vb})',
    stats: { unchanged: 'فقرات دون تغيير', modified: 'معدلة', added: 'مضافة', removed: 'محذوفة' }, dropped: 'سقط من المعدلة: الشكل {f}', droppedT: 'سقط من المعدلة: الجدول {t}', pick: 'قارن الإصدار', with: 'بالإصدار', rerun: 'أعد المقارنة', same: 'اختر إصدارين مختلفين.',
    table: 'جدول المتابعة', id: 'المعرّف', comment: 'التعليق', reply: 'الرد', status: 'الحالة', location: 'الموضع في المعدلة', noReply: '— لا يوجد رد —', none: '—',
    letter: 'تنزيل مسودة خطاب الرد + جدول المتابعة (Word)', letterLang: 'لغة العناوين في الخطاب',
    notReady: 'خطاب الرد ليس جاهزًا للإرسال: {n} بند يحتاج تعديلًا أو قرارًا أو تحققًا. سيظهر مظللًا بالأصفر في الملف.', ready: 'كل البنود متحقق منها أو ردود مبررة؛ تبقى الصياغة النهائية لاعتماد المؤلفين.',
    honest: 'البرنامج لا يكتب «أضفنا» أو «صححنا» نيابة عنك. يُنقل ردك كما كتبته، ويُنبَّه على ما لم يظهر في النسخة المعدلة.',
  },
  en: {
    title: 'Version comparison & reviewer response', versions: 'Original: {a} (version {va}) → Revised: {b} (version {vb})',
    stats: { unchanged: 'paragraphs unchanged', modified: 'modified', added: 'added', removed: 'removed' }, dropped: 'Missing in revised: Figure {f}', droppedT: 'Missing in revised: Table {t}', pick: 'Compare version', with: 'with version', rerun: 'Re-run comparison', same: 'Choose two different versions.',
    table: 'Tracking table', id: 'ID', comment: 'Comment', reply: 'Reply', status: 'Status', location: 'Location in revised', noReply: '— no reply —', none: '—',
    letter: 'Download draft response letter + tracking table (Word)', letterLang: 'Letter heading language',
    notReady: 'The response letter is not ready to send: {n} item(s) need a change, decision or verification. They are highlighted in yellow in the file.', ready: 'All items are verified or justified replies; final wording still needs the authors’ approval.',
    honest: 'The app never writes “we added” or “we corrected” for you. Your reply is copied as written, with a warning where the change is not found in the revised version.',
  },
};
const C = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };
const cut = (s, n) => (s && s.length > n ? `${s.slice(0, n)}…` : s);

export function compareView(p, run, rerender = () => {}, onRun = null) {
  if (run.options.path !== 'compare' || !run.compare) return null;
  const lang = getLang();
  const cmp = run.compare; const sm = cmp.summary;
  const open = cmp.rows.filter((r) => !['verified_edit', 'justified_reply'].includes(r.status) || !r.response).length;
  let letterLang = /[؀-ۿ]/.test(cmp.rows.map((r) => r.comment).join(' ')) ? 'ar' : 'en';
  return h('div', { class: 'card' },
    h('h3', {}, icon('report', 18), ' ', C('title')),
    h('div', { class: 'muted small', dir: 'auto' }, C('versions', { a: cmp.versions.a.name, va: cmp.versions.a.version, b: cmp.versions.b.name, vb: cmp.versions.b.version })),
    (p.files.manuscript || []).length > 2 && (() => {
      let va = cmp.versions.a.version; let vb = cmp.versions.b.version;
      const opts = (cur) => p.files.manuscript.map((f) => h('option', { value: f.version, selected: f.version === cur }, `v${f.version} — ${f.name}`));
      return h('div', { class: 'row gap wrap small' },
        C('pick'), h('select', { onchange: (e) => { va = Number(e.target.value); } }, opts(va)),
        C('with'), h('select', { onchange: (e) => { vb = Number(e.target.value); } }, opts(vb)),
        h('button', { class: 'btn btn-sm', onclick: async () => {
          if (va === vb) { toast(C('same'), 'err'); return; }
          try { const r = await svc.runCompareProject(p.id, { a: va, b: vb }); if (onRun) onRun(r); rerender(); } catch (e) { toast(getLang() === 'ar' && e.messageAr ? e.messageAr : e.message, 'err'); }
        } }, C('rerun')));
    })(),
    h('div', { class: 'cmp-stats' },
      ['unchanged', 'modified', 'added', 'removed'].map((k) => h('span', { class: 'chip' }, `${sm[k]} ${C('stats')[k]}`)),
      sm.droppedFigures.length > 0 && h('span', { class: 'chip st-pending_edit' }, C('dropped', { f: sm.droppedFigures.join(', ') })),
      sm.droppedTables.length > 0 && h('span', { class: 'chip st-pending_edit' }, C('droppedT', { t: sm.droppedTables.join(', ') })),
    ),
    h('div', { class: `alert ${open ? 'alert-warn' : 'alert-info'} small` }, open ? C('notReady', { n: open }) : C('ready')),
    h('p', { class: 'muted small' }, C('honest')),
    h('div', { class: 'row gap wrap' },
      h('select', { 'aria-label': C('letterLang'), onchange: (e) => { letterLang = e.target.value; } },
        h('option', { value: 'en', selected: letterLang === 'en' }, 'English'), h('option', { value: 'ar', selected: letterLang === 'ar' }, 'العربية')),
      h('button', { class: 'btn btn-primary', onclick: async () => {
        const { buildResponseLetter } = await import('../report/response-letter.js');
        const blob = await buildResponseLetter({ project: p, run, lang: letterLang, blob: true });
        await download(blob, `NabilAI-response-letter-${new Date(run.createdAt).toISOString().slice(0, 10)}-${letterLang}.docx`);
      } }, icon('report', 18), C('letter')),
    ),
    h('h4', {}, C('table')),
    h('div', { style: 'overflow-x:auto' }, h('table', { class: 'track-table' },
      h('thead', {}, h('tr', {}, [C('id'), C('comment'), C('reply'), C('status'), C('location')].map((x) => h('th', {}, x)))),
      h('tbody', {}, cmp.rows.map((r) => h('tr', {},
        h('td', { dir: 'ltr' }, r.id),
        h('td', { class: 'cmt', dir: 'auto' }, cut(r.comment, 180)),
        h('td', { class: 'cmt', dir: 'auto' }, r.response ? cut(r.response, 160) : h('span', { class: 'muted' }, C('noReply'))),
        h('td', {}, h('span', { class: `chip st-${r.status}` }, STATUS[r.status]?.[lang] || r.status)),
        h('td', { class: 'small' }, r.location ? (r.location.label[lang] || r.location.label.en) : C('none')),
      ))),
    )),
  );
}
