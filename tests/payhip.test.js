// 6ج: إشعارات Payhip. الحماية: رمز سري في العنوان + توقيع (SHA-256 لمفتاح الـ API).
// كل عملية تُسجَّل مرة واحدة؛ الاسترداد يسحب الرصيد غير المصروف فقط؛ المنتج المجهول لا يضيف شيئًا ويُعلَّم للمراجعة.
import { describe, it, expect, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import worker from '../worker/nabil-proxy.js';
import { makeD1 } from './helpers/d1.js';

const KEY = 'payhip-api-key-test';
const SIG = createHash('sha256').update(KEY).digest('hex');
const TOKEN = 'tok_9f8e7d6c5b4a';
let env;
beforeEach(() => {
  env = { ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'owner-code', ALLOWED_ORIGINS: 'https://nabilai.app', DB: makeD1(), PAYHIP_API_KEY: KEY, PAYHIP_WEBHOOK_TOKEN: TOKEN,
    PAYHIP_PRODUCTS: JSON.stringify({ OFR1: { credits: 1, offer: true }, PK05: { credits: 5 }, PK20: { credits: 20 } }) };
});
const hook = async (body, token = TOKEN) => {
  const r = await worker.fetch(new Request(`https://w.test/v1/payhip/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const paid = (over = {}) => ({ id: 'TX1', email: 'Buyer@Uni.edu', currency: 'USD', price: 900, items: [{ product_id: '111', product_key: 'PK05', product_name: '5 manuscripts', quantity: '1' }], type: 'paid', signature: SIG, ...over });
const admin = async () => {
  const r = await worker.fetch(new Request('https://w.test/v1/admin/users', { method: 'POST', headers: { Origin: 'https://nabilai.app', 'X-Nabil-Access': 'owner-code', 'Content-Type': 'application/json' }, body: '{}' }), env);
  return r.json();
};
const credits = async (email = 'buyer@uni.edu') => {
  try { return (await env.DB.prepare('SELECT credits FROM users WHERE email = ?').bind(email).first())?.credits; } catch { return undefined; } // الرفض قبل أي كتابة: لا جداول أصلًا
};

describe('Payhip: الدفع', () => {
  it('دفع صحيح ⟵ يضيف رصيد الباقة للإيميل (بأحرف صغيرة) ويسجّله في الدفتر والمدفوعات', async () => {
    const r = await hook(paid());
    expect(r).toMatchObject({ status: 200, body: { ok: true, credited: 5 } });
    expect(await credits()).toBe(5);
    const a = await admin();
    expect(a.ledger[0]).toMatchObject({ email: 'buyer@uni.edu', delta: 5, reason: 'payhip_paid', ref: 'TX1' });
    expect(a.payments[0]).toMatchObject({ txn_id: 'TX1', credits: 5, price: 900, status: 'credited' });
  });

  it('الإرسال المكرر للعملية نفسها لا يضيف رصيدًا مرتين', async () => {
    await hook(paid());
    const r = await hook(paid());
    expect(r.body).toMatchObject({ ok: true, duplicate: true });
    expect(await credits()).toBe(5);
  });

  it('الكمية تُضرب في رصيد الباقة؛ وعدة منتجات تُجمع', async () => {
    await hook(paid({ items: [{ product_key: 'PK05', quantity: '2' }, { product_key: 'PK20', quantity: '1' }] }));
    expect(await credits()).toBe(30);
  });

  it('العرض الأول: مخطوطة واحدة ويُعلَّم الإيميل؛ شراؤه مرة ثانية يُضاف ويُعلَّم للمراجعة', async () => {
    await hook(paid({ id: 'TXA', price: 150, items: [{ product_key: 'OFR1', quantity: '3' }] }));
    expect(await credits()).toBe(1); // الكمية لا تضاعف العرض
    expect(await env.DB.prepare('SELECT offer_used, offer_credits FROM users WHERE email = ?').bind('buyer@uni.edu').first()).toMatchObject({ offer_used: 1, offer_credits: 1 });
    await hook(paid({ id: 'TXB', price: 150, items: [{ product_key: 'OFR1', quantity: '1' }] }));
    expect(await credits()).toBe(2);
    expect((await admin()).ledger[0].note).toContain('العرض الأول اشتُري مرة أخرى');
  });

  it('منتج غير معرَّف ⟵ لا رصيد، والعملية مسجَّلة للمراجعة', async () => {
    const r = await hook(paid({ items: [{ product_key: 'ZZZZ', quantity: '1' }] }));
    expect(r.body.credited).toBe(0);
    const a = await admin();
    expect(a.payments[0].status).toBe('unknown_product');
    expect(a.ledger[0].note).toContain('ZZZZ');
  });

  it('رمز العنوان خاطئ ⟵ 404 بلا أي أثر؛ التوقيع خاطئ ⟵ 401 بلا أي أثر', async () => {
    expect((await hook(paid(), 'wrong')).status).toBe(404);
    expect((await hook(paid({ signature: 'x'.repeat(64) }))).status).toBe(401);
    expect(await credits()).toBeUndefined();
  });

  it('التوقيع بأحرف كبيرة مقبول (نفس القيمة)', async () => {
    expect((await hook(paid({ signature: SIG.toUpperCase() }))).body.credited).toBe(5);
  });

  it('بلا إعداد Payhip ⟵ 501 ولا شيء يُضاف', async () => {
    env.PAYHIP_API_KEY = '';
    expect((await hook(paid())).status).toBe(501);
  });

  it('لا يحتاج Origin (يأتي من خادم Payhip)، ومسار الإشعار لا يقبل GET', async () => {
    const r = await worker.fetch(new Request(`https://w.test/v1/payhip/${TOKEN}`), env);
    expect(r.status).toBe(404);
  });

  it('المشتري لم يسجّل بعد ⟵ الرصيد ينتظره على إيميله ويظهر عند أول دخول', async () => {
    await hook(paid({ email: 'later@x.org' }));
    expect(await credits('later@x.org')).toBe(5);
  });
});

describe('Payhip: الاسترداد', () => {
  it('استرداد كامل ⟵ يُسحب رصيد الباقة؛ وتكراره لا يسحب مرة ثانية', async () => {
    await hook(paid());
    const r = await hook({ ...paid(), type: 'refunded', amount_refunded: 900 });
    expect(r.body).toMatchObject({ ok: true, removed: 5 });
    expect(await credits()).toBe(0);
    expect((await hook({ ...paid(), type: 'refunded', amount_refunded: 900 })).body.duplicate).toBe(true);
    expect((await admin()).payments[0].status).toBe('refunded');
  });

  it('استرداد جزئي ⟵ يُسحب بالنسبة، ثم الباقي عند الاسترداد الكامل', async () => {
    await hook(paid({ items: [{ product_key: 'PK20', quantity: '1' }], price: 4000 }));
    await hook({ ...paid(), type: 'refunded', price: 4000, amount_refunded: 1000 });
    expect(await credits()).toBe(15);
    await hook({ ...paid(), type: 'refunded', price: 4000, amount_refunded: 4000 });
    expect(await credits()).toBe(0);
  });

  it('رصيد صُرف على مشاريع لا يُسحب (لا ينزل تحت الصفر)، ويُكتب ذلك في الدفتر', async () => {
    await hook(paid());
    await env.DB.prepare('UPDATE users SET credits = 2 WHERE email = ?').bind('buyer@uni.edu').run();
    const r = await hook({ ...paid(), type: 'refunded', amount_refunded: 900 });
    expect(r.body.removed).toBe(2);
    expect(await credits()).toBe(0);
    expect((await admin()).ledger[0].note).toContain('صُرف على مشاريع');
  });

  it('استرداد لعملية غير مسجَّلة ⟵ لا سحب، وسطر للمراجعة', async () => {
    const r = await hook({ ...paid({ id: 'NOPE' }), type: 'refunded', amount_refunded: 900 });
    expect(r.body.unknownTransaction).toBe(true);
    expect((await admin()).ledger[0].note).toContain('غير مسجَّلة');
  });
});

describe('تطابق باقات الواجهة مع منطق الخادم', () => {
  it('كل باقة في store-config لها مفتاح وعدد مخطوطات، والعرض واحد فقط بمخطوطة واحدة', async () => {
    const { PACKAGES } = await import('../src/net/store-config.js');
    expect(PACKAGES.map((p) => [p.key, p.credits, !!p.offer])).toEqual([['cU2qD', 1, true], ['oXbVh', 5, false], ['jIp6F', 20, false]]);
  });
});
