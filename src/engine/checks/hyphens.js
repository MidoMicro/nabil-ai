// فحص برمجي: كلمات مقطوعة بشرطة في وسطها (syn-drome, out-break).
// أصلها غالبًا نسخ نص من PDF مُنسَّق بفصل المقاطع في آخر السطر. المحكّمون يطلبون إزالتها.
// القاعدة متحفظة: لا تُرصد الكلمة إلا إذا كان شكلها الموصول موجودًا فعلًا في المخطوطة نفسها،
// فلا تُرصد المركّبات المشروعة مثل rodent-to-human أو well-documented.
import { makeFinding, evidence } from '../model.js';

const WORD_RE = /\b([A-Za-z]{2,})-([a-z]{2,})\b/g;
const PLAIN_RE = /\b[A-Za-z]{4,}\b/g;

const cat = { ar: 'لغة المخطوطة وتنسيقها', en: 'Manuscript language and formatting' };

export function checkHyphens(ms) {
  const findings = [];
  const paras = ms.blocks.filter((b) => b.type === 'para' && b.text && ms.units[b.id]);
  const body = paras.filter((b) => b.section !== 'references');

  // كل الكلمات الموصولة الموجودة في المستند (بما فيها المراجع: العنوان نفسه دليل على الشكل الصحيح)
  const joined = new Set();
  for (const b of paras) for (const m of b.text.matchAll(PLAIN_RE)) joined.add(m[0].toLowerCase());

  const hits = [];
  for (const b of body) {
    for (const m of b.text.matchAll(WORD_RE)) {
      if (!joined.has((m[1] + m[2]).toLowerCase())) continue;
      hits.push({ block: b, text: m[0], index: m.index });
    }
  }
  const info = { count: hits.length, words: [...new Set(hits.map((h) => h.text))] };
  if (!hits.length) return { findings, info };

  const first = hits[0];
  const list = info.words.slice(0, 12).join('، ') + (info.words.length > 12 ? ` …(+${info.words.length - 12})` : '');
  findings.push(makeFinding({
    key: 'review:broken_hyphens',
    path: 'review',
    category: cat,
    method: 'programmatic',
    status: 'needs_edit',
    priority: 'medium',
    title: { ar: `${hits.length} كلمة مقطوعة بشرطة في وسطها`, en: `${hits.length} word(s) split by an internal hyphen` },
    fact: {
      ar: `وُجدت ${hits.length} حالة لكلمة مكتوبة بشرطة بين مقطعيها، وشكلها الموصول موجود في المخطوطة نفسها: ${list}.`,
      en: `${hits.length} occurrence(s) of a word written with a hyphen between its syllables, while the joined form appears elsewhere in the same manuscript: ${list}.`,
    },
    assessment: {
      ar: 'هذه الشرطات تنتج عادة من نسخ نص من ملف PDF يفصل المقاطع في نهاية السطر. المركّبات المشروعة مثل rodent-to-human غير مشمولة لأن شكلها الموصول غير موجود في النص.',
      en: 'These hyphens usually come from copying text out of a PDF that breaks words at line ends. Legitimate compounds such as rodent-to-human are not included, because their joined form does not occur in the text.',
    },
    action: {
      ar: 'استخدم البحث والاستبدال في Word لوصل كل كلمة من القائمة، وراجع كل حالة قبل الاستبدال حتى لا تُوصل شرطة مقصودة.',
      en: 'Use find-and-replace in Word to join each word in the list, checking each case first so an intentional hyphen is not removed.',
    },
    evidence: [evidence(ms, 'manuscript', first.block.id, first.index, first.index + first.text.length, 60)],
    scope: {
      ar: 'بحثت في كل فقرات المخطوطة عدا قائمة المراجع، وقصرت الرصد على الكلمات التي يوجد شكلها الموصول في المستند. النص داخل الصور خارج النطاق.',
      en: 'Searched all manuscript paragraphs except the reference list, limited to words whose joined form occurs in the document. Text inside images is out of scope.',
    },
  }));
  return { findings, info };
}
