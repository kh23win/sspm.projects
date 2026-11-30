# Moments Kit

طبقة حركات دقيقة (micro-interactions) عامة وقابلة لإعادة الاستخدام، بدون أي مكتبات.
مستوحاة من مشروع [UI Moments](https://github.com/guanmo-ai/ui-moments) مفتوح المصدر — **مكتوبة من جديد، لم يُنسخ كود**.

A framework-agnostic, zero-dependency micro-interactions layer. Works with plain
HTML, React, Vue, Svelte — anything. All motion respects `prefers-reduced-motion`.

## الملفات

| الملف | الحجم | الوصف |
|-------|------|-------|
| `moments-kit.css` | ~5 KB | كل الحركات والأنماط |
| `moments-kit.js`  | ~5 KB | وحدة ES تراقب DOM وتفعّل الحركات |
| `demo/index.html` | — | صفحة تجربة لكل حركة |

## التركيب / Install

```html
<link rel="stylesheet" href="moments-kit.css">
<script type="module" src="moments-kit.js"></script>
```

في مشروع ببنّدلر (React / Vite ...):

```js
import 'moments-kit/moments-kit.css';
import { toast, skeleton, themeReveal } from 'moments-kit/moments-kit.js';
```

## الاستخدام — سمات `data-mk`

أضف السمة للعنصر، والباقي تلقائي (يعمل حتى بعد إعادة الرسم من أي framework):

| السمة | الأثر |
|-------|------|
| `data-mk="press"` | انضغاط + تموّج عند اللمس (أزرار، روابط) |
| `data-mk="count"` | عدّ تصاعدي للرقم الصحيح داخل العنصر |
| `data-mk="rise"`  | ظهور تدريجي صاعد للعناصر الأبناء |
| `data-mk="pill"`  | مؤشر منزلق يتبع العنصر النشط (`[aria-current]` أو `.on` أو `.is-active` أو `.active`) |
| `data-mk="badge"` | نبضة عند تغيّر الرقم داخل العنصر |

```html
<button data-mk="press">حفظ</button>

<nav data-mk="pill">
  <a href="#" aria-current="page">الرئيسية</a>
  <a href="#">المشاريع</a>
</nav>

<div data-mk="rise">
  <div class="card"><b data-mk="count">1,284</b></div>
  <div class="card"><b data-mk="count">37</b></div>
</div>

<span data-mk="badge">3</span>
```

## دوال مساعدة / Helpers

```js
import { toast, skeleton, themeReveal } from './moments-kit.js';

toast('تم الحفظ');                 // إشعار نجاح
toast('حدث خطأ', 'bad');           // إشعار خطأ
toast('رسالة', 'ok', 6000);        // مدة مخصّصة (ملّي ثانية)

el.innerHTML = skeleton('جارٍ التحميل…');   // هيكل تحميل متلألئ

// تبديل الوضع الليلي بانتقال دائري من مكان اللمس
btn.onclick = () => themeReveal(() => document.documentElement.classList.toggle('dark'));
```

## التخصيص / Theming

عرّف المتغيّرات على `:root`:

```css
:root {
  --mk-accent: #6b4df0;   /* لون المؤشر والتموّج */
  --mk-ok:     #1f9d55;   /* إشعار النجاح */
  --mk-bad:    #e0463e;   /* إشعار الخطأ */
  --mk-radius: 8px;
}
```

## الدعم / Support

- كل المتصفحات الحديثة. الانتقال الدائري للوضع الليلي يحتاج View Transitions API
  (Chrome/Edge/Safari حديثة)؛ وإلا يبدّل فوراً بلا حركة — بلا أخطاء.
- يحترم `prefers-reduced-motion: reduce`: تتوقف كل الحركات.
- متوافق مع RTL (العربية) تلقائياً.

## الرخصة

MIT. مستوحى من [UI Moments](https://github.com/guanmo-ai/ui-moments) (MIT).
