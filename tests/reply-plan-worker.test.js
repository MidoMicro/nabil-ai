// 0.29.0: مسار الخادم /v1/reply-plan (خطة الرد + تقييم المراجع). المسار الجديد لا يغيّر أي مسار قائم.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import worker from '../worker/nabil-proxy.js';
import { makeD1 } from './helpers/d1.js';
import { installFetch } from './helpers/firebase-token.js';

const ORIGIN = 'https://nabilai.app';
let env; let fx; let lastBody;
const ok = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const anthropic = async (url, init) => {
  lastBody = JSON.parse(init.body);
  const sys = JSON.stringify(lastBody.system);
  const text = sys.includes('PRELIMINARY judgement')
    ? '{"judgments":[{"key":"R1.3","cid":"C1","verdict":"partial","why":"x","quote":null},{"key":"ZZ","cid":"C1","verdict":"supports"}]}'
    : '{"items":[{"id":"R1.1","explain":"x","action":"justify","replyPending":"We will."},{"id":"R9.9","explain":"injected"}]}';
  return ok({ model: 'claude-sonnet-5-5', content: [{ type: 'text', text }], usage: { input_tokens: 500, output_tokens: 50 } });
};
beforeAll(async () => { fx = await installFetch({ anthropic, openai: anthropic }); });
afterAll(() => fx.restore());
beforeEach(() => { env = { ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'owner', ALLOWED_ORIGINS: ORIGIN, DB: makeD1() }; });
const post = async (path, body) => {
  const r = await worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Nabil-Access': 'owner' }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};

describe('/v1/reply-plan', () => {
  it('وضع الخطة: يرجع البنود المطلوبة فقط، ويُسجَّل نوعه «replies»', async () => {
    const r = await post('/v1/reply-plan', { mode: 'plan', lang: 'ar', items: [{ id: 'R1.1', request: 'Please add units.', comment: 'c', replyLanguage: 'en', context: [{ id: 'P1', label: 'x', text: 'y' }] }] });
    expect(r.status).toBe(200);
    expect(r.body.items.map((x) => x.id)).toEqual(['R1.1']); // معرّف لم يُرسل يُحذف
    expect(r.body.promptVersion).toBe('reply-plan-1.0');
    expect(JSON.stringify(lastBody.system)).toContain('must NOT say or imply that anything was already done');
    const c = (await post('/v1/admin/costs', {})).body;
    expect(c.byKind.map((x) => x.kind)).toContain('replies');
  });
  it('وضع المراجع: تقييم مبدئي بمفاتيح مرسلة فقط، ويُسجَّل نوعه «citations»', async () => {
    const r = await post('/v1/reply-plan', { mode: 'refs', lang: 'ar', items: [{ key: 'R1.3', claim: 'x', candidates: [{ cid: 'C1', title: 't', abstract: null }] }] });
    expect(r.status).toBe(200);
    expect(r.body.judgments).toHaveLength(1);
    expect(r.body.promptVersion).toBe('reference-support-1.0');
    const c = (await post('/v1/admin/costs', {})).body;
    expect(c.byKind.map((x) => x.kind)).toContain('citations');
  });
  it('مدخلات غير صالحة تُرفض قبل أي نداء للنموذج', async () => {
    expect((await post('/v1/reply-plan', { mode: 'plan', items: [] })).status).toBe(400);
    expect((await post('/v1/reply-plan', { mode: 'refs', items: [{ key: 'a' }] })).status).toBe(400);
  });
  it('/health يعلن إصداري التعليمات الجديدين', async () => {
    const r = await worker.fetch(new Request('https://w.test/health'), env);
    const b = await r.json();
    expect(b.replyPlanPromptVersion).toBe('reply-plan-1.0');
    expect(b.referenceSupportPromptVersion).toBe('reference-support-1.0');
  });
});
