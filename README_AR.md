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

## النشر الدائم على Railway

المستودع يتضمن `railway.json` لبناء الويب، وتشغيل Express، وفحص `/api/health` وإعادة التشغيل عند فشل الخدمة. النشر الفعلي يحتاج حساب Railway ومشروعاً ضمنه؛ لا يمكن إنشاء استضافة دائمة من رابط تحويل منفذ محلي.

1. أنشئ مشروع Railway من مستودع GitHub هذا، واختر خدمة التطبيق من الفرع `main`.
2. أضف Volume دائم للخدمة واربطه على `/data`.
3. أضف Variables التالية في إعدادات الخدمة:
   - `NODE_ENV=production`
   - `DB_PATH=/data/kairoforge.sqlite`
   - `JWT_SECRET`: سر عشوائي فريد بطول 32 محرفاً أو أكثر.
   - `GEMINI_API_KEY`: مفتاح Gemini حقيقي؛ لا تضعه في GitHub أو APK.
   - `ALLOWED_ORIGIN=https://localhost,http://localhost`، وأضف دومين الويب المنشور إن كان مختلفاً.
   - `DEVELOPER_EMAILS`: بريد المطور، إن لزم.
4. أنشئ نطاق Railway عامّاً للخدمة من Settings → Networking → Generate Domain.
5. تحقق من `https://<domain>/api/health`، ثم ضع عنوان النطاق في GitHub Actions secret باسم `KAIROFORGE_API_URL` وأعد بناء APK.

الخادم يرفض التشغيل في وضع production إذا غاب `JWT_SECRET` أو `GEMINI_API_KEY`. يحتفظ SQLite بالبيانات عبر إعادة التشغيل إذا كان `DB_PATH` على الـ Volume الدائم. Railway يوفر سجلات الخدمة وفحص الصحة؛ راقب استهلاك CPU والذاكرة والتكلفة من لوحة المشروع.

### النسخ الاحتياطي والاستعادة

ينشئ `npm run backup` نسخة SQLite متسقة في `BACKUP_DIR` (الافتراضي `./backups`). في Railway عيّن `BACKUP_DIR=/data/backups` وشغّل النسخ دورياً عبر مهمة مجدولة، ثم انسخ الناتج إلى تخزين خارجي منفصل؛ النسخة على الـ Volume نفسه ليست حماية من فقدانه بالكامل.

للاستعادة، أوقف الخدمة، احتفظ بنسخة من ملف قاعدة البيانات الحالي، وانسخ ملف النسخة الاحتياطية إلى المسار `DB_PATH`، ثم أعد تشغيل الخدمة. اختبر الاستعادة دورياً على نسخة منفصلة قبل الاعتماد على النسخ الاحتياطي.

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
