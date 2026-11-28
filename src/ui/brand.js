// علامة Nabil AI. المصدر المعتمد لملفات الشعار: مستندات المشروع claude/brand/*.svg،
// وتفاصيل الاستخدام والألوان في claude/05-الهوية-البصرية-الشعار-والألوان.md.
// الرسمة هنا هي «الأيقونة» (الرسمة وحدها) لأن الاسم مكتوب بجوارها نصًا في الترويسة.
// فقاعة مفرغة بسطرين = تعليق المحكّم · فقاعة ممتلئة بعلامة صح = رد موثّق.
import { h } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

const BUBBLE_OUT = 'M26 18H64Q74 18 74 28V54Q74 64 64 64H40L26 76V64Q16 64 16 54V28Q16 18 26 18Z';
const LINES = 'M28 34H60M28 46H50';
const BUBBLE_FILL = 'M58 50H96Q106 50 106 60V84Q106 94 96 94V106L82 94H58Q48 94 48 84V60Q48 50 58 50Z';
const CHECK = 'M64 72L73 81L90 62';

/**
 * @param {{variant?: 'light'|'dark', title?: string}} o
 * variant light: على الخلفيات الفاتحة (أزرق + صح كهرماني) — النسخة الأساسية.
 * variant dark: على الخلفيات الكحلي (أبيض + فقاعة كهرمانية).
 */
export function brandMark({ variant = 'light', title = 'Nabil AI' } = {}) {
  const c = variant === 'dark'
    ? { stroke: '#FFFFFF', fill: '#E8A33D', check: '#0F2E44' }
    : { stroke: '#1F5F8B', fill: '#1F5F8B', check: '#E8A33D' };
  const svg = el('svg', { viewBox: '10 12 102 100', role: 'img', 'aria-label': title, focusable: 'false' });
  svg.appendChild(el('path', { d: BUBBLE_OUT, fill: 'none', stroke: c.stroke, 'stroke-width': '7', 'stroke-linejoin': 'round' }));
  svg.appendChild(el('path', { d: LINES, stroke: c.stroke, 'stroke-width': '6', 'stroke-linecap': 'round' }));
  svg.appendChild(el('path', { d: BUBBLE_FILL, fill: c.fill }));
  svg.appendChild(el('path', { d: CHECK, fill: 'none', stroke: c.check, 'stroke-width': '8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return h('span', { class: 'logo' }, svg);
}
