import PageHeader from '../../components/PageHeader/PageHeader';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import TenantForm from '../../components/Forms/TenantForm';
import { createTenant } from '../../api/tenantApi';
import { useAlert } from '../../context/AlertContext';
import type { TenantFormValues } from '../../types/tenant';
import { extractApiErrorMessage } from '../../utils/errorUtils';
import styles from './Tenants.module.css';

type Toast = { type: 'success' | 'error'; message: string } | null;

export default function TenantCreate() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useAlert();
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverSuccess, setServerSuccess] = useState<string | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const onSubmit = async (values: TenantFormValues) => {
    setLoading(true);
    setToast(null);
    setServerError(null);
    setServerSuccess(null);
    try {
      const response = await createTenant(values as unknown as Record<string, unknown>);
      if (response.data?.success) {
        const msg = response.data.message || `Tenant "${values.organizationName}" created successfully! Login credentials and dashboard task link have been dispatched to ${values.email}.`;
        setToast({ type: 'success', message: msg });
        setServerSuccess(msg);
        showSuccess(msg, 'Tenant Created');
        redirectTimerRef.current = setTimeout(() => {
          navigate('/admin/tenants', {
            state: { alert: { type: 'success', message: msg, title: 'Tenant Created' } },
          });
        }, 900);
      } else {
        const msg = response.data?.message || 'Failed to create tenant';
        setToast({ type: 'error', message: msg });
        setServerError(msg);
        showError(msg, 'Create Failed');
      }
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err);
      setToast({ type: 'error', message });
      setServerError(message);
      showError(message, 'Create Failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Create Tenant"
        description="Register a new tenant organization"
        backTo="/admin/tenants"
      />

      {toast && (
        <div className={`${styles.toast} ${toast.type === 'error' ? styles.error : ''}`}>
          {toast.message}
        </div>
      )}

      <div className={styles.header}>
        <div>
          <h1>Create Tenant</h1>
          <p>Register a new tenant organization in the system</p>
        </div>
      </div>

      <div className={styles.card}>
        <TenantForm showLoginFields onSubmit={onSubmit} loading={loading} serverError={serverError} serverSuccess={serverSuccess} />
      </div>
    </div>
  );
}
