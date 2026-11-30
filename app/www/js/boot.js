/* Applied before first paint (external file: CSP forbids inline scripts). Same keys as the public website. */
(function () {
  var d = document.documentElement, ls = {};
  try { ls = window.localStorage; } catch (e) {}
  var get = function (k) { try { return ls.getItem(k); } catch (e) { return null; } };
  var p = 'pro';
  
  d.setAttribute('data-palette', p);
  var dark = get('sspm_dark');
  if (dark === '1' || (dark === null && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)) d.classList.add('dark');
  var lang = get('sspm_lang') || 'ar';
  d.setAttribute('lang', lang); d.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
})();
