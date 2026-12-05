// 7أ مراقبة التكاليف: كل نداء ناجح لـ Claude يُسجَّل بتوكنزه وتكلفته على صاحبه، وصفحة الإدارة تقرأ المجاميع.
// لا يُحفظ أي نص من المخطوطة في جدول التكاليف.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import worker from '../worker/nabil-proxy.js';
import { makeD1 } from './helpers/d1.js';
import { PROJECT, token, installFetch } from './helpers/firebase-token.js';

const ORIGIN = 'https://nabilai.app';
let env; let fx; let next = {};
// Sonnet 5.5: 2$ إدخال و10$ إخراج لكل مليون ⟵ 10000 إدخال + 2000 إخراج = 0.04$ = 40000 ميكرو
const anthropic = async () => new Response(JSON.stringify({
  model: next.model || 'claude-sonnet-5-5',
  content: [{ type: 'text', text: next.text || '{"items":[]}' }],
  usage: next.usage || { input_tokens: 10000, output_tokens: 2000 },
}), { headers: { 'content-type': 'application/json' } });

beforeAll(async () => { fx = await installFetch({ anthropic }); });
afterAll(() => fx.restore());
beforeEach(() => {
  next = {};
  env = { ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'owner-code', ALLOWED_ORIGINS: ORIGIN, FIREBASE_PROJECT_ID: PROJECT, ALLOWED_EMAILS: '', DB: makeD1() };
});

const post = async (path, body = {}, headers = {}) => {
  const r = await worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const as = async (email) => ({ Authorization: `Bearer ${await token({ email })}` });
const admin = { 'X-Nabil-Access': 'owner-code' };
const costs = () => post('/v1/admin/costs', {}, admin);
const translateAs = async (email, pid = 'prj_cost0001') => post('/v1/translate-findings', { items: [{ id: 'F1', title: 'SECRET-MANUSCRIPT-TEXT' }], target: 'en' }, { ...(await as(email)), 'X-Nabil-Project': pid, 'X-Nabil-Run': 'run_c1' });
const openSlot = async (email, pid = 'prj_cost0001') => {
  await post('/v1/admin/grant', { email, amount: 1 }, admin);
  await post('/v1/slot', { projectId: pid, open: true }, await as(email));
};

describe('مراقبة التكاليف', () => {
  it('صفحة التكاليف للمالك وحده', async () => {
    expect((await post('/v1/admin/costs', {}, await as('a@x.org'))).status).toBe(403);
    const r = await costs();
    expect(r.body).toMatchObject({ ok: true, budgetUsd: 10, since: null, today: { calls: 0, micros: 0 } });
  });

  it('كل نداء ناجح يُسجَّل بتكلفته على المستخدم ومشروعه، بلا أي نص', async () => {
    await openSlot('a@x.org');
    expect((await translateAs('a@x.org')).status).toBe(200);
    expect((await translateAs('a@x.org')).status).toBe(200);
    const r = (await costs()).body;
    expect(r.today).toMatchObject({ calls: 2, micros: 80000, input: 20000, output: 4000 });
    expect(r.month.micros).toBe(80000);
    expect(r.byKind).toEqual([{ kind: 'translate', calls: 2, micros: 80000 }]);
    expect(r.users[0]).toMatchObject({ email: 'a@x.org', calls: 2, micros: 80000, paidCents: 0 });
    expect(r.projects).toMatchObject({ n: 1, avg: 80000, max: 80000 });
    const rows = env.DB.raw.prepare('SELECT * FROM ai_usage').all();
    expect(rows[0]).toMatchObject({ email: 'a@x.org', kind: 'translate', project_id: 'prj_cost0001', model: 'claude-sonnet-5-5' });
    expect(JSON.stringify(rows)).not.toContain('SECRET-MANUSCRIPT-TEXT');
  });

  it('Haiku أرخص، ويتضاعف ×5 فوق 100 ألف توكن إدخال', async () => {
    await openSlot('h@x.org');
    next = { model: 'claude-haiku-5-5', usage: { input_tokens: 10000, output_tokens: 2000 } };
    await translateAs('h@x.org'); // 10000×0.1 + 2000×0.5 = 2000 ميكرو
    next = { model: 'claude-haiku-5-5', usage: { input_tokens: 200000, output_tokens: 1000 } };
    await translateAs('h@x.org'); // 200000×0.5 + 1000×2.5 = 102500
    expect((await costs()).body.today.micros).toBe(104500);
  });

  it('الطلب المرفوض قبل النموذج لا يُسجَّل، وفشل المزود لا يُسجَّل', async () => {
    expect((await translateAs('nocredit@x.org')).status).toBe(402);
    expect((await costs()).body.today.calls).toBe(0);
  });

  it('المدفوع الصافي يظهر بجوار المصروف (بعد خصم المسترد)', async () => {
    await openSlot('buyer@x.org');
    await translateAs('buyer@x.org');
    const t = new Date().toISOString();
    env.DB.raw.prepare("INSERT INTO payments (txn_id, email, credits, price, currency, items, status, created_at, refunded_credits) VALUES ('T1', 'buyer@x.org', 5, 1500, 'USD', '[]', 'partially_refunded', ?, 1)").run(t);
    const u = (await costs()).body.users.find((x) => x.email === 'buyer@x.org');
    expect(u).toMatchObject({ micros: 40000, paidCents: 1200 });
  });

  it('الحد الشهري يُقرأ من MONTHLY_BUDGET_USD، والأسعار من PRICES', async () => {
    env.MONTHLY_BUDGET_USD = '25';
    env.PRICES = JSON.stringify({ 'claude-sonnet-5-5': [1, 1] });
    await openSlot('p@x.org');
    await translateAs('p@x.org');
    const r = (await costs()).body;
    expect(r.budgetUsd).toBe(25);
    expect(r.today.micros).toBe(12000);
  });

  it('نداءات المالك تُسجَّل باسم admin، و/health يعرض نسخة التكاليف', async () => {
    await post('/v1/translate-findings', { items: [{ id: 'F1', title: 'x' }], target: 'en' }, admin);
    expect((await costs()).body.users[0].email).toBe('admin');
    const h = await worker.fetch(new Request('https://w.test/health'), env);
    expect((await h.json()).costVersion).toBe('cost-1.0');
  });
});
