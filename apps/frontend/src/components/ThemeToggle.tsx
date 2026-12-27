import { useEffect, useState } from 'react';
import { THEME_STORAGE_KEY, applyTheme, getInitialTheme, type Theme } from '../lib/theme';

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 2.2v2.4M12 19.4v2.4M2.2 12h2.4M19.4 12h2.4" />
        <path d="m5.1 5.1 1.7 1.7M17.2 17.2l1.7 1.7M18.9 5.1l-1.7 1.7M6.8 17.2l-1.7 1.7" />
      </g>
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M20.4 14.6A8.5 8.5 0 0 1 9.4 3.6a.7.7 0 0 0-.95-.8 10 10 0 1 0 12.75 12.75.7.7 0 0 0-.8-.95Z"
      />
    </svg>
  );
}

/** Pílula de alternância de tema global (claro/escuro) com persistência local. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    function handleStorage(event: StorageEvent): void {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next: Theme = event.newValue === 'light' ? 'light' : 'dark';
      setTheme(next);
      applyTheme(next);
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const nextLabel =
    theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro';

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={nextLabel}
      title={nextLabel}
      onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
    >
      <span
        className={theme === 'light' ? 'theme-toggle-option active' : 'theme-toggle-option'}
        aria-hidden="true"
      >
        <SunIcon />
      </span>
      <span
        className={theme === 'dark' ? 'theme-toggle-option active' : 'theme-toggle-option'}
        aria-hidden="true"
      >
        <MoonIcon />
      </span>
    </button>
  );
}
