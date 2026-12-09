// صفحة الخصوصية وصف لما يفعله الكود. هذه الاختبارات تمنع أن تصير الصفحة قديمة بصمت:
// أي مسار شبكي جديد أو تخزين جديد يجب أن يظهر فيها.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');
const SRC = 'src';
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const f = path.join(dir, e.name);
  return e.isDirectory() ? walk(f) : f.endsWith('.js') ? [f] : [];
});
const privacy = read('src/ui/privacy-view.js');

describe('صفحة الخصوصية تطابق الكود', () => {
  it('كل نداء شبكي خارجي في الكود مذكور في الصفحة', () => {
    const endpoints = new Set();
    for (const f of walk(SRC)) {
      if (f.endsWith('privacy-view.js')) continue;
      for (const m of read(f).matchAll(/\/v1\/([a-z-]+)/g)) endpoints.add(m[1]);
      if (/api\.crossref\.org/.test(read(f))) endpoints.add('crossref');
      if (/eutils\.ncbi\.nlm\.nih\.gov/.test(read(f))) endpoints.add('pubmed');
    }
    // كل مسار من مسارات الخادم الوسيط له سطر في جدول الصفحة، وCrossref له قسم
    const mapped = {
      'contextual-review': ['التحليل السياقي', 'اتساق الأرقام'],
      'citation-match': ['تطابق الاستشهاد'],
      'academic-style': ['الصياغة الأكاديمية'],
      'reply-drafts': ['مسودات الردود'],
      'reply-plan': ['خطة الرد على المحكّمين', 'لا المخطوطة كاملة ولا قائمة المراجع'],
      pubmed: ['eutils.ncbi.nlm.nih.gov', 'لا الجملة كاملة ولا المخطوطة'],
      'translate-findings': ['ترجمة الملاحظات'],
      crossref: ['Crossref'],
      assistant: ['المساعد (أسئلة عن النتائج)', 'لا المخطوطة كاملة'],
      whoami: ['الحساب والدخول', 'يرسل هذا الرمز وحده بلا أي نص'],
      me: ['٤ج. الرصيد', 'ورصيدك'],
      slot: ['معرّفه العشوائي', 'لا يُحفظ هناك أي نص من المخطوطة'],
      admin: ['صاحب الموقع وحده برمز المدير'],
    };
    for (const e of endpoints) {
      expect(mapped[e], `مسار جديد بلا وصف في صفحة الخصوصية: ${e}`).toBeTruthy();
      for (const needle of mapped[e]) expect(privacy).toContain(needle);
    }
    // لا مسار شبكي خارج القائمة المعروفة
    expect([...endpoints].sort()).toEqual(['academic-style', 'assistant', 'citation-match', 'contextual-review', 'crossref', 'pubmed', 'reply-drafts', 'reply-plan', 'translate-findings', 'whoami', 'me', 'slot', 'admin'].sort());
  });

  it('الدخول عبر Firebase موصوف: ما يصل Google، وما يصل الخادم، وأن الحساب لا يمس الملفات', () => {
    const usesFirebase = walk(SRC).some((f) => /from 'firebase\/|import\('firebase\//.test(read(f)));
    expect(usesFirebase).toBe(true);
    expect(privacy).toContain('Firebase Authentication');
    expect(privacy).toContain('الحساب للهوية فقط');
    expect(privacy).toContain('رمز دخول مؤقت يحمل إيميلك');
    expect(privacy).toContain('Firebase Authentication verifies');
  });

  it('الشراء عبر Payhip موصوف: لا نرى بيانات البطاقة، وما يصلنا وما نحفظه', () => {
    expect(privacy).toContain('لا نرى بيانات بطاقتك');
    expect(privacy).toContain('رقم العملية، وإيميل المشتري');
    expect(privacy).toContain('we never see your card');
  });

  it('لا تَعِد بعدم الاحتفاظ أو عدم التدريب', () => {
    expect(privacy).toContain('لا نَعِدك بعدم احتفاظ أو عدم تدريب');
    expect(privacy).toContain('We make no promise of no-retention or no-training');
    expect(privacy).not.toMatch(/لن يُحتفظ|لا يُحتفظ بها لدى|not retained by Anthropic|never used for training/);
  });

  it('تذكر التخزين الفعلي: IndexedDB للملفات، والتخزين المحلي للإعدادات', () => {
    expect(privacy).toContain('IndexedDB');
    for (const k of ['لغة الواجهة', 'رمز الدخول']) expect(privacy).toContain(k);
    expect(privacy).toContain('interface language');
  });

  it('تذكر أن الحذف يشمل الملفات والتقارير، وأن النسخة المصدّرة لا تتأثر', () => {
    expect(read('src/store/db.js')).toContain("for (const s of ['files', 'runs'])"); // الحذف يشمل الاثنين فعلًا
    expect(privacy).toContain('يحذف ملفاته وتقاريره');
    expect(privacy).toContain('لا يصلها الحذف');
  });

  it('لا يوجد تتبّع في الكود، والصفحة تقول ذلك', () => {
    for (const f of walk(SRC)) {
      expect(read(f), `تتبّع في ${f}`).not.toMatch(/googletagmanager|google-analytics|gtag\(|plausible\.io|mixpanel|sentry\.io/i);
    }
    expect(privacy).toContain('ولا يرسل أي بيانات استخدام أو تتبّع');
  });
});
