// جهة المتصفح في 6ب: لا خصم بلا موافقة صريحة، ولا سؤال ثانٍ لمشروع له رصيد مفتوح،
// وكل طلب ذكاء داخل مشروع يحمل معرّف المشروع والتشغيل.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ensureSlot, setSlotConfirm, forgetSlots, withAiContext, aiContext } from '../src/net/billing.js';

let calls; let server; const real = globalThis.fetch;
beforeEach(() => {
  forgetSlots(); calls = [];
  server = { active: false, credits: 2, unlimited: false };
  globalThis.fetch = vi.fn(async (url, init) => {
    const body = JSON.parse(init.body || '{}');
    calls.push({ url: String(url), body });
    if (String(url).endsWith('/v1/slot')) {
      if (server.unlimited) return new Response(JSON.stringify({ ok: true, unlimited: true }));
      if (body.open) { server.active = true; server.credits -= 1; }
      return new Response(JSON.stringify({ ok: true, active: server.active, credits: server.credits, slot: server.active ? { expiresAt: '2999-01-01T00:00:00.000Z' } : null }));
    }
    return new Response('{}', { status: 404 });
  });
});
afterEach(() => { globalThis.fetch = real; setSlotConfirm(null); });

describe('ensureSlot', () => {
  it('بلا خانة: يسأل المستخدم ويعرض رصيده، وعند الموافقة يفتح الخانة مرة واحدة', async () => {
    const confirm = vi.fn(async () => true);
    setSlotConfirm(confirm);
    await ensureSlot('prj_a1b2', 'tok');
    expect(confirm).toHaveBeenCalledWith({ credits: 2, trial: false });
    expect(calls.filter((c) => c.body.open)).toHaveLength(1);
    await ensureSlot('prj_a1b2', 'tok'); // في الذاكرة: لا طلب ولا سؤال
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
  });

  it('رفض المستخدم ⟵ slot_declined ولا طلب فتح', async () => {
    setSlotConfirm(async () => false);
    await expect(ensureSlot('prj_a1b2', 'tok')).rejects.toMatchObject({ code: 'slot_declined' });
    expect(calls.some((c) => c.body.open)).toBe(false);
  });

  it('بلا نافذة تأكيد مسجّلة ⟵ لا خصم أبدًا', async () => {
    await expect(ensureSlot('prj_a1b2', 'tok')).rejects.toMatchObject({ code: 'slot_declined' });
    expect(calls.some((c) => c.body.open)).toBe(false);
  });

  it('رصيد صفر ⟵ no_credits بلا سؤال', async () => {
    server.credits = 0;
    const confirm = vi.fn(async () => true); setSlotConfirm(confirm);
    await expect(ensureSlot('prj_a1b2', 'tok')).rejects.toMatchObject({ code: 'no_credits' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('خانة نشطة من قبل (جهاز آخر مثلًا) ⟵ لا سؤال ولا خصم', async () => {
    server.active = true;
    const confirm = vi.fn(async () => true); setSlotConfirm(confirm);
    await ensureSlot('prj_a1b2', 'tok');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('خادم أقدم بلا مسار الرصيد (404) ⟵ لا سؤال ولا خصم، والخادم يقرر', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }));
    const confirm = vi.fn(async () => true); setSlotConfirm(confirm);
    await ensureSlot('prj_old1', 'tok');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('خادم بلا قاعدة رصيد ⟵ unlimited بلا سؤال', async () => {
    server.unlimited = true;
    const confirm = vi.fn(async () => true); setSlotConfirm(confirm);
    await ensureSlot('prj_a1b2', 'tok');
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('سياق الذكاء', () => {
  it('يُضبط داخل الفحص ويعود كما كان بعده، حتى عند الخطأ', async () => {
    expect(aiContext()).toBe(null);
    await withAiContext('prj_x', 'run_y', async () => { expect(aiContext()).toEqual({ projectId: 'prj_x', runId: 'run_y' }); });
    await expect(withAiContext('prj_x', 'run_y', async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(aiContext()).toBe(null);
  });
  it('كل فحوص الذكاء في service.js ملفوفة بسياق المشروع', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync('src/ui/service.js', 'utf8');
    for (const fn of ['runContextualFor', 'runNumbersFor', 'translateContextualFor', 'draftRepliesFor', 'runCitationMatchFor', 'askAssistant']) {
      expect(src, fn).toContain(`return withAiContext(projectId, runId, () => _${fn}(projectId, runId, opts));`);
    }
  });
});
