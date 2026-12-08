const themeToggle = document.querySelector('#theme-toggle');
const themeIcon = themeToggle.querySelector('[aria-hidden="true"]');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let hasThemeOverride = false;
try {
  const savedTheme = window.localStorage.getItem('garageboek-theme');
  hasThemeOverride = savedTheme === 'dark' || savedTheme === 'light';
} catch {}

function setTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.dataset.theme = theme;
  themeToggle.setAttribute('aria-pressed', String(isDark));
  const label = garageI18n.t(isDark ? 'enableLight' : 'enableDark');
  themeToggle.setAttribute('aria-label', label);
  themeToggle.title = label;
  themeIcon.textContent = isDark ? '☀' : '☾';
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#151a17' : '#f6f7f4';
}

setTheme(document.documentElement.dataset.theme);

systemTheme.addEventListener('change', event => {
  if (!hasThemeOverride) setTheme(event.matches ? 'dark' : 'light');
});

themeToggle.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  hasThemeOverride = true;
  try { window.localStorage.setItem('garageboek-theme', theme); } catch {}
});
