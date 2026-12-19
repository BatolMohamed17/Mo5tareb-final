# مغترب | Mo5tareb

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/MariamSalem4115/Mo5tareb-final)

## تشغيل الموقع على الإنترنت

1. ارفعي **محتويات هذا المجلد** إلى نفس Repository على GitHub، مع الاحتفاظ بالمجلدين `Mo5tareb-main` و `mo5tareb-backend` في الـ root ووضع `render.yaml` و `package.json` و `README.md` بجوارهما. لا ترفعي ملف ZIP نفسه ولا مجلدًا خارجيًا إضافيًا.
2. افتحي صفحة المشروع على GitHub، واضغطي زر **Deploy to Render** أعلى هذه الصفحة. أو افتحي [Render Dashboard](https://dashboard.render.com/)، سجلي دخول باستخدام GitHub، ثم New → Blueprint واختاري الـ Repository والفرع الصحيح (main).
3. راجعي الخطة Free واضغطي Deploy / Apply. إذا احتاج Render إذن الوصول إلى الـ Repository، يجب أن يوافق صاحب الحساب أو الـ Repository.
4. انتظري حتى يكون الـ Web Service بحالة Live، ثم افتحي الرابط الذي يظهر في Render (ينتهي عادة بـ `.onrender.com`). هذا هو الرابط الذي تضعينه في QR Code.

إذا رفعت المشروع في Repository مختلف، استخدمي New → Blueprint وحددي الـ Repository الجديد؛ الزر الموجود هنا يشير إلى الـ Repository الأصلي.

### حسابات العرض

تتكون قاعدة SQLite تلقائيًا، وتُضاف العقارات والحسابات التجريبية الموجودة في المشروع. تُولد Render كلمات مرور عشوائية خاصة بالمشروع:

- Admin: `admin@mo5tareb.com` — كلمة المرور في Render → Web Service → Environment → `ADMIN_PASSWORD`.
- Student: `student.mariam@example.test` — كلمة المرور في `SAMPLE_PASSWORD`.
- Landlord: `landlord.salma@example.test` — كلمة المرور في `SAMPLE_PASSWORD`.

لا تشاركي كلمات المرور أو ترفعيها إلى GitHub. استخدمي البيانات والمستندات الوهمية فقط عند تجربة الموقع.

### اختبار الموقع

- افتحي رابط Render الرئيسي. افتحي Search وتحققي من وجود عقارات.
- افتحي نفس الرابط وأضيفي `/api/health` للتحقق من أن السيرفر يعمل.
- سجلي الدخول بحساب تجريبي، وجرّبي التنقل.

### حدود النسخة المجانية

هذه نسخة عرض للمناقشة وليست استضافة إنتاجية. قد ينام السيرفر بعد 15 دقيقة من عدم الاستخدام، وقد يتأخر أول فتح للموقع. قاعدة SQLite وملفات الرفع المحلية **قد تضيع** عند إعادة التشغيل أو إعادة النشر. لا ترفعي بطاقات هوية حقيقية أو بيانات شخصية. إرسال البريد يحتاج إعداد SMTP وتثبيت nodemailer، والـ AI check اختياري بلا مفتاح؛ لم يتم تفعيلهما. لم تُغير وظائف Google/social login غير المكتملة في المشروع.

للاستخدام الحقيقي، أوقفي `DEMO_MODE` و `VITE_DEMO_MODE`، ولا تستخدمي حسابات العرض أو قاعدة البيانات الخاصة بها. يلزم تهيئة حساب Admin آمن، تخزين دائم وإعداد البريد ومراجعة أمان وخصوصية المشروع. في Render المدفوع يمكن ربط Persistent Disk على `/var/data` وتحديد `DB_PATH=/var/data/mo5tareb.db` و `UPLOAD_DIR=/var/data/uploads`.

## Local development

لا تزال خطوات التشغيل الأصلية موجودة في README داخل كل مجلد. Frontend في `Mo5tareb-main` و Backend في `mo5tareb-backend`. للنشر، يشغّل Render تطبيق Express مع نسخة Vite المبنية من نفس الرابط، لذلك لا حاجة لتحديد `VITE_API_URL` أو CORS أو PORT يدويًا.

```bash
npm run build
# For a same-origin local smoke test, set SERVE_FRONTEND=yes and use npm start.
npm test
```

### ملاحظة إصلاح النسخة المرفوعة

كانت قاعدة `data/` في `.gitignore` تستبعد أيضًا `Mo5tareb-main/src/data/` الأساسي لبناء React. تم تصحيح قاعدة التجاهل وإعادة إنشاء ثمانية ملفات إعدادات مفقودة اعتمادًا على حدود الـ API، والصور الأصلية، وبيانات العرض. قيم الـ paging وخطوات ميزانية البحث واختيار بعض الصور افتراضات قابلة للتعديل. إحداثيات الجامعة رقم 5 من WHAT_CHANGED.md، ومراكز الجامعات الأخرى تقريبية من البيانات التجريبية وليست مواقع حرم جامعي مؤكدة.
