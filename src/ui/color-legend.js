// دليل ألوان نسخة المراجعة على الشاشة. مصدر الألوان واحد (docx-edit.js) فلا تفترق
// الشاشة عن الملف. يظهر أينما نتحدث عن نسخة المراجعة أو نعرض زر إنتاجها.
import { h } from './dom.js';
import { getLang } from './i18n.js';
import { REVIEW_COLORS } from '../editor/docx-edit.js';

const T = {
  ar: {
    title: 'ألوان نسخة المراجعة',
    changed: 'نص أُضيف أو عُدِّل',
    deleted: 'نص حُذف',
    author: 'موضع يحتاج قرارك — لم يُعدَّل تلقائيًا',
    note: 'الدليل نفسه مكتوب في أول نسخة المراجعة. النسخة النظيفة بلا تلوين. هذا تلوين للنص وليس «تتبّع التغييرات» في Word.',
  },
  en: {
    title: 'Review copy colours',
    changed: 'text added or changed',
    deleted: 'text removed',
    author: 'a place that needs your decision — not changed automatically',
    note: 'The same guide is written at the top of the review copy. The clean copy has no colouring. This is text colouring, not Word Track Changes.',
  },
};

export function colorLegend() {
  const L = T[getLang()] || T.ar;
  const row = (color, label, strike) => h('li', {},
    h('span', { class: 'swatch', style: `background:#${color}` , 'aria-hidden': 'true' }),
    h('span', { style: `color:#${color}${strike ? ';text-decoration:line-through' : ''}` }, label));
  return h('div', { class: 'legend' },
    h('div', { class: 'label' }, L.title),
    h('ul', { class: 'legend-list' },
      row(REVIEW_COLORS.changed, L.changed, false),
      row(REVIEW_COLORS.deleted, L.deleted, true),
      row(REVIEW_COLORS.authorDecision, L.author, false),
    ),
    h('p', { class: 'muted small' }, L.note),
  );
}
