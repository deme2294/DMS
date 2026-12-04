import React from 'react';
import { useSocket } from '../../context/SocketContext';
import styles from './ConnectionStatus.module.css';

export const ConnectionStatus: React.FC = () => {
  const { connected } = useSocket();

  return (
    <div
      className={`${styles.badge} ${connected ? styles.connected : styles.disconnected}`}
      role="status"
      aria-live="polite"
      title={connected ? 'Connected to help desk live updates' : 'Reconnecting to help desk server'}
    >
      <div className={styles.dotWrapper}>
        <span className={styles.ping} />
        <span className={styles.dot} />
      </div>
      <span className={styles.text}>{connected ? 'Online' : 'Reconnecting...'}</span>

      <div className={styles.tooltip}>
        <div className={styles.tooltipRow}>
          <span className={styles.tooltipLabel}>Service:</span>
          <span className={styles.tooltipValue}>{connected ? 'Connected' : 'Reconnecting'}</span>
        </div>
        <div className={styles.tooltipRow}>
          <span className={styles.tooltipLabel}>Live Updates:</span>
          <span className={styles.tooltipValue}>{connected ? 'Active' : 'Paused'}</span>
        </div>
      </div>
    </div>
  );
};

export default ConnectionStatus;
