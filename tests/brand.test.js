// الهوية البصرية المعتمدة (claude/05). الاختبارات تمنع انحراف الواجهة عن الهوية،
// وتمنع إدخال طلب خارجي للخطوط يكشف عنوان المستخدم ويخالف صفحة الخصوصية.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');
const css = read('src/styles.css');
const brand = read('src/ui/brand.js');
const html = read('index.html');

const NAVY = '#0F2E44'; const BLUE = '#1F5F8B'; const AMBER = '#E8A33D';

describe('ألوان الهوية', () => {
  it('متغيرات CSS تحمل ألوان الهوية الثلاثة', () => {
    expect(css).toContain(`--navy: ${NAVY}`);
    expect(css).toContain(`--amber: ${AMBER}`);
    expect(css).toContain(`--primary: ${BLUE}`);
  });

  it('ألوان نسخة المراجعة منفصلة ولم تتغير', async () => {
    const { REVIEW_COLORS } = await import('../src/editor/docx-edit.js');
    expect(REVIEW_COLORS).toEqual({ changed: 'C00000', deleted: '1F7A1F', authorDecision: '1F5F8B' });
  });

  it('الشعار: فقاعتان وسطرا التعليق وعلامة صح كهرمانية على الفاتح', () => {
    for (const d of ['M26 18H64', 'M28 34H60M28 46H50', 'M58 50H96', 'M64 72L73 81L90 62']) expect(brand).toContain(d);
    expect(brand).toContain(AMBER);
    expect(brand).toContain(NAVY);
  });
});

describe('الخطوط محلية لا خارجية', () => {
  it('لا استدعاء لأي خدمة خطوط أو CDN في المصدر أو الصفحة', () => {
    const bad = /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs|typekit|fontawesome/i;
    expect(css).not.toMatch(bad);
    expect(html).not.toMatch(bad);
    for (const f of fs.readdirSync('src/ui')) if (f.endsWith('.js')) expect(read(`src/ui/${f}`), f).not.toMatch(bad);
  });

  it('ملفات الخطوط موجودة فعلًا ومشار إليها بمسار محلي', () => {
    const refs = [...css.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const f of refs) expect(fs.existsSync(path.resolve('public/fonts', f)), f).toBe(true);
    expect(css).toContain('"Plex Arabic"');
  });

  it('سياسة الأمان لا تسمح بخطوط من شبكة خارجية', () => {
    const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).not.toMatch(/font-src[^;]*https:\/\/(?!\*\.workers)/);
  });
});

describe('الأيقونات', () => {
  it('الصفحة تشير إلى أيقونات موجودة، والأيقونة بخلفية كحلي', () => {
    for (const f of ['favicon.ico', 'icon.svg', 'icon-180.png', 'manifest.webmanifest']) {
      expect(html).toContain(`./${f}`);
      expect(fs.existsSync(path.resolve('public', f)), f).toBe(true);
    }
    expect(read('public/icon.svg')).toContain(NAVY);
    expect(html).toContain(`content="${NAVY}"`);
  });

  it('بيان التطبيق عربي RTL وبألوان الهوية ويشير إلى أيقوناته', () => {
    const m = JSON.parse(read('public/manifest.webmanifest'));
    expect(m.dir).toBe('rtl');
    expect(m.lang).toBe('ar');
    expect(m.theme_color).toBe(NAVY);
    for (const i of m.icons) expect(fs.existsSync(path.resolve('public', i.src)), i.src).toBe(true);
  });
});
