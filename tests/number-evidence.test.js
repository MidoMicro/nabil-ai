// 1د: رقم صحيح موجود في موضع أُرسل في الدفعة لكن النموذج لم يدرجه ضمن الأدلة.
// قبل الإصلاح كانت الملاحظة تُحجب كلها («رقم غير موجود في الأدلة») فتضيع ملاحظات صحيحة.
import { describe, it, expect } from 'vitest';
import { buildPacket, verifyContextual, locateNumber } from '../src/ai/contextual.js';

const map = {
  fileName: 'm.docx', version: 1,
  units: {
    P1: { id: 'P1', kind: 'para', section: 'abstract', text: 'Cases were reported from 23 countries during the outbreak period.', label: { ar: 'أ', en: 'A' } },
    P2: { id: 'P2', kind: 'para', section: 'body', text: 'Contacts were traced across 32 countries and territories by the response teams.', label: { ar: 'ب', en: 'B' } },
    P3: { id: 'P3', kind: 'para', section: 'conclusion', text: 'Coordination between national agencies was essential throughout.', label: { ar: 'ج', en: 'C' } },
  },
};
const packet = buildPacket(map);
const finding = (evidence) => ({
  findings: [{
    category: 'consistency', status: 'needs_verification', priority: 'medium',
    title: 'Country counts differ', fact: 'One paragraph reports 23 countries while another reports 32 countries, without explaining the difference.',
    assessment: 'These may describe different things.', action: 'Clarify.', evidence,
  }],
});

describe('أرقام من مواضع الدفعة', () => {
  it('locateNumber يجد الموضع الحامل للرقم ولا يقبل جزءًا من رقم أطول', () => {
    expect(locateNumber('32', packet.units, map).id).toBe('P2');
    expect(locateNumber('3', packet.units, map)).toBe(null);
    expect(locateNumber('99', packet.units, map)).toBe(null);
  });

  it('تُقبل الملاحظة ويُضاف الموضع الحامل للرقم إلى الأدلة بدل حجبها', () => {
    const r = verifyContextual(finding([
      { id: 'P1', quote: 'reported from 23 countries' },
      { id: 'P3', quote: 'Coordination between national agencies' },
    ]), map, packet, { lang: 'en' });
    expect(r.rejected).toEqual([]);
    expect(r.findings).toHaveLength(1);
    const ids = r.findings[0].evidence.map((e) => e.unitId);
    expect(ids).toContain('P2');
    // المقتطف المضاف حرفي من نص الموضع
    const added = r.findings[0].evidence.find((e) => e.unitId === 'P2');
    expect(map.units.P2.text).toContain(added.excerpt);
    expect(added.excerpt).toContain('32');
  });

  it('رقم لا يوجد في أي موضع مرسل يبقى سببًا للحجب', () => {
    const r = verifyContextual({ findings: [{ ...finding([]).findings[0],
      fact: 'One paragraph reports 23 countries while another reports 77 countries.',
      evidence: [{ id: 'P1', quote: 'reported from 23 countries' }, { id: 'P3', quote: 'Coordination between national agencies' }] }] },
    map, packet, { lang: 'en' });
    expect(r.findings).toHaveLength(0);
    expect(r.rejected[0].reasons.join()).toContain('number_not_in_evidence:77');
  });
});
