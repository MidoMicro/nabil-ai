// صفحة الإدارة (#admin): لصاحب الموقع وحده برمز المدير. تعرض الحسابات وأرصدتها وسجل الإضافات والخصومات،
// وتضيف رصيدًا لأي إيميل (أو تصحّحه بالسالب). كل التغييرات تتم على الخادم ويُسجَّل كل منها في الدفتر.
import { h, clear, toast } from './dom.js';
import { getLang } from './i18n.js';
import { icon } from './icons.js';
import { adminUsers, adminGrant } from '../net/billing.js';
import { getSettings } from './academic-view.js';

const S = {
  ar: {
    title: 'إدارة الرصيد', intro: 'هنا تضيف رصيد مخطوطات لأي إيميل وتراجع الاستهلاك. كل إضافة أو خصم يُسجَّل في الدفتر بتاريخه. الرصيد يُحسب على الخادم، ولا يمكن تعديله من متصفح المستخدم.',
    needCode: 'هذه الصفحة تحتاج رمز المدير. اكتبه في «الإعدادات» ← «إعدادات المدير» ثم احفظ.',
    grantTitle: 'إضافة رصيد', email: 'الإيميل', amount: 'عدد المخطوطات', amountHint: 'رقم موجب للإضافة، وسالب لتصحيح خطأ (لا ينزل الرصيد تحت الصفر).', note: 'ملاحظة (اختياري)', notePh: 'مثال: تجربة مغلقة', grant: 'أضف',
    granted: 'رصيد {e} الآن {n}.', search: 'بحث بالإيميل', refresh: 'تحديث',
    users: 'الحسابات', thEmail: 'الإيميل', thCredits: 'الرصيد', thActive: 'مشاريع برصيد مفتوح', thSeen: 'آخر دخول', none: 'لا توجد حسابات بعد.',
    ledger: 'الدفتر (آخر 100 حركة)', thWhen: 'التاريخ', thDelta: 'التغيير', thReason: 'السبب', thNote: 'ملاحظة',
    reasons: { admin_grant: 'إضافة من المدير', slot_open: 'فتح رصيد لمشروع', payhip_paid: 'شراء عبر Payhip', payhip_refund: 'استرداد عبر Payhip' },
    payments: 'المدفوعات (آخر 50)', thTxn: 'رقم العملية', thPrice: 'المبلغ', thStatus: 'الحالة', thItems: 'المنتجات',
    pst: { credited: 'أُضيف الرصيد', unknown_product: 'منتج غير معرَّف — لم يُضف رصيد، راجعه', partial_unknown: 'جزء من المنتجات غير معرَّف — راجعه', refunded: 'مستردة', partially_refunded: 'مستردة جزئيًا' },
    errors: { bad_email: 'الإيميل غير صحيح.', bad_amount: 'العدد يجب أن يكون رقمًا صحيحًا غير الصفر (حتى 1000).', would_go_negative: 'التصحيح سيجعل الرصيد أقل من صفر.', admin_only: 'رمز المدير غير صحيح.', bad_access_code: 'رمز المدير غير صحيح.', billing_not_configured: 'قاعدة الرصيد (D1) غير مربوطة بالخادم بعد.', network: 'تعذر الاتصال بالخادم.', not_found: 'الخادم يحتاج تحديثًا ليدعم الرصيد.' },
  },
  en: {
    title: 'Manage credits', intro: 'Add manuscript credits to any email and review usage. Every grant or deduction is logged with its date. Balances live on the server and cannot be changed from a user’s browser.',
    needCode: 'This page needs the admin code. Enter it in Settings → Admin settings and save.',
    grantTitle: 'Add credits', email: 'Email', amount: 'Manuscripts', amountHint: 'Positive to add, negative to correct a mistake (the balance never goes below zero).', note: 'Note (optional)', notePh: 'e.g. closed trial', grant: 'Add',
    granted: '{e} now has {n}.', search: 'Search by email', refresh: 'Refresh',
    users: 'Accounts', thEmail: 'Email', thCredits: 'Balance', thActive: 'Projects with open credit', thSeen: 'Last seen', none: 'No accounts yet.',
    ledger: 'Ledger (last 100 entries)', thWhen: 'Date', thDelta: 'Change', thReason: 'Reason', thNote: 'Note',
    reasons: { admin_grant: 'Admin grant', slot_open: 'Credit opened for a project', payhip_paid: 'Payhip purchase', payhip_refund: 'Payhip refund' },
    payments: 'Payments (last 50)', thTxn: 'Transaction', thPrice: 'Amount', thStatus: 'Status', thItems: 'Products',
    pst: { credited: 'Credits added', unknown_product: 'Unknown product — no credits added, review it', partial_unknown: 'Some products unknown — review it', refunded: 'Refunded', partially_refunded: 'Partially refunded' },
    errors: { bad_email: 'Invalid email.', bad_amount: 'Amount must be a non-zero whole number (up to 1000).', would_go_negative: 'This correction would take the balance below zero.', admin_only: 'Wrong admin code.', bad_access_code: 'Wrong admin code.', billing_not_configured: 'The credits database (D1) is not bound to the proxy yet.', network: 'Could not reach the proxy.', not_found: 'The proxy needs an update to support credits.' },
  },
};
const A = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, b); return s; };
const errText = (e) => A('errors')[e?.code] || e?.code || 'error';
const ltr = (x) => `\u2066${x}\u2069`;
const when = (iso) => (iso ? new Date(iso).toLocaleString(getLang() === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export function adminView() {
  const s = getSettings();
  const conn = { url: s.proxyUrl, accessCode: s.accessCode };
  if (!s.accessCode) return h('div', { class: 'card form' }, h('h1', {}, icon('gear', 24), ' ', A('title')), h('div', { class: 'alert alert-warn' }, A('needCode')));

  const list = h('div', {});
  const q = h('input', { dir: 'ltr', type: 'search', placeholder: A('search') });
  const load = async () => {
    clear(list);
    try {
      const d = await adminUsers(conn, q.value.trim());
      list.append(
        h('h2', {}, A('users')),
        d.users.length ? h('table', { class: 'track-table' },
          h('thead', {}, h('tr', {}, h('th', {}, A('thEmail')), h('th', {}, A('thCredits')), h('th', {}, A('thActive')), h('th', {}, A('thSeen')))),
          h('tbody', {}, ...d.users.map((u) => h('tr', {},
            h('td', { dir: 'ltr' }, h('button', { class: 'linkbtn', onclick: () => { email.value = u.email; amount.focus(); } }, u.email)),
            h('td', {}, String(u.credits)), h('td', {}, String(u.active_slots)), h('td', {}, when(u.last_seen || u.created_at)))))) : h('p', { class: 'muted' }, A('none')),
        (d.payments || []).length ? h('h2', {}, A('payments')) : null,
        (d.payments || []).length ? h('table', { class: 'track-table' },
          h('thead', {}, h('tr', {}, h('th', {}, A('thWhen')), h('th', {}, A('thEmail')), h('th', {}, A('thItems')), h('th', {}, A('thPrice')), h('th', {}, A('thCredits')), h('th', {}, A('thStatus')), h('th', {}, A('thTxn')))),
          h('tbody', {}, ...d.payments.map((x) => {
            let items = []; try { items = JSON.parse(x.items || '[]'); } catch { /* */ }
            return h('tr', {},
              h('td', {}, when(x.created_at)), h('td', { dir: 'ltr' }, x.email), h('td', {}, items.map((i) => `${i.name || i.key} ×${i.q || 1}`).join('، ')),
              h('td', {}, ltr(x.price != null ? `${(x.price / 100).toFixed(2)} ${x.currency || ''}` : '—')), h('td', {}, String(x.credits)),
              h('td', {}, A('pst')[x.status] || x.status), h('td', { dir: 'ltr' }, x.txn_id));
          }))) : null,
        h('h2', {}, A('ledger')),
        h('table', { class: 'track-table' },
          h('thead', {}, h('tr', {}, h('th', {}, A('thWhen')), h('th', {}, A('thEmail')), h('th', {}, A('thDelta')), h('th', {}, A('thReason')), h('th', {}, A('thNote')))),
          h('tbody', {}, ...d.ledger.map((x) => h('tr', {},
            h('td', {}, when(x.created_at)), h('td', { dir: 'ltr' }, x.email), h('td', {}, ltr(x.delta > 0 ? `+${x.delta}` : String(x.delta))),
            h('td', {}, A('reasons')[x.reason] || x.reason), h('td', {}, x.note || ''))))),
      );
    } catch (e) { list.append(h('div', { class: 'alert alert-err' }, errText(e))); }
  };

  const email = h('input', { dir: 'ltr', type: 'email', placeholder: 'name@university.edu' });
  const amount = h('input', { dir: 'ltr', type: 'number', step: '1', value: '1' });
  const note = h('input', { placeholder: A('notePh'), maxlength: '200' });
  const msg = h('div', {});
  const grant = async () => {
    clear(msg);
    try {
      const r = await adminGrant(conn, { email: email.value.trim(), amount: Number(amount.value), note: note.value });
      toast(A('granted', { e: ltr(r.email), n: r.credits }), 'ok');
      msg.append(h('div', { class: 'alert alert-ok small' }, A('granted', { e: ltr(r.email), n: r.credits })));
      load();
    } catch (e) { msg.append(h('div', { class: 'alert alert-err small' }, errText(e))); }
  };

  load();
  return h('div', { class: 'form' },
    h('h1', {}, icon('gear', 24), ' ', A('title')),
    h('p', { class: 'muted' }, A('intro')),
    h('div', { class: 'card' },
      h('h2', {}, A('grantTitle')),
      h('div', { class: 'field' }, h('label', { class: 'label' }, A('email')), email),
      h('div', { class: 'field' }, h('label', { class: 'label' }, A('amount')), amount, h('div', { class: 'muted small' }, A('amountHint'))),
      h('div', { class: 'field' }, h('label', { class: 'label' }, A('note')), note),
      h('button', { class: 'btn btn-primary', onclick: grant }, A('grant')),
      msg,
    ),
    h('div', { class: 'card' },
      h('div', { class: 'row gap wrap' }, q, h('button', { class: 'btn', onclick: load }, A('refresh'))),
      list,
    ),
  );
}
