'use client';
import { useState } from 'react';
import { Icon } from './icons';
export function ThemeToggle() {
  const [selection, setSelection] = useState('system');
  function toggle() {
    const current =
      document.documentElement.dataset.theme ??
      (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('loanshelf-theme', next);
    } catch {
      /* The theme still works when storage is unavailable. */
    }
    setSelection(next);
  }
  return (
    <button
      className="icon-button theme-toggle"
      type="button"
      onClick={toggle}
      aria-label="Toggle colour theme"
      title={
        selection === 'system' ? 'Follows your system until changed' : `Current theme: ${selection}`
      }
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
