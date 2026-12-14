import { useFontScale } from '../../context/FontScaleContext';

export default function FontScaleControl() {
  const { scale, increaseScale, decreaseScale, resetScale } = useFontScale();
  const pct = Math.round(scale * 100);

  return (
    <div
      role="group"
      aria-label="Font size scaling"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 6px',
        borderRadius: '999px',
        border: '1px solid var(--border-default, #cbd5e1)',
        background: 'var(--bg-surface, #ffffff)',
      }}
    >
      <button
        type="button"
        onClick={decreaseScale}
        title="Decrease font size"
        aria-label="Decrease font size"
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          padding: '2px 6px',
          fontWeight: 700,
          fontSize: '0.85rem',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        A-
      </button>
      <button
        type="button"
        onClick={resetScale}
        title="Reset font size to default (100%)"
        aria-label="Reset font size"
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          padding: '2px 4px',
          fontWeight: 600,
          fontSize: '0.78rem',
          color: 'var(--text-secondary, #334155)',
        }}
      >
        {pct}%
      </button>
      <button
        type="button"
        onClick={increaseScale}
        title="Increase font size"
        aria-label="Increase font size"
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          padding: '2px 6px',
          fontWeight: 700,
          fontSize: '0.9rem',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        A+
      </button>
    </div>
  );
}
