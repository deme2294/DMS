import { useTheme } from '../../context/ThemeContext';
import styles from './ThemeToggle.module.css';

interface ThemeToggleProps {
  showLabels?: boolean;
  className?: string;
}

export default function ThemeToggle({ showLabels = true, className }: ThemeToggleProps) {
  const { themePreference, effectiveTheme, setThemePreference } = useTheme();

  const isDark =
    themePreference === 'dark' || (themePreference === 'system' && effectiveTheme === 'dark');

  const handleToggle = () => {
    setThemePreference(isDark ? 'light' : 'dark');
  };

  return (
    <button
      type="button"
      className={`${styles.singleToggleBtn} ${isDark ? styles.btnDark : styles.btnLight} ${className || ''}`}
      onClick={handleToggle}
      aria-label={isDark ? 'Current theme: Night. Click to switch to White theme' : 'Current theme: White. Click to switch to Night theme'}
      title={isDark ? 'Switch to White theme' : 'Switch to Night theme'}
    >
      <span className={styles.iconWrapper}>
        {isDark ? (
          <svg
            className={styles.iconMoon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
          </svg>
        ) : (
          <svg
            className={styles.iconSun}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="5" />
            <line x1="12" y1="1" x2="12" y2="3" />
            <line x1="12" y1="21" x2="12" y2="23" />
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
            <line x1="1" y1="12" x2="3" y2="12" />
            <line x1="21" y1="12" x2="23" y2="12" />
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
          </svg>
        )}
      </span>
      {showLabels && (
        <span className={styles.label}>
          {isDark ? 'Night' : 'White'}
        </span>
      )}
    </button>
  );
}
