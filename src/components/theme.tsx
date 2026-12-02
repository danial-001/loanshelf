'use client';
import { Icon } from './icons';
export function ThemeToggle() {
  function toggle() {
    const current = document.documentElement.dataset.theme ?? 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('loanshelf-theme', next);
    } catch {
      /* The theme still works when storage is unavailable. */
    }
  }
  return (
    <button
      className="icon-button theme-toggle"
      type="button"
      onClick={toggle}
      aria-label="Toggle colour theme"
      title="Light or dark"
    >
      <span className="sun">
        <Icon name="sun" />
      </span>
      <span className="moon">
        <Icon name="moon" />
      </span>
    </button>
  );
}
