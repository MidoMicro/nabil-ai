// الخطوة 6أ: الدخول بحساب Firebase. الخادم الوسيط يتحقق من رمز الدخول بنفسه (التوقيع، المشروع، الجهة،
// الصلاحية، الإيميل الموثّق، وقائمة الإيميلات المسموحة) — لا يثق بأي شيء يقوله المتصفح عن هوية المستخدم.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import worker from '../worker/nabil-proxy.js';
import { authHeaders } from '../src/net/auth-headers.js';

const PROJECT = 'nabil-ai-test';
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const ORIGIN = 'https://nabilai.app';
const env = { ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'owner-code', ALLOWED_ORIGINS: ORIGIN, FIREBASE_PROJECT_ID: PROJECT, ALLOWED_EMAILS: 'Tester@Uni.edu, other@x.org' };

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const keys = {};
const published = [];
let jwksCalls = 0;

async function makeKey(kid) {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  keys[kid] = pair.privateKey;
  return { kid, kty: 'RSA', alg: 'RS256', use: 'sig', n: jwk.n, e: jwk.e };
}

async function token(claims = {}, { kid = 'k1', alg = 'RS256' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'uid-123', iat: now - 10, auth_time: now - 10, exp: now + 3600, email: 'tester@uni.edu', email_verified: true, ...claims };
  const head = b64url(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const pay = b64url(JSON.stringify(body));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys[kid], new TextEncoder().encode(`${head}.${pay}`));
  return `${head}.${pay}.${b64url(sig)}`;
}

const call = (headers, path = '/v1/whoami', e = env) => worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: '{}' }), e)
  .then(async (r) => ({ status: r.status, body: await r.json(), headers: r.headers }));
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

const realFetch = globalThis.fetch;
beforeAll(async () => {
  published.push(await makeKey('k1'));
  globalThis.fetch = vi.fn(async (url, init) => {
    if (String(url) === JWKS_URL) { jwksCalls++; return new Response(JSON.stringify({ keys: [...published] }), { headers: { 'cache-control': 'public, max-age=20000' } }); }
    if (String(url).startsWith('https://api.anthropic.com')) throw new Error('لا يجب أن يصل أي طلب للنموذج في اختبارات الدخول');
    return realFetch(url, init);
  });
});
afterAll(() => { globalThis.fetch = realFetch; });

describe('الخادم الوسيط: التحقق من رمز Firebase', () => {
  it('رمز صالح لإيميل مسموح ⟵ whoami يرجع user بالإيميل (وحالة الأحرف لا تهم)', async () => {
    const r = await call(bearer(await token()));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, role: 'user', email: 'tester@uni.edu' });
  });

  it('رمز صالح لإيميل غير مدرج ⟵ not_enabled مع الإيميل، ولا يصل لأي نموذج', async () => {
    const r = await call(bearer(await token({ email: 'stranger@gmail.com' })), '/v1/assistant');
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ error: 'not_enabled', email: 'stranger@gmail.com' });
  });

  it('إيميل غير موثّق ⟵ email_not_verified حتى لو كان مدرجًا', async () => {
    expect((await call(bearer(await token({ email_verified: false })))).body.error).toBe('email_not_verified');
  });

  it('منتهي الصلاحية ⟵ token_expired', async () => {
    const now = Math.floor(Date.now() / 1000);
    expect((await call(bearer(await token({ exp: now - 5, iat: now - 4000 })))).body.error).toBe('token_expired');
  });

  it('مشروع آخر أو جهة أخرى أو توقيع معبوث به ⟵ bad_token', async () => {
    expect((await call(bearer(await token({ aud: 'someone-else' })))).body.error).toBe('bad_token');
    expect((await call(bearer(await token({ iss: 'https://evil.example' })))).body.error).toBe('bad_token');
    const t = await token();
    const [hd, , sig] = t.split('.');
    const forged = `${hd}.${b64url(JSON.stringify({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'x', iat: 1, exp: 9999999999, email: 'tester@uni.edu', email_verified: true }))}.${sig}`;
    expect((await call(bearer(forged))).body.error).toBe('bad_token');
    expect((await call(bearer('not-a-jwt'))).body.error).toBe('bad_token');
    expect((await call(bearer(await token({}, { alg: 'HS256' })))).body.error).toBe('bad_token');
  });

  it('مفتاح جديد من Google (تدوير) ⟵ يُعاد جلب المفاتيح مرة ويقبل الرمز', async () => {
    await call(bearer(await token())); // المفاتيح في الذاكرة
    const before = jwksCalls;
    published.push(await makeKey('k2'));
    const r = await call(bearer(await token({}, { kid: 'k2' })));
    expect(r.body.role).toBe('user');
    expect(jwksCalls).toBe(before + 1);
  });

  it('بلا رمز ⟵ sign_in_required؛ ورمز المالك ⟵ admin؛ ورمز مالك خاطئ ⟵ bad_access_code', async () => {
    expect((await call({})).body.error).toBe('sign_in_required');
    expect((await call({ 'X-Nabil-Access': 'owner-code' })).body).toMatchObject({ ok: true, role: 'admin', email: null });
    expect((await call({ 'X-Nabil-Access': 'wrong' })).body.error).toBe('bad_access_code');
  });

  it('رمز حساب والخادم بلا FIREBASE_PROJECT_ID ⟵ auth_not_configured؛ ورمز المالك يظل يعمل', async () => {
    const e = { ...env, FIREBASE_PROJECT_ID: '' };
    expect((await call(bearer(await token()), '/v1/whoami', e)).body.error).toBe('auth_not_configured');
    expect((await call({ 'X-Nabil-Access': 'owner-code' }, '/v1/whoami', e)).body.role).toBe('admin');
  });

  it('CORS يسمح بترويسة Authorization، و/health تعلن تفعيل الحسابات', async () => {
    const pre = await worker.fetch(new Request('https://w.test/v1/whoami', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env);
    expect(pre.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    const hl = await (await worker.fetch(new Request('https://w.test/health', { headers: { Origin: ORIGIN } }), env)).json();
    expect(hl).toMatchObject({ configured: true, accounts: true, authVersion: 'auth-1.0' });
  });

  it('رمز صالح من موقع غير مسموح ⟵ origin_not_allowed قبل أي تحقق', async () => {
    const r = await worker.fetch(new Request('https://w.test/v1/whoami', { method: 'POST', headers: { Origin: 'https://evil.example', ...bearer(await token()) }, body: '{}' }), env);
    expect((await r.json()).error).toBe('origin_not_allowed');
  });
});

describe('الواجهة: رأس الهوية', () => {
  it('رمز المالك إن كُتب يُرسل بدل الحساب', async () => {
    expect(await authHeaders('abc')).toEqual({ 'X-Nabil-Access': 'abc' });
  });
  it('بلا رمز وبلا حساب ⟵ لا ترويسة (فيرد الخادم sign_in_required)', async () => {
    expect(await authHeaders('')).toEqual({});
  });
  it('كل مزودي الذكاء يرسلون الهوية من المصدر الواحد، لا رمزًا مكتوبًا يدويًا', async () => {
    const fs = await import('node:fs');
    for (const f of ['academic', 'assistant', 'citation-match', 'contextual', 'replies']) {
      const src = fs.readFileSync(`src/ai/${f}.js`, 'utf8');
      expect(src, f).toContain('...(await authHeaders(accessCode))');
      expect(src, f).not.toContain("'X-Nabil-Access': accessCode");
    }
  });
});
