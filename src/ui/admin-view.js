// صفحة الإدارة (#admin): لصاحب الموقع وحده برمز المدير. تعرض الحسابات وأرصدتها وسجل الإضافات والخصومات،
// وتضيف رصيدًا لأي إيميل (أو تصحّحه بالسالب). كل التغييرات تتم على الخادم ويُسجَّل كل منها في الدفتر.
import { h, clear, toast } from './dom.js';
import { getLang } from './i18n.js';
import { icon } from './icons.js';
import { adminUsers, adminGrant, adminCosts } from '../net/billing.js';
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
    costs: 'التكاليف (Claude وChatGPT)', costsIntro: 'تكلفة كل طلب ذكاء محسوبة من عدد التوكنز الذي يرجعه النموذج وبأسعار القائمة. الأرقام تقديرية قريبة من الفاتورة، والمرجع النهائي هو لوحة Claude Console ولوحة OpenAI. لا يُحفظ أي نص من المخطوطات.',
    today: 'صرف اليوم', month: 'صرف الشهر', budget: 'من حد {b}', avgProject: 'متوسط تكلفة المشروع', maxProject: 'أعلى مشروع: {m} · عدد المشاريع: {n}', allTime: 'منذ بداية التسجيل', since: 'منذ {d}', calls: '{n} طلب',
    warn80: 'صرف الشهر وصل {p}% من الحد الشهري ({b}). راجع Claude Console وارفع الحد قبل أن يتوقف الذكاء عند كل المستخدمين.', over: 'صرف الشهر تجاوز الحد المسجّل هنا ({b}). لو حد Claude Console نفس الرقم، سيتوقف الذكاء قريبًا.',
    noData: 'لا توجد طلبات مسجّلة بعد. التسجيل يبدأ من لحظة تحديث الخادم، وما قبلها يظهر في Claude Console فقط.',
    daily: 'الصرف اليومي (آخر 30 يومًا)', byKind: 'حسب نوع الفحص (هذا الشهر)', thKind: 'الفحص', thCalls: 'الطلبات', thCost: 'التكلفة',
    kinds: { contextual: 'التحليل السياقي والأرقام', translate: 'ترجمة الملاحظات', replies: 'صياغة الردود', citations: 'مطابقة المراجع للادعاءات', assistant: 'المساعد', academic: 'الصياغة الأكاديمية' },
    perUser: 'المدفوع مقابل المصروف لكل حساب', thPaid: 'دفع', thSpent: 'صُرف عليه', thDiff: 'الفرق', thLast: 'آخر طلب', owner: 'أنت (المالك)', freeCredit: 'رصيد مجاني',
    paidNote: '«دفع» = صافي المدفوع بالدولار بعد خصم المسترد وقبل رسوم Payhip وPayPal. الحسابات برصيد مجاني من الإدارة يظهر فرقها بالسالب، وهذا متوقع.',
    byModel: 'حسب النموذج (هذا الشهر)', thModel: 'النموذج',
    prov: 'مزودو الذكاء', provClaude: 'Claude (Anthropic)', provOpenai: 'ChatGPT (OpenAI)', on: 'مفعّل', off: 'غير مفعّل',
    provHint: 'Claude هو الأساسي. إذا تعطّل أو نفد رصيده، يكمل الخادم الطلب نفسه بـ ChatGPT تلقائيًا (إذا كان مفتاح OPENAI_API_KEY مضافًا في Cloudflare). اسم النموذج يظهر مع كل نتيجة.',
    routesNow: 'الفحوص التي تذهب لـ ChatGPT أولًا: {r}', routesNone: 'لا شيء (Claude أولًا للكل)',
    cmpTitle: 'مقارنة النماذج (لك وحدك)', cmpHint: 'اختر نموذجًا، ثم شغّل أي فحص من مشروعك. الطلبات من حسابك كمالك تذهب للنموذج المختار بلا تحويل احتياطي، لتقارن النتائج على نفس المخطوطة. المستخدمون لا يتأثرون.',
    cmpAuto: 'تلقائي (كما يرى المستخدمون)', cmpClaude: 'Claude فقط', cmpOpenai: 'ChatGPT فقط', cmpSaved: 'وضع المقارنة: {m}',
    budgetHint: 'الحد الشهري هنا {b}. لتغييره: متغير MONTHLY_BUDGET_USD في إعدادات الخادم على Cloudflare (نفس رقم حد Claude Console).',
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
    costs: 'Costs (Claude & ChatGPT)', costsIntro: 'Each AI request is priced from the token counts the model returns, at list prices. Figures are close estimates; Claude Console and the OpenAI dashboard are the final reference. No manuscript text is stored.',
    today: 'Spent today', month: 'Spent this month', budget: 'of {b} limit', avgProject: 'Average cost per project', maxProject: 'Highest: {m} · Projects: {n}', allTime: 'Since tracking began', since: 'since {d}', calls: '{n} requests',
    warn80: 'This month has reached {p}% of the monthly limit ({b}). Check Claude Console and raise the limit before AI stops for every user.', over: 'This month is over the limit recorded here ({b}). If Claude Console has the same limit, AI will stop soon.',
    noData: 'No requests recorded yet. Tracking starts when the proxy is updated; earlier usage appears only in Claude Console.',
    daily: 'Daily spend (last 30 days)', byKind: 'By check (this month)', thKind: 'Check', thCalls: 'Requests', thCost: 'Cost',
    kinds: { contextual: 'Contextual & numbers', translate: 'Finding translation', replies: 'Reply drafts', citations: 'Citation–claim match', assistant: 'Assistant', academic: 'Academic style' },
    perUser: 'Paid vs spent per account', thPaid: 'Paid', thSpent: 'Spent', thDiff: 'Difference', thLast: 'Last request', owner: 'You (owner)', freeCredit: 'free credit',
    paidNote: '“Paid” = net USD after refunds, before Payhip and PayPal fees. Accounts on free admin credit show a negative difference, as expected.',
    byModel: 'By model (this month)', thModel: 'Model',
    prov: 'AI providers', provClaude: 'Claude (Anthropic)', provOpenai: 'ChatGPT (OpenAI)', on: 'enabled', off: 'not enabled',
    provHint: 'Claude is primary. If it is down or out of credit, the proxy completes the same request with ChatGPT automatically (when OPENAI_API_KEY is set on Cloudflare). The model name is shown with every result.',
    routesNow: 'Checks that go to ChatGPT first: {r}', routesNone: 'none (Claude first for all)',
    cmpTitle: 'Compare models (you only)', cmpHint: 'Pick a model, then run any check in your project. Your owner requests go to that model with no fallback, so you can compare results on the same manuscript. Users are not affected.',
    cmpAuto: 'Automatic (as users see it)', cmpClaude: 'Claude only', cmpOpenai: 'ChatGPT only', cmpSaved: 'Compare mode: {m}',
    budgetHint: 'The monthly limit here is {b}. To change it: MONTHLY_BUDGET_USD in the proxy settings on Cloudflare (same as your Claude Console limit).',
    errors: { bad_email: 'Invalid email.', bad_amount: 'Amount must be a non-zero whole number (up to 1000).', would_go_negative: 'This correction would take the balance below zero.', admin_only: 'Wrong admin code.', bad_access_code: 'Wrong admin code.', billing_not_configured: 'The credits database (D1) is not bound to the proxy yet.', network: 'Could not reach the proxy.', not_found: 'The proxy needs an update to support credits.' },
  },
};
const A = (k, v) => { let s = S[getLang()][k] ?? S.ar[k]; if (v && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, b); return s; };
const errText = (e) => A('errors')[e?.code] || e?.code || 'error';
const ltr = (x) => `\u2066${x}\u2069`;
const usd = (micros, d = 2) => ltr(`$${(Number(micros || 0) / 1e6).toFixed(d)}`);
const usdC = (cents) => ltr(`$${(Number(cents || 0) / 100).toFixed(2)}`);
const fmtDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(getLang() === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { day: 'numeric', month: 'short' });

/** قسم التكاليف: يقرأ المجاميع من الخادم. عند خادم قديم يعرض رسالة التحديث بدل الأرقام. */
function costsCard(conn) {
  const box = h('div', {});
  const card = h('div', { class: 'card costs' }, h('div', { class: 'row gap wrap costs-head' }, h('h2', {}, A('costs')), h('button', { class: 'btn', onclick: () => load() }, A('refresh'))), h('p', { class: 'muted small' }, A('costsIntro')), box);
  const load = async () => {
    clear(box);
    let d;
    try { d = await adminCosts(conn); } catch (e) { box.append(h('div', { class: 'alert alert-err' }, errText(e))); return; }
    const b = `$${d.budgetUsd}`;
    const pct = d.budgetUsd > 0 ? Math.round((d.month.micros / 1e6 / d.budgetUsd) * 100) : 0;
    if (pct >= 100) box.append(h('div', { class: 'alert alert-err' }, A('over', { b: ltr(b) })));
    else if (pct >= 80) box.append(h('div', { class: 'alert alert-warn' }, A('warn80', { p: pct, b: ltr(b) })));
    const tile = (label, value, sub, extra) => h('div', { class: 'cost-tile' }, h('div', { class: 'muted small' }, label), h('div', { class: 'cost-val' }, value), sub ? h('div', { class: 'muted small' }, sub) : null, extra || null);
    const meter = h('div', { class: `cost-meter${pct >= 100 ? ' over' : pct >= 80 ? ' warn' : ''}`, role: 'progressbar', 'aria-valuenow': String(Math.min(pct, 100)), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { style: `width:${Math.min(pct, 100)}%` }));
    box.append(h('div', { class: 'cost-tiles' },
      tile(A('today'), usd(d.today.micros), A('calls', { n: d.today.calls })),
      tile(A('month'), usd(d.month.micros), `${A('budget', { b: ltr(b) })} · ${ltr(`${pct}%`)}`, meter),
      tile(A('avgProject'), d.projects.n ? usd(d.projects.avg, 3) : '—', d.projects.n ? A('maxProject', { m: usd(d.projects.max), n: d.projects.n }) : null),
      tile(A('allTime'), usd(d.all.micros), d.since ? A('since', { d: when(d.since) }) : null),
    ), h('p', { class: 'muted small' }, A('budgetHint', { b: ltr(b) })));
    if (d.providers) {
      const P = d.providers;
      const R = Object.entries(P.routes || {}).filter(([, v]) => v === 'openai').map(([k]) => (k === '*' ? '*' : A('kinds')[k] || k));
      const pill = (name, on, extra) => h('span', { class: `prov-pill ${on ? 'on' : ''}` }, name, ' · ', on ? A('on') : A('off'), extra ? h('span', { dir: 'ltr' }, ` (${extra})`) : null);
      const sel = h('select', { onchange: () => { try { localStorage.setItem('nabil-ai-settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('nabil-ai-settings') || '{}'), testProvider: sel.value })); } catch { /* */ } toast(A('cmpSaved', { m: sel.selectedOptions[0].textContent }), 'ok'); } },
        h('option', { value: '' }, A('cmpAuto')), h('option', { value: 'claude' }, A('cmpClaude')), P.openai ? h('option', { value: 'openai' }, A('cmpOpenai')) : null);
      sel.value = (() => { try { return JSON.parse(localStorage.getItem('nabil-ai-settings') || '{}').testProvider || ''; } catch { return ''; } })();
      box.append(h('h3', {}, A('prov')),
        h('div', { class: 'row gap wrap' }, pill(A('provClaude'), P.claude), pill(A('provOpenai'), P.openai, P.openai ? P.openaiModel : null)),
        h('p', { class: 'muted small' }, A('provHint'), ' ', A('routesNow', { r: R.length ? R.join('، ') : A('routesNone') })),
        h('div', { class: 'field cmp-box' }, h('label', { class: 'label' }, A('cmpTitle')), sel, h('div', { class: 'muted small' }, A('cmpHint'))));
    }
    if (!d.all.calls) { box.append(h('div', { class: 'alert alert-info' }, A('noData'))); return; }

    // الصرف اليومي: أعمدة أفقية بسيطة، كل يوم بقيمته مكتوبة
    const mx = Math.max(...d.daily.map((x) => x.micros || 0), 1);
    box.append(h('h3', {}, A('daily')), h('div', { class: 'cost-days' }, ...d.daily.slice().reverse().map((x) => h('div', { class: 'cost-day' },
      h('span', { class: 'cost-day-l' }, fmtDay(x.day)),
      h('span', { class: 'cost-bar' }, h('span', { style: `width:${Math.max(2, Math.round(((x.micros || 0) / mx) * 100))}%` })),
      h('span', { class: 'cost-day-v' }, usd(x.micros), ' ', h('span', { class: 'muted small' }, `(${x.calls})`))))));

    if (d.byKind.length) box.append(h('h3', {}, A('byKind')), h('table', { class: 'track-table' },
      h('thead', {}, h('tr', {}, h('th', {}, A('thKind')), h('th', {}, A('thCalls')), h('th', {}, A('thCost')))),
      h('tbody', {}, ...d.byKind.map((x) => h('tr', {}, h('td', {}, A('kinds')[x.kind] || x.kind), h('td', {}, String(x.calls)), h('td', {}, usd(x.micros, 3)))))));

    if ((d.byModel || []).length) box.append(h('h3', {}, A('byModel')), h('table', { class: 'track-table' },
      h('thead', {}, h('tr', {}, h('th', {}, A('thModel')), h('th', {}, A('thCalls')), h('th', {}, A('thCost')))),
      h('tbody', {}, ...d.byModel.map((x) => h('tr', {}, h('td', { dir: 'ltr' }, x.model || '—'), h('td', {}, String(x.calls)), h('td', {}, usd(x.micros, 3)))))));

    box.append(h('h3', {}, A('perUser')), h('table', { class: 'track-table' },
      h('thead', {}, h('tr', {}, h('th', {}, A('thEmail')), h('th', {}, A('thPaid')), h('th', {}, A('thSpent')), h('th', {}, A('thDiff')), h('th', {}, A('thCalls')), h('th', {}, A('thLast')))),
      h('tbody', {}, ...d.users.map((u) => {
        const owner = u.email === 'admin';
        const diff = u.paidCents * 10000 - u.micros; // بالميكرو
        return h('tr', {},
          h('td', owner ? {} : { dir: 'ltr' }, owner ? A('owner') : u.email),
          h('td', {}, owner ? '—' : u.paidCents ? usdC(u.paidCents) : h('span', { class: 'muted small' }, A('freeCredit'))),
          h('td', {}, usd(u.micros, 3)),
          h('td', { class: owner ? '' : diff < 0 ? 'neg' : 'pos' }, owner ? '—' : ltr(`${diff < 0 ? '−' : '+'}$${(Math.abs(diff) / 1e6).toFixed(2)}`)),
          h('td', {}, String(u.calls)), h('td', {}, when(u.last)));
      }))), h('p', { class: 'muted small' }, A('paidNote')));
  };
  load();
  return card;
}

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
    costsCard(conn),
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
