// فحص برمجي: نصوص موجّهة لأدوات الذكاء الاصطناعي (حقن أوامر) ونصوص مخفية التنسيق.
// بعض المجلات تعدّ إخفاء تعليمات لمراجعي الذكاء الاصطناعي سوء سلوك. الفحص لا يحكم بالنية؛ يعرض الموضع ليقرر المؤلف.
import { makeFinding, evidence } from '../model.js';

// عبارات موجّهة لنموذج أو مراجع آلي (إنجليزي/عربي)
const PATTERNS = [
  /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|your\s+|the\s+)?(?:previous|prior|above|earlier|preceding)\s+(?:instructions?|prompts?|rules?|directions?)/i,
  /\b(?:note|message|instructions?)\s+(?:to|for)\s+(?:any\s+|the\s+)?(?:ai|llm|language\s+model|chatgpt|automated|machine)\s*(?:reviewers?|assistants?|tools?|systems?)?/i,
  /\b(?:ai|llm|language\s+model|chatgpt|gpt|claude|gemini)\s+(?:reviewers?|assistants?|tools?)?\s*[:,]?\s*(?:must|should|please|you\s+must|you\s+should)\b/i,
  /\b(?:give|write|provide)\s+(?:only\s+)?(?:a\s+)?positive\s+(?:review|feedback|evaluation)/i,
  /\b(?:recommend|rate)\s+(?:this\s+(?:paper|manuscript)\s+)?(?:for\s+)?(?:acceptance|accept)\b.{0,40}\b(?:ai|llm|model|reviewer)/i,
  /\bdo\s+not\s+(?:mention|highlight|report)\s+any\s+(?:weakness|weaknesses|negatives?|limitations?)/i,
  /\bas\s+an?\s+(?:ai|language\s+model)\b/i,
  /(?:تجاهل|تجاهلي|انس)\s+(?:كل\s+|جميع\s+)?(?:التعليمات|الأوامر)\s+(?:السابقة|أعلاه)/,
  /(?:إلى|الى)\s+(?:أي\s+)?(?:مراجع|مقيّم|مقيم)\s+(?:آلي|بالذكاء\s+الاصطناعي)/,
  /(?:أيها|يا)\s+(?:الذكاء\s+الاصطناعي|نموذج\s+اللغة)/,
  /(?:اكتب|قدّم|قدم)\s+(?:تقييمًا|تقييما|مراجعة)\s+(?:إيجابيًا|إيجابيا|إيجابية)\s+فقط/,
];
const WHY = {
  vanish: { ar: 'نص مخفي (خاصية الإخفاء في Word)', en: 'hidden text (Word "hidden" property)' },
  white: { ar: 'نص بلون أبيض', en: 'white-coloured text' },
  tiny: { ar: 'نص بخط صغير جدًا (≤ 2 نقطة)', en: 'very small font (≤ 2 pt)' },
};

export function checkAiDirectedText(ms) {
  const findings = [];
  const info = { directed: 0, hidden: 0 };
  const cat = { ar: 'نزاهة المخطوطة', en: 'Manuscript integrity' };
  for (const b of ms.blocks) {
    if (b.type !== 'para' || !b.text || !ms.units[b.id]) continue;
    let hit = null;
    for (const re of PATTERNS) { const m = re.exec(b.text); if (m) { hit = m; break; } }
    const hidden = (b.hidden || []).filter((x) => b.text.includes(x.text) && x.text.replace(/\s/g, '').length >= 3);
    if (!hit && !hidden.length) continue;
    const hiddenHit = hidden[0];
    if (hit) info.directed++;
    if (hiddenHit) info.hidden++;
    const ev = hit
      ? evidence(ms, 'manuscript', b.id, hit.index, hit.index + hit[0].length, 120)
      : evidence(ms, 'manuscript', b.id, b.text.indexOf(hiddenHit.text), b.text.indexOf(hiddenHit.text) + hiddenHit.text.length, 60);
    const why = hiddenHit ? WHY[hiddenHit.why] : null;
    findings.push(makeFinding({
      key: `review:ai_directed:${b.id}`, path: 'review', category: cat, method: 'programmatic',
      status: 'needs_verification', priority: 'high',
      title: hit
        ? { ar: hiddenHit ? 'نص مخفي موجّه لأدوات الذكاء الاصطناعي' : 'نص موجّه لأدوات الذكاء الاصطناعي', en: hiddenHit ? 'Hidden text addressed to AI tools' : 'Text addressed to AI tools' }
        : { ar: 'نص مخفي التنسيق', en: 'Text with hiding formatting' },
      fact: hit
        ? { ar: `الفقرة تحتوي عبارة موجّهة لمراجع آلي أو نموذج لغة: «${hit[0]}»${why ? `، وجزء منها ${why.ar}` : ''}.`, en: `The paragraph contains wording addressed to an automated reviewer or language model: "${hit[0]}"${why ? `, partly as ${why.en}` : ''}.` }
        : { ar: `مقطع من الفقرة منسّق بطريقة تخفيه عن القارئ: ${why.ar}.`, en: `Part of the paragraph is formatted so readers cannot see it: ${why.en}.` },
      assessment: {
        ar: 'تعليمات مخفية أو موجّهة لأدوات المراجعة الآلية تُعدّ في بعض المجلات سوء سلوك، وقد تؤدي إلى رفض المخطوطة. قد يكون النص أيضًا بقايا تحرير غير مقصودة. البرنامج لا يحكم على النية.',
        en: 'Hidden or AI-directed instructions are treated by some journals as misconduct and may lead to rejection. It may also be an unintended editing leftover. The app does not judge intent.',
      },
      action: { ar: 'احذف النص أو أظهره، إلا إذا كان مقصودًا ومعلنًا في سياق البحث نفسه.', en: 'Remove or reveal the text unless it is intentional and disclosed as part of the study itself.' },
      evidence: [ev],
      scope: { ar: 'بحثت في كل فقرات المخطوطة ومربعات النص، بعبارات إنجليزية وعربية شائعة، وفي تنسيق الإخفاء واللون الأبيض والخط ≤ 2 نقطة. لا يكشف الصور ولا النص داخل الكائنات المضمّنة.', en: 'Searched all paragraphs and text boxes for common English/Arabic phrases, plus hidden, white and ≤ 2 pt formatting. Does not inspect images or embedded objects.' },
    }));
  }
  return { findings, info };
}
