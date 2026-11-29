// كل ملف في src يجب أن يُحلَّل بلا خطأ نحوي، حتى الملفات التي لا تستوردها الاختبارات الأخرى.
// (0.21.0: خطأ علامة اقتباس في academic-view.js مرّ من كل الاختبارات وأوقف البناء وحده.)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const f = path.join(dir, e.name);
  return e.isDirectory() ? walk(f) : f.endsWith('.js') ? [f] : [];
});

describe('سلامة الصياغة', () => {
  it('كل ملفات src والخادم الوسيط تُحلَّل', () => {
    const bad = [...walk('src'), 'worker/nabil-proxy.js'].filter((f) => spawnSync(process.execPath, ['--check', f]).status !== 0);
    expect(bad).toEqual([]);
  });
});
