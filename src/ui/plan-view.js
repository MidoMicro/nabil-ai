// شاشة «خطة التعديل» ونتيجة التجهيز (المرحلة 3).
import { h, toast, download } from './dom.js';
import { getLang, tx, fmtDate } from './i18n.js';
import { icon } from './icons.js';
import * as svc from './service.js';
import { STATUS, PRIORITY, PATHS } from '../engine/model.js';
import { inputValid, numbersChanged, certaintyChanged } from '../editor/plan.js';
import { suggestForSentence, academicText, errorText } from './academic-view.js';

const S = {
  ar: {
    title: 'خطة التعديل', intro: 'راجع كل بند واختر: موافقة، أو رفض، أو تأجيل. لن يُطبَّق أي تعديل دون موافقتك، ولن يُملأ أي نقص بقيمة افتراضية. البنود المؤجلة أو اليدوية تُعلَّم بالأصفر في نسخة المراجعة.',
    basedOn: 'مبنية على فحص {date} — المخطوطة الإصدار {v}', back: 'رجوع إلى النتائج', build: 'إنشاء النسخ المعدّلة',
    building: 'جارٍ تطبيق التعديلات وإنشاء النسخ وإعادة الفحص على جهازك…',
    counts: { pending: 'لم يُحسم', approved: 'موافقة', rejected: 'رفض', deferred: 'تأجيل' },
    approve: 'موافقة', reject: 'رفض', defer: 'تأجيل', needInput: 'أكمل المطلوب أعلاه لتفعيل الموافقة.',
    current: 'النص الحالي', proposal: 'المقترح', source: 'مصدر الطلب', impact: 'الأثر', authorData: 'المطلوب منك',
    kinds: { keywords: 'الكلمات المفتاحية', ratio: 'رقم علمي', caption: 'تسمية', declaration: 'إقرار', text: 'صياغة', manual: 'معالجة يدوية' },
    kwPick: 'اختر الكلمات التي تبقى ({n} مختارة، المسموح: {lim})',
    ratioQ: 'أي القيمتين صحيحة وفق بياناتك الأصلية؟', ratioTable: 'قيمة الجدول صحيحة ({v}) — عدّل الملخص', ratioAbs: 'قيمة الملخص صحيحة ({v}) — عدّل الجدول', ratioCustom: 'قيمة أخرى — عدّل الموضعين إلى:',
    ratioWarn: 'هذا تغيير في رقم علمي. تأكد من البيانات الأصلية قبل الموافقة.',
    captionHint: 'اكتب نص التسمية كما تريده. سيُضاف بعد آخر تسمية موجودة.', declHint: 'اكتب نص الإقرار كما يعتمده المؤلفون. البرنامج لا يكتبه نيابة عنك.',
    textHint: 'عدّل الجملة كما تريد. التعديل يستبدل هذه الجملة فقط.', numWarn: 'تنبيه: الأرقام في صياغتك تختلف عن الأصل.', certWarn: 'تنبيه: درجة اليقين تغيرت (مثل «قد» أو «ارتبط»).',
    manualHint: 'هذا البند يحتاج معالجتك في Word. «موافقة» أو «تأجيل» يضع علامة صفراء في موضعه بنسخة المراجعة.',
    noItems: 'لا توجد بنود تحتاج تعديلًا في هذا الفحص.', needRun: 'شغّل الفحص أولًا (مراجعة أو مطابقة) ثم افتح خطة التعديل.',
    stale: 'هذه الخطة مبنية على فحص قديم. افتح أحدث فحص لتكون الخطة على آخر إصدار.',
    resultTitle: 'تم إنشاء النسخ', resultIntro: 'أُضيفت النسخة النظيفة كإصدار جديد للمخطوطة، وشُغّل الفحص عليها تلقائيًا.',
    dlClean: 'النسخة النظيفة', dlReview: 'نسخة المراجعة (ملوّنة)', dlLog: 'سجل التغييرات',
    verify: 'التحقق من سلامة النسخة', verifyPass: 'كل ما لم تعتمد تغييره بقي كما هو.', verifyFail: 'ظهر اختلاف غير متوقع؛ راجع التفاصيل قبل استخدام النسخة.',
    resolved: 'ملاحظات حُلّت', remaining: 'ما زالت قائمة', introduced: 'ملاحظات جديدة ظهرت', openNewRun: 'عرض فحص النسخة الجديدة',
    applied: 'طُبّق', notApplied: 'لم يُطبّق', failed: 'تعذر التطبيق', reasons: { not_found: 'النص الأصلي غير موجود في الموضع', ambiguous: 'النص مكرر في الموضع؛ أوقف التطبيق احتياطًا', unit_not_found: 'الموضع غير موجود' },
    notTrack: 'نسخة المراجعة تلوين للنص (أحمر للجديد، رمادي مشطوب للمحذوف، أصفر لقرارك) وليست «تتبّع تغييرات» Word.',
    history: 'نسخ سابقة جُهّزت', openPlan: 'تجهيز المخطوطة (خطة التعديل)',
  },
  en: {
    title: 'Edit plan', intro: 'Review each item and choose: approve, reject or defer. Nothing is applied without your approval, and no gap is filled with a default value. Deferred or manual items are highlighted yellow in the review copy.',
    basedOn: 'Based on the run of {date} — manuscript version {v}', back: 'Back to results', build: 'Create edited versions',
    building: 'Applying edits, creating versions and re-running checks on your device…',
    counts: { pending: 'Undecided', approved: 'Approved', rejected: 'Rejected', deferred: 'Deferred' },
    approve: 'Approve', reject: 'Reject', defer: 'Defer', needInput: 'Complete the input above to enable approval.',
    current: 'Current text', proposal: 'Proposal', source: 'Requested by', impact: 'Impact', authorData: 'Needed from you',
    kinds: { keywords: 'Keywords', ratio: 'Scientific number', caption: 'Caption', declaration: 'Statement', text: 'Wording', manual: 'Manual' },
    kwPick: 'Choose the keywords to keep ({n} selected, allowed: {lim})',
    ratioQ: 'Which value is correct according to your source data?', ratioTable: 'Table value is correct ({v}) — fix the abstract', ratioAbs: 'Abstract value is correct ({v}) — fix the table', ratioCustom: 'Another value — set both places to:',
    ratioWarn: 'This changes a scientific number. Check the source data before approving.',
    captionHint: 'Type the caption text. It will be added after the last existing caption.', declHint: 'Type the statement as approved by the authors. The app never writes it for you.',
    textHint: 'Edit the sentence as you wish. Only this sentence is replaced.', numWarn: 'Warning: numbers in your wording differ from the original.', certWarn: 'Warning: the level of certainty changed (e.g. “may”, “associated”).',
    manualHint: 'This item needs your handling in Word. “Approve” or “Defer” puts a yellow mark at its location in the review copy.',
    noItems: 'No items need editing in this run.', needRun: 'Run the checks first (review or compliance), then open the edit plan.',
    stale: 'This plan is based on an older run. Open the latest run so the plan uses the latest version.',
    resultTitle: 'Versions created', resultIntro: 'The clean copy was added as a new manuscript version and checked automatically.',
    dlClean: 'Clean copy', dlReview: 'Review copy (coloured)', dlLog: 'Change log',
    verify: 'Integrity check', verifyPass: 'Everything you did not approve stayed unchanged.', verifyFail: 'An unexpected difference appeared; review the details before using this version.',
    resolved: 'Findings resolved', remaining: 'Still open', introduced: 'New findings', openNewRun: 'View the new version’s results',
    applied: 'Applied', notApplied: 'Not applied', failed: 'Could not apply', reasons: { not_found: 'Original text not found at the location', ambiguous: 'Text repeated at the location; stopped as a precaution', unit_not_found: 'Location not found' },
    notTrack: 'The review copy is text colouring (red = new, struck gray = removed, yellow = your decision), not Word Track Changes.',
    history: 'Previously prepared versions', openPlan: 'Prepare manuscript (edit plan)',
  },
};
export const P = (k, vars) => {
  let s = S[getLang()][k] ?? S.ar[k];
  if (vars && typeof s === 'string') for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, b);
  return s;
};

/** شاشة الخطة. ctx = { rerender, onBack, onPrepared(newRunId) } */
export function planView(p, run, latestRunId, ctx) {
  const items = svc.planFor(run);
  const decisions = svc.planDecisions(p, run.id);
  const dec = (k) => decisions[k] || { decision: 'pending', input: {} };
  const counts = { pending: 0, approved: 0, rejected: 0, deferred: 0 };
  for (const it of items) counts[dec(it.key).decision]++;
  const save = async (key, patch, rerender = true) => { await svc.setPlanDecision(p.id, run.id, key, patch); if (rerender) ctx.rerender(); };

  const header = h('div', { class: 'card plan-head' },
    h('div', { class: 'row between wrap' },
      h('div', {},
        h('h2', {}, icon('report', 20), ' ', P('title')),
        h('div', { class: 'muted small' }, P('basedOn', { date: fmtDate(run.createdAt), v: run.fileVersions.manuscript })),
      ),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn btn-ghost', onclick: ctx.onBack }, P('back')),
        items.length > 0 && h('button', { class: 'btn btn-primary', onclick: () => ctx.onBuild() }, icon('play', 16), P('build')),
      ),
    ),
    h('p', { class: 'muted' }, P('intro')),
    run.id !== latestRunId && h('div', { class: 'alert alert-warn small' }, P('stale')),
    h('div', { class: 'chips' }, Object.entries(counts).filter(([, n]) => n).map(([k, n]) => h('span', { class: `chip dec-${k}` }, `${P('counts')[k]}: ${n}`))),
    h('div', { class: 'muted small' }, P('notTrack')),
  );
  if (!items.length) return [header, h('div', { class: 'empty' }, P('noItems'))];

  return [header, h('div', { class: 'plan-items' }, items.map((it, i) => planItem(it, i, dec(it.key), save)))];
}

function planItem(it, i, d, save) {
  const input = { ...(d.input || {}) };
  const k = it.kind;
  const f = it.fix || {};
  if (k === 'keywords' && !input.keep) { input.keep = f.items.slice(0, f.max ?? f.items.length); save(it.key, { input: { keep: input.keep } }, false); }
  const valid = inputValid(it, input);
  const controls = [];

  if (k === 'keywords') {
    const keep = input.keep;
    controls.push(h('div', { class: 'label' }, P('kwPick', { n: keep.length, lim: f.min != null && f.max != null ? `${f.min}–${f.max}` : f.max != null ? `≤ ${f.max}` : `≥ ${f.min}` })),
      h('div', { class: 'kw-grid' }, f.items.map((w) => h('label', { class: `kw ${keep.includes(w) ? 'on' : ''}` },
        h('input', { type: 'checkbox', checked: keep.includes(w), onchange: (e) => {
          const next = e.target.checked ? f.items.filter((x) => keep.includes(x) || x === w) : keep.filter((x) => x !== w);
          save(it.key, { input: { keep: next } });
        } }), h('span', { dir: 'auto' }, w)))));
  } else if (k === 'ratio') {
    const opt = (val, label) => h('label', { class: 'path' }, h('input', { type: 'radio', name: `r-${it.key}`, checked: input.choice === val, onchange: () => save(it.key, { input: { choice: val } }) }), h('span', { dir: 'auto' }, label));
    controls.push(h('div', { class: 'label' }, P('ratioQ')),
      h('div', { class: 'paths' }, opt('table', P('ratioTable', { v: f.table.text })), opt('abstract', P('ratioAbs', { v: f.abstract.text })), opt('custom', P('ratioCustom'))),
      input.choice === 'custom' && h('input', { dir: 'ltr', value: input.custom || '', placeholder: f.table.text, onchange: (e) => save(it.key, { input: { custom: e.target.value } }) }),
      h('div', { class: 'alert alert-warn small' }, P('ratioWarn')));
  } else if (k === 'caption') {
    controls.push(h('div', { class: 'label' }, P('captionHint')),
      h('div', { class: 'cap-row' }, h('span', { class: 'cap-pre', dir: 'ltr' }, `${f.kind === 'table' ? 'Table' : 'Figure'} ${f.num}.`), h('input', { dir: 'auto', value: input.text || '', onchange: (e) => save(it.key, { input: { text: e.target.value } }) })));
  } else if (k === 'declaration') {
    controls.push(h('div', { class: 'label' }, P('declHint')), h('textarea', { dir: 'auto', value: input.text || '', onchange: (e) => save(it.key, { input: { text: e.target.value } }) }));
  } else if (k === 'text') {
    const val = input.text ?? f.text;
    controls.push(h('div', { class: 'label' }, P('textHint')), h('textarea', { dir: 'auto', value: val, onchange: (e) => save(it.key, { input: { text: e.target.value } }) }),
      h('button', { class: 'btn btn-sm btn-accent', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try {
          const r = await suggestForSentence(f.text);
          if (r) { if (r.blocked) toast(academicText('suggestBlocked'), 'err'); else await save(it.key, { input: { text: r.text } }); }
        } catch (err) { toast(errorText(err), 'err'); }
        b.disabled = false;
      } }, icon('sparkle', 14), academicText('suggest')));
    if (input.text && numbersChanged(f.text, input.text)) controls.push(h('div', { class: 'alert alert-warn small' }, P('numWarn')));
    if (input.text && certaintyChanged(f.text, input.text)) controls.push(h('div', { class: 'alert alert-warn small' }, P('certWarn')));
  } else controls.push(h('div', { class: 'muted small' }, P('manualHint')));

  const btn = (val, label, disabled) => h('button', { class: `seg ${d.decision === val ? 'on' : ''} seg-${val}`, disabled, onclick: () => save(it.key, { decision: d.decision === val ? 'pending' : val }) }, label);
  return h('article', { class: `plan-item dec-${d.decision}` },
    h('div', { class: 'row between wrap' },
      h('div', { class: 'row gap wrap' },
        h('span', { class: 'plan-num' }, String(i + 1)),
        h('span', { class: 'chip kind' }, P('kinds')[k]),
        h('span', { class: `chip st-${it.status}` }, tx(STATUS[it.status])),
        h('span', { class: `chip pr-${it.priority}` }, tx(PRIORITY[it.priority])),
      ),
      h('div', { class: 'segs' }, btn('approved', P('approve'), !valid && k !== 'manual'), btn('rejected', P('reject')), btn('deferred', P('defer'))),
    ),
    h('h3', {}, tx(it.title)),
    h('div', { class: 'plan-grid' },
      h('div', {},
        it.current && h('div', { class: 'kv' }, h('div', { class: 'label' }, P('current')), h('blockquote', { dir: 'auto' }, it.current.text), h('div', { class: 'muted small' }, tx(it.current.label))),
        it.proposal && h('div', { class: 'kv' }, h('div', { class: 'label' }, P('proposal')), h('div', {}, tx(it.proposal))),
        h('div', { class: 'kv' }, h('div', { class: 'label' }, P('source')), h('div', { class: 'small' }, `${tx(PATHS[it.path])} · ${tx(it.category)}`, it.requirement?.text && h('q', { dir: 'auto' }, it.requirement.text))),
        h('div', { class: 'kv' }, h('div', { class: 'label' }, P('impact')), h('div', { class: 'small' }, tx(it.impact))),
      ),
      h('div', { class: 'plan-input' }, controls, !valid && k !== 'manual' && h('div', { class: 'muted small' }, P('needInput'))),
    ),
  );
}

/** نتيجة التجهيز مع التنزيلات والتحقق. */
export function preparedView(p, prep, ctx) {
  const dl = async (getter) => { const f = await getter(); if (f) await download(f.blob, f.name); };
  const keyTitle = (k) => prep.rows.find((r) => r.key === k)?.title;
  const list = (label, keys, cls) => keys.length > 0 && h('div', { class: `kv ${cls}` }, h('div', { class: 'label' }, `${label} (${keys.length})`), h('ul', { class: 'limits' }, keys.map((k) => h('li', {}, keyTitle(k) ? tx(keyTitle(k)) : k))));
  return h('div', { class: 'card prepared' },
    h('div', { class: 'row between wrap' },
      h('h2', {}, '✅ ', P('resultTitle'), ` — v${prep.newVersion}`),
      h('span', { class: 'muted small' }, fmtDate(prep.createdAt)),
    ),
    h('p', { class: 'muted' }, P('resultIntro')),
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn btn-primary', onclick: () => dl(() => svc.manuscriptBlob(p, prep.newVersion)) }, icon('report', 16), P('dlClean')),
      h('button', { class: 'btn', onclick: () => dl(() => svc.fileBlob(prep.reviewFileId)) }, icon('report', 16), P('dlReview')),
      h('button', { class: 'btn', onclick: () => dl(() => svc.fileBlob(prep.logFileId)) }, icon('report', 16), P('dlLog')),
      h('button', { class: 'btn btn-ghost', onclick: () => ctx.openRun(prep.newRunId) }, P('openNewRun')),
    ),
    h('div', { class: `alert ${prep.verification.pass ? 'alert-ok' : 'alert-err'}` },
      h('strong', {}, `${P('verify')}: `), prep.verification.pass ? P('verifyPass') : P('verifyFail'),
      h('ul', { class: 'limits' }, prep.verification.checks.map((c) => h('li', {}, `${c.pass ? '✓' : '✗'} ${c[getLang()]}${c.detail ? ' — ' + JSON.stringify(c.detail) : ''}`))),
    ),
    h('div', { class: 'cols' },
      list(P('resolved'), prep.resolved, 'ok'),
      list(P('remaining'), prep.remaining, ''),
    ),
    list(P('introduced'), prep.introduced, 'warn'),
    h('table', { class: 'tbl' }, h('tbody', {}, prep.rows.map((r) => h('tr', {},
      h('td', {}, tx(r.title)), h('td', {}, P('counts')[r.decision]),
      h('td', { class: r.applied ? 'cs cs-done' : r.failedReason ? 'cs cs-failed' : 'muted' }, r.applied ? P('applied') : r.failedReason ? `${P('failed')} — ${P('reasons')[r.failedReason] || r.failedReason}` : P('notApplied')))))),
  );
}

export async function buildVersions(p, run) {
  return svc.prepareFromPlan(p.id, run.id, getLang());
}
export { toast };
