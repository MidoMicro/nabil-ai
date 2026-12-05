// 7ب «تواصل معنا»: رسالة جاهزة لبرنامج البريد، بلا أي نص من المخطوطة.
import { describe, it, expect } from 'vitest';
import { supportMailto, CONTACT } from '../src/ui/support-view.js';
import fs from 'node:fs';

const decode = (u) => { const q = new URL(u.replace('mailto:', 'http://x/?to=').replace('?subject', '&subject')).searchParams; return { subject: q.get('subject'), body: q.get('body') }; };

describe('تواصل معنا', () => {
  it('الرابط إلى إيميل الموقع بموضوع ونص جاهزين', () => {
    const u = supportMailto({ lang: 'ar', version: '0.27.0', page: '#academic', account: { email: 'a@x.org' }, ua: 'TestUA' });
    expect(u.startsWith(`mailto:${CONTACT}?subject=`)).toBe(true);
    const { subject, body } = decode(u);
    expect(subject).toContain('Nabil AI');
    expect(body).toContain('a@x.org');
    expect(body).toContain('0.27.0');
    expect(body).toContain('#academic');
    expect(body).toContain('TestUA');
  });
  it('بدون حساب يذكر ذلك، وبالإنجليزية', () => {
    const { body } = decode(supportMailto({ lang: 'en', version: 'v', page: '', account: null, ua: '' }));
    expect(body).toContain('not signed in');
  });
  it('نفس الإيميل في صفحة الشروط، والمسار موصول في الواجهة', () => {
    expect(fs.readFileSync('src/ui/terms-view.js', 'utf8')).toContain(`'${CONTACT}'`);
    const main = fs.readFileSync('src/main.js', 'utf8');
    expect(main).toContain("name === 'support'");
    expect(main).toContain("href: '#support'");
  });
});
