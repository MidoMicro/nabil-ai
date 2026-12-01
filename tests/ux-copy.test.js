// 0.23.0: الواجهة تخاطب الباحث لا المطوّر، ولا توهمه بذكاء اصطناعي غير موجود.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const ui = walk('src/ui').map((f) => [f, fs.readFileSync(f, 'utf8')]);

describe('لغة الواجهة', () => {
  it('لا «خادمك الوسيط» ولا «your proxy» في نصوص الواجهة', () => {
    for (const [f, s] of ui) { expect(s, f).not.toContain('خادمك الوسيط'); expect(s, f).not.toContain('via your proxy'); }
  });
  it('شارة «نسخة تطوير» لا تظهر في بناء الموقع العام', () => {
    const main = fs.readFileSync('src/main.js', 'utf8');
    expect(main).toContain("import.meta.env.DEV && h('span', { class: 'badge badge-dev' }, t('devBadge'))");
  });
  it('كل أزرار تشغيل فحوص الذكاء محروسة ببوابة الدخول في المشاريع الحقيقية', () => {
    for (const f of ['contextual-view', 'citation-match-view', 'numbers-view', 'compare-view', 'assistant-view']) {
      expect(fs.readFileSync(`src/ui/${f}.js`, 'utf8'), f).toContain('aiGate(p) ||');
    }
    expect(fs.readFileSync('src/ui/assistant-view.js', 'utf8')).toContain("if (aiGate(p)) { location.hash = '#settings'; return; }");
  });
});
