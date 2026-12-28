# KAIROFORGE AI ULTRA

منصة ويب وAndroid مبنية بـ Express وSQLite وVite وCapacitor.

## الميزات المفعلة

- تسجيل حساب ودخول وخروج آمنين بكلمات مرور مشفرة وJWT.
- قاعدة بيانات SQLite حقيقية للمستخدمين والمحافظات والمعاملات والمحادثات والرسائل.
- ربط Gemini من الخادم، مع الوضع العام والدراسة والترجمة والتلخيص والكتابة والبرمجة.
- رفع صورة PNG/JPEG/WEBP أو PDF إلى Gemini حيث تدعم إصدارة النموذج الملفات.
- سجل محادثات محفوظ لكل مستخدم.
- خصم نقطة واحدة لكل طلب AI ومنع الرصيد السالب.
- سجل معاملات النقاط ولوحة مطور يمكن تفعيلها عبر بريد المطور.
- حماية JSON وContent-Type وحدود حجم الطلبات وRate Limiting.
- واجهة Android عبر Capacitor وواجهة ويب متجاوبة.

## التشغيل المحلي

```bash
npm install
cp .env.example .env
npm run web:build
npm start
```

افتح `http://localhost:3000`.

عيّن على الأقل:

- `JWT_SECRET`: سر عشوائي طويل.
- `GEMINI_API_KEY`: مفتاح Gemini.
- `DEVELOPER_EMAILS`: قائمة بريدية مفصولة بفواصل لصلاحيات المطور.
- `DB_PATH`: مسار قاعدة SQLite الدائم.

لا تضع مفاتيح Gemini في كود الواجهة أو مشروع Android.

## استعادة كلمة المرور

استعادة كلمة المرور لا ترسل رسائل وهمية. عيّن `PASSWORD_RESET_PROVIDER_URL` إلى نقطة HTTP حقيقية تقوم بإرسال البريد، وعيّن `PASSWORD_RESET_PROVIDER_KEY` إن كانت تتطلب Bearer. ترسل الخدمة:

```json
{
  "email": "user@example.com",
  "token": "رمز الاستعادة",
  "expiresInMinutes": 30
}
```

رابط مزود البريد مطلوب قبل أن تعود نقطة `/api/auth/forgot-password` بنجاح.

## مزودو الوسائط

توليد الفيديو لا يحتوي مزوداً وهمياً؛ يحتاج مزوداً حقيقياً ومفتاحاً وتكامل الطلب الخاص به. الصور والصوت والفيديو خارج Gemini تظهر كخدمات غير مفعلة ولا تُعَد ميزات مكتملة.

## Android

```bash
npm run android:sync
npm run android:build
```

APK Debug ينتج في:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

لربط التطبيق بسيرفر منشور، عيّن GitHub secret باسم `KAIROFORGE_API_URL` بعنوان HTTPS الكامل، ثم شغل workflow **Build Android APK**.

Release APK يحتاج keystore وتوقيعًا خاصًا؛ لا يمكن إنشاء بيانات توقيع حقيقية بدون بيانات المالك.

## الاختبارات

```bash
npm test
npm run web:build
```
