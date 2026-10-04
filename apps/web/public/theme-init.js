// Aplica o tema salvo (claro, noturno ou o do sistema) antes da primeira renderização.
try {
  var t = localStorage.getItem('engrama-theme');
  var dark = t === 'dark' || ((!t || t === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.classList.add('dark');
  // Cor da barra do navegador (as mesmas de THEME_BAR_COLORS em src/lib/theme.tsx)
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', dark ? '#15152a' : '#ffffff');
} catch (e) {
  // armazenamento indisponível: o ThemeProvider aplica o tema após carregar
}
