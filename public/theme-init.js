try {
  var saved = localStorage.getItem('calc-prioridade-color-scheme');
  var prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  var resolved = saved === 'light' || saved === 'dark' ? saved : prefersDark ? 'dark' : 'light';
  var isDark = resolved === 'dark';
  var root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.classList.toggle('light', !isDark);
  root.setAttribute('data-theme', resolved);
  root.style.colorScheme = resolved;
  var metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.content = resolved;
  var metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.content = isDark ? '#14110e' : '#e4ad1c';
} catch (e) {}
