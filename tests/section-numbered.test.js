// 1د: عناوين مرقّمة بلا نمط عنوان في Word (قالب MDPI). بدونها يُحسب المتن امتدادًا للمقدمة
// ويصير موضع الدليل مضللًا — وهو ما ظهر على مخطوطة ANDV الحقيقية.
import { describe, it, expect } from 'vitest';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { readDocx } from '../src/readers/docx.js';
import { looksLikeNumberedHeading } from '../src/readers/sections.js';

const plain = (text, bold = false) => new Paragraph({ children: [new TextRun({ text, bold })] });

async function build(lines) {
  const doc = new Document({ sections: [{ children: lines.map((l) => plain(l)) }] });
  const buf = await Packer.toBuffer(doc);
  return readDocx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { fileName: 'm.docx', version: 1 });
}

describe('تمييز العنوان المرقّم', () => {
  it('يقبل عناوين القالب المرقّمة', () => {
    for (const t of ['3.1. Reservoir Spillover', '2. Virology and Pathogenesis', '4.2 Person-to-Person Transmission'])
      expect(looksLikeNumberedHeading(t, {})).toBe(true);
  });

  it('يرفض ما ليس عنوانًا', () => {
    expect(looksLikeNumberedHeading('2. The data show that transmission occurred in several documented clusters across the region.', {})).toBe(false);
    expect(looksLikeNumberedHeading('1. First we collected samples. Then we sequenced them.', {})).toBe(false);
    expect(looksLikeNumberedHeading('3.1. Reservoir Spillover', { numbered: true })).toBe(false); // قائمة Word مرقّمة تلقائيًا
    expect(looksLikeNumberedHeading('Reservoir Spillover', {})).toBe(false); // بلا رقم
    expect(looksLikeNumberedHeading('2026. A long year', {})).toBe(true); // رقم سنة يمر — مقبول: الضرر محدود
  });
});

describe('موضع الدليل في مستند بعناوين مرقّمة غير منسّقة', () => {
  it('الفقرة بعد «3.1.» لا تُنسب إلى المقدمة', async () => {
    const map = await build([
      'Abstract',
      'This review summarises what is known about the virus and its transmission routes.',
      '1. Introduction',
      'Hantavirus disease remains a concern in southern South America.',
      '3.1. Reservoir Spillover',
      'Rodent populations fluctuate with seed masting and this drives spillover events.',
      '8. Conclusion',
      'Further work is needed on the determinants of transmission.',
    ]);
    const units = Object.values(map.units);
    const intro = units.find((u) => u.text.startsWith('Hantavirus disease'));
    const spill = units.find((u) => u.text.startsWith('Rodent populations'));
    expect(intro.section).toBe('introduction');
    expect(spill.section).not.toBe('introduction');
    expect(spill.sectionLabel).toContain('Reservoir Spillover');
    expect(spill.label.en).toContain('Reservoir Spillover');
    expect(units.find((u) => u.text.startsWith('Further work')).section).toBe('conclusion');
  });

  it('فقرة تبدأ برقم وتكمل جملة تبقى في قسمها', async () => {
    const map = await build([
      '1. Introduction',
      'Background text for the study area and its rodent reservoirs.',
      '2. Of the 30 clusters reported to date, most involved household contacts and prolonged exposure.',
    ]);
    const u = Object.values(map.units).find((x) => x.text.startsWith('2. Of the 30'));
    expect(u.section).toBe('introduction');
  });
});
