import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { _test } from '../src/ui/terms-view.js';
import { PACKAGES } from '../src/net/store-config.js';

// الأرقام المكتوبة في الشروط يجب أن تطابق ما يطبّقه الخادم فعلًا.
const worker = readFileSync(new URL('../worker/nabil-proxy.js', import.meta.url), 'utf8');
const num = (name) => Number(worker.match(new RegExp(`const ${name} = (\\d+)`))[1]);

describe('صفحة الشروط', () => {
  for (const lang of ['ar', 'en']) {
    const text = _test.T[lang].sections.flatMap(([, ps]) => ps).join(' ');
    it(`${lang}: حدود الخانة تطابق الخادم`, () => {
      expect(text).toContain(`${num('SLOT_RUNS')}`);
      expect(text).toContain(`${num('SLOT_ASSISTANT')}`);
      expect(text).toContain(`${num('SLOT_DAYS')}`);
      expect(text).toContain(`${num('TRIAL_ASSISTANT')}`);
      expect(text).toContain(`**${num('ACADEMIC_PER_CREDIT')} `);
      expect(text).toContain(`**${num('ACADEMIC_PER_TRIAL')} `);
      expect(text).toContain(`**${num('ACADEMIC_DAILY')} `);
    });
    it(`${lang}: الباقات من store-config`, () => {
      const t = _test.packsText(lang);
      for (const p of PACKAGES.filter((x) => !x.offer)) expect(t).toContain(p.price);
    });
  }
});
