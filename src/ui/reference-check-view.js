// بطاقة «بيانات المراجع مقابل Crossref» في صفحة النتائج.
// اتصال خارجي، فلا يعمل إلا بضغطة صريحة وبعد عرض ما سيُطلب.
// يتحقق من بيانات المرجع فقط: تطابق DOI والعنوان لا يثبت أن المرجع يدعم الادعاء.
import { h, toast } from './dom.js';
import { getLang, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import * as svc from './service.js';

const S = {
  ar: {
    title: 'بيانات المراجع مقابل Crossref',
    sub: 'يطلب سجل كل مرجع يحمل معرّف DOI من Crossref، ويقارن العنوان والسنة وأول مؤلف ببيانات القائمة. يتحقق من بيانات المرجع فقط: تطابق DOI والعنوان لا يثبت أن المرجع يدعم الجملة التي استشهدت به.',
    external: 'اتصال خارجي — يُرسل معرّف DOI فقط، ولا يُرسل أي نص من المخطوطة',
    run: 'تحقق من بيانات المراجع', rerun: 'إعادة التحقق', running: 'جارٍ التحقق… {i} من {n}',
    notRun: 'لم يُشغَّل بعد على هذا التشغيل.',
    lastRun: 'آخر تحقق: {d} — المصدر: {s} — تاريخ الاطلاع: {r}',
    counts: 'فُحص {c} من {t} مرجعًا — بلا DOI: {nd} — سجل غير موجود: {nf} — تعذر الوصول: {un}',
    flagged: 'ملاحظات: {n} (يعود لمقال آخر: {diff} — يحتاج نظرة: {part})',
    clean: 'كل المراجع المفحوصة طابقت سجلاتها.',
    noDoi: 'لا يحمل أي مرجع معرّف DOI، فلا شيء يمكن التحقق منه خارجيًا.',
    allBlocked: 'لم ينجح أي طلب إلى Crossref، فلم يُفحص أي مرجع. السبب قد يكون انقطاع الشبكة عندك، أو أن الصفحة تعمل داخل بيئة تمنع الاتصال الخارجي (معاينة Claude تمنعه). هذا قيد في الاتصال، وليس حكمًا على المراجع: بياناتها لم تُفحص بعد.',
    failed: 'تعذر آخر تحقق: {e}. هذا لا يعني أن بيانات المراجع صحيحة.',
    confirmTitle: 'ما الذي سيُرسل؟', confirmFile: 'الملف: {f} (الإصدار {v})',
    confirmWhat: 'يُرسل {n} معرّف DOI فقط إلى {s}. لا يُرسل عنوان البحث ولا أي نص من المخطوطة ولا بيانات المؤلفين.',
    confirmNoDoi: '{n} مرجعًا بلا DOI لن يُفحص. غياب الفحص لا يعني أن بياناتها صحيحة.',
    confirmLimit: 'يتحقق هذا الفحص من بيانات المرجع فقط. دعم المرجع للادعاء فحص منفصل.',
    confirmTime: 'يستغرق نحو ثانية لكل مرجع.',
    send: 'ابدأ التحقق', cancel: 'إلغاء',
  },
  en: {
    title: 'Reference data vs Crossref',
    sub: 'Requests the record of every reference carrying a DOI from Crossref and compares title, year and first author with the list entry. It verifies the reference entry only: a matching DOI and title does not prove the reference supports the sentence citing it.',
    external: 'External connection — only the DOI is sent; no manuscript text leaves the app',
    run: 'Verify reference data', rerun: 'Re-verify', running: 'Verifying… {i} of {n}',
    notRun: 'Not run yet for this run.',
    lastRun: 'Last check: {d} — source: {s} — retrieved: {r}',
    counts: 'Checked {c} of {t} references — without DOI: {nd} — no record: {nf} — unreachable: {un}',
    flagged: 'Findings: {n} (points to a different article: {diff} — needs a look: {part})',
    clean: 'Every checked reference matched its record.',
    noDoi: 'No reference carries a DOI, so there is nothing to verify externally.',
    allBlocked: 'No request to Crossref succeeded, so no reference was checked. This may be a network outage on your side, or a page environment that blocks external connections (the Claude preview does). This is a connection limitation, not a judgement on the references: their data has not been checked.',
    failed: 'Last check failed: {e}. This does not mean the reference data is correct.',
    confirmTitle: 'What will be sent?', confirmFile: 'File: {f} (version {v})',
    confirmWhat: 'Only {n} DOI(s) are sent to {s}. No manuscript title, no manuscript text, and no author details are sent.',
    confirmNoDoi: '{n} reference(s) without a DOI will not be checked. Not being checked does not mean their data is correct.',
    confirmLimit: 'This check verifies the reference entry only. Whether the reference supports the claim is a separate check.',
    confirmTime: 'It takes about one second per reference.',
    send: 'Start checking', cancel: 'Cancel',
  },
};
const C = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b)); return s; };

function confirmSend(prev) {
  return new Promise((resolve) => {
    const close = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'guide-overlay show', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'guide consent' },
        h('h2', {}, icon('shield', 22), ' ', C('confirmTitle')),
        h('ul', { class: 'small' },
          h('li', { dir: 'auto' }, C('confirmFile', { f: prev.fileName, v: prev.version })),
          h('li', {}, C('confirmWhat', { n: prev.withDoi, s: prev.source })),
          prev.withoutDoi > 0 && h('li', { class: 'strong' }, C('confirmNoDoi', { n: prev.withoutDoi })),
          h('li', {}, C('confirmLimit')),
          h('li', { class: 'muted' }, C('confirmTime')),
        ),
        h('div', { class: 'guide-actions' },
          h('button', { class: 'btn btn-primary', onclick: () => close(true) }, C('send')),
          h('button', { class: 'btn', onclick: () => close(false) }, C('cancel'))),
      ));
    document.body.appendChild(ov);
  });
}

const busy = { on: false, i: 0, n: 0 };

export function referenceCheckCard(p, run, rerender) {
  if (!['review', 'both'].includes(run.options.path)) return null;
  const rc = run.referenceCheck;
  const go = async () => {
    if (busy.on) return;
    const prev = await svc.referenceCheckPreview(p.id, run.id);
    if (!prev.withDoi) { toast(C('noDoi'), 'err'); return; }
    if (!(await confirmSend(prev))) return;
    busy.on = true; busy.i = 0; busy.n = prev.withDoi; rerender();
    try {
      const r = await svc.runReferenceCheckFor(p.id, run.id, { onProgress: (i, n) => { busy.i = i; busy.n = n; rerender(); } });
      toast(r.referenceCheck?.accepted ? C('flagged', { n: r.referenceCheck.accepted, diff: r.referenceCheck.summary.different, part: r.referenceCheck.summary.partial }) : C('clean'), 'ok');
    } catch (e) { toast(String(e.message || e), 'err'); }
    busy.on = false; rerender();
  };
  const sum = rc?.summary;
  return h('div', { class: 'card ctx-card' },
    h('div', { class: 'row between wrap' },
      h('div', {},
        h('h3', {}, icon('shield', 18), ' ', C('title')),
        h('div', { class: 'badge badge-safe' }, C('external')),
      ),
      h('button', { class: 'btn btn-accent', disabled: busy.on, onclick: go }, icon('play', 16), rc && !rc.failed ? C('rerun') : C('run')),
    ),
    h('p', { class: 'muted small' }, C('sub')),
    busy.on && h('div', { class: 'row gap' }, h('div', { class: 'spinner sm' }), h('span', { class: 'small' }, C('running', { i: busy.i, n: busy.n }))),
    !rc && !busy.on && h('div', { class: 'small muted' }, C('notRun')),
    rc?.failed && h('div', { class: 'alert alert-err small' }, C('failed', { e: rc.failed })),
    rc && !rc.failed && h('div', { class: 'small' },
      h('div', { class: 'muted' }, C('lastRun', { d: fmtDate(rc.at), s: rc.source || '—', r: rc.retrievedAt || '—' })),
      sum
        ? h('div', {}, C('counts', { c: sum.checked, t: sum.total, nd: sum.withoutDoi, nf: sum.notFound, un: sum.unreachable }))
        : h('div', { class: 'muted' }, C('noDoi')),
      sum && sum.checked > 0 && sum.unreachable === sum.checked && h('div', { class: 'alert alert-warn small' }, C('allBlocked')),
      sum && (rc.accepted
        ? h('div', {}, C('flagged', { n: rc.accepted, diff: sum.different, part: sum.partial }))
        : h('div', {}, C('clean'))),
    ),
  );
}
