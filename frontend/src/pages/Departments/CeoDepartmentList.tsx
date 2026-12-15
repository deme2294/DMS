import PageHeader from '../../components/PageHeader/PageHeader';
import { toShortDepartmentId } from '../../utils/idUtils';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DataTable from '../../components/Tables/DataTable';
import ConfirmDialog from '../../components/ConfirmDialog/ConfirmDialog';
import {
  fetchDepartments,
  deleteDepartment,
  activateDepartment,
  deactivateDepartment,
} from '../../api/departmentApi';
import type { Department } from '../../types/department';
import { usePagination } from '../../hooks/usePagination';
import { usePermission } from '../../hooks/usePermission';
import { useAlert } from '../../context/AlertContext';
import styles from './CeoDepartments.module.css';

export default function CeoDepartmentList() {
  const navigate = useNavigate();
  const { can } = usePermission();
  const { showSuccess, showError } = useAlert();
  const { page, limit, setPage, setLimit, resetPage } = usePagination();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchDepartments({ search, status, page, limit });
      setDepartments(res.data.data);
      setTotalPages(res.data.pagination.totalPages);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Unable to load departments. Please try again.';
      setError(msg);
      showError(msg, 'Load Error');
    } finally {
      setLoading(false);
    }
  }, [search, status, page, limit, showError]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const handleDelete = (dept: Department) => {
    setDeleteTarget(dept);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDepartment(deleteTarget.id);
      const msg = `Department "${deleteTarget.name}" deleted successfully.`;
      setError('');
      setMessage(msg);
      showSuccess(msg, 'Department Deleted');
      loadDepartments();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Unable to delete department. Please try again.';
      setError(msg);
      showError(msg, 'Delete Error');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleToggleStatus = async (dept: Department) => {
    try {
      setError('');
      if (dept.status === 'active') {
        await deactivateDepartment(dept.id);
        const msg = `Department "${dept.name}" deactivated.`;
        setMessage(msg);
        showSuccess(msg, 'Department Deactivated');
      } else {
        await activateDepartment(dept.id);
        const msg = `Department "${dept.name}" activated.`;
        setMessage(msg);
        showSuccess(msg, 'Department Activated');
      }
      loadDepartments();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Unable to update department status.';
      setError(msg);
      showError(msg, 'Status Update Failed');
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Executive Department Management"
        description="Oversee organizational departments and executive assignments."
        backTo="/ceo/dashboard"
        actionLabel="+ Add Department"
        onAction={can('departments.manage') ? () => navigate('/ceo/departments/create') : undefined}
      />

      {message && <div className={styles.toast}>{message}</div>}
      {error && <div className={`${styles.toast} ${styles.error}`}>{error}</div>}

      <div className={styles.filters}>
        <input
          placeholder="Search by name, code, or description..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            resetPage();
          }}
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            resetPage();
          }}
        >
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <DataTable<Department>
        pagination={{
          pageSize: limit,
          onPageSizeChange: (pageSize) => {
            setLimit(pageSize);
            resetPage();
          },
        }}
        loading={loading}
        data={departments}
        columns={[
          { key: 'name', label: 'Department' },
          { key: 'code', label: 'Code' },
          {
            key: 'headName',
            label: 'Department Head',
            render: (row) => row.headName || '—',
          },
          {
            key: 'userCount',
            label: 'Users',
            render: (row) => row.userCount ?? 0,
          },
          {
            key: 'status',
            label: 'Status',
            render: (row) => (
              <span className={`${styles.badge} ${styles[row.status]}`}>
                {row.status}
              </span>
            ),
          },
          {
            key: 'actions',
            label: 'Actions',
            render: (row) => (
              <div className={styles.actions}>
                {can('departments.manage') && (
                  <>
                    <button onClick={() => navigate(`/ceo/departments/${toShortDepartmentId(row)}/edit`)}>
                      Edit
                    </button>
                    <button onClick={() => handleToggleStatus(row)}>
                      {row.status === 'active' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      className={styles.danger}
                      onClick={() => handleDelete(row)}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      <div className={styles.pagination}>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {totalPages}
        </span>
        <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Department"
        message={
          deleteTarget
            ? `Are you sure you want to delete department "${deleteTarget.name}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Department"
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
