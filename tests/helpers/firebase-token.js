// رموز Firebase مزيفة موقّعة بمفاتيح RSA مولّدة، ومفاتيح Google العامة (JWKS) وهمية — لاختبار تحقق الخادم.
import { vi } from 'vitest';

export const PROJECT = 'nabil-ai-test';
export const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
export const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const keys = {};
export const published = [];
export const stats = { jwksCalls: 0 };

export async function makeKey(kid) {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  keys[kid] = pair.privateKey;
  return { kid, kty: 'RSA', alg: 'RS256', use: 'sig', n: jwk.n, e: jwk.e };
}

export async function token(claims = {}, { kid = 'k1', alg = 'RS256' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'uid-123', iat: now - 10, auth_time: now - 10, exp: now + 3600, email: 'tester@uni.edu', email_verified: true, ...claims };
  const head = b64url(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const pay = b64url(JSON.stringify(body));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys[kid], new TextEncoder().encode(`${head}.${pay}`));
  return `${head}.${pay}.${b64url(sig)}`;
}

/** يعترض fetch: مفاتيح Google وهمية، وAnthropic بالرد المعطى (أو رفض أي طلب للنموذج). */
export async function installFetch({ anthropic = null, openai = null } = {}) {
  if (!published.length) published.push(await makeKey('k1'));
  const real = globalThis.fetch;
  const calls = { anthropic: 0, openai: 0 };
  globalThis.fetch = vi.fn(async (url, init) => {
    if (String(url) === JWKS_URL) { stats.jwksCalls++; return new Response(JSON.stringify({ keys: [...published] }), { headers: { 'cache-control': 'public, max-age=20000' } }); }
    if (String(url).startsWith('https://api.anthropic.com')) {
      calls.anthropic++;
      if (!anthropic) throw new Error('لا يجب أن يصل أي طلب للنموذج هنا');
      return anthropic(url, init);
    }
    if (String(url).startsWith('https://api.openai.com')) {
      calls.openai++;
      if (!openai) throw new Error('لا يجب أن يصل أي طلب لـ OpenAI هنا');
      return openai(url, init);
    }
    return real(url, init);
  });
  return { calls, restore: () => { globalThis.fetch = real; } };
}
