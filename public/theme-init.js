try {
  var savedTheme = localStorage.getItem('calc-prioridade-color-scheme');
  if (savedTheme === 'light' || savedTheme === 'dark') {
    document.querySelector('meta[name="color-scheme"]').content = savedTheme;
    document.documentElement.style.colorScheme = savedTheme;
  }
} catch (e) {}
