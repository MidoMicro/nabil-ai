# تشغيل الخادم الوسيط على Cloudflare (خطوة بخطوة)

الخادم الوسيط هو «الخزنة» التي يُحفظ فيها مفتاح Claude API. الموقع نفسه لا يرى المفتاح أبدًا.

## 1) إنشاء الـ Worker
1. ادخل على https://dash.cloudflare.com
2. من القائمة: **Compute (Workers)** ← **Workers & Pages** ← **Create** ← **Create Worker** (أو **Start with Hello World**).
3. سمّه: `nabil-proxy` ثم **Deploy**.
4. اضغط **Edit code**، امسح كل الكود الموجود، والصق محتوى الملف `worker/nabil-proxy.js` كاملًا، ثم **Deploy**.
5. انسخ عنوان الـ Worker (يشبه `https://nabil-proxy.<اسمك>.workers.dev`).

## 2) الإعدادات والأسرار
من صفحة الـ Worker: **Settings** ← **Variables and Secrets** ← **Add**:

| الاسم | النوع | القيمة |
|---|---|---|
| `ALLOWED_ORIGINS` | Text | `https://midomicro.github.io` |
| `ACCESS_CODE` | **Secret** | رمز دخول تختاره أنت (12 حرفًا على الأقل، أرقام وحروف). احفظه عندك. |
| `ANTHROPIC_API_KEY` | **Secret** | مفتاح Claude API — يُنشأ من console.anthropic.com ويُلصق هنا مباشرة |
| `MODEL` | Text (اختياري) | `claude-sonnet-5-5` |
| `FIREBASE_PROJECT_ID` | Text (اختياري، 6أ) | معرّف مشروع Firebase (`projectId`). يفعّل دخول المستخدمين بحساباتهم. |
| `ALLOWED_EMAILS` | Text (اختياري، 6أ) | إيميلات مسموح لها بالذكاء، مفصولة بفواصل. **يُتجاهل إذا رُبطت قاعدة D1** (6ب). |
| `MONTHLY_BUDGET_USD` | Text (اختياري، 7أ) | الحد الشهري بالدولار لتنبيه صفحة الإدارة (افتراضي `10`). اجعله نفس حد Claude Console. |
| `PRICES` | Text (اختياري، 7أ) | لو تغيّرت أسعار Claude: JSON بالدولار لكل مليون توكن، مثل `{"claude-sonnet-5-5":[2,10]}`. |
| `OPENAI_API_KEY` | **Secret** (اختياري، 7ج) | مفتاح OpenAI. يفعّل ChatGPT بديلًا احتياطيًا تلقائيًا عند تعطل Claude أو نفاد رصيده. |
| `OPENAI_MODEL` | Text (اختياري) | الافتراضي `gpt-6-sol` (والترجمة `OPENAI_SMALL_MODEL`، الافتراضي `gpt-6-luna`). |
| `AI_ROUTES` | Text (اختياري) | JSON يجعل ChatGPT أساسيًا لفحوص معينة، مثل `{"replies":"openai"}`. المفاتيح: contextual, translate, replies, citations, assistant, academic, أو `*` للكل. |
| `AI_FALLBACK` | Text (اختياري) | `off` يوقف التحويل الاحتياطي. |

**الرصيد (6ب):** أنشئ قاعدة D1 (Storage & Databases ← D1 ← Create، الاسم `nabil-credits`)، ثم في الـWorker: Settings ← Bindings ← Add ← D1 database، اسم المتغير **`DB`**، واختر القاعدة. الجداول تُنشأ تلقائيًا عند أول طلب. الإدارة من صفحة `#admin` في الموقع برمز المدير. **التكاليف (7أ):** جدول `ai_usage` يُنشأ تلقائيًا أيضًا، ويسجل لكل طلب ذكاء ناجح التوكنز والتكلفة (بلا أي نص).

ثم **Deploy**.

> ⚠️ المفتاح يُنسخ من Claude Console ويُلصق هنا فقط. لا يُرسل في أي محادثة أو بريد، ولا يُكتب في الموقع.

## 3) الربط من Nabil AI
1. افتح الموقع ← **الإعدادات** (أيقونة الترس).
2. **عنوان الخادم الوسيط**: عنوان الـ Worker من الخطوة 1.
3. **رمز الدخول**: نفس `ACCESS_CODE`.
4. **حفظ** ثم **اختبار الاتصال** → يجب أن تظهر «الخادم يعمل ومضبوط».

## الأمان
- الخادم يقبل الطلبات من `ALLOWED_ORIGINS` فقط، ومع رمز الدخول الصحيح فقط.
- حد أقصى لحجم النص في كل طلب (نحو 8000 حرف).
- لا يُسجَّل نص المخطوطة.
- الحد الشهري للصرف مضبوط في Claude Console (10 دولار) كحماية إضافية.
- لإيقاف كل شيء فورًا: احذف `ANTHROPIC_API_KEY` من Cloudflare، أو عطّل المفتاح من Claude Console.


**الدفع عبر Payhip (6ج):**
| المتغير | النوع | القيمة |
|---|---|---|
| `PAYHIP_API_KEY` | Secret | من Payhip ← Settings ← Developer |
| `PAYHIP_WEBHOOK_TOKEN` | Secret | نص عشوائي طويل (حروف وأرقام) — جزء من عنوان الإشعار |
| `PAYHIP_PRODUCTS` | Text | JSON: `{"<product_key>": {"credits": 5}, "<key>": {"credits": 1, "offer": true}}` |

عنوان الإشعار في Payhip ← Settings ← Developer ← Webhooks: `https://nabil-proxy.nabilai-app.workers.dev/v1/payhip/<PAYHIP_WEBHOOK_TOKEN>` مع حدثي `paid` و`refunded`.
والواجهة تعرض الباقات من `src/net/store-config.js` (`PACKAGES`)؛ يجب أن تطابق `PAYHIP_PRODUCTS`.
