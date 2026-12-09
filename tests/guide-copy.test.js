// 0.30.1: شاشة «كيف يعمل» — أربع خطوات، ولا عبارة توحي بأن لا شيء يُرسل أبدًا (فحوص الذكاء ترسل الجزء اللازم بعد الموافقة).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const f = path.join(dir, e.name); return e.isDirectory() ? walk(f) : f.endsWith('.js') ? [f] : []; });
const main = fs.readFileSync('src/main.js', 'utf8');

describe('شاشة كيف يعمل', () => {
  it('أربع خطوات بالعربية والإنجليزية', async () => {
    globalThis.document ??= { documentElement: {}, title: '' }; // i18n يضبط اتجاه الصفحة
    const { t, setLang } = await import('../src/ui/i18n.js');
    for (const l of ['ar', 'en']) { setLang(l); expect(t('steps')).toHaveLength(4); }
  });
  it('لا تظهر عند فتح الرابط، وتظهر مرة واحدة عند أول مشروع جديد', () => {
    expect(main).not.toMatch(/route\(\)\.then\(\(\) => \{ if \(lsGet\(GUIDE_KEY\) == null\) openGuide/);
    expect(main).toMatch(/function viewNew\(\) \{\n  ui\.view = 'new';\n  if \(lsGet\(GUIDE_KEY\) == null\) setTimeout\(\(\) => openGuide\(\{ context: 'new' \}\)/);
  });
  it('لا عبارات خصوصية مطلقة غير دقيقة في الواجهة', () => {
    const bad = /لا تغادر جهازك|never leave your device|never sent to a server|دون إرسالها إلى أي خادم|لا تُرسل الملفات إلى أي خادم|المعالجة على جهازك/;
    for (const f of walk('src')) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(bad);
  });
});
