// 7ج: ChatGPT بديل احتياطي ومسار اختياري لكل فحص. Claude يبقى الأساسي افتراضيًا.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import worker from '../worker/nabil-proxy.js';
import { makeD1 } from './helpers/d1.js';
import { installFetch } from './helpers/firebase-token.js';

const ORIGIN = 'https://nabilai.app';
let env; let fx; let claudeMode; let openaiMode; let lastOpenAI;
const ok = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const anthropic = async () => {
  if (claudeMode === 'down') return new Response(JSON.stringify({ error: { message: 'Overloaded' } }), { status: 529 });
  if (claudeMode === 'credit') return new Response(JSON.stringify({ error: { message: 'Your credit balance is too low to access the Anthropic API.' } }), { status: 400 });
  if (claudeMode === 'bad') return new Response(JSON.stringify({ error: { message: 'messages: bad field' } }), { status: 400 });
  return ok({ model: 'claude-sonnet-5-5', content: [{ type: 'text', text: '{"items":[{"id":"F1","title":"from-claude"}]}' }], usage: { input_tokens: 1000, output_tokens: 100 } });
};
const openai = async (url, init) => {
  lastOpenAI = JSON.parse(init.body);
  if (openaiMode === 'down') return new Response(JSON.stringify({ error: { message: 'server error' } }), { status: 500 });
  if (openaiMode === 'noeffort' && lastOpenAI.reasoning_effort) return new Response(JSON.stringify({ error: { message: 'Unsupported parameter: reasoning_effort', param: 'reasoning_effort' } }), { status: 400 });
  return ok({ model: `${lastOpenAI.model}-2026-11`, choices: [{ message: { content: '{"items":[{"id":"F1","title":"from-gpt"}]}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 200 } } });
};
beforeAll(async () => { fx = await installFetch({ anthropic, openai }); });
afterAll(() => fx.restore());
beforeEach(() => {
  claudeMode = 'ok'; openaiMode = 'ok'; lastOpenAI = null; fx.calls.anthropic = 0; fx.calls.openai = 0;
  env = { ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'o', ACCESS_CODE: 'owner', ALLOWED_ORIGINS: ORIGIN, DB: makeD1() };
});
const post = async (path, body, extra = {}) => {
  const r = await worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Nabil-Access': 'owner', ...extra }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const tr = (extra) => post('/v1/translate-findings', { items: [{ id: 'F1', title: 'x' }], target: 'en' }, extra);
const costs = async () => (await post('/v1/admin/costs', {})).body;

describe('المزودون: Claude أساسي وChatGPT احتياطي', () => {
  it('افتراضيًا يذهب الطلب لـ Claude وحده', async () => {
    const r = await tr();
    expect(r.status).toBe(200);
    expect(r.body.model).toBe('claude-sonnet-5-5');
    expect(fx.calls.openai).toBe(0);
  });

  it('Claude معطّل (529) ⟵ نفس الطلب يكتمل بـ ChatGPT، وتُسجَّل تكلفته باسم النموذج', async () => {
    claudeMode = 'down';
    const r = await tr();
    expect(r.status).toBe(200);
    expect(r.body.model).toMatch(/^gpt-6-luna/); // الترجمة تستخدم النموذج الصغير
    const c = await costs();
    expect(c.byModel[0]).toMatchObject({ model: 'gpt-6-luna-2026-11', calls: 1 });
    // 800 إدخال + 200 مخزّن + 100 إخراج بأسعار gpt-6-luna = 800×0.1 + 200×0.01 + 100×0.5 = 132 ميكرو
    expect(c.today.micros).toBe(132);
  });

  it('رصيد Claude نفد ⟵ تحويل احتياطي أيضًا', async () => {
    claudeMode = 'credit';
    expect((await post('/v1/reply-drafts', { items: [{ id: 'C1', comment: 'c' }] })).status).not.toBe(502);
    expect(fx.calls.openai).toBe(1);
  });

  it('خطأ في الطلب نفسه (400 عادي) لا يُحوَّل', async () => {
    claudeMode = 'bad';
    const r = await tr();
    expect(r.status).toBe(502);
    expect(r.body.error).toBe('upstream_bad_request');
    expect(fx.calls.openai).toBe(0);
  });

  it('المزودان معطّلان ⟵ يظهر خطأ Claude الأساسي', async () => {
    claudeMode = 'down'; openaiMode = 'down';
    const r = await tr();
    expect(r.status).toBe(502);
    expect(r.body).toMatchObject({ error: 'upstream_overloaded', provider: 'claude' });
  });

  it('بلا مفتاح OpenAI لا تحويل، وAI_FALLBACK=off يوقفه', async () => {
    claudeMode = 'down';
    delete env.OPENAI_API_KEY;
    expect((await tr()).status).toBe(502);
    env.OPENAI_API_KEY = 'o'; env.AI_FALLBACK = 'off';
    expect((await tr()).status).toBe(502);
    expect(fx.calls.openai).toBe(0);
  });

  it('AI_ROUTES يجعل ChatGPT أساسيًا لفحص معيّن فقط', async () => {
    env.AI_ROUTES = JSON.stringify({ replies: 'openai' });
    await post('/v1/reply-drafts', { items: [{ id: 'C1', comment: 'c' }] });
    expect(fx.calls.openai).toBe(1);
    expect(lastOpenAI.model).toBe('gpt-6-sol');
    expect(lastOpenAI.reasoning_effort).toBe('medium');
    expect(lastOpenAI.messages[0].role).toBe('system');
    await tr();
    expect(fx.calls.anthropic).toBe(1); // الترجمة بقيت على Claude
  });

  it('النموذج الذي لا يقبل reasoning_effort يُعاد طلبه بدونه', async () => {
    env.AI_ROUTES = JSON.stringify({ '*': 'openai' }); openaiMode = 'noeffort';
    const r = await post('/v1/reply-drafts', { items: [{ id: 'C1', comment: 'c' }] });
    expect(fx.calls.openai).toBe(2);
    expect(lastOpenAI.reasoning_effort).toBeUndefined();
    expect(r.status).not.toBe(502);
  });

  it('المالك وحده يفرض مزودًا للمقارنة، ولا تحويل عند الفرض', async () => {
    let r = await tr({ 'X-Nabil-Provider': 'openai' });
    expect(r.body.model).toMatch(/^gpt-/);
    claudeMode = 'down';
    r = await tr({ 'X-Nabil-Provider': 'claude' });
    expect(r.status).toBe(502);
    delete env.OPENAI_API_KEY;
    expect((await tr({ 'X-Nabil-Provider': 'openai' })).body.error).toBe('openai_not_configured');
  });

  it('/health وصفحة التكاليف تعرضان حالة المزودين', async () => {
    const h = await (await worker.fetch(new Request('https://w.test/health'), env)).json();
    expect(h).toMatchObject({ openai: true, providerVersion: 'providers-1.0' });
    expect((await costs()).providers).toMatchObject({ claude: true, openai: true, fallback: true, openaiModel: 'gpt-6-sol' });
  });
});
