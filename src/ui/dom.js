import { t } from './i18n.js';
// مساعد DOM آمن: كل النصوص تُدرج عبر textContent، ولا يُستخدم innerHTML مع أي محتوى من الملفات.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

/** تنزيل ملف: داخل معاينة Claude عبر قدرة downloads، وفي المتصفح العادي عبر رابط تنزيل. */
export async function download(blob, filename) {
  if (globalThis.claude?.use) {
    try {
      const dl = await globalThis.claude.use('downloads');
      if (dl) {
        try { await dl.save({ filename, data: blob }); } catch (e) { if (e?.code !== 'declined') toast(t('downloadFailed'), 'err'); }
        return;
      }
    } catch { /* نكمل بالطريقة العادية */ }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, style: 'display:none' });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

export function toast(msg, kind = 'info') {
  const host = document.getElementById('toasts');
  const t = h('div', { class: `toast toast-${kind}`, role: 'status' }, msg);
  host.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 4200);
}

export const fmtDate = (iso) => new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' });
export const fmtBytes = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
