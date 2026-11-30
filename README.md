# sspm.projects
Consultant 

## مراجع / References

- **UI Moments** — معرض مفتوح المصدر لحركات وتفاعلات الواجهات (MIT)
  - الموقع: https://guanmo-ai.github.io/ui-moments/
  - الكود: https://github.com/guanmo-ai/ui-moments

## تطبيق SSPM (app/)

- `app/www/` — واجهة التطبيق (HTML/JS/CSS) كما في حزمة الأندرويد `ae.sspm.app` 2.0.0.
- حركات مستوحاة من UI Moments: `app/www/css/moments.css` و`app/www/js/moments.js`
  (تموّج عند اللمس، مؤشر منزلق في شريط التبويب، إشعارات بأيقونة وشريط مدة، نبضة لعدّاد التنبيهات،
  هيكل تحميل متلألئ، ظهور تدريجي للبطاقات، عدّ تصاعدي للأرقام، انتقال دائري للوضع الليلي). تحترم إعداد "تقليل الحركة".
- البناء: `KS_PASS=... app/build-apk.sh <base.apk> <keystore.jks> <out.apk>`

## حزمة الحركات العامة (packages/moments-kit/)

حزمة مستقلة قابلة لإعادة الاستخدام في أي موقع أو تطبيق (ليست خاصة بـ SSPM):
`moments-kit.css` + `moments-kit.js` تُفعَّل عبر سمات `data-mk`. انظر `packages/moments-kit/README.md`
وصفحة التجربة `packages/moments-kit/demo/index.html`.
