// الحساب (الخطوة 6أ): الدخول بـ Google أو برابط على الإيميل عبر Firebase Authentication.
// مكتبة Firebase تُحمَّل عند الحاجة فقط (لا تثقل فتح الموقع لمن لا يدخل).
// المخطوطات لا علاقة لها بالحساب: تبقى في IndexedDB على هذا المتصفح. الحساب للهوية فقط.
import { FIREBASE_CONFIG, accountsEnabled } from './firebase-config.js';

const CACHE_KEY = 'nabil-ai-account';      // { email } لعرض الحالة فورًا قبل تحميل المكتبة
const PENDING_KEY = 'nabil-ai-signin-email'; // الإيميل الذي أُرسل إليه رابط الدخول

const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } },
};

let fb = null;          // { auth, mod }
let readyPromise = null;
const listeners = new Set();

/** حالة الحساب المعروفة الآن، بلا انتظار: { email } أو null. */
export const cachedAccount = () => (accountsEnabled() ? ls.get(CACHE_KEY) : null);
export const onAccountChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => { for (const fn of listeners) { try { fn(cachedAccount()); } catch { /* */ } } };

/** يحمّل Firebase مرة واحدة، ويكمل الدخول إن فُتحت الصفحة من رابط الإيميل. */
export function initAccount() {
  if (!accountsEnabled()) return Promise.resolve(null);
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const [{ initializeApp }, mod] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const auth = mod.getAuth(initializeApp(FIREBASE_CONFIG));
    fb = { auth, mod };
    await new Promise((resolve) => {
      let first = true;
      mod.onAuthStateChanged(auth, (u) => {
        ls.set(CACHE_KEY, u ? { email: u.email || '' } : null);
        emit();
        if (first) { first = false; resolve(); }
      });
    });
    await completeEmailLink().catch(() => { /* تُعرض في الإعدادات */ });
    return fb;
  })();
  return readyPromise;
}

/** هل هذا العنوان رابط دخول من الإيميل؟ إن كان، أكمل الدخول ثم نظّف العنوان. */
async function completeEmailLink() {
  const { auth, mod } = fb;
  if (!mod.isSignInWithEmailLink(auth, location.href)) return false;
  // الإيميل محفوظ إن فُتح الرابط على نفس المتصفح؛ وإلا نسأل عنه (حماية Firebase من فتح الرابط على جهاز غريب)
  let email = ls.get(PENDING_KEY);
  if (!email) email = (prompt('اكتب الإيميل الذي أرسلت إليه رابط الدخول / Enter the email the sign-in link was sent to') || '').trim();
  if (!email) return false;
  try {
    await mod.signInWithEmailLink(auth, email, location.href);
    ls.set(PENDING_KEY, null);
  } finally {
    history.replaceState(null, '', location.pathname + (location.hash || '#settings'));
  }
  return true;
}

export async function signInWithGoogle() {
  const { auth, mod } = await initAccount();
  const provider = new mod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await mod.signInWithPopup(auth, provider);
}

export async function sendEmailLink(email) {
  const { auth, mod } = await initAccount();
  await mod.sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
  ls.set(PENDING_KEY, email);
}

export async function signOutAccount() {
  if (!accountsEnabled()) return;
  const { auth, mod } = await initAccount();
  await mod.signOut(auth);
  ls.set(CACHE_KEY, null);
  emit();
}

/** رمز الدخول الحالي لإرساله مع طلبات الذكاء، أو null إن لم يدخل المستخدم. */
export async function idToken() {
  if (!accountsEnabled() || !cachedAccount()) return null;
  const { auth } = await initAccount();
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}
