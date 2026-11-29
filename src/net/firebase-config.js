// إعدادات تطبيق الويب في Firebase (الخطوة 6أ). هذه القيم ليست سرية: Google تصممها لتكون ظاهرة في الصفحة،
// والحماية في «النطاقات المسموحة» داخل Firebase وفي تحقق الخادم الوسيط من الرمز.
// مشروع Firebase: nabil-ai-fd083 (أنشأه المالك 2026-11-29). لو أُفرغت القيم يختفي زر الدخول بالحساب ويعمل رمز المالك وحده.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB1PAfBdoVVim4xJA88fcdMZ-kD_C5SYMA',
  authDomain: 'nabil-ai-fd083.firebaseapp.com',
  projectId: 'nabil-ai-fd083',
  appId: '1:795811104307:web:cb69d77342811f144a8546',
};

export const accountsEnabled = () => !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.authDomain && FIREBASE_CONFIG.projectId);

// عنوان الخادم الوسيط الافتراضي: المستخدم الذي يدخل بحسابه لا يكتب عنوانًا.
export const DEFAULT_PROXY_URL = 'https://nabil-proxy.nabilai-app.workers.dev';
