import { ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import Modal from '../Modal/Modal';
import styles from './ConfirmDialog.module.css';

export type ConfirmDialogVariant = 'danger' | 'warning' | 'primary';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmDialogVariant;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const Icon = variant === 'primary' ? InformationCircleIcon : ExclamationTriangleIcon;

  return (
    <Modal
      open={open}
      title={title}
      onClose={loading ? () => {} : onCancel}
      size="sm"
      footer={
        <div className={styles.footerActions}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${styles.confirmBtn} ${styles[variant]}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      }
    >
      <div className={styles.bodyContent}>
        <div className={`${styles.iconBadge} ${styles[`icon_${variant}`]}`} aria-hidden="true">
          <Icon className={styles.iconSvg} />
        </div>
        <p className={styles.messageText}>{message}</p>
      </div>
    </Modal>
  );
}
