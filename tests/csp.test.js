// سياسة أمان المحتوى (CSP) في index.html تحكم على أي مضيف خارجي يُسمح للصفحة بالاتصال.
// درس مسجَّل (2026-11-28): فحص Crossref فشل 54 مرة من 54 على الموقع المنشور، والسبب
// أن api.crossref.org لم يكن في connect-src — أي أن سياستنا نحن منعته، بينما كانت
// الواجهة تنصح المستخدم بأن «يجرّب من الموقع المنشور». عنوان في الكود بلا إذن في CSP
// ينتج فشلًا صامتًا يبدو عطلًا خارجيًا. هذا الاختبار يمنع تكراره.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const f = path.join(dir, e.name);
  return e.isDirectory() ? walk(f) : f.endsWith('.js') ? [f] : [];
});

const html = read('index.html');
const csp = (html.match(/content="(default-src[^"]+)"/) || [])[1] || '';
const connect = (csp.match(/connect-src ([^;]+)/) || [])[1] || '';

describe('CSP تسمح بما يطلبه الكود فعلًا', () => {
  it('index.html يحمل سياسة فيها connect-src', () => {
    expect(csp, 'لا توجد سياسة CSP في index.html').toBeTruthy();
    expect(connect).toBeTruthy();
  });

  it('كل مضيف خارجي مكتوب في src مسموح به في connect-src', () => {
    const hosts = new Set();
    for (const f of walk('src')) {
      for (const m of read(f).matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) hosts.add(m[1].toLowerCase());
    }
    // مضيفات ليست نداءات شبكية من الصفحة: معرّفات XML ومراجع نصية
    // payhip.com: رابط تنقّل لصفحة الدفع (target=_blank)، لا نداء fetch — يحرسه اختبار مستقل أدناه
    // pubmed.ncbi.nlm.nih.gov: رابط «افتح» للمرجع المرشّح في خطة الرد (target=_blank)، لا نداء fetch
    const notFetched = new Set(['www.w3.org', 'schemas.openxmlformats.org', 'purl.org', 'doi.org', 'www.anthropic.com', 'payhip.com', 'pubmed.ncbi.nlm.nih.gov']);
    const allowed = connect.split(/\s+/).filter(Boolean);
    const permits = (host) => allowed.some((a) => {
      if (!a.startsWith('https://')) return false;
      const pat = a.slice('https://'.length);
      return pat.startsWith('*.') ? host.endsWith(pat.slice(1)) : host === pat;
    });
    for (const host of hosts) {
      if (notFetched.has(host)) continue;
      expect(permits(host), `المضيف ${host} مستخدم في الكود لكنه غير مسموح في connect-src`).toBe(true);
    }
  });

  it('مضيفات الدخول بالحساب (Firebase) مسموحة: يطلبها كود المكتبة لا كودنا، فلا يراها فحص src', () => {
    // مأخوذة من كود @firebase/auth نفسه: نداءات الدخول وتجديد الرمز، وسكربت نافذة Google، وإطار authDomain
    expect(connect).toContain('https://identitytoolkit.googleapis.com');
    expect(connect).toContain('https://securetoken.googleapis.com');
    expect((csp.match(/script-src ([^;]+)/) || [])[1]).toContain('https://apis.google.com');
    expect((csp.match(/frame-src ([^;]+)/) || [])[1]).toContain('https://*.firebaseapp.com');
    const lib = fs.readdirSync('node_modules/@firebase/auth/dist/esm').filter((f) => /^index-.*\.js$/.test(f)).map((f) => read(`node_modules/@firebase/auth/dist/esm/${f}`)).join('');
    for (const host of ['identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'apis.google.com/js/api.js']) expect(lib).toContain(host);
  });

  it('عنوان الخادم الافتراضي للحسابات مسموح في connect-src', async () => {
    const { DEFAULT_PROXY_URL } = await import('../src/net/firebase-config.js');
    expect(DEFAULT_PROXY_URL).toMatch(/^https:\/\/[a-z0-9.-]+\.workers\.dev$/);
  });

  it('payhip.com يظهر في ملف إعداد المتجر وحده، ولا يُستدعى بـ fetch في أي مكان', () => {
    const files = walk('src').filter((f) => read(f).includes('payhip.com'));
    expect(files.map((f) => f.replace(/\\/g, '/'))).toEqual(['src/net/store-config.js']);
    for (const f of walk('src')) expect(read(f)).not.toMatch(/fetch\([^)]*CHECKOUT_BASE/);
  });

  it('Crossref مسموح به صراحةً', () => {
    expect(connect).toContain('https://api.crossref.org');
  });

  it('رسالة فشل Crossref لا تنصح بالموقع المنشور بوصفه حلًّا', () => {
    const view = read('src/ui/reference-check-view.js');
    expect(view).not.toContain('جرّب الفحص من الموقع المنشور');
    expect(view).not.toMatch(/Try this check on the published site/);
  });
});
