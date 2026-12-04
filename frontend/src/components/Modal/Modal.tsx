import { useEffect, useId } from 'react';
import styles from './Modal.module.css';

type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
  headerExtra?: React.ReactNode;
};

const SIZE_MAP: Record<string, string> = {
  sm: '480px',
  md: '680px',
  lg: '860px',
  xl: 'min(1100px, calc(100vw - 32px))',
  full: '96vw',
};

export default function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  maxWidth,
  size,
  className,
  headerExtra,
}: Props) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const resolvedMaxWidth = maxWidth || (size ? SIZE_MAP[size] : '680px');

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${styles.modal} ${className || ''}`}
        style={{ maxWidth: resolvedMaxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          <div className={styles.headerTitleWrap}>
            <h2 id={titleId}>{title}</h2>
            {headerExtra && <div className={styles.headerExtra}>{headerExtra}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal">×</button>
        </div>
        <div className={styles.body}>
          {children}
        </div>
        {footer && (
          <div className={styles.footer}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

