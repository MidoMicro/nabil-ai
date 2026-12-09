// الهوية البصرية المعتمدة (claude/05). الاختبارات تمنع انحراف الواجهة عن الهوية،
// وتمنع إدخال طلب خارجي للخطوط يكشف عنوان المستخدم ويخالف صفحة الخصوصية.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');
const css = read('src/styles.css');
const brand = read('src/ui/brand.js');
const html = read('index.html');

// 0.30.0: عائلة «اعرف أون» — الأسماء القديمة للمتغيرات باقية (navy = الأخضر الغامق، amber = الليموني)
const NAVY = '#17392B'; const BLUE = '#22573F'; const AMBER = '#D4EC7A';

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

  it('الشعار: فقاعتان وسطرا التعليق وعلامة صح ليمونية على الفاتح', () => {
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
  it('الصفحة تشير إلى أيقونات موجودة، والأيقونة بخلفية خضراء غامقة', () => {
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

describe('وضوح الخط (0.30.0)', () => {
  it('حجم الخط الأساسي 17px ولا خط أصغر من .82rem (≈14px)', () => {
    expect(css).toMatch(/html, body \{[^}]*font-size: 17px/);
    for (const m of css.matchAll(/font(?:-size)?: (?:\d{3} )?(0?\.\d+)rem/g)) expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(0.82);
  });
  it('«مطابق» بلون مختلف عن لون الهوية الأساسي', () => {
    const ok = css.match(/--ok: (#[0-9A-Fa-f]{6})/)[1];
    expect(ok.toLowerCase()).not.toBe(BLUE.toLowerCase());
  });
});
