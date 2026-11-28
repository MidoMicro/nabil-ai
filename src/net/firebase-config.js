// إعدادات تطبيق الويب في Firebase (الخطوة 6أ). هذه القيم ليست سرية: Google تصممها لتكون ظاهرة في الصفحة،
// والحماية في «النطاقات المسموحة» داخل Firebase وفي تحقق الخادم الوسيط من الرمز.
// تبقى فارغة حتى ينشئ المالك مشروع Firebase؛ وما دامت فارغة يختفي زر الدخول بالحساب ويعمل رمز المالك وحده.
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};

export const accountsEnabled = () => !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.authDomain && FIREBASE_CONFIG.projectId);

// عنوان الخادم الوسيط الافتراضي: المستخدم الذي يدخل بحسابه لا يكتب عنوانًا.
export const DEFAULT_PROXY_URL = 'https://nabil-proxy.nabilai-app.workers.dev';
