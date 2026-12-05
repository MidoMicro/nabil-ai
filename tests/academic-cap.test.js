// «الصياغة الأكاديمية»: سقف كلي لكل حساب من الرصيد المشترى (20 لكل رصيد، 5 للعرض الأول) + حد يومي.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import worker from '../worker/nabil-proxy.js';
import { makeD1 } from './helpers/d1.js';
import { PROJECT, token, installFetch } from './helpers/firebase-token.js';

const ORIGIN = 'https://nabilai.app';
let env; let fx;
const anthropic = async () => new Response(JSON.stringify({ model: 'claude-sonnet-5-5', content: [{ type: 'text', text: '{"revisions":[]}' }], usage: { input_tokens: 10, output_tokens: 10 } }), { headers: { 'content-type': 'application/json' } });
beforeAll(async () => { fx = await installFetch({ anthropic }); });
afterAll(() => fx.restore());
beforeEach(() => { env = { ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'owner', ALLOWED_ORIGINS: ORIGIN, FIREBASE_PROJECT_ID: PROJECT, DB: makeD1() }; });
const post = async (path, body, headers) => {
  const r = await worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const as = async (email) => ({ Authorization: `Bearer ${await token({ email })}` });
const admin = { 'X-Nabil-Access': 'owner' };
const acad = async (email) => post('/v1/academic-style', { sentences: [{ id: 's1', text: 'A sentence.' }], mode: 'polish' }, await as(email));
const me = async (email) => (await post('/v1/me', {}, await as(email))).body;

describe('سقف الصياغة الأكاديمية', () => {
  it('بلا رصيد: لا صياغة', async () => {
    expect((await acad('n@x.org')).body.error).toBe('no_credits');
  });

  it('رصيد واحد = 20 طلبًا ثم يتوقف (لا يكفي أن تمر الأيام)', async () => {
    await post('/v1/admin/grant', { email: 'a@x.org', amount: 1 }, admin);
    expect((await me('a@x.org')).academicLeft).toBe(20);
    for (let i = 0; i < 20; i++) expect((await acad('a@x.org')).status).toBe(200);
    const r = await acad('a@x.org');
    expect(r.status).toBe(402);
    expect(r.body.error).toBe('academic_exhausted');
    // تغيير اليوم لا يعيد الرصيد
    env.DB.raw.prepare('DELETE FROM usage_daily').run();
    expect((await acad('a@x.org')).body.error).toBe('academic_exhausted');
  });

  it('شراء العرض الأول عبر Payhip = 5 طلبات، والباقة العادية 20 لكل رصيد', async () => {
    env.PAYHIP_API_KEY = 'pk'; env.PAYHIP_WEBHOOK_TOKEN = 'tok';
    env.PAYHIP_PRODUCTS = JSON.stringify({ OFF: { credits: 1, offer: true }, P5: { credits: 5 } });
    const sig = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pk')))).map((b) => b.toString(16).padStart(2, '0')).join('');
    const hook = (txn, key) => worker.fetch(new Request('https://w.test/v1/payhip/tok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'paid', id: txn, email: 'b@x.org', price: 150, currency: 'USD', items: [{ product_key: key, quantity: 1 }], signature: sig }) }), env);
    await me('b@x.org'); // الحساب موجود قبل الشراء
    expect((await hook('T1', 'OFF')).status).toBe(200);
    expect((await me('b@x.org')).academicLeft).toBe(5);
    await hook('T2', 'P5');
    expect((await me('b@x.org')).academicLeft).toBe(105);
  });

  it('الحساب القديم يُحسب له رصيد الصياغة من رصيده وخاناته عند أول استخدام', async () => {
    const t = new Date().toISOString();
    const exp = new Date(Date.now() + 86400000).toISOString();
    env.DB.raw.prepare('CREATE TABLE IF NOT EXISTS x (a)').run();
    await me('old@x.org'); // ينشئ الجداول والحساب
    env.DB.raw.prepare('UPDATE users SET credits = 2, acad_left = NULL WHERE email = ?').run('old@x.org');
    env.DB.raw.prepare("INSERT INTO slots (email, project_id, opened_at, expires_at, runs, calls, assistant, trial) VALUES ('old@x.org', 'prj_old0001', ?, ?, '[]', 0, 0, 1)").run(t, exp);
    expect((await me('old@x.org')).academicLeft).toBe(2 * 20 + 5);
  });

  it('السحب السالب من المدير يقلل رصيد الصياغة ولا ينزل تحت الصفر', async () => {
    await post('/v1/admin/grant', { email: 'c@x.org', amount: 1 }, admin);
    await me('c@x.org');
    await post('/v1/admin/grant', { email: 'c@x.org', amount: -1 }, admin);
    expect((await me('c@x.org')).academicLeft).toBe(0);
  });
});
