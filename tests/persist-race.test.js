// 0.10.1: تشغيل فحصين بالذكاء معًا كان يجعل آخرهما انتهاءً يمسح نتيجة الآخر (ظهر على مخطوطة حقيقية).
import { describe, it, expect, vi } from 'vitest';

const store = new Map();
vi.mock('../src/store/db.js', () => ({
  get: async (_s, id) => structuredClone(store.get(id)),
  put: async (_s, v) => { store.set(v.id, structuredClone(v)); },
}));
const { persistSection } = await import('../src/ui/service.js');

const ctxF = { id: 'F1', key: 'review:ctx:causal:u1', method: 'contextual' };
const cmF = { id: 'F2', key: 'review:citation_mismatch:u2:2', method: 'contextual' };
const progF = { id: 'F3', key: 'review:figure_ref:1', method: 'programmatic' };
const CM = { isOwn: (f) => f.key.startsWith('review:citation_mismatch:'), checkId: 'citation_match', key: 'citationMatch' };
const CTX = { isOwn: (f) => f.key.startsWith('review:ctx:'), checkId: 'contextual', key: 'contextual' };

describe('حفظ نتيجة فحص لا يمسح فحصًا آخر', () => {
  it('الاستشهادات تنتهي بعد السياقي وقد قرأت نسخة قديمة: تبقى نتيجة السياقي', async () => {
    store.set('r', { id: 'r', findings: [progF, ctxF], checks: [{ id: 'contextual' }], contextual: { accepted: 1 }, contexts: { a: 1 } });
    const stale = { id: 'r', findings: [progF, cmF], checks: [{ id: 'citation_match' }], citationMatch: { accepted: 1 }, contexts: { b: 2 } };
    const out = await persistSection('r', stale, CM);
    expect(out.findings.map((f) => f.id).sort()).toEqual(['F1', 'F2', 'F3']);
    expect(out.checks.map((c) => c.id).sort()).toEqual(['citation_match', 'contextual']);
    expect(out.contextual).toEqual({ accepted: 1 });
    expect(out.contexts).toEqual({ a: 1, b: 2 });
  });
  it('إعادة التحليل السياقي تستبدل ملاحظاته فقط ولا تمس ملاحظات الاستشهادات (طريقتها سياقي أيضًا)', async () => {
    store.set('r', { id: 'r', findings: [progF, ctxF, cmF], checks: [{ id: 'contextual' }, { id: 'citation_match' }], citationMatch: { accepted: 1 } });
    const newCtx = { id: 'F9', key: 'review:ctx:claims:u7', method: 'contextual' };
    const local = { id: 'r', findings: [progF, cmF, newCtx], checks: [{ id: 'citation_match' }, { id: 'contextual', v: 2 }], contextual: { accepted: 1 } };
    const out = await persistSection('r', local, CTX);
    expect(out.findings.map((f) => f.id).sort()).toEqual(['F2', 'F3', 'F9']);
    expect(out.citationMatch).toEqual({ accepted: 1 });
    expect(out.checks.find((c) => c.id === 'contextual').v).toBe(2);
  });
});
