// الخطوة 6ب: الرصيد على الخادم (Cloudflare D1). كل الخصم والعدّ يتم هنا، والمتصفح لا يقرر شيئًا.
// رصيد مخطوطة = خانة لمشروع واحد: كل الفحوص + 20 رسالة مساعد + حتى 4 تشغيلات خلال 60 يومًا.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import worker from '../worker/nabil-proxy.js';
import { makeD1 } from './helpers/d1.js';
import { PROJECT, token, installFetch } from './helpers/firebase-token.js';

const ORIGIN = 'https://nabilai.app';
let env; let fx;
const anthropicOk = async () => new Response(JSON.stringify({ model: 'claude-haiku-5-5', content: [{ type: 'text', text: '{"items":[]}' }], usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'content-type': 'application/json' } });

beforeAll(async () => { fx = await installFetch({ anthropic: anthropicOk }); });
afterAll(() => fx.restore());
beforeEach(() => {
  env = { ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'owner-code', ALLOWED_ORIGINS: ORIGIN, FIREBASE_PROJECT_ID: PROJECT, ALLOWED_EMAILS: '', DB: makeD1() };
});

const post = async (path, body = {}, headers = {}) => {
  const r = await worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const as = async (email = 'tester@uni.edu') => ({ Authorization: `Bearer ${await token({ email })}` });
const admin = { 'X-Nabil-Access': 'owner-code' };
const grant = (email, amount, note = '') => post('/v1/admin/grant', { email, amount, note }, admin);
const translateCall = async (pid, rid, email) => post('/v1/translate-findings', { items: [{ id: 'F1', title: 'x' }], target: 'en' }, { ...(await as(email)), 'X-Nabil-Project': pid, 'X-Nabil-Run': rid });

describe('الرصيد: الحساب والخانة', () => {
  it('حساب جديد بلا رصيد يدخل (لا قائمة إيميلات مع D1) ورصيده صفر', async () => {
    const r = await post('/v1/whoami', {}, await as('new@x.org'));
    expect(r.body).toMatchObject({ ok: true, role: 'user', email: 'new@x.org', billing: true, credits: 0 });
  });

  it('بلا رصيد: فتح خانة ⟵ no_credits، وطلب الذكاء ⟵ slot_required، ولا يصل للنموذج', async () => {
    const before = fx.calls.anthropic;
    expect((await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as())).body.error).toBe('no_credits');
    const r = await translateCall('prj_aaaa1111', 'run_r1');
    expect(r.status).toBe(402);
    expect(r.body.error).toBe('slot_required');
    expect(fx.calls.anthropic).toBe(before);
  });

  it('المدير يمنح رصيدًا ⟵ فتح الخانة يخصم واحدًا مرة واحدة فقط، ويُسجَّل في الدفتر', async () => {
    expect((await grant('tester@uni.edu', 2, 'تجربة')).body).toMatchObject({ ok: true, credits: 2 });
    const a = await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    expect(a.body).toMatchObject({ ok: true, active: true, charged: true, credits: 1 });
    expect(a.body.slot).toMatchObject({ runsUsed: 0, runsMax: 4, assistantMax: 20 });
    const b = await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    expect(b.body).toMatchObject({ charged: false, credits: 1 });
    const led = (await post('/v1/admin/users', { q: 'tester' }, admin)).body.ledger;
    expect(led.map((x) => [x.delta, x.reason])).toEqual([[-1, 'slot_open'], [2, 'admin_grant']]);
  });

  it('حالة الخانة بلا فتح لا تخصم', async () => {
    await grant('tester@uni.edu', 1);
    const r = await post('/v1/slot', { projectId: 'prj_bbbb2222' }, await as());
    expect(r.body).toMatchObject({ ok: true, active: false, slot: null, credits: 1 });
  });

  it('بعد الفتح: الطلبات تمر للنموذج، وحتى 4 تشغيلات مختلفة ثم slot_runs_exhausted', async () => {
    await grant('tester@uni.edu', 1);
    await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    const before = fx.calls.anthropic;
    for (const rid of ['run_1', 'run_1', 'run_2', 'run_3', 'run_4']) expect((await translateCall('prj_aaaa1111', rid)).status).toBe(200);
    expect(fx.calls.anthropic).toBe(before + 5);
    const r = await translateCall('prj_aaaa1111', 'run_5');
    expect(r.body.error).toBe('slot_runs_exhausted');
    expect(fx.calls.anthropic).toBe(before + 5);
    // تشغيل قديم داخل الحد ما زال يعمل
    expect((await translateCall('prj_aaaa1111', 'run_2')).status).toBe(200);
  });

  it('الخانة لصاحبها فقط: مستخدم آخر بنفس معرّف المشروع ⟵ slot_required', async () => {
    await grant('tester@uni.edu', 1);
    await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    expect((await translateCall('prj_aaaa1111', 'run_1', 'other@x.org')).body.error).toBe('slot_required');
  });

  it('الخانة المنتهية ⟵ slot_expired، وإعادة فتحها تخصم رصيدًا جديدًا وتصفّر العدّادات', async () => {
    await grant('tester@uni.edu', 2);
    await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    await translateCall('prj_aaaa1111', 'run_1');
    env.DB.raw.prepare("UPDATE slots SET expires_at = '2000-01-01T00:00:00.000Z'").run();
    expect((await translateCall('prj_aaaa1111', 'run_1')).body.error).toBe('slot_expired');
    const r = await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    expect(r.body).toMatchObject({ charged: true, credits: 0 });
    expect(r.body.slot).toMatchObject({ runsUsed: 0, calls: 0 });
  });

  it('سقف المساعد 20 لكل خانة على الخادم', async () => {
    await grant('tester@uni.edu', 1);
    await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    env.DB.raw.prepare('UPDATE slots SET assistant = 20').run();
    const r = await post('/v1/assistant', { question: 'x' }, { ...(await as()), 'X-Nabil-Project': 'prj_aaaa1111', 'X-Nabil-Run': 'run_1' });
    expect(r.body.error).toBe('assistant_cap');
  });

  it('طلب مشروع بلا ترويسة المشروع أو بمعرّف غريب ⟵ slot_required', async () => {
    await grant('tester@uni.edu', 1);
    const r = await post('/v1/translate-findings', { items: [{ id: 'F1' }], target: 'en' }, await as());
    expect(r.body.error).toBe('slot_required');
    expect((await translateCall('../../etc', 'run_1')).body.error).toBe('slot_required');
  });

  it('رصيد واحد وطلبان متزامنان لفتح خانتين ⟵ خانة واحدة فقط ورصيد صفر', async () => {
    await grant('tester@uni.edu', 1);
    const h = await as();
    const [a, b] = await Promise.all([post('/v1/slot', { projectId: 'prj_one11111', open: true }, h), post('/v1/slot', { projectId: 'prj_two22222', open: true }, h)]);
    expect([a.body.ok, b.body.ok].filter(Boolean)).toHaveLength(1);
    expect((await post('/v1/me', {}, h)).body.credits).toBe(0);
  });

  it('/v1/me يعرض الرصيد والخانات النشطة', async () => {
    await grant('tester@uni.edu', 3);
    await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    const r = await post('/v1/me', {}, await as());
    expect(r.body).toMatchObject({ ok: true, credits: 2, billing: true });
    expect(r.body.slots.map((s) => s.projectId)).toEqual(['prj_aaaa1111']);
  });
});

describe('العرض الأول وحدود الخانة (قرار 30 نوفمبر)', () => {
  it('الخانة العادية: 120 طلبًا ثم slot_calls_exhausted', async () => {
    await grant('tester@uni.edu', 1);
    const a = await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    expect(a.body.slot).toMatchObject({ trial: false, runsMax: 4, callsMax: 120, assistantMax: 20 });
    env.DB.raw.prepare('UPDATE slots SET calls = 120').run();
    expect((await translateCall('prj_aaaa1111', 'run_1')).body.error).toBe('slot_calls_exhausted');
  });

  it('رصيد العرض الأول يُستخدم أولًا وخانته أصغر: تشغيلان و10 رسائل و60 طلبًا؛ ثم الرصيد العادي بحدوده الكاملة', async () => {
    await grant('tester@uni.edu', 2);
    env.DB.raw.prepare("UPDATE users SET offer_credits = 1 WHERE email = 'tester@uni.edu'").run();
    expect((await post('/v1/slot', { projectId: 'prj_aaaa1111' }, await as())).body.nextTrial).toBe(true);
    const a = await post('/v1/slot', { projectId: 'prj_aaaa1111', open: true }, await as());
    expect(a.body.slot).toMatchObject({ trial: true, runsMax: 2, callsMax: 60, assistantMax: 10 });
    for (const r of ['run_1', 'run_2']) expect((await translateCall('prj_aaaa1111', r)).status).toBe(200);
    expect((await translateCall('prj_aaaa1111', 'run_3')).body.error).toBe('slot_runs_exhausted');
    env.DB.raw.prepare("UPDATE slots SET assistant = 10 WHERE project_id = 'prj_aaaa1111'").run();
    const as1 = await post('/v1/assistant', { question: 'x' }, { ...(await as()), 'X-Nabil-Project': 'prj_aaaa1111', 'X-Nabil-Run': 'run_1' });
    expect(as1.body.error).toBe('assistant_cap');
    const b = await post('/v1/slot', { projectId: 'prj_bbbb2222', open: true }, await as());
    expect(b.body.slot).toMatchObject({ trial: false, runsMax: 4, assistantMax: 20 });
    expect((await post('/v1/me', {}, await as())).body).toMatchObject({ credits: 0, trialCredits: 0 });
  });

  it('قاعدة أُنشئت بجداول 0.21.0 (بلا الأعمدة الجديدة) تُرحَّل تلقائيًا وتحتفظ ببياناتها', async () => {
    const db = makeD1();
    db.raw.exec("CREATE TABLE users (email TEXT PRIMARY KEY, uid TEXT, credits INTEGER NOT NULL DEFAULT 0, offer_used INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_seen TEXT)");
    db.raw.exec("CREATE TABLE slots (email TEXT NOT NULL, project_id TEXT NOT NULL, opened_at TEXT NOT NULL, expires_at TEXT NOT NULL, runs TEXT NOT NULL DEFAULT '[]', calls INTEGER NOT NULL DEFAULT 0, assistant INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (email, project_id))");
    db.raw.exec("INSERT INTO users (email, credits, created_at) VALUES ('tester@uni.edu', 3, '2026-11-29')");
    db.raw.exec("INSERT INTO slots (email, project_id, opened_at, expires_at) VALUES ('tester@uni.edu', 'prj_old00001', '2026-11-29', '2999-01-01')");
    env.DB = db;
    const me = (await post('/v1/me', {}, await as())).body;
    expect(me).toMatchObject({ credits: 3, trialCredits: 0 });
    expect(me.slots[0]).toMatchObject({ projectId: 'prj_old00001', runsMax: 4, callsMax: 120, assistantMax: 20, trial: false });
  });
});

describe('الصياغة الأكاديمية: حد يومي لمن لديه رصيد', () => {
  it('بلا رصيد ولا خانة ⟵ no_credits؛ برصيد ⟵ تمر حتى 30 في اليوم ثم daily_cap، ولا تخصم رصيدًا', async () => {
    const h = await as();
    expect((await post('/v1/academic-style', { sentences: [{ id: 's1', text: 'Hello.' }] }, h)).body.error).toBe('no_credits');
    await grant('tester@uni.edu', 1);
    env.DB.raw.prepare("INSERT INTO usage_daily (email, day, kind, n) VALUES ('tester@uni.edu', ?, 'academic', 29)").run(new Date().toISOString().slice(0, 10));
    expect((await post('/v1/academic-style', { sentences: [{ id: 's1', text: 'Hello.' }] }, h)).status).not.toBe(402);
    expect((await post('/v1/academic-style', { sentences: [{ id: 's1', text: 'Hello.' }] }, h)).body.error).toBe('daily_cap');
    expect((await post('/v1/me', {}, h)).body.credits).toBe(1);
  });
});

describe('الإدارة', () => {
  it('مسارات الإدارة لرمز المالك وحده', async () => {
    expect((await post('/v1/admin/users', {}, await as())).body.error).toBe('admin_only');
    expect((await post('/v1/admin/grant', { email: 'a@b.co', amount: 5 }, await as())).body.error).toBe('admin_only');
  });
  it('المنح يتحقق من الإيميل والكمية، ولا يجعل الرصيد سالبًا، ويصحّح بالسالب', async () => {
    expect((await grant('not-an-email', 1)).body.error).toBe('bad_email');
    expect((await grant('a@b.co', 0)).body.error).toBe('bad_amount');
    expect((await grant('a@b.co', 1.5)).body.error).toBe('bad_amount');
    expect((await grant('A@B.co', 3)).body).toMatchObject({ ok: true, email: 'a@b.co', credits: 3 });
    expect((await grant('a@b.co', -5)).body.error).toBe('would_go_negative');
    expect((await grant('a@b.co', -1)).body.credits).toBe(2);
    const users = (await post('/v1/admin/users', { q: 'a@b' }, admin)).body.users;
    expect(users[0]).toMatchObject({ email: 'a@b.co', credits: 2 });
  });
  it('المدير لا يُحتسب عليه شيء ولا يحتاج خانة', async () => {
    const before = fx.calls.anthropic;
    const r = await post('/v1/translate-findings', { items: [{ id: 'F1', title: 'x' }], target: 'en' }, admin);
    expect(r.status).toBe(200);
    expect(fx.calls.anthropic).toBe(before + 1);
    expect((await post('/v1/me', {}, admin)).body).toMatchObject({ role: 'admin', unlimited: true });
  });
});

describe('بلا D1: السلوك القديم (ALLOWED_EMAILS) لم يتغير', () => {
  it('إيميل غير مدرج ⟵ not_enabled، ومدرج ⟵ يمر بلا خانة', async () => {
    env = { ...env, DB: undefined, ALLOWED_EMAILS: 'tester@uni.edu' };
    expect((await translateCall('prj_aaaa1111', 'run_1', 'x@y.z')).body.error).toBe('not_enabled');
    expect((await translateCall('prj_aaaa1111', 'run_1')).status).toBe(200);
    expect((await post('/v1/me', {}, await as())).body).toMatchObject({ billing: false, unlimited: true });
  });
  it('/health يعلن حالة الرصيد', async () => {
    const hl = await (await worker.fetch(new Request('https://w.test/health'), env)).json();
    expect(hl).toMatchObject({ billing: true, billingVersion: 'billing-1.2' });
  });
});
