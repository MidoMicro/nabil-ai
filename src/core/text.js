// أدوات نصية مشتركة: توحيد الأرقام والمسافات، التقطيع، التطبيع للمطابقة.

const AR_INDIC = '٠١٢٣٤٥٦٧٨٩';
const FA_INDIC = '۰۱۲۳۴۵۶۷۸۹';

/** يحوّل الأرقام العربية-الهندية والفارسية إلى لاتينية، والفاصلة العشرية العربية إلى نقطة، و٪ إلى %. */
export function normalizeDigits(s) {
  if (!s) return '';
  let out = '';
  for (const ch of s) {
    const a = AR_INDIC.indexOf(ch);
    const f = FA_INDIC.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (f >= 0) out += String(f);
    else if (ch === '٫') out += '.';
    else if (ch === '٬') out += ',';
    else if (ch === '٪') out += '%';
    else out += ch;
  }
  return out;
}

/** تطبيع خفيف يحافظ على الطول تقريبًا: مسافات موحدة، شرطات موحدة. */
export function normalizeSpace(s) {
  return (s || '')
    .replace(/[     ]/g, ' ')
    .replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** للمطابقة فقط (لا للعرض): أرقام لاتينية، شرطات موحدة، مسافات موحدة. */
export function matchForm(s) {
  return normalizeSpace(normalizeDigits(s)).replace(/[‐-―−]/g, '-');
}

const STOP_EN = new Set(('the a an of in on at to for and or with by from was were is are be been as that this these those ' +
  'than compared group groups patients participants rate rates incidence prevalence proportion total overall among ' +
  'after before during within between vs versus per n no yes').split(' '));
const STOP_AR = new Set(('في من إلى الى على عن مع بين بعد قبل خلال كان كانت هو هي التي الذي و أو ثم لدى عند ' +
  'نسبة معدل المجموعة مجموعة المرضى المشاركين المشاركون').split(' '));

/** يقطع النص إلى كلمات مع إزالة الترقيم. */
export function tokenize(s) {
  return matchForm(s).toLowerCase()
    .replace(/[^\p{L}\p{N}%.\s-]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.\-]+|[.\-]+$/g, ''))
    .filter(Boolean);
}

/** جذع بسيط للمطابقة: إزالة "ال" والواو العاطفة عربيًا، والجمع البسيط إنجليزيًا. */
export function stem(t) {
  if (/[؀-ۿ]/.test(t)) {
    let x = t.replace(/^(و|ب|ل|ف)(?=ال)/, '');
    x = x.replace(/^ال/, '');
    x = x.replace(/(ة|ات)$/, '');
    return x;
  }
  if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

export function contentTokens(s) {
  return tokenize(s)
    .filter((t) => !/^[\d.%-]+$/.test(t))
    .filter((t) => !STOP_EN.has(t) && !STOP_AR.has(t) && !STOP_AR.has(t.replace(/^ال/, '')))
    .filter((t) => (/[؀-ۿ]/.test(t) ? t.replace(/^ال/, '').length >= 2 : t.length >= 3))
    .map(stem);
}

export function hasArabic(s) {
  return /[؀-ۿ]/.test(s || '');
}

/** يقطع مقتطفًا قصيرًا حول موضع، مع الحفاظ على النص الأصلي كما هو (للتحقق من التطابق). */
export function excerptAround(text, start, end, radius = 70) {
  const s = Math.max(0, start - radius);
  const e = Math.min(text.length, end + radius);
  return text.slice(s, e).trim();
}

/** عدد الخانات العشرية في رقم مكتوب. */
export function decimals(numStr) {
  const i = numStr.indexOf('.');
  return i < 0 ? 0 : numStr.length - i - 1;
}

export async function sha256Hex(buf) {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const h = await subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return 'unavailable';
}

export function uid(prefix = 'id') {
  const r = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${r}`;
}

/** عزل اتجاه النص (لإدراج نص لاتيني داخل جملة عربية دون تشوش الترتيب). */
export const iso = (x) => `\u2068${x}\u2069`;
